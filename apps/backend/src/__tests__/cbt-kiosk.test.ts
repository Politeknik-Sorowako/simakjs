import { describe, expect, it } from 'bun:test';
import {
  CBT_KIOSK_TYPES,
  compareAppVersion,
  evaluateKioskClient,
  formatKioskLabel,
  meetsMinAppVersion,
  normalizeKioskType,
} from '../utils/cbt-kiosk';
import { buildCbtDeviceInfo } from '../utils/device-info';

describe('cbt-kiosk util', () => {
  it('menormalkan tipe kiosk yang dikenal dan menolak nilai asing', () => {
    expect(normalizeKioskType('AAC')).toBe('aac');
    expect(normalizeKioskType(' guided_access ')).toBe('guided_access');
    expect(normalizeKioskType('hacker')).toBeNull();
    expect(CBT_KIOSK_TYPES).toContain('screen_pinning');
  });

  it('membandingkan versi semver sederhana', () => {
    expect(compareAppVersion('1.2.3', '1.2.0')).toBeGreaterThan(0);
    expect(compareAppVersion('1.2', '1.2.0')).toBe(0);
    expect(compareAppVersion('0.9.9', '1.0.0')).toBeLessThan(0);
    expect(meetsMinAppVersion('1.0.1', '1.0.0')).toBe(true);
    expect(meetsMinAppVersion('0.9.9', '1.0.0')).toBe(false);
    expect(meetsMinAppVersion(null, '1.0.0')).toBe(false);
    expect(meetsMinAppVersion(null, '0.0.0')).toBe(true);
  });

  it('menilai klien kiosk hanya bila mode terkunci + versi memenuhi minimum', () => {
    const base = { app: 'cbt-kiosk', appVersion: '1.2.0', kioskMode: true, kioskType: 'screen_pinning' };
    expect(evaluateKioskClient(base, { enabled: true, minAppVersion: '1.0.0' }).approved).toBe(true);
    // Versi di bawah minimum tidak lolos.
    expect(evaluateKioskClient(base, { enabled: true, minAppVersion: '2.0.0' }).approved).toBe(false);
    // Fitur kiosk dimatikan admin.
    expect(evaluateKioskClient(base, { enabled: false }).approved).toBe(false);
    // Browser biasa (kioskType browser) bukan kiosk.
    expect(evaluateKioskClient({ ...base, kioskType: 'browser' }).isKiosk).toBe(false);
    // Tanpa kioskMode bukan kiosk.
    expect(evaluateKioskClient({ ...base, kioskMode: false }).isKiosk).toBe(false);
  });

  it('menyusun label kiosk untuk proctor', () => {
    expect(formatKioskLabel('screen_pinning', '1.2.0')).toBe('Kiosk v1.2.0 (Screen Pinning)');
    expect(formatKioskLabel(null)).toBe('Kiosk (Kiosk)');
  });
});

describe('buildCbtDeviceInfo kiosk', () => {
  const ua =
    'Mozilla/5.0 (Linux; Android 14; SM-A525F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

  it('menyimpan sinyal kiosk dan menampilkannya pada label', () => {
    const info = buildCbtDeviceInfo(ua, {
      app: 'cbt-kiosk',
      appVersion: '1.2.0',
      kioskMode: true,
      kioskType: 'screen_pinning',
      touch: true,
      isTouch: true,
    });
    expect(info.kiosk?.mode).toBe(true);
    expect(info.kiosk?.type).toBe('screen_pinning');
    expect(info.label).toContain('Kiosk v1.2.0 (Screen Pinning)');
  });

  it('tidak menandai browser biasa sebagai kiosk', () => {
    const info = buildCbtDeviceInfo(ua, { touch: true, isTouch: true });
    expect(info.kiosk).toBeNull();
    expect(info.label).toBe('Android · Chrome 120');
  });
});
