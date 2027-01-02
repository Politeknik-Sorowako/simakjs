import { A } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { ProdiPeriodeFilter } from '../components/obe/ProdiPeriodeFilter';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { CPL_ASPEK_OPTIONS, CplAspek, cplController } from '../controllers/cplController';
import { cpmkController } from '../controllers/cpmkController';
import { cpmkCplMappingController } from '../controllers/cpmkCplMappingController';
import { kurikulumController } from '../controllers/kurikulumController';
import { ObeMapData, obeMapController } from '../controllers/obeMapController';
import { RencanaEvaluasi, rpsController } from '../controllers/rpsController';
import { subCpmkController } from '../controllers/subCpmkController';
import { parseObeBulkInput } from '../utils/obe-bulk';

const STEPS = [
  { id: 1, title: 'Kurikulum & MK', desc: 'Pilih mata kuliah dalam kurikulum aktif.' },
  { id: 2, title: 'CPL', desc: 'Tetapkan capaian pembelajaran lulusan prodi.' },
  { id: 3, title: 'CPMK', desc: 'Turunkan CPL menjadi CPMK per mata kuliah.' },
  { id: 4, title: 'Sub-CPMK', desc: 'Rinci CPMK menjadi Sub-CPMK.' },
  { id: 5, title: 'RPS', desc: 'Tautkan Sub-CPMK ke materi pertemuan.' },
  { id: 6, title: 'Evaluasi', desc: 'Lengkapi rencana evaluasi mata kuliah.' },
] as const;

const ASPEK_LABEL: Record<string, string> = {
  sikap: 'Sikap',
  pengetahuan: 'Pengetahuan',
  keterampilan_umum: 'Keterampilan Umum',
  keterampilan_khusus: 'Keterampilan Khusus',
};

const QUICK_CPL_ASPECS: CplAspek[] = ['pengetahuan', 'keterampilan_khusus'];

interface MappingCpmkRef {
  id: number;
  kode: string;
  deskripsi: string;
}

interface CpmkCplMapRow {
  cplId: number;
  checked: boolean;
  bobot: string;
}

export default function PenyusunanKurikulum() {
  const workspace = useWorkspace();
  const auth = useAuth();
  const toast = useToast();

  const prodiId = () => workspace.selectedProdiId() ?? undefined;
  const periodeId = () => workspace.selectedPeriodeId() ?? undefined;

  const [step, setStep] = createSignal<number>(1);
  const [refreshVersion, setRefreshVersion] = createSignal(0);
  const invalidate = () => setRefreshVersion((v) => v + 1);
  const [selectedMkId, setSelectedMkId] = createSignal<number>(0);

  const canManageCpl = () => auth.hasRole(['admin', 'super_admin', 'prodi']);
  const canEditCpmk = () => auth.hasRole(['admin', 'prodi', 'dosen']);
  const canEditRps = () => auth.hasRole(['admin', 'super_admin', 'prodi', 'dosen', 'instruktur', 'kaprodi']);

  const [mapData] = createResource(
    () => ({ pid: prodiId(), per: periodeId(), v: refreshVersion() }),
    async ({ pid, per }) => {
      if (!pid) return null;
      return obeMapController.getMap(pid, per);
    },
  );

  const kurikulumId = () => mapData()?.kurikulum?.id;

  const [kurikulumDetail] = createResource(
    () => ({ id: kurikulumId(), v: refreshVersion() }),
    async ({ id }) => {
      if (!id) return null;
      return kurikulumController.getById(id);
    },
  );

  const mkList = () =>
    [...(kurikulumDetail()?.kurikulumMataKuliah ?? [])].sort(
      (a, b) => a.semester - b.semester || (a.mataKuliah?.kode ?? '').localeCompare(b.mataKuliah?.kode ?? '', 'id'),
    );

  createEffect(() => {
    const list = mkList();
    if (!prodiId()) {
      setSelectedMkId(0);
      return;
    }
    if (list.length === 0) {
      if (!kurikulumDetail.loading) setSelectedMkId(0);
      return;
    }
    if (!list.some((k) => k.mataKuliahId === selectedMkId())) {
      setSelectedMkId(list[0].mataKuliahId);
    }
  });

  const selectedMk = () => mkList().find((k) => k.mataKuliahId === selectedMkId());
  const selectedMkLabel = () => {
    const mk = selectedMk()?.mataKuliah;
    return mk ? `${mk.kode} - ${mk.nama}` : '';
  };

  const [mkCpmkDetails] = createResource(
    () => ({ mkId: selectedMkId(), v: refreshVersion() }),
    async ({ mkId }) => (mkId ? cpmkController.getByMataKuliah(mkId) : []),
  );

  const [evals] = createResource(
    () => ({ mkId: selectedMkId(), v: refreshVersion() }),
    async ({ mkId }) => (mkId ? rpsController.getRencanaEvaluasi(mkId) : []),
  );

  const map = (): ObeMapData | null | undefined => mapData();
  const cpmkForMk = () => (map()?.cpmk ?? []).filter((c) => c.mataKuliahId === selectedMkId());
  const cplList = () => map()?.cpl ?? [];
  const totalSubCpmk = () => (mkCpmkDetails() ?? []).reduce((sum, c) => sum + (c.subCpmk?.length ?? 0), 0);
  const rpsForMk = () => (map()?.rps ?? []).filter((r) => r.mataKuliahId === selectedMkId());
  const topikForMk = () =>
    rpsForMk()
      .flatMap((r) => r.topik)
      .sort((a, b) => a.pertemuanKe - b.pertemuanKe);
  const mappedCpmkCount = () => (map()?.cpmk ?? []).filter((c) => c.bobotKeCpl.length > 0).length;
  const evalTotalBobot = () => (evals() ?? []).reduce((sum, e) => sum + Number(e.bobotEvaluasi), 0);
  const nextPertemuan = () => Math.max(0, ...topikForMk().map((t) => t.pertemuanKe)) + 1;

  const goToMkStep = (mkId: number, targetStep: number) => {
    setSelectedMkId(mkId);
    setStep(targetStep);
  };

  // ── Step 2: CPL quick add ────────────────────────────────────────────────
  const [cplDeskripsi, setCplDeskripsi] = createSignal('');
  const [cplKode, setCplKode] = createSignal('');
  const [cplAspek, setCplAspek] = createSignal<CplAspek>('pengetahuan');
  const [cplError, setCplError] = createSignal('');
  const [cplSaving, setCplSaving] = createSignal(false);

  const handleAddCpl = async () => {
    setCplError('');
    const deskripsi = cplDeskripsi().trim();
    if (!deskripsi) {
      setCplError('Deskripsi CPL wajib diisi.');
      return;
    }
    if (!prodiId()) {
      setCplError('Pilih program studi terlebih dahulu.');
      return;
    }
    setCplSaving(true);
    try {
      const nextUrutan = Math.max(0, ...cplList().map((c) => c.urutan)) + 1;
      await cplController.create({
        programStudiId: prodiId()!,
        kode: cplKode().trim(),
        deskripsi,
        urutan: nextUrutan,
        aspek: cplAspek(),
      });
      toast.showToast('CPL berhasil ditambahkan', 'success');
      setCplDeskripsi('');
      setCplKode('');
      invalidate();
    } catch (e: unknown) {
      setCplError(e instanceof Error ? e.message : 'Gagal menambah CPL');
    } finally {
      setCplSaving(false);
    }
  };

  // ── Step 3: CPMK quick add + mapping CPL ────────────────────────────────
  const [cpmkDeskripsi, setCpmkDeskripsi] = createSignal('');
  const [cpmkKode, setCpmkKode] = createSignal('');
  const [cpmkError, setCpmkError] = createSignal('');
  const [cpmkSaving, setCpmkSaving] = createSignal(false);

  const handleAddCpmk = async () => {
    setCpmkError('');
    const deskripsi = cpmkDeskripsi().trim();
    if (!selectedMkId()) {
      setCpmkError('Pilih mata kuliah terlebih dahulu.');
      return;
    }
    if (!deskripsi) {
      setCpmkError('Deskripsi CPMK wajib diisi.');
      return;
    }
    setCpmkSaving(true);
    try {
      await cpmkController.create({
        mataKuliahId: selectedMkId(),
        kode: cpmkKode().trim(),
        deskripsi,
      });
      toast.showToast('CPMK berhasil ditambahkan', 'success');
      setCpmkDeskripsi('');
      setCpmkKode('');
      invalidate();
    } catch (e: unknown) {
      setCpmkError(e instanceof Error ? e.message : 'Gagal menambah CPMK');
    } finally {
      setCpmkSaving(false);
    }
  };

  const [mappingCpmk, setMappingCpmk] = createSignal<MappingCpmkRef | null>(null);
  const [mappingRows, setMappingRows] = createSignal<CpmkCplMapRow[]>([]);
  const [mappingError, setMappingError] = createSignal('');
  const [mappingSaving, setMappingSaving] = createSignal(false);

  const openMappingModal = (cpmk: MappingCpmkRef) => {
    const detail = map()?.cpmk.find((c) => c.id === cpmk.id);
    const existing = detail?.bobotKeCpl ?? [];
    setMappingRows(
      cplList().map((cpc) => {
        const found = existing.find((b) => b.cplId === cpc.id);
        return {
          cplId: cpc.id,
          checked: !!found,
          bobot: found && found.bobot > 0 ? String(found.bobot) : '',
        };
      }),
    );
    setMappingError('');
    setMappingCpmk(cpmk);
  };

  const toggleMappingCpl = (cplId: number) => {
    setMappingRows(mappingRows().map((row) => (row.cplId === cplId ? { ...row, checked: !row.checked } : row)));
  };

  const setMappingBobot = (cplId: number, bobot: string) => {
    setMappingRows(mappingRows().map((row) => (row.cplId === cplId ? { ...row, bobot } : row)));
  };

  const handleSaveMapping = async () => {
    const target = mappingCpmk();
    if (!target) return;
    setMappingError('');
    const checked = mappingRows().filter((r) => r.checked);
    const invalid = checked.find((r) => {
      const raw = r.bobot.trim();
      if (raw === '') return false;
      const num = Number(raw);
      return Number.isNaN(num) || num < 0 || num > 100;
    });
    if (invalid) {
      setMappingError('Bobot CPL harus di antara 0 dan 100.');
      return;
    }
    setMappingSaving(true);
    try {
      await cpmkCplMappingController.setForCpmk(
        target.id,
        checked.map((r) => ({ cplId: r.cplId, bobot: r.bobot.trim() === '' ? null : Number(r.bobot) })),
      );
      toast.showToast('Mapping CPMK→CPL disimpan', 'success');
      setMappingCpmk(null);
      invalidate();
    } catch (e: unknown) {
      setMappingError(e instanceof Error ? e.message : 'Gagal menyimpan mapping');
    } finally {
      setMappingSaving(false);
    }
  };

  // ── Step 4: Sub-CPMK quick add + bulk ───────────────────────────────────
  const [subParentId, setSubParentId] = createSignal<number | null>(null);
  const [subDeskripsi, setSubDeskripsi] = createSignal('');
  const [subKode, setSubKode] = createSignal('');
  const [subError, setSubError] = createSignal('');
  const [subSaving, setSubSaving] = createSignal(false);

  const openSubForm = (cpmkId: number) => {
    setSubParentId(cpmkId);
    setSubDeskripsi('');
    setSubKode('');
    setSubError('');
  };

  const handleAddSubCpmk = async () => {
    const parentId = subParentId();
    if (!parentId) return;
    setSubError('');
    const deskripsi = subDeskripsi().trim();
    if (!deskripsi) {
      setSubError('Deskripsi Sub-CPMK wajib diisi.');
      return;
    }
    setSubSaving(true);
    try {
      await subCpmkController.create({ cpmkId: parentId, kode: subKode().trim(), deskripsi });
      toast.showToast('Sub-CPMK berhasil ditambahkan', 'success');
      setSubParentId(null);
      setSubDeskripsi('');
      setSubKode('');
      invalidate();
    } catch (e: unknown) {
      setSubError(e instanceof Error ? e.message : 'Gagal menambah Sub-CPMK');
    } finally {
      setSubSaving(false);
    }
  };

  const [bulkText, setBulkText] = createSignal('');
  const [bulkError, setBulkError] = createSignal('');
  const [bulkResult, setBulkResult] = createSignal('');
  const [bulkSaving, setBulkSaving] = createSignal(false);

  const handleBulkCreate = async () => {
    setBulkError('');
    setBulkResult('');
    if (!selectedMkId()) {
      setBulkError('Pilih mata kuliah terlebih dahulu.');
      return;
    }
    const parsed = parseObeBulkInput(bulkText());
    if (parsed.errors.length > 0) {
      setBulkError(parsed.errors.slice(0, 3).join(' '));
      if (parsed.items.length === 0) return;
    }
    setBulkSaving(true);
    let createdCpmk = 0;
    let createdSub = 0;
    const failures: string[] = [];
    try {
      for (const item of parsed.items) {
        try {
          const cpmk = await cpmkController.create({
            mataKuliahId: selectedMkId(),
            kode: item.kode,
            deskripsi: item.deskripsi,
          });
          createdCpmk++;
          for (const sub of item.subs) {
            try {
              await subCpmkController.create({
                cpmkId: cpmk.id,
                kode: sub.kode,
                deskripsi: sub.deskripsi,
              });
              createdSub++;
            } catch (e: unknown) {
              failures.push(`Sub "${sub.deskripsi.slice(0, 30)}": ${e instanceof Error ? e.message : 'gagal'}`);
            }
          }
        } catch (e: unknown) {
          failures.push(`CPMK "${item.deskripsi.slice(0, 30)}": ${e instanceof Error ? e.message : 'gagal'}`);
        }
      }
      setBulkResult(`Berhasil menambah ${createdCpmk} CPMK dan ${createdSub} Sub-CPMK.`);
      if (failures.length > 0) {
        setBulkError(`${failures.length} item gagal: ${failures.slice(0, 3).join('; ')}`);
      } else {
        setBulkText('');
      }
      invalidate();
    } finally {
      setBulkSaving(false);
    }
  };

  // ── Step 5: RPS topik quick add ─────────────────────────────────────────
  const [showTopikForm, setShowTopikForm] = createSignal(false);
  const [topikPertemuan, setTopikPertemuan] = createSignal(1);
  const [topikJudul, setTopikJudul] = createSignal('');
  const [topikSubIds, setTopikSubIds] = createSignal<number[]>([]);
  const [topikError, setTopikError] = createSignal('');
  const [topikSaving, setTopikSaving] = createSignal(false);

  const openTopikForm = () => {
    setTopikPertemuan(nextPertemuan());
    setTopikJudul('');
    setTopikSubIds([]);
    setTopikError('');
    setShowTopikForm(true);
  };

  const toggleTopikSub = (subCpmkId: number) => {
    const list = topikSubIds();
    setTopikSubIds(list.includes(subCpmkId) ? list.filter((id) => id !== subCpmkId) : [...list, subCpmkId]);
  };

  const handleAddTopik = async () => {
    setTopikError('');
    if (!selectedMkId() || !periodeId()) {
      setTopikError('Pilih program studi dan periode terlebih dahulu.');
      return;
    }
    const judul = topikJudul().trim();
    if (!judul) {
      setTopikError('Topik pertemuan wajib diisi.');
      return;
    }
    setTopikSaving(true);
    try {
      let rpsId = rpsForMk()[0]?.id;
      if (!rpsId) {
        const created = await rpsController.createRps({
          mataKuliahId: selectedMkId(),
          periodeId: periodeId()!,
          deskripsi: '',
          cplProdi: '',
        });
        rpsId = created.id;
      }
      await rpsController.addTopik(rpsId, {
        pertemuanKe: Number(topikPertemuan()),
        topik: judul,
        subCpmkIds: topikSubIds(),
        cpmkItems: [],
      });
      toast.showToast('Topik RPS berhasil ditambahkan', 'success');
      setShowTopikForm(false);
      setTopikJudul('');
      setTopikSubIds([]);
      invalidate();
    } catch (e: unknown) {
      setTopikError(e instanceof Error ? e.message : 'Gagal menambah topik');
    } finally {
      setTopikSaving(false);
    }
  };

  // ── Step 6: Rencana evaluasi ────────────────────────────────────────────
  const [evalNama, setEvalNama] = createSignal('');
  const [evalBobot, setEvalBobot] = createSignal(10);
  const [evalError, setEvalError] = createSignal('');
  const [evalSaving, setEvalSaving] = createSignal(false);

  const handleAddEval = async () => {
    setEvalError('');
    if (!selectedMkId()) {
      setEvalError('Pilih mata kuliah terlebih dahulu.');
      return;
    }
    const nama = evalNama().trim();
    if (!nama) {
      setEvalError('Nama evaluasi wajib diisi.');
      return;
    }
    const bobot = Number(evalBobot());
    if (Number.isNaN(bobot) || bobot <= 0 || bobot > 100) {
      setEvalError('Bobot evaluasi harus di antara 1 dan 100.');
      return;
    }
    if (evalTotalBobot() + bobot > 100) {
      setEvalError(`Total bobot akan menjadi ${evalTotalBobot() + bobot}% (maksimal 100%).`);
      return;
    }
    setEvalSaving(true);
    try {
      await rpsController.createRencanaEvaluasi({
        mataKuliahId: selectedMkId(),
        namaEvaluasi: nama,
        bobotEvaluasi: bobot,
        deskripsi: '',
      });
      toast.showToast('Rencana evaluasi berhasil ditambahkan', 'success');
      setEvalNama('');
      setEvalBobot(10);
      invalidate();
    } catch (e: unknown) {
      setEvalError(e instanceof Error ? e.message : 'Gagal menambah rencana evaluasi');
    } finally {
      setEvalSaving(false);
    }
  };

  const stepNumber = () => step();
  const selectedStep = () => STEPS.find((s) => s.id === step()) ?? STEPS[0];

  return (
    <MainLayout>
      <div class="space-y-5">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h1 class="text-display-sm font-heading font-semibold tracking-tight text-ink dark:text-white">
              Penyusunan Kurikulum OBE
            </h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-400 mt-1">
              Satu alur hulu → hilir: CPL → CPMK → Sub-CPMK → RPS → Evaluasi, dengan Peta OBE live di samping.
            </p>
          </div>
          <ProdiPeriodeFilter />
        </div>

        <Show
          when={prodiId()}
          fallback={
            <Card variant="bordered" padding="lg">
              <p class="text-sm text-secondary-600 dark:text-secondary-300">
                Pilih <strong>Program Studi</strong> pada filter di atas untuk mulai menyusun perangkat kurikulum.
              </p>
            </Card>
          }
        >
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Step navigator */}
            <div class="lg:col-span-3">
              <Card variant="bordered" padding="none" class="overflow-hidden">
                <div class="px-4 py-3 border-b border-hairline dark:border-secondary-800">
                  <p class="text-caption font-semibold uppercase tracking-wider text-secondary-500">Tahapan</p>
                </div>
                <div class="flex flex-col">
                  <For each={STEPS}>
                    {(s) => (
                      <button
                        type="button"
                        class={`w-full text-left px-4 py-3 border-b border-secondary-100 dark:border-secondary-800 last:border-b-0 transition-colors ${
                          stepNumber() === s.id
                            ? 'bg-action-50 dark:bg-brand-900/30'
                            : 'hover:bg-secondary-50 dark:hover:bg-secondary-800/50'
                        }`}
                        onClick={() => setStep(s.id)}
                      >
                        <div class="flex items-center gap-2">
                          <span
                            class={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                              stepNumber() === s.id
                                ? 'bg-action text-white'
                                : 'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300'
                            }`}
                          >
                            {s.id}
                          </span>
                          <span class="text-sm font-semibold text-secondary-800 dark:text-white">{s.title}</span>
                        </div>
                        <p class="text-[11px] text-secondary-500 dark:text-secondary-400 mt-1 ml-8">{s.desc}</p>
                      </button>
                    )}
                  </For>
                </div>
              </Card>
            </div>

            {/* Main step content */}
            <div class="lg:col-span-6">
              <Card variant="bordered" padding="md">
                <div class="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p class="text-caption font-semibold uppercase tracking-wider text-action">
                      Langkah {selectedStep().id} dari {STEPS.length}
                    </p>
                    <h2 class="text-section font-heading font-semibold text-ink dark:text-white mt-0.5">
                      {selectedStep().title}
                    </h2>
                  </div>
                  <Show when={selectedMkLabel()}>
                    <span class="inline-flex items-center rounded-full bg-secondary-100 dark:bg-secondary-800 px-2.5 py-1 text-[11px] font-medium text-secondary-600 dark:text-secondary-300 max-w-[220px] truncate">
                      {selectedMkLabel()}
                    </span>
                  </Show>
                </div>

                {/* STEP 1 */}
                <Show when={step() === 1}>
                  <Show
                    when={map()?.kurikulum}
                    fallback={
                      <div class="rounded-xl border border-warning-200 bg-warning-50 dark:bg-warning-900/20 dark:border-warning-800 p-4 text-sm text-warning-800 dark:text-warning-300">
                        Belum ada kurikulum untuk prodi/periode ini.{' '}
                        <A href="/kurikulum" class="font-semibold underline">
                          Kelola Kurikulum
                        </A>
                      </div>
                    }
                  >
                    <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/60 p-3 mb-4 flex flex-wrap items-center gap-2">
                      <Badge variant="accent">{map()?.kurikulum?.kode}</Badge>
                      <span class="text-sm font-semibold text-secondary-800 dark:text-white">
                        {map()?.kurikulum?.nama}
                      </span>
                      <Show when={map()?.kurikulum?.isAktif}>
                        <Badge variant="success">Aktif</Badge>
                      </Show>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                      <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                        <p class="text-[11px] text-secondary-500">CPL</p>
                        <p class="text-xl font-semibold text-ink dark:text-white">{cplList().length}</p>
                      </div>
                      <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                        <p class="text-[11px] text-secondary-500">CPMK</p>
                        <p class="text-xl font-semibold text-ink dark:text-white">{map()?.cpmk.length ?? 0}</p>
                      </div>
                      <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                        <p class="text-[11px] text-secondary-500">MK</p>
                        <p class="text-xl font-semibold text-ink dark:text-white">{mkList().length}</p>
                      </div>
                      <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                        <p class="text-[11px] text-secondary-500">CPMK terpetakan CPL</p>
                        <p class="text-xl font-semibold text-ink dark:text-white">{mappedCpmkCount()}</p>
                      </div>
                    </div>
                    <div class="flex flex-col gap-2">
                      <For each={mkList()}>
                        {(kmk) => {
                          const mk = () => kmk.mataKuliah;
                          const jmlCpmk = () =>
                            (map()?.cpmk ?? []).filter((c) => c.mataKuliahId === kmk.mataKuliahId).length;
                          const jmlTopik = () =>
                            (map()?.rps ?? [])
                              .filter((r) => r.mataKuliahId === kmk.mataKuliahId)
                              .flatMap((r) => r.topik).length;
                          return (
                            <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3 flex flex-wrap items-center gap-2">
                              <div class="min-w-0 flex-1">
                                <p class="text-sm font-semibold text-secondary-800 dark:text-white">
                                  {mk()?.kode} — {mk()?.nama}
                                </p>
                                <p class="text-[11px] text-secondary-500">
                                  Semester {kmk.semester} · {jmlCpmk()} CPMK · {jmlTopik()} topik RPS
                                </p>
                              </div>
                              <Button
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => goToMkStep(kmk.mataKuliahId, 3)}
                              >
                                Isi CPMK
                              </Button>
                              <Show when={periodeId()}>
                                <A
                                  href={`/rps?mataKuliahId=${kmk.mataKuliahId}&periodeId=${periodeId()}`}
                                  class="inline-flex items-center justify-center px-3 py-1.5 rounded-full text-caption font-medium text-action border border-action hover:bg-action-50 dark:text-action-ondark dark:border-action-ondark transition-colors"
                                >
                                  Buka RPS
                                </A>
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                      <Show when={mkList().length === 0}>
                        <p class="text-sm text-secondary-500">
                          Kurikulum belum memiliki mata kuliah.{' '}
                          <A href="/kurikulum" class="text-action font-semibold underline">
                            Tambahkan di Kurikulum
                          </A>
                        </p>
                      </Show>
                    </div>
                  </Show>
                </Show>

                {/* STEP 2 */}
                <Show when={step() === 2}>
                  <p class="text-xs text-secondary-500 mb-3">
                    CPL Sikap & Keterampilan Umum baku SN-DIKTI dikelola di halaman{' '}
                    <A href="/cpl" class="text-action font-semibold underline">
                      CPL
                    </A>
                    . Tambah cepat di sini untuk CPL pengetahuan/keterampilan khusus.
                  </p>
                  <div class="flex flex-col gap-2 mb-4 max-h-72 overflow-y-auto">
                    <For each={cplList()}>
                      {(c) => (
                        <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-xs font-semibold text-secondary-800 dark:text-white">{c.kode}</span>
                            <Badge size="sm" variant="default">
                              {ASPEK_LABEL[c.aspek] ?? c.aspek}
                            </Badge>
                            <Show when={c.sumber === 'sn_dikti'}>
                              <Badge size="sm" variant="info">
                                SN-DIKTI
                              </Badge>
                            </Show>
                          </div>
                          <p class="text-xs text-secondary-600 dark:text-secondary-300 mt-1">{c.deskripsi}</p>
                        </div>
                      )}
                    </For>
                    <Show when={cplList().length === 0}>
                      <p class="text-sm text-secondary-500">Belum ada CPL untuk prodi ini.</p>
                    </Show>
                  </div>
                  <Show when={canManageCpl()}>
                    <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                      <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">Tambah CPL Cepat</p>
                      <div class="flex flex-col gap-1">
                        <label
                          for="wizard-cpl-deskripsi"
                          class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                        >
                          Deskripsi CPL
                        </label>
                        <textarea
                          id="wizard-cpl-deskripsi"
                          rows="2"
                          class="w-full p-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-action-focus"
                          placeholder="Contoh: Mampu menerapkan pengetahuan matematika dan sains"
                          value={cplDeskripsi()}
                          onInput={(e) => setCplDeskripsi(e.currentTarget.value)}
                        />
                      </div>
                      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div class="flex flex-col gap-1">
                          <label
                            for="wizard-cpl-aspek"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Aspek
                          </label>
                          <select
                            id="wizard-cpl-aspek"
                            class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-xs text-secondary-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus/20"
                            value={cplAspek()}
                            onChange={(e) => setCplAspek(e.currentTarget.value as CplAspek)}
                          >
                            <For each={QUICK_CPL_ASPECS}>
                              {(a) => (
                                <option value={a}>{CPL_ASPEK_OPTIONS.find((o) => o.value === a)?.label ?? a}</option>
                              )}
                            </For>
                          </select>
                        </div>
                        <div class="flex flex-col gap-1">
                          <label
                            for="wizard-cpl-kode"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Kode (opsional)
                          </label>
                          <Input
                            id="wizard-cpl-kode"
                            type="text"
                            placeholder="Otomatis, mis. CPL-001"
                            value={cplKode()}
                            onInput={(e) => setCplKode(e.currentTarget.value)}
                          />
                        </div>
                      </div>
                      <Show when={cplError()}>
                        <p class="text-xs text-danger-600 dark:text-danger-400">{cplError()}</p>
                      </Show>
                      <div class="flex justify-end">
                        <Button
                          variant="primary"
                          size="sm"
                          type="button"
                          loading={cplSaving()}
                          onClick={() => void handleAddCpl()}
                        >
                          Tambah CPL
                        </Button>
                      </div>
                    </div>
                  </Show>
                </Show>

                {/* STEP 3 */}
                <Show when={step() === 3}>
                  <div class="flex flex-col gap-1 mb-3">
                    <label
                      for="wizard-mk-cpmk"
                      class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                    >
                      Mata Kuliah
                    </label>
                    <select
                      id="wizard-mk-cpmk"
                      class="w-full px-3 py-2 rounded-xl border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 text-xs text-secondary-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-action-focus/20"
                      value={selectedMkId() || ''}
                      onChange={(e) => setSelectedMkId(Number(e.currentTarget.value))}
                    >
                      <For each={mkList()}>
                        {(kmk) => (
                          <option value={kmk.mataKuliahId}>
                            {kmk.mataKuliah?.kode} — {kmk.mataKuliah?.nama}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                  <div class="flex flex-col gap-2 mb-4 max-h-72 overflow-y-auto">
                    <For each={cpmkForMk()}>
                      {(c) => (
                        <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                          <div class="flex items-start justify-between gap-2">
                            <div class="min-w-0 flex-1">
                              <p class="text-xs font-semibold text-secondary-800 dark:text-white">{c.kode}</p>
                              <p class="text-xs text-secondary-600 dark:text-secondary-300 mt-0.5">{c.deskripsi}</p>
                            </div>
                            <Show when={canEditCpmk()}>
                              <Button
                                variant="ghost"
                                size="sm"
                                type="button"
                                onClick={() => openMappingModal({ id: c.id, kode: c.kode, deskripsi: c.deskripsi })}
                              >
                                Atur CPL
                              </Button>
                            </Show>
                          </div>
                          <div class="flex flex-wrap gap-1 mt-2">
                            <For each={c.bobotKeCpl}>
                              {(b) => {
                                const cpl = cplList().find((x) => x.id === b.cplId);
                                return (
                                  <Badge size="sm" variant="accent">
                                    {cpl?.kode ?? `CPL #${b.cplId}`}
                                    {c.bobotKeCpl.length > 1 ? ` · ${Math.round(b.normalized * 100)}%` : ''}
                                  </Badge>
                                );
                              }}
                            </For>
                            <Show when={c.bobotKeCpl.length === 0}>
                              <span class="text-[11px] text-warning-600 dark:text-warning-400">
                                Belum dipetakan ke CPL
                              </span>
                            </Show>
                          </div>
                        </div>
                      )}
                    </For>
                    <Show when={cpmkForMk().length === 0}>
                      <p class="text-sm text-secondary-500">Belum ada CPMK untuk mata kuliah ini.</p>
                    </Show>
                  </div>
                  <Show when={canEditCpmk()}>
                    <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                      <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">Tambah CPMK Cepat</p>
                      <div class="flex flex-col gap-1">
                        <label
                          for="wizard-cpmk-deskripsi"
                          class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                        >
                          Deskripsi CPMK
                        </label>
                        <textarea
                          id="wizard-cpmk-deskripsi"
                          rows="2"
                          class="w-full p-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-action-focus"
                          placeholder="Contoh: Mampu menerapkan konsep dasar pemrograman"
                          value={cpmkDeskripsi()}
                          onInput={(e) => setCpmkDeskripsi(e.currentTarget.value)}
                        />
                      </div>
                      <div class="flex flex-col gap-1">
                        <label
                          for="wizard-cpmk-kode"
                          class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                        >
                          Kode (opsional)
                        </label>
                        <Input
                          id="wizard-cpmk-kode"
                          type="text"
                          placeholder="Otomatis, mis. MK101-CPMK-001"
                          value={cpmkKode()}
                          onInput={(e) => setCpmkKode(e.currentTarget.value)}
                        />
                      </div>
                      <Show when={cpmkError()}>
                        <p class="text-xs text-danger-600 dark:text-danger-400">{cpmkError()}</p>
                      </Show>
                      <div class="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" type="button" onClick={() => setStep(4)}>
                          Lanjut ke Sub-CPMK
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          type="button"
                          loading={cpmkSaving()}
                          onClick={() => void handleAddCpmk()}
                        >
                          Tambah CPMK
                        </Button>
                      </div>
                    </div>
                  </Show>
                </Show>

                {/* STEP 4 */}
                <Show when={step() === 4}>
                  <div class="flex flex-col gap-2 mb-4 max-h-72 overflow-y-auto">
                    <For each={mkCpmkDetails() ?? []}>
                      {(c) => (
                        <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                          <div class="flex items-start justify-between gap-2">
                            <div class="min-w-0 flex-1">
                              <p class="text-xs font-semibold text-secondary-800 dark:text-white">{c.kode}</p>
                              <p class="text-xs text-secondary-600 dark:text-secondary-300 mt-0.5">{c.deskripsi}</p>
                            </div>
                            <Show when={canEditCpmk()}>
                              <button
                                type="button"
                                class="text-[11px] font-semibold text-action hover:underline focus:outline-none focus:ring-2 focus:ring-action-focus rounded px-1 shrink-0"
                                onClick={() => openSubForm(c.id)}
                              >
                                + Sub
                              </button>
                            </Show>
                          </div>
                          <div class="flex flex-col gap-1 mt-2">
                            <For each={c.subCpmk ?? []}>
                              {(sub) => (
                                <div class="flex items-start gap-2 text-xs">
                                  <span class="font-medium text-secondary-700 dark:text-secondary-200 shrink-0">
                                    {sub.kode}
                                  </span>
                                  <span class="text-secondary-500 flex-1">{sub.deskripsi}</span>
                                </div>
                              )}
                            </For>
                            <Show when={(c.subCpmk?.length ?? 0) === 0}>
                              <p class="text-[11px] text-secondary-400">Belum ada Sub-CPMK.</p>
                            </Show>
                          </div>
                          <Show when={subParentId() === c.id}>
                            <div class="mt-2 rounded-lg border border-secondary-200 dark:border-secondary-700 bg-secondary-50/70 dark:bg-secondary-800/60 p-2.5 flex flex-col gap-2">
                              <div class="flex flex-col gap-1">
                                <label
                                  for={`wizard-sub-deskripsi-${c.id}`}
                                  class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                                >
                                  Deskripsi Sub-CPMK
                                </label>
                                <textarea
                                  id={`wizard-sub-deskripsi-${c.id}`}
                                  rows="2"
                                  class="w-full p-2 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-action-focus"
                                  value={subDeskripsi()}
                                  onInput={(e) => setSubDeskripsi(e.currentTarget.value)}
                                />
                              </div>
                              <Input
                                type="text"
                                placeholder={`Kode otomatis, mis. ${c.kode}.001`}
                                value={subKode()}
                                onInput={(e) => setSubKode(e.currentTarget.value)}
                              />
                              <Show when={subError()}>
                                <p class="text-[11px] text-danger-600 dark:text-danger-400">{subError()}</p>
                              </Show>
                              <div class="flex justify-end gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  type="button"
                                  onClick={() => {
                                    setSubParentId(null);
                                    setSubError('');
                                  }}
                                >
                                  Batal
                                </Button>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  type="button"
                                  loading={subSaving()}
                                  onClick={() => void handleAddSubCpmk()}
                                >
                                  Tambah Sub-CPMK
                                </Button>
                              </div>
                            </div>
                          </Show>
                        </div>
                      )}
                    </For>
                    <Show when={(mkCpmkDetails() ?? []).length === 0}>
                      <p class="text-sm text-secondary-500">
                        Belum ada CPMK. Tambahkan CPMK dulu di langkah 3 atau gunakan tambah massal di bawah.
                      </p>
                    </Show>
                  </div>
                  <Show when={canEditCpmk()}>
                    <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                      <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                        Tambah CPMK & Sub-CPMK Massal
                      </p>
                      <p class="text-[11px] text-secondary-500">
                        Format: <code class="font-mono">CPMK: deskripsi</code> lalu{' '}
                        <code class="font-mono"> - sub-cpmk</code>. Kode opsional setelah{' '}
                        <code class="font-mono">|</code>.
                      </p>
                      <textarea
                        rows="5"
                        aria-label="Daftar CPMK dan Sub-CPMK massal"
                        class="w-full p-2.5 rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-900 dark:text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-action-focus"
                        placeholder={
                          'CPMK: Mampu menerapkan konsep dasar\n  - Menjelaskan definisi dasar\n  - Mengidentifikasi komponen'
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
                      <div class="flex justify-end">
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
                </Show>

                {/* STEP 5 */}
                <Show when={step() === 5}>
                  <div class="flex items-center justify-between gap-2 mb-3">
                    <p class="text-xs text-secondary-500">
                      Tautkan materi pertemuan ke Sub-CPMK. CPMK induk otomatis diturunkan.
                    </p>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <Show when={periodeId()}>
                        <A
                          href={`/rps?mataKuliahId=${selectedMkId()}&periodeId=${periodeId()}`}
                          class="inline-flex items-center justify-center px-3 py-1.5 rounded-full text-caption font-medium text-action border border-action hover:bg-action-50 dark:text-action-ondark dark:border-action-ondark transition-colors"
                        >
                          Editor RPS
                        </A>
                      </Show>
                      <Show when={canEditRps()}>
                        <Button variant="secondary" size="sm" type="button" onClick={openTopikForm}>
                          + Tambah Topik
                        </Button>
                      </Show>
                    </div>
                  </div>
                  <Show when={showTopikForm()}>
                    <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2 mb-4">
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div class="flex flex-col gap-1">
                          <label
                            for="wizard-topik-pertemuan"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Pertemuan Ke
                          </label>
                          <Input
                            id="wizard-topik-pertemuan"
                            type="number"
                            min="1"
                            value={topikPertemuan()}
                            onInput={(e) => setTopikPertemuan(Number(e.currentTarget.value))}
                          />
                        </div>
                        <div class="flex flex-col gap-1 sm:col-span-2">
                          <label
                            for="wizard-topik-judul"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Topik / Materi
                          </label>
                          <Input
                            id="wizard-topik-judul"
                            type="text"
                            placeholder="Contoh: Pengenalan dan Kontrak Kuliah"
                            value={topikJudul()}
                            onInput={(e) => setTopikJudul(e.currentTarget.value)}
                          />
                        </div>
                      </div>
                      <div class="flex flex-col gap-1 max-h-48 overflow-y-auto rounded-lg border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-900 p-2">
                        <For each={mkCpmkDetails() ?? []}>
                          {(c) => (
                            <div>
                              <p class="text-[11px] font-semibold uppercase tracking-wider text-secondary-400">
                                {c.kode}
                              </p>
                              <Show
                                when={(c.subCpmk?.length ?? 0) > 0}
                                fallback={<p class="text-[11px] text-secondary-400">Belum ada Sub-CPMK.</p>}
                              >
                                <For each={c.subCpmk ?? []}>
                                  {(sub) => (
                                    <label class="flex items-start gap-2 text-xs cursor-pointer px-1 py-0.5">
                                      <input
                                        type="checkbox"
                                        class="mt-0.5"
                                        checked={topikSubIds().includes(sub.id)}
                                        onChange={() => toggleTopikSub(sub.id)}
                                      />
                                      <span class="font-medium text-secondary-700 dark:text-secondary-200 shrink-0">
                                        {sub.kode}
                                      </span>
                                      <span class="text-secondary-500 flex-1">{sub.deskripsi}</span>
                                    </label>
                                  )}
                                </For>
                              </Show>
                            </div>
                          )}
                        </For>
                      </div>
                      <Show when={topikError()}>
                        <p class="text-xs text-danger-600 dark:text-danger-400">{topikError()}</p>
                      </Show>
                      <div class="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" type="button" onClick={() => setShowTopikForm(false)}>
                          Batal
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          type="button"
                          loading={topikSaving()}
                          onClick={() => void handleAddTopik()}
                        >
                          Simpan Topik
                        </Button>
                      </div>
                    </div>
                  </Show>
                  <div class="flex flex-col gap-2 max-h-72 overflow-y-auto">
                    <For each={topikForMk()}>
                      {(t) => (
                        <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3">
                          <div class="flex items-start gap-2">
                            <span class="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-secondary-100 dark:bg-secondary-800 px-1.5 text-[11px] font-semibold text-secondary-600 dark:text-secondary-300">
                              {t.pertemuanKe}
                            </span>
                            <div class="min-w-0 flex-1">
                              <p class="text-xs font-semibold text-secondary-800 dark:text-white">{t.topik}</p>
                              <div class="flex flex-wrap gap-1 mt-1">
                                <For each={t.bobotKeCpmk}>
                                  {(b) => {
                                    const c = map()?.cpmk.find((x) => x.id === b.cpmkId);
                                    return (
                                      <Badge size="sm" variant="default">
                                        {c?.kode ?? `CPMK #${b.cpmkId}`}
                                      </Badge>
                                    );
                                  }}
                                </For>
                                <Show when={t.bobotKeCpmk.length === 0}>
                                  <span class="text-[11px] text-secondary-400">Belum ada CPMK terkait</span>
                                </Show>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </For>
                    <Show when={topikForMk().length === 0}>
                      <p class="text-sm text-secondary-500">Belum ada topik RPS untuk mata kuliah ini.</p>
                    </Show>
                  </div>
                </Show>

                {/* STEP 6 */}
                <Show when={step() === 6}>
                  <div class="flex flex-col gap-2 mb-4">
                    <For each={evals() ?? []}>
                      {(e: RencanaEvaluasi) => (
                        <div class="rounded-xl border border-hairline dark:border-secondary-800 p-3 flex items-center justify-between gap-2">
                          <div>
                            <p class="text-xs font-semibold text-secondary-800 dark:text-white">{e.namaEvaluasi}</p>
                            <Show when={e.deskripsi}>
                              <p class="text-[11px] text-secondary-500">{e.deskripsi}</p>
                            </Show>
                          </div>
                          <Badge variant="accent">{Number(e.bobotEvaluasi)}%</Badge>
                        </div>
                      )}
                    </For>
                    <Show when={(evals() ?? []).length === 0}>
                      <p class="text-sm text-secondary-500">Belum ada rencana evaluasi.</p>
                    </Show>
                    <div class="flex items-center justify-between text-xs">
                      <span class="text-secondary-500">Total bobot</span>
                      <span
                        class={`font-semibold ${
                          evalTotalBobot() === 100
                            ? 'text-success-700 dark:text-success-400'
                            : 'text-warning-700 dark:text-warning-400'
                        }`}
                      >
                        {evalTotalBobot()}%
                      </span>
                    </div>
                  </div>
                  <Show when={canEditRps()}>
                    <div class="rounded-xl border border-action/30 bg-action-50/40 dark:bg-secondary-800 p-3 flex flex-col gap-2">
                      <p class="text-xs font-semibold text-secondary-700 dark:text-secondary-200">
                        Tambah Rencana Evaluasi
                      </p>
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div class="flex flex-col gap-1 sm:col-span-2">
                          <label
                            for="wizard-eval-nama"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Nama Evaluasi
                          </label>
                          <Input
                            id="wizard-eval-nama"
                            type="text"
                            placeholder="Contoh: UTS"
                            value={evalNama()}
                            onInput={(e) => setEvalNama(e.currentTarget.value)}
                          />
                        </div>
                        <div class="flex flex-col gap-1">
                          <label
                            for="wizard-eval-bobot"
                            class="text-[11px] font-medium text-secondary-600 dark:text-secondary-300"
                          >
                            Bobot (%)
                          </label>
                          <Input
                            id="wizard-eval-bobot"
                            type="number"
                            min="1"
                            max="100"
                            value={evalBobot()}
                            onInput={(e) => setEvalBobot(Number(e.currentTarget.value))}
                          />
                        </div>
                      </div>
                      <Show when={evalError()}>
                        <p class="text-xs text-danger-600 dark:text-danger-400">{evalError()}</p>
                      </Show>
                      <div class="flex justify-end">
                        <Button
                          variant="primary"
                          size="sm"
                          type="button"
                          loading={evalSaving()}
                          onClick={() => void handleAddEval()}
                        >
                          Tambah Evaluasi
                        </Button>
                      </div>
                    </div>
                  </Show>
                  <div class="mt-3 flex justify-end">
                    <A
                      href="/peta-obe"
                      class="inline-flex items-center justify-center px-4 py-2 rounded-full text-table font-medium text-action border border-action hover:bg-action-50 dark:text-action-ondark dark:border-action-ondark transition-colors"
                    >
                      Lihat Peta OBE
                    </A>
                  </div>
                </Show>

                {/* Step footer */}
                <div class="flex items-center justify-between gap-2 mt-5 pt-4 border-t border-hairline dark:border-secondary-800">
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    disabled={step() === 1}
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                  >
                    ← Sebelumnya
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    disabled={step() === STEPS.length}
                    onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
                  >
                    Berikutnya →
                  </Button>
                </div>
              </Card>
            </div>

            {/* Peta OBE live sidebar */}
            <div class="lg:col-span-3">
              <Card variant="bordered" padding="md" class="lg:sticky lg:top-4">
                <p class="text-caption font-semibold uppercase tracking-wider text-secondary-500">Peta OBE Live</p>
                <Show
                  when={selectedMkLabel()}
                  fallback={<p class="text-xs text-secondary-500 mt-2">Pilih mata kuliah untuk melihat ringkasan.</p>}
                >
                  <p class="text-xs font-semibold text-secondary-800 dark:text-white mt-1 break-words">
                    {selectedMkLabel()}
                  </p>
                  <div class="mt-4 flex flex-col gap-2">
                    {[
                      { label: 'CPL prodi', value: cplList().length },
                      { label: 'CPMK mata kuliah', value: cpmkForMk().length },
                      { label: 'Sub-CPMK', value: totalSubCpmk() },
                      { label: 'Topik RPS', value: topikForMk().length },
                      { label: 'Rencana evaluasi', value: (evals() ?? []).length },
                    ].map((item) => (
                      <div class="flex items-center justify-between text-xs">
                        <span class="text-secondary-500 dark:text-secondary-400">{item.label}</span>
                        <span class="font-semibold text-secondary-800 dark:text-white tabular-nums">{item.value}</span>
                      </div>
                    ))}
                  </div>
                  <div class="mt-4 pt-3 border-t border-hairline dark:border-secondary-800 flex flex-col gap-1.5">
                    <Show when={cplList().length === 0}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">• Belum ada CPL</p>
                    </Show>
                    <Show when={cpmkForMk().length === 0}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">• Belum ada CPMK</p>
                    </Show>
                    <Show when={cpmkForMk().length > 0 && cpmkForMk().every((c) => c.bobotKeCpl.length === 0)}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">• CPMK belum dipetakan ke CPL</p>
                    </Show>
                    <Show when={cpmkForMk().length > 0 && totalSubCpmk() === 0}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">• Sub-CPMK belum diisi</p>
                    </Show>
                    <Show when={topikForMk().some((t) => t.bobotKeCpmk.length === 0)}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">• Ada topik tanpa CPMK/Sub-CPMK</p>
                    </Show>
                    <Show when={evalTotalBobot() !== 100 && (evals() ?? []).length > 0}>
                      <p class="text-[11px] text-warning-600 dark:text-warning-400">
                        • Total bobot evaluasi {evalTotalBobot()}%
                      </p>
                    </Show>
                    <Show
                      when={
                        cplList().length > 0 &&
                        cpmkForMk().length > 0 &&
                        cpmkForMk().every((c) => c.bobotKeCpl.length > 0) &&
                        totalSubCpmk() > 0 &&
                        topikForMk().length > 0 &&
                        evalTotalBobot() === 100
                      }
                    >
                      <p class="text-[11px] text-success-700 dark:text-success-400">
                        ✓ Perangkat mata kuliah ini sudah lengkap
                      </p>
                    </Show>
                  </div>
                  <div class="mt-4">
                    <A
                      href="/peta-obe"
                      class="inline-flex w-full items-center justify-center px-3 py-2 rounded-full text-caption font-medium text-action border border-action hover:bg-action-50 dark:text-action-ondark dark:border-action-ondark transition-colors"
                    >
                      Buka Peta OBE
                    </A>
                  </div>
                </Show>
              </Card>
            </div>
          </div>
        </Show>

        {/* Modal mapping CPMK → CPL */}
        <Modal
          show={!!mappingCpmk()}
          onClose={() => setMappingCpmk(null)}
          title={`Mapping CPL — ${mappingCpmk()?.kode ?? ''}`}
        >
          <div class="flex flex-col gap-3">
            <p class="text-xs text-secondary-600 dark:text-secondary-300">{mappingCpmk()?.deskripsi}</p>
            <p class="text-[11px] text-secondary-500">
              Centang CPL yang menjadi kontribusi CPMK ini. Bobot CPMK→CPL opsional; kosongkan agar merata.
            </p>
            <div class="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
              <For each={mappingRows()}>
                {(row) => {
                  const cpl = cplList().find((c) => c.id === row.cplId);
                  return (
                    <div class="flex items-center gap-2 rounded-lg border border-hairline dark:border-secondary-800 px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={row.checked}
                        aria-label={`Pilih ${cpl?.kode ?? 'CPL'}`}
                        onChange={() => toggleMappingCpl(row.cplId)}
                      />
                      <div class="min-w-0 flex-1">
                        <span class="text-xs font-semibold text-secondary-800 dark:text-white">{cpl?.kode}</span>
                        <span class="text-xs text-secondary-500 ml-1">{cpl?.deskripsi}</span>
                      </div>
                      <Show when={row.checked}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          placeholder="bobot%"
                          aria-label={`Bobot ke ${cpl?.kode ?? 'CPL'}`}
                          class="w-20 px-2 py-1 rounded border border-secondary-300 dark:border-secondary-600 bg-white dark:bg-secondary-800 text-xs text-secondary-800 dark:text-white"
                          value={row.bobot}
                          onInput={(e) => setMappingBobot(row.cplId, e.currentTarget.value)}
                        />
                      </Show>
                    </div>
                  );
                }}
              </For>
              <Show when={mappingRows().length === 0}>
                <p class="text-xs text-secondary-500">Belum ada CPL. Tambahkan CPL di langkah 2 terlebih dahulu.</p>
              </Show>
            </div>
            <Show when={mappingError()}>
              <p class="text-xs text-danger-600 dark:text-danger-400">{mappingError()}</p>
            </Show>
            <div class="flex justify-end gap-2">
              <Button variant="ghost" size="sm" type="button" onClick={() => setMappingCpmk(null)}>
                Batal
              </Button>
              <Button
                variant="primary"
                size="sm"
                type="button"
                loading={mappingSaving()}
                onClick={() => void handleSaveMapping()}
              >
                Simpan Mapping
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </MainLayout>
  );
}
