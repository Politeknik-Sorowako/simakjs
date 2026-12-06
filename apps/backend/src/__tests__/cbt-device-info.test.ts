import { describe, expect, it } from 'bun:test';
import { buildCbtDeviceInfo, parseUserAgent } from '../utils/device-info';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPADOS_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.111 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; SM-A525F Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const WINDOWS_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0';
const WINDOWS_SEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 SEB/3.6.0';

describe('CBT device info', () => {
  it('mendeteksi iPhone Safari sebagai perangkat tanpa dukungan fullscreen', () => {
    const info = parseUserAgent(IPHONE_SAFARI);
    expect(info.deviceType).toBe('mobile');
    expect(info.os.name).toBe('iOS');
    expect(info.os.version).toBe('17.5');
    expect(info.browser.name).toBe('Safari');
    expect(info.fullscreenSupported).toBe(false);
  });

  it('membedakan iPadOS (Macintosh + Mobile) dan mendukung fullscreen 16.4+', () => {
    const info = parseUserAgent(IPADOS_SAFARI);
    expect(info.deviceType).toBe('tablet');
    expect(info.os.name).toBe('iPadOS');
    expect(info.fullscreenSupported).toBe(true);
  });

  it('mendeteksi Chrome iOS (CriOS) dan tetap tanpa fullscreen', () => {
    const info = parseUserAgent(IPHONE_CHROME);
    expect(info.browser.name).toBe('Chrome');
    expect(info.os.name).toBe('iOS');
    expect(info.fullscreenSupported).toBe(false);
  });

  it('mendeteksi Android Chrome beserta model perangkat', () => {
    const info = parseUserAgent(ANDROID_CHROME);
    expect(info.deviceType).toBe('mobile');
    expect(info.os.name).toBe('Android');
    expect(info.browser.name).toBe('Chrome');
    expect(info.model).toBe('SM-A525F');
    expect(info.fullscreenSupported).toBe(true);
  });

  it('mendeteksi Edge di Windows (Edge tidak boleh terbaca sebagai Chrome)', () => {
    const info = parseUserAgent(WINDOWS_EDGE);
    expect(info.deviceType).toBe('desktop');
    expect(info.os.name).toBe('Windows');
    expect(info.browser.name).toBe('Edge');
    expect(info.fullscreenSupported).toBe(true);
  });

  it('mendeteksi Safe Exam Browser', () => {
    const info = parseUserAgent(WINDOWS_SEB);
    expect(info.browser.name).toBe('Safe Exam Browser');
    expect(info.browser.version).toBe('3.6.0');
  });

  it('menggabungkan informasi klien (layar/timezone) tanpa menaikkan dukungan fullscreen UA', () => {
    const info = buildCbtDeviceInfo(IPHONE_SAFARI, {
      screen: { width: 390, height: 844, dpr: 3 },
      viewport: { width: 390, height: 664 },
      timezone: 'Asia/Makassar',
      language: 'id-ID',
      touch: true,
      standalone: true,
      fullscreenSupported: true,
    });

    expect(info.screen).toEqual({ width: 390, height: 844, dpr: 3 });
    expect(info.viewport).toEqual({ width: 390, height: 664 });
    expect(info.timezone).toBe('Asia/Makassar');
    expect(info.standalone).toBe(true);
    expect(info.fullscreenSupported).toBe(false);
    expect(info.label).toContain('Safari');
  });

  it('menurunkan dukungan fullscreen bila klien menyatakan tidak didukung', () => {
    const info = buildCbtDeviceInfo(ANDROID_CHROME, { fullscreenSupported: false });
    expect(info.fullscreenSupported).toBe(false);
  });

  it('mengembalikan data aman untuk User-Agent kosong/tidak dikenal', () => {
    const info = buildCbtDeviceInfo(undefined);
    expect(info.deviceType).toBe('unknown');
    expect(info.fullscreenSupported).toBe(true);
    expect(info.label).toBe('OS tidak dikenal · Browser tidak dikenal');
  });

  it('mendeteksi iPad mode desktop (UA macOS) dari info layar sentuh klien', () => {
    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    const info = buildCbtDeviceInfo(ipadDesktopUa, {
      touch: true,
      screen: { width: 1024, height: 1366, dpr: 2 },
      displayMode: 'browser',
      fullscreenCapability: 'entered',
      fullscreenSupported: true,
    });
    expect(info.deviceType).toBe('tablet');
    expect(info.touch).toBe(true);
    expect(info.label).toContain('iPadOS (mode desktop)');
    expect(info.fullscreenSupported).toBe(true);
    expect(info.fullscreenCapability).toBe('entered');
  });

  it('memakai versi Safari untuk iOS 26 yang token versi OS-nya dibekukan', () => {
    const ios26FrozenUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
    const info = buildCbtDeviceInfo(ios26FrozenUa, { touch: true });
    expect(info.os.name).toBe('iOS');
    expect(info.os.version).toBe('26.0');
  });

  it('menurunkan dukungan fullscreen saat klien melaporkan percobaan gagal', () => {
    const androidUa =
      'Mozilla/5.0 (Linux; Android 14; SM-A525F Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    const info = buildCbtDeviceInfo(androidUa, {
      touch: true,
      fullscreenSupported: true,
      fullscreenCapability: 'rejected',
    });
    expect(info.fullscreenSupported).toBe(false);
    expect(info.fullscreenCapability).toBe('rejected');
    expect(info.displayMode).toBe('browser');
  });

  it('tidak pernah menaikkan dukungan fullscreen iPhone walau klien mengaku berhasil', () => {
    const info = buildCbtDeviceInfo(IPHONE_SAFARI, { touch: true, fullscreenCapability: 'entered' });
    expect(info.fullscreenSupported).toBe(false);
  });
});
