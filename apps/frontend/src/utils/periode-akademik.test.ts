import { describe, expect, it } from 'bun:test';
import { isPeriodeStarted, parsePeriodeId } from './periode-akademik';

describe('periode akademik (frontend)', () => {
  it('membaca ID periode dengan tahun awal tahun akademik', () => {
    expect(parsePeriodeId('20262')?.tahunAkademik).toBe('2026/2027');
    expect(parsePeriodeId('20261')?.semesterNama).toBe('GANJIL');
    expect(parsePeriodeId('2026')).toBeNull();
  });

  it('memakai batas hari WITA', () => {
    // 1 Sep 2026 00:00 WITA = 31 Agu 2026 16:00 UTC.
    expect(isPeriodeStarted('20261', new Date('2026-08-31T15:59:59Z'))).toBe(false);
    expect(isPeriodeStarted('20261', new Date('2026-08-31T16:00:00Z'))).toBe(true);
    // 1 Feb 2027 00:00 WITA = 31 Jan 2027 16:00 UTC.
    expect(isPeriodeStarted('20262', new Date('2027-01-31T15:59:59Z'))).toBe(false);
    expect(isPeriodeStarted('20262', new Date('2027-01-31T16:00:00Z'))).toBe(true);
  });
});
