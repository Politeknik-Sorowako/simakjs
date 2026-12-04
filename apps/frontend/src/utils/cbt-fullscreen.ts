type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};
type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

/**
 * Deteksi iPhone/iPad yang mengaktifkan "Request Desktop Website".
 * UA-nya berubah menjadi Macintosh tanpa `Mobile/`, tetapi perangkat tetap
 * memiliki layar sentuh (`maxTouchPoints > 1`). macOS asli tidak punya layar sentuh.
 */
export function isLikelyIOSDesktopMode(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /Macintosh/i.test(ua) && !/Mobile\//i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1;
}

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
 * Safari iPhone (dan browser berbasis WebKit di iOS) tidak mendukung
 * `Element.requestFullscreen()` untuk elemen non-video. iPadOS 16.4+ mendukung.
 * Deteksi kapabilitas—bukan deteksi perangkat—agar semua platform tertangani.
 */
export function supportsNativeFullscreen(): boolean {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return false;

  const ua = navigator.userAgent;
  // Safari iPhone/iPod tidak mendukung Fullscreen API untuk elemen non-video,
  // termasuk varian ber-prefix `webkitRequestFullscreen`.
  if (/iPhone|iPod/i.test(ua)) return false;
  // iPhone/iPad dengan "Request Desktop Website": UA Macintosh, tetapi tetap iOS.
  if (isLikelyIOSDesktopMode()) return false;

  // iPadOS baru mendukung Fullscreen API untuk elemen umum sejak 16.4.
  const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile\//i.test(ua));
  if (isIpad) {
    const raw = ua.match(/OS (\d+[_\d]*)/)?.[1] || ua.match(/Version\/([\d.]+)/)?.[1] || '0';
    const [major, minor] = raw
      .replace(/_/g, '.')
      .split('.')
      .map((v) => Number(v) || 0);
    if (!(major > 16 || (major === 16 && minor >= 4))) return false;
  }

  const el = document.documentElement as FullscreenElement;
  if (typeof el.requestFullscreen === 'function') return document.fullscreenEnabled !== false;
  // Safari macOS lama hanya menyediakan varian ber-prefix. Wajibkan flag enabled
  // agar WebKit iOS yang mengekspos method prefixed tetap terdeteksi tidak didukung.
  const doc = document as FullscreenDocument;
  return doc.webkitFullscreenEnabled === true && typeof el.webkitRequestFullscreen === 'function';
}

/** Layar penuh aktif secara native, atau berjalan sebagai PWA standalone. */
export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement) || isStandaloneDisplayMode();
}

/**
 * Meminta mode layar penuh. Aman dipanggil di perangkat yang tidak mendukung
 * (mis. iPhone): mengembalikan `false` tanpa melempar error.
 */
export async function requestExamFullscreen(): Promise<boolean> {
  if (!supportsNativeFullscreen() || isFullscreenActive()) return isFullscreenActive();

  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
    } else {
      await el.webkitRequestFullscreen?.();
    }
    return true;
  } catch {
    // Browser menolak (mis. tanpa transient user activation). Bukan kegagalan fatal.
    return false;
  }
}
