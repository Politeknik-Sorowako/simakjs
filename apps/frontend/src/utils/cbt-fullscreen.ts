type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};
type FullscreenElement = HTMLElement & {
  requestFullscreen?: () => Promise<void>;
  webkitRequestFullscreen?: () => Promise<void> | void;
};

/**
 * Hasil nyata dari percobaan masuk mode layar penuh.
 *
 * - `standalone` : berjalan sebagai PWA / Add to Home Screen (tanpa chrome browser),
 *                  sehingga secara efektif sudah layar penuh.
 * - `entered`    : Fullscreen API tersedia dan berhasil dipanggil.
 * - `rejected`   : API tersedia tetapi browser menolak (mis. WKWebView / Chrome iOS,
 *                  atau tanpa transient user activation).
 * - `absent`     : API tidak tersedia sama sekali (kondisi Safari iPhone).
 */
export type FullscreenCapability = 'standalone' | 'entered' | 'rejected' | 'absent';

/**
 * Apakah aplikasi berjalan sebagai PWA standalone ("Add to Home Screen").
 * Mode ini tidak menampilkan chrome browser, sehingga secara efektif sudah
 * "layar penuh" walau Fullscreen API tidak tersedia.
 */
export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/**
 * Deteksi kapabilitas HANYA dari keberadaan API — tanpa User-Agent.
 *
 * iPadOS 13+ memakai User-Agent macOS secara default, sehingga deteksi UA
 * (mis. "UA Macintosh = mode desktop") justru menolak fullscreen yang
 * sebenarnya didukung iPad 16.4+. Sebaliknya iPhone tidak pernah mendukung
 * `Element.requestFullscreen()`. Karena itu keputusan akhir selalu diambil
 * dari hasil percobaan `requestExamFullscreen()`.
 */
export function supportsFullscreenApi(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FullscreenElement;
  return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
}

/** Layar penuh aktif secara native, atau berjalan sebagai PWA standalone. */
export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement) || isStandaloneDisplayMode();
}

/**
 * Meminta mode layar penuh dan melaporkan hasil nyatanya. Aman dipanggil di
 * perangkat yang tidak mendukung (mis. iPhone): tidak pernah melempar error.
 */
export async function requestExamFullscreen(): Promise<FullscreenCapability> {
  if (isStandaloneDisplayMode()) return 'standalone';
  if (typeof document === 'undefined') return 'absent';

  const el = document.documentElement as FullscreenElement;
  const canRequest = typeof el.requestFullscreen === 'function';
  const canRequestPrefixed = typeof el.webkitRequestFullscreen === 'function';
  if (!canRequest && !canRequestPrefixed) return 'absent';
  if (isFullscreenActive()) return 'entered';

  try {
    if (canRequest) {
      await el.requestFullscreen?.();
    } else {
      await el.webkitRequestFullscreen?.();
    }
    return 'entered';
  } catch {
    // Browser menolak (mis. tanpa transient user activation, WKWebView tanpa
    // isElementFullscreenEnabled, atau kebijakan perangkat). Bukan kegagalan fatal.
    return 'rejected';
  }
}
