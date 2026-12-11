import { createMemo, For, Show } from 'solid-js';
import { type CbtProctorViolationAlert, cbtRelativeTime, cbtViolationEventLabel } from '../../utils/cbt-proctor-alert';

export interface ProctorViolationAlarmProps {
  /** Pelanggaran baru yang belum diakui. */
  alerts: CbtProctorViolationAlert[];
  alarmEnabled: boolean;
  /** Jam acuan agar waktu relatif ikut berdetak. */
  nowMs: number;
  onToggleAlarm: () => void;
  onTestAlarm: () => void;
  onAcknowledge: (alertId: string) => void;
  onAcknowledgeAll: () => void;
  onFocusParticipant: (alert: CbtProctorViolationAlert) => void;
}

const BellIcon = (props: { muted?: boolean }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    <Show when={props.muted}>
      <path d="M2 2l20 20" />
    </Show>
  </svg>
);

/**
 * Banner alarm pelanggaran Live Proctor.
 *
 * Banner kritis tetap tampil sampai diakui; kontrol alarm (aktif/nonaktif, uji,
 * akui semua) selalu tersedia agar pengawas dapat mengatur kebisingan ruang.
 */
export function ProctorViolationAlarm(props: ProctorViolationAlarmProps) {
  const visibleAlerts = createMemo(() => props.alerts.slice(0, 3));
  const extraCount = createMemo(() => Math.max(0, props.alerts.length - visibleAlerts().length));
  const summaryText = createMemo(() => {
    const list = props.alerts;
    if (list.length === 0) return '';
    const names = list
      .slice(0, 3)
      .map((alert) => alert.namaLengkap)
      .join(', ');
    return list.length === 1
      ? `Pelanggaran baru dari ${names}`
      : `${list.length} peserta melanggar: ${names}${list.length > 3 ? ', dan lainnya' : ''}`;
  });

  return (
    <div class="space-y-2">
      <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={props.onToggleAlarm}
          aria-pressed={props.alarmEnabled}
          class={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold border transition active:scale-95 ${
            props.alarmEnabled
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          <BellIcon muted={!props.alarmEnabled} />
          <span>{props.alarmEnabled ? 'Alarm aktif' : 'Aktifkan alarm'}</span>
        </button>
        <button
          type="button"
          onClick={props.onTestAlarm}
          disabled={!props.alarmEnabled}
          class="px-2.5 py-1 rounded-full font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-40 transition active:scale-95"
        >
          Uji alarm
        </button>
        <Show when={props.alerts.length > 0}>
          <button
            type="button"
            onClick={props.onAcknowledgeAll}
            class="px-2.5 py-1 rounded-full font-semibold border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 transition active:scale-95"
          >
            Akui semua ({props.alerts.length})
          </button>
        </Show>
        <span class="text-slate-400 dark:text-slate-500">
          {props.alarmEnabled
            ? 'Bunyi singkat setiap ada pelanggaran baru. Jika suara belum terdengar setelah halaman dimuat, tekan Uji alarm sekali.'
            : 'Bunyi alarm nonaktif. Banner pelanggaran tetap tampil.'}
        </span>
      </div>

      <Show when={props.alerts.length > 0}>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          class="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50/90 dark:bg-rose-950/40 px-4 py-3 shadow-sm"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                Alarm pelanggaran
              </p>
              <p class="text-sm font-semibold text-rose-900 dark:text-rose-100 mt-0.5">{summaryText()}</p>
            </div>
            <span class="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white tabular-nums">
              {props.alerts.length}
            </span>
          </div>

          <ul class="mt-2 space-y-1.5">
            <For each={visibleAlerts()}>
              {(alert) => (
                <li class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-rose-900 dark:text-rose-100">
                  <span class="font-semibold truncate max-w-[13rem]">{alert.namaLengkap}</span>
                  <span class="font-mono text-[10px] text-rose-700/80 dark:text-rose-300/80">{alert.nomorPeserta}</span>
                  <span class="text-rose-700 dark:text-rose-300">•</span>
                  <span class="font-medium">{cbtViolationEventLabel(alert.eventType)}</span>
                  <span class="text-rose-600/80 dark:text-rose-300/70">{cbtRelativeTime(alert.atMs, props.nowMs)}</span>
                  <span class="ml-auto inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => props.onFocusParticipant(alert)}
                      class="px-2 py-0.5 rounded-full font-semibold bg-white/80 dark:bg-slate-900/70 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-200 transition active:scale-95"
                    >
                      Lihat
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onAcknowledge(alert.id)}
                      class="px-2 py-0.5 rounded-full font-semibold text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition"
                    >
                      Akui
                    </button>
                  </span>
                </li>
              )}
            </For>
          </ul>

          <Show when={extraCount() > 0}>
            <p class="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
              +{extraCount()} pelanggaran lain menunggu diakui.
            </p>
          </Show>
        </div>
      </Show>
    </div>
  );
}

export default ProctorViolationAlarm;
