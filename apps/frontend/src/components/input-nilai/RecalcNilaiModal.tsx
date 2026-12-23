import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import {
  khsController,
  type RecalcApplyResponse,
  type RecalcPreviewItem,
  type RecalcPreviewResponse,
} from '../../controllers/khsController';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface RecalcNilaiModalProps {
  show: boolean;
  onClose: () => void;
  readOnly?: boolean;
  initialPeriodeId?: string;
  initialProdiId?: number | null;
  kelasKuliahId?: number | null;
  kelasLabel?: string;
  periodes?: Array<{ id: string; nama: string; aktif?: boolean }>;
  prodis?: Array<{ id: number; nama: string }>;
  onApplied?: (result: RecalcApplyResponse) => void;
}

type DiffFilter = 'precision' | 'huruf' | 'all';

interface KelasGroup {
  kelasKuliahId: number;
  prodiKode: string;
  kodeMk: string;
  namaMk: string;
  namaKelas: string;
  isLocked: boolean;
  dosenPengampu: string[];
  items: RecalcPreviewItem[];
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function RecalcNilaiModal(props: RecalcNilaiModalProps) {
  const toast = useToast();

  const [periodeId, setPeriodeId] = createSignal('');
  const [prodiId, setProdiId] = createSignal<number | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [preview, setPreview] = createSignal<RecalcPreviewResponse | null>(null);
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);

  const [filterMode, setFilterMode] = createSignal<DiffFilter>('precision');
  const [includeLocked, setIncludeLocked] = createSignal(false);
  const [selectedKrsIds, setSelectedKrsIds] = createSignal<Set<number>>(new Set());
  const [reason, setReason] = createSignal('');
  const [notifyDosen, setNotifyDosen] = createSignal(true);

  const [applying, setApplying] = createSignal(false);
  const [progressDone, setProgressDone] = createSignal(0);
  const [progressTotal, setProgressTotal] = createSignal(0);
  const [applyResult, setApplyResult] = createSignal<RecalcApplyResponse | null>(null);

  const isSingleKelas = () => Boolean(props.kelasKuliahId);

  const loadPreview = async (targetPeriode?: string, targetProdi?: number | null, preserveResult = false) => {
    const kelasId = props.kelasKuliahId ?? undefined;
    const pId = targetPeriode ?? periodeId();
    const prId = targetProdi !== undefined ? targetProdi : prodiId();
    if (!kelasId && !pId) {
      setPreview(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    if (!preserveResult) setApplyResult(null);
    try {
      const res = await khsController.previewPrecisionRecalc({
        kelasKuliahId: kelasId,
        periodeId: kelasId ? undefined : pId,
        prodiId: kelasId ? undefined : (prId ?? undefined),
      });
      setPreview(res);
      // Default selection: hanya PRESISI_FLOAT + kelas DRAFT (belum terkunci).
      const defaults = new Set<number>();
      for (const item of res.items) {
        if (item.kategori === 'PRESISI_FLOAT' && !item.isLocked) {
          defaults.add(item.krsId);
        }
      }
      setSelectedKrsIds(defaults);
    } catch (e: unknown) {
      setPreview(null);
      setErrorMsg(e instanceof Error ? e.message : 'Gagal memuat preview hitung ulang nilai.');
    } finally {
      setLoading(false);
    }
  };

  createEffect(() => {
    if (!props.show) return;
    const initP = props.initialPeriodeId || props.periodes?.find((p) => p.aktif)?.id || props.periodes?.[0]?.id || '';
    const initPr = props.initialProdiId ?? null;
    setPeriodeId(initP);
    setProdiId(initPr);
    setFilterMode('precision');
    setIncludeLocked(false);
    setReason('');
    setNotifyDosen(true);
    setApplyResult(null);
    void loadPreview(initP, initPr);
  });

  const isRowSelectable = (item: RecalcPreviewItem): boolean => {
    if (props.readOnly) return false;
    if (item.kategori !== 'PRESISI_FLOAT') return false;
    if (item.isLocked && !includeLocked()) return false;
    return true;
  };

  const handleToggleIncludeLocked = (checked: boolean) => {
    setIncludeLocked(checked);
    const current = new Set(selectedKrsIds());
    const items = preview()?.items ?? [];
    if (!checked) {
      for (const item of items) {
        if (item.isLocked) current.delete(item.krsId);
      }
    } else {
      for (const item of items) {
        if (item.isLocked && item.kategori === 'PRESISI_FLOAT') {
          current.add(item.krsId);
        }
      }
    }
    setSelectedKrsIds(current);
  };

  const filteredItems = createMemo(() => {
    const items = preview()?.items ?? [];
    const mode = filterMode();
    if (mode === 'precision') return items.filter((i) => i.kategori === 'PRESISI_FLOAT');
    if (mode === 'huruf') return items.filter((i) => i.kategori === 'PRESISI_FLOAT' && i.berubahHuruf);
    return items;
  });

  const groupedClasses = createMemo<KelasGroup[]>(() => {
    const map = new Map<number, KelasGroup>();
    for (const item of filteredItems()) {
      let group = map.get(item.kelasKuliahId);
      if (!group) {
        group = {
          kelasKuliahId: item.kelasKuliahId,
          prodiKode: item.prodiKode,
          kodeMk: item.kodeMk,
          namaMk: item.namaMk,
          namaKelas: item.namaKelas,
          isLocked: item.isLocked,
          dosenPengampu: item.dosenPengampu,
          items: [],
        };
        map.set(item.kelasKuliahId, group);
      }
      group.items.push(item);
    }
    return [...map.values()];
  });

  const selectedItems = createMemo(() => {
    const sel = selectedKrsIds();
    return (preview()?.items ?? []).filter((i) => sel.has(i.krsId) && isRowSelectable(i));
  });

  const hasSelectedLocked = createMemo(() => selectedItems().some((i) => i.isLocked));

  const canSubmit = createMemo(() => {
    if (props.readOnly || applying() || loading()) return false;
    if (selectedItems().length === 0) return false;
    if (hasSelectedLocked() && reason().trim().length < 5) return false;
    return true;
  });

  const toggleRow = (item: RecalcPreviewItem) => {
    if (!isRowSelectable(item)) return;
    setSelectedKrsIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.krsId)) next.delete(item.krsId);
      else next.add(item.krsId);
      return next;
    });
  };

  const toggleGroup = (group: KelasGroup) => {
    const selectable = group.items.filter(isRowSelectable);
    if (selectable.length === 0) return;
    setSelectedKrsIds((prev) => {
      const next = new Set(prev);
      const allSelected = selectable.every((i) => next.has(i.krsId));
      for (const item of selectable) {
        if (allSelected) next.delete(item.krsId);
        else next.add(item.krsId);
      }
      return next;
    });
  };

  const handleDownloadCsv = () => {
    const rows = preview()?.items ?? [];
    if (rows.length === 0) {
      toast.showToast('Tidak ada data selisih untuk diekspor.', 'info');
      return;
    }
    const headers = [
      'Kategori',
      'Periode',
      'Prodi',
      'KodeMK',
      'MataKuliah',
      'Kelas',
      'StatusKelas',
      'DosenPengampu',
      'NIM',
      'NamaMahasiswa',
      'NilaiLama',
      'NilaiBaru',
      'Selisih',
      'HurufLama',
      'HurufBaru',
      'BerubahHuruf',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.kategori,
          r.periodeId,
          r.prodiKode,
          r.kodeMk,
          r.namaMk,
          r.namaKelas,
          r.isLocked ? 'FINAL' : 'DRAFT',
          r.dosenPengampu.join('; '),
          r.nim,
          r.namaMahasiswa,
          r.nilaiLama,
          r.nilaiBaru,
          r.selisih,
          r.hurufLama,
          r.hurufBaru,
          r.berubahHuruf ? 'YA' : 'TIDAK',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    const blob = new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Preview_Hitung_Ulang_${props.kelasKuliahId ? `Kelas_${props.kelasKuliahId}` : periodeId() || 'Nilai'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApply = async () => {
    const targets = selectedItems();
    if (targets.length === 0 || !canSubmit()) return;
    setApplying(true);
    setProgressDone(0);
    setProgressTotal(targets.length);
    setErrorMsg(null);
    try {
      // Kelompokkan per kelasKuliahId agar satu kelas tidak pernah terpecah lintas request
      // (menjaga audit log, riwayat terbaru, dan notifikasi dosen tetap utuh per kelas).
      const byKelas = new Map<number, number[]>();
      for (const item of targets) {
        const list = byKelas.get(item.kelasKuliahId) ?? [];
        list.push(item.krsId);
        byKelas.set(item.kelasKuliahId, list);
      }
      const batches: number[][] = [];
      let currentBatch: number[] = [];
      for (const classIds of byKelas.values()) {
        if (currentBatch.length > 0 && currentBatch.length + classIds.length > 50) {
          batches.push(currentBatch);
          currentBatch = [];
        }
        currentBatch.push(...classIds);
        if (currentBatch.length >= 50) {
          batches.push(currentBatch);
          currentBatch = [];
        }
      }
      if (currentBatch.length > 0) batches.push(currentBatch);

      const result = await khsController.applyPrecisionRecalc(
        {
          krsIds: targets.map((t) => t.krsId),
          batches,
          allowLocked: includeLocked(),
          reason: reason().trim(),
          notifyDosen: notifyDosen(),
        },
        (done, total) => {
          setProgressDone(done);
          setProgressTotal(total);
        },
      );
      setApplyResult(result);
      toast.showToast(
        `Berhasil memperbarui ${result.updatedCount} nilai mahasiswa di ${result.kelasCount} kelas.`,
        'success',
      );
      props.onApplied?.(result);
      await loadPreview(undefined, undefined, true);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Gagal menerapkan hitung ulang nilai.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Modal
      show={props.show}
      onClose={() => {
        if (!applying()) props.onClose();
      }}
      title={
        props.readOnly
          ? `Preview Selisih Presisi Nilai${props.kelasLabel ? ` — ${props.kelasLabel}` : ''}`
          : `Hitung Ulang Presisi Nilai (Round Half Up)${props.kelasLabel ? ` — ${props.kelasLabel}` : ''}`
      }
      maxWidth="2xl"
    >
      <div class="flex flex-col gap-4">
        {/* Filter Periode / Prodi (khusus mode batch) */}
        <Show when={!isSingleKelas()}>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-[#f5f5f7] dark:bg-secondary-800/60 p-3 border border-[#e0e0e0] dark:border-secondary-700">
            <div>
              <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-300 mb-1">
                Periode Akademik
              </label>
              <select
                value={periodeId()}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  setPeriodeId(v);
                  void loadPreview(v, prodiId());
                }}
                class="w-full rounded-xl border border-[#e0e0e0] bg-white px-3 py-2 text-xs font-medium text-[#1d1d1f] dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
              >
                <option value="">-- Pilih Periode --</option>
                <For each={props.periodes || []}>
                  {(p) => (
                    <option value={p.id}>
                      {p.nama} ({p.id}){p.aktif ? ' • Aktif' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-300 mb-1">
                Program Studi
              </label>
              <select
                value={prodiId() ?? ''}
                onChange={(e) => {
                  const v = e.currentTarget.value ? Number(e.currentTarget.value) : null;
                  setProdiId(v);
                  void loadPreview(periodeId(), v);
                }}
                class="w-full rounded-xl border border-[#e0e0e0] bg-white px-3 py-2 text-xs font-medium text-[#1d1d1f] dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
              >
                <option value="">Semua Prodi dalam Cakupan</option>
                <For each={props.prodis || []}>{(pr) => <option value={pr.id}>{pr.nama}</option>}</For>
              </select>
            </div>
            <div class="flex items-end justify-end">
              <button
                type="button"
                disabled={loading()}
                onClick={() => void loadPreview()}
                class="px-4 py-2 rounded-full border border-[#e0e0e0] bg-white text-xs font-semibold text-[#1d1d1f] hover:bg-secondary-100 active:scale-95 transition-all disabled:opacity-50 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
              >
                {loading() ? 'Memindai...' : '↻ Pindai Ulang'}
              </button>
            </div>
          </div>
        </Show>

        {/* Hasil Terapkan */}
        <Show when={applyResult()}>
          {(res) => (
            <div class="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900/50 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <span class="font-semibold">
                ✓ {res().updatedCount} nilai mahasiswa di {res().kelasCount} kelas berhasil diperbarui
                {res().hurufChangedCount > 0 ? ` (${res().hurufChangedCount} berubah huruf mutu)` : ''}.
                {res().notifiedDosenCount > 0 ? ` Notifikasi dikirim ke ${res().notifiedDosenCount} dosen.` : ''}
              </span>
              <Show when={res().skippedCount > 0}>
                <span class="text-[11px] opacity-80">{res().skippedCount} dilewati (override/tidak berubah)</span>
              </Show>
            </div>
          )}
        </Show>

        {/* Error */}
        <Show when={errorMsg()}>
          <div class="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900/50 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
            ⚠ {errorMsg()}
          </div>
        </Show>

        {/* KPI Summary Strip */}
        <Show when={preview()}>
          {(data) => (
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div class="rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-[#fafafc] dark:bg-secondary-800/50 px-3.5 py-2.5">
                <p class="text-[11px] text-secondary-500">KRS Diperiksa</p>
                <p class="text-lg font-bold text-[#1d1d1f] dark:text-white">{data().summary.totalAudited}</p>
              </div>
              <div class="rounded-2xl border border-brand-200 dark:border-brand-800 bg-action-50/70 dark:bg-brand-950/30 px-3.5 py-2.5">
                <p class="text-[11px] text-action dark:text-brand-300">Selisih Presisi Float</p>
                <p class="text-lg font-bold text-action dark:text-brand-200">{data().summary.precisionFloatCount}</p>
              </div>
              <div
                class={`rounded-2xl border px-3.5 py-2.5 ${
                  data().summary.hurufChangedCount > 0
                    ? 'border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900/50'
                    : 'border-[#e0e0e0] bg-[#fafafc] dark:bg-secondary-800/50 dark:border-secondary-700'
                }`}
              >
                <p
                  class={`text-[11px] ${data().summary.hurufChangedCount > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-secondary-500'}`}
                >
                  Berubah Huruf Mutu
                </p>
                <p
                  class={`text-lg font-bold ${data().summary.hurufChangedCount > 0 ? 'text-rose-700 dark:text-rose-200' : 'text-[#1d1d1f] dark:text-white'}`}
                >
                  {data().summary.hurufChangedCount}
                </p>
              </div>
              <div class="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5">
                <p class="text-[11px] text-amber-700 dark:text-amber-300">Baris Kelas FINAL</p>
                <p class="text-lg font-bold text-amber-800 dark:text-amber-200">{data().summary.lockedCount}</p>
              </div>
            </div>
          )}
        </Show>

        {/* Toolbar Filter & pengaman */}
        <Show when={preview() && (preview()?.items.length ?? 0) > 0}>
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="inline-flex items-center rounded-full bg-[#f5f5f7] dark:bg-secondary-800 p-0.5 border border-[#e0e0e0] dark:border-secondary-700 text-[11px]">
              <button
                type="button"
                onClick={() => setFilterMode('precision')}
                class={`px-3 py-1 rounded-full font-semibold transition-all ${
                  filterMode() === 'precision'
                    ? 'bg-white dark:bg-secondary-900 text-action shadow-xs'
                    : 'text-secondary-600 dark:text-secondary-300'
                }`}
              >
                Presisi Float ({preview()?.summary.precisionFloatCount ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('huruf')}
                class={`px-3 py-1 rounded-full font-semibold transition-all ${
                  filterMode() === 'huruf'
                    ? 'bg-white dark:bg-secondary-900 text-rose-600 shadow-xs'
                    : 'text-secondary-600 dark:text-secondary-300'
                }`}
              >
                Berubah Huruf ({preview()?.summary.hurufChangedCount ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                class={`px-3 py-1 rounded-full font-semibold transition-all ${
                  filterMode() === 'all'
                    ? 'bg-white dark:bg-secondary-900 text-[#1d1d1f] dark:text-white shadow-xs'
                    : 'text-secondary-600 dark:text-secondary-300'
                }`}
              >
                Semua Diff ({preview()?.summary.totalDiff ?? 0})
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <Show when={!props.readOnly && (preview()?.summary.lockedCount ?? 0) > 0}>
                <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeLocked()}
                    onChange={(e) => handleToggleIncludeLocked(e.currentTarget.checked)}
                    class="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Sertakan kelas terkunci (FINAL)</span>
                </label>
              </Show>
              <button
                type="button"
                onClick={handleDownloadCsv}
                class="px-3.5 py-1.5 rounded-full border border-[#e0e0e0] bg-white hover:bg-secondary-100 text-xs font-semibold text-[#1d1d1f] active:scale-95 transition-all dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
              >
                Unduh CSV Preview
              </button>
            </div>
          </div>
        </Show>

        {/* Tabel Diff Terkelompok per Kelas */}
        <Show
          when={!loading()}
          fallback={
            <div class="py-10 text-center text-xs text-secondary-500">
              Menghitung ulang dan membandingkan nilai eksak Round Half Up...
            </div>
          }
        >
          <Show
            when={groupedClasses().length > 0}
            fallback={
              <div class="rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-[#fafafc] dark:bg-secondary-800/40 py-10 px-4 text-center text-xs text-secondary-500">
                <Show when={(preview()?.items.length ?? 0) === 0} fallback="Tidak ada baris pada filter ini.">
                  Seluruh nilai yang tersimpan sudah konsisten dengan pembulatan eksak Round Half Up.
                </Show>
              </div>
            }
          >
            <div class="max-h-[42vh] overflow-y-auto flex flex-col gap-3 pr-1">
              <For each={groupedClasses()}>
                {(group) => {
                  const groupSelectable = () => group.items.filter(isRowSelectable);
                  const allGroupChecked = () =>
                    groupSelectable().length > 0 && groupSelectable().every((i) => selectedKrsIds().has(i.krsId));
                  return (
                    <div class="rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-white dark:bg-secondary-900 overflow-hidden">
                      <div class="px-4 py-2.5 bg-[#fafafc] dark:bg-secondary-800/60 border-b border-[#e0e0e0] dark:border-secondary-700 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2.5">
                          <Show when={!props.readOnly}>
                            <input
                              type="checkbox"
                              disabled={groupSelectable().length === 0}
                              checked={allGroupChecked()}
                              onChange={() => toggleGroup(group)}
                              class="rounded border-secondary-300 text-action focus:ring-action disabled:opacity-40"
                            />
                          </Show>
                          <div class="flex flex-col">
                            <span class="text-xs font-bold text-[#1d1d1f] dark:text-white">
                              [{group.prodiKode}] {group.kodeMk} — {group.namaMk} ({group.namaKelas})
                            </span>
                            <Show when={group.dosenPengampu.length > 0}>
                              <span class="text-[11px] text-secondary-500">
                                Dosen: {group.dosenPengampu.join(', ')}
                              </span>
                            </Show>
                          </div>
                        </div>
                        <span
                          class={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            group.isLocked
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50'
                              : 'bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                          }`}
                        >
                          {group.isLocked ? 'FINAL (Terkunci)' : 'DRAFT'}
                        </span>
                      </div>

                      <div class="overflow-x-auto">
                        <table class="min-w-full text-xs">
                          <thead class="bg-white dark:bg-secondary-900 text-secondary-500 border-b border-[#f0f0f0] dark:border-secondary-800">
                            <tr>
                              <Show when={!props.readOnly}>
                                <th class="w-10 px-3 py-2 text-center" />
                              </Show>
                              <th class="px-3 py-2 text-left font-semibold">NIM</th>
                              <th class="px-3 py-2 text-left font-semibold">Mahasiswa</th>
                              <th class="px-3 py-2 text-center font-semibold">Nilai Lama → Baru</th>
                              <th class="px-3 py-2 text-center font-semibold">Selisih</th>
                              <th class="px-3 py-2 text-center font-semibold">Huruf</th>
                              <th class="px-3 py-2 text-center font-semibold">Kategori</th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-[#f0f0f0] dark:divide-secondary-800">
                            <For each={group.items}>
                              {(item) => {
                                const selectable = () => isRowSelectable(item);
                                return (
                                  <tr
                                    class={
                                      item.kategori !== 'PRESISI_FLOAT'
                                        ? 'opacity-60 bg-[#fafafc] dark:bg-secondary-800/30'
                                        : ''
                                    }
                                  >
                                    <Show when={!props.readOnly}>
                                      <td class="px-3 py-2 text-center">
                                        <input
                                          type="checkbox"
                                          disabled={!selectable()}
                                          checked={selectedKrsIds().has(item.krsId) && selectable()}
                                          onChange={() => toggleRow(item)}
                                          class="rounded border-secondary-300 text-action focus:ring-action disabled:opacity-40"
                                        />
                                      </td>
                                    </Show>
                                    <td class="px-3 py-2 font-mono text-secondary-600 dark:text-secondary-300">
                                      {item.nim}
                                    </td>
                                    <td class="px-3 py-2 font-medium text-[#1d1d1f] dark:text-white">
                                      {item.namaMahasiswa}
                                    </td>
                                    <td class="px-3 py-2 text-center font-mono">
                                      <span class="text-secondary-500">{item.nilaiLama}</span>
                                      <span class="mx-1 text-secondary-400">→</span>
                                      <span class="font-bold text-[#1d1d1f] dark:text-white">{item.nilaiBaru}</span>
                                    </td>
                                    <td class="px-3 py-2 text-center">
                                      <span class="px-2 py-0.5 rounded-full bg-action-50 text-action font-mono font-bold text-[11px] dark:bg-brand-950/50 dark:text-brand-300">
                                        {item.selisih}
                                      </span>
                                    </td>
                                    <td class="px-3 py-2 text-center">
                                      <Show
                                        when={item.berubahHuruf}
                                        fallback={
                                          <span class="text-secondary-600 dark:text-secondary-300 font-semibold">
                                            {item.hurufLama}
                                          </span>
                                        }
                                      >
                                        <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] dark:bg-rose-950/50 dark:text-rose-300">
                                          {item.hurufLama} → {item.hurufBaru}
                                        </span>
                                      </Show>
                                    </td>
                                    <td class="px-3 py-2 text-center">
                                      <Show
                                        when={item.kategori === 'PRESISI_FLOAT'}
                                        fallback={
                                          <span
                                            class="px-2 py-0.5 rounded-full bg-secondary-200/80 text-secondary-700 text-[10px] font-semibold dark:bg-secondary-700 dark:text-secondary-200"
                                            title="Baris override manual / impor legacy tidak ditimpa otomatis"
                                          >
                                            Override M1 (Dilewati)
                                          </span>
                                        }
                                      >
                                        <span class="px-2 py-0.5 rounded-full bg-action-50 text-action text-[10px] font-semibold dark:bg-brand-950/50 dark:text-brand-300">
                                          Presisi Float
                                        </span>
                                      </Show>
                                    </td>
                                  </tr>
                                );
                              }}
                            </For>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </Show>

        {/* Form Konfirmasi & Footer */}
        <Show
          when={!props.readOnly}
          fallback={
            <div class="flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e0e0] dark:border-secondary-700 pt-3">
              <p class="text-[11px] text-secondary-500">
                Mode tinjauan (read-only). Hubungi Admin atau Pengelola Prodi untuk menerapkan hitung ulang presisi pada
                kelas yang telah terkunci.
              </p>
              <Button variant="secondary" onClick={props.onClose}>
                Tutup
              </Button>
            </div>
          }
        >
          <div class="border-t border-[#e0e0e0] dark:border-secondary-700 pt-3 flex flex-col gap-3">
            <Show when={selectedItems().length > 0}>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label class="block text-[11px] font-semibold text-secondary-600 dark:text-secondary-300 mb-1">
                    Alasan / Catatan Koreksi
                    <Show when={hasSelectedLocked()}>
                      <span class="text-rose-600 ml-1">* wajib (min. 5 karakter untuk kelas FINAL)</span>
                    </Show>
                  </label>
                  <input
                    type="text"
                    value={reason()}
                    onInput={(e) => setReason(e.currentTarget.value)}
                    placeholder="Contoh: Penyesuaian presisi pembulatan Round Half Up"
                    class="w-full rounded-xl border border-[#e0e0e0] bg-white px-3 py-2 text-xs text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-action-focus/25 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <div class="flex items-center sm:pt-6">
                  <label class="inline-flex items-center gap-2 text-xs font-medium text-[#1d1d1f] dark:text-secondary-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={notifyDosen()}
                      onChange={(e) => setNotifyDosen(e.currentTarget.checked)}
                      class="rounded border-secondary-300 text-action focus:ring-action"
                    />
                    <span>Kirim notifikasi ke dosen pengampu kelas terdampak</span>
                  </label>
                </div>
              </div>
            </Show>

            <Show when={applying()}>
              <div class="flex flex-col gap-1">
                <div class="flex justify-between text-[11px] font-semibold text-action">
                  <span>Menerapkan hitung ulang...</span>
                  <span>
                    {progressDone()} / {progressTotal()}
                  </span>
                </div>
                <div class="h-1.5 w-full rounded-full bg-secondary-200 dark:bg-secondary-800 overflow-hidden">
                  <div
                    class="h-full bg-action transition-all duration-200"
                    style={{
                      width: `${progressTotal() > 0 ? Math.round((progressDone() / progressTotal()) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </Show>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] text-secondary-500">
                Terpilih: <strong class="text-[#1d1d1f] dark:text-white">{selectedItems().length}</strong> baris
                PRESISI_FLOAT
                <Show when={hasSelectedLocked()}>
                  <span class="ml-1.5 text-amber-700 dark:text-amber-300 font-semibold">(termasuk kelas FINAL)</span>
                </Show>
              </span>
              <div class="flex items-center gap-2">
                <Button variant="secondary" disabled={applying()} onClick={props.onClose}>
                  Tutup
                </Button>
                <button
                  type="button"
                  disabled={!canSubmit()}
                  onClick={() => void handleApply()}
                  class="px-5 py-2 rounded-full bg-action text-white text-xs font-semibold hover:bg-action-focus active:scale-95 transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {applying() ? 'Memproses...' : `Terapkan Hitung Ulang (${selectedItems().length})`}
                </button>
              </div>
            </div>
          </div>
        </Show>
      </div>
    </Modal>
  );
}
