import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import {
  khsController,
  type RecalcApplyResponse,
  type RecalcPreviewItem,
  type RecalcPreviewResponse,
} from '../../controllers/khsController';
import {
  exportRecalcItemsToCsv,
  exportRecalcItemsToExcel,
  exportRecalcItemsToPdf,
} from '../../utils/export-recalc-nilai';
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
type ViewMode = 'grouped' | 'flat';
type DownloadScope = 'filtered' | 'selected' | 'all';

interface KelasGroup {
  kelasKuliahId: number;
  prodiKode: string;
  kodeMk: string;
  namaMk: string;
  namaKelas: string;
  isLocked: boolean;
  dosenPengampu: string[];
  hurufChangedCount: number;
  items: RecalcPreviewItem[];
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function isNegativeDelta(selisih: string): boolean {
  return selisih.trim().startsWith('-');
}

function deltaBadgeClass(selisih: string): string {
  if (isNegativeDelta(selisih)) {
    return 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800';
  }
  return 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800';
}

export default function RecalcNilaiModal(props: RecalcNilaiModalProps) {
  const toast = useToast();
  let downloadMenuRef: HTMLDivElement | undefined;

  const [periodeId, setPeriodeId] = createSignal('');
  const [prodiId, setProdiId] = createSignal<number | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [preview, setPreview] = createSignal<RecalcPreviewResponse | null>(null);
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);

  const [filterMode, setFilterMode] = createSignal<DiffFilter>('precision');
  const [viewMode, setViewMode] = createSignal<ViewMode>('grouped');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [currentPage, setCurrentPage] = createSignal(1);
  const [pageSize, setPageSize] = createSignal(5);
  const [collapsedKelasIds, setCollapsedKelasIds] = createSignal<Set<number>>(new Set());

  const [includeLocked, setIncludeLocked] = createSignal(false);
  const [selectedKrsIds, setSelectedKrsIds] = createSignal<Set<number>>(new Set());
  const [reason, setReason] = createSignal('');
  const [notifyDosen, setNotifyDosen] = createSignal(true);

  const [downloadMenuOpen, setDownloadMenuOpen] = createSignal(false);
  const [downloadScope, setDownloadScope] = createSignal<DownloadScope>('filtered');

  const [applying, setApplying] = createSignal(false);
  const [progressDone, setProgressDone] = createSignal(0);
  const [progressTotal, setProgressTotal] = createSignal(0);
  const [applyResult, setApplyResult] = createSignal<RecalcApplyResponse | null>(null);

  const isSingleKelas = () => Boolean(props.kelasKuliahId);

  const isRowSelectable = (item: RecalcPreviewItem): boolean => {
    if (props.readOnly) return false;
    if (item.kategori !== 'PRESISI_FLOAT') return false;
    if (item.isLocked && !includeLocked()) return false;
    return true;
  };

  const handleOutsideClick = (e: MouseEvent) => {
    if (downloadMenuOpen() && downloadMenuRef && !downloadMenuRef.contains(e.target as Node)) {
      setDownloadMenuOpen(false);
    }
  };

  onMount(() => {
    document.addEventListener('mousedown', handleOutsideClick);
  });

  onCleanup(() => {
    document.removeEventListener('mousedown', handleOutsideClick);
  });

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
      setCurrentPage(1);
      setCollapsedKelasIds(new Set<number>());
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
    const single = Boolean(props.kelasKuliahId);
    const initP = props.initialPeriodeId || props.periodes?.find((p) => p.aktif)?.id || props.periodes?.[0]?.id || '';
    const initPr = props.initialProdiId ?? null;
    setPeriodeId(initP);
    setProdiId(initPr);
    setFilterMode('precision');
    setViewMode(single ? 'flat' : 'grouped');
    setPageSize(single ? 25 : 5);
    setSearchQuery('');
    setCurrentPage(1);
    setCollapsedKelasIds(new Set<number>());
    setIncludeLocked(false);
    setReason('');
    setNotifyDosen(true);
    setDownloadMenuOpen(false);
    setDownloadScope('filtered');
    setApplyResult(null);
    void loadPreview(initP, initPr);
  });

  const handleChangeViewMode = (mode: ViewMode) => {
    if (viewMode() === mode) return;
    setViewMode(mode);
    setPageSize(mode === 'grouped' ? 5 : 25);
    setCurrentPage(1);
  };

  const handleChangeFilter = (mode: DiffFilter) => {
    setFilterMode(mode);
    setCurrentPage(1);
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
    const query = searchQuery().trim().toLowerCase();

    return items.filter((item) => {
      if (mode === 'precision' && item.kategori !== 'PRESISI_FLOAT') return false;
      if (mode === 'huruf' && !(item.kategori === 'PRESISI_FLOAT' && item.berubahHuruf)) return false;
      if (!query) return true;
      const haystack = [
        item.nim,
        item.namaMahasiswa,
        item.kodeMk,
        item.namaMk,
        item.namaKelas,
        item.prodiKode,
        item.dosenPengampu.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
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
          hurufChangedCount: 0,
          items: [],
        };
        map.set(item.kelasKuliahId, group);
      }
      if (item.berubahHuruf) group.hurufChangedCount += 1;
      group.items.push(item);
    }
    return [...map.values()];
  });

  const pageSizeOptions = createMemo(() => (viewMode() === 'grouped' ? [3, 5, 10, 20] : [10, 25, 50, 100]));

  const totalItemsForPaging = createMemo(() =>
    viewMode() === 'grouped' ? groupedClasses().length : filteredItems().length,
  );

  const totalPages = createMemo(() => Math.max(1, Math.ceil(totalItemsForPaging() / pageSize())));

  const safePage = createMemo(() => Math.min(Math.max(1, currentPage()), totalPages()));

  const pageStartIndex = createMemo(() => (totalItemsForPaging() === 0 ? 0 : (safePage() - 1) * pageSize() + 1));
  const pageEndIndex = createMemo(() => Math.min(safePage() * pageSize(), totalItemsForPaging()));

  const pagedGroups = createMemo(() => {
    const start = (safePage() - 1) * pageSize();
    return groupedClasses().slice(start, start + pageSize());
  });

  const pagedFlatItems = createMemo(() => {
    const start = (safePage() - 1) * pageSize();
    return filteredItems().slice(start, start + pageSize());
  });

  const paginationNumbers = createMemo(() => getPageNumbers(safePage(), totalPages()));

  const selectedItems = createMemo(() => {
    const sel = selectedKrsIds();
    return (preview()?.items ?? []).filter((i) => sel.has(i.krsId) && isRowSelectable(i));
  });

  const filteredSelectableItems = createMemo(() => filteredItems().filter(isRowSelectable));

  const allFilteredSelected = createMemo(() => {
    const list = filteredSelectableItems();
    const sel = selectedKrsIds();
    return list.length > 0 && list.every((i) => sel.has(i.krsId));
  });

  const allCurrentPageCollapsed = createMemo(() => {
    const groups = pagedGroups();
    if (groups.length === 0) return false;
    const collapsed = collapsedKelasIds();
    return groups.every((g) => collapsed.has(g.kelasKuliahId));
  });

  const downloadTargetItems = createMemo(() => {
    const scope = downloadScope();
    if (scope === 'selected') return selectedItems();
    if (scope === 'all') return preview()?.items ?? [];
    return filteredItems();
  });

  const hasSelectedLocked = createMemo(() => selectedItems().some((i) => i.isLocked));

  const canSubmit = createMemo(() => {
    if (props.readOnly || applying() || loading()) return false;
    if (selectedItems().length === 0) return false;
    if (hasSelectedLocked() && reason().trim().length < 5) return false;
    return true;
  });

  const activePeriodeLabel = createMemo(() => {
    const p = props.periodes?.find((item) => item.id === periodeId());
    return p ? `${p.nama} (${p.id})` : periodeId() || '-';
  });

  const activeProdiLabel = createMemo(() => {
    const pr = props.prodis?.find((item) => item.id === prodiId());
    return pr ? pr.nama : 'Semua Prodi dalam Cakupan';
  });

  const scopeLabelText = createMemo(() => {
    const scope = downloadScope();
    if (scope === 'selected') return 'Hanya baris terpilih';
    if (scope === 'all') return 'Seluruh hasil pindai (semua diff)';
    if (filterMode() === 'precision') return 'Filter aktif: Presisi Float';
    if (filterMode() === 'huruf') return 'Filter aktif: Berubah Huruf';
    return 'Filter aktif: Semua Diff';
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

  const handleSelectAllFiltered = () => {
    const selectable = filteredSelectableItems();
    if (selectable.length === 0) return;
    setSelectedKrsIds((prev) => {
      const next = new Set(prev);
      for (const item of selectable) {
        next.add(item.krsId);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedKrsIds(new Set<number>());
  };

  const toggleCollapseGroup = (kelasKuliahId: number) => {
    setCollapsedKelasIds((prev) => {
      const next = new Set(prev);
      if (next.has(kelasKuliahId)) next.delete(kelasKuliahId);
      else next.add(kelasKuliahId);
      return next;
    });
  };

  const handleToggleCollapseAllPage = () => {
    const groups = pagedGroups();
    if (groups.length === 0) return;
    const collapseAll = !allCurrentPageCollapsed();
    setCollapsedKelasIds((prev) => {
      const next = new Set(prev);
      for (const g of groups) {
        if (collapseAll) next.add(g.kelasKuliahId);
        else next.delete(g.kelasKuliahId);
      }
      return next;
    });
  };

  const buildDownloadFilename = () => {
    const base = props.kelasKuliahId
      ? `Nilai_Terdampak_Kelas_${props.kelasKuliahId}`
      : `Nilai_Terdampak_${periodeId() || 'Nilai'}`;
    return `${base}_${downloadScope()}`;
  };

  const handleDownload = (format: 'xlsx' | 'csv' | 'pdf') => {
    const rows = downloadTargetItems();
    if (rows.length === 0) {
      toast.showToast('Tidak ada data nilai terdampak pada cakupan yang dipilih.', 'info');
      return;
    }
    const filename = buildDownloadFilename();
    try {
      if (format === 'xlsx') {
        exportRecalcItemsToExcel(
          rows,
          {
            periodeLabel: activePeriodeLabel(),
            prodiLabel: activeProdiLabel(),
            kelasLabel: props.kelasLabel,
            scopeLabel: scopeLabelText(),
            summary: preview()?.summary,
          },
          filename,
        );
        toast.showToast(`Berhasil mengunduh ${rows.length} baris ke Excel (.xlsx).`, 'success');
      } else if (format === 'csv') {
        exportRecalcItemsToCsv(rows, filename);
        toast.showToast(`Berhasil mengunduh ${rows.length} baris ke CSV.`, 'success');
      } else {
        exportRecalcItemsToPdf(
          rows,
          {
            title: 'Daftar Nilai Terdampak Hitung Ulang Presisi',
            subtitle: `${props.kelasLabel || activeProdiLabel()} · Periode ${activePeriodeLabel()} · ${scopeLabelText()} (${rows.length} baris)`,
          },
          filename,
        );
        toast.showToast(`Berhasil mengunduh ${rows.length} baris ke PDF.`, 'success');
      }
      setDownloadMenuOpen(false);
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mengekspor data nilai terdampak.', 'error');
    }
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

        {/* KPI Summary Strip (Interactive Quick-Filters) */}
        <Show when={preview()}>
          {(data) => (
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => handleChangeFilter('all')}
                class={`text-left rounded-2xl border px-3.5 py-2.5 transition-all active:scale-[0.98] ${
                  filterMode() === 'all'
                    ? 'border-[#1d1d1f] ring-2 ring-[#1d1d1f]/15 bg-[#fafafc] dark:border-white dark:bg-secondary-800'
                    : 'border-[#e0e0e0] bg-[#fafafc] hover:border-secondary-400 dark:border-secondary-700 dark:bg-secondary-800/50'
                }`}
              >
                <p class="text-[11px] text-secondary-500">KRS Diperiksa</p>
                <p class="text-lg font-bold text-[#1d1d1f] dark:text-white tabular-nums">
                  {data().summary.totalAudited}
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleChangeFilter('precision')}
                class={`text-left rounded-2xl border px-3.5 py-2.5 transition-all active:scale-[0.98] ${
                  filterMode() === 'precision'
                    ? 'border-action ring-2 ring-action/20 bg-action-50/90 dark:border-brand-400 dark:bg-brand-950/40'
                    : 'border-brand-200 bg-action-50/60 hover:border-action/60 dark:border-brand-800 dark:bg-brand-950/25'
                }`}
              >
                <p class="text-[11px] text-action dark:text-brand-300">Selisih Presisi Float</p>
                <p class="text-lg font-bold text-action dark:text-brand-200 tabular-nums">
                  {data().summary.precisionFloatCount}
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleChangeFilter('huruf')}
                class={`text-left rounded-2xl border px-3.5 py-2.5 transition-all active:scale-[0.98] ${
                  filterMode() === 'huruf'
                    ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50 dark:border-rose-400 dark:bg-rose-950/40'
                    : data().summary.hurufChangedCount > 0
                      ? 'border-rose-200 bg-rose-50/80 hover:border-rose-400 dark:border-rose-900/50 dark:bg-rose-950/25'
                      : 'border-[#e0e0e0] bg-[#fafafc] dark:border-secondary-700 dark:bg-secondary-800/50'
                }`}
              >
                <p
                  class={`text-[11px] ${data().summary.hurufChangedCount > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-secondary-500'}`}
                >
                  Berubah Huruf Mutu
                </p>
                <p
                  class={`text-lg font-bold tabular-nums ${data().summary.hurufChangedCount > 0 ? 'text-rose-700 dark:text-rose-200' : 'text-[#1d1d1f] dark:text-white'}`}
                >
                  {data().summary.hurufChangedCount}
                </p>
              </button>
              <div class="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5">
                <p class="text-[11px] text-amber-700 dark:text-amber-300">Baris Kelas FINAL</p>
                <p class="text-lg font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                  {data().summary.lockedCount}
                </p>
              </div>
            </div>
          )}
        </Show>

        {/* Toolbar Baris 1: Filter Tabs, View Switcher, Search */}
        <Show when={preview() && (preview()?.items.length ?? 0) > 0}>
          <div class="flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2.5">
              <div class="flex flex-wrap items-center gap-2">
                <div class="inline-flex items-center rounded-full bg-[#f5f5f7] dark:bg-secondary-800 p-0.5 border border-[#e0e0e0] dark:border-secondary-700 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleChangeFilter('precision')}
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
                    onClick={() => handleChangeFilter('huruf')}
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
                    onClick={() => handleChangeFilter('all')}
                    class={`px-3 py-1 rounded-full font-semibold transition-all ${
                      filterMode() === 'all'
                        ? 'bg-white dark:bg-secondary-900 text-[#1d1d1f] dark:text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-300'
                    }`}
                  >
                    Semua Diff ({preview()?.summary.totalDiff ?? 0})
                  </button>
                </div>

                <div class="inline-flex items-center rounded-full bg-[#f5f5f7] dark:bg-secondary-800 p-0.5 border border-[#e0e0e0] dark:border-secondary-700 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('grouped')}
                    class={`px-3 py-1 rounded-full font-semibold transition-all ${
                      viewMode() === 'grouped'
                        ? 'bg-white dark:bg-secondary-900 text-[#1d1d1f] dark:text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-300'
                    }`}
                  >
                    Per Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeViewMode('flat')}
                    class={`px-3 py-1 rounded-full font-semibold transition-all ${
                      viewMode() === 'flat'
                        ? 'bg-white dark:bg-secondary-900 text-[#1d1d1f] dark:text-white shadow-xs'
                        : 'text-secondary-600 dark:text-secondary-300'
                    }`}
                  >
                    Tabel Datar
                  </button>
                </div>
              </div>

              <div class="relative w-full sm:w-64">
                <svg
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-secondary-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <input
                  type="text"
                  value={searchQuery()}
                  onInput={(e) => {
                    setSearchQuery(e.currentTarget.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Cari NIM, nama, MK, kelas, dosen..."
                  class="w-full rounded-full border border-[#e0e0e0] bg-white pl-8 pr-7 py-1.5 text-xs text-[#1d1d1f] placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-action-focus/25 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                />
                <Show when={searchQuery()}>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    aria-label="Hapus pencarian"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 text-secondary-400 hover:text-secondary-700 dark:hover:text-white text-xs"
                  >
                    ✕
                  </button>
                </Show>
              </div>
            </div>

            {/* Toolbar Baris 2: Aksi Massal, Toggle FINAL, Unduh Data */}
            <div class="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <Show when={!props.readOnly && filteredSelectableItems().length > 0}>
                  <Show
                    when={!allFilteredSelected()}
                    fallback={
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-[#fafafc] hover:bg-secondary-100 text-[11px] font-semibold text-secondary-700 active:scale-95 transition-all dark:bg-secondary-800 dark:border-secondary-700 dark:text-secondary-200"
                      >
                        Bersihkan pilihan ({selectedItems().length})
                      </button>
                    }
                  >
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      class="px-3 py-1 rounded-full border border-brand-200 bg-action-50/70 hover:bg-action-50 text-[11px] font-semibold text-action active:scale-95 transition-all dark:bg-brand-950/40 dark:border-brand-800 dark:text-brand-300"
                    >
                      Pilih semua sesuai filter ({filteredSelectableItems().length})
                    </button>
                  </Show>
                </Show>

                <Show when={viewMode() === 'grouped' && pagedGroups().length > 0}>
                  <button
                    type="button"
                    onClick={handleToggleCollapseAllPage}
                    class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-white hover:bg-secondary-100 text-[11px] font-semibold text-secondary-700 active:scale-95 transition-all dark:bg-secondary-800 dark:border-secondary-700 dark:text-secondary-200"
                  >
                    {allCurrentPageCollapsed() ? 'Buka Semua Kelas' : 'Tutup Semua Kelas'}
                  </button>
                </Show>

                <Show when={!props.readOnly && (preview()?.summary.lockedCount ?? 0) > 0}>
                  <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer select-none ml-1">
                    <input
                      type="checkbox"
                      checked={includeLocked()}
                      onChange={(e) => handleToggleIncludeLocked(e.currentTarget.checked)}
                      class="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Sertakan kelas terkunci (FINAL)</span>
                  </label>
                </Show>
              </div>

              {/* Dropdown Unduh Data Multi-Format */}
              <div class="relative" ref={downloadMenuRef}>
                <button
                  type="button"
                  onClick={() => setDownloadMenuOpen((open) => !open)}
                  class="px-3.5 py-1.5 rounded-full border border-[#e0e0e0] bg-white hover:bg-secondary-100 text-xs font-semibold text-[#1d1d1f] active:scale-95 transition-all inline-flex items-center gap-1.5 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                >
                  <svg class="w-3.5 h-3.5 text-action" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
                    />
                  </svg>
                  <span>Unduh Data</span>
                  <svg
                    class={`w-3.5 h-3.5 text-secondary-400 transition-transform ${downloadMenuOpen() ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                <Show when={downloadMenuOpen()}>
                  <div class="absolute right-0 mt-2 w-72 z-30 rounded-2xl border border-[#e0e0e0] bg-white p-3 shadow-lg dark:bg-secondary-900 dark:border-secondary-700">
                    <p class="text-[11px] font-semibold text-secondary-500 uppercase tracking-wide mb-2">
                      Cakupan Data
                    </p>
                    <div class="flex flex-col gap-1.5 mb-3 text-xs">
                      <label class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl cursor-pointer hover:bg-[#f5f5f7] dark:hover:bg-secondary-800">
                        <span class="flex items-center gap-2">
                          <input
                            type="radio"
                            name="recalc-download-scope"
                            checked={downloadScope() === 'filtered'}
                            onChange={() => setDownloadScope('filtered')}
                            class="text-action focus:ring-action"
                          />
                          <span class="font-medium text-[#1d1d1f] dark:text-white">Sesuai filter aktif</span>
                        </span>
                        <span class="font-mono text-[11px] text-secondary-500 tabular-nums">
                          {filteredItems().length}
                        </span>
                      </label>
                      <Show when={!props.readOnly}>
                        <label class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl cursor-pointer hover:bg-[#f5f5f7] dark:hover:bg-secondary-800">
                          <span class="flex items-center gap-2">
                            <input
                              type="radio"
                              name="recalc-download-scope"
                              checked={downloadScope() === 'selected'}
                              onChange={() => setDownloadScope('selected')}
                              class="text-action focus:ring-action"
                            />
                            <span class="font-medium text-[#1d1d1f] dark:text-white">Baris terpilih</span>
                          </span>
                          <span class="font-mono text-[11px] text-secondary-500 tabular-nums">
                            {selectedItems().length}
                          </span>
                        </label>
                      </Show>
                      <label class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl cursor-pointer hover:bg-[#f5f5f7] dark:hover:bg-secondary-800">
                        <span class="flex items-center gap-2">
                          <input
                            type="radio"
                            name="recalc-download-scope"
                            checked={downloadScope() === 'all'}
                            onChange={() => setDownloadScope('all')}
                            class="text-action focus:ring-action"
                          />
                          <span class="font-medium text-[#1d1d1f] dark:text-white">Semua hasil pindai</span>
                        </span>
                        <span class="font-mono text-[11px] text-secondary-500 tabular-nums">
                          {preview()?.items.length ?? 0}
                        </span>
                      </label>
                    </div>

                    <div class="border-t border-[#f0f0f0] dark:border-secondary-800 pt-2.5 flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={downloadTargetItems().length === 0}
                        onClick={() => handleDownload('xlsx')}
                        class="w-full text-left px-3 py-2 rounded-xl hover:bg-action-50 dark:hover:bg-secondary-800 text-xs flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <span class="font-semibold text-[#1d1d1f] dark:text-white">Excel (.xlsx)</span>
                        <span class="text-[10px] text-secondary-500">Multi-sheet + Ringkasan</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadTargetItems().length === 0}
                        onClick={() => handleDownload('csv')}
                        class="w-full text-left px-3 py-2 rounded-xl hover:bg-action-50 dark:hover:bg-secondary-800 text-xs flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <span class="font-semibold text-[#1d1d1f] dark:text-white">CSV (.csv)</span>
                        <span class="text-[10px] text-secondary-500">UTF-8 BOM</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadTargetItems().length === 0}
                        onClick={() => handleDownload('pdf')}
                        class="w-full text-left px-3 py-2 rounded-xl hover:bg-action-50 dark:hover:bg-secondary-800 text-xs flex items-center justify-between disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <span class="font-semibold text-[#1d1d1f] dark:text-white">PDF (.pdf)</span>
                        <span class="text-[10px] text-secondary-500">Ringkas A4 Landscape</span>
                      </button>
                    </div>
                  </div>
                </Show>
              </div>
            </div>
          </div>
        </Show>

        {/* Konten Daftar Diff (tanpa nested fixed-height flex trap agar kartu tidak ter-squash) */}
        <Show
          when={!loading()}
          fallback={
            <div class="py-10 text-center text-xs text-secondary-500">
              Menghitung ulang dan membandingkan nilai eksak Round Half Up...
            </div>
          }
        >
          <Show
            when={filteredItems().length > 0}
            fallback={
              <div class="rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-[#fafafc] dark:bg-secondary-800/40 py-10 px-4 text-center text-xs text-secondary-500">
                <Show
                  when={(preview()?.items.length ?? 0) === 0}
                  fallback="Tidak ada data yang cocok dengan filter atau kata kunci pencarian ini."
                >
                  Seluruh nilai yang tersimpan sudah konsisten dengan pembulatan eksak Round Half Up.
                </Show>
              </div>
            }
          >
            {/* Mode Per Kelas */}
            <Show when={viewMode() === 'grouped'}>
              <div class="space-y-3">
                <For each={pagedGroups()}>
                  {(group) => {
                    const groupSelectable = () => group.items.filter(isRowSelectable);
                    const allGroupChecked = () =>
                      groupSelectable().length > 0 && groupSelectable().every((i) => selectedKrsIds().has(i.krsId));
                    const isCollapsed = () => collapsedKelasIds().has(group.kelasKuliahId);

                    return (
                      <div class="shrink-0 rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-white dark:bg-secondary-900 overflow-hidden">
                        <div class="px-4 py-3 bg-[#fafafc] dark:bg-secondary-800/60 border-b border-[#e0e0e0] dark:border-secondary-700 flex flex-wrap items-center justify-between gap-2">
                          <div class="flex items-center gap-2.5 min-w-0">
                            <Show when={!props.readOnly}>
                              <input
                                type="checkbox"
                                disabled={groupSelectable().length === 0}
                                checked={allGroupChecked()}
                                onChange={() => toggleGroup(group)}
                                class="rounded border-secondary-300 text-action focus:ring-action disabled:opacity-40 shrink-0"
                              />
                            </Show>
                            <button
                              type="button"
                              onClick={() => toggleCollapseGroup(group.kelasKuliahId)}
                              aria-label={isCollapsed() ? 'Buka detail kelas' : 'Tutup detail kelas'}
                              class="p-1 rounded-full hover:bg-secondary-200/70 dark:hover:bg-secondary-700 text-secondary-500 transition-colors shrink-0"
                            >
                              <svg
                                class={`w-4 h-4 transition-transform ${isCollapsed() ? '-rotate-90' : ''}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                              >
                                <path
                                  stroke-linecap="round"
                                  stroke-linejoin="round"
                                  stroke-width="2"
                                  d="M19 9l-7 7-7-7"
                                />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCollapseGroup(group.kelasKuliahId)}
                              class="text-left flex flex-col min-w-0"
                            >
                              <span class="text-xs font-bold text-[#1d1d1f] dark:text-white leading-snug">
                                [{group.prodiKode}] {group.kodeMk} — {group.namaMk} ({group.namaKelas})
                              </span>
                              <Show when={group.dosenPengampu.length > 0}>
                                <span class="text-[11px] text-secondary-500 truncate">
                                  Dosen: {group.dosenPengampu.join(', ')}
                                </span>
                              </Show>
                            </button>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-[#e0e0e0] text-secondary-700 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-200 tabular-nums">
                              {group.items.length} mhs
                            </span>
                            <Show when={group.hurufChangedCount > 0}>
                              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800 tabular-nums">
                                {group.hurufChangedCount} huruf berubah
                              </span>
                            </Show>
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
                        </div>

                        <Show when={!isCollapsed()}>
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
                                        class={`transition-colors ${
                                          item.kategori !== 'PRESISI_FLOAT'
                                            ? 'opacity-65 bg-[#fafafc] dark:bg-secondary-800/30'
                                            : item.berubahHuruf
                                              ? 'bg-rose-50/45 dark:bg-rose-950/20 border-l-2 border-l-rose-500'
                                              : 'hover:bg-[#fafafc] dark:hover:bg-secondary-800/40'
                                        }`}
                                      >
                                        <Show when={!props.readOnly}>
                                          <td class="px-3 py-2.5 text-center">
                                            <input
                                              type="checkbox"
                                              disabled={!selectable()}
                                              checked={selectedKrsIds().has(item.krsId) && selectable()}
                                              onChange={() => toggleRow(item)}
                                              class="rounded border-secondary-300 text-action focus:ring-action disabled:opacity-40"
                                            />
                                          </td>
                                        </Show>
                                        <td class="px-3 py-2.5 font-mono text-secondary-600 dark:text-secondary-300 tabular-nums whitespace-nowrap">
                                          {item.nim}
                                        </td>
                                        <td class="px-3 py-2.5 font-medium text-[#1d1d1f] dark:text-white">
                                          {item.namaMahasiswa}
                                        </td>
                                        <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                                          <span class="text-secondary-500 line-through decoration-secondary-400/70">
                                            {item.nilaiLama}
                                          </span>
                                          <span class="mx-1.5 text-secondary-400">→</span>
                                          <span class="inline-block px-2 py-0.5 rounded-md bg-action-50/80 text-[#1d1d1f] dark:bg-brand-950/50 dark:text-white font-bold">
                                            {item.nilaiBaru}
                                          </span>
                                        </td>
                                        <td class="px-3 py-2.5 text-center whitespace-nowrap">
                                          <span
                                            class={`inline-block px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums ${deltaBadgeClass(item.selisih)}`}
                                          >
                                            {item.selisih}
                                          </span>
                                        </td>
                                        <td class="px-3 py-2.5 text-center whitespace-nowrap">
                                          <Show
                                            when={item.berubahHuruf}
                                            fallback={
                                              <span class="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300 font-semibold text-[11px]">
                                                {item.hurufLama}
                                              </span>
                                            }
                                          >
                                            <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                                              {item.hurufLama} → {item.hurufBaru}
                                            </span>
                                          </Show>
                                        </td>
                                        <td class="px-3 py-2.5 text-center whitespace-nowrap">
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
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>

            {/* Mode Tabel Datar */}
            <Show when={viewMode() === 'flat'}>
              <div class="rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-white dark:bg-secondary-900 overflow-x-auto">
                <table class="min-w-full text-xs">
                  <thead class="bg-[#fafafc] dark:bg-secondary-800/70 text-secondary-500 border-b border-[#e0e0e0] dark:border-secondary-700">
                    <tr>
                      <Show when={!props.readOnly}>
                        <th class="w-10 px-3 py-2.5 text-center" />
                      </Show>
                      <th class="px-3 py-2.5 text-left font-semibold">Kelas / MK</th>
                      <th class="px-3 py-2.5 text-left font-semibold">NIM</th>
                      <th class="px-3 py-2.5 text-left font-semibold">Mahasiswa</th>
                      <th class="px-3 py-2.5 text-center font-semibold">Nilai Lama → Baru</th>
                      <th class="px-3 py-2.5 text-center font-semibold">Selisih</th>
                      <th class="px-3 py-2.5 text-center font-semibold">Huruf</th>
                      <th class="px-3 py-2.5 text-center font-semibold">Kategori</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-[#f0f0f0] dark:divide-secondary-800">
                    <For each={pagedFlatItems()}>
                      {(item) => {
                        const selectable = () => isRowSelectable(item);
                        return (
                          <tr
                            class={`transition-colors ${
                              item.kategori !== 'PRESISI_FLOAT'
                                ? 'opacity-65 bg-[#fafafc] dark:bg-secondary-800/30'
                                : item.berubahHuruf
                                  ? 'bg-rose-50/45 dark:bg-rose-950/20 border-l-2 border-l-rose-500'
                                  : 'hover:bg-[#fafafc] dark:hover:bg-secondary-800/40'
                            }`}
                          >
                            <Show when={!props.readOnly}>
                              <td class="px-3 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  disabled={!selectable()}
                                  checked={selectedKrsIds().has(item.krsId) && selectable()}
                                  onChange={() => toggleRow(item)}
                                  class="rounded border-secondary-300 text-action focus:ring-action disabled:opacity-40"
                                />
                              </td>
                            </Show>
                            <td class="px-3 py-2.5 whitespace-nowrap">
                              <div class="flex items-center gap-1.5">
                                <span class="font-semibold text-[#1d1d1f] dark:text-white">
                                  {item.kodeMk} · {item.namaKelas}
                                </span>
                                <span
                                  class={`px-1.5 py-0.5 rounded-full text-[9px] font-bold border ${
                                    item.isLocked
                                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50'
                                      : 'bg-secondary-100 text-secondary-600 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700'
                                  }`}
                                >
                                  {item.isLocked ? 'FINAL' : 'DRAFT'}
                                </span>
                              </div>
                              <div class="text-[11px] text-secondary-500 truncate max-w-[200px]">{item.namaMk}</div>
                            </td>
                            <td class="px-3 py-2.5 font-mono text-secondary-600 dark:text-secondary-300 tabular-nums whitespace-nowrap">
                              {item.nim}
                            </td>
                            <td class="px-3 py-2.5 font-medium text-[#1d1d1f] dark:text-white">{item.namaMahasiswa}</td>
                            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                              <span class="text-secondary-500 line-through decoration-secondary-400/70">
                                {item.nilaiLama}
                              </span>
                              <span class="mx-1.5 text-secondary-400">→</span>
                              <span class="inline-block px-2 py-0.5 rounded-md bg-action-50/80 text-[#1d1d1f] dark:bg-brand-950/50 dark:text-white font-bold">
                                {item.nilaiBaru}
                              </span>
                            </td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                              <span
                                class={`inline-block px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums ${deltaBadgeClass(item.selisih)}`}
                              >
                                {item.selisih}
                              </span>
                            </td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                              <Show
                                when={item.berubahHuruf}
                                fallback={
                                  <span class="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300 font-semibold text-[11px]">
                                    {item.hurufLama}
                                  </span>
                                }
                              >
                                <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                                  {item.hurufLama} → {item.hurufBaru}
                                </span>
                              </Show>
                            </td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                              <Show
                                when={item.kategori === 'PRESISI_FLOAT'}
                                fallback={
                                  <span class="px-2 py-0.5 rounded-full bg-secondary-200/80 text-secondary-700 text-[10px] font-semibold dark:bg-secondary-700 dark:text-secondary-200">
                                    Override M1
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
            </Show>

            {/* Pagination Footer Bar */}
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e0e0e0] dark:border-secondary-700 bg-[#fafafc] dark:bg-secondary-800/40 px-4 py-2.5 text-xs">
              <div class="flex flex-wrap items-center gap-3 text-secondary-600 dark:text-secondary-300">
                <span class="tabular-nums">
                  <Show
                    when={viewMode() === 'grouped'}
                    fallback={
                      <>
                        Menampilkan <strong>{pageStartIndex()}</strong>–<strong>{pageEndIndex()}</strong> dari{' '}
                        <strong>{filteredItems().length}</strong> mahasiswa
                      </>
                    }
                  >
                    Menampilkan <strong>{pageStartIndex()}</strong>–<strong>{pageEndIndex()}</strong> dari{' '}
                    <strong>{groupedClasses().length}</strong> kelas ({filteredItems().length} mahasiswa)
                  </Show>
                </span>
                <label class="inline-flex items-center gap-1.5 text-[11px]">
                  <span class="text-secondary-500">Per halaman</span>
                  <select
                    value={pageSize()}
                    onChange={(e) => {
                      setPageSize(Number(e.currentTarget.value));
                      setCurrentPage(1);
                    }}
                    class="rounded-full border border-[#e0e0e0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1d1d1f] dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                  >
                    <For each={pageSizeOptions()}>{(opt) => <option value={opt}>{opt}</option>}</For>
                  </select>
                </label>
              </div>

              <div class="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage() <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-white text-[11px] font-semibold text-[#1d1d1f] hover:bg-secondary-100 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                >
                  ‹ Seb
                </button>
                <For each={paginationNumbers()}>
                  {(entry) => (
                    <Show
                      when={entry !== 'ellipsis'}
                      fallback={<span class="px-1.5 text-secondary-400 select-none">…</span>}
                    >
                      <button
                        type="button"
                        onClick={() => setCurrentPage(entry as number)}
                        class={`min-w-[28px] h-7 px-2 rounded-full text-[11px] font-semibold tabular-nums transition-all active:scale-95 ${
                          safePage() === entry
                            ? 'bg-action text-white'
                            : 'border border-[#e0e0e0] bg-white text-secondary-700 hover:bg-secondary-100 dark:bg-secondary-900 dark:border-secondary-700 dark:text-secondary-200'
                        }`}
                      >
                        {entry}
                      </button>
                    </Show>
                  )}
                </For>
                <button
                  type="button"
                  disabled={safePage() >= totalPages()}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages(), p + 1))}
                  class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-white text-[11px] font-semibold text-[#1d1d1f] hover:bg-secondary-100 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                >
                  Ber ›
                </button>
              </div>
            </div>
          </Show>
        </Show>

        {/* Form Konfirmasi & Sticky Action Footer */}
        <Show
          when={!props.readOnly}
          fallback={
            <div class="sticky bottom-0 z-10 -mx-6 -mb-5 px-6 pt-3 pb-4 bg-white/95 dark:bg-secondary-900/95 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e0e0] dark:border-secondary-700">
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
          <div class="sticky bottom-0 z-10 -mx-6 -mb-5 px-6 pt-3 pb-4 bg-white/95 dark:bg-secondary-900/95 backdrop-blur-sm border-t border-[#e0e0e0] dark:border-secondary-700 flex flex-col gap-3">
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
                Terpilih: <strong class="text-[#1d1d1f] dark:text-white tabular-nums">{selectedItems().length}</strong>{' '}
                baris PRESISI_FLOAT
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
