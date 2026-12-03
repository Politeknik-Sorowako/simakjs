import { isStandaloneDisplayMode, supportsNativeFullscreen } from './cbt-fullscreen';

export interface CbtClientInfoPayload {
  platform: string;
  language: string;
  timezone: string;
  screen: { width: number; height: number; dpr: number };
  viewport: { width: number; height: number };
  touch: boolean;
  standalone: boolean;
  fullscreenSupported: boolean;
}

/**
 * Mengumpulkan metadata perangkat untuk ditampilkan pada Live Proctoring.
 * Hanya informasi tampilan/pengawasan—bukan dipakai untuk penegakan keamanan.
 */
export function collectCbtClientInfo(): CbtClientInfoPayload {
  let platform = 'unknown';
  try {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    platform = nav.userAgentData?.platform || navigator.platform || 'unknown';
  } catch {
    platform = 'unknown';
  }

  const width = typeof window !== 'undefined' ? window.screen?.width || 0 : 0;
  const height = typeof window !== 'undefined' ? window.screen?.height || 0 : 0;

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
    touch: typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0,
    standalone: isStandaloneDisplayMode(),
    fullscreenSupported: supportsNativeFullscreen(),
  };
}

/** Ringkasan singkat untuk ditampilkan ke peserta sebelum mulai ujian. */
export function formatCbtClientSummary(info: CbtClientInfoPayload): string {
  const platform = info.platform && info.platform !== 'unknown' ? info.platform : 'Perangkat';
  const screen = info.screen.width > 0 && info.screen.height > 0 ? ` · ${info.screen.width}×${info.screen.height}` : '';
  return `${platform}${screen}${info.standalone ? ' · PWA' : ''}`;
}
