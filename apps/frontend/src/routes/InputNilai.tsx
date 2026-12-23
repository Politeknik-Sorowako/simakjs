import { useSearchParams } from '@solidjs/router';
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import KomposisiBobotPanel from '../components/input-nilai/KomposisiBobotPanel';
import RecalcNilaiModal from '../components/input-nilai/RecalcNilaiModal';
import RecalcNoticeBanner from '../components/input-nilai/RecalcNoticeBanner';
import SubNilaiPopup from '../components/input-nilai/SubNilaiPopup';
import LegacyNilaiImportModal from '../components/LegacyNilaiImportModal';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { ImportCsvModal } from '../components/ui/ImportCsvModal';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StudentAvatar } from '../components/ui/StudentAvatar';
import { TableLoadingFallback } from '../components/ui/TableLoadingFallback';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { type KelasKuliah, kelasKuliahController } from '../controllers/kelasKuliahController';
import {
  type KelasRecalcLatestLog,
  type KomponenNilai,
  khsController,
  type MetodeAgregasiKomponen,
  type NilaiMahasiswa,
  type RecalcChangeRecord,
  type SubKomponenNilai,
} from '../controllers/khsController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { type Prodi, prodiController } from '../controllers/prodiController';
import { rombelPraktikumController } from '../controllers/rombelPraktikumController';
import { rpsController } from '../controllers/rpsController';
import { isHeaderRow } from '../utils/csv';
import {
  type ExportColumn,
  exportToCSV,
  exportToExcel,
  exportToExcelMultipleSheets,
  exportToPDF,
} from '../utils/export';
import { computeWeightedScore, formatHalfUp, roundHalfUp, type WeightedEntry } from '../utils/grade-math';
import { kopLogoDataUrl, loadPrintKop } from '../utils/print-kop';

type ImportTemplate = 'akhir' | 'komponen' | 'sub';

export default function InputNilai() {
  const auth = useAuth();
  const toast = useToast();
  const user = () => auth.user();
  const role = () => user()?.role;

  // Selected State
  const [searchParams] = useSearchParams();
  const initialKelasId =
    searchParams.kelas || searchParams.kelasId ? Number(searchParams.kelas || searchParams.kelasId) : null;
  const initialRombelId = searchParams.rombel ? Number(searchParams.rombel) : null;
  const [selectedKelasId, setSelectedKelasId] = createSignal<number | null>(initialKelasId);
  const [selectedRombelId, setSelectedRombelId] = createSignal<number | null>(initialRombelId);
  const [selectedKrsIds, setSelectedKrsIds] = createSignal<Set<number>>(new Set());
  const [bulkValue, setBulkValue] = createSignal('');
  const [bulkKomponenId, setBulkKomponenId] = createSignal<number | null>(null);
  const [editableComponents, setEditableComponents] = createSignal<
    Array<{ id?: number; name: string; bobot: number; metodeAgregasi: MetodeAgregasiKomponen }>
  >([]);
  const [inputGrades, setInputGrades] = createSignal<Record<string, string>>({});
  const [inputSubGrades, setInputSubGrades] = createSignal<Record<string, string>>({});
  const [expandedKomponenId, setExpandedKomponenId] = createSignal<number | null>(null);
  const [showImportModal, setShowImportModal] = createSignal(false);
  const [showLegacyImport, setShowLegacyImport] = createSignal(false);
  const [importTemplate, setImportTemplate] = createSignal<ImportTemplate>('komponen');
  const [focusKomponenId, setFocusKomponenId] = createSignal<number | null>(null);
  const [dirtyKeys, setDirtyKeys] = createSignal<Set<string>>(new Set());
  const [showRekap, setShowRekap] = createSignal(true);
  const [showBobot, setShowBobot] = createSignal(false);
  const [showPanelKomponen, setShowPanelKomponen] = createSignal(false);
  const [showPanelMahasiswa, setShowPanelMahasiswa] = createSignal(false);
  // Nilai L1 yang ditulis otomatis dari popup sub-komponen (kunci `${krsId}_${komponenId}`).
  const [autoAggKeys, setAutoAggKeys] = createSignal<Set<string>>(new Set());
  // Key `${krsId}_${komponenId}` yang sedang dalam mode override inline (double-click teks Σ).
  const [overrideL1Key, setOverrideL1Key] = createSignal<string | null>(null);
  const [subPopup, setSubPopup] = createSignal<{
    student: NilaiMahasiswa;
    komponen: KomponenNilai & { id: number };
    subs: SubKomponenNilai[];
    initial: Record<number, string>;
    storedValues: Record<number, string>;
  } | null>(null);
  const [isExporting, setIsExporting] = createSignal(false);
  const [showMappingModal, setShowMappingModal] = createSignal(false);
  const [pendingImportRows, setPendingImportRows] = createSignal<string[][]>([]);
  const [columnMapping, setColumnMapping] = createSignal<Record<number, string>>({});
  // Snapshot draft yang di-debounce untuk perhitungan rekap (hindari hitung tiap keystroke).
  const [rekapSnapshot, setRekapSnapshot] = createSignal<{
    grades: Record<string, string>;
    subGrades: Record<string, string>;
  }>({ grades: {}, subGrades: {} });
  const [autoSaveStatus, setAutoSaveStatus] = createSignal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = createSignal<Date | null>(null);
  const [saveMode, setSaveModeState] = createSignal<'auto' | 'manual'>(
    (typeof window !== 'undefined' && (localStorage.getItem('simak_input_nilai_save_mode') as 'auto' | 'manual')) ||
      'auto',
  );

  const setSaveMode = (mode: 'auto' | 'manual') => {
    setSaveModeState(mode);
    try {
      localStorage.setItem('simak_input_nilai_save_mode', mode);
    } catch {
      /* ignore */
    }
    if (mode === 'manual') {
      toast.showToast(
        'Mode diubah ke Batch Save Manual. Nilai yang diubah tetap ditandai (highlight) sebelum disimpan.',
        'info',
      );
    } else {
      toast.showToast('Mode diubah ke Auto-Save. Perubahan akan disimpan otomatis berkala di latar belakang.', 'info');
    }
  };

  // 1. Filter periode & program studi (default: periode aktif + prodi workspace admin)
  const workspace = useWorkspace();
  const [periodes] = createResource(async () => {
    try {
      const res = await periodeAkademikController.getAll(undefined, 1, 100);
      return res.data || [];
    } catch {
      return [];
    }
  });
  const [prodis] = createResource(async () => {
    if (role() === 'mahasiswa') return [];
    try {
      const res = await prodiController.getAll(undefined, 1, 100);
      return res.data || [];
    } catch {
      return [];
    }
  });

  const [selectedPeriodeId, setSelectedPeriodeId] = createSignal('');
  const [filterProdiId, setFilterProdiId] = createSignal<number | null>(null);

  createEffect(() => {
    const list = periodes();
    if (list && list.length > 0 && !selectedPeriodeId()) {
      const ws = workspace.activePeriodeId();
      const wsMatch = ws && list.some((p) => p.id === ws) ? ws : null;
      const aktif = list.find((p) => p.aktif)?.id ?? list[0].id;
      setSelectedPeriodeId(wsMatch ?? aktif);
    }
  });

  createEffect(() => {
    const list = prodis();
    if (list && list.length > 0 && filterProdiId() === null) {
      const ws = workspace.activeProdiId();
      if (ws && list.some((p) => p.id === ws)) {
        setFilterProdiId(ws);
      }
    }
  });

  // 2. Fetch Kelas Kuliah (server-side search + filter periode/prodi + load more)
  const KELAS_PAGE_SIZE = 50;
  const [classes, setClasses] = createSignal<KelasKuliah[]>([]);
  const [classesLoading, setClassesLoading] = createSignal(false);
  const [classesHasMore, setClassesHasMore] = createSignal(false);
  const [classesPage, setClassesPage] = createSignal(1);
  const [kelasSearch, setKelasSearch] = createSignal('');
  let kelasDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  const fetchClasses = async (page: number, append: boolean) => {
    if (role() === 'mahasiswa') return;
    setClassesLoading(true);
    try {
      const res = await kelasKuliahController.getAll(
        kelasSearch() || undefined,
        page,
        KELAS_PAGE_SIZE,
        filterProdiId() ?? undefined,
        selectedPeriodeId() || undefined,
      );
      setClasses((prev) => (append ? [...prev, ...res.data] : res.data));
      setClassesPage(page + 1);
      setClassesHasMore(page < (res.meta?.totalPages || 1));
    } catch {
      toast.showToast('Gagal memuat daftar kelas kuliah', 'error');
    } finally {
      setClassesLoading(false);
    }
  };

  // Muat ulang dari halaman 1 setiap filter berubah (tunggu periode termuat lebih dulu).
  createEffect(() => {
    const loaded = periodes();
    const periode = selectedPeriodeId();
    const prodi = filterProdiId();
    const search = kelasSearch();
    void periode;
    void prodi;
    void search;
    if (!loaded || role() === 'mahasiswa') return;
    if (!periode) return;
    fetchClasses(1, false);
  });

  onCleanup(() => {
    clearTimeout(kelasDebounceTimer);
  });

  const handleKelasSearch = (q: string) => {
    setKelasSearch(q);
    clearTimeout(kelasDebounceTimer);
    kelasDebounceTimer = setTimeout(() => fetchClasses(1, false), 350);
  };

  const handleKelasLoadMore = () => {
    if (classesHasMore() && !classesLoading()) {
      fetchClasses(classesPage(), true);
    }
  };

  const refetchClasses = () => {
    fetchClasses(1, false);
  };

  // 2. Load components for selected class
  const [components, { refetch: refetchComponents }] = createResource(selectedKelasId, async (kelasId) => {
    if (!kelasId) return [];
    try {
      return await khsController.getKomponen(kelasId);
    } catch {
      return [];
    }
  });

  // 3. Load students and their grades for selected class
  // Dimuat via signal + fetch manual (bukan createResource) agar saat auto-save berjalan
  // di latar belakang, pembacaan data TIDAK me-refresh atau me-replace seluruh halaman
  // lewat Suspense global di App.tsx. Pembaruan terjadi in-place pada tabel.
  const [studentsGrades, setStudentsGrades] = createSignal<NilaiMahasiswa[]>([]);
  const [studentsGradesLoading, setStudentsGradesLoading] = createSignal(false);

  // Recalc presisi Round Half Up (preview -> apply -> notice/acknowledge dosen)
  const canRecalcPrecision = () => auth.hasRole(['super_admin', 'admin', 'prodi', 'kaprodi']);
  const [recalcModalOpen, setRecalcModalOpen] = createSignal(false);
  const [recalcModalKelasId, setRecalcModalKelasId] = createSignal<number | null>(null);
  const [kelasRecalcHistory, setKelasRecalcHistory] = createSignal<KelasRecalcLatestLog | null>(null);

  const fetchKelasRecalcHistory = async (kelasId: number | null) => {
    if (!kelasId) {
      setKelasRecalcHistory(null);
      return;
    }
    try {
      const res = await khsController.getKelasRecalcHistory(kelasId);
      setKelasRecalcHistory(res.latest);
    } catch {
      setKelasRecalcHistory(null);
    }
  };

  createEffect(() => {
    const kelasId = selectedKelasId();
    if (!kelasId) {
      setKelasRecalcHistory(null);
      return;
    }
    void fetchKelasRecalcHistory(kelasId);
  });

  const recentRecalcChangeByKrs = createMemo(() => {
    const map = new Map<number, RecalcChangeRecord>();
    const latest = kelasRecalcHistory();
    if (!latest) return map;
    for (const ch of latest.changes) {
      map.set(ch.krsId, ch);
    }
    return map;
  });

  const fetchStudentsGrades = async (silent = false) => {
    const kelasId = selectedKelasId();
    if (!kelasId) {
      setStudentsGrades([]);
      return;
    }
    if (!silent) setStudentsGradesLoading(true);
    try {
      const list = await khsController.getNilaiMahasiswa(kelasId);
      const sorted = (list || []).sort((a, b) => (a.nim || '').localeCompare(b.nim || '', 'id'));
      setStudentsGrades((prev) => {
        if (!silent || prev.length === 0) return sorted;
        // Pertahankan referensi objek saat pembaruan diam-diam agar baris tabel dan fokus input tidak hilang/reset
        const prevMap = new Map(prev.map((s) => [s.krsId, s]));
        return sorted.map((newStud) => {
          const oldStud = prevMap.get(newStud.krsId);
          if (oldStud) {
            Object.assign(oldStud, newStud);
            return oldStud;
          }
          return newStud;
        });
      });
    } catch {
      if (!silent) {
        toast.showToast('Gagal memuat nilai mahasiswa', 'error');
      }
    } finally {
      if (!silent) setStudentsGradesLoading(false);
    }
  };

  createEffect(() => {
    const kelasId = selectedKelasId();
    if (!kelasId) {
      setStudentsGrades([]);
      return;
    }
    void fetchStudentsGrades(false);
  });

  const refetchStudentsGrades = (silent = false) => fetchStudentsGrades(silent);

  // 3b. Load sub-komponen definitions for selected class
  const [subComponents, { refetch: refetchSubComponents }] = createResource(selectedKelasId, async (kelasId) => {
    if (!kelasId) return [];
    try {
      return await khsController.getSubKomponen(kelasId);
    } catch {
      return [];
    }
  });

  const subsByKomponen = createMemo(() => {
    const map = new Map<number, SubKomponenNilai[]>();
    for (const sub of subComponents() || []) {
      const arr = map.get(sub.komponenNilaiId) ?? [];
      arr.push(sub);
      map.set(sub.komponenNilaiId, arr);
    }
    return map;
  });

  // A3: hanya komponen yang sudah memiliki id (dari server) yang diproses.
  const validComponents = createMemo(() =>
    (components() || []).filter((c): c is KomponenNilai & { id: number } => typeof c.id === 'number'),
  );

  // Referensi stabil untuk komponen yang sedang di-expand agar editor tidak reset.
  const expandedSubs = createMemo<SubKomponenNilai[]>(() => {
    const id = expandedKomponenId();
    if (id === null) return [];
    return subsByKomponen().get(id) ?? [];
  });

  const totalBobot = createMemo(() => editableComponents().reduce((sum, item) => sum + item.bobot, 0));

  // 3c. Load rombel praktikum untuk kelas terpilih (untuk mode rombel via ?rombel=)
  const [rombelData] = createResource(selectedKelasId, async (kelasId) => {
    if (!kelasId) return [];
    try {
      return await rombelPraktikumController.getByKelas(kelasId);
    } catch {
      return [];
    }
  });

  const currentRombel = () => (rombelData() || []).find((r) => r.id === selectedRombelId()) || null;

  // Daftar mahasiswa yang ditampilkan: semua KRS, atau hanya anggota rombel terpilih.
  const visibleStudents = createMemo<NilaiMahasiswa[]>(() => {
    const all = studentsGrades() || [];
    const rombelId = selectedRombelId();
    if (!rombelId) return all;
    const rombel = currentRombel();
    if (!rombel) return all;
    const memberIds = new Set((rombel.mahasiswaList || []).map((m) => m.mahasiswaId));
    return all.filter((stud) => memberIds.has(stud.mahasiswaId));
  });

  // Filter tabel: tampilkan seluruh mahasiswa (default) atau hanya yang rilisnya ditahan.
  const [onlyWithheld, setOnlyWithheld] = createSignal(false);
  const withheldStudents = createMemo(() => (studentsGrades() || []).filter((stud) => stud.isWithheld));
  const tableStudents = createMemo<NilaiMahasiswa[]>(() => {
    const list = visibleStudents() || [];
    if (!onlyWithheld()) return list;
    return list.filter((stud) => stud.isWithheld);
  });
  const selectedWithheldStudents = createMemo(() => {
    const sel = selectedKrsIds();
    return withheldStudents().filter((stud) => sel.has(stud.krsId));
  });
  const toggleOnlyWithheld = () => {
    const next = !onlyWithheld();
    setOnlyWithheld(next);
    if (next) {
      // Saat hanya menampilkan baris ditahan, selection dibatasi ke baris ditahan.
      const withheldIds = new Set(withheldStudents().map((stud) => stud.krsId));
      setSelectedKrsIds((prev) => {
        const nextSel = new Set<number>();
        for (const id of prev) if (withheldIds.has(id)) nextSel.add(id);
        return nextSel;
      });
    }
  };

  // Anggota rombel yang belum punya KRS di kelas induk → tidak dapat diberi nilai.
  const rombelNonKrs = createMemo(() => {
    if (!selectedRombelId()) return [];
    const rombel = currentRombel();
    if (!rombel) return [];
    const krsMhsIds = new Set((studentsGrades() || []).map((stud) => stud.mahasiswaId));
    return (rombel.mahasiswaList || []).filter((m) => !krsMhsIds.has(m.mahasiswaId));
  });

  // Target simpan: subset terpilih bila ada, selain itu seluruh mahasiswa yang tampil.
  const targetStudents = () => {
    const all = studentsGrades() || [];
    const sel = selectedKrsIds();
    if (sel.size > 0) return all.filter((stud) => sel.has(stud.krsId));
    return visibleStudents();
  };

  const hasStoredKomponen = (stud: NilaiMahasiswa, komponenNilaiId: number) =>
    (stud.nilaiKomponen || []).some((v) => v.komponenNilaiId === komponenNilaiId && v.nilai !== null && v.nilai !== '');

  const isKomponenCellEmpty = (stud: NilaiMahasiswa, komponenNilaiId: number) =>
    !inputGrades()[`${stud.krsId}_${komponenNilaiId}`] && !hasStoredKomponen(stud, komponenNilaiId);

  const isKrsSelected = (krsId: number) => selectedKrsIds().has(krsId);

  const toggleKrsSelected = (krsId: number) => {
    setSelectedKrsIds((prev) => {
      const next = new Set(prev);
      if (next.has(krsId)) next.delete(krsId);
      else next.add(krsId);
      return next;
    });
  };

  const allVisibleSelected = () => {
    const list = tableStudents();
    return list.length > 0 && list.every((stud) => selectedKrsIds().has(stud.krsId));
  };

  const toggleSelectAll = () => {
    const list = tableStudents();
    if (allVisibleSelected()) {
      setSelectedKrsIds((prev) => {
        const next = new Set(prev);
        for (const stud of list) next.delete(stud.krsId);
        return next;
      });
    } else {
      setSelectedKrsIds((prev) => {
        const next = new Set(prev);
        for (const stud of list) next.add(stud.krsId);
        return next;
      });
    }
  };

  const selectedCount = () => {
    const sel = selectedKrsIds();
    return tableStudents().filter((stud) => sel.has(stud.krsId)).length;
  };

  const selectedClassDetails = () => classes()?.find((c) => c.id === selectedKelasId()) || null;
  const isClassLocked = () => selectedClassDetails()?.isLocked || false;
  const isRowEditable = (stud: Pick<NilaiMahasiswa, 'isWithheld'>) => !isClassLocked() || Boolean(stud.isWithheld);
  const canManageWithheld = () => auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur']);
  const [withholdLoading, setWithholdLoading] = createSignal(false);
  const withheldCount = () => (studentsGrades() || []).filter((stud) => stud.isWithheld).length;
  const hasWithheld = () => withheldCount() > 0;
  const selectedProdiId = () => selectedClassDetails()?.mataKuliah?.programStudiId || null;

  const [konversiRules] = createResource(
    () => ({ prodiId: selectedProdiId() }),
    async ({ prodiId }) => {
      try {
        const rules = await khsController.getAllKonversi();
        const prodiRules = rules.filter((r) => r.programStudiId === prodiId);
        return prodiRules.length > 0 ? prodiRules : rules.filter((r) => r.programStudiId === null);
      } catch {
        return [];
      }
    },
  );

  const isRulesMissing = () => Boolean(selectedKelasId() && (konversiRules()?.length || 0) === 0);

  // 4. Load RPS Rencana Evaluasi for the selected class's Mata Kuliah
  const [rencanaEvals] = createResource(
    () => {
      const kelas = selectedClassDetails();
      return kelas ? kelas.mataKuliahId : null;
    },
    async (mkId) => {
      if (!mkId) return [];
      try {
        return await rpsController.getRencanaEvaluasi(mkId);
      } catch {
        return [];
      }
    },
  );

  // Sync components to editable list
  createEffect(() => {
    const list = components();
    if (list && list.length > 0) {
      setEditableComponents(
        list.map((c) => ({
          id: c.id,
          name: c.nama,
          bobot: c.bobot,
          metodeAgregasi: c.metodeAgregasi ?? 'BOBOT',
        })),
      );
    } else {
      setEditableComponents([]);
    }
  });

  // Sync student grades to input states (preserve draft yang belum disimpan)
  createEffect(() => {
    const sg = studentsGrades();
    if (sg) {
      const dirty = dirtyKeys();
      const initial: Record<string, string> = {};
      for (const stud of sg) {
        if (stud.nilaiKomponen) {
          for (const val of stud.nilaiKomponen) {
            initial[`${stud.krsId}_${val.komponenNilaiId}`] =
              val.nilai !== undefined && val.nilai !== null ? val.nilai.toString() : '';
          }
        }
      }
      setInputGrades((prev) => {
        const next = { ...initial };
        for (const key of dirty) {
          if (key.startsWith('g:')) {
            const rawKey = key.slice(2);
            if (rawKey in prev) next[rawKey] = prev[rawKey];
          }
        }
        return next;
      });
    }
  });

  // Sync student sub-grades to input states (preserve draft)
  createEffect(() => {
    const sg = studentsGrades();
    if (sg) {
      const dirty = dirtyKeys();
      const initial: Record<string, string> = {};
      for (const stud of sg) {
        for (const val of stud.nilaiSub || []) {
          initial[`${stud.krsId}_${val.subKomponenNilaiId}`] =
            val.nilai !== undefined && val.nilai !== null ? val.nilai.toString() : '';
        }
      }
      setInputSubGrades((prev) => {
        const next = { ...initial };
        for (const key of dirty) {
          if (key.startsWith('s:')) {
            const rawKey = key.slice(2);
            if (rawKey in prev) next[rawKey] = prev[rawKey];
          }
        }
        return next;
      });
    }
  });

  // Reset seleksi mahasiswa setiap kelas berganti.
  let lastKelasForSelection: number | null = null;
  createEffect(() => {
    const id = selectedKelasId();
    if (id !== lastKelasForSelection) {
      lastKelasForSelection = id;
      setSelectedKrsIds(new Set<number>());
      setAutoAggKeys(new Set<string>());
    }
  });

  // Komponen default untuk bulk nilai (mode komponen).
  createEffect(() => {
    const comps = validComponents();
    const current = bulkKomponenId();
    if (comps && comps.length > 0) {
      if (current === null || !comps.some((c) => c.id === current)) {
        setBulkKomponenId(comps[0].id ?? null);
      }
    } else {
      setBulkKomponenId(null);
    }
  });

  // Deep-link ?kelas=<id>: pastikan kelas tetap ada di daftar walau di luar halaman filter.
  createEffect(() => {
    const id = selectedKelasId();
    const list = classes();
    if (!id || !list) return;
    if (list.some((c) => c.id === id)) return;
    let cancelled = false;
    kelasKuliahController
      .getById(id)
      .then((detail) => {
        if (cancelled) return;
        setClasses((prev) => [...prev.filter((c) => c.id !== detail.id), detail]);
      })
      .catch(() => {
        /* kelas tidak ditemukan / tanpa akses */
      });
    onCleanup(() => {
      cancelled = true;
    });
  });

  // Helper to add component
  const addComponent = () => {
    setEditableComponents((prev) => [...prev, { name: '', bobot: 0, metodeAgregasi: 'BOBOT' }]);
  };

  // Helper to remove component
  const removeComponent = (index: number) => {
    setEditableComponents((prev) => prev.filter((_, i) => i !== index));
  };

  // Helper to update component fields
  const updateComponentField = (index: number, field: 'name' | 'bobot', value: string | number) => {
    setEditableComponents((prev) =>
      prev.map((item, i) => {
        if (i === index) {
          return {
            ...item,
            [field]: field === 'bobot' ? Math.min(100, Math.max(0, Number(value) || 0)) : value,
          };
        }
        return item;
      }),
    );
  };

  // Ubah metode agregasi sub-komponen (bobot vs nilai tertinggi) untuk satu komponen.
  const updateComponentAggregation = (index: number, mode: MetodeAgregasiKomponen) => {
    setEditableComponents((prev) => prev.map((item, i) => (i === index ? { ...item, metodeAgregasi: mode } : item)));
  };

  // Save component list to backend
  const handleSaveComponents = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) {
      toast.showToast('Silakan pilih kelas kuliah terlebih dahulu.', 'error');
      return;
    }

    const list = editableComponents();
    const totalBobot = list.reduce((sum, item) => sum + item.bobot, 0);
    if (totalBobot !== 100) {
      toast.showToast('Total bobot komponen nilai harus tepat 100%.', 'error');
      return;
    }

    for (const comp of list) {
      if (!comp.name.trim()) {
        toast.showToast('Nama komponen tidak boleh kosong.', 'error');
        return;
      }
    }

    try {
      await khsController.saveKomponen(
        kelasId,
        list.map((c) => ({ id: c.id, nama: c.name, bobot: c.bobot, metodeAgregasi: c.metodeAgregasi })),
      );
      toast.showToast('Bobot komponen berhasil disimpan. Nilai yang ada tetap dipertahankan.', 'success');
      refetchComponents();
      refetchStudentsGrades();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan komponen.', 'error');
    }
  };

  // Import weights from RPS Rencana Evaluasi
  const handleImportFromRps = () => {
    const list = rencanaEvals();
    if (list && list.length > 0) {
      const totalRpsBobot = list.reduce((sum, item) => sum + Number(item.bobotEvaluasi), 0);
      const existingByName = new Map((components() || []).map((c) => [c.nama.trim().toLowerCase(), c.id]));
      setEditableComponents(
        list.map((item) => {
          const existingId = existingByName.get(item.namaEvaluasi.trim().toLowerCase());
          const existing = (components() || []).find((c) => c.id === existingId);
          return {
            id: existingId,
            name: item.namaEvaluasi,
            bobot: Number(item.bobotEvaluasi),
            metodeAgregasi: existing?.metodeAgregasi ?? 'BOBOT',
          };
        }),
      );
      toast.showToast(
        `Berhasil mengimpor ${list.length} komponen dari RPS (Total Bobot: ${totalRpsBobot}%).`,
        'success',
      );
    } else {
      toast.showToast('Tidak ada rencana evaluasi di RPS untuk mata kuliah ini.', 'info');
    }
  };

  // Dirty-tracking draft (mencegah refetch menimpa ketikan yang belum disimpan)
  const markDirty = (key: string) =>
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });

  const clearDirty = (...prefixes: string[]) =>
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      for (const key of next) {
        if (prefixes.some((p) => key.startsWith(p))) next.delete(key);
      }
      return next;
    });

  const dirtyCount = () => dirtyKeys().size;
  const isDirty = (key: string) => dirtyKeys().has(key);

  // A4b: batalkan semua draft yang belum disimpan, kembalikan ke nilai server.
  const handleDiscardChanges = () => {
    if (dirtyCount() === 0) return;
    if (!confirm('Batalkan semua perubahan yang belum disimpan dan kembalikan ke nilai tersimpan?')) return;
    clearDirty('a:', 'g:', 's:');
    setAutoAggKeys(new Set<string>());
    refetchStudentsGrades();
    toast.showToast('Perubahan yang belum disimpan dibatalkan.', 'info');
  };

  // Handle student grade change
  const handleGradeChange = (krsId: number, komponenNilaiId: number, value: string) => {
    // Only allow numbers, dot, and comma
    const sanitized = value.replace(/[^0-9.,]/g, '');
    markDirty(`g:${krsId}_${komponenNilaiId}`);
    setInputGrades((prev) => ({
      ...prev,
      [`${krsId}_${komponenNilaiId}`]: sanitized,
    }));
    // Ketikan manual bukan lagi nilai otomatis dari popup.
    setAutoAggKeys((prev) => {
      const next = new Set(prev);
      next.delete(`${krsId}_${komponenNilaiId}`);
      return next;
    });
  };

  // Draft nilai sub-komponen dari popup (belum dikirim ke server).
  const handleSubDraftSave = (krsId: number, komponenId: number, values: Record<number, string>) => {
    setInputSubGrades((prev) => {
      const next = { ...prev };
      for (const [subId, val] of Object.entries(values)) next[`${krsId}_${subId}`] = val;
      return next;
    });
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      for (const subId of Object.keys(values)) next.add(`s:${krsId}_${subId}`);
      return next;
    });

    // Hitung agregat sub → sinkronkan ke nilai level komponen (L1).
    const subs = subsByKomponen().get(komponenId) ?? [];
    const entries: WeightedEntry[] = [];
    let weight = 0;
    let missing = 0;
    for (const sub of subs) {
      if (sub.id === undefined) continue;
      const n = parseGradeInput(values[sub.id]);
      if (n === null) {
        missing += 1;
        continue;
      }
      entries.push({ value: n, weight: Number(sub.bobot) });
      weight += Number(sub.bobot);
    }
    const complete = missing === 0 && weight === 100;
    const autoValue = complete ? formatHalfUp(computeWeightedScore(entries, 100, 2), 2) : '0';
    const l1Key = `${krsId}_${komponenId}`;
    setInputGrades((prev) => ({ ...prev, [l1Key]: autoValue }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(`g:${l1Key}`);
      return next;
    });
    setAutoAggKeys((prev) => {
      const next = new Set(prev);
      next.add(l1Key);
      return next;
    });
    toast.showToast(
      complete
        ? `Agregat Σ ${autoValue} disalin ke nilai komponen. Klik Simpan untuk mengirim ke server.`
        : 'Sub-komponen belum lengkap — nilai komponen diisi 0. Klik Simpan untuk mengirim ke server.',
      'info',
    );
  };

  const openSubPopup = (student: NilaiMahasiswa, komponen: KomponenNilai & { id: number }) => {
    const subs = subsByKomponen().get(komponen.id) ?? [];
    const initial: Record<number, string> = {};
    const storedValues: Record<number, string> = {};
    for (const sub of subs) {
      if (sub.id === undefined) continue;
      initial[sub.id] = inputSubGrades()[`${student.krsId}_${sub.id}`] ?? '';
      const stored = (student.nilaiSub || []).find((v) => v.subKomponenNilaiId === sub.id);
      storedValues[sub.id] = stored?.nilai !== undefined && stored?.nilai !== null ? stored.nilai.toString() : '';
    }
    setSubPopup({ student, komponen, subs, initial, storedValues });
  };

  const parseGradeInput = (raw: string | undefined): number | null => {
    const cleaned = raw ? raw.replace(',', '.') : '';
    if (cleaned === '' || isNaN(Number(cleaned))) return null;
    return Number(cleaned);
  };

  const componentHasSub = (komponenId: number) => (subsByKomponen().get(komponenId) || []).length > 0;

  // Bulk"nilai awal": hanya mengisi sel yang masih kosong untuk mahasiswa terpilih.
  const handleBulkApply = () => {
    const sel = selectedKrsIds();
    if (sel.size === 0) {
      toast.showToast('Pilih minimal satu mahasiswa terlebih dahulu.', 'error');
      return;
    }

    const val = parseGradeInput(bulkValue());
    if (val === null || val < 0 || val > nilaiEnvelope().max) {
      toast.showToast(`Nilai awal harus numerik 0-${nilaiEnvelope().max}.`, 'error');
      return;
    }

    const list = tableStudents() || [];
    let filled = 0;
    let skipped = 0;

    const komponenId = bulkKomponenId();
    if (!komponenId) {
      toast.showToast('Pilih komponen terlebih dahulu.', 'error');
      return;
    }
    const targets: number[] = [];
    for (const stud of list) {
      if (!sel.has(stud.krsId)) continue;
      if (isKomponenCellEmpty(stud, komponenId)) {
        filled += 1;
        targets.push(stud.krsId);
      } else skipped += 1;
    }
    setInputGrades((prev) => {
      const next = { ...prev };
      for (const krsId of targets) next[`${krsId}_${komponenId}`] = String(val);
      return next;
    });
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      for (const krsId of targets) next.add(`g:${krsId}_${komponenId}`);
      return next;
    });
    setAutoAggKeys((prev) => {
      const next = new Set(prev);
      for (const krsId of targets) next.delete(`${krsId}_${komponenId}`);
      return next;
    });

    toast.showToast(`Terisi ${filled}, dilewati ${skipped} (sudah ada nilai).`, filled > 0 ? 'success' : 'info');
  };

  const clearSelection = () => {
    setSelectedKrsIds(new Set<number>());
    setBulkValue('');
  };

  const komponenAggLabel = (krsId: number, komponenId: number, bobot: number) => {
    void bobot;
    const l1Key = `${krsId}_${komponenId}`;
    const direct = parseGradeInput(inputGrades()[l1Key]);
    const isAuto = autoAggKeys().has(l1Key);
    if (direct !== null && isAuto) return `Σ ${formatHalfUp(direct, 2)}`;
    if (direct !== null) return `override ${formatHalfUp(direct, 2)}`;
    const result = getDynamicKomponenScore(krsId, komponenId, 0);
    if (result.complete && result.score !== null) return `Σ ${formatHalfUp(result.score, 2)}`;
    return '–';
  };

  // Hitung agregat sub dari draft saat ini (delegasi ke getDynamicKomponenScore,
  // abaikan nilai L1 yang mungkin sedang di-override).
  const computeAutoL1Value = (krsId: number, komponenId: number): string => {
    const grades = { ...inputGrades() };
    delete grades[`${krsId}_${komponenId}`];
    const result = getDynamicKomponenScore(krsId, komponenId, 0, grades, inputSubGrades());
    return result.complete && result.score !== null ? formatHalfUp(result.score, 2) : '';
  };

  // Kembalikan L1 ke nilai otomatis (agregat sub) setelah override.
  const resetL1ToAuto = (krsId: number, komponenId: number) => {
    const l1Key = `${krsId}_${komponenId}`;
    setInputGrades((prev) => ({ ...prev, [l1Key]: computeAutoL1Value(krsId, komponenId) }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(`g:${l1Key}`);
      return next;
    });
    setAutoAggKeys((prev) => {
      const next = new Set(prev);
      next.add(l1Key);
      return next;
    });
    setOverrideL1Key(null);
  };

  const beginL1Override = (krsId: number, komponenId: number, locked: boolean = isClassLocked()) => {
    if (locked) return;
    setOverrideL1Key(`${krsId}_${komponenId}`);
  };

  // Nilai level-1 suatu komponen: override langsung menang, fallback agregasi sub.
  const getDynamicKomponenScore = (
    krsId: number,
    komponenId: number,
    bobot: number,
    grades: Record<string, string> = inputGrades(),
    subGrades: Record<string, string> = inputSubGrades(),
  ) => {
    void bobot;
    const directGrade = parseGradeInput(grades[`${krsId}_${komponenId}`]);
    if (directGrade !== null) {
      return { score: directGrade, complete: true };
    }

    const subs = subsByKomponen().get(komponenId) || [];
    if (subs.length > 0) {
      const entries: WeightedEntry[] = [];
      let weight = 0;
      let missing = 0;
      for (const sub of subs) {
        const grade = parseGradeInput(subGrades[`${krsId}_${sub.id}`]);
        if (grade === null) {
          missing += 1;
          continue;
        }
        entries.push({ value: grade, weight: Number(sub.bobot) });
        weight += Number(sub.bobot);
      }
      if (missing === 0 && weight === 100) {
        return { score: computeWeightedScore(entries, 100, 2), complete: true };
      }
    }

    return { score: null, complete: false };
  };

  const getDynamicFinalGrade = (
    stud: { krsId: number },
    grades: Record<string, string> = inputGrades(),
    subGrades: Record<string, string> = inputSubGrades(),
  ) => {
    const list = validComponents();
    if (!list || list.length === 0) return null;

    const entries: WeightedEntry[] = [];
    let totalBobot = 0;
    for (const c of list) {
      const result = getDynamicKomponenScore(stud.krsId, c.id, c.bobot, grades, subGrades);
      if (!result.complete || result.score === null) return null;
      entries.push({ value: result.score, weight: c.bobot });
      totalBobot += c.bobot;
    }

    if (totalBobot !== 100) return null;

    const finalScore = computeWeightedScore(entries, 100, 2);

    let huruf = 'E';
    const rules = konversiRules();
    if (rules && rules.length > 0) {
      for (const rule of rules) {
        const min = parseFloat(rule.nilaiMin.toString());
        const max = parseFloat(rule.nilaiMax.toString());
        if (finalScore >= min && finalScore <= max) {
          huruf = rule.nilaiHuruf;
          break;
        }
      }
    } else {
      if (finalScore >= 80) huruf = 'A';
      else if (finalScore >= 75) huruf = 'B+';
      else if (finalScore >= 70) huruf = 'B';
      else if (finalScore >= 65) huruf = 'C+';
      else if (finalScore >= 60) huruf = 'C';
      else if (finalScore >= 50) huruf = 'D';
    }

    return {
      score: finalScore,
      huruf,
    };
  };

  // Mahasiswa yang NA-nya belum lengkap (kandidat utama penarikan rilis).
  const incompleteVisibleStudents = createMemo(() =>
    (visibleStudents() || []).filter((stud) => getDynamicFinalGrade(stud) === null),
  );
  const incompleteNotWithheld = createMemo(() => incompleteVisibleStudents().filter((stud) => !stud.isWithheld));

  // ===== Envelope & validasi visual =====
  const nilaiEnvelope = createMemo(() => {
    const rules = konversiRules() || [];
    let max = Number.NEGATIVE_INFINITY;
    for (const r of rules) {
      const m = parseFloat(String(r.nilaiMax));
      if (Number.isFinite(m) && m > max) max = m;
    }
    const maxVal = Number.isFinite(max) && max > 0 ? (max <= 10 ? 10 : 100) : 100;
    return { min: 0, max: maxVal };
  });

  const isCellInvalid = (raw: string | undefined): boolean => {
    const n = parseGradeInput(raw);
    if (n === null) return false;
    return n < nilaiEnvelope().min || n > nilaiEnvelope().max;
  };

  // ===== Export helpers (client-side) =====
  const toNum = (v: string | number | null | undefined): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  const pendingPrecisionSummary = createMemo(() => {
    if (dirtyCount() > 0) return { count: 0, hurufChanged: 0 };
    const list = studentsGrades() || [];
    let count = 0;
    let hurufChanged = 0;
    for (const stud of list) {
      const stored = toNum(stud.nilaiAngka);
      if (stored === null) continue;
      const live = getDynamicFinalGrade(stud);
      if (!live) continue;
      const diff = Math.abs(roundHalfUp(live.score - stored, 2));
      if (live.score !== stored && diff > 0 && diff <= 0.011) {
        count++;
        if (stud.nilaiHuruf && stud.nilaiHuruf.trim() !== live.huruf) {
          hurufChanged++;
        }
      }
    }
    return { count, hurufChanged };
  });

  // Nilai tersimpan level-1: override langsung menang, fallback agregasi sub tersimpan.
  const storedKomponenScore = (stud: NilaiMahasiswa, komponenId: number): number | null => {
    const l1 = (stud.nilaiKomponen || []).find((v) => v.komponenNilaiId === komponenId);
    if (l1) return toNum(l1.nilai);
    const subs = subsByKomponen().get(komponenId) || [];
    if (subs.length === 0) return null;
    const entries: WeightedEntry[] = [];
    let weight = 0;
    let missing = 0;
    for (const sub of subs) {
      const raw = (stud.nilaiSub || []).find((v) => v.subKomponenNilaiId === sub.id);
      const n = toNum(raw?.nilai);
      if (n === null) {
        missing += 1;
        continue;
      }
      entries.push({ value: n, weight: Number(sub.bobot) });
      weight += Number(sub.bobot);
    }
    if (missing === 0 && weight === 100) return computeWeightedScore(entries, 100, 2);
    return null;
  };

  const exportFilename = () => {
    const k = selectedClassDetails();
    const kode = k?.mataKuliah?.kode || 'MK';
    const kelas = k?.namaKelas || 'Kelas';
    const periode = k?.periodeId || selectedPeriodeId() || '';
    return `Nilai_${kode}_${kelas}_${periode}`.replace(/[^A-Za-z0-9_-]+/g, '_');
  };

  const buildRingkasanColumns = (): ExportColumn[] => {
    const comps = validComponents();
    return [
      { header: 'NIM', accessor: 'nim' },
      { header: 'Nama', accessor: 'nama' },
      ...comps.map((c) => ({
        header: `${c.nama} (${c.bobot}%)`,
        accessor: (r: Record<string, unknown>) => (r[`komp_${c.id}`] as string | number) ?? '-',
      })),
      { header: 'Nilai Akhir', accessor: 'nilaiAkhir' },
      { header: 'Huruf', accessor: 'huruf' },
      { header: 'Indeks', accessor: 'indeks' },
      { header: 'Status', accessor: 'status' },
      { header: 'Sisa Kosong', accessor: 'sisaKosong' },
    ];
  };

  const buildRingkasanRows = (data: NilaiMahasiswa[]): Record<string, string | number>[] => {
    const comps = validComponents();
    return data.map((d) => {
      const row: Record<string, string | number> = { nim: d.nim, nama: d.nama };
      let kosong = 0;
      for (const c of comps) {
        const score = storedKomponenScore(d, c.id);
        row[`komp_${c.id}`] = score === null ? '-' : score;
        if (score === null) kosong += 1;
      }
      row.nilaiAkhir = d.nilaiAngka ?? '-';
      row.huruf = d.nilaiHuruf ?? '-';
      row.indeks = d.nilaiIndeks ?? '-';
      row.status =
        d.nilaiAngka !== null && d.nilaiAngka !== undefined && d.nilaiAngka !== '' ? 'Lengkap' : 'Belum Lengkap';
      row.sisaKosong = kosong;
      return row;
    });
  };

  const handleExportXLSX = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    setIsExporting(true);
    try {
      const data = (await khsController.getNilaiMahasiswa(kelasId)) || [];
      const comps = validComponents();
      const subs = subComponents() || [];
      const kelas = selectedClassDetails();

      const detailRows: Record<string, string | number>[] = [];
      for (const d of data) {
        for (const c of comps) {
          const subsOf = subs.filter((s) => s.komponenNilaiId === c.id);
          const hasL1 = (d.nilaiKomponen || []).some((v) => v.komponenNilaiId === c.id);
          const agregat = storedKomponenScore(d, c.id) ?? '-';
          if (subsOf.length === 0) {
            detailRows.push({
              nim: d.nim,
              nama: d.nama,
              komponen: c.nama,
              bobotKomponen: c.bobot,
              sub: '—',
              bobotSub: '—',
              nilai: agregat,
              agregat,
              sumber: hasL1 ? 'L1' : 'L2',
            });
          } else {
            for (const s of subsOf) {
              const raw = (d.nilaiSub || []).find((v) => v.subKomponenNilaiId === s.id);
              detailRows.push({
                nim: d.nim,
                nama: d.nama,
                komponen: c.nama,
                bobotKomponen: c.bobot,
                sub: s.nama,
                bobotSub: s.bobot,
                nilai: toNum(raw?.nilai) ?? '-',
                agregat,
                sumber: hasL1 ? 'L1' : 'L2',
              });
            }
          }
        }
      }

      const definisiRows: Record<string, string | number>[] = [];
      for (const c of comps) {
        const subsOf = subs.filter((s) => s.komponenNilaiId === c.id);
        if (subsOf.length === 0) {
          definisiRows.push({ komponen: c.nama, bobotKomponen: c.bobot, sub: '—', bobotSub: '—' });
        } else {
          for (const s of subsOf) {
            definisiRows.push({ komponen: c.nama, bobotKomponen: c.bobot, sub: s.nama, bobotSub: s.bobot });
          }
        }
      }

      const metaRows: Record<string, string | number>[] = [
        { keterangan: 'Mata Kuliah', nilai: kelas?.mataKuliah?.nama || '-' },
        { keterangan: 'Kelas', nilai: kelas?.namaKelas || '-' },
        { keterangan: 'Periode', nilai: kelas?.periodeId || selectedPeriodeId() || '-' },
        { keterangan: 'Program Studi', nilai: kelas?.mataKuliah?.programStudi?.nama || '-' },
        { keterangan: 'Total Mahasiswa', nilai: data.length },
        { keterangan: 'Rentang Nilai', nilai: `0 - ${nilaiEnvelope().max}` },
        { keterangan: 'Status Kunci', nilai: isClassLocked() ? 'Terkunci' : 'Terbuka' },
        { keterangan: 'Diekspor Pada', nilai: new Date().toLocaleString('id-ID') },
      ];

      exportToExcelMultipleSheets(
        [
          { name: 'Ringkasan', columns: buildRingkasanColumns(), data: buildRingkasanRows(data) },
          {
            name: 'Detail Sub-Komponen',
            columns: [
              { header: 'NIM', accessor: 'nim' },
              { header: 'Nama', accessor: 'nama' },
              { header: 'Komponen', accessor: 'komponen' },
              { header: 'Bobot Komponen (%)', accessor: 'bobotKomponen' },
              { header: 'Sub-Komponen', accessor: 'sub' },
              { header: 'Bobot Sub (%)', accessor: 'bobotSub' },
              { header: 'Nilai', accessor: 'nilai' },
              { header: 'Agregat Komponen', accessor: 'agregat' },
              { header: 'Sumber', accessor: 'sumber' },
            ],
            data: detailRows,
          },
          {
            name: 'Definisi',
            columns: [
              { header: 'Komponen', accessor: 'komponen' },
              { header: 'Bobot Komponen (%)', accessor: 'bobotKomponen' },
              { header: 'Sub-Komponen', accessor: 'sub' },
              { header: 'Bobot Sub (%)', accessor: 'bobotSub' },
            ],
            data: definisiRows,
          },
          {
            name: 'Meta',
            columns: [
              { header: 'Keterangan', accessor: 'keterangan' },
              { header: 'Nilai', accessor: 'nilai' },
            ],
            data: metaRows,
          },
        ],
        exportFilename(),
      );
      toast.showToast('Berhasil mengekspor nilai ke Excel.', 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengekspor nilai.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCSVFile = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    setIsExporting(true);
    try {
      const data = (await khsController.getNilaiMahasiswa(kelasId)) || [];
      exportToCSV(buildRingkasanRows(data), buildRingkasanColumns(), exportFilename());
      toast.showToast('Berhasil mengekspor nilai ke CSV.', 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengekspor nilai.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // Unduh template terisi (kompatibel dengan impor CSV per metode aktif)
  const handleDownloadTemplate = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    setIsExporting(true);
    try {
      const data = (await khsController.getNilaiMahasiswa(kelasId)) || [];
      const comps = validComponents();
      const method = importTemplate();
      const columns: ExportColumn[] = [{ header: 'nim', accessor: 'nim' }];

      if (method === 'akhir') {
        columns.push({ header: 'nilai_akhir', accessor: 'nilai_akhir' });
      } else if (method === 'sub') {
        for (const c of comps) {
          for (const s of subsByKomponen().get(c.id) || []) {
            columns.push({ header: s.nama, accessor: `sub_${s.id}` });
          }
        }
      } else {
        for (const c of comps) {
          columns.push({ header: c.nama, accessor: `komp_${c.id}` });
        }
      }

      const rows = data.map((d) => {
        const row: Record<string, string | number> = { nim: d.nim };
        if (method === 'akhir') {
          row.nilai_akhir = d.nilaiAngka ?? '';
        } else if (method === 'sub') {
          for (const c of comps) {
            for (const s of subsByKomponen().get(c.id) || []) {
              const raw = (d.nilaiSub || []).find((v) => v.subKomponenNilaiId === s.id);
              row[`sub_${s.id}`] = raw ? String(raw.nilai) : '';
            }
          }
        } else {
          for (const c of comps) {
            row[`komp_${c.id}`] = storedKomponenScore(d, c.id) ?? '';
          }
        }
        return row;
      });

      exportToCSV(rows, columns, `${exportFilename()}_template`);
      toast.showToast('Template terisi (CSV) berhasil diunduh.', 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengunduh template.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadExcelTemplate = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    setIsExporting(true);
    try {
      const data = (await khsController.getNilaiMahasiswa(kelasId)) || [];
      const comps = validComponents();
      const method = importTemplate();
      const columns: ExportColumn[] = [{ header: 'nim', accessor: 'nim' }];

      if (method === 'akhir') {
        columns.push({ header: 'nilai_akhir', accessor: 'nilai_akhir' });
      } else if (method === 'sub') {
        for (const c of comps) {
          for (const s of subsByKomponen().get(c.id) || []) {
            columns.push({ header: s.nama, accessor: `sub_${s.id}` });
          }
        }
      } else {
        for (const c of comps) {
          columns.push({ header: c.nama, accessor: `komp_${c.id}` });
        }
      }

      const rows = data.map((d) => {
        const row: Record<string, string | number> = { nim: d.nim };
        if (method === 'akhir') {
          row.nilai_akhir = d.nilaiAngka ?? '';
        } else if (method === 'sub') {
          for (const c of comps) {
            for (const s of subsByKomponen().get(c.id) || []) {
              const raw = (d.nilaiSub || []).find((v) => v.subKomponenNilaiId === s.id);
              row[`sub_${s.id}`] = raw ? String(raw.nilai) : '';
            }
          }
        } else {
          for (const c of comps) {
            row[`komp_${c.id}`] = storedKomponenScore(d, c.id) ?? '';
          }
        }
        return row;
      });

      exportToExcel(rows, columns, `${exportFilename()}_template`);
      toast.showToast('Template terisi (Excel .xlsx) berhasil diunduh.', 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengunduh template.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPDF = async () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    setIsExporting(true);
    try {
      const data = (await khsController.getNilaiMahasiswa(kelasId)) || [];
      const kelas = selectedClassDetails();
      const { kop } = await loadPrintKop();
      const logoDataUrl = await kopLogoDataUrl(kop);
      const periode = kelas?.periodeId || selectedPeriodeId() || '-';
      const pengampu = (kelas?.dosenPengajarKelas || [])
        .map((d) => d.dosen?.nama)
        .filter((n): n is string => Boolean(n))
        .join(', ');

      exportToPDF(
        buildRingkasanRows(data),
        buildRingkasanColumns(),
        exportFilename(),
        'DAFTAR NILAI UJIAN',
        undefined,
        {
          logoDataUrl: logoDataUrl ?? undefined,
          institusi: kop.nama,
          alamat: kop.alamat.join(' · ') || 'Program Pendidikan Vokasi',
          judulDokumen: 'DAFTAR NILAI UJIAN',
          infoLines: [
            `Mata Kuliah: ${kelas?.mataKuliah?.nama || '-'} (${kelas?.mataKuliah?.kode || '-'})`,
            `Kelas: ${kelas?.namaKelas || '-'} | Periode: ${periode}`,
            `Program Studi: ${kelas?.mataKuliah?.programStudi?.nama || '-'}`,
            `Dosen Pengampu: ${pengampu || '-'}`,
            `Rentang Nilai: 0 - ${nilaiEnvelope().max}`,
          ],
          signatures: ['Dosen Pengampu', 'Ketua Program Studi'],
        },
      );
      toast.showToast('Berhasil mengekspor Daftar Nilai Ujian (PDF).', 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengekspor PDF.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // ===== Rekap pra-simpan =====
  // A1: debounce snapshot draft agar rekap tidak dihitung setiap keystroke.
  let rekapDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    const grades = inputGrades();
    const subGrades = inputSubGrades();
    clearTimeout(rekapDebounceTimer);
    rekapDebounceTimer = setTimeout(() => setRekapSnapshot({ grades, subGrades }), 180);
  });
  onCleanup(() => clearTimeout(rekapDebounceTimer));

  const rekapRows = createMemo(() => {
    if (!showRekap()) return [];
    const snap = rekapSnapshot();
    return visibleStudents().map((stud) => {
      const live = getDynamicFinalGrade(stud, snap.grades, snap.subGrades);
      const liveScore = live?.score ?? null;
      const stored = toNum(stud.nilaiAngka);
      const delta = liveScore !== null && stored !== null ? roundHalfUp(liveScore - stored, 2) : null;
      return {
        krsId: stud.krsId,
        nim: stud.nim,
        nama: stud.nama,
        live: liveScore,
        liveHuruf: live?.huruf ?? null,
        stored,
        delta,
      };
    });
  });

  const rekapOverall = createMemo(() => {
    const list = visibleStudents();
    const snap = rekapSnapshot();
    const total = list.length;
    let lengkap = 0;
    for (const stud of list) {
      if (getDynamicFinalGrade(stud, snap.grades, snap.subGrades) !== null) lengkap += 1;
    }
    return { total, lengkap, belum: total - lengkap };
  });

  const rekapKomponen = createMemo(() => {
    if (!showRekap()) return [];
    const snap = rekapSnapshot();
    return validComponents().map((c) => {
      const scores: number[] = [];
      let filled = 0;
      const total = visibleStudents().length;
      for (const stud of visibleStudents()) {
        const res = getDynamicKomponenScore(stud.krsId, c.id, c.bobot, snap.grades, snap.subGrades);
        if (res.complete && res.score !== null) {
          filled += 1;
          scores.push(res.score);
        }
      }
      return {
        id: c.id,
        nama: c.nama,
        bobot: c.bobot,
        filled,
        total,
        min: scores.length ? Math.min(...scores) : null,
        max: scores.length ? Math.max(...scores) : null,
      };
    });
  });

  const displayComponents = createMemo(() => {
    const all = validComponents();
    const focus = focusKomponenId();
    if (focus === null) return all;
    return all.filter((c) => c.id === focus);
  });

  // Save sub-komponen definitions for one component
  const handleSaveSub = async (komponenId: number, list: Array<{ id?: number; nama: string; bobot: number }>) => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;

    try {
      await khsController.saveSubKomponen(kelasId, komponenId, list);
      toast.showToast('Sub-komponen berhasil disimpan. Nilai yang ada tetap dipertahankan.', 'success');
      refetchSubComponents();
      refetchStudentsGrades();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan sub-komponen.', 'error');
    }
  };

  // Save direct component grades (M2) — silent mode untuk auto-save di latar belakang.
  const handleSaveKomponenOnly = async (silent: boolean = false) => {
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    const rawList = targetStudents();
    // Saat kelas terkunci, hanya nilai mahasiswa yang rilisnya ditahan yang boleh diubah.
    const list = isClassLocked() ? rawList.filter((stud) => stud.isWithheld) : rawList;
    if (list.length === 0) {
      if (!silent) {
        toast.showToast(
          isClassLocked()
            ? 'Tidak ada mahasiswa dengan rilis ditahan yang dapat disimpan.'
            : 'Isi minimal satu nilai komponen.',
          'error',
        );
      }
      return;
    }
    const comps = validComponents();
    if (!comps) return;

    const savedKeys: string[] = [];
    const payload = list
      .map((stud) => ({
        krsId: stud.krsId,
        nilaiKomponenList: comps
          .map((c) => {
            const rawVal = inputGrades()[`${stud.krsId}_${c.id}`];
            const parsed = parseGradeInput(rawVal);
            if (parsed !== null) {
              savedKeys.push(`g:${stud.krsId}_${c.id}`);
              return { komponenNilaiId: c.id, nilai: parsed };
            }
            return null;
          })
          .filter((v): v is { komponenNilaiId: number; nilai: number } => v !== null),
      }))
      .filter((item) => item.nilaiKomponenList.length > 0);

    // Draft nilai sub-komponen dari popup tetap dikirim pada metode ini.
    const payloadSub = list
      .map((stud) => ({
        krsId: stud.krsId,
        subNilaiList: comps
          .flatMap((c) => subsByKomponen().get(c.id) || [])
          .map((sub) => {
            if (sub.id === undefined) return null;
            const rawVal = inputSubGrades()[`${stud.krsId}_${sub.id}`];
            const parsed = parseGradeInput(rawVal);
            if (parsed !== null) {
              savedKeys.push(`s:${stud.krsId}_${sub.id}`);
              return { subKomponenNilaiId: sub.id, nilai: parsed };
            }
            return null;
          })
          .filter((v): v is { subKomponenNilaiId: number; nilai: number } => v !== null),
      }))
      .filter((item) => item.subNilaiList.length > 0);

    if (payload.length === 0 && payloadSub.length === 0) {
      if (!silent) toast.showToast('Isi minimal satu nilai komponen.', 'error');
      return;
    }

    if (silent) setAutoSaveStatus('saving');

    try {
      if (payloadSub.length > 0) {
        await khsController.saveNilaiSub(kelasId, payloadSub);
      }
      if (payload.length > 0) {
        await khsController.saveNilaiMahasiswa(kelasId, payload);
      }
      setDirtyKeys((prev) => {
        const next = new Set(prev);
        for (const k of savedKeys) next.delete(k);
        return next;
      });
      setAutoAggKeys(new Set<string>());
      setLastSavedAt(new Date());
      if (silent) {
        setAutoSaveStatus('saved');
      } else {
        toast.showToast('Nilai komponen berhasil disimpan.', 'success');
        setAutoSaveStatus('saved');
      }
      await fetchStudentsGrades(silent);
    } catch (e: unknown) {
      if (silent) {
        setAutoSaveStatus('error');
      } else {
        toast.showToast((e as Error).message || 'Gagal menyimpan nilai komponen.', 'error');
      }
    }
  };

  // Debounced auto-save timer (2.5 detik setelah ketikan terakhir, hanya aktif pada saveMode 'auto')
  let autoSaveTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    const dirty = dirtyCount();
    const locked = isClassLocked();
    const kelasId = selectedKelasId();
    const mode = saveMode();

    if (mode !== 'auto' || locked || !kelasId || dirty === 0) {
      if (autoSaveTimer) clearTimeout(autoSaveTimer);
      return;
    }

    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      void handleSaveKomponenOnly(true);
    }, 2500);
  });

  onCleanup(() => {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
  });

  // Shortcut keyboard global: Ctrl+S / Cmd+S untuk Simpan Manual
  onMount(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (selectedKelasId() && (!isClassLocked() || hasWithheld())) {
          void handleSaveKomponenOnly(false);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    onCleanup(() => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    });
  });

  const importTemplateHeaders = createMemo(() => {
    const method = importTemplate();
    if (method === 'akhir') return ['nim', 'nilai_akhir'];
    const headers = ['nim'];
    if (method === 'sub') {
      for (const c of validComponents()) {
        for (const s of subsByKomponen().get(c.id) || []) headers.push(s.nama);
      }
    } else {
      for (const c of validComponents()) {
        headers.push(c.nama);
      }
    }
    return headers;
  });

  // Impor CSV sesuai metode aktif (header dinamis dari definisi aktual)
  const processImport = async (rows: string[][]) => {
    const kelasId = selectedKelasId();
    const errors: { line: number; error: string }[] = [];
    if (!kelasId) return { successCount: 0, errors: [{ line: 0, error: 'Pilih kelas terlebih dahulu.' }] };
    if (!rows || rows.length === 0) {
      return { successCount: 0, errors: [{ line: 1, error: 'File CSV kosong.' }] };
    }

    const method = importTemplate();
    const students = studentsGrades() || [];
    const nimToKrs = new Map(students.map((s) => [String(s.nim).trim().toLowerCase(), s.krsId]));
    const headerDetected = isHeaderRow(rows[0]?.[0] ?? '', ['nim', 'nilai_akhir', 'nilai']);
    const header = headerDetected ? rows[0].map((h) => String(h).trim().toLowerCase()) : [];
    const dataRows = headerDetected ? rows.slice(1) : rows;

    const resolveKrs = (nim: string | undefined, line: number): number | null => {
      const key = String(nim ?? '')
        .trim()
        .toLowerCase();
      if (!key) {
        errors.push({ line, error: 'NIM kosong.' });
        return null;
      }
      const id = nimToKrs.get(key);
      if (!id) {
        errors.push({ line, error: `NIM ${nim} tidak ditemukan di kelas ini.` });
        return null;
      }
      return id;
    };

    if (method === 'akhir') {
      const col = headerDetected ? header.findIndex((h) => h === 'nilai_akhir' || h === 'nilai') : 1;
      if (col < 0) return { successCount: 0, errors: [{ line: 1, error: 'Kolom"nilai_akhir" tidak ditemukan.' }] };
      const entries: Array<{ krsId: number; nilai: number }> = [];
      const seenKrs = new Set<number>();
      dataRows.forEach((row, i) => {
        const line = (headerDetected ? 2 : 1) + i;
        const krsId = resolveKrs(row[0], line);
        if (!krsId) return;
        if (seenKrs.has(krsId)) {
          errors.push({ line, error: `NIM ${row[0]} muncul lebih dari satu kali.` });
          return;
        }
        seenKrs.add(krsId);
        const nilai = parseGradeInput(row[col]);
        if (nilai === null || nilai < 0 || nilai > nilaiEnvelope().max) {
          errors.push({ line, error: `Nilai akhir harus numerik 0-${nilaiEnvelope().max}.` });
          return;
        }
        entries.push({ krsId, nilai });
      });
      if (entries.length === 0) return { successCount: 0, errors };
      try {
        await khsController.saveNilaiAkhir(kelasId, entries);
        clearDirty('a:');
        refetchStudentsGrades();
        return { successCount: entries.length, errors };
      } catch (e: unknown) {
        errors.push({ line: 0, error: e instanceof Error ? e.message : 'Gagal menyimpan nilai akhir.' });
        return { successCount: 0, errors };
      }
    }

    if (!headerDetected) {
      return {
        successCount: 0,
        errors: [{ line: 1, error: 'Header kolom wajib ada untuk impor ini (contoh: nim,<nama kolom>).' }],
      };
    }

    const comps = validComponents();

    if (method === 'komponen') {
      const nameToComp = new Map<string, number>();
      const ambiguousComp = new Set<string>();
      for (const c of comps) {
        const key = c.nama.trim().toLowerCase();
        if (nameToComp.has(key)) ambiguousComp.add(key);
        else nameToComp.set(key, c.id);
      }
      const colMap: Array<{ col: number; komponenNilaiId: number }> = [];
      for (let col = 1; col < header.length; col++) {
        const name = header[col];
        if (!name) continue;
        if (ambiguousComp.has(name)) {
          errors.push({
            line: 1,
            error: `Nama komponen"${rows[0][col]}" dipakai oleh lebih dari satu komponen — ganti nama agar unik sebelum impor.`,
          });
          continue;
        }
        const id = nameToComp.get(name);
        if (id === undefined) {
          errors.push({
            line: 1,
            error: `Kolom"${rows[0][col]}" tidak cocok dengan komponen manapun.`,
          });
          continue;
        }
        colMap.push({ col, komponenNilaiId: id });
      }
      if (colMap.length === 0) return { successCount: 0, errors };

      const seenComp = new Set<number>();
      for (const entry of colMap) {
        if (seenComp.has(entry.komponenNilaiId)) {
          return {
            successCount: 0,
            errors: [
              {
                line: 1,
                error: `Kolom"${rows[0][entry.col]}" duplikat — setiap komponen hanya boleh muncul satu kali.`,
              },
            ],
          };
        }
        seenComp.add(entry.komponenNilaiId);
      }

      const payload: Array<{
        krsId: number;
        nilaiKomponenList: Array<{ komponenNilaiId: number; nilai: number }>;
      }> = [];
      dataRows.forEach((row, i) => {
        const line = 2 + i;
        const krsId = resolveKrs(row[0], line);
        if (!krsId) return;
        const nilaiKomponenList: Array<{ komponenNilaiId: number; nilai: number }> = [];
        for (const { col, komponenNilaiId } of colMap) {
          const raw = row[col];
          if (raw === undefined || String(raw).trim() === '') continue;
          const nilai = parseGradeInput(raw);
          if (nilai === null || nilai < 0 || nilai > nilaiEnvelope().max) {
            errors.push({ line, error: `Nilai"${rows[0][col]}" harus 0-${nilaiEnvelope().max}.` });
            return;
          }
          nilaiKomponenList.push({ komponenNilaiId, nilai });
        }
        if (nilaiKomponenList.length > 0) payload.push({ krsId, nilaiKomponenList });
      });
      if (payload.length === 0) return { successCount: 0, errors };

      try {
        await khsController.saveNilaiMahasiswa(kelasId, payload);
        clearDirty('g:');
        setAutoAggKeys(new Set<string>());
        refetchStudentsGrades();
        return { successCount: payload.length, errors };
      } catch (e: unknown) {
        errors.push({ line: 0, error: e instanceof Error ? e.message : 'Gagal menyimpan nilai komponen.' });
        return { successCount: 0, errors };
      }
    }

    // method === 'sub'
    const nameToSub = new Map<string, number>();
    const ambiguousSub = new Set<string>();
    for (const c of comps) {
      for (const s of subsByKomponen().get(c.id) || []) {
        const key = s.nama.trim().toLowerCase();
        if (nameToSub.has(key)) ambiguousSub.add(key);
        else nameToSub.set(key, s.id!);
      }
    }
    const colMap: Array<{ col: number; subKomponenNilaiId: number }> = [];
    for (let col = 1; col < header.length; col++) {
      const name = header[col];
      if (!name) continue;
      if (ambiguousSub.has(name)) {
        errors.push({
          line: 1,
          error: `Nama sub-komponen"${rows[0][col]}" dipakai oleh lebih dari satu definisi — ganti nama agar unik sebelum impor.`,
        });
        continue;
      }
      const id = nameToSub.get(name);
      if (id === undefined) {
        errors.push({ line: 1, error: `Kolom"${rows[0][col]}" tidak cocok dengan sub-komponen manapun.` });
        continue;
      }
      colMap.push({ col, subKomponenNilaiId: id });
    }
    if (colMap.length === 0) return { successCount: 0, errors };

    const seenSub = new Set<number>();
    for (const entry of colMap) {
      if (seenSub.has(entry.subKomponenNilaiId)) {
        return {
          successCount: 0,
          errors: [
            {
              line: 1,
              error: `Kolom"${rows[0][entry.col]}" duplikat — setiap sub-komponen hanya boleh muncul satu kali.`,
            },
          ],
        };
      }
      seenSub.add(entry.subKomponenNilaiId);
    }

    const payloadSub: Array<{
      krsId: number;
      subNilaiList: Array<{ subKomponenNilaiId: number; nilai: number }>;
    }> = [];
    dataRows.forEach((row, i) => {
      const line = 2 + i;
      const krsId = resolveKrs(row[0], line);
      if (!krsId) return;
      const subNilaiList: Array<{ subKomponenNilaiId: number; nilai: number }> = [];
      for (const { col, subKomponenNilaiId } of colMap) {
        const raw = row[col];
        if (raw === undefined || String(raw).trim() === '') continue;
        const nilai = parseGradeInput(raw);
        if (nilai === null || nilai < 0 || nilai > nilaiEnvelope().max) {
          errors.push({ line, error: `Nilai"${rows[0][col]}" harus 0-${nilaiEnvelope().max}.` });
          return;
        }
        subNilaiList.push({ subKomponenNilaiId, nilai });
      }
      if (subNilaiList.length > 0) payloadSub.push({ krsId, subNilaiList });
    });
    if (payloadSub.length === 0) return { successCount: 0, errors };
    try {
      await khsController.saveNilaiSub(kelasId, payloadSub);
      clearDirty('s:');
      refetchStudentsGrades();
      return { successCount: payloadSub.length, errors };
    } catch (e: unknown) {
      errors.push({ line: 0, error: e instanceof Error ? e.message : 'Gagal menyimpan nilai sub-komponen.' });
      return { successCount: 0, errors };
    }
  };

  // ===== Pemetaan kolom impor (F3) =====
  const mappingTargetOptions = createMemo(() => {
    const method = importTemplate();
    if (method === 'sub') {
      return (subComponents() || []).map((s) => ({ key: s.nama, label: `Sub: ${s.nama} (${s.bobot}%)` }));
    }
    return validComponents().map((c) => ({ key: c.nama, label: `${c.nama} (${c.bobot}%)` }));
  });

  const mappingKeptColumns = createMemo(() =>
    Object.keys(columnMapping())
      .map(Number)
      .filter((i) => columnMapping()[i] !== '__ignore__')
      .sort((a, b) => a - b),
  );

  const mappingDiagnostics = createMemo(() => {
    const rows = pendingImportRows();
    const errors: { line: number; error: string }[] = [];
    const duplicateTargets: string[] = [];
    if (rows.length < 1) return { errors, duplicateTargets };

    const mapping = columnMapping();
    const targetKeys = Object.values(mapping).filter((k) => k !== '__ignore__' && k !== '__nim__');
    const counts = new Map<string, number>();
    for (const k of targetKeys) counts.set(k, (counts.get(k) || 0) + 1);
    for (const [k, c] of counts.entries()) if (c > 1) duplicateTargets.push(k);

    const nimToKrs = new Map(
      (studentsGrades() || []).map((s) => [String(s.nim).trim().toLowerCase(), s.krsId] as const),
    );
    const kept = Object.keys(mapping)
      .map(Number)
      .filter((i) => mapping[i] !== '__ignore__');

    rows.slice(1).forEach((r, i) => {
      const line = 2 + i;
      const nim = String(r[0] ?? '').trim();
      if (!nim) errors.push({ line, error: 'NIM kosong.' });
      else if (!nimToKrs.has(nim.toLowerCase()))
        errors.push({ line, error: `NIM ${nim} tidak ditemukan di kelas ini.` });
      for (const col of kept) {
        if (col === 0) continue;
        const raw = r[col];
        if (raw === undefined || String(raw).trim() === '') continue;
        const n = parseGradeInput(raw);
        if (n === null || n < nilaiEnvelope().min || n > nilaiEnvelope().max) {
          errors.push({
            line,
            error: `Kolom"${rows[0][col] ?? col}" -> ${mapping[col]}: nilai harus ${nilaiEnvelope().min}-${nilaiEnvelope().max}.`,
          });
        }
      }
    });

    return { errors, duplicateTargets };
  });

  const buildNormalizedImportRows = (): string[][] => {
    const rows = pendingImportRows();
    const mapping = columnMapping();
    const kept = mappingKeptColumns();
    const headerRow = kept.map((i) => (i === 0 ? 'nim' : mapping[i]));
    const dataRows = rows.slice(1).map((r) => kept.map((i) => r[i] ?? ''));
    return [headerRow, ...dataRows];
  };

  const handleDownloadImportErrors = () => {
    const errors = mappingDiagnostics().errors;
    if (errors.length === 0) return;
    exportToCSV(
      errors.map((e) => ({ baris: e.line, kendala: e.error })),
      [
        { header: 'Baris', accessor: 'baris' },
        { header: 'Kendala', accessor: 'kendala' },
      ],
      'error_impor_nilai',
    );
  };

  // Wrapper dipakai ImportCsvModal: bila header perlu dipetakan, buka panel pemetaan.
  const handleImportNilais = async (
    rows: string[][],
    mode: string,
  ): Promise<{ successCount: number; errors: { line: number; error: string }[] }> => {
    void mode;
    const method = importTemplate();
    const headerDetected = isHeaderRow(rows[0]?.[0] ?? '', ['nim', 'nilai_akhir', 'nilai']);
    if (method === 'akhir' || !headerDetected || rows.length < 2) {
      return processImport(rows);
    }

    const targets = mappingTargetOptions();
    const header = rows[0].map((h) => String(h).trim().toLowerCase());
    const mapping: Record<number, string> = { 0: '__nim__' };
    for (let i = 1; i < header.length; i++) {
      const match = targets.find((t) => t.key.trim().toLowerCase() === header[i]);
      mapping[i] = match ? match.key : '__ignore__';
    }
    setColumnMapping(mapping);
    setPendingImportRows(rows);
    setShowImportModal(false);
    setShowMappingModal(true);
    return {
      successCount: 0,
      errors: [{ line: 1, error: 'Silakan lengkapi pemetaan kolom pada panel yang terbuka.' }],
    };
  };

  const handleConfirmMapping = async () => {
    const diag = mappingDiagnostics();
    if (diag.duplicateTargets.length > 0) {
      toast.showToast(`Target terpetakan lebih dari sekali: ${diag.duplicateTargets.join(', ')}`, 'error');
      return;
    }
    const mappedCount = mappingKeptColumns().filter((i) => i !== 0).length;
    if (mappedCount === 0) {
      toast.showToast('Petakan minimal satu kolom ke komponen/sub-komponen.', 'error');
      return;
    }
    const normalized = buildNormalizedImportRows();
    setShowMappingModal(false);
    setPendingImportRows([]);
    setColumnMapping({});
    await processImport(normalized);
  };

  const handleCloseMapping = () => {
    setShowMappingModal(false);
    setPendingImportRows([]);
    setColumnMapping({});
  };

  const handleSetWithheld = async (krsIds: number[], withheld: boolean) => {
    const kelasId = selectedKelasId();
    if (!kelasId || krsIds.length === 0 || withholdLoading()) return;

    const names = (studentsGrades() || []).filter((stud) => krsIds.includes(stud.krsId)).map((stud) => stud.nama);
    const preview = names.slice(0, 5).join(', ') + (names.length > 5 ? `, +${names.length - 5} lainnya` : '');
    const confirmMsg = withheld
      ? `Tarik rilis nilai untuk ${krsIds.length} mahasiswa (${preview})?\n\nNilai akan disembunyikan dari KHS/Transkrip mahasiswa dan dikecualikan dari IPS/IPK sampai rilis dikembalikan.`
      : `Rilis ulang nilai untuk ${krsIds.length} mahasiswa (${preview})?\n\nNilai kembali terlihat di KHS/Transkrip dan dihitung ke IPS/IPK mahasiswa.`;
    if (!confirm(confirmMsg)) return;

    setWithholdLoading(true);
    try {
      const res = await khsController.setNilaiWithheld(kelasId, krsIds, withheld);
      toast.showToast(
        withheld
          ? `Rilis nilai ${res.updatedCount} mahasiswa berhasil ditahan.`
          : `Rilis nilai ${res.updatedCount} mahasiswa berhasil dikembalikan.`,
        'success',
      );
      await refetchStudentsGrades();
      if (!withheld) {
        const releasedIds = new Set(res.krsIds);
        setSelectedKrsIds((prev) => {
          const nextSel = new Set(prev);
          for (const id of releasedIds) nextSel.delete(id);
          return nextSel;
        });
      }
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengubah status rilis nilai.', 'error');
    } finally {
      setWithholdLoading(false);
    }
  };

  const handleLockKelas = async () => {
    const id = selectedKelasId();
    if (!id) return;

    // Cek kelengkapan nilai mahasiswa
    const students = visibleStudents() || [];
    let incompleteCount = 0;
    for (const stud of students) {
      const finalRes = getDynamicFinalGrade(stud);
      if (finalRes === null) incompleteCount++;
    }

    let confirmMsg =
      'Apakah Anda yakin ingin mengunci & merilis nilai kelas ini? Setelah dikunci, nilai menjadi FINAL dan resmi dapat dilihat oleh mahasiswa di KHS/Transkrip.';
    if (incompleteCount > 0) {
      confirmMsg = `PERINGATAN: Terdapat ${incompleteCount} dari ${students.length} mahasiswa yang nilainya BELUM LENGKAP.\n\nJika dikunci sekarang, mahasiswa hanya dapat melihat nilai yang sudah difinalisasi. Apakah Anda yakin ingin tetap mengunci & merilis nilai kelas ini?`;
    }

    if (!confirm(confirmMsg)) return;

    try {
      await khsController.lockKelas(id);
      toast.showToast('Nilai kelas berhasil dikunci dan dirilis (FINAL)!', 'success');
      refetchStudentsGrades();
      refetchClasses();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengunci kelas.', 'error');
    }
  };

  const handleUnlockKelas = async () => {
    const id = selectedKelasId();
    if (!id) return;
    if (
      !confirm(
        'Apakah Anda yakin ingin membuka kunci nilai kelas ini? Setelah dibuka, komponen dan nilai dapat diubah kembali.',
      )
    )
      return;

    try {
      await khsController.unlockKelas(id);
      toast.showToast('Kunci nilai kelas berhasil dibuka!', 'success');
      refetchStudentsGrades();
      refetchClasses();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membuka kunci kelas.', 'error');
    }
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6 pb-28">
        {/* Header */}
        <div class="bg-white p-6 rounded-2xl border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-extrabold text-secondary-800 tracking-tight dark:text-white">Input Nilai Kelas</h1>
            <p class="text-sm text-secondary-500">
              Kelola komposisi komponen nilai dan input nilai mahasiswa per kelas kuliah
            </p>
          </div>
          <Show when={canRecalcPrecision()}>
            <button
              type="button"
              onClick={() => {
                setRecalcModalKelasId(null);
                setRecalcModalOpen(true);
              }}
              class="px-4 py-2 rounded-full border border-[#e0e0e0] bg-[#fafafc] hover:bg-secondary-100 text-[#1d1d1f] text-xs font-semibold active:scale-95 transition-all flex items-center gap-1.5 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white dark:hover:bg-secondary-700"
            >
              <span>↻ Hitung Ulang Nilai</span>
            </button>
          </Show>
        </div>

        {/* Class Selection Card */}
        <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 dark:bg-secondary-900 dark:border-secondary-800">
          <h3 class="font-bold text-secondary-700 text-sm">Pilih Kelas Kuliah</h3>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SearchableSelect
              label="Periode Semester"
              value={selectedPeriodeId()}
              onChange={(val) => {
                setSelectedPeriodeId(String(val));
                setSelectedKelasId(null);
              }}
              options={
                (periodes() || []).map((p: { id: string; nama: string; aktif?: boolean }) => ({
                  label: `${p.nama} (${p.id})${p.aktif ? ' - Aktif' : ''}`,
                  value: p.id,
                })) || []
              }
              placeholder="-- Pilih Periode --"
            />
            <SearchableSelect
              label="Program Studi"
              value={filterProdiId() ?? ''}
              onChange={(val) => {
                setFilterProdiId(val ? Number(val) : null);
                setSelectedKelasId(null);
              }}
              options={
                (prodis() || []).map((p: Prodi) => ({
                  label: `${p.nama} (${p.jenjang})`,
                  value: p.id,
                })) || []
              }
              placeholder="-- Semua Program Studi --"
            />
            <SearchableSelect
              label="Kelas Kuliah"
              value={selectedKelasId() || ''}
              onChange={(val) => {
                setSelectedKelasId(val ? Number(val) : null);
                setSelectedRombelId(null);
              }}
              options={
                classes()?.map((item) => ({
                  label: `${item.mataKuliah?.kode ? `${item.namaKelas} - ` : ''}${item.mataKuliah?.nama || 'Mata Kuliah'} (${item.mataKuliah?.kode || 'Kode MK'}) - Periode ${item.periodeId}`,
                  value: item.id,
                })) || []
              }
              placeholder="-- Pilih / Cari Kelas Kuliah --"
              onSearch={handleKelasSearch}
              isLoading={classesLoading()}
              hasMore={classesHasMore()}
              onLoadMore={handleKelasLoadMore}
            />
          </div>
        </div>

        <Show when={isRulesMissing()}>
          <div class="bg-rose-50 border border-rose-200 text-rose-700 p-5 rounded-2xl text-xs font-semibold flex flex-col gap-1.5 dark:bg-rose-900/30 dark:text-rose-400">
            <span class="font-bold flex items-center gap-1.5 text-rose-800 text-sm">
              ⚠ Peringatan: Aturan Konversi Belum Ditetapkan
            </span>
            <span>
              Aturan konversi nilai belum ditetapkan untuk program studi ini atau secara global. Silakan hubungi Admin
              untuk menetapkan aturan konversi di tab Aturan Konversi (halaman KHS) terlebih dahulu agar penginputan
              nilai dapat diproses dengan benar.
            </span>
          </div>
        </Show>

        <Show
          when={selectedKelasId()}
          fallback={
            <div class="bg-white p-12 rounded-2xl border border-secondary-100 text-center text-secondary-400 dark:bg-secondary-900 dark:border-secondary-800">
              Silakan pilih kelas kuliah terlebih dahulu untuk mengelola komponen dan nilai.
            </div>
          }
        >
          <Suspense fallback={<TableLoadingFallback />}>
            <Show when={selectedRombelId() && currentRombel()}>
              <div class="flex flex-col gap-3 mb-6">
                <div class="bg-action-50 border border-brand-200 text-action p-4 rounded-2xl text-xs flex flex-wrap items-center justify-between gap-3 dark:bg-brand-900/30 dark:text-brand-300 dark:border-brand-800">
                  <div class="flex flex-col gap-0.5">
                    <span class="font-bold text-sm">Mode Rombel: {currentRombel()?.namaGroup}</span>
                    <span>
                      Menampilkan {visibleStudents().length} dari {(studentsGrades() || []).length} mahasiswa KRS pada
                      kelas ini.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRombelId(null)}
                    class="px-3 py-1.5 rounded-full bg-white text-action border border-brand-300 font-semibold hover:bg-action-100 active:scale-95 transition-all dark:bg-secondary-800 dark:text-brand-300 dark:border-brand-700"
                  >
                    Tampilkan semua mahasiswa
                  </button>
                </div>
                <Show when={rombelNonKrs().length > 0}>
                  <div class="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-2xl text-xs flex flex-col gap-1 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800">
                    <span class="font-bold">
                      Peringatan: {rombelNonKrs().length} anggota rombel belum terdaftar KRS
                    </span>
                    <span>
                      Mahasiswa berikut tidak memiliki KRS di kelas induk sehingga nilainya tidak dapat disimpan lewat
                      halaman ini:
                    </span>
                    <span class="font-medium">
                      {rombelNonKrs()
                        .map((m) => m.mahasiswa?.nama || `#${m.mahasiswaId}`)
                        .join(', ')}
                    </span>
                  </div>
                </Show>
              </div>
            </Show>

            {/* Rekap Pra-Simpan */}
            <div class="bg-white rounded-2xl border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800">
              <button
                type="button"
                onClick={() => setShowRekap((v) => !v)}
                class="w-full flex items-center justify-between px-6 py-4 text-left active:scale-[0.995] transition-transform"
              >
                <span class="flex flex-wrap items-center gap-2">
                  <h3 class="font-bold text-secondary-800 dark:text-white text-sm">Rekap Pra-Simpan</h3>
                  <span class="text-[11px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-600 font-semibold dark:bg-secondary-800 dark:text-secondary-300">
                    {rekapOverall().lengkap}/{rekapOverall().total} lengkap
                  </span>
                  <span class="text-[11px] px-2 py-0.5 rounded-full bg-action-50 text-action font-semibold dark:bg-brand-900/30 dark:text-brand-300">
                    Rentang {nilaiEnvelope().min}-{nilaiEnvelope().max}
                  </span>
                  <Show when={dirtyCount() > 0}>
                    <span class="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold dark:bg-amber-900/30 dark:text-amber-400">
                      {dirtyCount()} sel belum disimpan
                    </span>
                  </Show>
                </span>
                <span class="text-secondary-400 text-xs">{showRekap() ? '▲' : '▼'}</span>
              </button>
              <Show when={showRekap()}>
                <div class="px-6 pb-6 flex flex-col gap-5 border-t border-secondary-100 dark:border-secondary-800 pt-4">
                  <Show when={!isClassLocked()}>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/50 p-3">
                        <p class="text-[10px] uppercase tracking-wider text-secondary-400 font-bold">Mahasiswa</p>
                        <p class="text-lg font-bold text-secondary-800 dark:text-white">{rekapOverall().total}</p>
                      </div>
                      <div class="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3">
                        <p class="text-[10px] uppercase tracking-wider text-emerald-600 font-bold">NA Lengkap</p>
                        <p class="text-lg font-bold text-emerald-700 dark:text-emerald-400">{rekapOverall().lengkap}</p>
                      </div>
                      <div class="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-3">
                        <p class="text-[10px] uppercase tracking-wider text-amber-600 font-bold">Belum Lengkap</p>
                        <p class="text-lg font-bold text-amber-700 dark:text-amber-400">{rekapOverall().belum}</p>
                      </div>
                      <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/50 p-3">
                        <p class="text-[10px] uppercase tracking-wider text-secondary-400 font-bold">Dipilih</p>
                        <p class="text-lg font-bold text-secondary-800 dark:text-white">{selectedCount()}</p>
                      </div>
                    </div>
                  </Show>

                  <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <Show when={!isClassLocked()}>
                      {/* Panel Per Komponen */}
                      <div class="rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => setShowPanelKomponen((v) => !v)}
                          class="w-full flex items-center justify-between text-left active:scale-[0.995] transition-transform"
                        >
                          <span class="flex flex-wrap items-center gap-2">
                            <h4 class="text-xs font-bold text-secondary-700 dark:text-secondary-200">Per Komponen</h4>
                            <span class="text-[11px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-600 font-semibold dark:bg-secondary-800 dark:text-secondary-300">
                              {rekapKomponen().length} komponen
                            </span>
                          </span>
                          <span class="text-secondary-400 text-xs">{showPanelKomponen() ? '▲' : '▼'}</span>
                        </button>
                        <Show when={showPanelKomponen()}>
                          <Show
                            when={rekapKomponen().length > 0}
                            fallback={<p class="text-xs text-secondary-400 italic">Belum ada komponen.</p>}
                          >
                            <div class="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
                              <For each={rekapKomponen()}>
                                {(k) => (
                                  <div class="flex items-center justify-between gap-2 rounded-lg border border-secondary-100 dark:border-secondary-800 px-3 py-2">
                                    <span class="text-xs font-semibold text-secondary-700 dark:text-secondary-200 truncate">
                                      {k.nama} ({k.bobot}%)
                                    </span>
                                    <span class="text-[11px] text-secondary-500 whitespace-nowrap">
                                      {k.filled}/{k.total} terisi
                                      <Show when={k.min !== null}>
                                        {' '}
                                        • {k.min}–{k.max}
                                      </Show>
                                    </span>
                                  </div>
                                )}
                              </For>
                            </div>
                          </Show>
                        </Show>
                      </div>

                      {/* Panel Per Mahasiswa */}
                      <div class="rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-3 p-4">
                        <button
                          type="button"
                          onClick={() => setShowPanelMahasiswa((v) => !v)}
                          class="w-full flex items-center justify-between text-left active:scale-[0.995] transition-transform"
                        >
                          <span class="flex flex-wrap items-center gap-2">
                            <h4 class="text-xs font-bold text-secondary-700 dark:text-secondary-200">
                              Per Mahasiswa (NA Live vs Tersimpan)
                            </h4>
                            <span class="text-[11px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-600 font-semibold dark:bg-secondary-800 dark:text-secondary-300">
                              {rekapOverall().lengkap}/{rekapOverall().total}
                            </span>
                          </span>
                          <span class="text-secondary-400 text-xs">{showPanelMahasiswa() ? '▲' : '▼'}</span>
                        </button>
                        <Show when={showPanelMahasiswa()}>
                          <div class="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
                            <For each={rekapRows()}>
                              {(r) => (
                                <div class="flex items-center justify-between gap-2 rounded-lg border border-secondary-100 dark:border-secondary-800 px-3 py-2">
                                  <span class="flex flex-col">
                                    <span class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                                      {r.nama}
                                    </span>
                                    <span class="text-[10px] text-secondary-400 font-mono">{r.nim}</span>
                                  </span>
                                  <span class="flex items-center gap-2 text-[11px] whitespace-nowrap">
                                    <span class="text-secondary-500">
                                      {r.live ?? '-'}
                                      <Show when={r.liveHuruf}> ({r.liveHuruf})</Show>
                                    </span>
                                    <Show when={r.delta !== null && r.delta !== 0}>
                                      <span
                                        class={`font-bold ${(r.delta ?? 0) > 0 ? 'text-emerald-600' : 'text-rose-600'}`}
                                      >
                                        {(r.delta ?? 0) > 0 ? '+' : ''}
                                        {r.delta}
                                      </span>
                                    </Show>
                                  </span>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    {/* Panel Komposisi Bobot */}
                    <div
                      class={`rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-3 p-4 ${
                        isClassLocked() ? 'md:col-span-3' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setShowBobot((v) => !v)}
                        class="w-full flex items-center justify-between text-left active:scale-[0.995] transition-transform"
                      >
                        <span class="flex flex-wrap items-center gap-2">
                          <h4 class="text-xs font-bold text-secondary-700 dark:text-secondary-200">
                            Komposisi Bobot Nilai (%)
                          </h4>
                          <span class="text-[11px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-600 font-semibold dark:bg-secondary-800 dark:text-secondary-300">
                            Total {totalBobot()}%
                          </span>
                          <Show when={isClassLocked()}>
                            <span class="px-2.5 py-1 bg-action-50 text-action border border-action-200 text-[10px] font-bold rounded-lg flex items-center gap-1 dark:bg-action-ondark/30 dark:text-action dark:text-action-ondark">
                              ⊘ Dikunci
                            </span>
                          </Show>
                        </span>
                        <span class="text-secondary-400 text-xs">{showBobot() ? '▲' : '▼'}</span>
                      </button>
                      <Show when={showBobot()}>
                        <div>
                          <KomposisiBobotPanel
                            editableComponents={editableComponents()}
                            komponenIdAt={(idx) => components()?.[idx]?.id}
                            expandedKomponenId={expandedKomponenId()}
                            expandedSubs={expandedSubs()}
                            isLocked={isClassLocked()}
                            rencanaEvalsCount={rencanaEvals()?.length || 0}
                            totalBobot={totalBobot()}
                            onToggleExpand={(id) => setExpandedKomponenId(expandedKomponenId() === id ? null : id)}
                            onUpdateField={updateComponentField}
                            onUpdateAggregation={updateComponentAggregation}
                            onRemove={removeComponent}
                            onAdd={addComponent}
                            onSave={handleSaveComponents}
                            onImportFromRps={handleImportFromRps}
                            onSaveSub={handleSaveSub}
                          />
                        </div>
                      </Show>
                    </div>
                  </div>
                </div>
              </Show>
            </div>

            {/* Student Grades Table */}
            <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 overflow-x-auto dark:bg-secondary-900 dark:border-secondary-800">
              <div class="flex flex-col gap-3 border-b pb-3">
                <div class="flex justify-between items-center">
                  <h3 class="font-bold text-secondary-800 dark:text-white">Daftar Mahasiswa & Pengisian Nilai</h3>
                  <Show when={isClassLocked()}>
                    <span class="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-100 text-xs font-extrabold rounded-xl dark:bg-rose-900/30 dark:text-rose-400 dark:border-rose-800">
                      Nilai Kelas Telah Dikunci (Selesai)
                    </span>
                  </Show>
                </div>

                {/* Focus selector — mode fokus satu komponen agar tabel mudah dibaca */}
                <Show when={(components()?.length || 0) > 1}>
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-secondary-400">Fokus Kolom</span>
                    <button
                      type="button"
                      onClick={() => setFocusKomponenId(null)}
                      class={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-all active:scale-95 ${
                        focusKomponenId() === null
                          ? 'bg-action text-white border-action'
                          : 'bg-white text-secondary-600 border-secondary-200 hover:border-brand-400 dark:bg-secondary-800 dark:text-secondary-200 dark:border-secondary-700'
                      }`}
                    >
                      Semua Komponen
                    </button>
                    <For each={validComponents()}>
                      {(c) => (
                        <button
                          type="button"
                          onClick={() => setFocusKomponenId(c.id)}
                          class={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-all active:scale-95 ${
                            focusKomponenId() === c.id
                              ? 'bg-action text-white border-action'
                              : 'bg-white text-secondary-600 border-secondary-200 hover:border-brand-400 dark:bg-secondary-800 dark:text-secondary-200 dark:border-secondary-700'
                          }`}
                        >
                          {c.nama} ({c.bobot}%)
                        </button>
                      )}
                    </For>
                  </div>
                </Show>

                <Show when={selectedKelasId()}>
                  {(kelasId) => (
                    <RecalcNoticeBanner
                      kelasKuliahId={kelasId()}
                      canExecute={canRecalcPrecision()}
                      pendingFloatDiffCount={pendingPrecisionSummary().count}
                      pendingHurufChangeCount={pendingPrecisionSummary().hurufChanged}
                      history={kelasRecalcHistory()}
                      targetRecalcLogId={
                        typeof searchParams.recalcLogId === 'string' ? searchParams.recalcLogId : undefined
                      }
                      onOpenRecalcModal={() => {
                        setRecalcModalKelasId(kelasId());
                        setRecalcModalOpen(true);
                      }}
                      onAcknowledged={() => void fetchKelasRecalcHistory(kelasId())}
                    />
                  )}
                </Show>

                <Show
                  when={
                    isClassLocked() &&
                    canManageWithheld() &&
                    (incompleteNotWithheld().length > 0 || withheldCount() > 0)
                  }
                >
                  <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-semibold text-amber-800 dark:text-amber-300">
                        Kelas terkunci. Kelola rilis nilai per mahasiswa:
                      </span>
                      <Show when={withheldCount() > 0}>
                        <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-800">
                          {withheldCount()} rilis ditahan
                        </span>
                        <button
                          type="button"
                          onClick={toggleOnlyWithheld}
                          aria-pressed={onlyWithheld()}
                          title={
                            onlyWithheld()
                              ? 'Tampilkan semua mahasiswa kembali'
                              : 'Filter tabel: tampilkan hanya mahasiswa yang rilis nilainya ditahan'
                          }
                          class={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border active:scale-95 transition-all ${
                            onlyWithheld()
                              ? 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
                              : 'border-amber-300 text-amber-800 bg-white/60 hover:bg-amber-100 dark:border-amber-800 dark:text-amber-300 dark:bg-secondary-900/40 dark:hover:bg-amber-950/40'
                          }`}
                        >
                          <Show when={onlyWithheld()}>
                            <span aria-hidden="true">✓</span>
                          </Show>
                          Hanya nilai ditahan ({withheldCount()})
                        </button>
                      </Show>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <Show when={withheldCount() > 0}>
                        <span class="text-[10px] font-medium text-amber-800 dark:text-amber-300">
                          {selectedWithheldStudents().length} ditahan dipilih
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSetWithheld(
                              selectedWithheldStudents().map((stud) => stud.krsId),
                              false,
                            )
                          }
                          disabled={selectedWithheldStudents().length === 0 || withholdLoading()}
                          title="Rilis ulang nilai mahasiswa ditahan yang dipilih (centang barisnya terlebih dahulu)"
                          class="px-3 py-1.5 rounded-full bg-emerald-600 text-white font-semibold text-[11px] hover:bg-emerald-700 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Rilis ulang terpilih ({selectedWithheldStudents().length})
                        </button>
                      </Show>
                      <button
                        type="button"
                        onClick={() =>
                          void handleSetWithheld(
                            incompleteNotWithheld().map((stud) => stud.krsId),
                            true,
                          )
                        }
                        disabled={incompleteNotWithheld().length === 0 || withholdLoading()}
                        title="Tarik rilis untuk semua mahasiswa yang NA-nya belum lengkap"
                        class="px-3 py-1.5 rounded-full bg-amber-600 text-white font-semibold text-[11px] hover:bg-amber-700 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Tarik rilis nilai belum lengkap ({incompleteNotWithheld().length})
                      </button>
                    </div>
                  </div>
                </Show>

                <Show when={!isClassLocked()}>
                  {/* Bulk nilai awal — hanya mengisi sel kosong mahasiswa terpilih */}
                  <div class="flex flex-wrap items-end gap-2 bg-secondary-50 border border-secondary-100 rounded-xl p-3 dark:bg-secondary-800/50 dark:border-secondary-700">
                    <div class="flex flex-col gap-1">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-secondary-400">
                        Nilai Awal (0-{nilaiEnvelope().max})
                      </span>
                      <input
                        type="text"
                        inputmode="decimal"
                        placeholder="0.00"
                        value={bulkValue()}
                        onInput={(e) => setBulkValue(e.currentTarget.value.replace(/[^0-9.,]/g, ''))}
                        class="border border-secondary-200 rounded-lg px-2 py-1.5 text-xs w-24 text-center focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white dark:bg-secondary-900"
                      />
                    </div>
                    <div class="flex flex-col gap-1">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-secondary-400">Komponen</span>
                      <select
                        value={bulkKomponenId() ?? ''}
                        onChange={(e) =>
                          setBulkKomponenId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
                        }
                        class="border border-secondary-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white dark:bg-secondary-900"
                      >
                        <option value="">-- Pilih Komponen --</option>
                        <For each={validComponents()}>{(c) => <option value={c.id}>{c.nama}</option>}</For>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleBulkApply}
                      disabled={selectedCount() === 0}
                      class="px-3 py-1.5 rounded-full bg-action text-white font-bold text-xs hover:bg-action-dark active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Terapkan ke Terpilih
                    </button>
                    <Show when={selectedCount() > 0}>
                      <span class="text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                        {selectedCount()} mahasiswa dipilih
                      </span>
                      <button
                        type="button"
                        onClick={clearSelection}
                        class="text-[11px] font-semibold text-secondary-500 hover:text-rose-600 underline"
                      >
                        Bersihkan seleksi
                      </button>
                    </Show>
                  </div>
                </Show>
              </div>

              {/* M2 / M3 — Nilai Komponen & Sub-Komponen */}
              <Show
                when={(components()?.length || 0) > 0}
                fallback={
                  <div class="text-center py-12 text-secondary-400 italic">
                    Harap tentukan dan simpan komponen bobot nilai terlebih dahulu sebelum menginput nilai mahasiswa.
                  </div>
                }
              >
                <Show
                  when={!studentsGradesLoading()}
                  fallback={
                    <div class="py-12 flex flex-col items-center justify-center gap-2 text-secondary-400">
                      <div class="w-6 h-6 border-2 border-action border-t-transparent rounded-full animate-spin" />
                      <span class="text-xs font-medium">Memuat data nilai mahasiswa...</span>
                    </div>
                  }
                >
                  <table class="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 dark:text-secondary-200 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800">
                        <th class="p-3 w-10 text-center">
                          <input
                            type="checkbox"
                            aria-label="Pilih semua mahasiswa"
                            checked={allVisibleSelected()}
                            onChange={toggleSelectAll}
                            class="rounded border-secondary-300 text-action focus:ring-action-focus"
                          />
                        </th>
                        <th class="p-3">Mahasiswa</th>
                        <For each={displayComponents()}>
                          {(c) => (
                            <th class="p-3 text-center">
                              {c.nama} ({c.bobot}%)
                              <Show when={componentHasSub(c.id)}>
                                <span class="ml-1" title="Memiliki sub-komponen">
                                  [S]
                                </span>
                              </Show>
                            </th>
                          )}
                        </For>
                        <th class="p-3 text-center">Nilai Akhir</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
                      <For
                        each={tableStudents()}
                        fallback={
                          <tr>
                            <td
                              colspan={(displayComponents()?.length || 0) + 3}
                              class="p-4 text-center text-secondary-400 italic"
                            >
                              {onlyWithheld()
                                ? 'Tidak ada mahasiswa dengan rilis nilai ditahan.'
                                : 'Tidak ada mahasiswa terdaftar di kelas ini.'}
                            </td>
                          </tr>
                        }
                      >
                        {(stud) => (
                          <tr class="hover:bg-secondary-50/20 dark:hover:bg-secondary-800/20">
                            <td class="p-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`Pilih ${stud.nama}`}
                                checked={isKrsSelected(stud.krsId)}
                                onChange={() => toggleKrsSelected(stud.krsId)}
                                class="rounded border-secondary-300 text-action focus:ring-action-focus"
                              />
                            </td>
                            <td class="p-3">
                              <div class="flex items-center gap-2">
                                <StudentAvatar foto={stud.foto} nama={stud.nama} nim={stud.nim} size="sm" />
                                <div class="flex flex-col">
                                  <span class="font-bold text-sm text-secondary-800 dark:text-white">{stud.nama}</span>
                                  <span class="text-[11px] text-secondary-400">NIM: {stud.nim}</span>
                                  <div class="mt-1 flex flex-wrap items-center gap-1.5">
                                    <Show when={stud.isWithheld}>
                                      <span
                                        class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50"
                                        title="Nilai mahasiswa ini ditahan: tidak tampil di KHS/Transkrip dan tidak dihitung ke IPS/IPK"
                                      >
                                        Rilis Ditahan
                                      </span>
                                    </Show>
                                    <Show when={canManageWithheld() && isClassLocked()}>
                                      <Show
                                        when={stud.isWithheld}
                                        fallback={
                                          <button
                                            type="button"
                                            disabled={withholdLoading()}
                                            onClick={() => void handleSetWithheld([stud.krsId], true)}
                                            aria-label={`Tarik rilis nilai ${stud.nama}`}
                                            title="Tarik rilis nilai mahasiswa ini (sembunyikan dari KHS/Transkrip)"
                                            class="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-amber-300 text-amber-700 hover:bg-amber-50 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40"
                                          >
                                            Tarik Rilis
                                          </button>
                                        }
                                      >
                                        <button
                                          type="button"
                                          disabled={withholdLoading()}
                                          onClick={() => void handleSetWithheld([stud.krsId], false)}
                                          aria-label={`Rilis ulang nilai ${stud.nama}`}
                                          title="Kembalikan rilis nilai mahasiswa ini ke KHS/Transkrip"
                                          class="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-emerald-300 text-emerald-700 hover:bg-emerald-50 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                        >
                                          Rilis Ulang
                                        </button>
                                      </Show>
                                    </Show>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <For each={displayComponents()}>
                              {(c) => (
                                <td class="p-3 text-center align-top">
                                  <Show
                                    when={componentHasSub(c.id)}
                                    fallback={
                                      <div class="relative inline-block">
                                        <input
                                          type="text"
                                          placeholder="0.00"
                                          disabled={!isRowEditable(stud)}
                                          value={
                                            inputGrades()[`${stud.krsId}_${c.id}`] !== undefined
                                              ? inputGrades()[`${stud.krsId}_${c.id}`]
                                              : ''
                                          }
                                          onInput={(e) => handleGradeChange(stud.krsId, c.id, e.currentTarget.value)}
                                          class={`border rounded-lg px-2 h-12 w-24 text-center text-sm focus:outline-none focus:ring-2 disabled:bg-secondary-50 disabled:text-secondary-400 text-secondary-900 dark:text-white dark:bg-secondary-900 ${
                                            isCellInvalid(inputGrades()[`${stud.krsId}_${c.id}`])
                                              ? 'border-rose-400 bg-rose-50 focus:border-rose-500 focus:ring-rose-500/20 dark:bg-rose-950/30'
                                              : isDirty(`g:${stud.krsId}_${c.id}`)
                                                ? 'border-amber-400 bg-amber-50 focus:border-amber-500 focus:ring-amber-500/20 dark:bg-amber-950/30 dark:border-amber-600 font-semibold text-amber-900 dark:text-amber-200'
                                                : 'border-secondary-200 focus:border-action focus:ring-action-focus/20 dark:border-secondary-700'
                                          }`}
                                        />
                                        <Show when={isDirty(`g:${stud.krsId}_${c.id}`)}>
                                          <span
                                            class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-secondary-900 shadow-xs pointer-events-none"
                                            title="Nilai diubah belum disimpan"
                                          />
                                        </Show>
                                      </div>
                                    }
                                  >
                                    <div class="flex flex-col items-center gap-1">
                                      <Show
                                        when={overrideL1Key() === `${stud.krsId}_${c.id}`}
                                        fallback={
                                          <span
                                            class={`text-sm font-bold cursor-pointer select-none rounded px-1 hover:bg-secondary-100 dark:hover:bg-secondary-800 ${
                                              isDirty(`g:${stud.krsId}_${c.id}`)
                                                ? 'text-amber-600 dark:text-amber-400'
                                                : 'text-secondary-800 dark:text-white'
                                            }`}
                                            title="Double-click untuk override nilai komponen"
                                            onDblClick={() => beginL1Override(stud.krsId, c.id, !isRowEditable(stud))}
                                          >
                                            {komponenAggLabel(stud.krsId, c.id, c.bobot)}
                                          </span>
                                        }
                                      >
                                        <div class="relative inline-flex items-center gap-1">
                                          <input
                                            type="text"
                                            placeholder="0.00"
                                            disabled={!isRowEditable(stud)}
                                            ref={(el) => el?.focus()}
                                            value={inputGrades()[`${stud.krsId}_${c.id}`] ?? ''}
                                            onInput={(e) => handleGradeChange(stud.krsId, c.id, e.currentTarget.value)}
                                            onBlur={() => setOverrideL1Key(null)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') setOverrideL1Key(null);
                                              if (e.key === 'Escape') resetL1ToAuto(stud.krsId, c.id);
                                            }}
                                            class={`border rounded-lg px-2 h-10 w-24 text-center text-sm focus:outline-none focus:ring-2 disabled:bg-secondary-50 disabled:text-secondary-400 text-secondary-900 dark:text-white dark:bg-secondary-900 ${
                                              isCellInvalid(inputGrades()[`${stud.krsId}_${c.id}`])
                                                ? 'border-rose-400 bg-rose-50 focus:border-rose-500 focus:ring-rose-500/20 dark:bg-rose-950/30'
                                                : isDirty(`g:${stud.krsId}_${c.id}`)
                                                  ? 'border-amber-400 bg-amber-50 focus:border-amber-500 focus:ring-amber-500/20 dark:bg-amber-950/30 dark:border-amber-600 font-semibold text-amber-900 dark:text-amber-200'
                                                  : 'border-brand-400 focus:border-action focus:ring-action-focus/20 dark:border-brand-700'
                                            }`}
                                          />
                                          <Show when={isDirty(`g:${stud.krsId}_${c.id}`)}>
                                            <span
                                              class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-secondary-900 shadow-xs pointer-events-none"
                                              title="Nilai diubah belum disimpan"
                                            />
                                          </Show>
                                          <button
                                            type="button"
                                            disabled={!isRowEditable(stud)}
                                            onMouseDown={(e) => {
                                              e.preventDefault();
                                              resetL1ToAuto(stud.krsId, c.id);
                                            }}
                                            title="Kembali ke agregat sub-komponen"
                                            class="text-action hover:text-action text-sm font-bold px-1"
                                          >
                                            ↩
                                          </button>
                                        </div>
                                      </Show>
                                      <button
                                        type="button"
                                        disabled={!isRowEditable(stud)}
                                        onClick={() => openSubPopup(stud, c)}
                                        title="Input nilai sub-komponen"
                                        class="px-2.5 py-1 rounded-full bg-action-50 text-action border border-brand-200 text-[10px] font-semibold hover:bg-action-100 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed dark:bg-brand-900/30 dark:text-brand-300 dark:border-brand-800"
                                      >
                                        Input Sub [S]
                                      </button>
                                    </div>
                                  </Show>
                                </td>
                              )}
                            </For>
                            <td class="p-3 text-center font-extrabold text-secondary-800 dark:text-white sticky right-0 bg-white dark:bg-secondary-900">
                              <div class="flex flex-col items-center gap-0.5">
                                <Show
                                  when={getDynamicFinalGrade(stud)}
                                  fallback={
                                    <Show when={stud.nilaiAngka} fallback="-">
                                      {stud.nilaiAngka} ({stud.nilaiHuruf})
                                    </Show>
                                  }
                                >
                                  {(res) => (
                                    <span>
                                      {res().score} ({res().huruf})
                                    </span>
                                  )}
                                </Show>
                                <Show when={recentRecalcChangeByKrs().get(stud.krsId)}>
                                  {(ch) => (
                                    <span
                                      class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-action-50 text-action text-[9px] font-mono font-semibold dark:bg-brand-950/50 dark:text-brand-300"
                                      title={`Dihitung ulang presisi Round Half Up (${ch().selisih})${ch().berubahHuruf ? ` • Huruf: ${ch().hurufLama} → ${ch().hurufBaru}` : ''}`}
                                    >
                                      ↻ {ch().nilaiLama} → {ch().nilaiBaru}
                                    </span>
                                  )}
                                </Show>
                              </div>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </Show>
              </Show>
            </div>
          </Suspense>
        </Show>
      </div>

      {/* Sticky action bar */}
      <Show when={selectedKelasId()}>
        <div class="fixed bottom-0 left-0 right-0 z-40 print:hidden border-t border-secondary-200 bg-white/95 backdrop-blur-md px-4 py-2.5 dark:bg-secondary-900/95 dark:border-secondary-800 shadow-lg">
          <div class="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
            {/* Status & Rekap Group */}
            <div class="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-secondary-600 dark:text-secondary-300">
              <span class="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300">
                {rekapOverall().lengkap}/{rekapOverall().total} NA lengkap
              </span>
              <span class="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300">
                Σ bobot {editableComponents().reduce((sum, item) => sum + item.bobot, 0)}%
              </span>
              <span class="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300">
                Rentang {nilaiEnvelope().min}-{nilaiEnvelope().max}
              </span>

              {/* Status Rilis Kelas: DRAFT vs FINAL */}
              <Show
                when={!isClassLocked()}
                fallback={
                  <span class="px-2.5 py-1 rounded-full font-bold bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300 border border-green-200 dark:border-green-900/50 flex items-center gap-1.5">
                    ✓ FINAL (Dirilis)
                  </span>
                }
              >
                <span class="px-2.5 py-1 rounded-full font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 flex items-center gap-1.5">
                  ● DRAFT (Belum Dirilis)
                </span>
              </Show>

              {/* Indikator & Switcher Mode Simpan: Auto-Save vs Batch Manual */}
              <Show when={!isClassLocked()}>
                <div class="inline-flex items-center rounded-full bg-secondary-100/90 dark:bg-secondary-800 p-0.5 border border-secondary-200/60 dark:border-secondary-700/60 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSaveMode('auto')}
                    title="Simpan otomatis berkala di latar belakang"
                    class={`px-2.5 py-1 rounded-full font-medium transition-all flex items-center gap-1.5 ${
                      saveMode() === 'auto'
                        ? 'bg-white dark:bg-secondary-900 text-secondary-900 dark:text-white shadow-xs font-semibold'
                        : 'text-secondary-500 hover:text-secondary-700 dark:text-secondary-400 dark:hover:text-secondary-200'
                    }`}
                  >
                    <span
                      class={`w-1.5 h-1.5 rounded-full ${autoSaveStatus() === 'saving' ? 'bg-amber-500 animate-pulse' : 'bg-green-500'}`}
                    />
                    <span>Auto-Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveMode('manual')}
                    title="Mode simpan manual (batch). Nilai yang berubah tetap di-highlight sebelum disimpan manual."
                    class={`px-2.5 py-1 rounded-full font-medium transition-all flex items-center gap-1.5 ${
                      saveMode() === 'manual'
                        ? 'bg-white dark:bg-secondary-900 text-amber-700 dark:text-amber-300 shadow-xs font-semibold'
                        : 'text-secondary-500 hover:text-secondary-700 dark:text-secondary-400 dark:hover:text-secondary-200'
                    }`}
                  >
                    <span>✋ Batch Manual</span>
                  </button>
                </div>

                {/* Status Detail Simpan */}
                <Show when={saveMode() === 'auto'}>
                  <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium bg-secondary-100/80 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                    <Show when={autoSaveStatus() === 'saving'}>
                      <span class="inline-block w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                      <span>Menyimpan otomatis...</span>
                    </Show>
                    <Show when={autoSaveStatus() === 'saved'}>
                      <span class="text-green-600 dark:text-green-400">✓</span>
                      <span>
                        Tersimpan {lastSavedAt() ? `pk ${lastSavedAt()!.toLocaleTimeString('id-ID')}` : 'otomatis'}
                      </span>
                    </Show>
                    <Show when={autoSaveStatus() === 'error'}>
                      <span class="text-rose-500">⚠</span>
                      <span class="text-rose-600">Gagal simpan otomatis</span>
                    </Show>
                    <Show when={autoSaveStatus() === 'idle'}>
                      <span>Auto-save aktif</span>
                    </Show>
                  </div>
                </Show>

                <Show when={saveMode() === 'manual'}>
                  <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50">
                    <Show when={dirtyCount() > 0} fallback={<span>Siap menginput nilai</span>}>
                      <span class="font-bold">{dirtyCount()} nilai berubah</span>
                      <span class="text-[10px] opacity-75">(tekan Simpan / Ctrl+S)</span>
                    </Show>
                  </div>
                </Show>
              </Show>

              {/* Status Perubahan Belum Disimpan (Dirty) saat mode auto */}
              <Show when={!isClassLocked() && dirtyCount() > 0 && saveMode() === 'auto'}>
                <span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                  {dirtyCount()} belum disimpan
                </span>
              </Show>

              {/* Status Terkunci */}
              <Show when={isClassLocked()}>
                <span class="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400">
                  Terkunci
                </span>
              </Show>

              <Show when={withheldCount() > 0}>
                <span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                  {withheldCount()} rilis ditahan
                </span>
              </Show>

              <Show when={isClassLocked() && dirtyCount() > 0}>
                <span class="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                  {dirtyCount()} belum disimpan
                </span>
              </Show>
            </div>

            {/* Action Buttons Group (Dropdowns) */}
            <div class="flex flex-wrap items-center gap-2">
              {/* 1. Dropdown Impor (Impor Nilai & Impor Nilai Legacy) */}
              <DropdownMenu
                position="right"
                disabled={isClassLocked()}
                triggerAriaLabel="Impor nilai"
                triggerClass="px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 flex items-center gap-1.5"
                trigger={
                  <>
                    <span>Impor</span>
                    <svg class="w-3.5 h-3.5 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </>
                }
                items={[
                  {
                    label: 'Impor Nilai (CSV / Excel / Tempel)',
                    icon: '📂',
                    onClick: () => setShowImportModal(true),
                    disabled: isClassLocked(),
                  },
                  ...(role() === 'admin' || role() === 'prodi' || role() === 'kaprodi'
                    ? [
                        {
                          label: 'Impor Nilai Legacy (KHS)',
                          icon: '📜',
                          onClick: () => setShowLegacyImport(true),
                        },
                      ]
                    : []),
                ]}
              />

              {/* 2. Dropdown Ekspor & Cetak */}
              <DropdownMenu
                position="right"
                disabled={isExporting()}
                triggerAriaLabel="Ekspor dan cetak nilai"
                triggerClass="px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed bg-secondary-100 hover:bg-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:hover:bg-secondary-700 dark:text-secondary-200 flex items-center gap-1.5"
                trigger={
                  <>
                    <span>Ekspor</span>
                    <svg class="w-3.5 h-3.5 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </>
                }
                items={[
                  {
                    label: 'Cetak Dokumen Nilai (PDF)',
                    icon: '🖨',
                    onClick: handleExportPDF,
                    disabled: isExporting(),
                    loading: isExporting(),
                  },
                  {
                    separator: true,
                  },
                  {
                    label: 'Ekspor Excel (.xlsx)',
                    icon: '📊',
                    onClick: handleExportXLSX,
                    disabled: isExporting(),
                  },
                  {
                    label: 'Ekspor CSV (.csv)',
                    icon: '📄',
                    onClick: handleExportCSVFile,
                    disabled: isExporting(),
                  },
                  {
                    separator: true,
                  },
                  {
                    label: 'Unduh Template Excel (.xlsx)',
                    icon: '📥',
                    onClick: handleDownloadExcelTemplate,
                    disabled: isExporting(),
                  },
                  {
                    label: 'Unduh Template CSV (.csv)',
                    icon: '📥',
                    onClick: handleDownloadTemplate,
                    disabled: isExporting(),
                  },
                ]}
              />

              {/* 3. Tombol Simpan Manual & Kunci Rilis Dropdown Button */}
              <Show
                when={!isClassLocked()}
                fallback={
                  <div class="flex flex-wrap items-center gap-2">
                    <Show when={hasWithheld() && canManageWithheld()}>
                      <Button variant="primary" size="sm" onClick={() => handleSaveKomponenOnly(false)}>
                        Simpan Perubahan Ditahan
                      </Button>
                    </Show>
                    <Show
                      when={role() === 'admin' || role() === 'prodi' || role() === 'kaprodi'}
                      fallback={<span class="text-xs text-secondary-400 italic">Kelas Terkunci</span>}
                    >
                      <Button variant="primary" size="sm" onClick={handleUnlockKelas}>
                        Buka Kunci Nilai
                      </Button>
                    </Show>
                  </div>
                }
              >
                <div class="inline-flex items-center rounded-full shadow-sm bg-action p-0.5">
                  <button
                    type="button"
                    onClick={() => handleSaveKomponenOnly(false)}
                    title="Simpan Nilai Manual (Ctrl+S)"
                    class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-white text-xs font-semibold rounded-l-full hover:bg-action-focus active:scale-[0.98] transition-all focus:outline-none"
                  >
                    <span>Simpan Manual{selectedCount() > 0 ? ` (${selectedCount()})` : ''}</span>
                    <span class="text-[10px] opacity-75 font-mono hidden sm:inline">(Ctrl+S)</span>
                  </button>
                  <DropdownMenu
                    position="right"
                    triggerAriaLabel="Aksi Simpan dan Kunci Nilai"
                    triggerClass="px-2 py-1.5 text-white text-xs font-semibold rounded-r-full hover:bg-action-focus border-l border-white/25 active:scale-[0.98] transition-all focus:outline-none flex items-center justify-center"
                    trigger={
                      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                      </svg>
                    }
                    items={[
                      {
                        label: 'Simpan Manual (Ctrl+S)',
                        icon: '💾',
                        onClick: () => handleSaveKomponenOnly(false),
                      },
                      ...(dirtyCount() > 0
                        ? [
                            {
                              label: 'Batalkan Perubahan',
                              icon: '↩',
                              onClick: handleDiscardChanges,
                              danger: true,
                            },
                          ]
                        : []),
                      {
                        separator: true,
                      },
                      {
                        label: saveMode() === 'auto' ? '✓ Mode: Auto-Save (Aktif)' : 'Mode: Auto-Save',
                        icon: '⚡',
                        onClick: () => setSaveMode('auto'),
                      },
                      {
                        label: saveMode() === 'manual' ? '✓ Mode: Batch Manual (Aktif)' : 'Mode: Batch Manual',
                        icon: '✋',
                        onClick: () => setSaveMode('manual'),
                      },
                      {
                        separator: true,
                      },
                      {
                        label: 'Kunci & Rilis Nilai Final',
                        icon: '🔒',
                        onClick: handleLockKelas,
                        danger: true,
                      },
                    ]}
                  />
                </div>
              </Show>
            </div>
          </div>
        </div>
      </Show>

      {/* F3 — Panel pemetaan kolom impor */}
      <Modal show={showMappingModal()} onClose={handleCloseMapping} title="Pemetaan Kolom Impor Nilai" maxWidth="xl">
        <div class="flex flex-col gap-4">
          <p class="text-xs text-secondary-600 dark:text-secondary-300 leading-relaxed">
            Cocokkan setiap kolom CSV ke komponen/sub-komponen tujuan. Kolom pertama selalu NIM, kolom kosong diabaikan,
            dan validasi akhir tetap dilakukan saat menyimpan.
          </p>

          <div class="flex flex-col gap-2">
            <span class="text-xs font-bold text-secondary-700 dark:text-secondary-200">Pemetaan Kolom</span>
            <div class="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
              <For each={(pendingImportRows()[0] || []).map((h, i) => ({ h, i }))}>
                {(col) => (
                  <div class="flex items-center justify-between gap-3 rounded-lg border border-secondary-100 dark:border-secondary-800 px-3 py-2">
                    <span class="text-xs font-mono text-secondary-600 dark:text-secondary-300 truncate">
                      {col.i === 0 ? 'NIM (kolom 1)' : `${col.h || `Kolom ${col.i + 1}`}`}
                    </span>
                    <Show
                      when={col.i !== 0}
                      fallback={<span class="text-[11px] font-semibold text-secondary-400">NIM</span>}
                    >
                      <select
                        value={columnMapping()[col.i] ?? '__ignore__'}
                        onChange={(e) => setColumnMapping((prev) => ({ ...prev, [col.i]: e.currentTarget.value }))}
                        class="border border-secondary-200 rounded-lg px-2 py-1.5 text-xs min-w-56 dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                      >
                        <option value="__ignore__">-- Abaikan kolom ini --</option>
                        <For each={mappingTargetOptions()}>{(t) => <option value={t.key}>{t.label}</option>}</For>
                      </select>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </div>

          <Show when={mappingDiagnostics().duplicateTargets.length > 0}>
            <div class="p-3 bg-rose-50 text-rose-700 rounded-lg text-xs font-medium dark:bg-rose-900/30 dark:text-rose-400">
              Target terpetakan lebih dari sekali: {mappingDiagnostics().duplicateTargets.join(', ')}
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs font-bold text-secondary-700 dark:text-secondary-200">
              Pratinjau (5 baris pertama)
            </span>
            <div class="overflow-auto max-h-52 border border-secondary-200 dark:border-secondary-800 rounded-lg">
              <table class="min-w-full text-left text-xs">
                <thead class="bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 font-bold">
                  <tr>
                    <For each={mappingKeptColumns()}>
                      {(i) => <th class="px-3 py-2 whitespace-nowrap">{i === 0 ? 'NIM' : columnMapping()[i]}</th>}
                    </For>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                  <For each={pendingImportRows().slice(1, 6)}>
                    {(row) => (
                      <tr>
                        <For each={mappingKeptColumns()}>
                          {(i) => (
                            <td class="px-3 py-1.5 text-secondary-700 dark:text-secondary-200">{row[i] ?? ''}</td>
                          )}
                        </For>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <Show when={mappingDiagnostics().errors.length > 0}>
            <div class="flex flex-col gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl dark:bg-amber-900/20 dark:border-amber-800">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-amber-800 dark:text-amber-300">
                  {mappingDiagnostics().errors.length} baris bermasalah (baris lain tetap dapat diimpor)
                </span>
                <Button variant="secondary" size="sm" onClick={handleDownloadImportErrors}>
                  Unduh Daftar Error
                </Button>
              </div>
              <div class="max-h-32 overflow-y-auto text-[11px] font-mono text-amber-800 dark:text-amber-300 flex flex-col gap-0.5">
                <For each={mappingDiagnostics().errors.slice(0, 50)}>
                  {(e) => (
                    <span>
                      Baris {e.line}: {e.error}
                    </span>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div class="flex justify-end gap-2">
            <Button variant="secondary" onClick={handleCloseMapping}>
              Batal
            </Button>
            <Button
              variant="primary"
              disabled={mappingKeptColumns().length <= 1 || mappingDiagnostics().duplicateTargets.length > 0}
              onClick={handleConfirmMapping}
            >
              Lanjutkan Impor
            </Button>
          </div>
        </div>
      </Modal>

      <ImportCsvModal
        show={showImportModal()}
        onClose={() => setShowImportModal(false)}
        importUrl=""
        templateHeaders={importTemplateHeaders()}
        title={`Nilai ${
          importTemplate() === 'akhir' ? 'Akhir' : importTemplate() === 'komponen' ? 'Komponen' : 'Sub-Komponen'
        }`}
        description="Kolom pertama wajib 'nim'. Kolom lainnya mengikuti template yang dipilih."
        headerExtras={
          <div class="flex flex-col gap-2">
            <span class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Pilihan Template Impor</span>
            <div class="flex flex-wrap gap-2">
              <For
                each={
                  [
                    { id: 'akhir' as ImportTemplate, label: 'Nilai akhir saja' },
                    { id: 'komponen' as ImportTemplate, label: 'Nilai komponen' },
                    { id: 'sub' as ImportTemplate, label: 'Sampai level sub-komponen' },
                  ] as const
                }
              >
                {(t) => (
                  <button
                    type="button"
                    onClick={() => setImportTemplate(t.id)}
                    class={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all active:scale-95 ${
                      importTemplate() === t.id
                        ? 'bg-action text-white border-action'
                        : 'bg-white text-secondary-600 border-secondary-200 hover:border-brand-400 dark:bg-secondary-800 dark:text-secondary-200 dark:border-secondary-700'
                    }`}
                  >
                    {t.label}
                  </button>
                )}
              </For>
            </div>
          </div>
        }
        onImport={handleImportNilais}
        onSuccess={() => refetchStudentsGrades()}
      />

      <LegacyNilaiImportModal
        show={showLegacyImport()}
        onClose={() => setShowLegacyImport(false)}
        onSuccess={() => refetchStudentsGrades()}
      />

      <RecalcNilaiModal
        show={recalcModalOpen()}
        onClose={() => setRecalcModalOpen(false)}
        readOnly={!canRecalcPrecision()}
        initialPeriodeId={selectedPeriodeId()}
        initialProdiId={filterProdiId()}
        kelasKuliahId={recalcModalKelasId()}
        kelasLabel={
          recalcModalKelasId() && selectedClassDetails()
            ? `${selectedClassDetails()?.mataKuliah?.kode || ''} ${selectedClassDetails()?.namaKelas || ''}`.trim()
            : undefined
        }
        periodes={(periodes() || []).map((p: { id: string; nama: string; aktif?: boolean }) => p)}
        prodis={(prodis() || []).map((p: Prodi) => ({ id: p.id, nama: p.nama }))}
        onApplied={() => {
          refetchStudentsGrades();
          const kelasId = selectedKelasId();
          if (kelasId) void fetchKelasRecalcHistory(kelasId);
        }}
      />

      {/* Popup input nilai sub-komponen per mahasiswa */}
      <Show when={subPopup()} keyed>
        {(popup) => (
          <SubNilaiPopup
            student={popup.student}
            komponen={popup.komponen}
            subs={popup.subs}
            initialValues={popup.initial}
            storedValues={popup.storedValues}
            envelope={nilaiEnvelope()}
            isLocked={isClassLocked() && !popup.student.isWithheld}
            onDraftSave={handleSubDraftSave}
            onClose={() => setSubPopup(null)}
          />
        )}
      </Show>
    </MainLayout>
  );
}
