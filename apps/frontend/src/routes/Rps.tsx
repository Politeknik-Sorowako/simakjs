import { A, useSearchParams } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { MarkdownViewer } from '../components/ui/MarkdownViewer';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { RichMarkdownEditor } from '../components/ui/RichMarkdownEditor';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { useAuth } from '../contexts/AuthContext';
import { cpmkController } from '../controllers/cpmkController';
import { dosenPengajarController } from '../controllers/dosenPengajarController';
import { kelasKuliahController } from '../controllers/kelasKuliahController';
import { kurikulumController } from '../controllers/kurikulumController';
import { mataKuliahController } from '../controllers/mataKuliahController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';
import { RencanaEvaluasi, RpsSource, RpsTopik, rpsController } from '../controllers/rpsController';
import { subCpmkController } from '../controllers/subCpmkController';
import { usePagination } from '../hooks/usePagination';
import { parseObeBulkInput } from '../utils/obe-bulk';

export default function Rps() {
  const auth = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { page, limit, setPage, setLimit } = usePagination();

  // Dropdown options
  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 100));
  const [allPeriodes] = createResource(async () => {
    try {
      const res = await periodeAkademikController.getAll(undefined, 1, 100);
      return res.data;
    } catch {
      return [];
    }
  });

  // Cascading selections
  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  const [selectedProdi, setSelectedProdi] = createSignal<number | undefined>(undefined);
  const [selectedKurikulum, setSelectedKurikulum] = createSignal<number | undefined>(undefined);
  const [selectedMk, setSelectedMk] = createSignal<number>(0);

  // Quick-picker portfolio for teaching lecturers/instructors (cross-prodi & cross-periode)
  const isTeachingRole = () => auth.hasRole(['dosen', 'instruktur']);
  const [myTeachingCatalog] = createResource(
    () => (isTeachingRole() ? 'mine' : null),
    async () => {
      try {
        return await dosenPengajarController.getMyCourses({ scope: 'mine' });
      } catch {
        return null;
      }
    },
  );

  // Fallback MK detail lookup when selected directly via URL or Quick-Picker without Kurikulum dropdown
  const [directMkDetail] = createResource(
    () => (selectedMk() > 0 ? selectedMk() : null),
    async (mkId) => {
      if (!mkId) return null;
      try {
        return await mataKuliahController.getById(mkId);
      } catch {
        return null;
      }
    },
  );

  // Auto-select period: URL params take priority, otherwise use active period
  let didAutoOpenCopy = false;
  createEffect(() => {
    const periodes = allPeriodes();
    if (!periodes || periodes.length === 0) return;

    const urlMkId = searchParams.mataKuliahId ? parseInt(String(searchParams.mataKuliahId), 10) : undefined;
    const urlPeriodeId = searchParams.periodeId ? String(searchParams.periodeId) : undefined;

    if (urlMkId && urlPeriodeId) {
      // URL params take priority (from /kelas-kuliah or /mata-kuliah-diampu RPS button)
      setSelectedMk(urlMkId);
      setSelectedPeriode(urlPeriodeId);
      if (searchParams.openCopy === '1' && !didAutoOpenCopy) {
        didAutoOpenCopy = true;
        queueMicrotask(() => openCopyModal());
      }
    } else if (!selectedPeriode()) {
      // If no period selected yet, default to active
      const active = periodes.find((p) => p.aktif);
      setSelectedPeriode(active?.id || periodes[0].id);
    }
  });

  // Filtered dropdowns
  const [kurikulums] = createResource(
    () => selectedProdi(),
    (prodiId) => kurikulumController.getAll('', 1, 100, prodiId),
  );

  const [matkuls] = createResource(
    () => selectedKurikulum(),
    (kurId) => kurikulumController.getById(kurId),
  );

  // Load MK options from the selected curriculum
  const mkOptions = () => matkuls()?.kurikulumMataKuliah || [];

  const selectedMkLabel = () => {
    const mkId = selectedMk();
    if (!mkId) return '';
    const kmk = mkOptions().find((k) => k.mataKuliahId === mkId);
    if (kmk?.mataKuliah) {
      return `${kmk.mataKuliah.kode} - ${kmk.mataKuliah.nama}`;
    }
    const direct = directMkDetail();
    if (direct && direct.id === mkId) {
      const prodiPrefix = direct.programStudi?.nama ? ` (${direct.programStudi.nama})` : '';
      return `${direct.kode} - ${direct.nama}${prodiPrefix}`;
    }
    return `MK #${mkId}`;
  };

  // RPS Data
  const [rpsRes, { refetch: refetchRps }] = createResource(
    () => ({ mkId: selectedMk(), periodeId: selectedPeriode() }),
    ({ mkId, periodeId }) => {
      if (!mkId || !periodeId) return Promise.resolve(null);
      return rpsController.getRps(mkId, periodeId);
    },
  );
  const rps = () => rpsRes()?.rps ?? null;
  // Mode baca-saja: staf non-pengampu tetap dapat membaca RPS tetapi tidak mengubah.
  const canEdit = () => rpsRes()?.canEdit === true;

  // Sorting state for topik table
  const [sortBy, setSortBy] = createSignal('pertemuanKe');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('asc');
  const toggleSort = (field: string) => {
    if (sortBy() === field) setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };
  const sortedData = () => {
    const data = rps()?.topik || [];
    return [...data].sort((a, b) => {
      const aVal = (a as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const bVal = (b as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const cmp = String(aVal).localeCompare(String(bVal), 'id');
      return sortOrder() === 'asc' ? cmp : -cmp;
    });
  };
  const paginatedData = () => {
    const all = sortedData();
    const start = (page() - 1) * limit();
    return all.slice(start, start + limit());
  };
  const totalPages = () => Math.ceil((rps()?.topik?.length || 0) / limit());

  // Rencana Evaluasi
  const [rencanaEvals, { refetch: refetchEvals }] = createResource(
    () => selectedMk(),
    (mkId) => {
      if (!mkId) return Promise.resolve([]);
      return rpsController.getRencanaEvaluasi(mkId);
    },
  );

  // Daftar Kelas untuk MK ini
  const [classes, { refetch: refetchClasses }] = createResource(
    () => ({ mkId: selectedMk(), periodeId: selectedPeriode() }),
    ({ mkId, periodeId }) => {
      if (!mkId || !periodeId) return Promise.resolve([]);
      return kelasKuliahController.getByMk(mkId, periodeId);
    },
  );

  // Form signal for Topik
  const [showTopikModal, setShowTopikModal] = createSignal(false);
  const [editTopikId, setEditTopikId] = createSignal<number | null>(null);
  const [pertemuanKe, setPertemuanKe] = createSignal(1);
  const [topikText, setTopikText] = createSignal('');
  const [subTopik, setSubTopik] = createSignal('');
  const [metode, setMetode] = createSignal('');
  const [subCpmkSelections, setSubCpmkSelections] = createSignal<number[]>([]);
  const [directCpmkSelections, setDirectCpmkSelections] = createSignal<number[]>([]);
  const [showDirectCpmk, setShowDirectCpmk] = createSignal(false);
  const [errorMsg, setErrorMsg] = createSignal('');

  const [cpmkOptions, { refetch: refetchCpmkOptions }] = createResource(
    () => selectedMk(),
    async (mkId) => (mkId ? cpmkController.getByMataKuliah(mkId) : []),
  );

  // Inline create CPMK / Sub-CPMK di dalam modal Topik Pertemuan
  const [showInlineCpmkForm, setShowInlineCpmkForm] = createSignal(false);
  const [inlineCpmkDeskripsi, setInlineCpmkDeskripsi] = createSignal('');
  const [inlineCpmkKode, setInlineCpmkKode] = createSignal('');
  const [inlineCpmkError, setInlineCpmkError] = createSignal('');
  const [inlineCpmkSaving, setInlineCpmkSaving] = createSignal(false);

  const [inlineSubParentId, setInlineSubParentId] = createSignal<number | null>(null);
  const [inlineSubDeskripsi, setInlineSubDeskripsi] = createSignal('');
  const [inlineSubKode, setInlineSubKode] = createSignal('');
  const [inlineSubError, setInlineSubError] = createSignal('');
  const [inlineSubSaving, setInlineSubSaving] = createSignal(false);

  const [showBulkForm, setShowBulkForm] = createSignal(false);
  const [bulkText, setBulkText] = createSignal('');
  const [bulkError, setBulkError] = createSignal('');
  const [bulkResult, setBulkResult] = createSignal('');
  const [bulkSaving, setBulkSaving] = createSignal(false);

  const resetInlineCpmkForm = () => {
    setInlineCpmkDeskripsi('');
    setInlineCpmkKode('');
    setInlineCpmkError('');
  };

  const resetInlineSubForm = () => {
    setInlineSubDeskripsi('');
    setInlineSubKode('');
    setInlineSubError('');
  };

  const resetInlineForms = () => {
    setShowInlineCpmkForm(false);
    resetInlineCpmkForm();
    setInlineSubParentId(null);
    resetInlineSubForm();
    setShowBulkForm(false);
    setBulkText('');
    setBulkError('');
    setBulkResult('');
  };

  const toggleSubCpmk = (subCpmkId: number) => {
    const list = subCpmkSelections();
    if (list.includes(subCpmkId)) {
      setSubCpmkSelections(list.filter((id) => id !== subCpmkId));
    } else {
      setSubCpmkSelections([...list, subCpmkId]);
    }
  };

  const toggleDirectCpmk = (cpmkId: number) => {
    const list = directCpmkSelections();
    if (list.includes(cpmkId)) {
      setDirectCpmkSelections(list.filter((id) => id !== cpmkId));
    } else {
      setDirectCpmkSelections([...list, cpmkId]);
    }
  };

  const derivedParentCpmks = () => {
    const selected = new Set(subCpmkSelections());
    return (cpmkOptions() ?? []).filter((c) => (c.subCpmk ?? []).some((s) => selected.has(s.id)));
  };

  const directCpmkOptions = () => {
    const derived = new Set(derivedParentCpmks().map((c) => c.id));
    return (cpmkOptions() ?? []).filter((c) => !derived.has(c.id));
  };

  const handleCreateInlineCpmk = async () => {
    setInlineCpmkError('');
    const deskripsi = inlineCpmkDeskripsi().trim();
    if (!deskripsi) {
      setInlineCpmkError('Deskripsi CPMK wajib diisi.');
      return;
    }
    setInlineCpmkSaving(true);
    try {
      const created = await cpmkController.create({
        mataKuliahId: selectedMk(),
        kode: inlineCpmkKode().trim(),
        deskripsi,
      });
      await refetchCpmkOptions();
      resetInlineCpmkForm();
      setShowInlineCpmkForm(false);
      // Langsung buka form Sub-CPMK untuk CPMK baru agar alur tetap satu arah.
      setInlineSubParentId(created.id);
      resetInlineSubForm();
    } catch (e: unknown) {
      setInlineCpmkError(e instanceof Error ? e.message : 'Gagal menambah CPMK');
    } finally {
      setInlineCpmkSaving(false);
    }
  };

  const openInlineSubForm = (cpmkId: number) => {
    setInlineSubParentId(cpmkId);
    resetInlineSubForm();
  };

  const handleCreateInlineSubCpmk = async () => {
    const parentId = inlineSubParentId();
    if (!parentId) return;
    setInlineSubError('');
    const deskripsi = inlineSubDeskripsi().trim();
    if (!deskripsi) {
      setInlineSubError('Deskripsi Sub-CPMK wajib diisi.');
      return;
    }
    setInlineSubSaving(true);
    try {
      const created = await subCpmkController.create({
        cpmkId: parentId,
        kode: inlineSubKode().trim(),
        deskripsi,
      });
      await refetchCpmkOptions();
      if (!subCpmkSelections().includes(created.id)) {
        setSubCpmkSelections([...subCpmkSelections(), created.id]);
      }
      setInlineSubParentId(null);
      resetInlineSubForm();
    } catch (e: unknown) {
      setInlineSubError(e instanceof Error ? e.message : 'Gagal menambah Sub-CPMK');
    } finally {
      setInlineSubSaving(false);
    }
  };

  const handleBulkCreate = async () => {
    setBulkError('');
    setBulkResult('');
    const parsed = parseObeBulkInput(bulkText());
    if (parsed.errors.length > 0) {
      setBulkError(parsed.errors.slice(0, 3).join(' '));
      if (parsed.items.length === 0) return;
    }
    if (parsed.items.length === 0) {
      setBulkError('Tidak ada data CPMK/Sub-CPMK untuk ditambahkan.');
      return;
    }

    setBulkSaving(true);
    let createdCpmk = 0;
    let createdSub = 0;
    const failures: string[] = [];
    const createdSubIds: number[] = [];
    try {
      for (const item of parsed.items) {
        try {
          const cpmk = await cpmkController.create({
            mataKuliahId: selectedMk(),
            kode: item.kode,
            deskripsi: item.deskripsi,
          });
          createdCpmk++;
          for (const sub of item.subs) {
            try {
              const created = await subCpmkController.create({
                cpmkId: cpmk.id,
                kode: sub.kode,
                deskripsi: sub.deskripsi,
              });
              createdSub++;
              createdSubIds.push(created.id);
            } catch (e: unknown) {
              failures.push(`Sub "${sub.deskripsi.slice(0, 30)}": ${e instanceof Error ? e.message : 'gagal'}`);
            }
          }
        } catch (e: unknown) {
          failures.push(`CPMK "${item.deskripsi.slice(0, 30)}": ${e instanceof Error ? e.message : 'gagal'}`);
        }
      }

      await refetchCpmkOptions();
      if (createdSubIds.length > 0) {
        setSubCpmkSelections([...new Set([...subCpmkSelections(), ...createdSubIds])]);
      }
      setBulkResult(`Berhasil menambah ${createdCpmk} CPMK dan ${createdSub} Sub-CPMK.`);
      if (failures.length > 0) {
        setBulkError(`${failures.length} item gagal: ${failures.slice(0, 3).join('; ')}`);
      } else {
        setBulkText('');
        setShowBulkForm(false);
      }
    } finally {
      setBulkSaving(false);
    }
  };

  // Form signal for RPS Header
  const [showRpsModal, setShowRpsModal] = createSignal(false);
  const [deskripsi, setDeskripsi] = createSignal('');
  const [cplProdi, setCplProdi] = createSignal('');

  // Copy RPS (lintas prodi & periode) state
  const [showCopyModal, setShowCopyModal] = createSignal(false);
  const [sourceSearch, setSourceSearch] = createSignal('');
  const [debouncedSourceSearch, setDebouncedSourceSearch] = createSignal('');
  const [sourceProdiId, setSourceProdiId] = createSignal<number | undefined>(undefined);
  const [sourcePeriode, setSourcePeriode] = createSignal('');
  const [selectedSource, setSelectedSource] = createSignal<RpsSource | null>(null);
  const [copyCpmk, setCopyCpmk] = createSignal(true);
  const [copyRencanaEvaluasi, setCopyRencanaEvaluasi] = createSignal(true);
  const [copyLoading, setCopyLoading] = createSignal(false);
  const [copyError, setCopyError] = createSignal('');
  let copySearchTimer: ReturnType<typeof setTimeout> | undefined;

  const [sources, { refetch: refetchSources }] = createResource(
    () => ({ search: debouncedSourceSearch(), prodiId: sourceProdiId(), periodeId: sourcePeriode() }),
    ({ search, prodiId, periodeId }) =>
      rpsController.getAvailableSources({
        search: search || undefined,
        prodiId,
        periodeId: periodeId || undefined,
      }),
  );

  const openCopyModal = () => {
    setShowCopyModal(true);
    setSelectedSource(null);
    setCopyError('');
    setCopyCpmk(true);
    setCopyRencanaEvaluasi(true);
    setSourceSearch('');
    setDebouncedSourceSearch('');
    setSourceProdiId(undefined);
    setSourcePeriode('');
    refetchSources();
  };

  onCleanup(() => clearTimeout(copySearchTimer));

  const handleCopyRps = async () => {
    if (!selectedSource() || !selectedPeriode() || !selectedMk()) return;
    setCopyLoading(true);
    setCopyError('');
    try {
      await rpsController.copyRps(selectedSource()!.id, selectedPeriode(), selectedMk(), {
        copyCpmk: copyCpmk(),
        copyRencanaEvaluasi: copyRencanaEvaluasi(),
      });
      setShowCopyModal(false);
      refetchRps();
      refetchEvals();
    } catch (e: unknown) {
      setCopyError(e instanceof Error ? e.message : 'Gagal menyalin RPS');
    } finally {
      setCopyLoading(false);
    }
  };

  const handleCreateRps = async () => {
    try {
      await rpsController.createRps({
        mataKuliahId: selectedMk(),
        periodeId: selectedPeriode(),
        deskripsi: '',
        cplProdi: '',
      });
      refetchRps();
    } catch (e: unknown) {
      alert((e as Error).message || 'Gagal membuat RPS');
    }
  };

  const handleSaveRpsHeader = async (e: Event) => {
    e.preventDefault();
    if (!rps()) return;
    try {
      await rpsController.updateRps(rps()!.id, { deskripsi: deskripsi(), cplProdi: cplProdi() });
      setShowRpsModal(false);
      refetchRps();
    } catch (e: unknown) {
      alert((e as Error).message || 'Gagal memperbarui RPS');
    }
  };

  const openEditRpsHeader = () => {
    if (!rps()) return;
    setDeskripsi(rps()!.deskripsi || '');
    setCplProdi(rps()!.cplProdi || '');
    setShowRpsModal(true);
  };

  // Topik handlers
  const openAddTopik = () => {
    setEditTopikId(null);
    setPertemuanKe((rps()?.topik?.length || 0) + 1);
    setTopikText('');
    setSubTopik('');
    setMetode('Ceramah & Diskusi');
    setSubCpmkSelections([]);
    setDirectCpmkSelections([]);
    setShowDirectCpmk(false);
    resetInlineForms();
    setErrorMsg('');
    setShowTopikModal(true);
  };

  const openEditTopik = (topik: RpsTopik) => {
    setEditTopikId(topik.id);
    setPertemuanKe(topik.pertemuanKe);
    setTopikText(topik.topik);
    setSubTopik(topik.subTopik || '');
    setMetode(topik.metode || '');

    const subMappings = topik.subCpmkMappings ?? [];
    const selectedSubIds =
      subMappings.length > 0 ? subMappings.map((m) => m.subCpmkId) : topik.subCpmkId ? [topik.subCpmkId] : [];
    setSubCpmkSelections(selectedSubIds);

    const derivedParentIds = new Set(
      subMappings.map((m) => m.subCpmk?.cpmkId).filter((id): id is number => typeof id === 'number'),
    );
    const cpmkMappings = topik.cpmkMappings ?? [];
    const directIds = cpmkMappings.filter((m) => !derivedParentIds.has(m.cpmkId)).map((m) => m.cpmkId);
    if (directIds.length === 0 && cpmkMappings.length === 0 && topik.cpmkId) {
      directIds.push(topik.cpmkId);
    }
    setDirectCpmkSelections(directIds);
    setShowDirectCpmk(directIds.length > 0);
    resetInlineForms();
    setErrorMsg('');
    setShowTopikModal(true);
  };

  const counterClass = (len: number, max: number) =>
    `text-fine font-semibold tabular-nums ${
      len > max ? 'text-danger-600 dark:text-danger-400' : 'text-secondary-400 dark:text-secondary-500'
    }`;

  const handleSaveTopik = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');
    const topik = topikText().trim();
    const metodeVal = metode().trim();
    if (!topik) {
      setErrorMsg('Topik Utama tidak boleh kosong.');
      return;
    }
    if (topik.length > 255) {
      setErrorMsg('Topik Utama terlalu panjang. Maksimal 255 karakter.');
      return;
    }
    if (metodeVal.length > 100) {
      setErrorMsg('Metode Pembelajaran terlalu panjang. Maksimal 100 karakter.');
      return;
    }
    try {
      const derivedIds = new Set(derivedParentCpmks().map((c) => c.id));
      const items = directCpmkSelections()
        .filter((id) => !derivedIds.has(id))
        .map((cpmkId) => ({ cpmkId, bobot: null }));
      const payload = {
        pertemuanKe: Number(pertemuanKe()),
        topik,
        subTopik: subTopik(),
        metode: metodeVal,
        subCpmkIds: subCpmkSelections(),
        cpmkItems: items,
      };
      if (editTopikId()) {
        await rpsController.updateTopik(editTopikId()!, payload);
      } else {
        await rpsController.addTopik(rps()!.id, payload);
      }
      setShowTopikModal(false);
      refetchRps();
    } catch (e: unknown) {
      setErrorMsg((e as Error).message || 'Gagal menyimpan topik');
    }
  };

  const handleDeleteTopik = async (id: number) => {
    if (!confirm('Hapus topik pertemuan ini?')) return;
    try {
      await rpsController.deleteTopik(id);
      refetchRps();
    } catch (e: unknown) {
      alert((e as Error).message || 'Gagal menghapus topik');
    }
  };

  // Evaluasi handlers
  const [showEvalModal, setShowEvalModal] = createSignal(false);
  const [editEvalId, setEditEvalId] = createSignal<number | null>(null);
  const [namaEvaluasi, setNamaEvaluasi] = createSignal('');
  const [bobotEvaluasi, setBobotEvaluasi] = createSignal(10);
  const [evalDeskripsi, setEvalDeskripsi] = createSignal('');

  const openAddEval = () => {
    setEditEvalId(null);
    setNamaEvaluasi('');
    setBobotEvaluasi(10);
    setEvalDeskripsi('');
    setErrorMsg('');
    setShowEvalModal(true);
  };
  const openEditEval = (item: RencanaEvaluasi) => {
    setEditEvalId(item.id);
    setNamaEvaluasi(item.namaEvaluasi);
    setBobotEvaluasi(Number(item.bobotEvaluasi));
    setEvalDeskripsi(item.deskripsi || '');
    setErrorMsg('');
    setShowEvalModal(true);
  };

  const handleSaveEval = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');
    const newBobot = Number(bobotEvaluasi());
    const currentTotal = (rencanaEvals() || []).reduce(
      (sum, item) => sum + (item.id === editEvalId() ? 0 : Number(item.bobotEvaluasi)),
      0,
    );
    if (currentTotal + newBobot > 100) {
      setErrorMsg(`Total bobot evaluasi (${currentTotal + newBobot}%) tidak boleh melebihi 100%`);
      return;
    }
    const nama = namaEvaluasi().trim();
    if (!nama) {
      setErrorMsg('Nama Evaluasi tidak boleh kosong.');
      return;
    }
    if (nama.length > 100) {
      setErrorMsg('Nama Evaluasi terlalu panjang. Maksimal 100 karakter.');
      return;
    }
    try {
      const payload = {
        mataKuliahId: selectedMk(),
        namaEvaluasi: nama,
        bobotEvaluasi: newBobot,
        deskripsi: evalDeskripsi(),
      };
      if (editEvalId()) {
        await rpsController.updateRencanaEvaluasi(editEvalId()!, payload);
      } else {
        await rpsController.createRencanaEvaluasi(payload);
      }
      setShowEvalModal(false);
      refetchEvals();
    } catch (e: unknown) {
      setErrorMsg((e as Error).message || 'Gagal menyimpan rencana evaluasi');
    }
  };

  const handleDeleteEval = async (id: number) => {
    if (!confirm('Hapus rencana evaluasi ini?')) return;
    try {
      await rpsController.deleteRencanaEvaluasi(id);
      refetchEvals();
    } catch (e: unknown) {
      alert((e as Error).message || 'Gagal menghapus rencana evaluasi');
    }
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-2xl font-extrabold text-secondary-800 dark:text-white">
                Rencana Pembelajaran Semester (RPS)
              </h1>
              <Show when={!rpsRes.loading && rpsRes() && !canEdit()}>
                <span class="inline-flex items-center rounded-full border border-secondary-200 bg-secondary-50 px-2.5 py-1 text-[11px] font-semibold text-secondary-600 dark:border-secondary-700 dark:bg-secondary-800 dark:text-secondary-300">
                  Mode Baca Saja
                </span>
              </Show>
            </div>
            <p class="text-sm text-secondary-500 dark:text-secondary-200">
              Susun rencana ajar mingguan, topik pertemuan, dan metode evaluasi penilaian
            </p>
          </div>
          <A
            href="/mata-kuliah-diampu"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#0066cc] text-white hover:bg-[#0071e3] transition-all active:scale-95 self-start sm:self-auto"
          >
            Eksplor MK Diampu Lintas Prodi &amp; Semester →
          </A>
        </div>

        {/* Quick-Picker for Teaching Courses across Prodi & Periode */}
        <Show when={isTeachingRole() && (myTeachingCatalog()?.items?.length || 0) > 0}>
          <div class="bg-white dark:bg-secondary-900 p-4 rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col md:flex-row md:items-end gap-3">
            <div class="flex-1">
              <SearchableSelect
                label="Pilih Cepat dari Mata Kuliah yang Anda Ampu (Lintas Prodi & Lintas Periode)"
                value={selectedMk() && selectedPeriode() ? `${selectedMk()}:${selectedPeriode()}` : ''}
                placeholder="-- Lompat langsung ke MK & Semester yang Anda ampu tanpa pilih Kurikulum --"
                options={(myTeachingCatalog()?.items || []).map((it) => ({
                  label: `[${it.periode?.nama || it.periodeId} · ${it.programStudi?.jenjang || ''} ${it.programStudi?.nama || '-'}] ${it.mataKuliah.kode} - ${it.mataKuliah.nama} (${it.rpsSummary.rpsId ? `${it.rpsSummary.topikCount} Topik RPS` : 'Belum Ada RPS'})`,
                  value: it.key,
                }))}
                onChange={(val) => {
                  const str = String(val || '');
                  if (!str.includes(':')) return;
                  const [mkRaw, perId] = str.split(':');
                  const mkNum = Number(mkRaw);
                  const matched = myTeachingCatalog()?.items.find((it) => it.key === str);
                  setSelectedPeriode(perId);
                  if (matched?.programStudi?.id) {
                    setSelectedProdi(matched.programStudi.id);
                  }
                  setSelectedMk(mkNum);
                  setSearchParams({ mataKuliahId: String(mkNum), periodeId: perId }, { replace: true });
                }}
              />
            </div>
            <Show when={selectedMk() > 0}>
              <div class="text-xs text-secondary-500 dark:text-secondary-300 md:pb-2.5 shrink-0">
                Terpilih: <strong class="text-secondary-800 dark:text-white">{selectedMkLabel()}</strong>
              </div>
            </Show>
          </div>
        </Show>

        {/* Cascading Filter Selection */}
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white dark:bg-secondary-900 p-4 rounded-xl border border-secondary-100 dark:border-secondary-800">
          <SearchableSelect
            label="Periode Akademik"
            value={selectedPeriode()}
            placeholder="-- Pilih Periode --"
            options={(allPeriodes() || []).map((p) => ({
              label: `${p.nama}${p.aktif ? ' (Aktif)' : ''}`,
              value: p.id,
            }))}
            onChange={(val) => {
              setSelectedPeriode(String(val));
              setSelectedProdi(undefined);
              setSelectedKurikulum(undefined);
              setSelectedMk(0);
            }}
          />
          <SearchableSelect
            label="Program Studi"
            value={selectedProdi() || ''}
            placeholder="-- Pilih Prodi --"
            options={(prodis()?.data || []).map((p) => ({
              label: `${p.jenjang} - ${p.nama}`,
              value: p.id,
            }))}
            onChange={(val) => {
              setSelectedProdi(val ? Number(val) : undefined);
              setSelectedKurikulum(undefined);
              setSelectedMk(0);
            }}
          />
          <SearchableSelect
            label="Kurikulum"
            value={selectedKurikulum() || ''}
            placeholder="-- Pilih Kurikulum --"
            options={(kurikulums()?.data || []).map((k) => ({
              label: `${k.nama} (${k.kode})`,
              value: k.id,
            }))}
            onChange={(val) => {
              setSelectedKurikulum(val ? Number(val) : undefined);
              setSelectedMk(0);
            }}
          />
          <SearchableSelect
            label="Mata Kuliah"
            value={selectedMk()}
            placeholder="-- Cari Kode / Nama MK --"
            options={(mkOptions() || []).map((kmk) => ({
              label: `${kmk.mataKuliah?.kode || ''} - ${kmk.mataKuliah?.nama || ''} (Sem ${kmk.semester})`,
              value: kmk.mataKuliahId,
            }))}
            onChange={(val) => {
              setSelectedMk(Number(val));
              setSearchParams({}, { replace: true });
            }}
          />
        </div>

        {/* Daftar Kelas */}
        <Show when={selectedMk() > 0 && selectedPeriode()}>
          <div class="bg-white dark:bg-secondary-900 p-4 rounded-xl border border-secondary-100 dark:border-secondary-800">
            <h3 class="text-sm font-bold text-secondary-700 dark:text-secondary-200 mb-2">
              Kelas yang mengambil MK ini ({classes()?.length || 0})
            </h3>
            <Show
              when={(classes()?.length || 0) > 0}
              fallback={<p class="text-xs text-secondary-500">Belum ada kelas untuk MK ini di periode tersebut.</p>}
            >
              <div class="flex flex-wrap gap-2">
                <For each={classes()}>
                  {(kelas) => (
                    <span class="px-3 py-1.5 bg-action-50 dark:bg-brand-900/30 rounded-lg text-xs font-semibold text-brand-700 dark:text-brand-400 border border-brand-100 dark:border-brand-800">
                      {kelas.namaKelas}
                      <Show when={kelas.dosenPengajarKelas?.length}>
                        <span class="text-secondary-500 font-normal ml-1">
                          ({kelas.dosenPengajarKelas?.map((dp) => dp.dosen?.nama).join(', ')})
                        </span>
                      </Show>
                    </span>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* Copy RPS Section */}
        <Show when={selectedMk() > 0 && selectedPeriode() && !rpsRes.loading && canEdit()}>
          <div class="bg-white dark:bg-secondary-900 p-4 rounded-xl border border-secondary-100 dark:border-secondary-800 flex items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-secondary-700 dark:text-secondary-200">
                Salin RPS Lintas Prodi & Periode
              </h3>
              <p class="text-xs text-secondary-500 dark:text-secondary-200">
                Salin RPS dari mata kuliah lain (kode MK berbeda / prodi lain) lengkap dengan CPMK & rencana evaluasi.
              </p>
            </div>
            <Button onClick={openCopyModal}>Cari Sumber & Salin</Button>
          </div>
        </Show>

        {/* Main Content Area */}
        <Show when={selectedMk() > 0 && selectedPeriode() !== ''}>
          <Show when={rpsRes.loading || classes.loading}>
            <div class="flex items-center justify-center py-10 text-secondary-400">
              <div class="w-6 h-6 border-2 border-action border-t-transparent rounded-full animate-spin mr-2" />
              <span class="text-sm">Memuat data...</span>
            </div>
          </Show>
          <Show when={!(rpsRes.loading || classes.loading)}>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* RPS Header and Topics */}
              <div class="lg:col-span-2 flex flex-col gap-6">
                <div class="bg-white dark:bg-secondary-900 p-6 rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-4">
                  <div class="flex justify-between items-start border-b border-secondary-100 dark:border-secondary-800 pb-4">
                    <h2 class="text-lg font-bold text-secondary-800 dark:text-white">Deskripsi & CPL</h2>
                    <Show when={rps() && canEdit()}>
                      <Button variant="secondary" onClick={openEditRpsHeader}>
                        Edit Deskripsi
                      </Button>
                    </Show>
                  </div>
                  <Show when={!rps()}>
                    <div class="p-6 text-center border-2 border-dashed border-secondary-200 dark:border-secondary-800 rounded-lg">
                      <p class="text-sm text-secondary-500 dark:text-secondary-200 mb-4">
                        RPS belum disusun untuk mata kuliah & periode ini.
                      </p>
                      <Show when={canEdit()}>
                        <Button onClick={handleCreateRps}>Buat RPS Baru</Button>
                      </Show>
                    </div>
                  </Show>
                  <Show when={rps()}>
                    <div>
                      <h3 class="text-sm font-semibold text-secondary-500">Deskripsi Mata Kuliah</h3>
                      <p class="text-sm text-secondary-700 dark:text-secondary-200 mt-1 whitespace-pre-line">
                        {rps()?.deskripsi || 'Belum diisi.'}
                      </p>
                    </div>
                    <div>
                      <h3 class="text-sm font-semibold text-secondary-500">Capaian Pembelajaran Lulusan (CPL)</h3>
                      <p class="text-sm text-secondary-700 dark:text-secondary-200 mt-1 whitespace-pre-line">
                        {rps()?.cplProdi || 'Belum diisi.'}
                      </p>
                    </div>
                  </Show>
                </div>

                <Show when={rps()}>
                  <div class="bg-white dark:bg-secondary-900 p-6 rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-4">
                    <div class="flex justify-between items-center">
                      <h2 class="text-lg font-bold text-secondary-800 dark:text-white">Rencana Pertemuan Mingguan</h2>
                      <Show when={canEdit()}>
                        <Button onClick={openAddTopik}>+ Tambah Pertemuan</Button>
                      </Show>
                    </div>
                    <Table
                      headers={[
                        <SortableHeader
                          field="pertemuanKe"
                          sortBy={sortBy()}
                          sortOrder={sortOrder()}
                          onSort={toggleSort}
                        >
                          Minggu
                        </SortableHeader>,
                        <SortableHeader field="topik" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                          Topik Pembahasan
                        </SortableHeader>,
                        'CPMK (bobot)',
                        'Metode',
                        ...(canEdit() ? ['Aksi'] : []),
                      ]}
                    >
                      <Show when={!rps()?.topik || rps()?.topik?.length === 0}>
                        <tr>
                          <td colspan={canEdit() ? 4 : 3} class="p-6 text-center text-secondary-500">
                            Belum ada topik pertemuan.
                          </td>
                        </tr>
                      </Show>
                      <For each={paginatedData()}>
                        {(t) => (
                          <tr class="hover:bg-secondary-50 dark:hover:bg-secondary-800/50">
                            <td class="px-6 py-4 text-sm font-bold text-secondary-900 dark:text-white">
                              #{t.pertemuanKe}
                            </td>
                            <td class="px-6 py-4 text-sm text-secondary-700 dark:text-secondary-200">
                              <div class="font-medium">{t.topik}</div>
                              <Show when={t.subTopik}>
                                <div class="mt-0.5">
                                  <MarkdownViewer content={t.subTopik} class="text-[13px]" />
                                </div>
                              </Show>
                            </td>
                            <td class="px-6 py-4 text-sm text-secondary-700 dark:text-secondary-200">
                              <Show
                                when={(t.cpmkMappings && t.cpmkMappings.length > 0) || t.cpmk}
                                fallback={<span class="text-secondary-400">-</span>}
                              >
                                <Show when={t.cpmkMappings && t.cpmkMappings.length > 0}>
                                  <div class="flex flex-wrap gap-1">
                                    <For each={t.cpmkMappings}>
                                      {(m) => (
                                        <span class="px-1.5 py-0.5 rounded bg-action/10 text-action dark:text-action-ondark text-[11px] font-medium">
                                          {m.cpmk?.kode ?? `CPMK#${m.cpmkId}`}
                                          {m.bobot ? ` · ${m.bobot}%` : ''}
                                        </span>
                                      )}
                                    </For>
                                  </div>
                                </Show>
                                <Show when={!(t.cpmkMappings && t.cpmkMappings.length > 0) && t.cpmk}>
                                  <span class="text-[11px]">{t.cpmk?.kode}</span>
                                </Show>
                              </Show>
                            </td>
                            <td class="px-6 py-4 text-sm text-secondary-700 dark:text-secondary-200">
                              {t.metode || '-'}
                            </td>
                            <Show when={canEdit()}>
                              <td class="px-6 py-4 text-sm space-x-1">
                                <Button variant="secondary" onClick={() => openEditTopik(t)}>
                                  Edit
                                </Button>
                                <Button variant="danger" onClick={() => handleDeleteTopik(t.id)}>
                                  Hapus
                                </Button>
                              </td>
                            </Show>
                          </tr>
                        )}
                      </For>
                    </Table>
                    <Pagination
                      currentPage={page()}
                      totalPages={totalPages()}
                      total={rps()?.topik?.length || 0}
                      limit={limit()}
                      onPageChange={setPage}
                      onLimitChange={setLimit}
                    />
                  </div>
                </Show>
              </div>

              {/* Rencana Evaluasi */}
              <div class="flex flex-col gap-6">
                <div class="bg-white dark:bg-secondary-900 p-6 rounded-xl border border-secondary-100 dark:border-secondary-800 flex flex-col gap-4">
                  <div class="flex justify-between items-center border-b border-secondary-100 dark:border-secondary-800 pb-4">
                    <h2 class="text-lg font-bold text-secondary-800 dark:text-white">Rencana Evaluasi</h2>
                    <Show when={canEdit()}>
                      <Button onClick={openAddEval}>+ Tambah</Button>
                    </Show>
                  </div>
                  <div class="flex flex-col gap-3">
                    <Show when={rencanaEvals()?.length === 0}>
                      <p class="text-sm text-secondary-500 text-center py-6">Belum ada komponen penilaian.</p>
                    </Show>
                    <For each={rencanaEvals()}>
                      {(item) => (
                        <div class="p-3 border border-secondary-100 dark:border-secondary-800 rounded-lg flex justify-between items-start bg-secondary-50/50 dark:bg-secondary-800/30">
                          <div>
                            <div class="font-semibold text-sm text-secondary-800 dark:text-white">
                              {item.namaEvaluasi} ({item.bobotEvaluasi}%)
                            </div>
                            <Show when={item.deskripsi}>
                              <div class="text-xs text-secondary-500 mt-1">{item.deskripsi}</div>
                            </Show>
                          </div>
                          <Show when={canEdit()}>
                            <div class="flex gap-1 ml-2">
                              <Button variant="secondary" onClick={() => openEditEval(item)}>
                                Edit
                              </Button>
                              <Button variant="danger" onClick={() => handleDeleteEval(item.id)}>
                                Hapus
                              </Button>
                            </div>
                          </Show>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              </div>
            </div>
          </Show>
        </Show>

        {/* Modal RPS Header */}
        <Modal show={showRpsModal()} onClose={() => setShowRpsModal(false)} title="Edit Deskripsi RPS">
          <form onSubmit={handleSaveRpsHeader} class="flex flex-col gap-4">
            <div class="flex flex-col gap-1">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Deskripsi Mata Kuliah
              </label>
              <textarea
                rows="4"
                class="w-full p-3 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus"
                value={deskripsi()}
                onInput={(e) => setDeskripsi(e.currentTarget.value)}
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Capaian Pembelajaran Lulusan (CPL)
              </label>
              <textarea
                rows="4"
                class="w-full p-3 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus"
                value={cplProdi()}
                onInput={(e) => setCplProdi(e.currentTarget.value)}
              />
            </div>
            <div class="flex justify-end gap-2 mt-4">
              <Button variant="secondary" type="button" onClick={() => setShowRpsModal(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan</Button>
            </div>
          </form>
        </Modal>

        {/* Modal Topik */}
        <Modal
          show={showTopikModal()}
          onClose={() => setShowTopikModal(false)}
          title={editTopikId() ? 'Edit Topik Pertemuan' : 'Tambah Topik Pertemuan'}
        >
          <form onSubmit={handleSaveTopik} class="flex flex-col gap-4">
            <Show when={errorMsg()}>
              <div class="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{errorMsg()}</div>
            </Show>
            <div class="flex flex-col gap-1">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Pertemuan Ke</label>
              <Input
                type="number"
                min="1"
                value={pertemuanKe()}
                onInput={(e) => setPertemuanKe(Number(e.currentTarget.value))}
                required
              />
            </div>
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Topik Utama</label>
                <span class={counterClass(topikText().length, 255)}>{topikText().length}/255</span>
              </div>
              <Input
                type="text"
                value={topikText()}
                onInput={(e) => setTopikText(e.currentTarget.value)}
                maxLength={255}
                placeholder="Contoh: Pengenalan dan Kontrak Kuliah"
                required
              />
            </div>
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                  Sub-Topik / Materi (Opsional)
                </label>
                <span class="text-fine font-semibold tabular-nums text-secondary-400 dark:text-secondary-500">
                  {subTopik().length} karakter
                </span>
              </div>
              <RichMarkdownEditor
                value={subTopik()}
                onInput={setSubTopik}
                rows={5}
                placeholder="Tulis materi perkuliahan di sini. Mendukung **bold**, *italic*, - list, > quote, `code`, dan [tautan](https://...)."
              />
            </div>
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                  Metode Pembelajaran
                </label>
                <span class={counterClass(metode().length, 100)}>{metode().length}/100</span>
              </div>
              <Input
                type="text"
                value={metode()}
                onInput={(e) => setMetode(e.currentTarget.value)}
                maxLength={100}
                placeholder="Contoh: Ceramah, Diskusi, Praktik, Project-Based Learning"
              />
            </div>
            <div class="flex flex-col gap-3">
              <div class="flex items-center justify-between gap-2">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                  Sub-CPMK Materi (bisa lebih dari satu)
                </label>
                <div class="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    aria-expanded={showBulkForm()}
                    onClick={() => {
                      const next = !showBulkForm();
                      setShowBulkForm(next);
                      if (next) setShowInlineCpmkForm(false);
                    }}
                  >
                    {showBulkForm() ? 'Tutup Massal' : 'Tambah Massal'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    aria-expanded={showInlineCpmkForm()}
                    onClick={() => {
                      const next = !showInlineCpmkForm();
                      setShowInlineCpmkForm(next);
                      if (next) setShowBulkForm(false);
                      if (!next) resetInlineCpmkForm();
                    }}
                  >
                    {showInlineCpmkForm() ? 'Tutup Form' : '+ Tambah CPMK'}
                  </Button>
                </div>
              </div>
              <Show when={showBulkForm()}>
                <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                  <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                    Tambah CPMK & Sub-CPMK Massal
                  </p>
                  <p class="text-[11px] text-secondary-500">
                    Satu CPMK per baris dengan awalan <code class="font-mono">CPMK:</code>, Sub-CPMK diawali{' '}
                    <code class="font-mono">-</code>. Kode opsional setelah tanda <code class="font-mono">|</code>{' '}
                    (kosong = otomatis).
                  </p>
                  <textarea
                    rows="6"
                    aria-label="Daftar CPMK dan Sub-CPMK massal"
                    class="w-full p-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-action-focus"
                    placeholder={
                      'CPMK: Mampu menerapkan konsep dasar\n  - Menjelaskan definisi dasar\n  - Mengidentifikasi komponen\nCPMK: Mampu menganalisis kebutuhan\n  - Menentukan kebutuhan fungsional'
                    }
                    value={bulkText()}
                    onInput={(e) => setBulkText(e.currentTarget.value)}
                  />
                  <Show when={bulkError()}>
                    <p class="text-xs text-danger-600 dark:text-danger-400">{bulkError()}</p>
                  </Show>
                  <Show when={bulkResult()}>
                    <p class="text-xs text-success-700 dark:text-success-400">{bulkResult()}</p>
                  </Show>
                  <div class="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setShowBulkForm(false);
                        setBulkError('');
                        setBulkResult('');
                      }}
                    >
                      Batal
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      type="button"
                      loading={bulkSaving()}
                      onClick={() => void handleBulkCreate()}
                    >
                      Proses Massal
                    </Button>
                  </div>
                </div>
              </Show>
              <Show when={showInlineCpmkForm()}>
                <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                  <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">Tambah CPMK Baru</p>
                  <div class="flex flex-col gap-1">
                    <label
                      for="inline-cpmk-deskripsi"
                      class="text-xs font-medium text-secondary-600 dark:text-secondary-300"
                    >
                      Deskripsi CPMK
                    </label>
                    <textarea
                      id="inline-cpmk-deskripsi"
                      rows="2"
                      class="w-full p-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-action-focus"
                      placeholder="Contoh: Mampu menerapkan konsep dasar pemrograman"
                      value={inlineCpmkDeskripsi()}
                      onInput={(e) => setInlineCpmkDeskripsi(e.currentTarget.value)}
                    />
                  </div>
                  <div class="flex flex-col gap-1">
                    <label
                      for="inline-cpmk-kode"
                      class="text-xs font-medium text-secondary-600 dark:text-secondary-300"
                    >
                      Kode (opsional)
                    </label>
                    <Input
                      id="inline-cpmk-kode"
                      type="text"
                      placeholder="Otomatis, mis. MK101-CPMK-001"
                      value={inlineCpmkKode()}
                      onInput={(e) => setInlineCpmkKode(e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                    />
                  </div>
                  <Show when={inlineCpmkError()}>
                    <p class="text-xs text-danger-600 dark:text-danger-400">{inlineCpmkError()}</p>
                  </Show>
                  <div class="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setShowInlineCpmkForm(false);
                        resetInlineCpmkForm();
                      }}
                    >
                      Batal
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      type="button"
                      loading={inlineCpmkSaving()}
                      onClick={() => void handleCreateInlineCpmk()}
                    >
                      Tambah CPMK
                    </Button>
                  </div>
                </div>
              </Show>
              <Show
                when={(cpmkOptions() ?? []).length > 0}
                fallback={
                  <p class="text-xs text-secondary-400">
                    Belum ada CPMK untuk mata kuliah ini. Gunakan tombol "+ Tambah CPMK" di atas.
                  </p>
                }
              >
                <div class="max-h-64 overflow-y-auto rounded-lg border border-secondary-200 dark:border-secondary-700 p-2 space-y-2">
                  <For each={cpmkOptions() ?? []}>
                    {(c) => {
                      const subs = () => c.subCpmk ?? [];
                      const selectedCount = () => subs().filter((s) => subCpmkSelections().includes(s.id)).length;
                      return (
                        <div class="rounded-lg border border-secondary-100 dark:border-secondary-800 p-2 flex flex-col gap-1.5">
                          <div class="flex items-start gap-2">
                            <div class="min-w-0 flex-1">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="text-[11px] font-semibold uppercase tracking-wider text-secondary-400">
                                  {c.kode}
                                </span>
                                <Show when={selectedCount() > 0}>
                                  <span class="inline-flex items-center rounded-full bg-action-50 dark:bg-brand-900/40 px-1.5 py-0.5 text-[10px] font-semibold text-action">
                                    {selectedCount()} sub dipilih
                                  </span>
                                </Show>
                              </div>
                              <p class="text-xs text-secondary-600 dark:text-secondary-300">{c.deskripsi}</p>
                            </div>
                            <button
                              type="button"
                              class="text-[11px] font-semibold text-action hover:underline focus:outline-none focus:ring-2 focus:ring-action-focus rounded px-1 shrink-0"
                              onClick={() => openInlineSubForm(c.id)}
                            >
                              + Sub
                            </button>
                          </div>
                          <Show
                            when={subs().length > 0}
                            fallback={
                              <p class="text-[11px] text-secondary-400">
                                Belum ada Sub-CPMK. Klik "+ Sub" untuk menambah.
                              </p>
                            }
                          >
                            <div class="flex flex-col gap-1">
                              <For each={subs()}>
                                {(sub) => (
                                  <label class="flex items-start gap-2 text-xs cursor-pointer rounded px-1 py-0.5 hover:bg-secondary-50 dark:hover:bg-secondary-800/50">
                                    <input
                                      type="checkbox"
                                      class="mt-0.5"
                                      checked={subCpmkSelections().includes(sub.id)}
                                      aria-label={`Pilih Sub-CPMK ${sub.kode}`}
                                      onChange={() => toggleSubCpmk(sub.id)}
                                    />
                                    <span class="font-medium text-secondary-700 dark:text-secondary-200 shrink-0">
                                      {sub.kode}
                                    </span>
                                    <span class="text-secondary-500 flex-1">{sub.deskripsi}</span>
                                  </label>
                                )}
                              </For>
                            </div>
                          </Show>
                          <Show when={inlineSubParentId() === c.id}>
                            <div class="rounded-lg border border-secondary-200 dark:border-secondary-700 bg-secondary-50/70 dark:bg-secondary-800/60 p-2.5 flex flex-col gap-2">
                              <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                                Tambah Sub-CPMK untuk {c.kode}
                              </p>
                              <div class="flex flex-col gap-1">
                                <label
                                  for={`inline-sub-deskripsi-${c.id}`}
                                  class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                                >
                                  Deskripsi Sub-CPMK
                                </label>
                                <textarea
                                  id={`inline-sub-deskripsi-${c.id}`}
                                  rows="2"
                                  class="w-full p-2 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-action-focus"
                                  placeholder="Contoh: Menjelaskan struktur dasar algoritma"
                                  value={inlineSubDeskripsi()}
                                  onInput={(e) => setInlineSubDeskripsi(e.currentTarget.value)}
                                />
                              </div>
                              <div class="flex flex-col gap-1">
                                <label
                                  for={`inline-sub-kode-${c.id}`}
                                  class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                                >
                                  Kode (opsional)
                                </label>
                                <Input
                                  id={`inline-sub-kode-${c.id}`}
                                  type="text"
                                  placeholder={`Otomatis, mis. ${c.kode}.001`}
                                  value={inlineSubKode()}
                                  onInput={(e) => setInlineSubKode(e.currentTarget.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.preventDefault();
                                  }}
                                />
                              </div>
                              <Show when={inlineSubError()}>
                                <p class="text-[11px] text-danger-600 dark:text-danger-400">{inlineSubError()}</p>
                              </Show>
                              <div class="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  type="button"
                                  onClick={() => {
                                    setInlineSubParentId(null);
                                    resetInlineSubForm();
                                  }}
                                >
                                  Batal
                                </Button>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  type="button"
                                  loading={inlineSubSaving()}
                                  onClick={() => void handleCreateInlineSubCpmk()}
                                >
                                  Tambah Sub-CPMK
                                </Button>
                              </div>
                            </div>
                          </Show>
                        </div>
                      );
                    }}
                  </For>
                </div>
                <p class="text-[11px] text-secondary-400">
                  Centang satu atau beberapa Sub-CPMK. CPMK induknya otomatis tertaut merata ke topik ini di Peta OBE.
                </p>
              </Show>
              <Show when={derivedParentCpmks().length > 0}>
                <div class="rounded-xl bg-action-50/50 dark:bg-secondary-800/60 border border-action/20 p-2.5">
                  <p class="text-[11px] font-semibold uppercase tracking-wider text-secondary-500">
                    CPMK induk otomatis
                  </p>
                  <div class="mt-1.5 flex flex-wrap gap-1.5">
                    <For each={derivedParentCpmks()}>
                      {(c) => (
                        <span
                          class="inline-flex items-center rounded-full bg-white dark:bg-secondary-900 border border-hairline dark:border-secondary-700 px-2 py-0.5 text-[11px] font-medium text-secondary-700 dark:text-secondary-200"
                          title={c.deskripsi}
                        >
                          {c.kode}
                        </span>
                      )}
                    </For>
                  </div>
                </div>
              </Show>
              <div class="flex flex-col gap-1.5">
                <button
                  type="button"
                  class="self-start text-[11px] font-semibold text-secondary-500 hover:text-action focus:outline-none focus:ring-2 focus:ring-action-focus rounded px-1"
                  aria-expanded={showDirectCpmk()}
                  onClick={() => setShowDirectCpmk(!showDirectCpmk())}
                >
                  {showDirectCpmk() ? 'Sembunyikan opsi lanjutan' : 'Opsi lanjutan: kontribusi langsung ke CPMK'}
                </button>
                <Show when={showDirectCpmk()}>
                  <div class="rounded-lg border border-dashed border-secondary-300 dark:border-secondary-700 p-2">
                    <p class="text-[11px] text-secondary-500 mb-1.5">
                      Hanya bila materi ini tidak dirinci ke Sub-CPMK. Kontribusi langsung digabung merata dengan CPMK
                      turunan Sub-CPMK.
                    </p>
                    <Show
                      when={directCpmkOptions().length > 0}
                      fallback={
                        <p class="text-[11px] text-secondary-400">Semua CPMK sudah tercakup lewat Sub-CPMK terpilih.</p>
                      }
                    >
                      <div class="flex flex-col gap-1">
                        <For each={directCpmkOptions()}>
                          {(c) => (
                            <label class="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={directCpmkSelections().includes(c.id)}
                                aria-label={`Kontribusi langsung CPMK ${c.kode}`}
                                onChange={() => toggleDirectCpmk(c.id)}
                              />
                              <span class="font-medium text-secondary-800 dark:text-white">{c.kode}</span>
                              <span class="text-secondary-500 truncate flex-1">{c.deskripsi}</span>
                            </label>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                </Show>
              </div>
            </div>
            <div class="flex justify-end gap-2 mt-4">
              <Button variant="secondary" type="button" onClick={() => setShowTopikModal(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan</Button>
            </div>
          </form>
        </Modal>

        {/* Modal Rencana Evaluasi */}
        <Modal
          show={showEvalModal()}
          onClose={() => setShowEvalModal(false)}
          title={editEvalId() ? 'Edit Rencana Evaluasi' : 'Tambah Rencana Evaluasi'}
        >
          <form onSubmit={handleSaveEval} class="flex flex-col gap-4">
            <Show when={errorMsg()}>
              <div class="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{errorMsg()}</div>
            </Show>
            <div class="flex flex-col gap-1">
              <div class="flex items-center justify-between">
                <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">Nama Evaluasi</label>
                <span class={counterClass(namaEvaluasi().length, 100)}>{namaEvaluasi().length}/100</span>
              </div>
              <Input
                type="text"
                placeholder="Contoh: UTS, UAS, Tugas Besar"
                value={namaEvaluasi()}
                onInput={(e) => setNamaEvaluasi(e.currentTarget.value)}
                maxLength={100}
                required
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Bobot Penilaian (%)
              </label>
              <Input
                type="number"
                min="1"
                max="100"
                value={bobotEvaluasi()}
                onInput={(e) => setBobotEvaluasi(Number(e.currentTarget.value))}
                required
              />
            </div>
            <div class="flex flex-col gap-1">
              <label class="text-sm font-semibold text-secondary-700 dark:text-secondary-200">
                Deskripsi / Indikator (Opsional)
              </label>
              <textarea
                rows="3"
                class="w-full p-3 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus"
                value={evalDeskripsi()}
                onInput={(e) => setEvalDeskripsi(e.currentTarget.value)}
              />
            </div>
            <div class="flex justify-end gap-2 mt-4">
              <Button variant="secondary" type="button" onClick={() => setShowEvalModal(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan</Button>
            </div>
          </form>
        </Modal>

        {/* Modal Copy RPS Lintas Prodi */}
        <Modal
          show={showCopyModal()}
          onClose={() => setShowCopyModal(false)}
          title="Salin RPS Lintas Prodi & Periode"
          maxWidth="xl"
        >
          <div class="flex flex-col gap-4">
            <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800 p-3 text-xs text-secondary-600 dark:text-secondary-200">
              Target: <strong>{selectedMkLabel()}</strong> · Periode <strong>{selectedPeriode()}</strong>
            </div>

            {/* Filter & Search */}
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div class="flex flex-col gap-1 md:col-span-1">
                <label class="text-xs font-semibold text-secondary-500">Cari MK Sumber (Kode/Nama)</label>
                <Input
                  type="text"
                  placeholder="misal: Bahasa Inggris, K3..."
                  value={sourceSearch()}
                  onInput={(e) => {
                    const q = e.currentTarget.value;
                    setSourceSearch(q);
                    setSelectedSource(null);
                    clearTimeout(copySearchTimer);
                    copySearchTimer = setTimeout(() => setDebouncedSourceSearch(q), 350);
                  }}
                />
              </div>
              <SearchableSelect
                label="Program Studi Sumber"
                value={sourceProdiId() || ''}
                placeholder="Semua Prodi"
                options={[{ label: 'Semua Prodi', value: '' }].concat(
                  (prodis()?.data || []).map((p) => ({
                    label: `${p.jenjang} - ${p.nama}`,
                    value: String(p.id),
                  })),
                )}
                onChange={(val) => {
                  setSourceProdiId(val ? Number(val) : undefined);
                  setSelectedSource(null);
                }}
              />
              <SearchableSelect
                label="Periode RPS Sumber"
                value={sourcePeriode()}
                placeholder="Semua Periode"
                options={[{ label: 'Semua Periode', value: '' }].concat(
                  (allPeriodes() || []).map((p) => ({
                    label: p.nama,
                    value: p.id,
                  })),
                )}
                onChange={(val) => {
                  setSourcePeriode(String(val));
                  setSelectedSource(null);
                }}
              />
            </div>

            {/* Source List */}
            <div class="border border-secondary-200 dark:border-secondary-700 rounded-xl divide-y divide-secondary-100 dark:divide-secondary-800 max-h-64 overflow-y-auto">
              <Show when={sources.loading}>
                <div class="flex items-center justify-center py-8 text-secondary-400">
                  <div class="w-5 h-5 border-2 border-action border-t-transparent rounded-full animate-spin mr-2" />
                  <span class="text-xs">Memuat sumber...</span>
                </div>
              </Show>
              <Show when={!sources.loading && (sources()?.length || 0) === 0}>
                <div class="py-8 text-center text-secondary-400 text-sm">
                  Tidak ada RPS sumber dengan topik yang cocok.
                </div>
              </Show>
              <For each={sources()}>
                {(s) => (
                  <button
                    type="button"
                    class={`w-full flex items-start justify-between gap-3 px-4 py-3 text-left text-sm transition-colors ${
                      selectedSource()?.id === s.id
                        ? 'bg-action-50 dark:bg-brand-900/30 border-l-4 border-action'
                        : 'hover:bg-secondary-50 dark:hover:bg-secondary-800/40 border-l-4 border-transparent'
                    }`}
                    onClick={() => setSelectedSource(s)}
                  >
                    <div>
                      <div class="font-semibold text-secondary-800 dark:text-white">
                        {s.kodeMataKuliah} - {s.namaMataKuliah}
                      </div>
                      <div class="text-xs text-secondary-500 dark:text-secondary-200">
                        {s.prodiNama || '-'} · {s.periodeNama || s.periodeId} · {s.jumlahTopik} topik
                      </div>
                      <Show when={s.deskripsi}>
                        <div class="text-xs text-secondary-400 line-clamp-1 mt-1">{s.deskripsi}</div>
                      </Show>
                    </div>
                    <span class="text-xs text-action font-semibold shrink-0 mt-0.5">Pilih</span>
                  </button>
                )}
              </For>
            </div>

            <Show when={selectedSource()}>
              <div class="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex flex-col gap-1">
                <span>
                  <strong>Sumber terpilih:</strong> {selectedSource()?.kodeMataKuliah} -{' '}
                  {selectedSource()?.namaMataKuliah} ({selectedSource()?.prodiNama || '-'})
                </span>
                <span>
                  Akan menyalin <strong>{selectedSource()?.jumlahTopik} topik</strong> pertemuan ke target.
                </span>
              </div>
            </Show>

            {/* Options */}
            <div class="flex flex-col gap-2">
              <label class="flex items-center gap-2 text-sm font-medium text-secondary-700 dark:text-secondary-200 cursor-pointer">
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-brand-600"
                  checked={copyRencanaEvaluasi()}
                  onChange={(e) => setCopyRencanaEvaluasi(e.currentTarget.checked)}
                />
                Salin Rencana Evaluasi
              </label>
              <label class="flex items-center gap-2 text-sm font-medium text-secondary-700 dark:text-secondary-200 cursor-pointer">
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-brand-600"
                  checked={copyCpmk()}
                  onChange={(e) => setCopyCpmk(e.currentTarget.checked)}
                />
                Salin CPMK & Pemetaan Topik
              </label>
              <p class="text-xs text-secondary-500 dark:text-secondary-200">
                Bila target MK belum memiliki CPMK, CPMK/Sub-CPMK sumber akan dibuat ulang dan dipetakan ke topik. Jika
                tidak, topik tetap tersalin lengkap tanpa tautan CPMK.
              </p>
            </div>

            <Show when={copyError()}>
              <div class="p-3 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg text-sm">
                {copyError()}
              </div>
            </Show>

            <div class="flex justify-end gap-2 mt-2">
              <Button variant="secondary" onClick={() => setShowCopyModal(false)}>
                Batal
              </Button>
              <Button onClick={handleCopyRps} disabled={!selectedSource() || copyLoading()}>
                {copyLoading() ? 'Menyalin...' : 'Salin ke Target'}
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </MainLayout>
  );
}
