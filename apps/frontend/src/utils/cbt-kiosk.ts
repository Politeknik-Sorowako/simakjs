/**
 * Jembatan aplikasi kiosk CBT (Android/iOS).
 *
 * Semua fungsi di sini aman dipanggil di browser biasa (web `/cbt` tetap
 * berjalan normal tanpa aplikasi kiosk). Shell native menginjeksi
 * `window.__CBT_KIOSK__` sebelum halaman dimuat dan memancarkan
 * `window.dispatchEvent(new CustomEvent('cbt:screen-capture'))` saat
 * tangkapan layar/recording terdeteksi.
 */

export type CbtKioskType = 'aac' | 'guided_access' | 'screen_pinning' | 'device_owner' | 'browser';

export interface CbtKioskInjectedConfig {
  appVersion?: string;
  kioskMode?: boolean;
  kioskType?: CbtKioskType;
  platform?: 'android' | 'ios';
}

export interface CbtKioskSnapshot {
  isKiosk: boolean;
  app: 'cbt-kiosk' | null;
  appVersion: string | null;
  kioskMode: boolean;
  kioskType: CbtKioskType | null;
  captureDetected: boolean;
  platform: 'android' | 'ios' | 'web';
}

interface CapacitorKioskPlugin {
  startKiosk?: () => Promise<unknown>;
  stopKiosk?: () => Promise<unknown>;
  getState?: () => Promise<{ kioskMode?: boolean; kioskType?: string; captureDetected?: boolean }>;
  addListener?: (
    event: string,
    cb: (payload?: unknown) => void,
  ) => Promise<{ remove?: () => void } | void> | { remove?: () => void };
}

interface CbtKioskWindow extends Window {
  __CBT_KIOSK__?: CbtKioskInjectedConfig;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: Record<string, unknown>;
  };
}

let captureDetectedFlag = false;

function getKioskWindow(): CbtKioskWindow | null {
  return typeof window === 'undefined' ? null : (window as CbtKioskWindow);
}

function readInjectedConfig(): CbtKioskInjectedConfig | null {
  return getKioskWindow()?.__CBT_KIOSK__ ?? null;
}

function getCapacitorPlugin(): CapacitorKioskPlugin | null {
  const win = getKioskWindow();
  const plugin = win?.Capacitor?.Plugins?.CbtKiosk;
  return plugin && typeof plugin === 'object' ? (plugin as CapacitorKioskPlugin) : null;
}

/** Apakah halaman berjalan di dalam aplikasi kiosk CBT. */
export function isCbtKioskApp(): boolean {
  return Boolean(readInjectedConfig());
}

/** Snapshot sinkron (tanpa await) untuk dikirim bersama `clientInfo`. */
export function readCbtKioskSnapshot(): CbtKioskSnapshot {
  const injected = readInjectedConfig();
  const platform = injected?.platform === 'ios' ? 'ios' : injected?.platform === 'android' ? 'android' : 'web';
  const kioskType = injected?.kioskType ?? null;
  const isKiosk = Boolean(injected) && injected?.kioskMode !== false;
  return {
    isKiosk,
    app: isKiosk ? 'cbt-kiosk' : null,
    appVersion: injected?.appVersion ?? null,
    kioskMode: isKiosk,
    kioskType,
    captureDetected: captureDetectedFlag,
    platform,
  };
}

/** Tandai bahwa sesi ini pernah mendeteksi tangkapan layar/recording. */
export function markCbtCaptureDetected(): void {
  captureDetectedFlag = true;
}

/**
 * Berlangganan sinyal tangkapan layar dari shell native. Mengembalikan fungsi
 * pembersihan. Tidak melakukan apa pun di browser biasa.
 */
export function subscribeCbtCapture(callback: () => void): () => void {
  const win = getKioskWindow();
  if (!win) return () => {};

  const handler = () => {
    markCbtCaptureDetected();
    callback();
  };

  win.addEventListener('cbt:screen-capture', handler);

  let removeNative: (() => void) | undefined;
  const plugin = getCapacitorPlugin();
  if (plugin?.addListener) {
    try {
      const pending = plugin.addListener('capture', handler);
      if (pending && typeof (pending as Promise<unknown>).then === 'function') {
        void (pending as Promise<{ remove?: () => void } | void>).then((handle) => {
          if (handle && typeof handle.remove === 'function') removeNative = handle.remove;
        });
      } else if (pending && typeof (pending as { remove?: () => void }).remove === 'function') {
        removeNative = (pending as { remove: () => void }).remove;
      }
    } catch {
      // Abaikan: event DOM di atas tetap menjadi jalur utama.
    }
  }

  return () => {
    win.removeEventListener('cbt:screen-capture', handler);
    try {
      removeNative?.();
    } catch {
      // Abaikan
    }
  };
}

/** Minta shell native masuk mode kiosk (best-effort, no-op di browser). */
export async function requestCbtKioskStart(): Promise<void> {
  const plugin = getCapacitorPlugin();
  try {
    await plugin?.startKiosk?.();
  } catch {
    // BYOD: penguncian bisa ditolak pengguna; bukan kegagalan fatal.
  }
}

/** Lepaskan mode kiosk (dipanggil saat keluar ujian). */
export async function requestCbtKioskStop(): Promise<void> {
  const plugin = getCapacitorPlugin();
  try {
    await plugin?.stopKiosk?.();
  } catch {
    // Abaikan
  }
}

/** Bandingkan dua versi semver sederhana (`1.2.3`). */
function parseVersion(value?: string | null): number[] | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((part) => Number(part) || 0);
}

/** True bila `appVersion` memenuhi `minAppVersion` (minimum kosong = tanpa batas). */
export function meetsCbtKioskMinVersion(appVersion?: string | null, minAppVersion?: string | null): boolean {
  if (!minAppVersion || minAppVersion.trim() === '' || minAppVersion.trim() === '0') return true;
  const min = parseVersion(minAppVersion);
  if (!min || min.every((n) => n === 0)) return true;
  const current = parseVersion(appVersion);
  if (!current) return false;
  const length = Math.max(current.length, min.length);
  for (let i = 0; i < length; i++) {
    const c = current[i] ?? 0;
    const m = min[i] ?? 0;
    if (c !== m) return c > m;
  }
  return true;
}

const KIOSK_TYPE_LABELS: Record<CbtKioskType, string> = {
  aac: 'AAC',
  guided_access: 'Guided Access',
  screen_pinning: 'Screen Pinning',
  device_owner: 'Kiosk Perangkat',
  browser: 'Browser',
};

export function formatCbtKioskTypeLabel(type: CbtKioskType | null): string {
  return type ? (KIOSK_TYPE_LABELS[type] ?? type) : 'Kiosk';
}

/** Ringkasan singkat untuk layar kesiapan peserta. */
export function formatCbtKioskSummary(snapshot: CbtKioskSnapshot): string | null {
  if (!snapshot.isKiosk) return null;
  const type = formatCbtKioskTypeLabel(snapshot.kioskType);
  const version = snapshot.appVersion ? ` v${snapshot.appVersion}` : '';
  return `Aplikasi kiosk${version} · ${type}`;
}
