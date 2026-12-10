import { createEffect, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { TtdMassalTable } from '../components/khs/TtdMassalTable';
import LegacyNilaiImportModal from '../components/LegacyNilaiImportModal';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect, type SelectOption } from '../components/ui/SearchableSelect';
import { Tabs } from '../components/ui/Tabs';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { documentSignatureController, type KhsSignStatusPage } from '../controllers/documentSignatureController';
import {
  type KonversiRekap,
  type KonversiRekapRule,
  khsController,
  type RiwayatNilaiMkResponse,
} from '../controllers/khsController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';
import { systemController } from '../controllers/systemController';

export default function Khs() {
  const auth = useAuth();
  const toast = useToast();
  const workspace = useWorkspace();
  const user = () => auth.user();
  const role = () => user()?.role;
  // Kop surat global — dipakai modal cetak Kartu Ujian, KHS, & Transkrip.
  const [kop] = createResource(() => systemController.getKop().catch(() => null));

  const [activeTab, setActiveTab] = createSignal<'khs' | 'transkrip' | 'konversi' | 'ttd'>('khs');
  const [selectedPeriode, setSelectedPeriode] = createSignal(''); // Dynamic Period selection
  const [showLegacyImport, setShowLegacyImport] = createSignal(false);

  // Konversi Nilai states
  const [showKonversiModal, setShowKonversiModal] = createSignal(false);
  const [konversiId, setKonversiId] = createSignal<number | null>(null);
  const [konversiProdiId, setKonversiProdiId] = createSignal<string>('');
  const [nilaiHuruf, setNilaiHuruf] = createSignal('');
  const [nilaiIndeks, setNilaiIndeks] = createSignal('');
  const [nilaiMin, setNilaiMin] = createSignal('');
  const [nilaiMax, setNilaiMax] = createSignal('');
  const [predikat, setPredikat] = createSignal('');

  const [konversis, { refetch: refetchKonversis }] = createResource(
    () => {
      if (role() === 'admin') return true;
      return null;
    },
    async () => {
      return await khsController.getAllKonversi();
    },
  );

  // Rekap & Konversi Massal states
  const [showBulkRekap, setShowBulkRekap] = createSignal(false);
  const [bulkTargetMax, setBulkTargetMax] = createSignal<number>(10);
  const [bulkRekap, setBulkRekap] = createSignal<KonversiRekap | null>(null);
  const [bulkRows, setBulkRows] = createSignal<KonversiRekapRule[]>([]);
  const [bulkLoading, setBulkLoading] = createSignal(false);

  const loadBulkRekap = async (target: number) => {
    setBulkLoading(true);
    try {
      const rekap = await khsController.getKonversiRekap(target);
      setBulkRekap(rekap);
      setBulkRows(rekap.rules.map((r) => ({ ...r })));
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal memuat rekap konversi', 'error');
    } finally {
      setBulkLoading(false);
    }
  };

  const openBulkRekap = () => {
    setShowBulkRekap(true);
    void loadBulkRekap(bulkTargetMax());
  };

  const updateBulkRow = (id: number, field: 'nilaiMin' | 'nilaiMax' | 'bobotIndeks', value: string) => {
    setBulkRows((rows) => rows.map((r) => (r.id === id ? { ...r, [field]: value === '' ? 0 : Number(value) } : r)));
  };

  const handleBulkConfirm = async () => {
    setBulkLoading(true);
    try {
      const res = await khsController.bulkSaveKonversi({
        targetMax: bulkTargetMax(),
        rules: bulkRows().map((r) => ({
          id: r.id,
          nilaiHuruf: r.nilaiHuruf,
          bobotIndeks: r.bobotIndeks,
          nilaiMin: r.nilaiMin,
          nilaiMax: r.nilaiMax,
          predikat: r.predikat,
        })),
      });
      toast.showToast(
        `Konversi massal selesai: ${res.updated} diperbarui, ${res.failed} gagal.`,
        res.failed > 0 ? 'error' : 'success',
      );
      setShowBulkRekap(false);
      refetchKonversis();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan konversi massal', 'error');
    } finally {
      setBulkLoading(false);
    }
  };

  const [prodis] = createResource(
    () => {
      if (role() !== 'mahasiswa') return true;
      return null;
    },
    async () => {
      const res = await prodiController.getAll(undefined, 1, 100);
      return res.data;
    },
  );

  // Load all academic periods
  const [periodes] = createResource(async () => {
    try {
      const res = await periodeAkademikController.getAll(undefined, 1, 100);
      return res.data;
    } catch {
      return [];
    }
  });

  // Nama periode untuk ditampilkan pada cetakan KHS (mis."Ganjil 2025/2026").
  const periodeNama = () => {
    const pid = selectedPeriode();
    if (!pid) return '-';
    return periodes()?.find((p) => p.id === pid)?.nama || pid;
  };

  createEffect(() => {
    const wsPeriode = workspace.selectedPeriodeId();
    if (wsPeriode) {
      setSelectedPeriode(wsPeriode);
      return;
    }
    const list = periodes();
    if (list && list.length > 0) {
      const active = list.find((p) => p.aktif);
      if (active) {
        setSelectedPeriode(active.id);
      } else {
        setSelectedPeriode(list[0].id);
      }
    }
  });

  // --- Persetujuan Tanda Tangan KHS Massal (Metode A: daftar centang) ---
  // Hanya Kaprodi/Admin/super_admin; backend tetap menegakkan scope prodi.
  const canSignMassal = () => auth.hasRole(['kaprodi', 'admin', 'super_admin']);
  const SIGN_BATCH_MAX = 50; // batas endpoint bulk per permintaan
  const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
  let selectAllSignRef: HTMLInputElement | undefined;

  const [signSearch, setSignSearch] = createSignal('');
  const [signSearchDebounced, setSignSearchDebounced] = createSignal('');
  const [signStatusFilter, setSignStatusFilter] = createSignal<'all' | 'signed' | 'unsigned'>('all');
  const [signLimit, setSignLimit] = createSignal(20);
  const [signPage, setSignPage] = createSignal(1);
  // Seleksi menyimpan {id, uuid} agar uuid baris signed tetap sahih walau
  // berpindah halaman (dipakai pencabutan massal).
  const [signSelection, setSignSelection] = createSignal<{ id: number; uuid: string | null }[]>([]);
  const [signBusy, setSignBusy] = createSignal(false);
  const [showSignConfirm, setShowSignConfirm] = createSignal(false);
  const [revokeBusy, setRevokeBusy] = createSignal(false);
  const [showRevokeConfirm, setShowRevokeConfirm] = createSignal(false);
  const [signRevokeReason, setSignRevokeReason] = createSignal('');

  // Debounce pencarian (350ms) agar tidak query tiap ketukan keyboard.
  createEffect(() => {
    const value = signSearch();
    const timer = setTimeout(() => {
      setSignSearchDebounced(value);
      setSignPage(1);
    }, 350);
    onCleanup(() => clearTimeout(timer));
  });

  // Reset seleksi saat konteks berubah (tab/prodi/periode/filter status) —
  // cegah ID lama ikut diproses pada konteks berbeda. Ganti page-size TIDAK
  // reset seleksi (sama dengan perilaku pencarian).
  createEffect(() => {
    activeTab();
    selectedProdi();
    selectedPeriode();
    signStatusFilter();
    setSignSelection([]);
    setSignPage(1);
  });

  // Daftar TTD dimuat lewat effect (BUKAN createResource): membaca resource
  // yang masih pending dari dalam route memicu <Suspense> GLOBAL di App.tsx
  // yang me-replace SELURUH halaman ("Memuat Halaman...") — termasuk input
  // pencarian di kartu filter — sehingga kursor hilang saat mengetik. Dengan
  // signal + fetch manual, refetch tidak pernah tersangkut di Suspense apa pun;
  // hanya isi tabel yang di-refresh in-place.
  const [signList, setSignList] = createSignal<KhsSignStatusPage | null>(null);
  const [signListLoading, setSignListLoading] = createSignal(false);
  const [signListError, setSignListError] = createSignal<string | null>(null);
  const [signReload, setSignReload] = createSignal(0);

  createEffect(() => {
    if (activeTab() !== 'ttd' || !canSignMassal()) return;
    const periodeId = selectedPeriode();
    const prodiId = Number(selectedProdi());
    void signReload(); // penanda refetch manual setelah sign/revoke massal
    if (!periodeId || !prodiId) {
      setSignList(null);
      setSignListError(null);
      setSignListLoading(false);
      return;
    }
    const search = signSearchDebounced().trim();
    const status = signStatusFilter();
    const page = signPage();
    const limit = signLimit();
    let cancelled = false;
    setSignListError(null); // error basi tidak boleh bertahan selama refetch
    setSignListLoading(true);
    documentSignatureController
      .listSignStatus({ periodeId, programStudiId: prodiId, search: search || undefined, status, page, limit })
      .then((res) => {
        if (!cancelled) {
          setSignList(res);
          setSignListError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setSignListError(e instanceof Error ? e.message : 'Gagal memuat daftar tanda tangan.');
      })
      .finally(() => {
        if (!cancelled) setSignListLoading(false);
      });
    onCleanup(() => {
      cancelled = true;
    });
  });

  const signRows = () => (signListError() ? [] : (signList()?.data ?? []));
  const signPageInfo = () => {
    if (signListError()) return { page: 1, totalPages: 1, total: 0 };
    const s = signList();
    return { page: s?.page ?? 1, totalPages: Math.max(1, s?.totalPages ?? 1), total: s?.total ?? 0 };
  };
  const unsignedPageIds = () =>
    signRows()
      .filter((r) => !r.signed)
      .map((r) => r.mahasiswaId);
  const selectedIdSet = () => new Set(signSelection().map((s) => s.id));
  // Item yang layak ditandatangani: seleksi tanpa uuid (baris yang belum signed).
  const unsignedSelectedIds = () =>
    signSelection()
      .filter((s) => s.uuid === null)
      .map((s) => s.id);
  // Item yang layak dicabut: seleksi dengan uuid (baris signed saat dipilih).
  const signedSelected = () => signSelection().filter((s) => s.uuid !== null);
  const allPageSignedSelected = () => {
    const ids = unsignedPageIds();
    const sel = selectedIdSet();
    return ids.length > 0 && ids.every((id) => sel.has(id));
  };
  const somePageSelected = () => unsignedPageIds().some((id) => selectedIdSet().has(id));

  createEffect(() => {
    if (selectAllSignRef) {
      selectAllSignRef.indeterminate = somePageSelected() && !allPageSignedSelected();
    }
  });

  const toggleSignSelectAll = () => {
    if (allPageSignedSelected()) {
      const pageIds = new Set(unsignedPageIds());
      setSignSelection((prev) => prev.filter((s) => !pageIds.has(s.id)));
      return;
    }
    const sel = selectedIdSet();
    setSignSelection((prev) => [
      ...prev,
      ...signRows()
        .filter((r) => !r.signed && !sel.has(r.mahasiswaId))
        .map((r) => ({ id: r.mahasiswaId, uuid: null })),
    ]);
  };

  const toggleSignRow = (row: { mahasiswaId: number; signed: boolean; verifyUuid: string | null }) => {
    setSignSelection((prev) =>
      prev.some((s) => s.id === row.mahasiswaId)
        ? prev.filter((s) => s.id !== row.mahasiswaId)
        : [...prev, { id: row.mahasiswaId, uuid: row.signed ? row.verifyUuid : null }],
    );
  };

  const handleBulkSign = async () => {
    const periodeId = selectedPeriode();
    const ids = unsignedSelectedIds();
    if (!periodeId || ids.length === 0) return;
    setShowSignConfirm(false);
    setSignBusy(true);
    try {
      let signedCount = 0;
      let failedCount = 0;
      let firstError = '';
      // Pecah batch sesuai batas 50 ID/permintaan; kegagalan tidak membatalkan batch berikutnya.
      for (let i = 0; i < ids.length; i += SIGN_BATCH_MAX) {
        const res = await documentSignatureController.signBulkKhs(periodeId, ids.slice(i, i + SIGN_BATCH_MAX));
        signedCount += res.signedCount;
        failedCount += res.failedCount;
        if (!firstError && res.failed.length > 0) firstError = res.failed[0].error;
      }
      if (failedCount > 0) {
        toast.showToast(`Massal: ${signedCount} ditandatangani, ${failedCount} gagal — ${firstError}`, 'error');
      } else {
        toast.showToast(`${signedCount} KHS berhasil ditandatangani.`, 'success');
      }
      setSignSelection([]);
      setSignReload((x) => x + 1);
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menandatangani KHS massal.', 'error');
    } finally {
      setSignBusy(false);
    }
  };

  const handleBulkRevoke = async () => {
    const reason = signRevokeReason().trim();
    const uuids = signedSelected().map((s) => s.uuid as string);
    if (uuids.length === 0 || reason.length < 3) return;
    setShowRevokeConfirm(false);
    setRevokeBusy(true);
    try {
      let revokedCount = 0;
      let failedCount = 0;
      let firstError = '';
      // Pecah batch sesuai batas 50 UUID/permintaan; satu alasan untuk seluruh batch.
      for (let i = 0; i < uuids.length; i += SIGN_BATCH_MAX) {
        const res = await documentSignatureController.bulkRevokeSignatures(uuids.slice(i, i + SIGN_BATCH_MAX), reason);
        revokedCount += res.revokedCount;
        failedCount += res.failedCount;
        if (!firstError && res.failed.length > 0) firstError = res.failed[0].error;
      }
      if (failedCount > 0) {
        toast.showToast(`Pencabutan: ${revokedCount} dicabut, ${failedCount} gagal — ${firstError}`, 'error');
      } else {
        toast.showToast(`${revokedCount} tanda tangan berhasil dicabut.`, 'success');
      }
      setSignRevokeReason('');
      setSignSelection([]);
      setSignReload((x) => x + 1);
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mencabut tanda tangan massal.', 'error');
    } finally {
      setRevokeBusy(false);
    }
  };

  // For Admin / Dosen view
  const [selectedMhsId, setSelectedMhsId] = createSignal<number | null>(null);
  const [selectedProdi, setSelectedProdi] = createSignal<string>('');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searchPage, setSearchPage] = createSignal(1);
  const [hasMoreStudents, setHasMoreStudents] = createSignal(false);
  const [mhsOptions, setMhsOptions] = createSignal<SelectOption[]>([]);

  const [pageData] = createResource(
    () => ({ q: searchQuery(), page: searchPage(), prodiId: selectedProdi() || undefined }),
    async ({ q, page, prodiId }) => {
      const res = await mahasiswaController.getAll(q || undefined, page, 20, prodiId ? Number(prodiId) : undefined);
      setHasMoreStudents(res.data.length === 20);
      return res.data.map((m): SelectOption => ({ label: `${m.nim} - ${m.nama}`, value: m.id }));
    },
  );

  // Akumulasi hasil per halaman: reset saat halaman pertama, append saat load more.
  createEffect(() => {
    const data = pageData();
    if (data === undefined) return;
    if (searchPage() > 1) {
      setMhsOptions((prev) => [...prev, ...data]);
    } else {
      setMhsOptions(data);
    }
  });

  const onSearchStudents = (q: string) => {
    setSearchQuery(q);
    setSearchPage(1);
    setMhsOptions([]); // Reset options saat query baru
  };

  const onLoadMoreStudents = () => {
    if (!hasMoreStudents()) return;
    setSearchPage((p) => p + 1);
  };

  // Reset pilihan mahasiswa & options saat prodi berubah.
  createEffect(() => {
    void selectedProdi(); // Subscribe to change
    setSelectedMhsId(null);
    setMhsOptions([]);
    setSearchQuery('');
    setSearchPage(1);
  });

  // Periode yang diikuti mahasiswa terpilih (distinct dari KRS).
  const [mhsPeriodes] = createResource(selectedMhsId, async (mhsId) => {
    if (!mhsId) return null;
    try {
      const res = await khsController.getPeriodeList(mhsId);
      return res.data || [];
    } catch {
      return [];
    }
  });

  // Saat mahasiswa berubah, reset periode ke periode aktif milik mahasiswa itu.
  createEffect(() => {
    const mhsId = selectedMhsId();
    const list = mhsPeriodes();
    if (!mhsId || !list) return;
    const active = list.find((p) => p.aktif);
    if (active) {
      setSelectedPeriode(active.id);
    } else if (list.length > 0) {
      setSelectedPeriode(list[0].id);
    } else {
      setSelectedPeriode('');
    }
  });

  // Dropdown periode: bila mahasiswa terpilih, tampilkan hanya periode yang diikutinya;
  // fallback ke daftar semua periode bila belum ada mahasiswa terpilih.
  const periodeOptions = () => {
    const mhsId = selectedMhsId();
    if (mhsId) {
      const list = mhsPeriodes();
      if (list) return list;
    }
    return periodes() || [];
  };

  // Printing States
  const [showPrintUjian, setShowPrintUjian] = createSignal(false);
  const [showPrintKhs, setShowPrintKhs] = createSignal(false);
  const [showPrintTranskrip, setShowPrintTranskrip] = createSignal(false);

  // Rincian nilai per komponen (read-only, mahasiswa)
  const [showRincianModal, setShowRincianModal] = createSignal(false);
  const [rincianTarget, setRincianTarget] = createSignal<{ kelasKuliahId: number; namaMk: string } | null>(null);

  const [rincianData] = createResource(
    () => {
      const target = rincianTarget();
      const mhsId = selectedMhsId();
      if (!showRincianModal() || !target || !mhsId) return null;
      return { kelasKuliahId: target.kelasKuliahId, mahasiswaId: mhsId };
    },
    async ({ kelasKuliahId, mahasiswaId }) => {
      try {
        return await khsController.getRincianKomponen(kelasKuliahId, mahasiswaId);
      } catch {
        return null;
      }
    },
  );

  const openRincian = (item: { mataKuliah?: { nama: string }; kelasKuliah?: { id: number } }) => {
    if (!item.kelasKuliah?.id) return;
    setRincianTarget({ kelasKuliahId: item.kelasKuliah.id, namaMk: item.mataKuliah?.nama || '-' });
    setShowRincianModal(true);
  };

  const pilihNilai = async (krsId: number) => {
    const mhsId = selectedMhsId();
    if (!mhsId) return;
    try {
      await khsController.pilihNilai(krsId, mhsId);
      toast.showToast('Nilai yang dipakai untuk IPK berhasil diperbarui.', 'success');
      refetchKhs();
      if (showRiwayatModal()) {
        const target = riwayatTarget();
        if (target) void loadRiwayat(target.mataKuliahId, target.mataKuliahNama);
      }
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal memperbarui pilihan nilai.', 'error');
    }
  };

  // State untuk Modal Riwayat / Komparasi Nilai MK Mengulang
  const [showRiwayatModal, setShowRiwayatModal] = createSignal(false);
  const [riwayatTarget, setRiwayatTarget] = createSignal<{ mataKuliahId: number; mataKuliahNama: string } | null>(null);
  const [riwayatData, setRiwayatData] = createSignal<RiwayatNilaiMkResponse | null>(null);
  const [riwayatLoading, setRiwayatLoading] = createSignal(false);

  const loadRiwayat = async (mataKuliahId: number, mataKuliahNama: string) => {
    const mhsId = selectedMhsId();
    if (!mhsId) return;
    setRiwayatTarget({ mataKuliahId, mataKuliahNama });
    setShowRiwayatModal(true);
    setRiwayatLoading(true);
    try {
      const data = await khsController.getRiwayatNilaiMk(mhsId, mataKuliahId);
      setRiwayatData(data);
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal memuat riwayat nilai mata kuliah.', 'error');
    } finally {
      setRiwayatLoading(false);
    }
  };

  // State & handler Sinkronisasi Nilai Terbaik (Best Grade)
  const [isAutoSyncing, setIsAutoSyncing] = createSignal(false);
  const handleAutoSetBestGrades = async () => {
    const mhsId = selectedMhsId();
    if (!mhsId) return;
    if (
      !confirm(
        'Apakah Anda yakin ingin menyinkronkan seluruh mata kuliah mengulang agar otomatis menggunakan nilai terbaik (indeks tertinggi) untuk perhitungan IPK?',
      )
    ) {
      return;
    }
    setIsAutoSyncing(true);
    try {
      const res = await khsController.autoSetBestGrades(mhsId);
      toast.showToast(res.message || 'Sinkronisasi nilai terbaik berhasil diterapkan.', 'success');
      refetchKhs();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyinkronkan nilai terbaik.', 'error');
    } finally {
      setIsAutoSyncing(false);
    }
  };

  // Load exam eligibility for print card
  const [eligibilityData] = createResource(
    () => {
      const mhsId = selectedMhsId();
      const pId = selectedPeriode();
      if (!mhsId || !showPrintUjian()) return null;
      return { mhsId, periodeId: pId };
    },
    async ({ mhsId, periodeId }) => {
      try {
        return await khsController.getExamEligibility(mhsId, periodeId);
      } catch {
        return null;
      }
    },
  );

  // Load Mahasiswa profile if logged in as student
  const [mhsProfile] = createResource(
    () => {
      if (role() === 'mahasiswa') return { email: user()?.email as string | undefined, mhsId: null };
      return { email: undefined, mhsId: selectedMhsId() };
    },
    async ({ email, mhsId }) => {
      if (role() === 'mahasiswa') {
        if (!email) return null;
        const res = await mahasiswaController.getAll(email, 1, 1);
        const profile = res.data[0] || null;
        if (profile) setSelectedMhsId(profile.id);
        return profile;
      }
      if (!mhsId) return null;
      return await mahasiswaController.getById(mhsId).catch(() => null);
    },
  );

  // Search Mahasiswa (Admin/Dosen only) — via SearchableSelect

  const [khsData, { refetch: refetchKhs }] = createResource(
    () => {
      const mId = selectedMhsId();
      const pId = selectedPeriode();
      if (!mId || !pId) return null;
      return { mhsId: mId, periodeId: pId };
    },
    async ({ mhsId, periodeId }) => {
      try {
        return await khsController.getByMhsIdAndPeriode(mhsId, periodeId);
      } catch (e: unknown) {
        toast.showToast((e as Error).message || 'Gagal memuat KHS mahasiswa.', 'error');
        throw e;
      }
    },
  );

  // Load Transkrip
  const [transkripData, { refetch: refetchTranskrip }] = createResource(selectedMhsId, async (mhsId) => {
    if (!mhsId) return null;
    try {
      return await khsController.getTranskrip(mhsId);
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal memuat transkrip mahasiswa.', 'error');
      throw e;
    }
  });

  const handleSaveKonversi = async (e: Event) => {
    e.preventDefault();
    if (!nilaiHuruf().trim() || !nilaiIndeks() || !nilaiMin() || !nilaiMax() || !predikat().trim()) {
      toast.showToast('Semua kolom wajib diisi.', 'error');
      return;
    }

    const min = parseFloat(nilaiMin());
    const max = parseFloat(nilaiMax());
    if (isNaN(min) || isNaN(max) || min >= max) {
      toast.showToast('Nilai Minimum harus lebih kecil dari Nilai Maksimum.', 'error');
      return;
    }

    // Client-side overlap validation
    const currentProdiId = konversiProdiId() ? parseInt(konversiProdiId()) : null;
    const currentId = konversiId();
    const existingList = konversis() || [];

    const overlapRule = existingList.find((rule) => {
      if (currentId && rule.id === currentId) return false;
      if ((rule.programStudiId || null) !== currentProdiId) return false;
      const rMin = parseFloat(String(rule.nilaiMin));
      const rMax = parseFloat(String(rule.nilaiMax));
      return Math.max(min, rMin) <= Math.min(max, rMax);
    });

    if (overlapRule) {
      toast.showToast(
        `Rentang Nilai (${min} - ${max}) beririsan / bertabrakan titik batas dengan aturan Nilai ${overlapRule.nilaiHuruf} (${overlapRule.nilaiMin} - ${overlapRule.nilaiMax}).`,
        'error',
      );
      return;
    }

    try {
      await khsController.saveKonversi({
        id: konversiId() || undefined,
        programStudiId: currentProdiId,
        nilaiHuruf: nilaiHuruf().toUpperCase(),
        bobotIndeks: parseFloat(nilaiIndeks()),
        nilaiMin: min,
        nilaiMax: max,
        predikat: predikat(),
      });
      toast.showToast('Aturan konversi nilai berhasil disimpan.', 'success');
      setShowKonversiModal(false);
      refetchKonversis();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan aturan konversi.', 'error');
    }
  };

  const handleDeleteKonversi = async (id: number) => {
    if (!confirm('Apakah Anda yakin ingin menghapus aturan konversi ini?')) return;
    try {
      await khsController.deleteKonversi(id);
      toast.showToast('Aturan konversi nilai berhasil dihapus.', 'success');
      refetchKonversis();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus aturan konversi.', 'error');
    }
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        {/* Header */}
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-secondary-100 dark:bg-secondary-900 dark:border-secondary-800">
          <div>
            <h1 class="page-title">Hasil Studi Akademik</h1>
            <p class="text-base text-secondary-500 dark:text-secondary-300">
              Kartu Hasil Studi (KHS) dan Transkrip Nilai Akademik Mahasiswa
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <Show when={role() === 'admin' || role() === 'prodi' || role() === 'kaprodi'}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowLegacyImport(true)}
                class="flex items-center gap-1.5"
              >
                <span>📜</span>
                <span>Impor Nilai Legacy</span>
              </Button>
            </Show>

            <Tabs
              size="lg"
              active={activeTab()}
              onChange={setActiveTab}
              tabs={[
                { key: 'khs', label: 'KHS Semester' },
                { key: 'transkrip', label: 'Transkrip Nilai' },
                ...(role() === 'admin' ? [{ key: 'konversi' as const, label: 'Aturan Konversi Nilai' }] : []),
                ...(canSignMassal() ? [{ key: 'ttd' as const, label: 'TTD Massal' }] : []),
              ]}
            />
          </div>
        </div>

        {/* Admin/Dosen Student Selector */}
        <Show when={role() !== 'mahasiswa' && activeTab() !== 'konversi' && activeTab() !== 'ttd'}>
          <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 dark:bg-secondary-900 dark:border-secondary-800">
            <h3 class="font-bold text-secondary-700 text-base">Pilih Mahasiswa & Periode</h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div class="flex flex-col gap-1.5">
                <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                  Program Studi
                </label>
                <select
                  value={selectedProdi()}
                  onChange={(e) => setSelectedProdi(e.currentTarget.value)}
                  class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                >
                  <option value="">Semua Program Studi</option>
                  <For each={prodis() || []}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                </select>
              </div>

              <SearchableSelect
                label="Cari & Pilih Mahasiswa"
                placeholder="Ketik NIM atau Nama..."
                options={mhsOptions() || []}
                value={selectedMhsId()}
                onChange={(v) => setSelectedMhsId(Number(v))}
                onSearch={onSearchStudents}
                isLoading={pageData.loading}
                hasMore={hasMoreStudents()}
                onLoadMore={onLoadMoreStudents}
              />

              <Show when={activeTab() === 'khs'}>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                    Pilih Periode
                  </label>
                  <select
                    value={selectedPeriode()}
                    onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  >
                    <Show when={periodeOptions().length === 0}>
                      <option value="">Belum ada periode yang diikuti</option>
                    </Show>
                    <For each={periodeOptions()}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                  </select>
                </div>
              </Show>
            </div>
          </div>
        </Show>

        {/* Student Period Selector */}
        <Show when={role() === 'mahasiswa' && activeTab() === 'khs'}>
          <div class="bg-white p-4 rounded-2xl border border-secondary-100 flex items-center gap-4 dark:bg-secondary-900 dark:border-secondary-800">
            <span class="text-base font-bold text-secondary-700">Periode Akademik:</span>
            <select
              value={selectedPeriode()}
              onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
              class="border border-secondary-200 rounded-xl px-3 py-1.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
            >
              <Show when={periodeOptions().length === 0}>
                <option value="">Belum ada periode yang diikuti</option>
              </Show>
              <For each={periodeOptions()}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
            </select>
          </div>
        </Show>

        {/* Aturan Konversi Nilai View */}
        <Show when={activeTab() === 'konversi' && role() === 'admin'}>
          {(() => {
            const list = konversis() || [];
            const overlappingIds = new Set<number>();
            for (let i = 0; i < list.length; i++) {
              for (let j = i + 1; j < list.length; j++) {
                const itemA = list[i];
                const itemB = list[j];
                if ((itemA.programStudiId || null) === (itemB.programStudiId || null)) {
                  const minA = parseFloat(String(itemA.nilaiMin));
                  const maxA = parseFloat(String(itemA.nilaiMax));
                  const minB = parseFloat(String(itemB.nilaiMin));
                  const maxB = parseFloat(String(itemB.nilaiMax));
                  if (Math.max(minA, minB) <= Math.min(maxA, maxB)) {
                    if (itemA.id) overlappingIds.add(itemA.id);
                    if (itemB.id) overlappingIds.add(itemB.id);
                  }
                }
              }
            }

            return (
              <>
                <Show when={overlappingIds.size > 0}>
                  <div class="bg-rose-50 border border-rose-200 p-4 rounded-2xl text-rose-800 flex items-center gap-3 mb-4 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
                    <span class="text-xl">⚠</span>
                    <div>
                      <h4 class="font-bold text-caption">Peringatan: Rentang Nilai Beririsan</h4>
                      <p class="text-caption">
                        Terdapat {overlappingIds.size} aturan konversi nilai yang memiliki rentang nilai beririsan dalam
                        program studi yang sama. Mohon sesuaikan angka minimum dan maksimum agar tidak membingungkan
                        sistem konversi.
                      </p>
                    </div>
                  </div>
                </Show>

                <div class="flex justify-between items-center gap-4 bg-white/60 p-6 rounded-2xl border border-secondary-100 mb-4 dark:bg-secondary-900/60 dark:border-secondary-800">
                  <h3 class="font-bold text-secondary-800 dark:text-white">Aturan Konversi Nilai Akademik</h3>
                  <div class="flex items-center gap-2">
                    <button
                      onClick={openBulkRekap}
                      class="px-4 py-2 bg-white border border-secondary-200 text-secondary-700 font-bold rounded-xl text-caption hover:bg-secondary-50 active:scale-95 transition-all dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-200 dark:hover:bg-secondary-800"
                    >
                      Rekap & Konversi Massal
                    </button>
                    <button
                      onClick={() => {
                        setKonversiId(null);
                        setKonversiProdiId('');
                        setNilaiHuruf('');
                        setNilaiIndeks('');
                        setNilaiMin('');
                        setNilaiMax('');
                        setPredikat('');
                        setShowKonversiModal(true);
                      }}
                      class="px-4 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                    >
                      + Tambah Aturan Konversi
                    </button>
                  </div>
                </div>

                <div class="bg-white p-6 rounded-2xl border border-secondary-100 overflow-x-auto dark:bg-secondary-900 dark:border-secondary-800">
                  <table class="w-full text-left text-caption border-collapse">
                    <thead>
                      <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 dark:text-secondary-200 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800">
                        <th class="p-3">Program Studi</th>
                        <th class="p-3">Nilai Huruf</th>
                        <th class="p-3">Nilai Indeks</th>
                        <th class="p-3">Nilai Minimum Angka</th>
                        <th class="p-3">Nilai Maksimum Angka</th>
                        <th class="p-3">Predikat</th>
                        <th class="p-3">Status Rentang</th>
                        <th class="p-3">Aksi</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
                      <For
                        each={konversis()}
                        fallback={
                          <tr>
                            <td colspan="8" class="p-4 text-center text-secondary-400 dark:text-secondary-300 italic">
                              Belum ada aturan konversi nilai terdaftar.
                            </td>
                          </tr>
                        }
                      >
                        {(konv) => {
                          const isOverlap = konv.id ? overlappingIds.has(konv.id) : false;
                          return (
                            <tr
                              class={`transition-colors ${
                                isOverlap
                                  ? 'bg-rose-50/60 hover:bg-rose-100/50 dark:bg-rose-950/30 dark:hover:bg-rose-900/40'
                                  : 'hover:bg-secondary-50/20 dark:hover:bg-secondary-800/20'
                              }`}
                            >
                              <td class="p-3 font-semibold text-secondary-800 dark:text-white">
                                {konv.programStudi?.nama || 'GLOBAL (Semua Prodi)'}
                              </td>
                              <td class="p-3 font-bold text-action">{konv.nilaiHuruf}</td>
                              <td class="p-3 font-mono">{Number(konv.bobotIndeks ?? 0).toFixed(2)}</td>
                              <td class="p-3 font-mono">{Number(konv.nilaiMin ?? 0).toFixed(2)}</td>
                              <td class="p-3 font-mono">{Number(konv.nilaiMax ?? 0).toFixed(2)}</td>
                              <td class="p-3 font-medium text-secondary-800 dark:text-white">{konv.predikat}</td>
                              <td class="p-3">
                                <Show
                                  when={isOverlap}
                                  fallback={
                                    <span class="px-2 py-0.5 rounded text-fine font-bold bg-action-50 text-action border border-action-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
                                      ✓ Valid
                                    </span>
                                  }
                                >
                                  <span class="px-2 py-0.5 rounded text-fine font-bold bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-900/50 dark:text-rose-300 dark:border-rose-700 inline-flex items-center gap-1">
                                    ⚠ Beririsan
                                  </span>
                                </Show>
                              </td>
                              <td class="p-3 flex gap-2">
                                <button
                                  onClick={() => {
                                    setKonversiId(konv.id || 0);
                                    setKonversiProdiId(konv.programStudiId ? konv.programStudiId.toString() : '');
                                    setNilaiHuruf(konv.nilaiHuruf);
                                    setNilaiIndeks(konv.bobotIndeks.toString());
                                    setNilaiMin(konv.nilaiMin.toString());
                                    setNilaiMax(konv.nilaiMax.toString());
                                    setPredikat(konv.predikat);
                                    setShowKonversiModal(true);
                                  }}
                                  class="px-2.5 py-1 bg-secondary-100 text-secondary-700 font-semibold rounded-lg hover:bg-secondary-200 transition-colors"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => konv.id && handleDeleteKonversi(konv.id)}
                                  class="px-2.5 py-1 bg-rose-50 text-rose-600 font-semibold rounded-lg hover:bg-rose-100 transition-colors dark:bg-rose-900/30 dark:text-rose-400"
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}
        </Show>

        {/* Persetujuan Tanda Tangan KHS Massal (Kaprodi/Admin) */}
        <Show when={activeTab() === 'ttd' && canSignMassal()}>
          {/* Filter & Aksi */}
          <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 dark:bg-secondary-900 dark:border-secondary-800">
            <div class="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h3 class="font-bold text-secondary-800 dark:text-white">Persetujuan Tanda Tangan KHS Massal</h3>
                <p class="text-xs text-secondary-400 mt-0.5 dark:text-secondary-200">
                  Centang mahasiswa yang KHS-nya sudah sesuai, lalu tandatangani sekaligus. Tanda tangan = persetujuan
                  Kaprodi.
                </p>
              </div>
              <div class="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-end gap-3">
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">Periode</label>
                  <select
                    value={selectedPeriode()}
                    onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  >
                    <option value="">Pilih periode</option>
                    <For each={periodes() || []}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                  </select>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                    Program Studi
                  </label>
                  <select
                    value={selectedProdi()}
                    onChange={(e) => setSelectedProdi(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  >
                    <option value="">Pilih prodi</option>
                    <For each={prodis() || []}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                  </select>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                    Cari (NIM / Nama)
                  </label>
                  <input
                    type="text"
                    value={signSearch()}
                    onInput={(e) => setSignSearch(e.currentTarget.value)}
                    placeholder="Ketik NIM atau nama..."
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  />
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                    Status Tanda Tangan
                  </label>
                  <select
                    value={signStatusFilter()}
                    onChange={(e) => {
                      setSignStatusFilter(e.currentTarget.value as 'all' | 'signed' | 'unsigned');
                      setSignPage(1);
                    }}
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  >
                    <option value="all">Semua</option>
                    <option value="signed">Sudah Ditandatangani</option>
                    <option value="unsigned">Belum Ditandatangani</option>
                  </select>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                    Baris / Halaman
                  </label>
                  <select
                    value={String(signLimit())}
                    onChange={(e) => {
                      setSignLimit(Number(e.currentTarget.value));
                      setSignPage(1);
                    }}
                    class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                  >
                    <For each={PAGE_SIZE_OPTIONS}>{(n) => <option value={String(n)}>{n}</option>}</For>
                  </select>
                </div>
              </div>
            </div>

            <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 border-t border-secondary-100 pt-4 dark:border-secondary-800">
              <label class="flex items-center gap-2 text-caption font-semibold text-secondary-500 cursor-pointer dark:text-secondary-300">
                <input
                  ref={selectAllSignRef}
                  type="checkbox"
                  checked={allPageSignedSelected()}
                  onChange={toggleSignSelectAll}
                  disabled={unsignedPageIds().length === 0}
                  class="rounded border-secondary-300 text-action focus:ring-action-focus h-4 w-4 cursor-pointer dark:border-secondary-700"
                />
                Centang semua yang belum ditandatangani di halaman ini
              </label>
              <div class="flex flex-wrap items-center gap-3">
                <div class="flex items-center gap-2 text-caption text-secondary-400 dark:text-secondary-300">
                  <button
                    onClick={() => setSignPage((p) => Math.max(1, p - 1))}
                    disabled={signPageInfo().page <= 1 || signListLoading()}
                    class="px-3 py-1.5 border border-secondary-200 rounded-xl font-bold disabled:opacity-40 active:scale-95 transition-all dark:border-secondary-700"
                    aria-label="Halaman sebelumnya"
                  >
                    ←
                  </button>
                  <span>
                    Halaman {signPageInfo().page} dari {signPageInfo().totalPages} · {signPageInfo().total} mahasiswa
                  </span>
                  <button
                    onClick={() => setSignPage((p) => p + 1)}
                    disabled={signPageInfo().page >= signPageInfo().totalPages || signListLoading()}
                    class="px-3 py-1.5 border border-secondary-200 rounded-xl font-bold disabled:opacity-40 active:scale-95 transition-all dark:border-secondary-700"
                    aria-label="Halaman berikutnya"
                  >
                    →
                  </button>
                </div>
                <button
                  onClick={() => setShowSignConfirm(true)}
                  disabled={unsignedSelectedIds().length === 0 || signBusy()}
                  class="px-4 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark disabled:opacity-50 active:scale-95 transition-all shadow-accent-100 dark:bg-action-dark dark:hover:bg-action"
                >
                  {signBusy() ? 'Menandatangani...' : `Tandatangani Terpilih (${unsignedSelectedIds().length})`}
                </button>
                <button
                  onClick={() => setShowRevokeConfirm(true)}
                  disabled={signedSelected().length === 0 || revokeBusy()}
                  class="px-4 py-2 bg-rose-600 text-white font-bold rounded-xl text-caption hover:bg-rose-700 disabled:opacity-50 active:scale-95 transition-all shadow-accent-100 dark:bg-rose-700 dark:hover:bg-rose-600"
                >
                  {revokeBusy() ? 'Mencabut...' : `Cabut TTD Terpilih (${signedSelected().length})`}
                </button>
              </div>
            </div>
          </div>

          {/* Daftar mahasiswa + status tanda tangan */}
          <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 overflow-x-auto dark:bg-secondary-900 dark:border-secondary-800">
            <Show
              when={selectedProdi() && selectedPeriode()}
              fallback={
                <div class="text-center py-10 text-secondary-400 italic dark:text-secondary-300">
                  Pilih program studi dan periode untuk memuat daftar mahasiswa.
                </div>
              }
            >
              <TtdMassalTable
                rows={signRows()}
                loading={signListLoading()}
                error={signListError()}
                periodeId={selectedPeriode()}
                isRowChecked={(id) => selectedIdSet().has(id)}
                onToggleRow={(row) => toggleSignRow(row)}
              />
            </Show>
          </div>

          {/* Modal konfirmasi penandatanganan massal */}
          <Modal
            isOpen={showSignConfirm()}
            onClose={() => setShowSignConfirm(false)}
            title="Konfirmasi Penandatanganan Massal"
            maxWidth="md"
          >
            <div class="flex flex-col gap-4">
              <p class="text-base text-secondary-600 dark:text-secondary-300">
                Akan menandatangani <b>{unsignedSelectedIds().length} KHS</b> pada periode <b>{periodeNama()}</b>.
              </p>
              <div class="bg-amber-50 border border-amber-200 p-4 rounded-2xl text-caption text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300">
                ⚠ Tanda tangan = persetujuan otoritatif Kaprodi. Bila nilai KHS berubah setelah ditandatangani, tanda
                tangan lama dicabut (QR cetakan lama menjadi REVOKED) dan diganti tanda tangan baru.
              </div>
              <div class="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowSignConfirm(false)}>
                  Batal
                </Button>
                <Button variant="primary" onClick={handleBulkSign} disabled={signBusy()}>
                  {signBusy() ? 'Menandatangani...' : `Tandatangani ${unsignedSelectedIds().length} KHS`}
                </Button>
              </div>
            </div>
          </Modal>

          {/* Modal konfirmasi pencabutan tanda tangan massal */}
          <Modal
            isOpen={showRevokeConfirm()}
            onClose={() => setShowRevokeConfirm(false)}
            title="Konfirmasi Pencabutan Tanda Tangan"
            maxWidth="md"
          >
            <div class="flex flex-col gap-4">
              <p class="text-base text-secondary-600 dark:text-secondary-300">
                Akan mencabut <b>{signedSelected().length} tanda tangan</b> pada periode <b>{periodeNama()}</b>.
              </p>
              <div class="bg-rose-50 border border-rose-200 p-4 rounded-2xl text-caption text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
                ⚠ QR cetakan yang tanda tangannya dicabut akan menjadi <b>REVOKED</b> — halaman verifikasi publik
                menampilkan dokumen tidak lagi berlaku. Pencabutan tidak menghapus nilai KHS.
              </div>
              <div class="flex flex-col gap-1.5">
                <label class="text-caption font-semibold text-secondary-500 dark:text-secondary-300">
                  Alasan Pencabutan (min. 3 karakter)
                </label>
                <textarea
                  value={signRevokeReason()}
                  onInput={(e) => setSignRevokeReason(e.currentTarget.value)}
                  rows={3}
                  placeholder="mis. Koreksi nilai salah input / persetujuan ditarik pimpinan"
                  class="border border-secondary-200 rounded-xl px-4 py-2.5 text-base bg-white focus:outline-none focus:border-action dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                />
              </div>
              <div class="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowRevokeConfirm(false)}>
                  Batal
                </Button>
                <Button
                  variant="danger"
                  onClick={handleBulkRevoke}
                  disabled={revokeBusy() || signRevokeReason().trim().length < 3}
                >
                  {revokeBusy() ? 'Mencabut...' : `Cabut ${signedSelected().length} Tanda Tangan`}
                </Button>
              </div>
            </div>
          </Modal>
        </Show>

        {/* Content Area */}
        <Show when={activeTab() !== 'konversi' && activeTab() !== 'ttd'}>
          <Show
            when={selectedMhsId()}
            fallback={
              <div class="bg-white p-12 rounded-2xl border border-secondary-100 text-center text-secondary-400 dark:bg-secondary-900 dark:border-secondary-800">
                Silakan cari dan pilih mahasiswa terlebih dahulu untuk menampilkan data akademik.
              </div>
            }
          >
            <Show when={activeTab() === 'khs'}>
              <Show when={khsData.loading}>
                <div class="text-center py-12 text-secondary-400 dark:text-secondary-300">Memuat data KHS...</div>
              </Show>

              <Show when={!khsData.loading && khsData()}>
                <Show
                  when={khsData()?.blocked}
                  fallback={
                    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      {/* Summary Cards */}
                      <div class="lg:col-span-3 grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                          <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                            IP Semester
                          </span>
                          <span class="text-3xl font-bold text-action">
                            {Number(khsData()?.summary?.ipSemester ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                          <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                            IPK Kumulatif
                          </span>
                          <span class="text-3xl font-bold text-action">
                            {Number(khsData()?.summary?.ipk ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                          <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                            SKS Terkontrak
                          </span>
                          <span class="text-3xl font-bold text-secondary-800 dark:text-white">
                            {khsData()?.summary?.totalSks} SKS
                          </span>
                        </div>
                        <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                          <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                            SKS Kumulatif
                          </span>
                          <span class="text-3xl font-bold text-secondary-800 dark:text-white">
                            {khsData()?.summary?.totalSksKumulatif} SKS
                          </span>
                        </div>
                      </div>

                      {/* KHS Table */}
                      <div class="lg:col-span-3 bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 overflow-x-auto dark:bg-secondary-900 dark:border-secondary-800">
                        <div class="flex justify-between items-center border-b pb-2">
                          <h3 class="font-bold text-secondary-800 dark:text-white">Rincian Mata Kuliah & Nilai</h3>
                          <div class="flex flex-wrap gap-2">
                            <Show when={role() !== 'mahasiswa' && selectedMhsId()}>
                              <button
                                type="button"
                                onClick={() => void handleAutoSetBestGrades()}
                                disabled={isAutoSyncing() || khsData()?.blocked}
                                title="Sinkronkan seluruh mata kuliah mengulang agar otomatis menggunakan nilai tertinggi untuk IPK"
                                class="px-3 py-1.5 bg-secondary-100 text-secondary-700 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-200 dark:hover:bg-secondary-700 font-bold rounded-xl text-caption active:scale-95 transition-all flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <span class="text-xs">⚡</span>
                                {isAutoSyncing() ? 'Menyinkronkan...' : 'Set Nilai Terbaik'}
                              </button>
                            </Show>
                            <button
                              onClick={() => setShowPrintUjian(true)}
                              disabled={khsData()?.blocked}
                              class="px-3 py-1.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark disabled:opacity-50 active:scale-95 transition-all shadow-accent-100 dark:bg-action-dark dark:hover:bg-action"
                            >
                              Cetak Kartu Ujian
                            </button>
                            <button
                              onClick={() => setShowPrintKhs(true)}
                              disabled={khsData()?.blocked}
                              class="px-3 py-1.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark disabled:opacity-50 active:scale-95 transition-all shadow-accent-100 dark:bg-action-dark dark:hover:bg-action"
                            >
                              Cetak KHS
                            </button>
                            <Show when={selectedMhsId() && selectedPeriode()}>
                              <a
                                href={`/khs/cetak/${selectedMhsId()}/${selectedPeriode()}`}
                                target="_blank"
                                class="px-3 py-1.5 border border-action text-action font-bold rounded-xl text-caption hover:bg-action-50 active:scale-95 transition-all dark:border-brand-400 dark:text-brand-400"
                              >
                                Cetak Mandiri
                              </a>
                            </Show>
                          </div>
                        </div>

                        <table class="w-full text-left text-caption border-collapse">
                          <thead>
                            <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 dark:text-secondary-200 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800">
                              <th class="p-3">Kode MK</th>
                              <th class="p-3">Nama Mata Kuliah</th>
                              <th class="p-3">SKS</th>
                              <th class="p-3">Nilai Angka</th>
                              <th class="p-3">Nilai Huruf</th>
                              <th class="p-3">Nilai Indeks</th>
                              <Show when={role() === 'mahasiswa'}>
                                <th class="p-3">Rincian</th>
                              </Show>
                              <Show when={role() !== 'mahasiswa'}>
                                <th class="p-3">Aksi IPK</th>
                              </Show>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
                            <For
                              each={khsData()?.krsList}
                              fallback={
                                <tr>
                                  <td
                                    colspan="7"
                                    class="p-4 text-center text-secondary-400 dark:text-secondary-300 italic"
                                  >
                                    Nilai belum dimasukkan atau belum disetujui Dosen PA.
                                  </td>
                                </tr>
                              }
                            >
                              {(item) => (
                                <tr class="hover:bg-secondary-50/20 dark:hover:bg-secondary-800/20">
                                  <td class="p-3 whitespace-nowrap">{item.mataKuliah?.kode}</td>
                                  <td class="p-3 font-bold text-secondary-800 dark:text-white">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                      <span>{item.mataKuliah?.nama}</span>
                                      <Show when={item.isRetake}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (item.mataKuliah?.id) {
                                              void loadRiwayat(item.mataKuliah.id, item.mataKuliah.nama);
                                            }
                                          }}
                                          title="Klik untuk melihat komparasi riwayat nilai mata kuliah ini"
                                          class="px-1.5 py-0.5 rounded text-fine font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50 flex items-center gap-1 transition-colors cursor-pointer"
                                        >
                                          <span>Mengulang</span>
                                          <span class="text-[10px]">↗</span>
                                        </button>
                                      </Show>
                                    </div>
                                  </td>
                                  <td class="p-3">{item.mataKuliah?.sksTotal}</td>
                                  <td class="p-3">
                                    <Show
                                      when={item.isFinal !== false}
                                      fallback={
                                        <span class="px-2 py-0.5 rounded-full text-fine font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50">
                                          Draft Penilaian
                                        </span>
                                      }
                                    >
                                      {item.nilaiAngka || '-'}
                                    </Show>
                                  </td>
                                  <td class="p-3">
                                    <Show
                                      when={item.isFinal !== false}
                                      fallback={<span class="text-secondary-400 italic text-fine">Belum Dirilis</span>}
                                    >
                                      <Show when={item.nilaiHuruf} fallback="-">
                                        <span
                                          class={`px-2 py-0.5 rounded text-fine font-bold ${
                                            item.nilaiHuruf === 'A' ||
                                            item.nilaiHuruf === 'B+' ||
                                            item.nilaiHuruf === 'B'
                                              ? 'bg-action-50 text-action border border-action-100'
                                              : item.nilaiHuruf === 'C+' || item.nilaiHuruf === 'C'
                                                ? 'bg-action-50 text-action border border-action-100'
                                                : 'bg-rose-50 text-rose-600 border border-rose-100'
                                          }`}
                                        >
                                          {item.nilaiHuruf}
                                        </span>
                                      </Show>
                                    </Show>
                                  </td>
                                  <td class="p-3">
                                    <Show when={item.isFinal !== false} fallback="-">
                                      {item.nilaiIndeks || '-'}
                                    </Show>
                                  </td>
                                  <Show when={role() !== 'mahasiswa'}>
                                    <td class="p-3">
                                      <Show
                                        when={item.isRetake}
                                        fallback={
                                          <span class="text-secondary-300 dark:text-secondary-600 text-fine">-</span>
                                        }
                                      >
                                        <div class="flex items-center gap-1.5">
                                          <Show
                                            when={!item.useInGpa}
                                            fallback={
                                              <span class="px-2 py-0.5 rounded-lg text-fine font-bold bg-green-50 text-green-700 border border-green-200 dark:bg-green-950/30 dark:text-green-300 dark:border-green-800/50">
                                                Dipakai IPK
                                              </span>
                                            }
                                          >
                                            <button
                                              type="button"
                                              onClick={() => void pilihNilai(item.id)}
                                              class="px-2.5 py-1 bg-action text-white font-bold rounded-lg text-fine hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                                            >
                                              Pilih untuk IPK
                                            </button>
                                          </Show>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (item.mataKuliah?.id) {
                                                void loadRiwayat(item.mataKuliah.id, item.mataKuliah.nama);
                                              }
                                            }}
                                            title="Bandingkan Riwayat Nilai"
                                            class="p-1 text-secondary-500 hover:text-action hover:bg-secondary-100 rounded-lg dark:hover:bg-secondary-800 transition-colors"
                                          >
                                            <span class="text-xs">📋</span>
                                          </button>
                                        </div>
                                      </Show>
                                    </td>
                                  </Show>

                                  <Show when={role() === 'mahasiswa'}>
                                    <td class="p-3">
                                      <button
                                        type="button"
                                        onClick={() => openRincian(item)}
                                        class="px-2.5 py-1 bg-action text-white font-bold rounded-lg text-fine hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                                      >
                                        Rincian
                                      </button>
                                    </td>
                                  </Show>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  }
                >
                  {/* Blocked View */}
                  <div class="bg-rose-50 border border-rose-200 p-8 rounded-2xl text-rose-800 flex flex-col items-center justify-center text-center gap-4 max-w-2xl mx-auto my-8">
                    <span class="text-5xl">⊘</span>
                    <h2 class="text-xl font-bold tracking-tight text-rose-900">Akses KHS Diblokir Sementara</h2>
                    <p class="text-base font-medium leading-relaxed max-w-md text-rose-700">
                      Sesuai dengan ketentuan Buku Panduan Akademik, Anda harus melunasi seluruh kewajiban administrasi
                      sebelum dapat mengakses nilai akhir KHS.
                    </p>
                    <div class="bg-white border border-rose-100 rounded-xl p-4 w-full text-left flex flex-col gap-1.5 dark:bg-secondary-900 dark:border-rose-800">
                      <span class="text-caption uppercase font-bold tracking-wider text-rose-500">
                        Penyebab Blokir:
                      </span>
                      <p class="text-caption font-bold text-secondary-700">{khsData()?.reason}</p>
                      <p class="text-caption text-secondary-500 dark:text-secondary-300 font-medium">
                        {khsData()?.detail}
                      </p>
                    </div>
                    <p class="text-caption text-rose-600 font-bold mt-2">
                      Silakan hubungi Bagian Keuangan atau BAAK untuk melakukan penyelesaian tanggungan.
                    </p>
                  </div>
                </Show>
              </Show>
            </Show>

            <Show when={activeTab() === 'transkrip'}>
              <Show when={transkripData.loading}>
                <div class="text-center py-12 text-secondary-400 dark:text-secondary-300">Memuat Transkrip...</div>
              </Show>

              <Show when={!transkripData.loading && transkripData()}>
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div class="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                      <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                        IPK Kumulatif (Transcript)
                      </span>
                      <span class="text-3xl font-bold text-action">{Number(transkripData()?.ipk || 0).toFixed(2)}</span>
                    </div>
                    <div class="bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-1 dark:bg-secondary-900 dark:border-secondary-800">
                      <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                        Total SKS Lulus
                      </span>
                      <span class="text-3xl font-bold text-action">{transkripData()?.totalSksLulus} SKS</span>
                    </div>
                  </div>

                  <div class="lg:col-span-3 bg-white p-6 rounded-2xl border border-secondary-100 flex flex-col gap-4 overflow-x-auto dark:bg-secondary-900 dark:border-secondary-800">
                    <div class="flex justify-between items-center border-b pb-2">
                      <h3 class="font-bold text-secondary-800 dark:text-white">Transkrip Nilai Akademik Kumulatif</h3>
                      <button
                        onClick={() => setShowPrintTranskrip(true)}
                        class="px-3 py-1.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all shadow-accent-100 dark:bg-action-dark dark:hover:bg-action"
                      >
                        Cetak Transkrip
                      </button>
                    </div>

                    <table class="w-full text-left text-caption border-collapse">
                      <thead>
                        <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 dark:text-secondary-200 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800">
                          <th class="p-3">Semester</th>
                          <th class="p-3">Kode MK</th>
                          <th class="p-3">Nama Mata Kuliah</th>
                          <th class="p-3">SKS</th>
                          <th class="p-3">Nilai Angka</th>
                          <th class="p-3">Nilai Huruf</th>
                          <th class="p-3">Nilai Indeks</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
                        <For
                          each={transkripData()?.transkripList}
                          fallback={
                            <tr>
                              <td colspan="7" class="p-4 text-center text-secondary-400 dark:text-secondary-300 italic">
                                Belum ada nilai akademik terdaftar dalam transkrip.
                              </td>
                            </tr>
                          }
                        >
                          {(item) => (
                            <tr class="hover:bg-secondary-50/20 dark:hover:bg-secondary-800/20">
                              <td class="p-3 font-semibold text-secondary-500 dark:text-secondary-300">
                                {item.semester ?? item.periodeId}
                              </td>
                              <td class="p-3 whitespace-nowrap">{item.mataKuliah?.kode}</td>
                              <td class="p-3 font-bold text-secondary-800 dark:text-white">{item.mataKuliah?.nama}</td>
                              <td class="p-3">{item.mataKuliah?.sksTotal}</td>
                              <td class="p-3">{item.nilaiAngka || '-'}</td>
                              <td class="p-3">
                                <Show when={item.nilaiHuruf} fallback="-">
                                  <span
                                    class={`px-2 py-0.5 rounded text-fine font-bold ${
                                      item.nilaiHuruf === 'A' || item.nilaiHuruf === 'B+' || item.nilaiHuruf === 'B'
                                        ? 'bg-action-50 text-action border border-action-100'
                                        : 'bg-action-50 text-action border border-action-100'
                                    }`}
                                  >
                                    {item.nilaiHuruf}
                                  </span>
                                </Show>
                              </td>
                              <td class="p-3">{item.nilaiIndeks || '-'}</td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </div>
              </Show>
            </Show>
          </Show>
        </Show>

        {/* PRINTABLE OVERLAY MODALS */}
        <Show when={showPrintUjian()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:z-0">
            <div class="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 flex flex-col gap-4 print:shadow-none print:p-0 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2 print:hidden">
                <h3 class="font-bold text-secondary-800 dark:text-white">Print Preview - Kartu Ujian</h3>
                <button
                  onClick={() => setShowPrintUjian(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ×
                </button>
              </div>

              <div class="flex flex-col gap-4 text-secondary-800" id="print-area-ujian">
                <div class="flex flex-col gap-1">
                  <KopSurat kop={kop() ?? KOPI_FALLBACK} />
                  <h3 class="mt-3 text-center text-base font-bold text-secondary-600 uppercase tracking-widest">
                    KARTU UJIAN MAHASISWA (UTS/UAS)
                  </h3>
                  <p class="text-center text-caption text-secondary-400 dark:text-secondary-300">
                    Periode Akademik: {periodeNama()}
                  </p>
                </div>

                <div class="grid grid-cols-2 gap-4 text-caption font-semibold text-secondary-600 mb-2">
                  <div>
                    <p>
                      NIM:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{mhsProfile()?.nim || 'N/A'}</span>
                    </p>
                    <p>
                      Nama:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{mhsProfile()?.nama || 'N/A'}</span>
                    </p>
                    <p>
                      Program Studi:{' '}
                      <span class="font-bold dark:text-white">
                        {mhsProfile()?.programStudi?.nama || mhsProfile()?.programStudiId || 'N/A'}
                      </span>
                    </p>
                  </div>
                  <div class="text-right">
                    <p>
                      Semester: <span class="font-bold text-action dark:text-white">{khsData()?.semester ?? '-'}</span>
                    </p>
                    <p>
                      Bimbingan PA:{' '}
                      <span
                        class={`font-bold ${eligibilityData()?.bimbingan?.eligible ? 'text-action' : 'text-rose-600'}`}
                      >
                        {eligibilityData()?.bimbingan?.eligible ? 'TERPENUHI' : 'BELUM TERPENUHI'}
                      </span>
                    </p>
                  </div>
                </div>

                <table class="w-full text-left text-caption border border-secondary-200 border-collapse dark:border-secondary-700">
                  <thead>
                    <tr class="bg-secondary-50 text-secondary-500 dark:text-secondary-200 font-bold uppercase border-b border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700">
                      <th class="p-2 border-r">Kode</th>
                      <th class="p-2 border-r">Mata Kuliah</th>
                      <th class="p-2 border-r text-center">Kehadiran</th>
                      <th class="p-2 text-center">Status Kelayakan</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-200 font-medium text-secondary-700 dark:text-secondary-200">
                    <For
                      each={eligibilityData()?.classes}
                      fallback={
                        <tr>
                          <td colspan="4" class="p-4 text-center text-secondary-400 dark:text-secondary-300 italic">
                            Memuat data kelayakan ujian...
                          </td>
                        </tr>
                      }
                    >
                      {(c) => (
                        <tr>
                          <td class="p-2 border-r">{c.mataKuliahKode}</td>
                          <td class="p-2 border-r font-bold text-secondary-800 dark:text-white">
                            {c.mataKuliahNama} ({c.namaKelas})
                          </td>
                          <td class="p-2 border-r text-center">
                            {c.attendanceRate}% ({c.presentMeetings}/{c.totalMeetings})
                          </td>
                          <td class="p-2 text-center">
                            <span
                              class={`px-2 py-0.5 rounded text-fine font-bold ${
                                c.eligible
                                  ? 'bg-action-50 text-action border border-action-100'
                                  : 'bg-rose-50 text-rose-600 border border-rose-100'
                              }`}
                            >
                              {c.eligible ? 'LAYAK' : 'TIDAK LAYAK'}
                            </span>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end gap-3 mt-4 border-t pt-4 print:hidden">
                <button
                  onClick={() => setShowPrintUjian(false)}
                  class="px-4 py-2 border rounded-xl text-caption font-bold text-secondary-600 hover:bg-secondary-50 active:scale-95 transition-all"
                >
                  Tutup
                </button>
                <button
                  onClick={() => window.print()}
                  class="px-4 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  Cetak Sekarang
                </button>
              </div>
            </div>
          </div>
        </Show>

        <Show when={showPrintKhs()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:z-0">
            <div class="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 flex flex-col gap-4 print:shadow-none print:p-0 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2 print:hidden">
                <h3 class="font-bold text-secondary-800 dark:text-white">Print Preview - KHS</h3>
                <button
                  onClick={() => setShowPrintKhs(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ×
                </button>
              </div>

              <div class="flex flex-col gap-4 text-secondary-800" id="print-area-khs">
                <div class="flex flex-col gap-1">
                  <KopSurat kop={kop() ?? KOPI_FALLBACK} />
                  <h3 class="mt-3 text-center text-base font-bold text-secondary-600 uppercase tracking-widest">
                    KARTU HASIL STUDI (KHS) SEMESTER
                  </h3>
                  <p class="text-center text-caption text-secondary-400 dark:text-secondary-300">
                    Periode Akademik: {periodeNama()}
                  </p>
                </div>

                <div class="grid grid-cols-2 gap-4 text-caption font-semibold text-secondary-600 mb-2">
                  <div>
                    <p>
                      NIM:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{mhsProfile()?.nim || 'N/A'}</span>
                    </p>
                    <p>
                      Nama: <span class="font-bold dark:text-white">{mhsProfile()?.nama || 'N/A'}</span>
                    </p>
                    <p>
                      Program Studi:{' '}
                      <span class="font-bold dark:text-white">
                        {mhsProfile()?.programStudi?.nama || mhsProfile()?.programStudiId || 'N/A'}
                      </span>
                    </p>
                  </div>
                  <div class="text-right">
                    <p>
                      Semester: <span class="font-bold text-action dark:text-white">{khsData()?.semester ?? '-'}</span>
                    </p>
                    <p>
                      IP Semester:{' '}
                      <span class="font-bold text-action dark:text-white">
                        {Number(khsData()?.summary?.ipSemester ?? 0).toFixed(2)}
                      </span>
                    </p>
                    <p>
                      IP Kumulatif:{' '}
                      <span class="font-bold text-action dark:text-white">
                        {Number(khsData()?.summary?.ipk ?? 0).toFixed(2)}
                      </span>
                    </p>
                    <p>
                      SKS Terkontrak: <span class="font-bold dark:text-white">{khsData()?.summary?.totalSks} SKS</span>
                    </p>
                    <p>
                      Nilai Sikap: <span class="font-bold dark:text-white">{khsData()?.nilaiSikap?.narasi || '-'}</span>
                    </p>
                  </div>
                </div>

                <table class="w-full text-left text-caption border border-secondary-200 border-collapse dark:border-secondary-700">
                  <thead>
                    <tr class="bg-secondary-50 text-secondary-500 dark:text-secondary-200 font-bold uppercase border-b border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700">
                      <th class="p-2 border-r">Kode MK</th>
                      <th class="p-2 border-r">Nama Mata Kuliah</th>
                      <th class="p-2 border-r text-center">SKS</th>
                      <th class="p-2 border-r text-center">Nilai Angka</th>
                      <th class="p-2 border-r text-center">Nilai Huruf</th>
                      <th class="p-2 text-center">Nilai Indeks</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-200 font-medium text-secondary-700 dark:text-secondary-200">
                    <For each={khsData()?.krsList}>
                      {(item) => (
                        <tr>
                          <td class="p-2 border-r">{item.mataKuliah?.kode}</td>
                          <td class="p-2 border-r font-bold text-secondary-800 dark:text-white">
                            {item.mataKuliah?.nama}
                          </td>
                          <td class="p-2 border-r text-center">{item.mataKuliah?.sksTotal}</td>
                          <td class="p-2 border-r text-center">{item.nilaiAngka || '-'}</td>
                          <td class="p-2 border-r text-center">{item.nilaiHuruf || '-'}</td>
                          <td class="p-2 text-center">{item.nilaiIndeks || '-'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end gap-3 mt-4 border-t pt-4 print:hidden">
                <button
                  onClick={() => setShowPrintKhs(false)}
                  class="px-4 py-2 border rounded-xl text-caption font-bold text-secondary-600 hover:bg-secondary-50 active:scale-95 transition-all"
                >
                  Tutup
                </button>
                <button
                  onClick={() => window.print()}
                  class="px-4 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  Cetak Sekarang
                </button>
              </div>
            </div>
          </div>
        </Show>

        <Show when={showPrintTranskrip()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:z-0">
            <div class="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 flex flex-col gap-4 print:shadow-none print:p-0 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2 print:hidden">
                <h3 class="font-bold text-secondary-800 dark:text-white">Print Preview - Transkrip Akademik</h3>
                <button
                  onClick={() => setShowPrintTranskrip(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ×
                </button>
              </div>

              <div class="flex flex-col gap-4 text-secondary-800" id="print-area-transkrip">
                <div class="flex flex-col gap-1">
                  <KopSurat kop={kop() ?? KOPI_FALLBACK} />
                  <h3 class="mt-3 text-center text-base font-bold text-secondary-600 uppercase tracking-widest">
                    TRANSKRIP NILAI AKADEMIK KUMULATIF
                  </h3>
                </div>

                <div class="grid grid-cols-2 gap-4 text-caption font-semibold text-secondary-600 mb-2">
                  <div>
                    <p>
                      NIM:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{mhsProfile()?.nim || 'N/A'}</span>
                    </p>
                    <p>
                      Nama:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{mhsProfile()?.nama || 'N/A'}</span>
                    </p>
                    <p>
                      Program Studi:{' '}
                      <span class="font-bold dark:text-white">
                        {mhsProfile()?.programStudi?.nama || mhsProfile()?.programStudiId || 'N/A'}
                      </span>
                    </p>
                  </div>
                  <div class="text-right">
                    <p>
                      Semester Terakhir:{' '}
                      <span class="font-bold text-action dark:text-white">{khsData()?.semester ?? '-'}</span>
                    </p>
                    <p>
                      IPK Kumulatif:{' '}
                      <span class="font-bold text-action dark:text-white">
                        {Number(transkripData()?.ipk ?? 0).toFixed(2)}
                      </span>
                    </p>
                    <p>
                      Total SKS Lulus:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {transkripData()?.totalSksLulus} SKS
                      </span>
                    </p>
                  </div>
                </div>

                <table class="w-full text-left text-caption border border-secondary-200 border-collapse dark:border-secondary-700">
                  <thead>
                    <tr class="bg-secondary-50 text-secondary-500 dark:text-secondary-200 font-bold uppercase border-b border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700">
                      <th class="p-2 border-r">Semester</th>
                      <th class="p-2 border-r">Kode MK</th>
                      <th class="p-2 border-r">Nama Mata Kuliah</th>
                      <th class="p-2 border-r text-center">SKS</th>
                      <th class="p-2 border-r text-center">Nilai Angka</th>
                      <th class="p-2 border-r text-center">Nilai Huruf</th>
                      <th class="p-2 text-center">Nilai Indeks</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-200 font-medium text-secondary-700 dark:text-secondary-200">
                    <For each={transkripData()?.transkripList}>
                      {(item) => (
                        <tr>
                          <td class="p-2 border-r">{item.semester ?? item.periodeId}</td>
                          <td class="p-2 border-r">{item.mataKuliah?.kode}</td>
                          <td class="p-2 border-r font-bold text-secondary-800 dark:text-white">
                            {item.mataKuliah?.nama}
                          </td>
                          <td class="p-2 border-r text-center">{item.mataKuliah?.sksTotal}</td>
                          <td class="p-2 border-r text-center">{item.nilaiAngka || '-'}</td>
                          <td class="p-2 border-r text-center">{item.nilaiHuruf || '-'}</td>
                          <td class="p-2 text-center">{item.nilaiIndeks || '-'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end gap-3 mt-4 border-t pt-4 print:hidden">
                <button
                  onClick={() => setShowPrintTranskrip(false)}
                  class="px-4 py-2 border rounded-xl text-caption font-bold text-secondary-600 hover:bg-secondary-50 active:scale-95 transition-all"
                >
                  Tutup
                </button>
                <button
                  onClick={() => window.print()}
                  class="px-4 py-2 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  Cetak Sekarang
                </button>
              </div>
            </div>
          </div>
        </Show>
        {/* --- ADMIN REKAP & KONVERSI MASSAL MODAL --- */}
        <Show when={showBulkRekap()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-3xl p-6 flex flex-col gap-4 dark:bg-secondary-900 max-h-[90vh] overflow-y-auto">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">Rekap & Konversi Massal Nilai</h3>
                <button
                  onClick={() => setShowBulkRekap(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ×
                </button>
              </div>

              <div class="flex flex-wrap items-end gap-3">
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700 dark:text-secondary-200">Skala Tujuan</label>
                  <select
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                    value={String(bulkTargetMax())}
                    onChange={(e) => {
                      const target = Number(e.currentTarget.value);
                      setBulkTargetMax(target);
                      void loadBulkRekap(target);
                    }}
                  >
                    <option value="100">0 - 100</option>
                    <option value="10">0.00 - 10.00</option>
                  </select>
                </div>
                <Show when={bulkRekap()}>
                  <div class="text-caption text-secondary-600 dark:text-secondary-300">
                    Rentang saat ini: <b>{bulkRekap()?.currentEnvelope.min}</b> -{' '}
                    <b>{bulkRekap()?.currentEnvelope.max}</b> · Nilai mahasiswa di luar rentang target:{' '}
                    <b class={bulkRekap()?.jumlahNilaiDiLuarRentang ? 'text-rose-600' : 'text-emerald-600'}>
                      {bulkRekap()?.jumlahNilaiDiLuarRentang}
                    </b>
                  </div>
                </Show>
                <Button variant="secondary" size="sm" onClick={() => loadBulkRekap(bulkTargetMax())}>
                  Muat Ulang Rekap
                </Button>
              </div>

              <div class="overflow-x-auto">
                <table class="w-full text-left text-caption border-collapse">
                  <thead>
                    <tr class="border-b border-secondary-100 text-secondary-400 uppercase tracking-wider font-bold dark:border-secondary-800">
                      <th class="p-2">Huruf</th>
                      <th class="p-2">Indeks</th>
                      <th class="p-2">Min (usulan)</th>
                      <th class="p-2">Max (usulan)</th>
                      <th class="p-2">Predikat</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-50 dark:divide-secondary-800">
                    <For each={bulkRows()}>
                      {(row) => (
                        <tr>
                          <td class="p-2 font-bold text-action">{row.nilaiHuruf}</td>
                          <td class="p-2">
                            <input
                              type="number"
                              step="0.01"
                              class="w-24 border border-secondary-200 rounded-lg px-2 py-1 dark:border-secondary-700 dark:bg-secondary-800 dark:text-white"
                              value={row.bobotIndeks}
                              onInput={(e) => updateBulkRow(row.id, 'bobotIndeks', e.currentTarget.value)}
                            />
                          </td>
                          <td class="p-2">
                            <input
                              type="number"
                              step="0.01"
                              class="w-24 border border-secondary-200 rounded-lg px-2 py-1 dark:border-secondary-700 dark:bg-secondary-800 dark:text-white"
                              value={row.nilaiMin}
                              onInput={(e) => updateBulkRow(row.id, 'nilaiMin', e.currentTarget.value)}
                            />
                          </td>
                          <td class="p-2">
                            <input
                              type="number"
                              step="0.01"
                              class="w-24 border border-secondary-200 rounded-lg px-2 py-1 dark:border-secondary-700 dark:bg-secondary-800 dark:text-white"
                              value={row.nilaiMax}
                              onInput={(e) => updateBulkRow(row.id, 'nilaiMax', e.currentTarget.value)}
                            />
                          </td>
                          <td class="p-2">{row.predikat}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end gap-3 border-t pt-3">
                <Button variant="secondary" onClick={() => setShowBulkRekap(false)}>
                  Batal
                </Button>
                <Button onClick={handleBulkConfirm} disabled={bulkLoading() || bulkRows().length === 0}>
                  {bulkLoading() ? 'Memproses...' : 'Konfirmasi Massal'}
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- ADMIN KONVERSI NILAI MODAL --- */}
        <Show when={showKonversiModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                  {konversiId() ? 'Edit Aturan Konversi Nilai' : 'Tambah Aturan Konversi Nilai'}
                </h3>
                <button
                  onClick={() => setShowKonversiModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSaveKonversi} class="flex flex-col gap-4">
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">
                    Program Studi (Pilih jika aturan khusus prodi)
                  </label>
                  <select
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 bg-white font-medium dark:border-secondary-700 dark:text-white dark:bg-secondary-900"
                    value={konversiProdiId()}
                    onChange={(e) => setKonversiProdiId(e.currentTarget.value)}
                  >
                    <option value="">-- Aturan Global (Semua Prodi) --</option>
                    <For each={prodis()}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                  </select>
                </div>

                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nilai Huruf</label>
                  <input
                    type="text"
                    placeholder="Contoh: A, B+, C"
                    value={nilaiHuruf()}
                    onInput={(e) => setNilaiHuruf(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>

                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nilai Indeks (Bobot)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.00"
                    max="4.00"
                    placeholder="Contoh: 4.00"
                    value={nilaiIndeks()}
                    onInput={(e) => setNilaiIndeks(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>

                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nilai Minimum Angka</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.00"
                    max="100.00"
                    placeholder="Contoh: 80.00"
                    value={nilaiMin()}
                    onInput={(e) => setNilaiMin(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>

                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nilai Maksimum Angka</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.00"
                    max="100.00"
                    placeholder="Contoh: 100.00"
                    value={nilaiMax()}
                    onInput={(e) => setNilaiMax(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>

                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Predikat</label>
                  <input
                    type="text"
                    placeholder="Contoh: Istimewa, Amat Baik"
                    value={predikat()}
                    onInput={(e) => setPredikat(e.currentTarget.value)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  class="w-full py-2.5 bg-action text-white font-bold rounded-xl text-caption hover:bg-action-dark active:scale-95 transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  Simpan Aturan Konversi
                </button>
              </form>
            </div>
          </div>
        </Show>

        {/* Modal Rincian Nilai per Komponen (Mahasiswa) */}
        <Modal
          show={showRincianModal()}
          onClose={() => setShowRincianModal(false)}
          title={`Rincian Nilai — ${rincianTarget()?.namaMk || ''}`}
          maxWidth="lg"
        >
          <Show when={rincianData.loading}>
            <div class="text-center py-8 text-secondary-400 dark:text-secondary-300">Memuat rincian nilai...</div>
          </Show>

          <Show when={!rincianData.loading && rincianData()}>
            {(data) => (
              <div class="flex flex-col gap-4">
                <Show when={data().isReleased === false}>
                  <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/50 dark:text-amber-300 text-xs flex items-center gap-2">
                    <span class="font-bold">Perhatian:</span>
                    <span>Nilai kelas ini masih berstatus DRAFT dan belum dirilis resmi oleh Dosen Pengampu.</span>
                  </div>
                </Show>

                <div class="grid grid-cols-3 gap-3">
                  <div class="bg-secondary-50 dark:bg-secondary-800/60 rounded-xl p-3 text-center">
                    <span class="block text-fine uppercase font-bold text-secondary-400">Nilai Angka</span>
                    <span class="text-xl font-bold text-secondary-800 dark:text-white">{data().nilaiAngka ?? '-'}</span>
                  </div>
                  <div class="bg-secondary-50 dark:bg-secondary-800/60 rounded-xl p-3 text-center">
                    <span class="block text-fine uppercase font-bold text-secondary-400">Huruf</span>
                    <span class="text-xl font-bold text-action">{data().nilaiHuruf ?? '-'}</span>
                  </div>
                  <div class="bg-secondary-50 dark:bg-secondary-800/60 rounded-xl p-3 text-center">
                    <span class="block text-fine uppercase font-bold text-secondary-400">Indeks</span>
                    <span class="text-xl font-bold text-secondary-800 dark:text-white">
                      {data().nilaiIndeks ?? '-'}
                    </span>
                  </div>
                </div>

                <table class="w-full text-left text-caption border-collapse">
                  <thead>
                    <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 dark:text-secondary-200 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800">
                      <th class="p-3">Komponen Penilaian</th>
                      <th class="p-3 text-center">Bobot</th>
                      <th class="p-3 text-center">Nilai</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
                    <For
                      each={data().komponen}
                      fallback={
                        <tr>
                          <td colspan="3" class="p-4 text-center text-secondary-400 italic">
                            Belum ada komponen penilaian.
                          </td>
                        </tr>
                      }
                    >
                      {(k) => (
                        <tr class="hover:bg-secondary-50/20 dark:hover:bg-secondary-800/20">
                          <td class="p-3 font-bold text-secondary-800 dark:text-white">
                            {k.nama}
                            <Show when={k.metodeAgregasi === 'TERTINGGI'}>
                              <span class="ml-2 px-2 py-0.5 rounded-full bg-action-50 text-action border border-action-200 text-[10px] font-semibold align-middle dark:bg-action-ondark/20 dark:text-action-ondark dark:border-action-ondark/30">
                                Nilai Tertinggi
                              </span>
                            </Show>
                          </td>
                          <td class="p-3 text-center">{k.bobot}%</td>
                          <td class="p-3 text-center">{k.nilai !== null ? k.nilai.toFixed(2) : '-'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>

                <p class="text-fine text-secondary-400 dark:text-secondary-300">
                  Nilai akhir dihitung otomatis dari komponen penilaian di atas.
                </p>
              </div>
            )}
          </Show>

          <Show when={!rincianData.loading && !rincianData()}>
            <div class="text-center py-8 text-secondary-400 dark:text-secondary-300">Rincian nilai tidak tersedia.</div>
          </Show>
        </Modal>

        {/* Modal Komparasi Riwayat Nilai MK Mengulang */}
        <Modal
          show={showRiwayatModal()}
          onClose={() => setShowRiwayatModal(false)}
          title={`Riwayat Nilai: ${riwayatTarget()?.mataKuliahNama || 'Mata Kuliah'}`}
        >
          <div class="flex flex-col gap-4">
            <p class="text-caption text-secondary-500 dark:text-secondary-300">
              Berikut adalah daftar seluruh semester perkuliahan di mana mahasiswa mengambil mata kuliah ini. Pilih
              salah satu attempt untuk dijadikan nilai resmi yang dihitung ke IPK Kumulatif.
            </p>

            <Show when={riwayatLoading()}>
              <div class="py-12 flex justify-center items-center text-action">
                <span class="animate-spin text-2xl">⏳</span>
                <span class="ml-2 font-medium text-caption">Memuat riwayat nilai...</span>
              </div>
            </Show>

            <Show when={!riwayatLoading() && riwayatData()}>
              <div class="border border-secondary-100 rounded-xl overflow-hidden dark:border-secondary-800">
                <table class="w-full text-left text-caption border-collapse">
                  <thead>
                    <tr class="bg-secondary-50 dark:bg-secondary-800 text-secondary-500 dark:text-secondary-200 font-bold uppercase text-[11px] tracking-wider border-b border-secondary-100 dark:border-secondary-700">
                      <th class="p-3">Periode / Semester</th>
                      <th class="p-3">Kelas</th>
                      <th class="p-3 text-center">Angka</th>
                      <th class="p-3 text-center">Huruf</th>
                      <th class="p-3 text-center">Indeks</th>
                      <th class="p-3 text-center">Status IPK</th>
                      <Show when={role() !== 'mahasiswa'}>
                        <th class="p-3 text-center">Aksi</th>
                      </Show>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800 text-secondary-700 dark:text-secondary-200">
                    <For
                      each={riwayatData()?.attempts}
                      fallback={
                        <tr>
                          <td colspan="7" class="p-4 text-center text-secondary-400 italic">
                            Tidak ada riwayat nilai ditemukan.
                          </td>
                        </tr>
                      }
                    >
                      {(att) => (
                        <tr
                          class={`hover:bg-secondary-50/40 dark:hover:bg-secondary-800/40 ${att.useInGpa ? 'bg-green-50/30 dark:bg-green-950/20' : ''}`}
                        >
                          <td class="p-3 font-semibold text-secondary-800 dark:text-white">{att.periodeId}</td>
                          <td class="p-3">{att.namaKelas}</td>
                          <td class="p-3 text-center">{att.nilaiAngka ?? '-'}</td>
                          <td class="p-3 text-center">
                            <span class="font-bold text-action">{att.nilaiHuruf ?? '-'}</span>
                          </td>
                          <td class="p-3 text-center font-bold text-secondary-800 dark:text-white">
                            {att.nilaiIndeks ?? '-'}
                          </td>
                          <td class="p-3 text-center">
                            <Show
                              when={att.useInGpa}
                              fallback={
                                <span class="px-2 py-0.5 rounded text-fine text-secondary-400 dark:text-secondary-500">
                                  Diabaikan
                                </span>
                              }
                            >
                              <span class="px-2 py-0.5 rounded-full text-fine font-bold bg-green-50 text-green-700 border border-green-200 dark:bg-green-950/40 dark:text-green-300 dark:border-green-800/50">
                                Aktif di IPK
                              </span>
                            </Show>
                          </td>
                          <Show when={role() !== 'mahasiswa'}>
                            <td class="p-3 text-center">
                              <Show
                                when={!att.useInGpa}
                                fallback={<span class="text-fine text-green-600 font-bold">✓ Terpilih</span>}
                              >
                                <button
                                  type="button"
                                  onClick={() => void pilihNilai(att.id)}
                                  class="px-2.5 py-1 bg-action text-white font-bold rounded-lg text-fine hover:bg-action-dark active:scale-95 transition-all shadow-sm"
                                >
                                  Gunakan Nilai Ini
                                </button>
                              </Show>
                            </td>
                          </Show>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </Show>
          </div>
        </Modal>

        <LegacyNilaiImportModal
          show={showLegacyImport()}
          onClose={() => setShowLegacyImport(false)}
          onSuccess={() => {
            toast.showToast('Nilai legacy berhasil diimpor.', 'success');
          }}
        />
      </div>
    </MainLayout>
  );
}
