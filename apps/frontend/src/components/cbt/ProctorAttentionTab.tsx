import { createMemo, createSignal, For, Show } from 'solid-js';
import { type CbtProctorAlertSeverity, cbtProctorSeverityRank, cbtRelativeTime } from '../../utils/cbt-proctor-alert';

export interface ProctorAttentionItem {
  participantId: number;
  nomorPeserta: string;
  namaLengkap: string;
  examLabel: string | null;
  attemptId: number;
  status: string;
  isPaused: boolean;
  remainingSeconds: number | null;
  violationCount: number;
  maxCheatViolations: number;
  lastViolationAtMs: number | null;
  lastViolationLabel: string | null;
  deviceLabel: string | null;
  severity: CbtProctorAlertSeverity;
  reasons: string[];
  selected: boolean;
  highlighted?: boolean;
}

export interface ProctorAttentionTabProps {
  items: ProctorAttentionItem[];
  nowMs: number;
  allSelected: boolean;
  onToggleSelect: (participantId: number) => void;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onUnlock: (attemptId: number, nama: string) => void;
  onOpenLogs: (attemptId: number) => void;
  onPause: (attemptId: number, nama: string) => void;
  onResume: (attemptId: number, nama: string) => void;
  onExtraTime: (attemptId: number) => void;
  onForceSubmit: (attemptId: number, nama: string) => void;
  onInspect: (participantId: number) => void;
}

type SeverityFilter = 'ALL' | CbtProctorAlertSeverity;

const severityMeta: Record<CbtProctorAlertSeverity, { label: string; chip: string; card: string; dot: string }> = {
  critical: {
    label: 'Kritis',
    chip: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
    card: 'border-rose-300 dark:border-rose-900 ring-1 ring-rose-100 dark:ring-rose-950/60',
    dot: 'bg-rose-500',
  },
  warning: {
    label: 'Waspada',
    chip: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    card: 'border-amber-300 dark:border-amber-900 ring-1 ring-amber-100 dark:ring-amber-950/60',
    dot: 'bg-amber-500',
  },
  attention: {
    label: 'Perhatian',
    chip: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900',
    card: 'border-blue-200 dark:border-blue-900 ring-1 ring-blue-100 dark:ring-blue-950/60',
    dot: 'bg-blue-500',
  },
};

const formatCountdown = (seconds: number | null): string => {
  if (seconds === null) return '–';
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}j ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const actionClass = 'px-2.5 py-1 rounded-full text-[11px] font-semibold transition active:scale-95';

/**
 * Tab triase peserta yang membutuhkan pengawasan khusus.
 *
 * Filter pencarian & paket sudah diterapkan induk; komponen ini menambahkan
 * filter tingkat keparahan dan pengurutan (severity → pelanggaran terbaru).
 */
export function ProctorAttentionTab(props: ProctorAttentionTabProps) {
  const [severityFilter, setSeverityFilter] = createSignal<SeverityFilter>('ALL');

  const counts = createMemo(() => {
    const base: Record<CbtProctorAlertSeverity, number> = { critical: 0, warning: 0, attention: 0 };
    for (const item of props.items) base[item.severity] += 1;
    return base;
  });

  const sortedItems = createMemo(() => {
    const filter = severityFilter();
    const list = props.items.filter((item) => filter === 'ALL' || item.severity === filter);
    return [...list].sort((a, b) => {
      const bySeverity = cbtProctorSeverityRank(b.severity) - cbtProctorSeverityRank(a.severity);
      if (bySeverity !== 0) return bySeverity;
      const aLast = a.lastViolationAtMs ?? 0;
      const bLast = b.lastViolationAtMs ?? 0;
      if (aLast !== bLast) return bLast - aLast;
      if (a.violationCount !== b.violationCount) return b.violationCount - a.violationCount;
      return (b.remainingSeconds ?? 0) - (a.remainingSeconds ?? 0);
    });
  });

  const filterButtonClass = (active: boolean, tone: 'critical' | 'warning' | 'attention' | 'neutral') => {
    if (!active) return 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white';
    switch (tone) {
      case 'critical':
        return 'bg-rose-600 text-white shadow-sm font-bold';
      case 'warning':
        return 'bg-amber-500 text-white shadow-sm font-bold';
      case 'attention':
        return 'bg-blue-600 text-white shadow-sm font-bold';
      default:
        return 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm font-bold';
    }
  };

  return (
    <div class="space-y-3">
      <div class="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-sm space-y-2.5">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div class="inline-flex flex-wrap gap-1 p-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setSeverityFilter('ALL')}
              class={`px-3 py-1 rounded-full transition-all ${filterButtonClass(severityFilter() === 'ALL', 'neutral')}`}
            >
              Semua ({props.items.length})
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('critical')}
              class={`px-3 py-1 rounded-full transition-all ${filterButtonClass(severityFilter() === 'critical', 'critical')}`}
            >
              Kritis ({counts().critical})
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('warning')}
              class={`px-3 py-1 rounded-full transition-all ${filterButtonClass(severityFilter() === 'warning', 'warning')}`}
            >
              Waspada ({counts().warning})
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('attention')}
              class={`px-3 py-1 rounded-full transition-all ${filterButtonClass(severityFilter() === 'attention', 'attention')}`}
            >
              Perhatian ({counts().attention})
            </button>
          </div>

          <div class="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
            <label class="inline-flex items-center gap-1.5 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={props.allSelected}
                onChange={props.onToggleSelectAll}
                class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/40"
              />
              <span>Pilih semua terfilter</span>
            </label>
            <Show when={props.items.some((item) => item.selected)}>
              <button
                type="button"
                onClick={props.onClearSelection}
                class="font-semibold text-blue-700 dark:text-blue-300 hover:underline"
              >
                Kosongkan pilihan
              </button>
            </Show>
            <span>Urut: keparahan → pelanggaran terbaru</span>
          </div>
        </div>
        <p class="text-[11px] text-slate-500 dark:text-slate-400">
          Peserta terkunci, melanggar, idle, atau heartbeat bolong dikumpulkan di sini agar pengawas fokus menangani
          kasus prioritas.
        </p>
      </div>

      <Show
        when={sortedItems().length > 0}
        fallback={
          <div class="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
            <p class="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Tidak ada peserta yang perlu pengawasan khusus.
            </p>
            <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Peserta yang melanggar, terkunci, idle, atau heartbeat-nya bolong akan muncul di sini secara otomatis.
            </p>
          </div>
        }
      >
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          <For each={sortedItems()}>
            {(item) => {
              const meta = severityMeta[item.severity];
              return (
                <article
                  class={`rounded-2xl border bg-white dark:bg-slate-900 p-3.5 shadow-sm space-y-2.5 transition-all ${
                    meta.card
                  } ${item.highlighted ? 'ring-2 ring-rose-400 dark:ring-rose-600' : ''}`}
                  aria-label={`Pengawasan ${item.namaLengkap}`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class={`h-2 w-2 rounded-full ${meta.dot}`} aria-hidden="true" />
                        <span
                          class={`inline-flex items-center px-1.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${meta.chip}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <h4 class="mt-1 text-sm font-bold text-slate-900 dark:text-white truncate">{item.namaLengkap}</h4>
                      <p class="text-[11px] text-slate-500 dark:text-slate-400">
                        <span class="font-mono">{item.nomorPeserta}</span>
                        <Show when={item.examLabel}>
                          <span> • Paket {item.examLabel}</span>
                        </Show>
                      </p>
                    </div>
                    <label class="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() => props.onToggleSelect(item.participantId)}
                        aria-label={`Pilih ${item.namaLengkap}`}
                        class="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500/40"
                      />
                      <span>Pilih</span>
                    </label>
                  </div>

                  <div class="flex flex-wrap gap-1">
                    <For each={item.reasons}>
                      {(reason) => (
                        <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                          {reason}
                        </span>
                      )}
                    </For>
                  </div>

                  <dl class="grid grid-cols-3 gap-1.5 text-[10px]">
                    <div class="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-1.5">
                      <dt class="text-slate-500 dark:text-slate-400">Pelanggaran</dt>
                      <dd class="font-bold text-slate-900 dark:text-white tabular-nums">
                        {item.violationCount}
                        <span class="font-normal text-slate-400">/{item.maxCheatViolations || '–'}</span>
                      </dd>
                    </div>
                    <div class="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-1.5">
                      <dt class="text-slate-500 dark:text-slate-400">Sisa waktu</dt>
                      <dd class="font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCountdown(item.remainingSeconds)}
                      </dd>
                    </div>
                    <div class="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-1.5">
                      <dt class="text-slate-500 dark:text-slate-400">Status</dt>
                      <dd class="font-bold text-slate-900 dark:text-white truncate">
                        {item.isPaused ? 'Dijeda' : item.status === 'LOCKED' ? 'Terkunci' : 'Mengerjakan'}
                      </dd>
                    </div>
                  </dl>

                  <div class="text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                    <p>
                      Pelanggaran terakhir:{' '}
                      <span class="font-medium text-slate-700 dark:text-slate-200">
                        {item.lastViolationAtMs
                          ? `${item.lastViolationLabel || 'Pelanggaran'} • ${cbtRelativeTime(item.lastViolationAtMs, props.nowMs)}`
                          : 'Belum ada'}
                      </span>
                    </p>
                    <Show when={item.deviceLabel}>
                      <p class="truncate">Perangkat: {item.deviceLabel}</p>
                    </Show>
                  </div>

                  <div class="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                    <Show when={item.status === 'LOCKED' && !item.isPaused}>
                      <button
                        type="button"
                        onClick={() => props.onUnlock(item.attemptId, item.namaLengkap)}
                        class={`${actionClass} bg-amber-500 hover:bg-amber-600 text-white`}
                      >
                        Buka Kunci
                      </button>
                    </Show>
                    <Show when={item.isPaused}>
                      <button
                        type="button"
                        onClick={() => props.onResume(item.attemptId, item.namaLengkap)}
                        class={`${actionClass} bg-blue-600 hover:bg-blue-700 text-white`}
                      >
                        Lanjutkan
                      </button>
                    </Show>
                    <button
                      type="button"
                      onClick={() => props.onOpenLogs(item.attemptId)}
                      class={`${actionClass} bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200`}
                    >
                      Log Pelanggaran
                    </button>
                    <Show when={item.status === 'IN_PROGRESS' && !item.isPaused}>
                      <button
                        type="button"
                        onClick={() => props.onPause(item.attemptId, item.namaLengkap)}
                        class={`${actionClass} bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200`}
                      >
                        Jeda
                      </button>
                    </Show>
                    <button
                      type="button"
                      onClick={() => props.onExtraTime(item.attemptId)}
                      class={`${actionClass} bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900`}
                    >
                      + Waktu
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onInspect(item.participantId)}
                      class={`${actionClass} ml-auto bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300`}
                    >
                      Pantau
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onForceSubmit(item.attemptId, item.namaLengkap)}
                      class={`${actionClass} bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300`}
                    >
                      Kumpulkan
                    </button>
                  </div>
                </article>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}

export default ProctorAttentionTab;
