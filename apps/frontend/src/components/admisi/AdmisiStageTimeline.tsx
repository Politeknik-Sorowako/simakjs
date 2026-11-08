import { For, Show } from 'solid-js';
import type { AdmisiStageTimelineItem } from '../../controllers/admisiController';

interface Props {
  timeline: AdmisiStageTimelineItem[];
  loading?: boolean;
}

export default function AdmisiStageTimeline(props: Props) {
  const getStageBadge = (stage: AdmisiStageTimelineItem) => {
    if (stage.isBypass) {
      return {
        label: 'Dilewati (Bypass)',
        class:
          'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
      };
    }
    if (!stage.isPublished) {
      return {
        label: 'Menunggu Pengumuman',
        class:
          'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-400 border border-secondary-200 dark:border-secondary-700',
      };
    }
    switch (stage.status) {
      case 'LULUS':
        return {
          label: 'LULUS',
          class:
            'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800',
        };
      case 'TIDAK_LULUS':
        return {
          label: 'TIDAK LULUS',
          class:
            'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800',
        };
      case 'BYPASS':
        return {
          label: 'Bypass',
          class:
            'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-200 dark:border-purple-800',
        };
      default:
        return {
          label: 'Proses Evaluasi',
          class:
            'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800',
        };
    }
  };

  const getStageIcon = (kode: string) => {
    switch (kode) {
      case 'BIAYA_DAFTAR':
        return '💳';
      case 'VERIFIKASI_BERKAS':
        return '📄';
      case 'TES_TEORI':
        return '✍️';
      case 'TES_FISIK_WAWANCARA':
        return '🗣️';
      case 'TES_KESEHATAN':
        return '🩺';
      case 'DAFTAR_ULANG_UKT':
        return '🎓';
      default:
        return '📌';
    }
  };

  const formatDate = (iso?: string | null) => {
    if (!iso) return null;
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div class="bg-white dark:bg-secondary-800/40 border border-secondary-200/80 dark:border-secondary-700/80 rounded-2xl p-6 shadow-sm">
      <div class="flex items-center justify-between mb-6 pb-4 border-b border-secondary-100 dark:border-secondary-800">
        <div>
          <h2 class="text-lg font-semibold tracking-tight text-ink dark:text-white">Tahapan Seleksi PMB</h2>
          <p class="text-xs text-secondary-500 mt-0.5">
            Pantau status kelulusan di tiap tahapan seleksi secara berkala
          </p>
        </div>
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-action/10 text-action">
          <span class="w-1.5 h-1.5 rounded-full bg-action animate-pulse" />
          Realtime Status
        </span>
      </div>

      <Show when={props.loading}>
        <div class="py-8 text-center text-sm text-secondary-400">Memuat tahapan seleksi...</div>
      </Show>

      <Show when={!props.loading && props.timeline?.length === 0}>
        <div class="py-8 text-center text-sm text-secondary-400">Belum ada tahapan seleksi yang dikonfigurasi.</div>
      </Show>

      <div class="relative pl-6 space-y-6 before:absolute before:left-[19px] before:top-2 before:bottom-2 before:w-0.5 before:bg-secondary-200 dark:before:bg-secondary-700">
        <For each={props.timeline}>
          {(stage) => {
            const badge = getStageBadge(stage);
            return (
              <div class="relative flex items-start gap-4">
                {/* Step Circle Indicator */}
                <div
                  class={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-sm shadow-sm transition-transform active:scale-95 ${
                    stage.isBypass
                      ? 'bg-purple-500 text-white ring-4 ring-purple-50 dark:ring-purple-950/40'
                      : stage.isPublished && stage.status === 'LULUS'
                        ? 'bg-emerald-500 text-white ring-4 ring-emerald-50 dark:ring-emerald-950/40'
                        : stage.isPublished && stage.status === 'TIDAK_LULUS'
                          ? 'bg-rose-500 text-white ring-4 ring-rose-50 dark:ring-rose-950/40'
                          : 'bg-white dark:bg-secondary-800 border-2 border-secondary-300 dark:border-secondary-600 text-secondary-600 ring-4 ring-secondary-50 dark:ring-secondary-900/20'
                  }`}
                >
                  <span>{getStageIcon(stage.kode)}</span>
                </div>

                {/* Content Box */}
                <div class="flex-1 bg-surface-subtle/50 dark:bg-secondary-800/60 border border-secondary-200/60 dark:border-secondary-700/60 rounded-xl p-4 transition-all hover:border-secondary-300 dark:hover:border-secondary-600">
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div class="flex items-center gap-2">
                      <span class="text-xs font-mono text-secondary-400 font-medium">#{stage.urutan}</span>
                      <h3 class="font-semibold text-sm text-ink dark:text-white">{stage.namaTahap}</h3>
                    </div>
                    <span class={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge.class}`}>{badge.label}</span>
                  </div>

                  {/* Dates info */}
                  <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-secondary-500 mt-2">
                    <Show when={stage.tanggalMulai || stage.tanggalSelesai}>
                      <span class="inline-flex items-center gap-1">
                        🗓️ Pelaksanaan:{' '}
                        <strong class="font-medium text-secondary-700 dark:text-secondary-300">
                          {formatDate(stage.tanggalMulai)}
                          {stage.tanggalSelesai ? ` — ${formatDate(stage.tanggalSelesai)}` : ''}
                        </strong>
                      </span>
                    </Show>
                    <Show when={stage.tanggalPengumuman}>
                      <span class="inline-flex items-center gap-1">
                        📢 Pengumuman:{' '}
                        <strong class="font-medium text-secondary-700 dark:text-secondary-300">
                          {formatDate(stage.tanggalPengumuman)}
                        </strong>
                      </span>
                    </Show>
                  </div>

                  {/* Score & Note Display */}
                  <Show when={stage.isPublished}>
                    <div class="mt-3 pt-3 border-t border-secondary-200/50 dark:border-secondary-700/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <Show when={stage.score !== null && stage.score !== undefined}>
                        <div class="inline-flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2.5 py-1 rounded-lg font-medium">
                          <span>Skor Tahap:</span>
                          <strong class="font-bold">{stage.score}</strong>
                        </div>
                      </Show>
                      <Show when={stage.catatan}>
                        <p class="text-secondary-600 dark:text-secondary-300 italic text-xs">
                          Catatan: &ldquo;{stage.catatan}&rdquo;
                        </p>
                      </Show>
                    </div>
                  </Show>

                  {/* Pending Notice */}
                  <Show when={!stage.isPublished && !stage.isBypass}>
                    <div class="mt-2 text-[11px] text-secondary-400 dark:text-secondary-500 italic">
                      <Show when={!stage.isAnnounceTime}>Hasil akan diumumkan sesuai jadwal penetapan.</Show>
                      <Show when={stage.isAnnounceTime && !stage.isDirekturApproved}>
                        Hasil sedang dalam proses pengesahan SK Pleno pimpinan.
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
            );
          }}
        </For>
      </div>
    </div>
  );
}
