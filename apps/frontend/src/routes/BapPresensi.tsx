import { A, useSearchParams } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import EnrollmentQrModal from '../components/EnrollmentQrModal';
import { MainLayout } from '../components/MainLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { stripMarkdown } from '../components/ui/MarkdownViewer';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { StudentAvatar } from '../components/ui/StudentAvatar';
import { Table } from '../components/ui/Table';
import { Tabs } from '../components/ui/Tabs';
import { VerifiedBadge } from '../components/ui/VerifiedBadge';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { dosenController, Dosen as IDosen } from '../controllers/dosenController';
import { KelasKuliah, kelasKuliahController } from '../controllers/kelasKuliahController';
import { krsController } from '../controllers/krsController';
import { Mahasiswa as IMahasiswa, mahasiswaController } from '../controllers/mahasiswaController';
import { nilaiPraktikController } from '../controllers/nilaiPraktikController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { BAP, CPMK, MonitoringRpsItem, PresensiItem, presensiController } from '../controllers/presensiController';
import { prodiController } from '../controllers/prodiController';
import { BapPraktikum, RombelPraktikum, rombelPraktikumController } from '../controllers/rombelPraktikumController';
import { getTodayString } from '../utils/format';

export default function BapPresensi() {
  const auth = useAuth();
  const toast = useToast();
  const user = () => auth.user();

  // Hanya admin & prodi yang boleh memvalidasi status Unknown menjadi Sakit/Izin/Alpa.
  // Dosen/instruktur hanya dapat memilih Hadir (H), Terlambat (+durasi), atau Unknown (?).
  const KELAS_FULL_STATUSES = ['hadir', 'sakit', 'izin', 'telat', 'alpa', 'unknown'];
  const KELAS_STAFF_STATUSES = ['hadir', 'telat', 'unknown'];
  const kelasStatusOptions = () =>
    auth.hasRole(['admin', 'super_admin', 'prodi']) ? KELAS_FULL_STATUSES : KELAS_STAFF_STATUSES;
  const PRAKTIKUM_FULL_STATUSES = ['hadir', 'izin', 'sakit', 'alpa', 'telat', 'unknown'];
  const PRAKTIKUM_STAFF_STATUSES = ['hadir', 'telat', 'unknown'];
  const praktikumStatusOptions = () =>
    auth.hasRole(['admin', 'super_admin', 'prodi']) ? PRAKTIKUM_FULL_STATUSES : PRAKTIKUM_STAFF_STATUSES;

  const STATUS_SHORT: Record<string, string> = {
    hadir: 'H',
    telat: 'T',
    unknown: '?',
    sakit: 'S',
    izin: 'I',
    alpa: 'A',
  };
  const STATUS_FULL: Record<string, string> = {
    hadir: 'Hadir',
    telat: 'Telat',
    unknown: 'Unknown',
    sakit: 'Sakit',
    izin: 'Izin',
    alpa: 'Alpa',
  };
  const statusLabel = (st: string) => STATUS_SHORT[st] || st;
  const statusFullLabel = (st: string) => STATUS_FULL[st] || st;

  const [searchParams] = useSearchParams();
  const initialKelasId =
    searchParams.kelas || searchParams.kelasId ? Number(searchParams.kelas || searchParams.kelasId) : null;
  const initialBapId = searchParams.bapId ? Number(searchParams.bapId) : null;
  const initialMainTab =
    searchParams.tab === 'teori' || searchParams.tab === 'praktikum' || searchParams.tab === 'monitoring'
      ? searchParams.tab
      : 'teori';

  // Selected state
  const [selectedKelasId, setSelectedKelasId] = createSignal<number | null>(initialKelasId);
  const [selectedBapId, setSelectedBapId] = createSignal<number | null>(initialBapId);

  // Main Tabs: 'teori' | 'praktikum' | 'monitoring'
  const [mainTab, setMainTab] = createSignal<'teori' | 'praktikum' | 'monitoring'>(initialMainTab);
  const [selectedDetailKelasId, setSelectedDetailKelasId] = createSignal<number | null>(null);
  const [searchMonitoring, setSearchMonitoring] = createSignal('');
  const workspace = useWorkspace();
  const [selectedPeriodeId, setSelectedPeriodeId] = createSignal<string | null>(
    (searchParams.periode as string) || (searchParams.periodeId as string) || null,
  );
  const [selectedProdiId, setSelectedProdiId] = createSignal<number | null>(null);

  // Modals
  const [showBapModal, setShowBapModal] = createSignal(false);
  const [showPrintModal, setShowPrintModal] = createSignal(false);
  const [keteranganModalMhsId, setKeteranganModalMhsId] = createSignal<number | null>(null);
  const [keteranganDraft, setKeteranganDraft] = createSignal('');
  const [showCpmkModal, setShowCpmkModal] = createSignal(false);
  const [showRombelModal, setShowRombelModal] = createSignal(false);
  const [showEnrollmentQrModal, setShowEnrollmentQrModal] = createSignal(false);
  const [showDeleteRombelModal, setShowDeleteRombelModal] = createSignal(false);
  const [isDeletingRombel, setIsDeletingRombel] = createSignal(false);
  const [namaGroupRombel, setNamaGroupRombel] = createSignal('');
  const [keteranganRombel, setKeteranganRombel] = createSignal('');
  const [isSubmittingRombel, setIsSubmittingRombel] = createSignal(false);

  // BAP Praktikum Form state
  const [showCreateBapPrakModal, setShowCreateBapPrakModal] = createSignal(false);
  const [editBapPrakId, setEditBapPrakId] = createSignal<number | null>(null);
  const [selectedSesiIdsPrak, setSelectedSesiIdsPrak] = createSignal<number[]>([]);
  const [tanggalPrak, setTanggalPrak] = createSignal(getTodayString());
  const [materiPrak, setMateriPrak] = createSignal('');
  const [temaPrak, setTemaPrak] = createSignal('');
  const [durasiPrak, setDurasiPrak] = createSignal(100);
  const [catatanPrak, setCatatanPrak] = createSignal('');
  const [instrukturIdPrak, setInstrukturIdPrak] = createSignal<number | null>(null);
  const [selectedTopikPrakIds, setSelectedTopikPrakIds] = createSignal<number[]>([]);
  const [isSubmittingBapPrak, setIsSubmittingBapPrak] = createSignal(false);

  // Presensi Praktikum Form state
  const [showPresensiPrakModal, setShowPresensiPrakModal] = createSignal(false);
  const [selectedBapPrak, setSelectedBapPrak] = createSignal<BapPraktikum | null>(null);
  const [presensiPrakSheet, setPresensiPrakSheet] = createSignal<
    Record<
      number,
      {
        status: string;
        durasiMangkir: number;
        keterangan: string;
        verifiedAt?: string | null;
        verifiedByName?: string | null;
      }
    >
  >({});
  const [isSavingPresensiPrak, setIsSavingPresensiPrak] = createSignal(false);

  // Nilai Praktikum Form state
  const [showNilaiPrakModal, setShowNilaiPrakModal] = createSignal(false);
  const [nilaiPrakSheet, setNilaiPrakSheet] = createSignal<Record<number, { nilaiAngka: number; keterangan: string }>>(
    {},
  );
  const [isSavingNilaiPrak, setIsSavingNilaiPrak] = createSignal(false);

  // Assign Rombel Members state
  const [showAssignMhsModal, setShowAssignMhsModal] = createSignal(false);
  const [searchAssignMhsText, setSearchAssignMhsText] = createSignal('');
  const [assignTab, setAssignTab] = createSignal<'krs' | 'all'>('krs');
  const [assignedMhsSet, setAssignedMhsSet] = createSignal<Set<number>>(new Set());
  const [isSavingMembers, setIsSavingMembers] = createSignal(false);

  // Form states
  const [tanggal, setTanggal] = createSignal(getTodayString());
  const [selectedPertemuanIds, setSelectedPertemuanIds] = createSignal<number[]>([]);
  const [materi, setMateri] = createSignal('');
  const [catatan, setCatatan] = createSignal('');
  const [durasiMenit, setDurasiMenit] = createSignal(100);
  const [selectedCpmkId, setSelectedCpmkId] = createSignal<number | null>(null);
  const [selectedTopikIds, setSelectedTopikIds] = createSignal<number[]>([]);
  const [editBapId, setEditBapId] = createSignal<number | null>(null);

  // Duplicate BAP state
  const [showDuplicateModal, setShowDuplicateModal] = createSignal(false);
  const [duplicateSourceBapId, setDuplicateSourceBapId] = createSignal<number | null>(null);
  const [duplicateTargetPertemuan, setDuplicateTargetPertemuan] = createSignal(1);
  const [duplicateTargetTanggal, setDuplicateTargetTanggal] = createSignal('');
  const [duplicateLoading, setDuplicateLoading] = createSignal(false);

  // Filter Resources
  const [periodeData] = createResource(() => periodeAkademikController.getAll(undefined, 1, 100));
  const [prodiData] = createResource(() => prodiController.getAll(undefined, 1, 100));
  const [allMhsData] = createResource(() => mahasiswaController.getAll(undefined, 1, 1000));

  // Auto-set default active period once periodeData is loaded
  createEffect(() => {
    const pList = periodeData()?.data;
    if (pList && pList.length > 0 && !selectedPeriodeId()) {
      const fromUrl = (searchParams.periode as string) || (searchParams.periodeId as string);
      const urlMatch = fromUrl && pList.some((p) => p.id === fromUrl) ? fromUrl : null;
      const ws = workspace.activePeriodeId();
      const wsMatch = ws && pList.some((p) => p.id === ws) ? ws : null;
      const active = pList.find((p) => p.aktif)?.id;
      const fallback = pList[0].id;
      setSelectedPeriodeId(urlMatch || wsMatch || active || fallback);
    }
  });

  const periodeOptions = () => {
    const list = periodeData()?.data || [];
    return [...list]
      .sort((a, b) => b.id.localeCompare(a.id))
      .map((p) => ({
        label: `${p.nama}${p.aktif ? ' (Semester Aktif)' : ''}`,
        value: p.id,
      }));
  };

  const handlePeriodeChange = (newPeriodeId: string | null) => {
    setSelectedPeriodeId(newPeriodeId);
    setSelectedKelasId(null);
    setSelectedBapId(null);
    setSelectedRombelId(null);
  };

  // Monitoring Resource
  const [monitoringData, { refetch: refetchMonitoring }] = createResource(
    () => ({ periodeId: selectedPeriodeId(), prodiId: selectedProdiId() }),
    async ({ periodeId, prodiId }) => {
      return presensiController.getMonitoringRps(periodeId || undefined, prodiId || undefined);
    },
  );
  const [detailMatrixData] = createResource(selectedDetailKelasId, (id) =>
    presensiController.getMonitoringRpsDetail(id),
  );

  // Mode Tab: 'teori' | 'praktikum'
  const [activeTab, setActiveTab] = createSignal<'teori' | 'praktikum'>('teori');

  // Praktikum (Rombel) state
  const initialRombelId = searchParams.rombel ? Number(searchParams.rombel) || null : null;
  const [selectedRombelId, setSelectedRombelId] = createSignal<number | null>(initialRombelId);
  const [selectedBapPrakIds, setSelectedBapPrakIds] = createSignal<number[]>([]);
  const [bulkActionLoading, setBulkActionLoading] = createSignal<'generate' | 'sync' | 'delete' | null>(null);
  const [syncLoadingPresensiId, setSyncLoadingPresensiId] = createSignal<number | null>(null);
  const [syncLoadingNilai, setSyncLoadingNilai] = createSignal(false);

  createEffect(() => {
    selectedRombelId();
    setSelectedBapPrakIds([]);
  });

  // Dosen Profile lookup for scoping
  const [dosenProfile] = createResource(
    () => user()?.email,
    async (email) => {
      if (!email || !auth.hasRole(['dosen', 'instruktur'])) return null;
      const res = await dosenController.getAll(email, 1, 1);
      return res.data[0] || null;
    },
  );

  // Dosen list for instruktur selection (BAP praktikum)
  const [dosenList] = createResource(
    () => (auth.hasRole(['dosen']) ? `dosen:${dosenProfile()?.id}` : 'all'),
    async (key) => {
      if (key === 'all') {
        const res = await dosenController.getAll(undefined, 1, 500);
        return res.data;
      }
      return [dosenProfile()].filter((d): d is IDosen => !!d);
    },
  );

  // New CPMK Form
  const [newCpmkKode, setNewCpmkKode] = createSignal('');
  const [newCpmkDeskripsi, setNewCpmkDeskripsi] = createSignal('');

  // Attendance Sheet state (studentId -> { status, durasiMangkir, keterangan })
  const [attendanceSheet, setAttendanceSheet] = createSignal<
    Record<
      number,
      {
        status: string;
        durasiMangkir: number;
        keterangan: string;
        resolvedAt?: string | null;
        isVerified?: boolean | null;
        verifiedAt?: string | null;
        verifiedByName?: string | null;
      }
    >
  >({});

  // 1. Fetch Classes (server-side search + lazy loading / load more)
  const KELAS_PAGE_SIZE = 50;
  const [kelasList, setKelasList] = createSignal<KelasKuliah[]>([]);
  const [kelasSearch, setKelasSearch] = createSignal('');
  const [kelasPage, setKelasPage] = createSignal(1);
  const [kelasHasMore, setKelasHasMore] = createSignal(false);
  const [kelasLoading, setKelasLoading] = createSignal(false);
  let kelasDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  const fetchKelas = async (page: number, search: string, append: boolean, pid?: string | null) => {
    setKelasLoading(true);
    try {
      const activePid = pid !== undefined ? pid : selectedPeriodeId();
      const res = await kelasKuliahController.getAll(
        search || undefined,
        page,
        KELAS_PAGE_SIZE,
        undefined,
        activePid || undefined,
      );
      setKelasList((prev) => (append ? [...prev, ...res.data] : res.data));
      setKelasPage(page + 1);
      setKelasHasMore(page < (res.meta?.totalPages || 1));
    } catch {
      toast.showToast('Gagal memuat daftar kelas kuliah', 'error');
    } finally {
      setKelasLoading(false);
    }
  };

  onMount(() => {
    if (selectedPeriodeId()) {
      fetchKelas(1, '', false, selectedPeriodeId());
    }
  });

  // Re-fetch classes whenever selectedPeriodeId changes
  createEffect(() => {
    const pid = selectedPeriodeId();
    if (pid) {
      setKelasSearch('');
      setKelasPage(1);
      fetchKelas(1, '', false, pid);
    }
  });

  onCleanup(() => {
    clearTimeout(kelasDebounceTimer);
  });

  const handleKelasSearch = (q: string) => {
    setKelasSearch(q);
    clearTimeout(kelasDebounceTimer);
    kelasDebounceTimer = setTimeout(() => fetchKelas(1, q, false), 350);
  };

  const handleKelasLoadMore = () => {
    if (kelasHasMore() && !kelasLoading()) {
      fetchKelas(kelasPage(), kelasSearch(), true);
    }
  };

  // Sync selectedPeriodeId when specific kelas detail is loaded (e.g. from URL ?kelas=)
  createEffect(() => {
    const detail = selectedKelasDetail();
    if (detail?.periodeId && selectedPeriodeId() !== detail.periodeId) {
      setSelectedPeriodeId(detail.periodeId);
    }
  });

  const [selectedKelasDetail] = createResource(
    () => (selectedKelasId() && !kelasList().some((k) => k.id === selectedKelasId()) ? selectedKelasId() : null),
    async (kelasId) => {
      try {
        return await kelasKuliahController.getById(kelasId);
      } catch {
        return null;
      }
    },
  );

  const selectedKelas = () => kelasList().find((k) => k.id === selectedKelasId()) || selectedKelasDetail() || null;

  const kelasOptions = () => {
    const list = kelasList() || [];
    const detail = selectedKelasDetail();
    if (!detail) return list;
    return list.some((k) => k.id === detail.id) ? list : [detail, ...list];
  };

  // 2. Fetch BAPs for selected Class
  const [bapData, { refetch: refetchBap }] = createResource(selectedKelasId, async (kelasId) => {
    if (!kelasId) return [];
    try {
      return await presensiController.getBapByKelas(kelasId);
    } catch (e: unknown) {
      toast.showToast('Gagal memuat BAP', 'error');
      return [];
    }
  });

  // 3. Fetch CPMKs for selected Mata Kuliah
  const [cpmkData, { refetch: refetchCpmk }] = createResource(
    () => selectedKelas()?.mataKuliahId,
    async (mkId) => {
      if (!mkId) return [];
      try {
        return await presensiController.getCpmkByMataKuliah(mkId);
      } catch (e: unknown) {
        toast.showToast('Gagal memuat CPMK', 'error');
        return [];
      }
    },
  );

  // Fetch RPS Topics for selected Class
  const [rpsTopics] = createResource(selectedKelasId, async (kelasId) => {
    if (!kelasId) return [];
    try {
      return await presensiController.getRpsTopikByKelas(kelasId);
    } catch (e) {
      return [];
    }
  });

  // 4. Fetch students in Class (via KRS)
  const [krsData] = createResource(
    () => ({ kelasId: selectedKelasId(), loaded: !!selectedKelasId() }),
    async ({ kelasId, loaded }) => {
      if (!loaded || !kelasId) return [];
      try {
        // Load KRS entries for this class (server-side filter)
        const res = await krsController.getAll(undefined, 1, 1000, kelasId);
        return (res.data || []).sort((a, b) => (a.mahasiswa?.nim || '').localeCompare(b.mahasiswa?.nim || '', 'id'));
      } catch (e: unknown) {
        toast.showToast('Gagal memuat mahasiswa kelas', 'error');
        return [];
      }
    },
  );

  // 5. Fetch attendance for selected BAP
  const [savedPresensi] = createResource(selectedBapId, async (bapId) => {
    if (!bapId) return [];
    try {
      return await presensiController.getPresensiByBap(bapId);
    } catch (e) {
      return [];
    }
  });

  // Praktikum resources
  const [rombelData, { refetch: refetchRombel }] = createResource(
    () => (mainTab() === 'praktikum' ? selectedKelasId() : null),
    async (kelasId) => {
      if (!kelasId) return [];
      try {
        return await rombelPraktikumController.getByKelas(kelasId);
      } catch (e: unknown) {
        toast.showToast('Gagal memuat rombel praktikum', 'error');
        return [];
      }
    },
  );

  const [bapPraktikumData, { refetch: refetchBapPraktikum }] = createResource(
    () => (mainTab() === 'praktikum' ? selectedRombelId() : null),
    async (rombelId) => {
      if (!rombelId) return [];
      try {
        return await rombelPraktikumController.getBapByRombel(rombelId);
      } catch (e: unknown) {
        toast.showToast('Gagal memuat BAP praktikum', 'error');
        return [];
      }
    },
  );

  const syncedTanggalSet = () => {
    const teoriList = bapData() || [];
    return new Set(
      teoriList.map((b) => {
        const d = new Date(b.tanggal);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }),
    );
  };

  const handleSyncPresensi = async (rombelId: number, bapPraktikumId: number) => {
    setSyncLoadingPresensiId(bapPraktikumId);
    try {
      const res = await rombelPraktikumController.syncPresensiToKelas(rombelId, bapPraktikumId);
      toast.showToast(
        `Presensi & menit ketidakhadiran (kompensasi) berhasil direkap dan disinkronkan (${res.syncedCount} mahasiswa)`,
        'success',
      );
      refetchBap();
      refetchBapPraktikum();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal sinkronisasi presensi', 'error');
    } finally {
      setSyncLoadingPresensiId(null);
    }
  };

  const getBapPrakAttendanceSummary = (bap: BapPraktikum) => {
    const activeMembers = (currentRombel()?.mahasiswaList || []).filter(
      (m) => (m.mahasiswa?.status || '').toLowerCase() !== 'cuti',
    );
    const presensiList = bap.presensiList || [];
    let hadir = 0;
    let telat = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    for (const p of presensiList) {
      if (p.status === 'hadir') hadir++;
      else if (p.status === 'telat' || p.status === 'terlambat') telat++;
      else if (p.status === 'sakit') sakit++;
      else if (p.status === 'izin') izin++;
      else if (p.status === 'alpa' || p.status === 'unknown') alpa++;
    }
    const recordedCount = presensiList.length;
    const memberCount = activeMembers.length > 0 ? activeMembers.length : recordedCount;
    const presentCount = hadir + telat;
    const excusedCount = sakit + izin;
    const percentage = memberCount > 0 ? Math.round(((presentCount + excusedCount) / memberCount) * 100) : 0;

    let state: 'empty' | 'partial' | 'complete' = 'complete';
    if (recordedCount === 0) {
      state = 'empty';
    } else if (memberCount > 0 && recordedCount < memberCount) {
      state = 'partial';
    }

    const breakdownParts: string[] = [];
    if (hadir > 0) breakdownParts.push(`${hadir}H`);
    if (telat > 0) breakdownParts.push(`${telat}T`);
    if (izin > 0) breakdownParts.push(`${izin}I`);
    if (sakit > 0) breakdownParts.push(`${sakit}S`);
    if (alpa > 0) breakdownParts.push(`${alpa}A`);

    return {
      state,
      hadir,
      telat,
      sakit,
      izin,
      alpa,
      presentCount,
      excusedCount,
      recordedCount,
      memberCount,
      percentage,
      breakdown: breakdownParts.join(' · '),
    };
  };

  const isAllBapPrakSelected = () => {
    const list = bapPraktikumData() || [];
    if (list.length === 0) return false;
    const selectedSet = new Set(selectedBapPrakIds());
    return list.every((b) => selectedSet.has(b.id));
  };

  const toggleSelectBapPrak = (id: number) => {
    setSelectedBapPrakIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAllBapPrak = () => {
    const list = bapPraktikumData() || [];
    if (isAllBapPrakSelected()) {
      setSelectedBapPrakIds([]);
    } else {
      setSelectedBapPrakIds(list.map((b) => b.id));
    }
  };

  const selectUnsyncedBapPrak = () => {
    const list = bapPraktikumData() || [];
    const syncedDates = syncedTanggalSet();
    setSelectedBapPrakIds(list.filter((b) => !syncedDates.has(b.tanggal)).map((b) => b.id));
  };

  const selectUnpresensiedBapPrak = () => {
    const list = bapPraktikumData() || [];
    setSelectedBapPrakIds(list.filter((b) => getBapPrakAttendanceSummary(b).state !== 'complete').map((b) => b.id));
  };

  const handleBulkGeneratePresensi = async (overwrite = false) => {
    const rombelId = selectedRombelId();
    const ids = selectedBapPrakIds();
    if (!rombelId || ids.length === 0 || bulkActionLoading()) return;
    setBulkActionLoading('generate');
    try {
      const res = await rombelPraktikumController.generatePresensiBulk(rombelId, ids, overwrite);
      toast.showToast(
        `Presensi default (100% hadir) berhasil diinisialisasi untuk ${res.sessionCount} sesi (${res.initializedCount} entri baru)`,
        'success',
      );
      await refetchBapPraktikum();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal generate presensi massal', 'error');
    } finally {
      setBulkActionLoading(null);
    }
  };

  const handleBulkSyncPresensi = async () => {
    const rombelId = selectedRombelId();
    const ids = selectedBapPrakIds();
    if (!rombelId || ids.length === 0 || bulkActionLoading()) return;
    setBulkActionLoading('sync');
    try {
      const res = await rombelPraktikumController.syncPresensiBulkToKelas(rombelId, ids);
      toast.showToast(
        `${res.sessionCount} sesi berhasil disinkronkan ke kelas induk (${res.totalSyncedCount} entri mahasiswa)`,
        'success',
      );
      await refetchBapPraktikum();
      refetchBap();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal sinkronisasi presensi massal', 'error');
    } finally {
      setBulkActionLoading(null);
    }
  };

  const handleBulkDeleteBapPrak = async () => {
    const rombelId = selectedRombelId();
    const ids = selectedBapPrakIds();
    if (!rombelId || ids.length === 0 || bulkActionLoading()) return;
    const confirmMsg = `Hapus ${ids.length} sesi BAP Praktikum terpilih?\nSeluruh data presensi praktikum pada sesi terpilih akan ikut terhapus.`;
    if (!window.confirm(confirmMsg)) return;
    setBulkActionLoading('delete');
    try {
      const res = await rombelPraktikumController.deleteBapBulk(rombelId, ids);
      setSelectedBapPrakIds([]);
      const currentSelected = selectedBapPrak();
      if (currentSelected && res.deletedIds.includes(currentSelected.id)) {
        setSelectedBapPrak(null);
      }
      toast.showToast(`${res.deletedCount} sesi BAP Praktikum berhasil dihapus`, 'success');
      await refetchBapPraktikum();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menghapus BAP Praktikum secara massal', 'error');
    } finally {
      setBulkActionLoading(null);
    }
  };

  const handleSyncNilai = async (rombelId: number) => {
    setSyncLoadingNilai(true);
    try {
      const res = await rombelPraktikumController.syncNilaiToKelas(rombelId);
      toast.showToast(`Nilai praktikum tersinkron ke kelas induk (${res.syncedCount} komponen)`, 'success');
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal sinkronisasi nilai', 'error');
    } finally {
      setSyncLoadingNilai(false);
    }
  };

  const handleCreateRombel = async (e: Event) => {
    e.preventDefault();
    const kelasId = selectedKelasId();
    if (!kelasId) {
      toast.showToast('Pilih kelas kuliah terlebih dahulu', 'error');
      return;
    }
    if (!namaGroupRombel().trim()) {
      toast.showToast('Nama Rombel wajib diisi', 'error');
      return;
    }
    setIsSubmittingRombel(true);
    try {
      const created = await rombelPraktikumController.createRombel({
        kelasKuliahId: kelasId,
        namaGroup: namaGroupRombel().trim(),
        keterangan: keteranganRombel().trim() || null,
      });
      toast.showToast('Rombel Praktikum berhasil dibuat', 'success');
      setShowRombelModal(false);
      setNamaGroupRombel('');
      setKeteranganRombel('');
      await refetchRombel();
      setSelectedRombelId(created.id);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal membuat rombel', 'error');
    } finally {
      setIsSubmittingRombel(false);
    }
  };

  const currentRombel = () => (rombelData() || []).find((r) => r.id === selectedRombelId());

  const handleDeleteRombel = async () => {
    const rombelId = selectedRombelId();
    if (!rombelId || isDeletingRombel()) return;
    setIsDeletingRombel(true);
    try {
      await rombelPraktikumController.deleteRombel(rombelId);
      toast.showToast('Rombel Praktikum berhasil dihapus', 'success');
      setShowDeleteRombelModal(false);
      setSelectedRombelId(null);
      setSelectedBapId(null);
      await refetchRombel();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus rombel', 'error');
    } finally {
      setIsDeletingRombel(false);
    }
  };

  const openAssignModal = () => {
    const r = currentRombel();
    if (!r) return;
    const initialSet = new Set<number>((r.mahasiswaList || []).map((m) => m.mahasiswaId));
    setAssignedMhsSet(initialSet);
    setSearchAssignMhsText('');
    setAssignTab('krs');
    setShowAssignMhsModal(true);
  };

  const toggleAssignMhs = (mhsId: number) => {
    setAssignedMhsSet((prev) => {
      const next = new Set(prev);
      if (next.has(mhsId)) {
        next.delete(mhsId);
      } else {
        next.add(mhsId);
      }
      return next;
    });
  };

  const handleSaveRombelMembers = async (e: Event) => {
    e.preventDefault();
    const rombelId = selectedRombelId();
    if (!rombelId) return;
    setIsSavingMembers(true);
    try {
      const ids = Array.from(assignedMhsSet());
      await rombelPraktikumController.assignMahasiswa(rombelId, ids);
      toast.showToast(`Berhasil menyimpan ${ids.length} anggota Rombel`, 'success');
      setShowAssignMhsModal(false);
      await refetchRombel();
      refetchBapPraktikum();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan anggota rombel', 'error');
    } finally {
      setIsSavingMembers(false);
    }
  };

  const openCreateBapPrakModal = () => {
    setEditBapPrakId(null);
    const maxSesi = (bapPraktikumData() || []).reduce((max, b) => Math.max(max, b.sesiKe || 0), 0);
    setSelectedSesiIdsPrak(maxSesi > 0 ? [maxSesi + 1] : [1]);
    setTanggalPrak(getTodayString());
    setMateriPrak('');
    setCatatanPrak('');
    setDurasiPrak(100);
    setInstrukturIdPrak(currentRombel()?.instrukturId ?? dosenProfile()?.id ?? null);
    setSelectedTopikPrakIds([]);
    setShowCreateBapPrakModal(true);
  };

  const openEditBapPrakModal = (bapPrak: BapPraktikum) => {
    setEditBapPrakId(bapPrak.id);
    setSelectedSesiIdsPrak([bapPrak.sesiKe]);
    setTanggalPrak(bapPrak.tanggal);
    setMateriPrak(bapPrak.materi);
    setTemaPrak(bapPrak.tema || '');
    setCatatanPrak(bapPrak.catatan || '');
    setDurasiPrak(bapPrak.durasiMenit);
    setInstrukturIdPrak(bapPrak.instrukturId ?? currentRombel()?.instrukturId ?? null);
    setSelectedTopikPrakIds([]);
    setShowCreateBapPrakModal(true);
  };

  const handleCreateBapPrak = async (e: Event) => {
    e.preventDefault();
    const rombelId = selectedRombelId();
    if (!rombelId) {
      toast.showToast('Pilih Rombel Praktikum terlebih dahulu', 'error');
      return;
    }
    if (!materiPrak().trim()) {
      toast.showToast('Materi praktikum wajib diisi', 'error');
      return;
    }
    setIsSubmittingBapPrak(true);
    try {
      if (selectedSesiIdsPrak().length === 0) {
        toast.showToast('Pilih minimal satu sesi', 'error');
        setIsSubmittingBapPrak(false);
        return;
      }
      const common = {
        tanggal: tanggalPrak(),
        tema: temaPrak().trim() || null,
        materi: materiPrak().trim(),
        durasiMenit: durasiPrak(),
        catatan: catatanPrak().trim() || null,
        instrukturId: instrukturIdPrak() ?? null,
      };
      const editId = editBapPrakId();
      if (editId) {
        await rombelPraktikumController.updateBap(editId, {
          sesiKe: selectedSesiIdsPrak()[0],
          ...common,
        });
        toast.showToast('Sesi BAP Praktikum berhasil diperbarui', 'success');
      } else {
        await rombelPraktikumController.createBap({
          rombelPraktikumId: rombelId,
          sesiKe: selectedSesiIdsPrak()[0],
          sesiIds: selectedSesiIdsPrak().length > 1 ? selectedSesiIdsPrak() : undefined,
          ...common,
        });
        toast.showToast('BAP Praktikum berhasil dibuat', 'success');
      }
      setShowCreateBapPrakModal(false);
      setMateriPrak('');
      setCatatanPrak('');
      setInstrukturIdPrak(null);
      refetchBapPraktikum();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan BAP Praktikum', 'error');
    } finally {
      setIsSubmittingBapPrak(false);
    }
  };

  const openPresensiPrakModal = async (bapPrak: BapPraktikum) => {
    setSelectedBapPrak(bapPrak);
    try {
      const saved = await rombelPraktikumController.getPresensiByBap(bapPrak.id);
      const r = currentRombel();
      const mhsList = r?.mahasiswaList || [];
      const sheet: Record<
        number,
        {
          status: string;
          durasiMangkir: number;
          keterangan: string;
          verifiedAt?: string | null;
          verifiedByName?: string | null;
        }
      > = {};

      for (const item of mhsList) {
        const existing = saved.find((p) => p.mahasiswaId === item.mahasiswaId);
        sheet[item.mahasiswaId] = {
          status: existing?.status || 'hadir',
          durasiMangkir: existing?.durasiMangkir || 0,
          keterangan: existing?.keterangan || '',
          verifiedAt: existing?.verifiedAt || null,
          verifiedByName: existing?.verifiedByName || null,
        };
      }
      setPresensiPrakSheet(sheet);
      setShowPresensiPrakModal(true);
    } catch (err: unknown) {
      toast.showToast('Gagal memuat presensi praktikum', 'error');
    }
  };

  const handleSavePresensiPrak = async (e: Event) => {
    e.preventDefault();
    const bapPrak = selectedBapPrak();
    if (!bapPrak) return;

    setIsSavingPresensiPrak(true);
    try {
      const sheet = presensiPrakSheet();
      const presensiList = Object.entries(sheet).map(([mhsIdStr, val]) => ({
        mahasiswaId: parseInt(mhsIdStr),
        status: val.status as 'hadir' | 'izin' | 'sakit' | 'alpa' | 'telat' | 'unknown',
        durasiMangkir: val.status === 'telat' ? Number(val.durasiMangkir || 0) : 0,
        keterangan: val.keterangan ? val.keterangan.trim() : null,
      }));

      const result = await rombelPraktikumController.savePresensiBulk({
        bapPraktikumId: bapPrak.id,
        presensiList,
      });

      toast.showToast('Presensi praktikum berhasil disimpan', 'success');
      if (result.skippedCuti && result.skippedCuti > 0) {
        toast.showToast(`${result.skippedCuti} mahasiswa berstatus cuti dilewati.`, 'info');
      }
      setShowPresensiPrakModal(false);
      refetchBapPraktikum();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan presensi praktikum', 'error');
    } finally {
      setIsSavingPresensiPrak(false);
    }
  };

  const openNilaiPrakModal = async () => {
    const rombelId = selectedRombelId();
    if (!rombelId) return;

    try {
      const saved = await nilaiPraktikController.getByRombel(rombelId);
      const r = currentRombel();
      const mhsList = r?.mahasiswaList || [];
      const sheet: Record<number, { nilaiAngka: number; keterangan: string }> = {};

      for (const item of mhsList) {
        const existing = saved.find((n) => n.mahasiswaId === item.mahasiswaId);
        sheet[item.mahasiswaId] = {
          nilaiAngka: existing ? Number(existing.nilaiAngka) : 0,
          keterangan: existing?.keterangan || '',
        };
      }
      setNilaiPrakSheet(sheet);
      setShowNilaiPrakModal(true);
    } catch (err: unknown) {
      toast.showToast('Gagal memuat nilai praktikum', 'error');
    }
  };

  const handleSaveNilaiPrak = async (e: Event) => {
    e.preventDefault();
    const rombelId = selectedRombelId();
    if (!rombelId) return;

    setIsSavingNilaiPrak(true);
    try {
      const sheet = nilaiPrakSheet();
      const nilaiList = Object.entries(sheet).map(([mhsIdStr, val]) => ({
        mahasiswaId: parseInt(mhsIdStr),
        nilaiAngka: val.nilaiAngka,
        keterangan: val.keterangan,
      }));

      await nilaiPraktikController.saveBulk({
        rombelPraktikumId: rombelId,
        nilaiList,
      });

      toast.showToast('Nilai praktikum berhasil disimpan', 'success');
      setShowNilaiPrakModal(false);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal menyimpan nilai praktikum', 'error');
    } finally {
      setIsSavingNilaiPrak(false);
    }
  };

  // Initialize attendance sheet when students or savedPresensi loads
  createEffect(() => {
    const listMhs = krsData() || [];
    const saved = savedPresensi() || [];

    const initialSheet: Record<
      number,
      {
        status: string;
        durasiMangkir: number;
        keterangan: string;
        resolvedAt?: string | null;
        isVerified?: boolean | null;
        verifiedAt?: string | null;
        verifiedByName?: string | null;
      }
    > = {};

    for (const k of listMhs) {
      const existing = saved.find((p) => p.mahasiswaId === k.mahasiswaId);
      if (existing) {
        initialSheet[k.mahasiswaId] = {
          status: existing.status,
          durasiMangkir: existing.durasiMangkir,
          keterangan: existing.keterangan || '',
          resolvedAt: existing.resolvedAt || null,
          isVerified: existing.isVerified ?? null,
          verifiedAt: existing.verifiedAt || null,
          verifiedByName: existing.verifiedByName || null,
        };
      } else {
        initialSheet[k.mahasiswaId] = {
          status: 'hadir',
          durasiMangkir: 0,
          keterangan: '',
          resolvedAt: null,
          isVerified: null,
          verifiedAt: null,
          verifiedByName: null,
        };
      }
    }

    setAttendanceSheet(initialSheet);
  });

  // Handlers
  const openAddBap = () => {
    setEditBapId(null);
    setTanggal(getTodayString());
    const maxPertemuan = (bapData() || []).reduce((max, b) => Math.max(max, b.pertemuanKe || 0), 0);
    setSelectedPertemuanIds(maxPertemuan > 0 ? [maxPertemuan + 1] : [1]);
    setSelectedSesiIdsPrak([]);
    setMateri('');
    setCatatan('');
    setDurasiMenit(100);
    setSelectedCpmkId(null);
    setSelectedTopikIds([]);
    setShowBapModal(true);
  };

  const openEditBap = () => {
    const activeBap = bapData()?.find((b) => b.id === selectedBapId());
    if (!activeBap) return;
    setEditBapId(activeBap.id);
    setTanggal(activeBap.tanggal);
    setSelectedPertemuanIds([activeBap.pertemuanKe]);
    setMateri(activeBap.materi);
    setCatatan(activeBap.catatan || '');
    setDurasiMenit(activeBap.durasiMenit);
    setSelectedCpmkId(activeBap.cpmkId || null);
    setSelectedTopikIds(activeBap.topikIds || []);
    setShowBapModal(true);
  };

  const handleSaveBap = async (e: Event) => {
    e.preventDefault();
    const kelasId = selectedKelasId();
    if (!kelasId) return;
    if (selectedPertemuanIds().length === 0) {
      toast.showToast('Pilih minimal satu pertemuan', 'error');
      return;
    }

    try {
      const selectedTopics = (rpsTopics() || []).filter((t) => selectedTopikIds().includes(t.id));
      const autoMateri = selectedTopics.map((t) => `P${t.pertemuanKe}: ${t.topik}`).join(', ');
      const finalMateri = materi() || autoMateri || 'Materi Perkuliahan RPS';

      const common = {
        tanggal: tanggal(),
        materi: finalMateri,
        catatan: catatan() && catatan().trim() !== '' ? catatan().trim() : undefined,
        durasiMenit: durasiMenit(),
        cpmkId: selectedCpmkId() || selectedTopics[0]?.cpmkId || undefined,
        topikIds: selectedTopikIds(),
        dosenId: dosenProfile()?.id || selectedKelas()?.dosenPengajarKelas?.[0]?.dosenId || 1,
      };

      let activeBapId = editBapId();
      if (activeBapId) {
        await presensiController.updateBap(activeBapId, {
          pertemuanKe: selectedPertemuanIds()[0],
          ...common,
        });
        toast.showToast('BAP berhasil diperbarui', 'success');
      } else {
        const newBap = await presensiController.createBap({
          kelasKuliahId: kelasId,
          pertemuanKe: selectedPertemuanIds()[0],
          ...common,
        });
        toast.showToast('BAP berhasil dibuat', 'success');
        activeBapId = newBap.id;
      }

      setShowBapModal(false);
      refetchBap();
      if (activeBapId) {
        setSelectedBapId(activeBapId);
      }
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan BAP', 'error');
    }
  };

  const handleDeleteBap = async (bapId: number) => {
    const bapToDelete = (bapData() || []).find((b) => b.id === bapId);
    const confirmMsg = bapToDelete
      ? `Hapus BAP Pertemuan ${bapToDelete.pertemuanKe} (${bapToDelete.tanggal})?\nPresensi terkait akan ikut terhapus.`
      : 'Hapus BAP ini?';
    if (!window.confirm(confirmMsg)) return;
    try {
      await presensiController.deleteBap(bapId);
      toast.showToast('BAP berhasil dihapus', 'success');
      if (selectedBapId() === bapId) {
        setSelectedBapId(null);
      }
      refetchBap();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus BAP', 'error');
    }
  };

  const handleDuplicateBap = (bapId: number) => {
    const sourceBap = bapData()?.find((b) => b.id === bapId);
    if (!sourceBap) return;
    const existingPertemuan = new Set((bapData() || []).map((b) => b.pertemuanKe));
    let nextPertemuan = sourceBap.pertemuanKe + 1;
    while (existingPertemuan.has(nextPertemuan)) {
      nextPertemuan += 1;
    }
    setDuplicateSourceBapId(bapId);
    setDuplicateTargetPertemuan(nextPertemuan);
    setDuplicateTargetTanggal(sourceBap.tanggal);
    setDuplicateLoading(false);
    setShowDuplicateModal(true);
  };

  const executeDuplicate = async () => {
    const sourceBapId = duplicateSourceBapId();
    if (!sourceBapId) return;
    const targetPertemuan = duplicateTargetPertemuan();
    if (!targetPertemuan || targetPertemuan <= 0) {
      toast.showToast('Masukkan nomor pertemuan yang valid.', 'error');
      return;
    }
    setDuplicateLoading(true);
    try {
      const newBap = await presensiController.duplicateBap(sourceBapId, {
        pertemuanKe: targetPertemuan,
        tanggal: duplicateTargetTanggal() || undefined,
      });
      toast.showToast(
        `BAP Pertemuan ${newBap.pertemuanKe} berhasil diduplikasi (${newBap.presensiCount} presensi disalin).`,
        'success',
      );
      setShowDuplicateModal(false);
      refetchBap();
      setSelectedBapId(newBap.id);
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menduplikasi BAP.', 'error');
    } finally {
      setDuplicateLoading(false);
    }
  };

  const handleDeleteBapPrak = async (bapPrakId: number) => {
    const bap = (bapPraktikumData() || []).find((b) => b.id === bapPrakId);
    const confirmMsg = bap
      ? `Hapus BAP Praktikum Sesi ${bap.sesiKe} (${bap.tanggal})?\nPresensi terkait akan ikut terhapus.`
      : 'Hapus BAP Praktikum ini?';
    if (!window.confirm(confirmMsg)) return;
    try {
      await rombelPraktikumController.deleteBap(bapPrakId);
      setSelectedBapPrakIds((prev) => prev.filter((id) => id !== bapPrakId));
      toast.showToast('BAP Praktikum berhasil dihapus', 'success');
      refetchBapPraktikum();
      if (selectedBapPrak()?.id === bapPrakId) {
        setSelectedBapPrak(null);
      }
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus BAP Praktikum', 'error');
    }
  };

  const handleCreateCpmk = async (e: Event) => {
    e.preventDefault();
    const mkId = selectedKelas()?.mataKuliahId;
    if (!mkId) return;

    try {
      const newCpmk = await presensiController.createCpmk({
        mataKuliahId: mkId,
        kode: newCpmkKode(),
        deskripsi: newCpmkDeskripsi(),
      });
      toast.showToast('CPMK berhasil ditambahkan', 'success');
      setShowCpmkModal(false);
      refetchCpmk();
      setSelectedCpmkId(newCpmk.id);
      setNewCpmkKode('');
      setNewCpmkDeskripsi('');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menambahkan CPMK', 'error');
    }
  };

  const handleStatusChange = (mhsId: number, status: string) => {
    setAttendanceSheet((prev) => ({
      ...prev,
      [mhsId]: {
        ...prev[mhsId],
        status,
        durasiMangkir: status === 'telat' ? 15 : 0, // default late duration to 15m
      },
    }));
  };

  const handleMangkirChange = (mhsId: number, durasi: number) => {
    setAttendanceSheet((prev) => ({
      ...prev,
      [mhsId]: {
        ...prev[mhsId],
        durasiMangkir: durasi,
      },
    }));
  };

  const handleKeteranganChange = (mhsId: number, ket: string) => {
    setAttendanceSheet((prev) => ({
      ...prev,
      [mhsId]: {
        ...prev[mhsId],
        keterangan: ket,
      },
    }));
  };

  const handleSaveAttendance = async () => {
    const bapId = selectedBapId();
    if (!bapId) return;

    const sheet = attendanceSheet();
    const presensiList = Object.entries(sheet).map(([mhsId, data]) => ({
      mahasiswaId: parseInt(mhsId),
      status: data.status,
      durasiMangkir: data.durasiMangkir,
      keterangan: data.keterangan,
    }));

    try {
      const result = await presensiController.saveBulkPresensi({ bapId, presensiList });
      toast.showToast('Presensi berhasil disimpan', 'success');
      if (result.skippedCuti && result.skippedCuti > 0) {
        toast.showToast(`${result.skippedCuti} mahasiswa berstatus cuti dilewati.`, 'info');
      }
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menyimpan presensi', 'error');
    }
  };

  // BAP Teori print list
  const printBapList = () => {
    const kelasId = selectedKelasId();
    if (!kelasId) return [];
    return (bapData() || [])
      .filter((b) => b.kelasKuliahId === kelasId)
      .sort((a, b) => a.pertemuanKe - b.pertemuanKe || a.id - b.id);
  };

  // BAP Praktikum print list
  const printBapPrakList = () => {
    const rombelId = selectedRombelId();
    if (!rombelId) return [];
    return [...(bapPraktikumData() || [])].sort((a, b) => a.sesiKe - b.sesiKe || a.id - b.id);
  };

  const currentKelasPrint = () => selectedKelas();

  const currentDosenPrint = () => {
    const kelas = currentKelasPrint();
    return kelas?.dosenPengajarKelas?.[0]?.dosen?.nama || '';
  };

  const openBapPrintWindow = () => {
    const kelas = currentKelasPrint();
    const dosenNama = currentDosenPrint() || '-';
    const rows = printBapList();
    const title = kelas?.mataKuliah?.kode
      ? `[${kelas.mataKuliah.kode}] ${kelas.mataKuliah.nama}`
      : kelas?.mataKuliah?.nama || '';
    const kelasLabel = kelas?.namaKelas || '';

    const rowsHtml = rows
      .map(
        (bap, i) => `
 <tr>
 <td class="border px-3 py-2 text-center">${i + 1}</td>
 <td class="border px-3 py-2 text-center">${bap.pertemuanKe}</td>
 <td class="border px-3 py-2 text-center">${bap.tanggal}</td>
 <td class="border px-3 py-2">${bap.materi}</td>
 <td class="border px-3 py-2 text-center">${bap.durasiMenit} mnt</td>
 <td class="border px-3 py-2"></td>
 </tr>`,
      )
      .join('');

    const html = `<!DOCTYPE html>
<html>
<head>
 <meta charset="utf-8" />
 <title>BAP</title>
 <style>
 body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 24px; }
 h2 { text-align: center; margin: 0 0 8px; font-size: 18px; }
 .sub { text-align: center; font-size: 14px; margin: 2px 0; }
 table { width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 16px; }
 th, td { border: 1px solid #000; padding: 8px 12px; text-align: left; }
 th { background: #eee; }
 .sign-area { text-align: right; margin-top: 48px; }
 .sign-box { display: inline-block; margin-right: 32px; text-align: center; }
 </style>
</head>
<body>
 <h2>BERITA ACARA PERKULIAHAN (BAP)</h2>
 <p class="sub">${title} · Kelas ${kelasLabel}</p>
 <p class="sub">Dosen Pengampu: ${dosenNama}</p>
 <table>
 <thead>
 <tr>
 <th>No</th><th>Pertemuan</th><th>Tanggal</th><th>Materi</th><th>Durasi</th><th>Tanda Tangan</th>
 </tr>
 </thead>
 <tbody>${rowsHtml}</tbody>
 </table>
 <div class="sign-area">
 <div class="sign-box">
 <p style="margin-bottom:56px">(_______________)</p>
 <p>${dosenNama}</p>
 </div>
 </div>
 <script>
 window.onload = function() { window.print(); };
 <\/script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      toast.showToast('Popup diblokir. Aktifkan popup untuk mencetak.', 'error');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const openBapPrakPrintWindow = () => {
    const rombel = currentRombel();
    const rows = printBapPrakList();
    const rombelLabel = rombel?.namaGroup || '';
    const instrukturNama = rombel?.instruktur?.nama || 'Instruktur';

    const rowsHtml = rows
      .map(
        (bap, i) => `
 <tr>
 <td class="border px-3 py-2 text-center">${i + 1}</td>
 <td class="border px-3 py-2 text-center">${bap.sesiKe}</td>
 <td class="border px-3 py-2 text-center">${bap.tanggal}</td>
 <td class="border px-3 py-2">${bap.tema || '-'}</td>
 <td class="border px-3 py-2">${bap.materi}</td>
 <td class="border px-3 py-2 text-center">${bap.durasiMenit} mnt</td>
 <td class="border px-3 py-2"></td>
 </tr>`,
      )
      .join('');

    const html = `<!DOCTYPE html>
<html>
<head>
 <meta charset="utf-8" />
 <title>BAP Praktikum</title>
 <style>
 body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 24px; }
 h2 { text-align: center; margin: 0 0 8px; font-size: 18px; }
 .sub { text-align: center; font-size: 14px; margin: 2px 0; }
 table { width: 100%; border-collapse: collapse; font-size: 14px; margin-top: 16px; }
 th, td { border: 1px solid #000; padding: 8px 12px; text-align: left; }
 th { background: #eee; }
 .sign-area { text-align: right; margin-top: 48px; }
 .sign-box { display: inline-block; margin-right: 32px; text-align: center; }
 </style>
</head>
<body>
 <h2>BERITA ACARA PRAKTIKUM (BAP)</h2>
 <p class="sub">Kelas Praktikum (Rombel): ${rombelLabel}</p>
 <p class="sub">Instruktur: ${instrukturNama}</p>
 <table>
 <thead>
 <tr>
 <th>No</th><th>Sesi</th><th>Tanggal</th><th>Tema</th><th>Materi</th><th>Durasi</th><th>Tanda Tangan</th>
 </tr>
 </thead>
 <tbody>${rowsHtml}</tbody>
 </table>
 <div class="sign-area">
 <div class="sign-box">
 <p style="margin-bottom:56px">(_______________)</p>
 <p>${instrukturNama}</p>
 </div>
 </div>
 <script>
 window.onload = function() { window.print(); };
 <\/script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      toast.showToast('Popup diblokir. Aktifkan popup untuk mencetak.', 'error');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex items-center justify-between">
          <div>
            <h1 class="page-title">Jurnal & Presensi Kuliah</h1>
            <p class="text-base text-secondary-500 dark:text-secondary-200">
              Isi Berita Acara Perkuliahan (BAP) dan Presensi kehadiran mahasiswa
            </p>
          </div>
          <Show when={selectedKelasId() && mainTab() === 'teori'}>
            <div class="flex items-center gap-2">
              <A
                href={`/input-nilai?kelas=${selectedKelasId()}`}
                class="inline-flex items-center px-4 py-2 text-base font-semibold rounded-full border border-action text-action hover:bg-action-50 active:scale-95 transition-all dark:text-brand-300 dark:border-brand-700 dark:hover:bg-brand-900/30"
              >
                Input Nilai Kelas
              </A>
              <Button onClick={openAddBap} variant="primary">
                + Buat Pertemuan / BAP
              </Button>
            </div>
          </Show>
        </div>
        {/* Main Tab Switcher */}
        <div class="border-b border-secondary-200 dark:border-secondary-800 pb-3">
          <Tabs
            size="lg"
            active={mainTab()}
            onChange={setMainTab}
            tabs={[
              { key: 'teori', label: 'Kelas Teori' },
              { key: 'praktikum', label: 'Rombel / Praktik' },
              { key: 'monitoring', label: '📊 Monitoring Kesesuaian RPS' },
            ]}
          />
        </div>

        <Show when={mainTab() === 'teori'}>
          {/* Selection bar */}
          <div class="bg-white border border-secondary-100 p-6 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-4 dark:bg-secondary-900 dark:border-secondary-800">
            <div>
              <SearchableSelect
                label="Periode Semester"
                placeholder="-- Pilih Periode Semester --"
                value={selectedPeriodeId()}
                options={periodeOptions()}
                onChange={(val) => handlePeriodeChange(val ? String(val) : null)}
                isLoading={periodeData.loading}
              />
            </div>

            <div>
              <SearchableSelect
                label="Pilih Kelas Kuliah"
                placeholder={selectedPeriodeId() ? '-- Cari & Pilih Kelas Kuliah --' : '-- Pilih Periode Dahulu --'}
                disabled={!selectedPeriodeId()}
                value={selectedKelasId()}
                options={kelasOptions().map((kelas) => ({
                  label: `${kelas.mataKuliah?.kode ? `[${kelas.namaKelas}] ` : ''}${kelas.mataKuliah?.nama}`,
                  value: kelas.id,
                }))}
                onChange={(val) => {
                  setSelectedKelasId(val ? Number(val) : null);
                  setSelectedBapId(null);
                }}
                onSearch={handleKelasSearch}
                hasMore={kelasHasMore()}
                onLoadMore={handleKelasLoadMore}
                isLoading={kelasLoading()}
              />
            </div>

            <Show when={selectedKelasId()}>
              <div>
                <SearchableSelect
                  label="Pilih Pertemuan / BAP"
                  placeholder="-- Pilih Pertemuan --"
                  value={selectedBapId()}
                  options={(bapData() || []).map((bap) => ({
                    label: `Pertemuan ${bap.pertemuanKe} (${bap.tanggal}) - ${bap.materi}`,
                    value: bap.id,
                  }))}
                  onChange={(val) => {
                    setSelectedBapId(val ? Number(val) : null);
                  }}
                />
              </div>
            </Show>
          </div>

          {/* Main Content Area */}
          <Show when={selectedKelasId() && selectedBapId()}>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left BAP Summary */}
              <div class="bg-white border border-secondary-100 rounded-2xl p-6 flex flex-col gap-4 lg:col-span-1 h-fit dark:bg-secondary-900 dark:border-secondary-800">
                <div class="flex justify-between items-center border-b pb-2">
                  <h3 class="font-bold text-secondary-800 dark:text-white">Detail Berita Acara (BAP)</h3>
                  <div class="flex items-center gap-2">
                    <Button onClick={openEditBap} variant="secondary" class="py-1 px-2.5 text-caption">
                      Edit
                    </Button>
                    <Button
                      onClick={() => handleDuplicateBap(selectedBapId()!)}
                      variant="secondary"
                      class="py-1 px-2.5 text-caption"
                    >
                      Duplikasi
                    </Button>
                    <Button onClick={() => setShowPrintModal(true)} variant="accent" class="py-1 px-2.5 text-caption">
                      Cetak BAP
                    </Button>
                    <Show when={selectedBapId()}>
                      <Button
                        onClick={() => handleDeleteBap(selectedBapId()!)}
                        variant="danger"
                        class="py-1 px-2.5 text-caption"
                      >
                        Hapus
                      </Button>
                    </Show>
                  </div>
                </div>

                <div class="flex flex-col gap-1">
                  <span class="text-caption font-semibold text-secondary-400 uppercase dark:text-secondary-200">
                    Materi Pokok (CPMK)
                  </span>
                  <span class="text-base font-semibold text-action">
                    {(() => {
                      const activeBapObj = bapData()?.find((b) => b.id === selectedBapId());
                      const cpmkObj = cpmkData()?.find((c) => c.id === activeBapObj?.cpmkId);
                      return cpmkObj ? `[${cpmkObj.kode}] ${cpmkObj.deskripsi}` : 'N/A';
                    })()}
                  </span>
                </div>

                <div class="flex flex-col gap-1">
                  <span class="text-caption font-semibold text-secondary-400 uppercase dark:text-secondary-200">
                    Materi Utama (RPS)
                  </span>
                  <span class="text-base text-secondary-700 dark:text-secondary-200">
                    {bapData()?.find((b) => b.id === selectedBapId())?.materi || '-'}
                  </span>
                </div>

                <div class="flex flex-col gap-1">
                  <span class="text-caption font-semibold text-secondary-400 uppercase dark:text-secondary-200">
                    Catatan Pertemuan
                  </span>
                  <span class="text-base text-secondary-700 dark:text-secondary-200">
                    {bapData()?.find((b) => b.id === selectedBapId())?.catatan || '-'}
                  </span>
                </div>

                <div class="grid grid-cols-2 gap-4">
                  <div class="flex flex-col gap-1">
                    <span class="text-caption font-semibold text-secondary-400 uppercase dark:text-secondary-200">
                      Pertemuan Ke
                    </span>
                    <span class="text-base font-bold text-secondary-800 dark:text-white">
                      {bapData()?.find((b) => b.id === selectedBapId())?.pertemuanKe || '-'}
                    </span>
                  </div>
                  <div class="flex flex-col gap-1">
                    <span class="text-caption font-semibold text-secondary-400 uppercase dark:text-secondary-200">
                      Durasi Kelas
                    </span>
                    <span class="text-base font-bold text-secondary-800 dark:text-white">
                      {bapData()?.find((b) => b.id === selectedBapId())?.durasiMenit || 0} Menit
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Attendance Table */}
              <div class="bg-white border border-secondary-100 rounded-2xl p-6 lg:col-span-2 flex flex-col gap-4 dark:bg-secondary-900 dark:border-secondary-800">
                <div class="flex items-center justify-between border-b pb-4 flex-wrap gap-2">
                  <h3 class="font-bold text-secondary-800 dark:text-white">Presensi Kehadiran Mahasiswa</h3>
                  <div class="flex items-center gap-2">
                    <Show when={selectedBapId()}>
                      <A
                        href={`/cbt/manage?fromBap=1&kelasKuliahId=${selectedKelasId()}&pertemuanKe=${
                          bapData()?.find((b) => b.id === selectedBapId())?.pertemuanKe || ''
                        }&materi=${encodeURIComponent(bapData()?.find((b) => b.id === selectedBapId())?.materi || '')}`}
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-caption font-semibold bg-action/10 hover:bg-action/20 text-action transition active:scale-95 border border-action/20 shadow-sm"
                        title="Buat sesi ujian daring CBT untuk kelas dan pertemuan BAP ini"
                      >
                        <span>⚡</span>
                        <span>Buat Sesi CBT</span>
                      </A>
                    </Show>
                    <Button onClick={handleSaveAttendance} variant="success">
                      Simpan Presensi
                    </Button>
                  </div>
                </div>

                <div class="overflow-x-auto">
                  <table class="w-full text-left text-base border-collapse">
                    <thead>
                      <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-caption font-semibold dark:border-secondary-800">
                        <th class="py-3 px-4">NIM / Nama</th>
                        <th class="py-3 px-4">Status Kehadiran</th>
                        <th class="py-3 px-4">Durasi Keterlambatan</th>
                        <th class="py-3 px-4">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={krsData() || []}>
                        {(k) => {
                          const state = () =>
                            attendanceSheet()[k.mahasiswaId] || { status: 'hadir', durasiMangkir: 0, keterangan: '' };
                          return (
                            <tr class="border-b border-secondary-50 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/50">
                              <td class="py-4 px-4">
                                <div class="flex items-center gap-2">
                                  <StudentAvatar
                                    foto={k.mahasiswa?.foto}
                                    nama={k.mahasiswa?.nama || '-'}
                                    nim={k.mahasiswa?.nim}
                                    size="sm"
                                  />
                                  <div>
                                    <div class="font-bold text-secondary-800 dark:text-white">{k.mahasiswa?.nama}</div>
                                    <div class="text-caption text-secondary-400 dark:text-secondary-200">
                                      {k.mahasiswa?.nim}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td class="py-4 px-4">
                                <div class="flex flex-col gap-2">
                                  <div class="flex items-center gap-2">
                                    <For each={kelasStatusOptions()}>
                                      {(st) => {
                                        const locked =
                                          Boolean(state().verifiedAt) &&
                                          !auth.hasRole(['admin', 'super_admin', 'prodi']);
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => handleStatusChange(k.mahasiswaId, st)}
                                            disabled={locked}
                                            class={`px-3 py-1.5 rounded-lg text-caption font-bold transition-all border ${
                                              locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                                            } ${
                                              state().status === st
                                                ? st === 'hadir'
                                                  ? 'bg-action-50 text-action border-action-200'
                                                  : st === 'alpa'
                                                    ? 'bg-red-50 text-red-700 border-red-200'
                                                    : st === 'unknown'
                                                      ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950 dark:text-purple-300'
                                                      : 'bg-action-50 text-action border-action-200'
                                                : 'bg-transparent text-secondary-400 dark:text-secondary-300 border-secondary-200 hover:bg-secondary-100'
                                            }`}
                                            title={statusFullLabel(st)}
                                          >
                                            {st === 'unknown' ? '? UNKNOWN' : statusLabel(st)}
                                          </button>
                                        );
                                      }}
                                    </For>
                                  </div>
                                  <Show when={state().verifiedAt}>
                                    <VerifiedBadge
                                      verifiedAt={state().verifiedAt}
                                      verifiedByName={state().verifiedByName}
                                    />
                                  </Show>
                                </div>
                              </td>
                              <td class="py-4 px-4">
                                <Show
                                  when={state().status === 'telat'}
                                  fallback={
                                    <span class="text-caption text-secondary-400 italic dark:text-secondary-200">
                                      {state().status === 'hadir'
                                        ? '0'
                                        : state().status === 'unknown'
                                          ? `${state().durasiMangkir} Menit`
                                          : 'Full Sesi'}
                                    </span>
                                  }
                                >
                                  <div class="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min="1"
                                      value={state().durasiMangkir}
                                      onInput={(e) =>
                                        handleMangkirChange(k.mahasiswaId, parseInt(e.currentTarget.value) || 0)
                                      }
                                      class="w-16 bg-secondary-50 border border-secondary-200 rounded-lg px-2 py-1 text-caption text-center focus:outline-none dark:bg-secondary-800 dark:border-secondary-700"
                                    />
                                    <span class="text-caption text-secondary-500 dark:text-secondary-200">Menit</span>
                                  </div>
                                </Show>
                              </td>
                              <td class="py-4 px-4">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setKeteranganModalMhsId(k.mahasiswaId);
                                    setKeteranganDraft(state().keterangan || '');
                                  }}
                                  class={`w-full max-w-[180px] truncate text-left text-caption rounded-lg px-3 py-1.5 border transition-colors ${
                                    state().keterangan
                                      ? 'bg-secondary-100 border-secondary-200 text-secondary-700 dark:bg-secondary-800 dark:border-secondary-700 dark:text-secondary-200 hover:bg-secondary-200'
                                      : 'bg-secondary-50 border-secondary-200 text-secondary-400 dark:bg-secondary-800 dark:border-secondary-700 hover:bg-secondary-100 border-dashed'
                                  }`}
                                >
                                  {state().keterangan ? `📝 ${state().keterangan}` : '+ Tambah keterangan'}
                                </button>
                              </td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </Show>
        </Show>

        <Show when={mainTab() === 'praktikum'}>
          <div class="flex flex-col gap-6">
            <div class="bg-white border border-secondary-100 p-6 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-4 dark:bg-secondary-900 dark:border-secondary-800">
              <div>
                <SearchableSelect
                  label="Periode Semester"
                  placeholder="-- Pilih Periode Semester --"
                  value={selectedPeriodeId()}
                  options={periodeOptions()}
                  onChange={(val) => handlePeriodeChange(val ? String(val) : null)}
                  isLoading={periodeData.loading}
                />
              </div>
              <div>
                <SearchableSelect
                  label="Pilih Kelas Kuliah"
                  placeholder={selectedPeriodeId() ? '-- Cari & Pilih Kelas Kuliah --' : '-- Pilih Periode Dahulu --'}
                  disabled={!selectedPeriodeId()}
                  value={selectedKelasId()}
                  options={kelasOptions().map((kelas) => ({
                    label: `${kelas.mataKuliah?.kode ? `[${kelas.mataKuliah.kode}] ` : ''}${kelas.mataKuliah?.nama} (Kelas ${kelas.namaKelas})`,
                    value: kelas.id,
                  }))}
                  onChange={(val) => {
                    setSelectedKelasId(val ? Number(val) : null);
                    setSelectedRombelId(null);
                    setSelectedBapId(null);
                  }}
                  onSearch={handleKelasSearch}
                  hasMore={kelasHasMore()}
                  onLoadMore={handleKelasLoadMore}
                  isLoading={kelasLoading()}
                />
              </div>
              <Show when={selectedKelasId()}>
                <div class="flex items-end gap-2">
                  <div class="flex-1">
                    <SearchableSelect
                      label="Pilih Rombel Praktikum"
                      placeholder="-- Pilih Rombel --"
                      value={selectedRombelId()}
                      options={(rombelData() || []).map((r) => ({
                        label: r.namaGroup,
                        value: r.id,
                      }))}
                      onChange={(val) => {
                        setSelectedRombelId(val ? Number(val) : null);
                        setSelectedBapId(null);
                      }}
                    />
                  </div>
                  <Show when={auth.hasRole(['admin', 'super_admin', 'dosen', 'prodi', 'instruktur'])}>
                    <Button onClick={() => setShowRombelModal(true)} variant="secondary" class="shrink-0 mb-0.5">
                      + Tambah Rombel
                    </Button>
                  </Show>
                </div>
              </Show>
            </div>

            <Show when={selectedRombelId()}>
              <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-6 rounded-2xl flex flex-col gap-4">
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h3 class="font-bold text-secondary-800 dark:text-white">BAP & Sinkronisasi Rombel Praktikum</h3>
                    <p class="text-caption text-secondary-500 dark:text-secondary-300">
                      Sinkronisasi presensi & nilai praktikum ke kelas induk (teori). Presensi ditulis ulang pada BAP
                      teori tanggal yang sama; nilai dirata-ratakan per komponen.
                    </p>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <Show when={auth.hasRole(['admin', 'super_admin', 'dosen', 'prodi', 'instruktur'])}>
                      <Button onClick={openAssignModal} variant="secondary">
                        Kelola Anggota ({currentRombel()?.mahasiswaList?.length || 0})
                      </Button>
                      <Button onClick={() => setShowEnrollmentQrModal(true)} variant="secondary">
                        QR Enroll Mahasiswa
                      </Button>
                      <Button onClick={openCreateBapPrakModal} variant="primary">
                        + Sesi BAP Praktikum
                      </Button>
                      <Button onClick={openNilaiPrakModal} variant="secondary">
                        Input Nilai Praktikum
                      </Button>
                    </Show>
                    <A
                      href={`/input-nilai?kelas=${selectedKelasId()}&rombel=${selectedRombelId()}`}
                      class="inline-flex items-center px-4 py-2 text-base font-semibold rounded-full border border-action text-action hover:bg-action-50 active:scale-95 transition-all dark:text-brand-300 dark:border-brand-700 dark:hover:bg-brand-900/30"
                    >
                      Input Nilai Rombel
                    </A>
                    <Button onClick={() => setShowPrintModal(true)} variant="accent">
                      Cetak BAP Praktikum
                    </Button>
                    <Button
                      onClick={() => handleSyncNilai(selectedRombelId()!)}
                      loading={syncLoadingNilai()}
                      variant="accent"
                    >
                      Sync Nilai ke Kelas Induk
                    </Button>
                    <Show when={auth.hasRole(['admin', 'super_admin'])}>
                      <Button
                        onClick={() => {
                          refetchBapPraktikum();
                          setShowDeleteRombelModal(true);
                        }}
                        variant="danger"
                        aria-label="Hapus rombel praktikum"
                      >
                        Hapus Rombel
                      </Button>
                    </Show>
                  </div>
                </div>

                <Show when={(bapPraktikumData() || []).length > 0}>
                  <div class="bg-secondary-50/80 dark:bg-secondary-800/60 border border-secondary-200 dark:border-secondary-700 rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-2">
                      <Badge variant={selectedBapPrakIds().length > 0 ? 'accent' : 'default'}>
                        {selectedBapPrakIds().length} dari {(bapPraktikumData() || []).length} sesi dipilih
                      </Badge>
                      <button
                        type="button"
                        onClick={() => setSelectedBapPrakIds((bapPraktikumData() || []).map((b) => b.id))}
                        class="px-3 py-1 rounded-full text-caption font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-700 dark:text-secondary-200 hover:border-action hover:text-action transition-colors active:scale-95"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={selectUnsyncedBapPrak}
                        class="px-3 py-1 rounded-full text-caption font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-700 dark:text-secondary-200 hover:border-action hover:text-action transition-colors active:scale-95"
                      >
                        Pilih Belum Sync
                      </button>
                      <button
                        type="button"
                        onClick={selectUnpresensiedBapPrak}
                        class="px-3 py-1 rounded-full text-caption font-medium border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-secondary-700 dark:text-secondary-200 hover:border-action hover:text-action transition-colors active:scale-95"
                      >
                        Pilih Belum Presensi
                      </button>
                      <Show when={selectedBapPrakIds().length > 0}>
                        <button
                          type="button"
                          onClick={() => setSelectedBapPrakIds([])}
                          class="px-3 py-1 rounded-full text-caption font-medium text-secondary-500 hover:text-danger-600 dark:text-secondary-300 dark:hover:text-danger-400 transition-colors active:scale-95"
                        >
                          Reset Pilihan
                        </button>
                      </Show>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={selectedBapPrakIds().length === 0 || bulkActionLoading() !== null}
                        loading={bulkActionLoading() === 'generate'}
                        onClick={() => handleBulkGeneratePresensi(false)}
                      >
                        Generate Presensi (100%)
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={selectedBapPrakIds().length === 0 || bulkActionLoading() !== null}
                        loading={bulkActionLoading() === 'sync'}
                        onClick={handleBulkSyncPresensi}
                      >
                        Sync Presensi Massal
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={selectedBapPrakIds().length === 0 || bulkActionLoading() !== null}
                        loading={bulkActionLoading() === 'delete'}
                        onClick={handleBulkDeleteBapPrak}
                      >
                        Hapus Terpilih
                      </Button>
                    </div>
                  </div>
                </Show>

                <div class="overflow-x-auto">
                  <table class="w-full text-left text-base border-collapse">
                    <thead>
                      <tr class="border-b border-secondary-100 dark:border-secondary-800 text-secondary-400 dark:text-secondary-200 uppercase text-caption font-semibold">
                        <th class="py-3 px-3 w-10">
                          <input
                            type="checkbox"
                            checked={isAllBapPrakSelected()}
                            onChange={toggleSelectAllBapPrak}
                            aria-label="Pilih semua sesi BAP praktikum"
                            class="w-4 h-4 rounded border-secondary-300 text-action focus:ring-action cursor-pointer"
                          />
                        </th>
                        <th class="py-3 px-4">Sesi</th>
                        <th class="py-3 px-4">Tanggal</th>
                        <th class="py-3 px-4">Materi</th>
                        <th class="py-3 px-4">Instruktur</th>
                        <th class="py-3 px-4">Durasi</th>
                        <th class="py-3 px-4">Kehadiran</th>
                        <th class="py-3 px-4">Status Sync</th>
                        <th class="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={bapPraktikumData() || []}>
                        {(bap) => {
                          const summary = () => getBapPrakAttendanceSummary(bap);
                          return (
                            <tr class="border-b border-secondary-50 dark:border-secondary-800/60 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/40">
                              <td class="py-3 px-3">
                                <input
                                  type="checkbox"
                                  checked={selectedBapPrakIds().includes(bap.id)}
                                  onChange={() => toggleSelectBapPrak(bap.id)}
                                  aria-label={`Pilih Sesi ${bap.sesiKe}`}
                                  class="w-4 h-4 rounded border-secondary-300 text-action focus:ring-action cursor-pointer"
                                />
                              </td>
                              <td class="py-3 px-4 font-bold text-action">Sesi {bap.sesiKe}</td>
                              <td class="py-3 px-4 text-secondary-700 dark:text-secondary-200">{bap.tanggal}</td>
                              <td class="py-3 px-4 text-secondary-800 dark:text-white">
                                <Show when={bap.tema} fallback={bap.materi}>
                                  {(t) => (
                                    <div>
                                      <span class="font-semibold text-action">{t()}</span>
                                      <div class="text-caption text-secondary-500 dark:text-secondary-300">
                                        {bap.materi}
                                      </div>
                                    </div>
                                  )}
                                </Show>
                              </td>
                              <td class="py-3 px-4 text-secondary-700 dark:text-secondary-200">
                                <Show
                                  when={bap.instruktur?.nama}
                                  fallback={
                                    <span class="italic text-secondary-400 dark:text-secondary-300">
                                      Instruktur rombel
                                    </span>
                                  }
                                >
                                  {bap.instruktur?.nama}
                                </Show>
                              </td>
                              <td class="py-3 px-4 text-secondary-700 dark:text-secondary-200">
                                {bap.durasiMenit} mnt
                              </td>
                              <td class="py-3 px-4">
                                <div class="flex flex-col items-start gap-1">
                                  <Show
                                    when={summary().state === 'empty'}
                                    fallback={
                                      <Show
                                        when={summary().state === 'partial'}
                                        fallback={
                                          <Badge variant={summary().alpa > 0 ? 'warning' : 'success'}>
                                            {summary().presentCount}/{summary().memberCount} Hadir (
                                            {summary().percentage}%)
                                          </Badge>
                                        }
                                      >
                                        <Badge variant="warning">
                                          Belum Lengkap ({summary().recordedCount}/{summary().memberCount})
                                        </Badge>
                                      </Show>
                                    }
                                  >
                                    <Badge variant="danger">Belum Presensi (0/{summary().memberCount})</Badge>
                                  </Show>
                                  <Show when={summary().breakdown}>
                                    <span class="text-fine text-secondary-500 dark:text-secondary-300">
                                      {summary().breakdown}
                                    </span>
                                  </Show>
                                </div>
                              </td>
                              <td class="py-3 px-4">
                                <Show
                                  when={syncedTanggalSet().has(bap.tanggal)}
                                  fallback={<Badge variant="warning">Belum sync</Badge>}
                                >
                                  <Badge variant="success">Sudah sync</Badge>
                                </Show>
                              </td>
                              <td class="py-3 px-4 text-right">
                                <div class="flex items-center justify-end gap-2">
                                  <Button
                                    onClick={() => openEditBapPrakModal(bap)}
                                    variant="secondary"
                                    class="text-caption py-1.5 px-3"
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    onClick={() => openPresensiPrakModal(bap)}
                                    variant="secondary"
                                    class="text-caption py-1.5 px-3"
                                  >
                                    Isi Presensi
                                  </Button>
                                  <Button
                                    onClick={() => handleSyncPresensi(selectedRombelId()!, bap.id)}
                                    loading={syncLoadingPresensiId() === bap.id}
                                    variant="primary"
                                    class="text-caption py-1.5 px-3"
                                  >
                                    Sync Presensi
                                  </Button>
                                  <Button
                                    onClick={() => handleDeleteBapPrak(bap.id)}
                                    variant="danger"
                                    class="text-caption py-1.5 px-3"
                                  >
                                    Hapus
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                  <Show when={(bapPraktikumData() || []).length === 0 && bapPraktikumData() !== undefined}>
                    <p class="text-center text-base text-secondary-500 dark:text-secondary-300 py-6">
                      Belum ada BAP praktikum untuk rombel ini.
                    </p>
                  </Show>
                </div>
              </div>
            </Show>
          </div>
        </Show>

        <Show when={mainTab() === 'monitoring'}>
          <div class="flex flex-col gap-6">
            {/* Stats Cards */}
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-5 rounded-2xl flex flex-col gap-1">
                <span class="text-caption font-semibold uppercase text-secondary-400 dark:text-secondary-200">
                  Total Kelas Perkuliahan
                </span>
                <span class="text-2xl font-bold text-secondary-800 dark:text-white">
                  {(monitoringData() || []).length}
                </span>
              </div>
              <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-5 rounded-2xl flex flex-col gap-1">
                <span class="text-caption font-semibold uppercase text-secondary-400 dark:text-secondary-200">
                  Rata-Rata Progres RPS
                </span>
                <span class="text-2xl font-bold text-action">
                  {(() => {
                    const list = monitoringData() || [];
                    if (list.length === 0) return '0%';
                    const avg = Math.round(list.reduce((acc, curr) => acc + curr.persentaseCapaian, 0) / list.length);
                    return `${avg}%`;
                  })()}
                </span>
              </div>
              <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-5 rounded-2xl flex flex-col gap-1">
                <span class="text-caption font-semibold uppercase text-secondary-400 dark:text-secondary-200">
                  Kelas Sesuai Target (&gt;=80%)
                </span>
                <span class="text-2xl font-bold text-emerald-600">
                  {(monitoringData() || []).filter((m) => m.persentaseCapaian >= 80).length}
                </span>
              </div>
              <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-5 rounded-2xl flex flex-col gap-1">
                <span class="text-caption font-semibold uppercase text-secondary-400 dark:text-secondary-200">
                  Kelas Belum Sesuai (&lt;80%)
                </span>
                <span class="text-2xl font-bold text-amber-600">
                  {(monitoringData() || []).filter((m) => m.persentaseCapaian < 80).length}
                </span>
              </div>
            </div>

            {/* Search Filter & Table */}
            <div class="bg-white border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800 p-6 rounded-2xl flex flex-col gap-4">
              <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <h2 class="text-lg font-bold text-secondary-800 dark:text-white">
                  Rekapitulasi Kesesuaian RPS vs Realisasi BAP
                </h2>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full lg:w-auto">
                  <div>
                    <SearchableSelect
                      placeholder="-- Semua Periode --"
                      value={selectedPeriodeId()}
                      options={periodeOptions()}
                      onChange={(val) => handlePeriodeChange(val ? String(val) : null)}
                    />
                  </div>
                  <div>
                    <SearchableSelect
                      placeholder="-- Semua Prodi --"
                      value={selectedProdiId()}
                      options={(prodiData()?.data || []).map((pr) => ({
                        label: pr.nama,
                        value: pr.id,
                      }))}
                      onChange={(val) => setSelectedProdiId(val ? Number(val) : null)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Cari Mata Kuliah / Dosen..."
                    value={searchMonitoring()}
                    onInput={(e) => setSearchMonitoring(e.currentTarget.value)}
                    class="w-full bg-secondary-50 border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700 rounded-xl px-4 py-2 text-base focus:outline-none focus:ring-2 focus:ring-action-focus text-secondary-800 dark:text-white"
                  />
                </div>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left text-base border-collapse">
                  <thead>
                    <tr class="border-b border-secondary-100 dark:border-secondary-800 text-secondary-400 uppercase text-caption font-semibold">
                      <th class="py-3 px-4">Mata Kuliah / Kelas</th>
                      <th class="py-3 px-4">Program Studi</th>
                      <th class="py-3 px-4">Dosen Pengajar</th>
                      <th class="py-3 px-4">Topik Tercover</th>
                      <th class="py-3 px-4">Progres (%)</th>
                      <th class="py-3 px-4">Status</th>
                      <th class="py-3 px-4 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For
                      each={(monitoringData() || []).filter((item) => {
                        const s = searchMonitoring().toLowerCase();
                        return (
                          item.mataKuliahNama.toLowerCase().includes(s) ||
                          item.mataKuliahKode.toLowerCase().includes(s) ||
                          item.dosenPengajar.toLowerCase().includes(s) ||
                          item.prodiNama.toLowerCase().includes(s)
                        );
                      })}
                    >
                      {(item) => (
                        <tr class="border-b border-secondary-50 dark:border-secondary-800/60 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/40">
                          <td class="py-3 px-4">
                            <div class="font-bold text-secondary-800 dark:text-white">
                              [{item.mataKuliahKode}] {item.mataKuliahNama}
                            </div>
                            <div class="text-caption text-secondary-400 dark:text-secondary-300">
                              Kelas {item.namaKelas}
                            </div>
                          </td>
                          <td class="py-3 px-4 font-medium text-secondary-600 dark:text-secondary-300">
                            {item.prodiNama}
                          </td>
                          <td class="py-3 px-4 font-medium text-secondary-700 dark:text-white">{item.dosenPengajar}</td>
                          <td class="py-3 px-4 font-bold text-action dark:text-brand-400">
                            {item.topikDiajarkanCount} / {item.totalTopikRps} Topik
                          </td>
                          <td class="py-3 px-4">
                            <div class="flex items-center gap-2">
                              <div class="w-24 bg-secondary-100 dark:bg-secondary-800 rounded-full h-2 overflow-hidden">
                                <div
                                  class={`h-full rounded-full ${item.persentaseCapaian >= 80 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                                  style={{ width: `${item.persentaseCapaian}%` }}
                                />
                              </div>
                              <span class="text-caption font-bold text-secondary-700 dark:text-secondary-200">
                                {item.persentaseCapaian}%
                              </span>
                            </div>
                          </td>
                          <td class="py-3 px-4">
                            <span
                              class={`px-2.5 py-1 rounded-full text-caption font-bold ${
                                item.status === 'SESUAI_TARGET'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200'
                                  : item.status === 'BERJALAN'
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200'
                                    : 'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300'
                              }`}
                            >
                              {item.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td class="py-3 px-4 text-center">
                            <Button
                              onClick={() => setSelectedDetailKelasId(item.kelasKuliahId)}
                              variant="secondary"
                              class="text-caption py-1 px-3"
                            >
                              Detail Matrix RPS
                            </Button>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </Show>
      </div>

      {/* Modal Detail Matrix RPS */}
      <Show when={selectedDetailKelasId()}>
        <Modal
          isOpen={true}
          onClose={() => setSelectedDetailKelasId(null)}
          title={`Matrix Kesesuaian RPS - ${detailMatrixData()?.mataKuliahNama || ''} (${detailMatrixData()?.namaKelas || ''})`}
        >
          <div class="flex flex-col gap-4 max-h-[75vh] overflow-y-auto pr-1">
            <div class="bg-action-50/50 p-4 rounded-xl border border-brand-200/50 dark:bg-action/20 dark:border-brand-800/40 grid grid-cols-2 gap-2 text-caption">
              <div>
                <span class="font-bold">Mata Kuliah:</span> [{detailMatrixData()?.mataKuliahKode}]{' '}
                {detailMatrixData()?.mataKuliahNama}
              </div>
              <div>
                <span class="font-bold">Program Studi:</span> {detailMatrixData()?.prodiNama}
              </div>
              <div>
                <span class="font-bold">Dosen Pengajar:</span> {detailMatrixData()?.dosenPengajar}
              </div>
              <div>
                <span class="font-bold">Status RPS:</span> Active / Approved
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left text-caption border-collapse">
                <thead>
                  <tr class="border-b border-secondary-200 dark:border-secondary-700 font-semibold text-secondary-500 dark:text-secondary-300 uppercase">
                    <th class="py-2 px-3">P-Ke</th>
                    <th class="py-2 px-3">Topik Pembelajaran RPS</th>
                    <th class="py-2 px-3">Status Realisasi BAP</th>
                    <th class="py-2 px-3">BAP Relevan & Tanggal</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={detailMatrixData()?.matrix || []}>
                    {(row) => (
                      <tr class="border-b border-secondary-100 dark:border-secondary-800/50 hover:bg-secondary-50 dark:hover:bg-secondary-800/50">
                        <td class="py-2.5 px-3 font-bold text-action">P{row.pertemuanRps}</td>
                        <td class="py-2.5 px-3 font-medium text-secondary-800 dark:text-white">
                          {row.topik} {row.subTopik ? `(${stripMarkdown(row.subTopik)})` : ''}
                        </td>
                        <td class="py-2.5 px-3">
                          <span
                            class={`px-2 py-0.5 rounded-md font-bold text-fine ${
                              row.diajarkan
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                                : 'bg-secondary-100 text-secondary-500 dark:bg-secondary-800 dark:text-secondary-400'
                            }`}
                          >
                            {row.diajarkan ? '✓ TERCOVER' : 'BELUM DIAJARIKAN'}
                          </span>
                        </td>
                        <td class="py-2.5 px-3 text-secondary-600 dark:text-secondary-300">
                          {row.bapInfo ? (
                            <span>
                              Pertemuan {row.bapInfo.pertemuanKe} ({row.bapInfo.tanggal}) - {row.bapInfo.dosenNama}
                            </span>
                          ) : (
                            <span class="italic text-secondary-400 dark:text-secondary-300">-</span>
                          )}
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      </Show>

      {/* Modal Buat BAP */}
      <Modal
        isOpen={showBapModal()}
        onClose={() => setShowBapModal(false)}
        title={editBapId() ? 'Edit Jurnal Harian (BAP)' : 'Buat Jurnal Harian (BAP) Baru'}
      >
        <form onSubmit={handleSaveBap} class="flex flex-col gap-4">
          <div class="grid grid-cols-2 gap-4">
            <Input
              type="date"
              label="Tanggal Pertemuan"
              value={tanggal()}
              onInput={(e) => setTanggal(e.currentTarget.value)}
              required
            />
            <Input
              type="number"
              label="Nomor Pertemuan"
              value={selectedPertemuanIds()[0] || ''}
              onInput={(e) => {
                const v = Number(e.currentTarget.value);
                setSelectedPertemuanIds(v > 0 ? [v] : []);
              }}
              min={1}
              required
            />
          </div>

          <Show
            when={(rpsTopics() || []).length > 0}
            fallback={
              <div class="flex flex-col gap-2">
                <Input
                  type="text"
                  label="Materi Pertemuan"
                  placeholder="Misal: Pengenalan dan Dasar Perkuliahan"
                  value={materi()}
                  onInput={(e) => setMateri(e.currentTarget.value)}
                  required
                />
                <Show when={selectedKelas()}>
                  {(kelas) => (
                    <div class="flex items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-caption dark:bg-amber-900/20 dark:border-amber-800/40">
                      <span class="text-amber-800 dark:text-amber-200">
                        Mata kuliah ini belum memiliki Rencana Perkuliahan (RPS). Buat RPS terlebih dahulu agar dapat
                        memilih topik pertemuan dan menautkan CPMK.
                      </span>
                      <a
                        href={`/rps?mataKuliahId=${kelas().mataKuliahId}&periodeId=${kelas().periodeId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 font-semibold text-action hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition-colors shrink-0"
                      >
                        Buat RPS Baru →
                      </a>
                    </div>
                  )}
                </Show>
              </div>
            }
          >
            <div class="flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
                  Pilih Topik RPS (Dapat Memilih Lebih Dari Satu Topik)
                </label>
                <Show when={selectedKelas()}>
                  {(kelas) => (
                    <a
                      href={`/rps?mataKuliahId=${kelas().mataKuliahId}&periodeId=${kelas().periodeId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 text-caption font-semibold text-action hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition-colors shrink-0"
                    >
                      <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                        />
                      </svg>
                      Buka RPS
                    </a>
                  )}
                </Show>
              </div>
              <div class="max-h-48 overflow-y-auto border border-secondary-200 dark:border-secondary-700 rounded-xl p-2 bg-secondary-50 dark:bg-secondary-800 space-y-1">
                <For each={rpsTopics() || []}>
                  {(topic) => {
                    const isChecked = () => selectedTopikIds().includes(topic.id);
                    return (
                      <label class="flex items-center gap-2 text-caption cursor-pointer hover:bg-white dark:hover:bg-secondary-700 p-2 rounded-lg transition-colors">
                        <input
                          type="checkbox"
                          checked={isChecked()}
                          onChange={(e) => {
                            let nextIds: number[];
                            if (e.currentTarget.checked) {
                              nextIds = [...selectedTopikIds(), topic.id];
                            } else {
                              nextIds = selectedTopikIds().filter((id) => id !== topic.id);
                            }
                            setSelectedTopikIds(nextIds);

                            const selectedTopics = (rpsTopics() || []).filter((t) => nextIds.includes(t.id));
                            const derivedMateri = selectedTopics.map((t) => `P${t.pertemuanKe}: ${t.topik}`).join(', ');
                            setMateri(derivedMateri);

                            if (selectedTopics[0]?.cpmkId) {
                              setSelectedCpmkId(selectedTopics[0].cpmkId);
                            }
                          }}
                          class="rounded text-action focus:ring-action-focus w-4 h-4"
                        />
                        <span class="font-bold text-brand-700 dark:text-brand-400">P{topic.pertemuanKe}:</span>
                        <span class="text-secondary-700 dark:text-white font-medium">{topic.topik}</span>
                        {topic.subTopik && (
                          <span class="text-secondary-400 dark:text-secondary-300">
                            ({stripMarkdown(topic.subTopik)})
                          </span>
                        )}
                      </label>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>

          <Show when={materi()}>
            <div class="rounded-xl bg-action-50/50 p-3 border border-brand-200/50 dark:bg-action/20 dark:border-brand-800/40 text-caption">
              <span class="font-bold text-brand-700 dark:text-brand-300">Target CPMK (Otomatis dari RPS): </span>
              <span class="text-secondary-700 dark:text-secondary-200">
                {(() => {
                  const matchedTopic = rpsTopics()?.find((t) => t.topik === materi());
                  const cpmkObj = cpmkData()?.find((c) => c.id === (matchedTopic?.cpmkId || selectedCpmkId()));
                  return cpmkObj ? `[${cpmkObj.kode}] ${cpmkObj.deskripsi}` : 'Terkoneksi dengan CPMK umum mata kuliah';
                })()}
              </span>
            </div>
          </Show>

          <div class="flex flex-col gap-1.5">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
              Catatan Pertemuan (Opsional)
            </label>
            <textarea
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
              rows="3"
              placeholder="Tambahkan catatan khusus mengenai pertemuan perkuliahan ini..."
              value={catatan()}
              onInput={(e) => setCatatan(e.currentTarget.value)}
            />
          </div>

          <Input
            type="number"
            label="Durasi Kelas (Menit)"
            min="10"
            value={durasiMenit()}
            onInput={(e) => setDurasiMenit(parseInt(e.currentTarget.value) || 100)}
            required
          />

          <div class="flex justify-end gap-2 mt-4">
            <Button onClick={() => setShowBapModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan & Buka Presensi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Buat CPMK */}
      <Modal
        isOpen={showCpmkModal()}
        onClose={() => setShowCpmkModal(false)}
        title="Tambah Target Capaian Pembelajaran (CPMK)"
      >
        <form onSubmit={handleCreateCpmk} class="flex flex-col gap-4">
          <Input
            type="text"
            label="Kode CPMK"
            placeholder="Misal: CPMK-1"
            value={newCpmkKode()}
            onInput={(e) => setNewCpmkKode(e.currentTarget.value)}
            required
          />

          <div class="flex flex-col gap-1">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">Deskripsi CPMK</label>
            <textarea
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700"
              rows="3"
              placeholder="Jelaskan capaian mata kuliah ini..."
              value={newCpmkDeskripsi()}
              onInput={(e) => setNewCpmkDeskripsi(e.currentTarget.value)}
              required
            />
          </div>

          <div class="flex justify-end gap-2 mt-4">
            <Button onClick={() => setShowCpmkModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan CPMK
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Rombel Praktikum */}
      <Modal isOpen={showRombelModal()} onClose={() => setShowRombelModal(false)} title="Tambah Rombel Praktikum Baru">
        <form onSubmit={handleCreateRombel} class="flex flex-col gap-4">
          <Input
            type="text"
            label="Nama Group / Rombel"
            placeholder="Contoh: Kelompok A / Kelompok 1"
            required
            value={namaGroupRombel()}
            onInput={(e) => setNamaGroupRombel(e.currentTarget.value)}
          />

          <div class="flex flex-col gap-1">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
              Keterangan (opsional)
            </label>
            <textarea
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700"
              rows="3"
              placeholder="Catatan opsional mengenai kelompok praktikum ini..."
              value={keteranganRombel()}
              onInput={(e) => setKeteranganRombel(e.currentTarget.value)}
            />
          </div>

          <div class="flex justify-end gap-2 mt-4">
            <Button type="button" onClick={() => setShowRombelModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmittingRombel()}>
              {isSubmittingRombel() ? 'Menyimpan...' : 'Simpan Rombel'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Konfirmasi Hapus Rombel Praktikum */}
      <Modal
        isOpen={showDeleteRombelModal()}
        onClose={() => setShowDeleteRombelModal(false)}
        title="Konfirmasi Hapus Rombel Praktikum"
      >
        <div class="flex flex-col gap-4">
          <p class="text-base text-secondary-600 dark:text-secondary-300">
            Apakah Anda yakin ingin menghapus rombel{' '}
            <strong class="text-secondary-900 dark:text-white">{currentRombel()?.namaGroup || ''}</strong>?
          </p>
          <Show when={(bapPraktikumData()?.length || 0) > 0}>
            <div class="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl text-red-800 dark:text-red-300 text-caption leading-relaxed">
              Rombel ini memiliki{' '}
              <strong class="font-bold">{bapPraktikumData()?.length || 0} sesi BAP Praktikum</strong>. Jika Anda
              melanjutkan, seluruh BAP Praktikum, presensi praktikum, nilai praktikum, dan data anggota di dalamnya akan
              ikut terhapus secara permanen.
            </div>
          </Show>
          <Show when={(bapPraktikumData()?.length || 0) === 0}>
            <p class="text-caption text-secondary-500 dark:text-secondary-400">
              Semua data terkait (anggota rombel, presensi, dan nilai praktikum) akan ikut terhapus secara permanen.
            </p>
          </Show>
          <div class="flex justify-end gap-2 mt-2">
            <Button
              type="button"
              onClick={() => setShowDeleteRombelModal(false)}
              variant="secondary"
              disabled={isDeletingRombel()}
            >
              Batal
            </Button>
            <Button onClick={handleDeleteRombel} variant="danger" loading={isDeletingRombel()}>
              {isDeletingRombel() ? 'Menghapus...' : 'Ya, Hapus Rombel'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Enrollment QR Mahasiswa */}
      <EnrollmentQrModal
        isOpen={showEnrollmentQrModal()}
        rombelId={selectedRombelId() ?? 0}
        rombelNama={currentRombel()?.namaGroup || ''}
        onClose={() => setShowEnrollmentQrModal(false)}
      />

      {/* Modal Kelola Anggota Rombel (Lintas Kelas) */}
      <Modal
        isOpen={showAssignMhsModal()}
        onClose={() => setShowAssignMhsModal(false)}
        title={`Kelola Anggota Rombel — ${currentRombel()?.namaGroup || ''}`}
      >
        <form onSubmit={handleSaveRombelMembers} class="flex flex-col gap-4 max-h-[80vh]">
          <p class="text-caption text-secondary-500 dark:text-secondary-400">
            Pilih mahasiswa peserta praktikum. Mahasiswa dapat berasal dari kelas induk matakuliah ini maupun diambil
            dari mahasiswa kelas lain (lintas kelas).
          </p>

          {/* Tab Selector & Filter */}
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <Tabs
              size="sm"
              active={assignTab()}
              onChange={setAssignTab}
              tabs={[
                {
                  key: 'krs',
                  label: 'Mahasiswa Kelas Induk',
                  count: krsData()?.length || 0,
                },
                {
                  key: 'all',
                  label: 'Lintas Kelas (Semua Mhs)',
                },
              ]}
            />
            <div class="text-caption font-bold text-action dark:text-brand-400 px-2">
              {assignedMhsSet().size} Mahasiswa Terpilih
            </div>
          </div>

          <Input
            type="text"
            placeholder="Cari NIM atau nama mahasiswa..."
            value={searchAssignMhsText()}
            onInput={(e) => setSearchAssignMhsText(e.currentTarget.value)}
          />

          {/* Student List with Checkboxes */}
          <div class="overflow-y-auto max-h-[350px] border border-secondary-200 dark:border-secondary-700 rounded-xl divide-y divide-secondary-100 dark:divide-secondary-800">
            {(() => {
              const query = searchAssignMhsText().toLowerCase().trim();
              let candidates: { id: number; nim: string; nama: string; prodiNama?: string }[] = [];

              if (assignTab() === 'krs') {
                candidates = (krsData() || [])
                  .filter((k) => k.mahasiswa)
                  .map((k) => ({
                    id: k.mahasiswaId,
                    nim: k.mahasiswa?.nim || '',
                    nama: k.mahasiswa?.nama || '',
                    prodiNama: k.mahasiswa?.programStudi?.nama || '',
                  }));
              } else {
                candidates = (allMhsData()?.data || []).map((m: IMahasiswa) => ({
                  id: m.id,
                  nim: m.nim || '',
                  nama: m.nama || '',
                  prodiNama: m.programStudi?.nama || '',
                }));
              }

              if (query) {
                candidates = candidates.filter(
                  (c) => c.nim.toLowerCase().includes(query) || c.nama.toLowerCase().includes(query),
                );
              }

              if (candidates.length === 0) {
                return (
                  <div class="p-6 text-center text-caption text-secondary-500 dark:text-secondary-300">
                    Tidak ada mahasiswa yang sesuai kriteria pencarian.
                  </div>
                );
              }

              return candidates.map((m) => {
                const checked = assignedMhsSet().has(m.id);
                return (
                  <label
                    class={`flex items-center justify-between p-3 cursor-pointer text-caption transition-colors hover:bg-secondary-50 dark:hover:bg-secondary-800/60 ${
                      checked ? 'bg-action-50/50 dark:bg-brand-900/10' : ''
                    }`}
                  >
                    <div class="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAssignMhs(m.id)}
                        class="rounded border-secondary-300 text-action focus:ring-action-focus dark:bg-secondary-900 dark:border-secondary-700"
                      />
                      <div>
                        <div class="font-semibold text-secondary-800 dark:text-secondary-100">{m.nama}</div>
                        <div class="text-fine text-secondary-500 dark:text-secondary-400">
                          NIM: {m.nim} {m.prodiNama ? `• ${m.prodiNama}` : ''}
                        </div>
                      </div>
                    </div>
                    <Show when={checked}>
                      <Badge variant="success">Terdaftar</Badge>
                    </Show>
                  </label>
                );
              });
            })()}
          </div>

          <div class="flex justify-end gap-2 mt-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
            <Button type="button" onClick={() => setShowAssignMhsModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isSavingMembers()}>
              {isSavingMembers() ? 'Menyimpan...' : `Simpan Anggota (${assignedMhsSet().size})`}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah/Edit BAP Praktikum */}
      <Modal
        isOpen={showCreateBapPrakModal()}
        onClose={() => setShowCreateBapPrakModal(false)}
        title={
          editBapPrakId()
            ? `Edit Sesi BAP Praktikum — Sesi ${selectedSesiIdsPrak()[0] || ''}`
            : 'Tambah Sesi BAP Praktikum Baru'
        }
      >
        <form onSubmit={handleCreateBapPrak} class="flex flex-col gap-4">
          <div class="grid grid-cols-2 gap-4">
            <div class="flex flex-col gap-1.5">
              <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
                {editBapPrakId() ? 'Pilih Sesi Ke' : 'Sesi Ke (Bisa Lebih Dari Satu)'}
              </label>
              <Show
                when={!editBapPrakId()}
                fallback={
                  <select
                    value={selectedSesiIdsPrak()[0] || 1}
                    onChange={(e) => setSelectedSesiIdsPrak([Number(e.currentTarget.value)])}
                    class="w-full bg-secondary-50 border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700 rounded-xl px-3 py-2 text-base text-secondary-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus"
                  >
                    <For each={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]}>
                      {(p) => <option value={p}>Sesi {p}</option>}
                    </For>
                  </select>
                }
              >
                <div class="grid grid-cols-4 gap-1 max-h-32 overflow-y-auto border border-secondary-200 dark:border-secondary-700 rounded-xl p-2 bg-secondary-50 dark:bg-secondary-800">
                  <For each={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]}>
                    {(p) => {
                      const isChecked = () => selectedSesiIdsPrak().includes(p);
                      return (
                        <label class="flex items-center gap-1.5 text-caption cursor-pointer hover:bg-white dark:hover:bg-secondary-700 p-1.5 rounded-lg transition-colors">
                          <input
                            type="checkbox"
                            checked={isChecked()}
                            onChange={(e) => {
                              let nextIds: number[];
                              if (e.currentTarget.checked) {
                                nextIds = [...selectedSesiIdsPrak(), p].sort((a, b) => a - b);
                              } else {
                                nextIds = selectedSesiIdsPrak().filter((id) => id !== p);
                              }
                              setSelectedSesiIdsPrak(nextIds);
                            }}
                            class="rounded text-action focus:ring-action-focus w-4 h-4"
                          />
                          <span class="font-bold text-brand-700 dark:text-brand-400">{p}</span>
                        </label>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </div>
            <Input
              type="date"
              label="Tanggal Sesi"
              value={tanggalPrak()}
              onChange={(e: Event) => setTanggalPrak((e.currentTarget as HTMLInputElement).value)}
              required
            />
          </div>
          <Show when={(rpsTopics() || []).length > 0}>
            <div class="flex flex-col gap-1.5">
              <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
                Pilih Topik Rencana Pembelajaran SAP / RPS (Opsional)
              </label>
              <div class="max-h-48 overflow-y-auto border border-secondary-200 dark:border-secondary-700 rounded-xl p-2 bg-secondary-50 dark:bg-secondary-800 space-y-1">
                <For each={rpsTopics() || []}>
                  {(topic) => {
                    const isChecked = () => selectedTopikPrakIds().includes(topic.id);
                    const toggleTopic = () => {
                      if (isChecked()) {
                        const newSelected = selectedTopikPrakIds().filter((id) => id !== topic.id);
                        setSelectedTopikPrakIds(newSelected);
                        const selectedTopics = (rpsTopics() || []).filter((t) => newSelected.includes(t.id));
                        setMateriPrak(selectedTopics.map((t) => `P${t.pertemuanKe}: ${t.topik}`).join(', '));
                      } else {
                        const newSelected = [...selectedTopikPrakIds(), topic.id];
                        setSelectedTopikPrakIds(newSelected);
                        const selectedTopics = (rpsTopics() || []).filter((t) => newSelected.includes(t.id));
                        setMateriPrak(selectedTopics.map((t) => `P${t.pertemuanKe}: ${t.topik}`).join(', '));
                      }
                    };
                    return (
                      <label class="flex items-start gap-2.5 p-2 rounded-lg hover:bg-white dark:hover:bg-secondary-700/60 cursor-pointer transition-colors text-caption">
                        <input
                          type="checkbox"
                          checked={isChecked()}
                          onChange={toggleTopic}
                          class="mt-0.5 rounded border-secondary-300 text-action focus:ring-action-focus dark:bg-secondary-900 dark:border-secondary-700"
                        />
                        <div class="flex-1">
                          <span class="font-bold text-action dark:text-brand-400 mr-1.5">P{topic.pertemuanKe}</span>
                          <span class="font-medium text-secondary-800 dark:text-secondary-100">{topic.topik}</span>
                          {topic.subTopik && (
                            <span class="text-secondary-500 dark:text-secondary-400 block text-fine">
                              {stripMarkdown(topic.subTopik)}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  }}
                </For>
              </div>
              <p class="text-fine text-secondary-500 dark:text-secondary-400">
                Memilih topik SAP/RPS otomatis mengisi ringkasan materi praktikum di bawah.
              </p>
            </div>
          </Show>

          <Input
            type="text"
            label="Tema Praktikum (opsional)"
            placeholder="Misal: Percobaan Fisika Dasar II"
            value={temaPrak()}
            onInput={(e) => setTemaPrak(e.currentTarget.value)}
          />
          <Input
            type="text"
            label="Materi Praktikum"
            placeholder="Misal: Modul 1 - Pengenalan Alat & Lab"
            value={materiPrak()}
            onInput={(e) => setMateriPrak(e.currentTarget.value)}
            required
          />
          <div>
            <SearchableSelect
              label="Instruktur / Dosen Pengampu Sesi (opsional)"
              placeholder="-- Pilih Instruktur --"
              value={instrukturIdPrak()}
              options={(dosenList() || []).map((d) => ({
                label: d.nama,
                value: d.id,
              }))}
              onChange={(val) => setInstrukturIdPrak(val ? Number(val) : null)}
            />
            <p class="text-caption text-secondary-500 dark:text-secondary-300 mt-1">
              Jika kosong, instruktur rombel yang dipakai saat sinkronisasi.
            </p>
          </div>
          <Input
            type="number"
            min={15}
            max={480}
            label="Durasi (Menit)"
            value={durasiPrak()}
            onChange={(e: Event) => setDurasiPrak(parseInt((e.currentTarget as HTMLInputElement).value) || 100)}
            required
          />
          <div class="flex flex-col gap-1">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
              Catatan Sesi (opsional)
            </label>
            <textarea
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700"
              rows="3"
              placeholder="Catatan hasil pelaksanaan praktikum..."
              value={catatanPrak()}
              onInput={(e) => setCatatanPrak(e.currentTarget.value)}
            />
          </div>
          <div class="flex justify-end gap-2 mt-2">
            <Button type="button" onClick={() => setShowCreateBapPrakModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmittingBapPrak()}>
              {isSubmittingBapPrak()
                ? 'Menyimpan...'
                : editBapPrakId()
                  ? 'Perbarui BAP Praktikum'
                  : 'Simpan BAP Praktikum'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Isi Presensi Praktikum */}
      <Modal
        isOpen={showPresensiPrakModal()}
        onClose={() => setShowPresensiPrakModal(false)}
        title={`Isi Presensi Praktikum — Sesi ${selectedBapPrak()?.sesiKe || ''}`}
      >
        <form onSubmit={handleSavePresensiPrak} class="flex flex-col gap-4 max-h-[80vh]">
          <p class="text-caption text-secondary-500 dark:text-secondary-400">
            Isi kehadiran peserta praktikum pada tanggal {selectedBapPrak()?.tanggal}.
          </p>

          <div class="overflow-y-auto max-h-[400px] border border-secondary-200 dark:border-secondary-700 rounded-xl divide-y divide-secondary-100 dark:divide-secondary-800">
            <For each={currentRombel()?.mahasiswaList || []}>
              {(mhsItem) => {
                const sheet = () =>
                  presensiPrakSheet()[mhsItem.mahasiswaId] || {
                    status: 'hadir',
                    durasiMangkir: 0,
                    keterangan: '',
                    verifiedAt: null,
                    verifiedByName: null,
                  };
                return (
                  <div class="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-caption">
                    <div>
                      <div class="font-bold text-secondary-800 dark:text-white">{mhsItem.mahasiswa?.nama}</div>
                      <div class="text-fine text-secondary-500 dark:text-secondary-300">
                        NIM: {mhsItem.mahasiswa?.nim}
                      </div>
                    </div>
                    <div class="flex flex-col items-end gap-1.5">
                      <div class="flex items-center gap-2">
                        <select
                          class="bg-secondary-50 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-lg px-2.5 py-1.5 text-caption focus:outline-none focus:ring-1 focus:ring-action-focus disabled:opacity-60 disabled:cursor-not-allowed"
                          value={sheet().status}
                          disabled={Boolean(sheet().verifiedAt) && !auth.hasRole(['admin', 'super_admin', 'prodi'])}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setPresensiPrakSheet((prev) => ({
                              ...prev,
                              [mhsItem.mahasiswaId]: {
                                ...prev[mhsItem.mahasiswaId],
                                status: val,
                                durasiMangkir: val === 'telat' ? (prev[mhsItem.mahasiswaId]?.durasiMangkir ?? 15) : 0,
                              },
                            }));
                          }}
                        >
                          <For each={praktikumStatusOptions()}>
                            {(opt) => (
                              <option value={opt}>
                                {opt === 'unknown' ? 'Unknown (?)' : `${statusLabel(opt)} - ${statusFullLabel(opt)}`}
                              </option>
                            )}
                          </For>
                        </select>
                        <Show when={sheet().verifiedAt}>
                          <VerifiedBadge verifiedAt={sheet().verifiedAt} verifiedByName={sheet().verifiedByName} />
                        </Show>
                      </div>
                      <Show when={sheet().status === 'telat'}>
                        <input
                          type="number"
                          min={0}
                          class="w-16 bg-secondary-50 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-lg px-2 py-1.5 text-caption focus:outline-none focus:ring-1 focus:ring-action-focus disabled:opacity-60 disabled:cursor-not-allowed"
                          placeholder="Menit"
                          value={sheet().durasiMangkir}
                          onInput={(e) => {
                            const val = parseInt(e.currentTarget.value) || 0;
                            setPresensiPrakSheet((prev) => ({
                              ...prev,
                              [mhsItem.mahasiswaId]: { ...prev[mhsItem.mahasiswaId], durasiMangkir: val },
                            }));
                          }}
                        />
                      </Show>
                    </div>
                  </div>
                );
              }}
            </For>
            <Show when={(currentRombel()?.mahasiswaList || []).length === 0}>
              <div class="p-6 text-center text-caption text-secondary-500 dark:text-secondary-300">
                Belum ada anggota mahasiswa pada Rombel Praktikum ini. Gunakan tombol 'Kelola Anggota' untuk menambah
                mahasiswa.
              </div>
            </Show>
          </div>

          <div class="flex justify-end gap-2 mt-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
            <Button type="button" onClick={() => setShowPresensiPrakModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isSavingPresensiPrak()}>
              {isSavingPresensiPrak() ? 'Menyimpan...' : 'Simpan Presensi Praktikum'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Input Nilai Praktikum */}
      <Modal
        isOpen={showNilaiPrakModal()}
        onClose={() => setShowNilaiPrakModal(false)}
        title={`Input Nilai Praktikum — ${currentRombel()?.namaGroup || ''}`}
      >
        <form onSubmit={handleSaveNilaiPrak} class="flex flex-col gap-4 max-h-[80vh]">
          <p class="text-caption text-secondary-500 dark:text-secondary-400">
            Input nilai angka praktikum (skala 0 - 100) untuk seluruh peserta rombel.
          </p>

          <div class="overflow-y-auto max-h-[400px] border border-secondary-200 dark:border-secondary-700 rounded-xl divide-y divide-secondary-100 dark:divide-secondary-800">
            <For each={currentRombel()?.mahasiswaList || []}>
              {(mhsItem) => {
                const sheet = () => nilaiPrakSheet()[mhsItem.mahasiswaId] || { nilaiAngka: 0, keterangan: '' };
                return (
                  <div class="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-caption">
                    <div>
                      <div class="font-bold text-secondary-800 dark:text-white">{mhsItem.mahasiswa?.nama}</div>
                      <div class="text-fine text-secondary-500 dark:text-secondary-300">
                        NIM: {mhsItem.mahasiswa?.nim}
                      </div>
                    </div>
                    <div class="flex items-center gap-2">
                      <label class="text-fine text-secondary-500 dark:text-secondary-300">Nilai (0-100):</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        class="w-24 bg-secondary-50 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-lg px-2.5 py-1.5 text-caption focus:outline-none focus:ring-1 focus:ring-action-focus text-right font-bold text-action"
                        value={sheet().nilaiAngka}
                        onInput={(e) => {
                          const val = parseFloat(e.currentTarget.value) || 0;
                          setNilaiPrakSheet((prev) => ({
                            ...prev,
                            [mhsItem.mahasiswaId]: { ...prev[mhsItem.mahasiswaId], nilaiAngka: val },
                          }));
                        }}
                      />
                    </div>
                  </div>
                );
              }}
            </For>
            <Show when={(currentRombel()?.mahasiswaList || []).length === 0}>
              <div class="p-6 text-center text-caption text-secondary-500 dark:text-secondary-300">
                Belum ada anggota mahasiswa pada Rombel Praktikum ini. Gunakan tombol 'Kelola Anggota' untuk menambah
                mahasiswa.
              </div>
            </Show>
          </div>

          <div class="flex justify-end gap-2 mt-2 pt-2 border-t border-secondary-100 dark:border-secondary-800">
            <Button type="button" onClick={() => setShowNilaiPrakModal(false)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={isSavingNilaiPrak()}>
              {isSavingNilaiPrak() ? 'Menyimpan...' : 'Simpan Nilai Praktikum'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Print BAP Modal */}
      <Modal
        isOpen={showPrintModal()}
        onClose={() => setShowPrintModal(false)}
        title="Cetak Berita Acara Perkuliahan (BAP)"
      >
        <div class="print:p-0">
          <Show when={mainTab() === 'teori'}>
            {(() => {
              const rows = printBapList();
              const kelas = currentKelasPrint();
              return (
                <div>
                  <div class="print:hidden flex justify-end mb-4">
                    <Button onClick={openBapPrintWindow} variant="primary">
                      Cetak
                    </Button>
                  </div>
                  <div class="print:mt-4">
                    <div class="text-center mb-4">
                      <h2 class="text-lg font-bold">BERITA ACARA PERKULIAHAN (BAP)</h2>
                      <p class="text-base">
                        {kelas?.mataKuliah?.kode ? `[${kelas.mataKuliah.kode}] ` : ''}
                        {kelas?.mataKuliah?.nama || ''} · Kelas {kelas?.namaKelas || ''}
                      </p>
                      <p class="text-base">Dosen Pengampu: {currentDosenPrint() || '-'}</p>
                    </div>
                    <table class="w-full text-base border-collapse print:border-black">
                      <thead>
                        <tr>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            No
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Pertemuan
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Tanggal
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Materi
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Durasi
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Tanda Tangan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={rows}>
                          {(bap, i) => (
                            <tr>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {i() + 1}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.pertemuanKe}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.tanggal}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 print:border-black">{bap.materi}</td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.durasiMenit} mnt
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 print:border-black"></td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                    <div class="flex justify-end mt-6">
                      <div class="text-center mr-8">
                        <p class="text-caption mb-10">(_______________)</p>
                        <p class="text-caption">{currentDosenPrint()}</p>
                      </div>
                    </div>
                  </div>
                  <div class="print:hidden">
                    <p class="text-caption text-secondary-500 dark:text-secondary-300">
                      Menampilkan {rows.length} baris BAP (satu baris per pertemuan) untuk kelas ini. Klik Cetak untuk
                      mencetak.
                    </p>
                  </div>
                </div>
              );
            })()}
          </Show>

          <Show when={mainTab() === 'praktikum'}>
            {(() => {
              const rows = printBapPrakList();
              const rombel = currentRombel();
              return (
                <div>
                  <div class="print:hidden flex justify-end mb-4">
                    <Button onClick={openBapPrakPrintWindow} variant="primary">
                      Cetak
                    </Button>
                  </div>
                  <div class="print:mt-4">
                    <div class="text-center mb-4">
                      <h2 class="text-lg font-bold">BERITA ACARA PRAKTIKUM (BAP)</h2>
                      <p class="text-base">Kelas Praktikum (Rombel): {rombel?.namaGroup || ''}</p>
                      <p class="text-base">Instruktur: {rombel?.instruktur?.nama || '-'}</p>
                    </div>
                    <table class="w-full text-base border-collapse print:border-black">
                      <thead>
                        <tr>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            No
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Sesi
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Tanggal
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Tema
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Materi
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Durasi
                          </th>
                          <th class="border border-secondary-300 px-2 py-1.5 bg-secondary-100 print:bg-gray-100 print:border-black">
                            Tanda Tangan
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={rows}>
                          {(bap, i) => (
                            <tr>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {i() + 1}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.sesiKe}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.tanggal}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 print:border-black">
                                {bap.tema || '-'}
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 print:border-black">{bap.materi}</td>
                              <td class="border border-secondary-300 px-2 py-1.5 text-center print:border-black">
                                {bap.durasiMenit} mnt
                              </td>
                              <td class="border border-secondary-300 px-2 py-1.5 print:border-black"></td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                    <div class="flex justify-end mt-6">
                      <div class="text-center mr-8">
                        <p class="text-caption mb-10">(_______________)</p>
                        <p class="text-caption">{rombel?.instruktur?.nama || 'Instruktur'}</p>
                      </div>
                    </div>
                  </div>
                  <div class="print:hidden">
                    <p class="text-caption text-secondary-500 dark:text-secondary-300">
                      Menampilkan {rows.length} baris BAP praktikum (satu baris per sesi) untuk rombel ini. Klik Cetak
                      untuk mencetak.
                    </p>
                  </div>
                </div>
              );
            })()}
          </Show>
        </div>
      </Modal>

      {/* Duplikasi BAP Modal */}
      <Modal isOpen={showDuplicateModal()} onClose={() => setShowDuplicateModal(false)} title="Duplikasi BAP">
        <div class="flex flex-col gap-4">
          <p class="text-base text-secondary-600 dark:text-secondary-200">
            Duplikasi BAP jenis teoretis untuk Pertemuan{' '}
            <span class="font-bold">{bapData()?.find((b) => b.id === duplicateSourceBapId())?.pertemuanKe}</span> kepada
            pertemuan baru. Presensi, topik, dan catatan akan disalin otomatis.
          </p>
          <div class="flex flex-col gap-1.5">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
              Nomor Pertemuan Baru
            </label>
            <input
              type="number"
              min={1}
              value={duplicateTargetPertemuan()}
              onInput={(e) => setDuplicateTargetPertemuan(Number(e.currentTarget.value))}
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">Tanggal Pertemuan</label>
            <input
              type="date"
              value={duplicateTargetTanggal()}
              onInput={(e) => setDuplicateTargetTanggal(e.currentTarget.value)}
              class="w-full bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
            />
          </div>
          <div class="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowDuplicateModal(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={executeDuplicate} disabled={duplicateLoading()}>
              {duplicateLoading() ? 'Menduplikasi...' : 'Duplikasi'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Keterangan Presensi Modal */}
      <Modal
        isOpen={keteranganModalMhsId() !== null}
        onClose={() => setKeteranganModalMhsId(null)}
        title="Tambahkan Keterangan Presensi"
      >
        <form
          onSubmit={(e: Event) => {
            e.preventDefault();
            const mhsId = keteranganModalMhsId();
            if (mhsId !== null) {
              handleKeteranganChange(mhsId, keteranganDraft());
            }
            setKeteranganModalMhsId(null);
          }}
          class="flex flex-col gap-4"
        >
          <div class="flex flex-col gap-1.5">
            <label class="text-base font-semibold text-secondary-600 dark:text-secondary-200">
              Keterangan / Alasan
            </label>
            <textarea
              class="w-full min-h-[120px] bg-secondary-50 border border-secondary-200 rounded-xl px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-action-focus dark:bg-secondary-800 dark:border-secondary-700 dark:text-white resize-y"
              placeholder="Tulis keterangan detail (misal alasan keterlambatan, kondisi khusus, dll)..."
              value={keteranganDraft()}
              onInput={(e) => setKeteranganDraft(e.currentTarget.value)}
              autofocus
            />
          </div>
          <div class="flex justify-end gap-2 mt-2">
            <Button type="button" onClick={() => setKeteranganModalMhsId(null)} variant="secondary">
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan Keterangan
            </Button>
          </div>
        </form>
      </Modal>
    </MainLayout>
  );
}
