/**
 * Ringkasan Log Kejadian Pelanggaran CBT.
 *
 * "Total di luar ujian" dihitung sebagai gabungan (union) interval:
 * - interval `RETURN_TO_EXAM` (peserta keluar lalu kembali), dan
 * - interval attempt terblokir dari terkunci sampai dibuka pengawas.
 *
 * Union dipakai agar kejadian yang tumpang tindih (mis. peserta kembali saat
 * masih terkunci) tidak dihitung dua kali.
 */

export interface CbtCheatLogLike {
  eventType: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface CbtCheatSummary {
  /** Total waktu di luar ujian (gabungan interval, tanpa duplikasi). */
  totalAwayMs: number;
  /** Interval gabungan terlama. */
  longestAwayMs: number;
  /** Jumlah event pelanggaran peserta. */
  violationCount: number;
  /** Jumlah event kembali mengerjakan yang memiliki durasi valid. */
  returnCount: number;
}

export const CBT_VIOLATION_EVENT_TYPES = new Set([
  'TAB_SWITCH',
  'WINDOW_BLUR',
  'EXIT_FULLSCREEN',
  'COPY_PASTE',
  'DEVTOOLS',
  'MULTI_DEVICE_ATTEMPT',
]);

const asFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const parseTimestamp = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

/** Durasi "di luar ujian" dari event kembali mengerjakan. */
export const cheatLogDurationMs = (log: CbtCheatLogLike): number | null => {
  const raw = asFiniteNumber(log.metadata?.durationMs);
  return raw !== null && raw >= 0 ? raw : null;
};

/** Durasi attempt terblokir dari terkunci sampai dibuka pengawas. */
export const cheatLogLockedDurationMs = (log: CbtCheatLogLike): number | null => {
  const raw = asFiniteNumber(log.metadata?.lockedDurationMs);
  return raw !== null && raw >= 0 ? raw : null;
};

const mergeIntervals = (intervals: Array<[number, number]>): Array<[number, number]> => {
  const sorted = intervals
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end >= start)
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
};

export function summarizeCheatLogs(logs: CbtCheatLogLike[], ongoingLockStartedAtMs?: number | null): CbtCheatSummary {
  const intervals: Array<[number, number]> = [];
  let violationCount = 0;
  let returnCount = 0;

  for (const log of logs) {
    if (CBT_VIOLATION_EVENT_TYPES.has(log.eventType)) {
      violationCount += 1;
    }

    if (log.eventType === 'RETURN_TO_EXAM') {
      const duration = cheatLogDurationMs(log);
      if (duration === null) continue;
      const awayStartedAt = parseTimestamp(log.metadata?.awayStartedAt);
      const loggedAt = parseTimestamp(log.createdAt);
      const start = awayStartedAt ?? (loggedAt !== null ? loggedAt - duration : null);
      if (start === null) continue;
      intervals.push([start, start + duration]);
      returnCount += 1;
      continue;
    }

    const lockedDuration = cheatLogLockedDurationMs(log);
    if (lockedDuration === null) continue;
    const lockedAt = parseTimestamp(log.metadata?.lockedAt);
    const loggedAt = parseTimestamp(log.createdAt);
    const start = lockedAt ?? (loggedAt !== null ? loggedAt - lockedDuration : null);
    if (start === null) continue;
    intervals.push([start, start + lockedDuration]);
  }

  // Attempt yang masih terkunci: hitung sampai sekarang agar waktu tetap tercatat.
  if (
    ongoingLockStartedAtMs !== null &&
    ongoingLockStartedAtMs !== undefined &&
    Number.isFinite(ongoingLockStartedAtMs)
  ) {
    intervals.push([ongoingLockStartedAtMs, Math.max(ongoingLockStartedAtMs, Date.now())]);
  }

  const merged = mergeIntervals(intervals);
  let totalAwayMs = 0;
  let longestAwayMs = 0;
  for (const [start, end] of merged) {
    const duration = end - start;
    totalAwayMs += duration;
    longestAwayMs = Math.max(longestAwayMs, duration);
  }

  return { totalAwayMs, longestAwayMs, violationCount, returnCount };
}
