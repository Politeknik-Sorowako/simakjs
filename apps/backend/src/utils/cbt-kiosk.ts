/**
 * Sinyal klien aplikasi kiosk CBT (Android/iOS).
 *
 * Nilai-nilai di sini dilaporkan oleh aplikasi (WebView) dan HANYA dipakai untuk
 * tampilan pengawasan serta pengecualian kebijakan perangkat yang sah. Jangan
 * pernah memakai flag ini sebagai satu-satunya dasar keputusan keamanan: server
 * tetap menegakkan aturan ujian (heartbeat, device binding, auto-lock).
 */

export type CbtKioskType = 'aac' | 'guided_access' | 'screen_pinning' | 'device_owner' | 'browser';

export const CBT_KIOSK_TYPES: readonly CbtKioskType[] = [
  'aac',
  'guided_access',
  'screen_pinning',
  'device_owner',
  'browser',
];

/** Tipe kiosk yang dianggap benar-benar mengunci perangkat. */
const LOCKING_KIOSK_TYPES: ReadonlySet<CbtKioskType> = new Set([
  'aac',
  'guided_access',
  'screen_pinning',
  'device_owner',
]);

export interface CbtKioskSignals {
  app?: string | null;
  appVersion?: string | null;
  kioskMode?: boolean | null;
  kioskType?: string | null;
  captureDetected?: boolean | null;
  platform?: string | null;
}

export interface CbtKioskEvaluation {
  /** Klien mengaku berjalan di aplikasi kiosk dengan mode terkunci. */
  isKiosk: boolean;
  /** Klien kiosk memenuhi syarat versi minimum & fitur kiosk diaktifkan admin. */
  approved: boolean;
  type: CbtKioskType | null;
  appVersion: string | null;
}

export function normalizeKioskType(value?: string | null): CbtKioskType | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return (CBT_KIOSK_TYPES as readonly string[]).includes(normalized) ? (normalized as CbtKioskType) : null;
}

function parseVersion(value?: string | null): number[] | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((part) => Number(part) || 0);
}

/**
 * Membandingkan dua versi semver sederhana (`1.2.3`). Mengembalikan nilai
 * positif bila `a` lebih baru dari `b`, negatif bila lebih lama, 0 bila sama.
 * Versi yang tidak valid dianggap sama agar tidak memblokir klien secara salah.
 */
export function compareAppVersion(a?: string | null, b?: string | null): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l - r;
  }
  return 0;
}

/** Versi dianggap memenuhi syarat bila minimum kosong/`0.0.0`, atau versi klien >= minimum. */
export function meetsMinAppVersion(appVersion?: string | null, minAppVersion?: string | null): boolean {
  if (!minAppVersion || minAppVersion.trim() === '' || minAppVersion.trim() === '0') return true;
  const parsedMin = parseVersion(minAppVersion);
  if (!parsedMin || parsedMin.every((n) => n === 0)) return true;
  if (!parseVersion(appVersion)) return false;
  return compareAppVersion(appVersion, minAppVersion) >= 0;
}

/**
 * Menilai sinyal kiosk dari klien. `approved` hanya true bila fitur kiosk
 * diaktifkan admin dan versi aplikasi memenuhi minimum.
 */
export function evaluateKioskClient(
  signals?: CbtKioskSignals | null,
  options?: { enabled?: boolean; minAppVersion?: string | null },
): CbtKioskEvaluation {
  const type = normalizeKioskType(signals?.kioskType);
  const isKiosk =
    Boolean(signals?.kioskMode) &&
    type !== null &&
    LOCKING_KIOSK_TYPES.has(type) &&
    (signals?.app ?? 'cbt-kiosk') === 'cbt-kiosk';
  const appVersion = signals?.appVersion?.trim() || null;
  const enabled = options?.enabled !== false;
  const approved = isKiosk && enabled && meetsMinAppVersion(appVersion, options?.minAppVersion ?? null);
  return { isKiosk, approved, type, appVersion };
}

/** Label ringkas untuk Live Proctoring. */
export function formatKioskLabel(type: CbtKioskType | null, appVersion?: string | null): string {
  const typeLabel: Record<CbtKioskType, string> = {
    aac: 'AAC',
    guided_access: 'Guided Access',
    screen_pinning: 'Screen Pinning',
    device_owner: 'Kiosk Perangkat',
    browser: 'Browser',
  };
  const base = type ? (typeLabel[type] ?? type) : 'Kiosk';
  return appVersion ? `Kiosk v${appVersion} (${base})` : `Kiosk (${base})`;
}
