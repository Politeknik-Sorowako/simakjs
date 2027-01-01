import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { ProdiPeriodeFilter } from '../components/obe/ProdiPeriodeFilter';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ObeMapData, obeMapController } from '../controllers/obeMapController';
import {
  VersiCompareResult,
  VersiKurikulum,
  VersiStatus,
  versiKurikulumController,
} from '../controllers/versiKurikulumController';

const ASPEK_META: Record<string, { label: string; color: string; dot: string }> = {
  sikap: {
    label: 'Sikap',
    color: 'bg-purple-500/15 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300',
    dot: 'bg-purple-400',
  },
  pengetahuan: {
    label: 'Pengetahuan',
    color: 'bg-blue-500/15 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
    dot: 'bg-blue-400',
  },
  keterampilan_umum: {
    label: 'Keterampilan Umum',
    color: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
    dot: 'bg-emerald-400',
  },
  keterampilan_khusus: {
    label: 'Keterampilan Khusus',
    color: 'bg-orange-500/15 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',
    dot: 'bg-orange-400',
  },
};

const STATUS_LABEL: Record<VersiStatus, string> = {
  draft: 'Draft',
  diajukan: 'Diajukan',
  diperiksa: 'Diperiksa',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dibatalkan: 'Dibatalkan',
};

const STATUS_VARIANT: Record<VersiStatus, 'default' | 'info' | 'success' | 'warning' | 'danger'> = {
  draft: 'default',
  diajukan: 'info',
  diperiksa: 'warning',
  disetujui: 'success',
  ditolak: 'danger',
  dibatalkan: 'default',
};

function formatPersen(v: number): string {
  return `${(v * 100).toFixed(0)}%`;
}

export default function PetaObe() {
  const workspace = useWorkspace();
  const auth = useAuth();
  const toast = useToast();

  const prodiId = () => workspace.selectedProdiId() ?? undefined;
  const periodeId = () => workspace.selectedPeriodeId() ?? undefined;

  const [mapData, { refetch }] = createResource(
    () => ({ prodiId: prodiId(), periodeId: periodeId() }),
    async ({ prodiId: pid, periodeId: per }) => {
      if (!pid) return null;
      return obeMapController.getMap(pid, per);
    },
  );

  const [selectedTopikId, setSelectedTopikId] = createSignal<number | null>(null);
  const [selectedCpmkId, setSelectedCpmkId] = createSignal<number | null>(null);

  const isKurikulumTeam = () => auth.hasRole(['super_admin', 'admin', 'prodi', 'kaprodi']);
  const isWadir1 = () => auth.hasRole(['wadir1', 'super_admin', 'admin']);

  const kurikulumId = () => mapData()?.kurikulum?.id;

  const [versiList, { refetch: refetchVersi }] = createResource(
    () => kurikulumId(),
    async (kid) => {
      if (!kid) return [];
      return versiKurikulumController.getList({ kurikulumId: kid });
    },
  );

  const [showVersiModal, setShowVersiModal] = createSignal(false);
  const [versiNomor, setVersiNomor] = createSignal('');
  const [versiCatatan, setVersiCatatan] = createSignal('');
  const [activeVersiDetail, setActiveVersiDetail] = createSignal<VersiKurikulum | null>(null);
  const [tolakTarget, setTolakTarget] = createSignal<VersiKurikulum | null>(null);
  const [alasanTolak, setAlasanTolak] = createSignal('');
  const [compareA, setCompareA] = createSignal<number>(0);
  const [compareB, setCompareB] = createSignal<number>(0);
  const [compareResult, setCompareResult] = createSignal<VersiCompareResult | null>(null);
  const [busy, setBusy] = createSignal(false);

  const selectedPath = createMemo(() => {
    const data = mapData();
    if (!data) return null;
    const topik = selectedTopikId() ? data.rps.flatMap((r) => r.topik).find((t) => t.id === selectedTopikId()) : null;
    const cpmkId = selectedCpmkId() ?? topik?.bobotKeCpmk[0]?.cpmkId ?? null;
    const cpmk = cpmkId ? data.cpmk.find((c) => c.id === cpmkId) : null;
    const bobotTopik = topik?.bobotKeCpmk.find((b) => b.cpmkId === cpmkId) ?? null;
    const cplRows = cpmk?.bobotKeCpl.map((bc) => ({
      ...bc,
      cpl: data.cpl.find((c) => c.id === bc.cplId) ?? null,
    }));
    return { topik, cpmk, bobotTopik, cplRows: cplRows ?? [], data };
  });

  const aspekCounts = createMemo(() => {
    const data = mapData();
    const counts: Record<string, number> = {};
    for (const c of data?.cpl ?? []) counts[c.aspek] = (counts[c.aspek] ?? 0) + 1;
    return counts;
  });

  async function handleCreateVersi() {
    if (!kurikulumId()) return;
    setBusy(true);
    try {
      await versiKurikulumController.createDraft({
        kurikulumId: kurikulumId()!,
        nomor: versiNomor().trim() || undefined,
        catatanPengajuan: versiCatatan().trim() || undefined,
      });
      toast.showToast('Draft versi kurikulum dibuat', 'success');
      setShowVersiModal(false);
      setVersiNomor('');
      setVersiCatatan('');
      refetchVersi();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal membuat versi', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAjukan(v: VersiKurikulum) {
    setBusy(true);
    try {
      await versiKurikulumController.ajukan(v.id);
      toast.showToast('Versi diajukan ke Wadir 1', 'success');
      refetchVersi();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mengajukan', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSetujui(v: VersiKurikulum) {
    setBusy(true);
    try {
      await versiKurikulumController.setujui(v.id);
      toast.showToast('Versi perangkat kurikulum disetujui', 'success');
      refetchVersi();
      refetch();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menyetujui', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleTolak() {
    const v = tolakTarget();
    if (!v) return;
    if (alasanTolak().trim().length < 5) {
      toast.showToast('Alasan penolakan minimal 5 karakter', 'error');
      return;
    }
    setBusy(true);
    try {
      await versiKurikulumController.tolak(v.id, alasanTolak().trim());
      toast.showToast('Versi ditolak', 'success');
      setTolakTarget(null);
      setAlasanTolak('');
      refetchVersi();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menolak', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCompare() {
    if (!compareA() || !compareB() || compareA() === compareB()) return;
    try {
      setCompareResult(await versiKurikulumController.compare(compareA(), compareB()));
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal membandingkan', 'error');
    }
  }

  async function openVersiDetail(v: VersiKurikulum) {
    try {
      setActiveVersiDetail(await versiKurikulumController.getById(v.id));
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal memuat detail versi', 'error');
      setActiveVersiDetail(v);
    }
  }

  const bobotClass = (norm: number) => {
    if (norm >= 0.5) return 'bg-emerald-500/20 text-emerald-700 dark:bg-emerald-500/30 dark:text-emerald-200';
    if (norm >= 0.25) return 'bg-yellow-500/20 text-yellow-700 dark:bg-yellow-500/25 dark:text-yellow-200';
    if (norm > 0) return 'bg-orange-500/20 text-orange-700 dark:text-orange-200';
    return 'bg-secondary-200/60 text-secondary-600 dark:bg-slate-700/50 dark:text-slate-400';
  };

  return (
    <MainLayout>
      <div class="space-y-6">
        <div class="flex justify-between items-center flex-wrap gap-3">
          <div>
            <h1 class="text-2xl font-bold text-ink dark:text-white">Peta OBE</h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-400">
              Keterhubungan berjenjang berbobot: Materi RPS → CPMK → CPL → Profil Lulusan
            </p>
          </div>
          <Show when={isWadir1()}>
            <Badge variant="info">Mode Review Wakil Direktur 1 — Akademik</Badge>
          </Show>
        </div>

        <ProdiPeriodeFilter />

        <Show
          when={prodiId()}
          fallback={
            <div class="text-secondary-500 dark:text-secondary-400 py-12 text-center">
              Pilih program studi untuk melihat Peta OBE
            </div>
          }
        >
          <Show
            when={!mapData.loading}
            fallback={
              <div class="text-secondary-500 dark:text-secondary-400 py-12 text-center">Memuat peta OBE...</div>
            }
          >
            <Show when={mapData()}>
              {(data) => (
                <div class="space-y-6">
                  {/* Info kurikulum & legenda aspek */}
                  <Card variant="bordered" padding="md">
                    <div class="flex flex-wrap gap-4 items-center justify-between">
                      <div class="text-sm text-secondary-700 dark:text-secondary-300">
                        <Show when={data().kurikulum} fallback={<span>Belum ada kurikulum aktif</span>}>
                          {(k) => (
                            <span>
                              Kurikulum aktif: <span class="text-ink dark:text-white font-medium">{k().nama}</span>{' '}
                              <span class="text-secondary-500 dark:text-secondary-400">({k().kode})</span> · Periode
                              mulai {k().semesterMulai}
                              <Show when={k().isLocked}>
                                <span class="ml-2">🔒 Terkunci (resmi)</span>
                              </Show>
                            </span>
                          )}
                        </Show>
                      </div>
                      <div class="flex flex-wrap gap-2">
                        <For each={Object.entries(ASPEK_META)}>
                          {([key, meta]) => (
                            <span
                              class={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${meta.color}`}
                            >
                              <span class={`w-2 h-2 rounded-full ${meta.dot}`} />
                              {meta.label} ({aspekCounts()[key] ?? 0})
                            </span>
                          )}
                        </For>
                      </div>
                    </div>
                  </Card>

                  {/* Panel Versi & Approval */}
                  <Card variant="bordered" padding="md">
                    <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <h2 class="text-base font-semibold text-ink dark:text-white">
                        Versi &amp; Persetujuan Perangkat Kurikulum
                      </h2>
                      <div class="flex gap-2">
                        <Show when={isKurikulumTeam() && data().kurikulum}>
                          <Button variant="primary" size="sm" onClick={() => setShowVersiModal(true)}>
                            Buat Draft Versi
                          </Button>
                        </Show>
                      </div>
                    </div>
                    <Show
                      when={(versiList() ?? []).length > 0}
                      fallback={
                        <p class="text-sm text-secondary-500 dark:text-secondary-400">
                          Belum ada versi perangkat kurikulum.
                        </p>
                      }
                    >
                      <div class="space-y-2">
                        <For each={versiList() ?? []}>
                          {(v) => (
                            <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-secondary-50 border border-secondary-100 dark:bg-secondary-800/60 dark:border-secondary-700">
                              <div class="flex items-center gap-3 flex-wrap">
                                <span class="font-medium text-ink dark:text-white text-sm">{v.nomor}</span>
                                <Badge variant={STATUS_VARIANT[v.status]}>{STATUS_LABEL[v.status]}</Badge>
                                <Show when={v.alasanTolak}>
                                  <span class="text-xs text-red-300">Alasan: {v.alasanTolak}</span>
                                </Show>
                              </div>
                              <div class="flex gap-2 flex-wrap">
                                <Button variant="ghost" size="sm" onClick={() => openVersiDetail(v)}>
                                  Detail
                                </Button>
                                <Show when={isKurikulumTeam() && v.status === 'draft'}>
                                  <Button variant="primary" size="sm" disabled={busy()} onClick={() => handleAjukan(v)}>
                                    Ajukan
                                  </Button>
                                </Show>
                                <Show when={isWadir1() && (v.status === 'diajukan' || v.status === 'diperiksa')}>
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    disabled={busy()}
                                    onClick={() => handleSetujui(v)}
                                  >
                                    Setujui
                                  </Button>
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    disabled={busy()}
                                    onClick={() => setTolakTarget(v)}
                                  >
                                    Tolak
                                  </Button>
                                </Show>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>

                      <Show when={(versiList() ?? []).filter((v) => v.status === 'disetujui').length >= 2}>
                        <div class="flex flex-wrap items-end gap-2 mt-4 pt-3 border-t border-secondary-200 dark:border-secondary-700">
                          <div class="text-sm text-secondary-700 dark:text-secondary-300">
                            Bandingkan versi disetujui:
                          </div>
                          <select
                            class="px-2 py-1.5 rounded-lg bg-white border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-600 text-ink dark:text-white text-sm"
                            value={compareA()}
                            onChange={(e) => setCompareA(Number(e.currentTarget.value))}
                          >
                            <option value={0}>Versi A</option>
                            <For each={(versiList() ?? []).filter((v) => v.status === 'disetujui')}>
                              {(v) => <option value={v.id}>{v.nomor}</option>}
                            </For>
                          </select>
                          <select
                            class="px-2 py-1.5 rounded-lg bg-white border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-600 text-ink dark:text-white text-sm"
                            value={compareB()}
                            onChange={(e) => setCompareB(Number(e.currentTarget.value))}
                          >
                            <option value={0}>Versi B</option>
                            <For each={(versiList() ?? []).filter((v) => v.status === 'disetujui')}>
                              {(v) => <option value={v.id}>{v.nomor}</option>}
                            </For>
                          </select>
                          <Button variant="secondary" size="sm" onClick={handleCompare}>
                            Bandingkan
                          </Button>
                        </div>
                        <Show when={compareResult()}>
                          {(res) => (
                            <div class="mt-3 text-sm space-y-1 bg-secondary-50 dark:bg-secondary-800/60 rounded-xl p-3">
                              <div class="text-ink dark:text-white font-medium">
                                {res().a.nomor} → {res().b.nomor}
                              </div>
                              <For each={Object.entries(res().diff)}>
                                {([level, d]) => (
                                  <div class="text-secondary-700 dark:text-secondary-300">
                                    <span class="capitalize text-ink dark:text-white">{level}</span>: +
                                    {d.added.join(', ') || '-'} / -{d.removed.join(', ') || '-'} / ~
                                    {d.changed.join(', ') || '-'}
                                  </div>
                                )}
                              </For>
                            </div>
                          )}
                        </Show>
                      </Show>
                    </Show>
                  </Card>

                  {/* Peta hierarkis 4 kolom */}
                  <div class="grid grid-cols-1 xl:grid-cols-4 gap-4">
                    {/* Kolom 1: Materi RPS */}
                    <Card variant="bordered" padding="md">
                      <h2 class="text-sm font-semibold text-ink dark:text-white uppercase tracking-wide mb-3">
                        Materi RPS ({data().rps.reduce((s, r) => s + r.topik.length, 0)} topik)
                      </h2>
                      <div class="space-y-3 max-h-[640px] overflow-y-auto pr-1">
                        <For
                          each={data().rps}
                          fallback={<p class="text-secondary-500 dark:text-secondary-400 text-sm">Belum ada RPS.</p>}
                        >
                          {(r) => (
                            <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/50 border border-secondary-100 dark:border-secondary-700 p-3">
                              <div class="text-xs font-semibold text-action dark:text-action-ondark mb-2">
                                {r.mkKode} · {r.mkNama}
                              </div>
                              <For
                                each={r.topik}
                                fallback={
                                  <p class="text-xs text-secondary-500 dark:text-secondary-400">Belum ada topik</p>
                                }
                              >
                                {(t) => (
                                  <button
                                    type="button"
                                    class={`w-full text-left px-2 py-1.5 rounded-lg mb-1 transition ${
                                      selectedTopikId() === t.id
                                        ? 'bg-action/10 ring-1 ring-action text-ink dark:bg-action/20 dark:text-white'
                                        : 'hover:bg-secondary-100 text-secondary-800 dark:hover:bg-secondary-700/60 dark:text-secondary-200'
                                    }`}
                                    onClick={() => {
                                      setSelectedTopikId(t.id);
                                      setSelectedCpmkId(t.bobotKeCpmk[0]?.cpmkId ?? null);
                                    }}
                                  >
                                    <div class="text-xs">
                                      <span class="text-secondary-500 dark:text-secondary-400 mr-1">
                                        #{t.pertemuanKe}
                                      </span>
                                      {t.topik}
                                    </div>
                                    <div class="flex flex-wrap gap-1 mt-1">
                                      <For each={t.bobotKeCpmk}>
                                        {(b) => (
                                          <span
                                            class={`px-1.5 py-0.5 rounded text-[10px] font-medium ${bobotClass(b.normalized)}`}
                                          >
                                            {data().cpmk.find((c) => c.id === b.cpmkId)?.kode ?? 'CPMK'} ·{' '}
                                            {formatPersen(b.normalized)}
                                          </span>
                                        )}
                                      </For>
                                    </div>
                                  </button>
                                )}
                              </For>
                            </div>
                          )}
                        </For>
                      </div>
                    </Card>

                    {/* Kolom 2: CPMK */}
                    <Card variant="bordered" padding="md">
                      <h2 class="text-sm font-semibold text-ink dark:text-white uppercase tracking-wide mb-3">
                        CPMK ({data().cpmk.length})
                      </h2>
                      <div class="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                        <For
                          each={data().cpmk}
                          fallback={<p class="text-secondary-500 dark:text-secondary-400 text-sm">Belum ada CPMK.</p>}
                        >
                          {(c) => (
                            <button
                              type="button"
                              class={`w-full text-left px-3 py-2 rounded-xl border transition ${
                                selectedCpmkId() === c.id
                                  ? 'bg-action/10 border-action text-ink dark:bg-action/20 dark:text-white'
                                  : 'bg-secondary-50 border-secondary-100 hover:bg-secondary-100 text-secondary-800 dark:bg-secondary-800/40 dark:border-secondary-700 dark:hover:bg-secondary-700/50 dark:text-secondary-200'
                              }`}
                              onClick={() => setSelectedCpmkId(c.id)}
                            >
                              <div class="flex justify-between gap-2">
                                <span class="text-xs font-semibold text-ink dark:text-white">{c.kode}</span>
                                <span class="text-[10px] text-secondary-500 dark:text-secondary-400">{c.mkKode}</span>
                              </div>
                              <div class="text-xs text-secondary-700 dark:text-secondary-300 line-clamp-2 mt-0.5">
                                {c.deskripsi}
                              </div>
                              <div class="flex flex-wrap gap-1 mt-1.5">
                                <For each={c.bobotKeCpl}>
                                  {(b) => (
                                    <span
                                      class={`px-1.5 py-0.5 rounded text-[10px] font-medium ${bobotClass(b.normalized)}`}
                                    >
                                      {data().cpl.find((x) => x.id === b.cplId)?.kode ?? 'CPL'} ·{' '}
                                      {formatPersen(b.normalized)}
                                    </span>
                                  )}
                                </For>
                              </div>
                            </button>
                          )}
                        </For>
                      </div>
                    </Card>

                    {/* Kolom 3: CPL */}
                    <Card variant="bordered" padding="md">
                      <h2 class="text-sm font-semibold text-ink dark:text-white uppercase tracking-wide mb-3">
                        CPL ({data().cpl.length})
                      </h2>
                      <div class="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                        <For
                          each={data().cpl}
                          fallback={<p class="text-secondary-500 dark:text-secondary-400 text-sm">Belum ada CPL.</p>}
                        >
                          {(c) => {
                            const meta = ASPEK_META[c.aspek] ?? ASPEK_META.pengetahuan;
                            return (
                              <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-100 dark:border-secondary-700 p-3">
                                <div class="flex items-center justify-between gap-2">
                                  <span class="text-xs font-semibold text-ink dark:text-white">{c.kode}</span>
                                  <span class={`px-2 py-0.5 rounded-full text-[10px] font-medium ${meta.color}`}>
                                    {meta.label}
                                    <Show when={c.sumber === 'sn_dikti'}> · SN-DIKTI</Show>
                                  </span>
                                </div>
                                <div class="text-xs text-secondary-700 dark:text-secondary-300 mt-1 line-clamp-2">
                                  {c.deskripsi}
                                </div>
                                <div class="flex flex-wrap gap-1 mt-1.5">
                                  <For each={c.bobotKePl}>
                                    {(b) => (
                                      <span
                                        class={`px-1.5 py-0.5 rounded text-[10px] font-medium ${bobotClass(b.normalized)}`}
                                      >
                                        {data().profilLulusan.find((p) => p.id === b.plId)?.kode ?? 'PL'} ·{' '}
                                        {formatPersen(b.normalized)}
                                      </span>
                                    )}
                                  </For>
                                </div>
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </Card>

                    {/* Kolom 4: Profil Lulusan */}
                    <Card variant="bordered" padding="md">
                      <h2 class="text-sm font-semibold text-ink dark:text-white uppercase tracking-wide mb-3">
                        Profil Lulusan ({data().profilLulusan.length})
                      </h2>
                      <div class="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                        <For
                          each={data().profilLulusan}
                          fallback={
                            <p class="text-secondary-500 dark:text-secondary-400 text-sm">Belum ada Profil Lulusan.</p>
                          }
                        >
                          {(p) => (
                            <div class="rounded-xl bg-secondary-50 dark:bg-secondary-800/40 border border-secondary-100 dark:border-secondary-700 p-3">
                              <div class="text-xs font-semibold text-ink dark:text-white">{p.kode}</div>
                              <div class="text-xs text-secondary-700 dark:text-secondary-300 mt-1">{p.deskripsi}</div>
                            </div>
                          )}
                        </For>
                      </div>
                    </Card>
                  </div>

                  {/* Drill-down panel */}
                  <Show when={selectedPath()}>
                    {(path) => (
                      <Card variant="bordered" padding="md">
                        <h3 class="text-base font-semibold text-ink dark:text-white mb-3">Detail Jalur Kontribusi</h3>
                        <div class="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                          <div class="bg-secondary-50 dark:bg-secondary-800/50 rounded-xl p-3">
                            <div class="text-xs text-secondary-500 dark:text-secondary-400 mb-1">Materi RPS</div>
                            <Show
                              when={path().topik}
                              fallback={<span class="text-secondary-500 dark:text-secondary-400">Pilih topik RPS</span>}
                            >
                              {(t) => (
                                <div class="text-ink dark:text-white">
                                  #{t().pertemuanKe} {t().topik}
                                </div>
                              )}
                            </Show>
                          </div>
                          <div class="bg-secondary-50 dark:bg-secondary-800/50 rounded-xl p-3">
                            <div class="text-xs text-secondary-500 dark:text-secondary-400 mb-1">CPMK</div>
                            <Show
                              when={path().cpmk}
                              fallback={<span class="text-secondary-500 dark:text-secondary-400">Pilih CPMK</span>}
                            >
                              {(c) => (
                                <div class="text-ink dark:text-white">
                                  {c().kode}
                                  <Show when={path().bobotTopik}>
                                    <span class="ml-2 text-xs text-secondary-500 dark:text-secondary-400">
                                      bobot {formatPersen(path().bobotTopik!.normalized)}
                                    </span>
                                  </Show>
                                </div>
                              )}
                            </Show>
                          </div>
                          <div class="bg-secondary-50 dark:bg-secondary-800/50 rounded-xl p-3 md:col-span-2">
                            <div class="text-xs text-secondary-500 dark:text-secondary-400 mb-1">
                              Kontribusi CPMK → CPL → PL
                            </div>
                            <Show
                              when={path().cplRows.length > 0}
                              fallback={
                                <span class="text-secondary-500 dark:text-secondary-400">
                                  Belum ada pemetaan ke CPL
                                </span>
                              }
                            >
                              <div class="space-y-1">
                                <For each={path().cplRows}>
                                  {(row) => (
                                    <div class="flex flex-wrap items-center gap-2 text-xs">
                                      <span class="text-ink dark:text-white font-medium">{row.cpl?.kode}</span>
                                      <span class="text-secondary-500 dark:text-secondary-400">
                                        ({ASPEK_META[row.cpl?.aspek ?? '']?.label ?? '-'})
                                      </span>
                                      <span class={`px-1.5 py-0.5 rounded font-medium ${bobotClass(row.normalized)}`}>
                                        CPMK→CPL {formatPersen(row.normalized)}
                                      </span>
                                      <For each={row.cpl?.bobotKePl ?? []}>
                                        {(bp) => (
                                          <span class="px-1.5 py-0.5 rounded bg-secondary-200 text-secondary-700 dark:bg-secondary-700/60 dark:text-secondary-200">
                                            → {data().profilLulusan.find((p) => p.id === bp.plId)?.kode} ·{' '}
                                            {formatPersen(bp.normalized)}
                                          </span>
                                        )}
                                      </For>
                                    </div>
                                  )}
                                </For>
                              </div>
                            </Show>
                          </div>
                        </div>
                        <p class="text-xs text-secondary-500 dark:text-secondary-400 mt-3">
                          Catatan: bobot kontribusi adalah data lokal (dapat direvisi prodi/tim kurikulum); data
                          struktural (CPL/CPMK/Profil Lulusan) dapat disinkronkan dari Feeder dan ditandai 🔒 bila
                          terkunci.
                        </p>
                      </Card>
                    )}
                  </Show>
                </div>
              )}
            </Show>
          </Show>
        </Show>
      </div>

      {/* Modal buat draft versi */}
      <Modal show={showVersiModal()} onClose={() => setShowVersiModal(false)} title="Buat Draft Versi Kurikulum">
        <div class="space-y-4">
          <div>
            <label class="block text-sm text-secondary-700 dark:text-secondary-200 mb-1">Nomor Versi (opsional)</label>
            <input
              class="w-full px-3 py-2 rounded-xl bg-white border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-600 text-ink dark:text-white"
              placeholder="mis. 2026-Ganjil-R2"
              value={versiNomor()}
              onInput={(e) => setVersiNomor(e.currentTarget.value)}
            />
          </div>
          <div>
            <label class="block text-sm text-secondary-700 dark:text-secondary-200 mb-1">Catatan</label>
            <textarea
              class="w-full px-3 py-2 rounded-xl bg-white border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-600 text-ink dark:text-white"
              rows={3}
              value={versiCatatan()}
              onInput={(e) => setVersiCatatan(e.currentTarget.value)}
            />
          </div>
          <div class="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowVersiModal(false)}>
              Batal
            </Button>
            <Button variant="primary" disabled={busy()} onClick={handleCreateVersi}>
              Simpan Draft
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal tolak */}
      <Modal
        show={!!tolakTarget()}
        onClose={() => setTolakTarget(null)}
        title={`Tolak Versi ${tolakTarget()?.nomor ?? ''}`}
      >
        <div class="space-y-4">
          <textarea
            class="w-full px-3 py-2 rounded-xl bg-white border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-600 text-ink dark:text-white"
            rows={3}
            placeholder="Alasan penolakan (minimal 5 karakter)"
            value={alasanTolak()}
            onInput={(e) => setAlasanTolak(e.currentTarget.value)}
          />
          <div class="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTolakTarget(null)}>
              Batal
            </Button>
            <Button variant="danger" disabled={busy()} onClick={handleTolak}>
              Tolak Versi
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal detail versi */}
      <Modal
        show={!!activeVersiDetail()}
        onClose={() => setActiveVersiDetail(null)}
        title={`Detail Versi ${activeVersiDetail()?.nomor ?? ''}`}
        maxWidth="lg"
      >
        <div class="space-y-3 text-sm">
          <div class="flex items-center gap-2">
            <Badge variant={STATUS_VARIANT[activeVersiDetail()?.status ?? 'draft']}>
              {STATUS_LABEL[activeVersiDetail()?.status ?? 'draft']}
            </Badge>
            <Show when={activeVersiDetail()?.snapshotJson}>
              <span class="text-secondary-500 dark:text-secondary-400">Snapshot tersimpan</span>
            </Show>
            <Show when={activeVersiDetail()?.tteUuid}>
              <a
                class="text-action dark:text-action-ondark hover:underline text-xs"
                href={`/verifikasi/${activeVersiDetail()?.tteUuid}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Lihat TTE / Verifikasi QR
              </a>
            </Show>
          </div>
          <div class="text-secondary-700 dark:text-secondary-300">
            Diajukan: {activeVersiDetail()?.diajukanAt ?? '-'} · Disetujui: {activeVersiDetail()?.disetujuiAt ?? '-'}
          </div>
          <Show when={activeVersiDetail()?.alasanTolak}>
            <div class="text-red-300">Alasan: {activeVersiDetail()!.alasanTolak}</div>
          </Show>
          <div>
            <h4 class="text-secondary-700 dark:text-secondary-200 mb-1">Riwayat Status</h4>
            <For each={activeVersiDetail()?.statusLog ?? []}>
              {(l) => (
                <div class="text-xs text-secondary-500 dark:text-secondary-400 border-l-2 border-secondary-300 dark:border-secondary-600 pl-2 mb-1">
                  {STATUS_LABEL[l.keStatus]} · {l.createdAt}
                  <Show when={l.alasan}> — {l.alasan}</Show>
                </div>
              )}
            </For>
          </div>
        </div>
      </Modal>
    </MainLayout>
  );
}
