import { type CbtKioskType, formatKioskLabel, normalizeKioskType } from './cbt-kiosk';

export interface CbtDeviceBrowserInfo {
  name: string;
  version: string | null;
}

export interface CbtDeviceOsInfo {
  name: string;
  version: string | null;
}

export interface CbtClientInfoInput {
  platform?: string | null;
  language?: string | null;
  timezone?: string | null;
  screen?: { width?: number; height?: number; dpr?: number } | null;
  viewport?: { width?: number; height?: number } | null;
  touch?: boolean | null;
  isTouch?: boolean | null;
  standalone?: boolean | null;
  displayMode?: string | null;
  fullscreenSupported?: boolean | null;
  fullscreenCapability?: string | null;
  model?: string | null;
  // Sinyal aplikasi kiosk CBT (Android/iOS). Hanya untuk pengawasan.
  app?: string | null;
  appVersion?: string | null;
  kioskMode?: boolean | null;
  kioskType?: string | null;
  captureDetected?: boolean | null;
}

export interface CbtClientKioskInfo {
  app: string | null;
  appVersion: string | null;
  mode: boolean;
  type: CbtKioskType | null;
  captureDetected: boolean;
}

export interface CbtClientDeviceInfo {
  deviceType: 'mobile' | 'tablet' | 'desktop' | 'unknown';
  os: CbtDeviceOsInfo;
  browser: CbtDeviceBrowserInfo;
  model: string | null;
  screen: { width: number; height: number; dpr: number } | null;
  viewport: { width: number; height: number } | null;
  timezone: string | null;
  language: string | null;
  touch: boolean;
  standalone: boolean;
  displayMode: 'browser' | 'standalone';
  fullscreenSupported: boolean;
  fullscreenCapability: CbtFullscreenCapability | null;
  kiosk: CbtClientKioskInfo | null;
  label: string;
}

/** Hasil nyata percobaan fullscreen yang dilaporkan klien. */
export type CbtFullscreenCapability = 'standalone' | 'entered' | 'rejected' | 'absent';

const UNKNOWN_UA = 'Unknown';

function cleanVersion(raw: string | undefined | null): string | null {
  if (!raw) return null;
  return raw.replace(/_/g, '.').trim() || null;
}

function majorVersion(version: string | null): string | null {
  if (!version) return null;
  return version.split('.')[0] || null;
}

function parseBrowser(ua: string): CbtDeviceBrowserInfo {
  const rules: Array<{ name: string; re: RegExp }> = [
    { name: 'Safe Exam Browser', re: /SEB\/([\d.]+)|SafeExamBrowser/i },
    { name: 'Edge', re: /Edg(?:A|iOS)?\/([\d.]+)/ },
    { name: 'Opera', re: /(?:OPR|Opera)\/([\d.]+)/ },
    { name: 'Samsung Internet', re: /SamsungBrowser\/([\d.]+)/ },
    { name: 'Chrome', re: /(?:CriOS|Chrome)\/([\d.]+)/ },
    { name: 'Firefox', re: /(?:FxiOS|Firefox)\/([\d.]+)/ },
    { name: 'Safari', re: /Version\/([\d.]+).*Safari/ },
  ];

  for (const rule of rules) {
    const match = ua.match(rule.re);
    if (match) {
      return { name: rule.name, version: cleanVersion(match[1]) };
    }
  }

  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua)) {
    return { name: 'Safari', version: null };
  }

  return { name: 'Browser tidak dikenal', version: null };
}

function parseOs(ua: string): CbtDeviceOsInfo {
  if (/iPhone|iPod/i.test(ua)) {
    return {
      name: 'iOS',
      version: cleanVersion(ua.match(/OS (\d+[_\d]*)/)?.[1] || ua.match(/Version\/([\d.]+)/)?.[1]),
    };
  }

  // iPadOS 13+ sering melaporkan "Macintosh" + "Mobile/".
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile\//i.test(ua))) {
    return {
      name: 'iPadOS',
      version: cleanVersion(ua.match(/OS (\d+[_\d]*)/)?.[1] || ua.match(/Version\/([\d.]+)/)?.[1]),
    };
  }

  if (/Android/i.test(ua)) {
    return { name: 'Android', version: cleanVersion(ua.match(/Android ([\d.]+)/)?.[1]) };
  }

  if (/Windows NT 10\.0/i.test(ua)) return { name: 'Windows', version: '10/11' };
  if (/Windows NT 6\.3/i.test(ua)) return { name: 'Windows', version: '8.1' };
  if (/Windows/i.test(ua)) return { name: 'Windows', version: null };

  if (/CrOS/i.test(ua)) return { name: 'ChromeOS', version: null };
  if (/Mac OS X/i.test(ua)) return { name: 'macOS', version: cleanVersion(ua.match(/Mac OS X ([\d_.]+)/)?.[1]) };
  if (/Linux/i.test(ua)) return { name: 'Linux', version: null };

  return { name: 'OS tidak dikenal', version: null };
}

function parseAndroidModel(ua: string): string | null {
  const match = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
  const model = match?.[1]?.trim();
  if (!model || /^wv$/i.test(model) || /^K$/i.test(model)) return null;
  // Buang prefix merek yang duplikatif, mis. "SM-A525F"
  return model.length > 60 ? model.slice(0, 60) : model;
}

function resolveDeviceType(ua: string): CbtClientDeviceInfo['deviceType'] {
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile\//i.test(ua))) return 'tablet';
  if (/Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
  if (/iPhone|iPod|Android|Mobile|BlackBerry|IEMobile|Opera Mini|Windows Phone/i.test(ua)) return 'mobile';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop';
  return 'unknown';
}

function resolveFullscreenSupport(ua: string, os: CbtDeviceOsInfo): boolean {
  // Safari iPhone/iPod tidak mendukung Fullscreen API untuk elemen non-video.
  if (/iPhone|iPod/i.test(ua)) return false;
  // iPadOS 16.4+ mendukung Fullscreen API untuk elemen umum.
  if (os.name === 'iPadOS') {
    const [major, minor] = (os.version || '0.0').split('.').map((v) => Number(v) || 0);
    return major > 16 || (major === 16 && minor >= 4);
  }
  return true;
}

export function parseUserAgent(ua: string | null | undefined): {
  deviceType: CbtClientDeviceInfo['deviceType'];
  os: CbtDeviceOsInfo;
  browser: CbtDeviceBrowserInfo;
  model: string | null;
  touch: boolean;
  fullscreenSupported: boolean;
} {
  const value = (ua || '').trim();
  if (!value || value === UNKNOWN_UA) {
    return {
      deviceType: 'unknown',
      os: { name: 'OS tidak dikenal', version: null },
      browser: { name: 'Browser tidak dikenal', version: null },
      model: null,
      touch: false,
      fullscreenSupported: true,
    };
  }

  const os = parseOs(value);
  const deviceType = resolveDeviceType(value);
  const browser = parseBrowser(value);
  const model = deviceType === 'mobile' || deviceType === 'tablet' ? parseAndroidModel(value) : null;

  return {
    deviceType,
    os,
    browser,
    model,
    touch: deviceType === 'mobile' || deviceType === 'tablet',
    fullscreenSupported: resolveFullscreenSupport(value, os),
  };
}

function normalizeFullscreenCapability(value?: string | null): CbtFullscreenCapability | null {
  if (value === 'standalone' || value === 'entered' || value === 'rejected' || value === 'absent') return value;
  return null;
}

/**
 * iOS 26 membekukan token versi OS pada User-Agent ("CPU iPhone OS 18_6")
 * sementara versi Safari ("Version/26.0") tetap aktual. Pada Safari iOS kedua
 * versi selalu sama, sehingga `Version/` dipakai untuk tampilan agar pengawas
 * tidak melihat versi OS yang salah.
 */
function resolveIosVersionForDisplay(ua: string, os: CbtDeviceOsInfo): string | null {
  if (os.name !== 'iOS' && os.name !== 'iPadOS') return os.version;
  const isSafari = /Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua);
  if (!isSafari) return os.version;
  return cleanVersion(ua.match(/Version\/([\d.]+)/)?.[1]) ?? os.version;
}

/**
 * Menggabungkan hasil parsing User-Agent dengan informasi yang dikirim klien
 * (resolusi layar, timezone, dst.). Field klien hanya untuk tampilan/pengawasan,
 * tidak dipakai untuk penegakan keamanan.
 */
export function buildCbtDeviceInfo(
  ua: string | null | undefined,
  clientInfo?: CbtClientInfoInput | null,
): CbtClientDeviceInfo {
  const value = (ua || '').trim();
  const parsed = parseUserAgent(value);
  const touch = clientInfo?.touch ?? clientInfo?.isTouch ?? parsed.touch;
  const displayMode =
    clientInfo?.displayMode === 'standalone' || clientInfo?.standalone === true ? 'standalone' : 'browser';
  const fullscreenCapability = normalizeFullscreenCapability(clientInfo?.fullscreenCapability);

  // iPadOS 13+ memakai User-Agent macOS secara default, sehingga tanpa info
  // layar sentuh perangkat akan tampil sebagai desktop macOS.
  const isIpadDesktopMode = parsed.os.name === 'macOS' && touch === true;

  const screen =
    clientInfo?.screen && typeof clientInfo.screen.width === 'number' && typeof clientInfo.screen.height === 'number'
      ? {
          width: Math.max(0, Math.round(clientInfo.screen.width)),
          height: Math.max(0, Math.round(clientInfo.screen.height)),
          dpr: typeof clientInfo.screen.dpr === 'number' ? Math.round(clientInfo.screen.dpr * 100) / 100 : 1,
        }
      : null;

  const viewport =
    clientInfo?.viewport &&
    typeof clientInfo.viewport.width === 'number' &&
    typeof clientInfo.viewport.height === 'number'
      ? {
          width: Math.max(0, Math.round(clientInfo.viewport.width)),
          height: Math.max(0, Math.round(clientInfo.viewport.height)),
        }
      : null;

  const browserLabel = parsed.browser.version
    ? `${parsed.browser.name} ${majorVersion(parsed.browser.version)}`
    : parsed.browser.name;

  const osLabel = isIpadDesktopMode ? 'iPadOS (mode desktop)' : parsed.os.name;
  const osVersion = isIpadDesktopMode ? null : resolveIosVersionForDisplay(value, parsed.os);

  const clientSaysUnavailable = fullscreenCapability === 'absent' || fullscreenCapability === 'rejected';

  const kioskType = normalizeKioskType(clientInfo?.kioskType);
  const kioskMode = Boolean(clientInfo?.kioskMode) && kioskType !== null && kioskType !== 'browser';
  const kiosk: CbtClientKioskInfo | null =
    kioskMode || clientInfo?.app === 'cbt-kiosk' || clientInfo?.captureDetected
      ? {
          app: clientInfo?.app?.trim() || null,
          appVersion: clientInfo?.appVersion?.trim() || null,
          mode: kioskMode,
          type: kioskType ?? (kioskMode ? ('screen_pinning' as CbtKioskType) : null),
          captureDetected: Boolean(clientInfo?.captureDetected),
        }
      : null;

  return {
    deviceType: isIpadDesktopMode ? 'tablet' : parsed.deviceType,
    os: { ...parsed.os, version: osVersion },
    browser: parsed.browser,
    model: clientInfo?.model?.trim() || parsed.model,
    screen,
    viewport,
    timezone: clientInfo?.timezone || null,
    language: clientInfo?.language || null,
    touch,
    standalone: displayMode === 'standalone',
    displayMode,
    // Klien hanya boleh MENURUNKAN dukungan fullscreen (mis. WKWebView iOS yang
    // menolak requestFullscreen), tidak boleh menaikkannya di atas hasil UA.
    fullscreenSupported:
      parsed.fullscreenSupported && clientInfo?.fullscreenSupported !== false && !clientSaysUnavailable,
    fullscreenCapability,
    kiosk,
    label: kiosk?.mode
      ? `${osLabel} · ${formatKioskLabel(kiosk.type, kiosk.appVersion)}`
      : `${osLabel} · ${browserLabel}`,
  };
}
