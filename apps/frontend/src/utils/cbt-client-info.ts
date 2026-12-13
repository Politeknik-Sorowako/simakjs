import { type FullscreenCapability, isStandaloneDisplayMode, supportsFullscreenApi } from './cbt-fullscreen';
import { type CbtKioskType, formatCbtKioskTypeLabel, readCbtKioskSnapshot } from './cbt-kiosk';

export interface CbtClientInfoPayload {
  platform: string;
  language: string;
  timezone: string;
  screen: { width: number; height: number; dpr: number };
  viewport: { width: number; height: number };
  touch: boolean;
  isTouch: boolean;
  standalone: boolean;
  displayMode: 'browser' | 'standalone';
  fullscreenSupported: boolean;
  fullscreenCapability?: FullscreenCapability;
  /** Sinyal aplikasi kiosk CBT (hanya dikirim bila berjalan di shell kiosk). */
  app?: 'cbt-kiosk';
  appVersion?: string;
  kioskMode?: boolean;
  kioskType?: CbtKioskType;
  captureDetected?: boolean;
}

/**
 * Mengumpulkan metadata perangkat untuk ditampilkan pada Live Proctoring.
 * Hanya informasi tampilan/pengawasan—bukan dipakai untuk penegakan keamanan.
 */
export function collectCbtClientInfo(overrides?: {
  fullscreenCapability?: FullscreenCapability;
}): CbtClientInfoPayload {
  let platform = 'unknown';
  try {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    platform = nav.userAgentData?.platform || navigator.platform || 'unknown';
  } catch {
    platform = 'unknown';
  }

  const width = typeof window !== 'undefined' ? window.screen?.width || 0 : 0;
  const height = typeof window !== 'undefined' ? window.screen?.height || 0 : 0;
  const standalone = isStandaloneDisplayMode();
  const isTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const kiosk = readCbtKioskSnapshot();

  return {
    platform,
    language: typeof navigator !== 'undefined' ? navigator.language || 'unknown' : 'unknown',
    timezone: (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
      } catch {
        return 'unknown';
      }
    })(),
    screen: {
      width,
      height,
      dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    },
    viewport: {
      width: typeof window !== 'undefined' ? window.innerWidth : 0,
      height: typeof window !== 'undefined' ? window.innerHeight : 0,
    },
    touch: isTouch,
    isTouch,
    standalone,
    displayMode: standalone ? 'standalone' : 'browser',
    fullscreenSupported: supportsFullscreenApi(),
    ...(overrides?.fullscreenCapability ? { fullscreenCapability: overrides.fullscreenCapability } : {}),
    ...(kiosk.isKiosk
      ? {
          app: 'cbt-kiosk' as const,
          ...(kiosk.appVersion ? { appVersion: kiosk.appVersion } : {}),
          kioskMode: true,
          ...(kiosk.kioskType ? { kioskType: kiosk.kioskType } : {}),
          ...(kiosk.captureDetected ? { captureDetected: true } : {}),
        }
      : {}),
  };
}

/**
 * Deteksi perangkat iOS sentuh untuk kebutuhan SALINAN/PANDUAN saja.
 * Tidak pernah dipakai untuk menegakkan aturan ujian.
 */
export function isIosTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return (
    /iPhone|iPod/i.test(ua) || /iPad/i.test(ua) || (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1)
  );
}

/** iPhone/iPod — perangkat yang tidak memiliki Fullscreen API untuk elemen umum. */
export function isIPhoneDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPod/i.test(navigator.userAgent);
}

/**
 * Label platform yang ramah untuk peserta/pengawas.
 * `navigator.platform` pada iPad melaporkan "MacIntel", sehingga dibedakan
 * lewat keberadaan layar sentuh.
 */
function resolvePlatformLabel(info: CbtClientInfoPayload): string {
  const raw = info.platform && info.platform !== 'unknown' ? info.platform : '';
  const normalized = raw.toLowerCase();
  if (normalized.includes('iphone') || normalized.includes('ipod')) return 'iPhone';
  if (normalized.includes('ipad')) return 'iPad';
  if (normalized.includes('macintel') || normalized.includes('macintosh')) {
    return info.isTouch ? 'iPad' : 'macOS';
  }
  if (normalized.includes('win')) return 'Windows';
  if (normalized.includes('android')) return 'Android';
  if (normalized.includes('linux')) {
    // Firefox/beberapa browser Android melaporkan navigator.platform "Linux ...".
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    return /Android/i.test(ua) ? 'Android' : 'Linux';
  }
  return raw || 'Perangkat';
}

/** Ringkasan singkat untuk ditampilkan ke peserta sebelum mulai ujian. */
export function formatCbtClientSummary(info: CbtClientInfoPayload): string {
  const platform = resolvePlatformLabel(info);
  const screen = info.screen.width > 0 && info.screen.height > 0 ? ` · ${info.screen.width}×${info.screen.height}` : '';
  if (info.app === 'cbt-kiosk') {
    const version = info.appVersion ? ` v${info.appVersion}` : '';
    const type = info.kioskType ? ` · ${formatCbtKioskTypeLabel(info.kioskType)}` : '';
    return `${platform}${screen} · Kiosk${version}${type}`;
  }
  const mode = info.displayMode === 'standalone' ? ' · Mode aplikasi' : ' · Tab browser';
  return `${platform}${screen}${mode}`;
}
