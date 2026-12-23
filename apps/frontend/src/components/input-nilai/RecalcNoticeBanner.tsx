import { createEffect, createSignal, For, Show } from 'solid-js';
import { useToast } from '../../contexts/ToastContext';
import { type KelasRecalcLatestLog, khsController } from '../../controllers/khsController';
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

export default function RecalcNoticeBanner(props: RecalcNoticeBannerProps) {
  const toast = useToast();
  const [showDetailModal, setShowDetailModal] = createSignal(false);
  const [acking, setAcking] = createSignal(false);
  const [openedLogId, setOpenedLogId] = createSignal<string | null>(null);

  createEffect(() => {
    const targetId = props.targetRecalcLogId;
    const h = props.history;
    if (targetId && h && h.id === targetId && openedLogId() !== h.id) {
      setShowDetailModal(true);
      setOpenedLogId(h.id);
    }
  });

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
              onClick={() => setShowDetailModal(true)}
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
          <button
            type="button"
            onClick={() => setShowDetailModal(true)}
            class="text-action font-semibold hover:underline"
          >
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
            maxWidth="lg"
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

              <div class="max-h-[45vh] overflow-y-auto rounded-2xl border border-[#e0e0e0] dark:border-secondary-700">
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
                    <For each={log().changes}>
                      {(ch) => (
                        <tr>
                          <td class="px-3 py-2 font-mono text-secondary-600 dark:text-secondary-300">{ch.nim}</td>
                          <td class="px-3 py-2 font-medium text-[#1d1d1f] dark:text-white">{ch.namaMahasiswa}</td>
                          <td class="px-3 py-2 text-center font-mono">
                            <span class="text-secondary-500">{ch.nilaiLama}</span>
                            <span class="mx-1 text-secondary-400">→</span>
                            <span class="font-bold text-[#1d1d1f] dark:text-white">{ch.nilaiBaru}</span>
                          </td>
                          <td class="px-3 py-2 text-center">
                            <span class="px-2 py-0.5 rounded-full bg-action-50 text-action font-mono font-bold text-[11px] dark:bg-brand-950/50 dark:text-brand-300">
                              {ch.selisih}
                            </span>
                          </td>
                          <td class="px-3 py-2 text-center">
                            <Show
                              when={ch.berubahHuruf}
                              fallback={<span class="font-semibold text-secondary-600">{ch.hurufLama}</span>}
                            >
                              <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] dark:bg-rose-950/50 dark:text-rose-300">
                                {ch.hurufLama} → {ch.hurufBaru}
                              </span>
                            </Show>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end gap-2">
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
