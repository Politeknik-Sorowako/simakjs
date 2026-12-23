import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import { type KelasRecalcLatestLog, khsController } from '../../controllers/khsController';
import { exportRecalcHistoryToCsv, exportRecalcHistoryToExcel } from '../../utils/export-recalc-nilai';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface RecalcNoticeBannerProps {
  kelasKuliahId: number;
  canExecute: boolean;
  pendingFloatDiffCount: number;
  pendingHurufChangeCount: number;
  history: KelasRecalcLatestLog | null;
  targetRecalcLogId?: string;
  onOpenRecalcModal: () => void;
  onAcknowledged: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function deltaBadgeClass(selisih: string): string {
  if (selisih.trim().startsWith('-')) {
    return 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800';
  }
  return 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800';
}

export default function RecalcNoticeBanner(props: RecalcNoticeBannerProps) {
  const toast = useToast();
  const [showDetailModal, setShowDetailModal] = createSignal(false);
  const [acking, setAcking] = createSignal(false);
  const [openedLogId, setOpenedLogId] = createSignal<string | null>(null);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [page, setPage] = createSignal(1);
  const [pageSize, setPageSize] = createSignal(10);

  const filteredChanges = createMemo(() => {
    const changes = props.history?.changes ?? [];
    const q = searchQuery().trim().toLowerCase();
    if (!q) return changes;
    return changes.filter((ch) => ch.nim.toLowerCase().includes(q) || ch.namaMahasiswa.toLowerCase().includes(q));
  });

  const totalPages = createMemo(() => Math.max(1, Math.ceil(filteredChanges().length / pageSize())));
  const safePage = createMemo(() => Math.min(Math.max(1, page()), totalPages()));
  const pageStart = createMemo(() => (filteredChanges().length === 0 ? 0 : (safePage() - 1) * pageSize() + 1));
  const pageEnd = createMemo(() => Math.min(safePage() * pageSize(), filteredChanges().length));

  const pagedChanges = createMemo(() => {
    const start = (safePage() - 1) * pageSize();
    return filteredChanges().slice(start, start + pageSize());
  });

  createEffect(() => {
    const targetId = props.targetRecalcLogId;
    const h = props.history;
    if (targetId && h && h.id === targetId && openedLogId() !== h.id) {
      setSearchQuery('');
      setPage(1);
      setShowDetailModal(true);
      setOpenedLogId(h.id);
    }
  });

  const handleOpenDetail = () => {
    setSearchQuery('');
    setPage(1);
    setShowDetailModal(true);
  };

  const handleDownloadCsv = () => {
    const log = props.history;
    if (!log || log.changes.length === 0) return;
    try {
      exportRecalcHistoryToCsv(log, `Riwayat_Hitung_Ulang_Kelas_${props.kelasKuliahId}`);
      toast.showToast(`Berhasil mengunduh ${log.changes.length} baris riwayat ke CSV.`, 'success');
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mengunduh CSV riwayat.', 'error');
    }
  };

  const handleDownloadExcel = () => {
    const log = props.history;
    if (!log || log.changes.length === 0) return;
    try {
      exportRecalcHistoryToExcel(
        log,
        `Kelas #${props.kelasKuliahId}`,
        `Riwayat_Hitung_Ulang_Kelas_${props.kelasKuliahId}`,
      );
      toast.showToast(`Berhasil mengunduh ${log.changes.length} baris riwayat ke Excel (.xlsx).`, 'success');
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mengunduh Excel riwayat.', 'error');
    }
  };

  const handleAcknowledge = async () => {
    const h = props.history;
    if (!h) return;
    setAcking(true);
    try {
      await khsController.acknowledgeKelasRecalc(props.kelasKuliahId, h.id);
      toast.showToast('Tinjauan perubahan nilai telah ditandai selesai.', 'success');
      setShowDetailModal(false);
      props.onAcknowledged();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menandai tinjauan.', 'error');
    } finally {
      setAcking(false);
    }
  };

  return (
    <div class="flex flex-col gap-3">
      {/* Banner 1: Selisih presisi belum diterapkan */}
      <Show when={props.pendingFloatDiffCount > 0}>
        <div class="rounded-2xl border border-amber-200 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-900/50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-col gap-0.5 text-xs">
            <span class="font-bold text-amber-900 dark:text-amber-200">
              Terdeteksi {props.pendingFloatDiffCount} mahasiswa dengan selisih pembulatan presisi
              <Show when={props.pendingHurufChangeCount > 0}>
                <span class="ml-1.5 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px] dark:bg-rose-950/50 dark:text-rose-300">
                  {props.pendingHurufChangeCount} berubah huruf mutu
                </span>
              </Show>
            </span>
            <span class="text-amber-800/80 dark:text-amber-300/80">
              Terdapat perbedaan antara nilai tersimpan (pembulatan float lama) dan perhitungan eksak Round Half Up.
            </span>
          </div>
          <button
            type="button"
            onClick={() => props.onOpenRecalcModal()}
            class="px-4 py-1.5 rounded-full bg-white border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100 active:scale-95 transition-all dark:bg-secondary-900 dark:border-amber-700 dark:text-amber-200"
          >
            {props.canExecute ? 'Tinjau & Hitung Ulang' : 'Lihat Daftar Selisih'}
          </button>
        </div>
      </Show>

      {/* Banner 2: Nilai baru saja dihitung ulang (belum ditinjau user ini) */}
      <Show when={props.history && !props.history.acknowledgedByCurrentUser}>
        <div class="rounded-2xl border border-brand-200 bg-[#fafafc] dark:bg-brand-950/25 dark:border-brand-800 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-col gap-1 text-xs">
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-2 py-0.5 rounded-full bg-action text-white text-[10px] font-bold">↻ Diperbarui</span>
              <span class="font-bold text-[#1d1d1f] dark:text-white">
                Nilai kelas ini baru diperbarui melalui Hitung Ulang Presisi
              </span>
            </div>
            <p class="text-secondary-600 dark:text-secondary-300">
              Oleh <strong>{props.history?.actorName}</strong> pada {formatTimestamp(props.history?.timestamp ?? '')} —{' '}
              <strong>{props.history?.totalUpdated} mahasiswa</strong> diperbarui
              <Show when={(props.history?.hurufChangedCount ?? 0) > 0}>
                <span class="text-rose-600 dark:text-rose-300 font-semibold">
                  {' '}
                  ({props.history?.hurufChangedCount} berubah huruf mutu)
                </span>
              </Show>
              . Alasan: <em>"{props.history?.reason}"</em>
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenDetail}
              class="px-4 py-1.5 rounded-full border border-[#e0e0e0] bg-white text-[#1d1d1f] text-xs font-semibold hover:bg-secondary-100 active:scale-95 transition-all dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
            >
              Lihat Detail Perubahan
            </button>
            <button
              type="button"
              disabled={acking()}
              onClick={() => void handleAcknowledge()}
              class="px-4 py-1.5 rounded-full bg-action text-white text-xs font-semibold hover:bg-action-focus active:scale-95 transition-all disabled:opacity-50"
            >
              {acking() ? 'Menyimpan...' : '✓ Tandai Sudah Ditinjau'}
            </button>
          </div>
        </div>
      </Show>

      {/* Link ringkas bila sudah ditinjau */}
      <Show when={props.history && props.history.acknowledgedByCurrentUser}>
        <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 rounded-full bg-[#f5f5f7] dark:bg-secondary-800/60 border border-[#e0e0e0] dark:border-secondary-700 text-[11px] text-secondary-600 dark:text-secondary-300">
          <span>
            ✓ Hitung ulang presisi terakhir ({props.history?.totalUpdated} mahasiswa,{' '}
            {formatTimestamp(props.history?.timestamp ?? '')}) sudah Anda tinjau.
          </span>
          <button type="button" onClick={handleOpenDetail} class="text-action font-semibold hover:underline">
            Lihat Riwayat
          </button>
        </div>
      </Show>

      {/* Modal Detail Before/After */}
      <Show when={props.history}>
        {(log) => (
          <Modal
            show={showDetailModal()}
            onClose={() => setShowDetailModal(false)}
            title="Detail Perubahan Hitung Ulang Presisi Nilai"
            maxWidth="xl"
          >
            <div class="flex flex-col gap-4">
              <div class="rounded-2xl bg-[#f5f5f7] dark:bg-secondary-800/60 border border-[#e0e0e0] dark:border-secondary-700 p-3.5 text-xs flex flex-col gap-1">
                <div class="flex flex-wrap justify-between gap-2">
                  <span>
                    Dijalankan oleh: <strong>{log().actorName}</strong>
                  </span>
                  <span class="text-secondary-500">{formatTimestamp(log().timestamp)}</span>
                </div>
                <div class="text-secondary-600 dark:text-secondary-300">
                  Alasan: <em>"{log().reason}"</em>
                </div>
                <Show when={log().acknowledgements.length > 0}>
                  <div class="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1">
                    Sudah ditinjau oleh:{' '}
                    {log()
                      .acknowledgements.map((a) => a.userName)
                      .join(', ')}
                  </div>
                </Show>
              </div>

              {/* Toolbar Pencarian & Unduh */}
              <div class="flex flex-wrap items-center justify-between gap-2">
                <Show
                  when={log().changes.length > 10}
                  fallback={
                    <span class="text-[11px] text-secondary-500 tabular-nums">
                      Total <strong>{log().changes.length}</strong> mahasiswa terdampak
                    </span>
                  }
                >
                  <input
                    type="text"
                    value={searchQuery()}
                    onInput={(e) => {
                      setSearchQuery(e.currentTarget.value);
                      setPage(1);
                    }}
                    placeholder="Cari NIM atau nama mahasiswa..."
                    class="w-full sm:w-64 rounded-full border border-[#e0e0e0] bg-white px-3.5 py-1.5 text-xs text-[#1d1d1f] placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-action-focus/25 dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </Show>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadExcel}
                    class="px-3 py-1.5 rounded-full border border-[#e0e0e0] bg-white hover:bg-secondary-100 text-[11px] font-semibold text-[#1d1d1f] active:scale-95 transition-all dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  >
                    Unduh Excel
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    class="px-3 py-1.5 rounded-full border border-[#e0e0e0] bg-white hover:bg-secondary-100 text-[11px] font-semibold text-[#1d1d1f] active:scale-95 transition-all dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  >
                    Unduh CSV
                  </button>
                </div>
              </div>

              <div class="overflow-x-auto rounded-2xl border border-[#e0e0e0] dark:border-secondary-700">
                <table class="min-w-full text-xs">
                  <thead class="bg-[#fafafc] dark:bg-secondary-800/70 text-secondary-500 border-b border-[#e0e0e0] dark:border-secondary-700">
                    <tr>
                      <th class="px-3 py-2 text-left font-semibold">NIM</th>
                      <th class="px-3 py-2 text-left font-semibold">Nama Mahasiswa</th>
                      <th class="px-3 py-2 text-center font-semibold">Nilai Lama → Baru</th>
                      <th class="px-3 py-2 text-center font-semibold">Selisih</th>
                      <th class="px-3 py-2 text-center font-semibold">Huruf</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-[#f0f0f0] dark:divide-secondary-800">
                    <Show
                      when={pagedChanges().length > 0}
                      fallback={
                        <tr>
                          <td colspan={5} class="px-3 py-6 text-center text-secondary-500">
                            Tidak ada data mahasiswa yang cocok dengan pencarian.
                          </td>
                        </tr>
                      }
                    >
                      <For each={pagedChanges()}>
                        {(ch) => (
                          <tr
                            class={
                              ch.berubahHuruf
                                ? 'bg-rose-50/45 dark:bg-rose-950/20 border-l-2 border-l-rose-500'
                                : 'hover:bg-[#fafafc] dark:hover:bg-secondary-800/40'
                            }
                          >
                            <td class="px-3 py-2.5 font-mono text-secondary-600 dark:text-secondary-300 tabular-nums whitespace-nowrap">
                              {ch.nim}
                            </td>
                            <td class="px-3 py-2.5 font-medium text-[#1d1d1f] dark:text-white">{ch.namaMahasiswa}</td>
                            <td class="px-3 py-2.5 text-center font-mono whitespace-nowrap tabular-nums">
                              <span class="text-secondary-500 line-through decoration-secondary-400/70">
                                {ch.nilaiLama}
                              </span>
                              <span class="mx-1.5 text-secondary-400">→</span>
                              <span class="inline-block px-2 py-0.5 rounded-md bg-action-50/80 text-[#1d1d1f] dark:bg-brand-950/50 dark:text-white font-bold">
                                {ch.nilaiBaru}
                              </span>
                            </td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                              <span
                                class={`inline-block px-2 py-0.5 rounded-full font-mono font-bold text-[11px] tabular-nums ${deltaBadgeClass(ch.selisih)}`}
                              >
                                {ch.selisih}
                              </span>
                            </td>
                            <td class="px-3 py-2.5 text-center whitespace-nowrap">
                              <Show
                                when={ch.berubahHuruf}
                                fallback={
                                  <span class="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-700 dark:bg-secondary-800 dark:text-secondary-300 font-semibold text-[11px]">
                                    {ch.hurufLama}
                                  </span>
                                }
                              >
                                <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                                  {ch.hurufLama} → {ch.hurufBaru}
                                </span>
                              </Show>
                            </td>
                          </tr>
                        )}
                      </For>
                    </Show>
                  </tbody>
                </table>
              </div>

              {/* Pagination (muncul bila > 10 baris) */}
              <Show when={log().changes.length > 10}>
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary-600 dark:text-secondary-300">
                  <div class="flex items-center gap-2">
                    <span class="tabular-nums">
                      Menampilkan <strong>{pageStart()}</strong>–<strong>{pageEnd()}</strong> dari{' '}
                      <strong>{filteredChanges().length}</strong>
                    </span>
                    <select
                      value={pageSize()}
                      onChange={(e) => {
                        setPageSize(Number(e.currentTarget.value));
                        setPage(1);
                      }}
                      class="rounded-full border border-[#e0e0e0] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1d1d1f] dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage() <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-white text-[11px] font-semibold text-[#1d1d1f] hover:bg-secondary-100 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                    >
                      ‹ Seb
                    </button>
                    <span class="text-[11px] font-semibold tabular-nums px-1">
                      {safePage()} / {totalPages()}
                    </span>
                    <button
                      type="button"
                      disabled={safePage() >= totalPages()}
                      onClick={() => setPage((p) => Math.min(totalPages(), p + 1))}
                      class="px-3 py-1 rounded-full border border-[#e0e0e0] bg-white text-[11px] font-semibold text-[#1d1d1f] hover:bg-secondary-100 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-secondary-900 dark:border-secondary-700 dark:text-white"
                    >
                      Ber ›
                    </button>
                  </div>
                </div>
              </Show>

              <div class="flex justify-end gap-2 pt-1">
                <Button variant="secondary" onClick={() => setShowDetailModal(false)}>
                  Tutup
                </Button>
                <Show when={!log().acknowledgedByCurrentUser}>
                  <button
                    type="button"
                    disabled={acking()}
                    onClick={() => void handleAcknowledge()}
                    class="px-4 py-2 rounded-full bg-action text-white text-xs font-semibold hover:bg-action-focus active:scale-95 transition-all disabled:opacity-50"
                  >
                    {acking() ? 'Menyimpan...' : '✓ Tandai Sudah Ditinjau'}
                  </button>
                </Show>
              </div>
            </div>
          </Modal>
        )}
      </Show>
    </div>
  );
}
