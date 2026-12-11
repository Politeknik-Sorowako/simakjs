/**
 * Utilitas alarm pelanggaran & triase pengawasan Live Proctor CBT.
 *
 * Semua fungsi di sini murni (tanpa side effect) agar mudah diuji dan dipakai
 * ulang oleh banner alarm maupun tab "Perlu Pengawasan".
 */

/** Urutan tingkat keparahan untuk pengurutan (semakin besar semakin kritis). */
export type CbtProctorAlertSeverity = 'attention' | 'warning' | 'critical';

export const CBT_PROCTOR_SEVERITY_RANK: Record<CbtProctorAlertSeverity, number> = {
  attention: 1,
  warning: 2,
  critical: 3,
};

/** Event pelanggaran yang memicu alarm (bukan event prosedural pengawas). */
export const CBT_PROCTOR_VIOLATION_EVENT_TYPES = new Set([
  'TAB_SWITCH',
  'WINDOW_BLUR',
  'EXIT_FULLSCREEN',
  'COPY_PASTE',
  'DEVTOOLS',
  'MULTI_DEVICE_ATTEMPT',
]);

export const CBT_VIOLATION_EVENT_LABELS: Record<string, string> = {
  TAB_SWITCH: 'Berpindah tab/jendela',
  WINDOW_BLUR: 'Jendela ujian kehilangan fokus',
  EXIT_FULLSCREEN: 'Keluar mode fullscreen',
  COPY_PASTE: 'Percobaan salin/tempel',
  DEVTOOLS: 'Membuka developer tools',
  MULTI_DEVICE_ATTEMPT: 'Percobaan multi-perangkat',
  RETURN_TO_EXAM: 'Kembali mengerjakan',
  PROCTOR_UNLOCK: 'Dibuka pengawas',
  PROCTOR_FORCE_SUBMIT: 'Dikumpulkan paksa pengawas',
};

export const cbtViolationEventLabel = (eventType: string | null | undefined): string => {
  if (!eventType) return 'Pelanggaran';
  return CBT_VIOLATION_EVENT_LABELS[eventType] || eventType.replaceAll('_', ' ').toLowerCase();
};

export interface CbtProctorAttemptLike {
  id: number;
  status: string;
  cheatViolationCount: number;
  isIdle?: boolean;
  idleSeconds?: number;
  isPaused?: boolean;
  needsReview?: boolean;
  heartbeatGapCount?: number;
  lockedAt?: string | null;
  lockReason?: string | null;
  lastViolationAt?: string | null;
  lastViolationType?: string | null;
}

export interface CbtProctorParticipantLike<A extends CbtProctorAttemptLike> {
  participantId: number;
  nomorPeserta: string;
  namaLengkap: string;
  examLabel?: string | null;
  attempt: A | null;
}

export interface CbtProctorViolationAlert {
  /** Kunci unik stabil untuk daftar SolidJS. */
  id: string;
  attemptId: number;
  participantId: number;
  namaLengkap: string;
  nomorPeserta: string;
  eventType: string;
  /** ISO timestamp kejadian. */
  at: string;
  atMs: number;
}

const parseTimestampMs = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Status attempt yang masih dianggap aktif untuk pengawasan. */
const ACTIVE_ATTEMPT_STATUSES = new Set(['IN_PROGRESS', 'LOCKED']);

export const isCbtAttemptActiveForProctoring = (attempt: CbtProctorAttemptLike | null): boolean =>
  Boolean(attempt && ACTIVE_ATTEMPT_STATUSES.has(attempt.status));

/**
 * Inisialisasi baseline saat halaman Live Proctor pertama dibuka. Pelanggaran
 * lama tidak boleh memicu alarm, tetapi tetap dipakai sebagai pembanding.
 */
export function collectViolationBaseline<A extends CbtProctorAttemptLike>(
  participants: Array<CbtProctorParticipantLike<A>>,
): Map<number, number> {
  const baseline = new Map<number, number>();
  for (const participant of participants) {
    const attempt = participant.attempt;
    if (!attempt) continue;
    const atMs = parseTimestampMs(attempt.lastViolationAt);
    if (atMs !== null) baseline.set(attempt.id, atMs);
  }
  return baseline;
}

export interface ViolationScanResult {
  alerts: CbtProctorViolationAlert[];
  baseline: Map<number, number>;
}

/**
 * Deteksi pelanggaran baru dibanding baseline sebelumnya.
 *
 * - Attempt yang belum dikenal hanya mengisi baseline (tidak memicu alarm).
 * - Attempt yang timestamp-nya hilang (mis. reset sesi) menghapus baseline.
 * - Event yang terjadi saat polling dijeda tetap tertangkap pada poll berikutnya.
 */
export function scanViolationAlerts<A extends CbtProctorAttemptLike>(
  participants: Array<CbtProctorParticipantLike<A>>,
  previousBaseline: Map<number, number>,
): ViolationScanResult {
  const baseline = new Map(previousBaseline);
  const alerts: CbtProctorViolationAlert[] = [];

  for (const participant of participants) {
    const attempt = participant.attempt;
    if (!attempt) continue;

    const atMs = parseTimestampMs(attempt.lastViolationAt);
    if (atMs === null) {
      baseline.delete(attempt.id);
      continue;
    }

    const previous = baseline.get(attempt.id);
    if (previous !== undefined && atMs > previous) {
      alerts.push({
        id: `${attempt.id}-${atMs}`,
        attemptId: attempt.id,
        participantId: participant.participantId,
        namaLengkap: participant.namaLengkap,
        nomorPeserta: participant.nomorPeserta,
        eventType: attempt.lastViolationType || 'UNKNOWN',
        at: new Date(atMs).toISOString(),
        atMs,
      });
    }
    baseline.set(attempt.id, atMs);
  }

  return { alerts, baseline };
}

export interface CbtProctorAttentionAssessment {
  /** Tingkat keparahan tertinggi; `null` berarti tidak perlu pengawasan khusus. */
  severity: CbtProctorAlertSeverity | null;
  /** Alasan dalam bahasa manusia, untuk chip pada kartu. */
  reasons: string[];
  /** Rincian mentah untuk pengurutan/tooltip. */
  detail: {
    locked: boolean;
    paused: boolean;
    violationCount: number;
    reachedViolationLimit: boolean;
    idle: boolean;
    idleSeconds: number;
    heartbeatGap: boolean;
  };
}

const SEVERITY_ORDER: CbtProctorAlertSeverity[] = ['critical', 'warning', 'attention'];

/** Ambil tingkat keparahan tertinggi dari daftar kandidat. */
const highestSeverity = (candidates: CbtProctorAlertSeverity[]): CbtProctorAlertSeverity | null => {
  for (const severity of SEVERITY_ORDER) {
    if (candidates.includes(severity)) return severity;
  }
  return null;
};

/**
 * Tentukan tingkat keparahan peserta:
 * - critical: terkunci karena pelanggaran, atau sudah mencapai batas pelanggaran.
 * - warning: ada pelanggaran, idle, atau heartbeat bolong.
 * - attention: dijeda pengawas.
 */
export function assessProctorAttention(
  attempt: CbtProctorAttemptLike | null,
  maxCheatViolations: number,
): CbtProctorAttentionAssessment {
  const empty: CbtProctorAttentionAssessment = {
    severity: null,
    reasons: [],
    detail: {
      locked: false,
      paused: false,
      violationCount: 0,
      reachedViolationLimit: false,
      idle: false,
      idleSeconds: 0,
      heartbeatGap: false,
    },
  };

  if (!isCbtAttemptActiveForProctoring(attempt) || !attempt) return empty;

  const locked = attempt.status === 'LOCKED';
  const paused = locked && Boolean(attempt.isPaused);
  const violationCount = Math.max(0, attempt.cheatViolationCount || 0);
  const violationLimit = maxCheatViolations > 0 ? maxCheatViolations : 0;
  const reachedViolationLimit = violationLimit > 0 && violationCount >= violationLimit;
  const idle = Boolean(attempt.isIdle);
  const idleSeconds = Math.max(0, attempt.idleSeconds || 0);
  const heartbeatGap = Boolean(attempt.needsReview) || (attempt.heartbeatGapCount || 0) > 0;

  const severityCandidates: CbtProctorAlertSeverity[] = [];
  const reasons: string[] = [];

  if ((locked && !paused) || reachedViolationLimit) {
    severityCandidates.push('critical');
  }
  if (locked && !paused) reasons.push('Terkunci');
  if (reachedViolationLimit) reasons.push('Batas pelanggaran tercapai');

  if (violationCount > 0 || idle || heartbeatGap) {
    severityCandidates.push('warning');
  }
  if (violationCount > 0) reasons.push(`${violationCount}× pelanggaran`);
  if (idle) {
    const minutes = Math.floor(idleSeconds / 60);
    reasons.push(minutes >= 1 ? `Idle ${minutes} mnt` : 'Idle');
  }
  if (heartbeatGap) reasons.push('Heartbeat bolong');

  if (paused) {
    severityCandidates.push('attention');
    reasons.push('Dijeda pengawas');
  }

  return {
    severity: highestSeverity(severityCandidates),
    reasons,
    detail: {
      locked,
      paused,
      violationCount,
      reachedViolationLimit,
      idle,
      idleSeconds,
      heartbeatGap,
    },
  };
}

/** Nilai pembanding untuk sortir: severity tertinggi lebih dulu. */
export const cbtProctorSeverityRank = (severity: CbtProctorAlertSeverity | null): number =>
  severity ? CBT_PROCTOR_SEVERITY_RANK[severity] : 0;

/** Format waktu relatif ringkas untuk banner/kartu alarm. */
export function cbtRelativeTime(targetMs: number, nowMs: number = Date.now()): string {
  const diffSeconds = Math.max(0, Math.round((nowMs - targetMs) / 1000));
  if (diffSeconds < 10) return 'baru saja';
  if (diffSeconds < 60) return `${diffSeconds} dtk lalu`;
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) return `${minutes} mnt lalu`;
  const hours = Math.round(minutes / 60);
  return `${hours} jam lalu`;
}
