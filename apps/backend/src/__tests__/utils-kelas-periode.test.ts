import { describe, expect, it } from 'bun:test';
import { formatKelasLabel, normalizeSpesialisasi, parseKelasLabel, spesialisasiKey } from '../utils/kelas-label';
import {
  formatPeriodeName,
  getCurrentPeriodeId,
  getPeriodeStartDate,
  isPeriodeStarted,
  parsePeriodeId,
} from '../utils/periode-akademik';
import { buildSemesterMkMaps, resolveSemesterMk, semesterFromKode } from '../utils/semester-mk';

describe('periode akademik', () => {
  it('membaca ID periode dengan konvensi tahun awal', () => {
    expect(parsePeriodeId('20261')).toEqual({
      id: '20261',
      tahun: 2026,
      term: 1,
      semesterNama: 'GANJIL',
      tahunAkademik: '2026/2027',
    });
    // Genap tetap memakai tahun awal tahun akademik (bukan tahun-1).
    expect(parsePeriodeId('20262')?.tahunAkademik).toBe('2026/2027');
    expect(parsePeriodeId('2026')).toBeNull();
    expect(parsePeriodeId('20263')).toBeNull();
  });

  it('menentukan tanggal mulai Ganjil vs Genap', () => {
    expect(getPeriodeStartDate('20261')?.toISOString().slice(0, 10)).toBe('2026-09-01');
    expect(getPeriodeStartDate('20262')?.toISOString().slice(0, 10)).toBe('2027-02-01');
  });

  it('mendeteksi periode yang belum dimulai', () => {
    const now = new Date('2026-12-10T00:00:00Z');
    expect(isPeriodeStarted('20261', now)).toBe(true);
    expect(isPeriodeStarted('20262', now)).toBe(false);
    expect(isPeriodeStarted('20262', new Date('2027-03-01T00:00:00Z'))).toBe(true);
  });

  it('memakai batas hari WITA (UTC+8) saat periode mulai', () => {
    // 31 Agu 2026 15:00 UTC = 23:00 WITA (belum masuk 1 Sep).
    expect(isPeriodeStarted('20261', new Date('2026-08-31T15:00:00Z'))).toBe(false);
    // 31 Agu 2026 17:00 UTC = 1 Sep 01:00 WITA (sudah masuk).
    expect(isPeriodeStarted('20261', new Date('2026-08-31T17:00:00Z'))).toBe(true);
    expect(getCurrentPeriodeId(new Date('2026-08-31T17:00:00Z'))).toBe('20261');
  });

  it('menghitung periode berjalan', () => {
    expect(getCurrentPeriodeId(new Date('2026-10-01T00:00:00Z'))).toBe('20261');
    expect(getCurrentPeriodeId(new Date('2027-01-15T00:00:00Z'))).toBe('20261');
    expect(getCurrentPeriodeId(new Date('2027-03-01T00:00:00Z'))).toBe('20262');
  });

  it('memformat nama periode', () => {
    expect(formatPeriodeName('20262')).toBe('Genap 2026/2027');
    expect(formatPeriodeName('XX')).toBeNull();
  });
});

describe('semester mata kuliah', () => {
  const maps = buildSemesterMkMaps(
    [{ programStudiId: 1, angkatan: '2026', kurikulumId: 10 }],
    [{ kurikulumId: 10, mataKuliahId: 100, semester: 1 }],
    [{ programStudiId: 1, mataKuliahId: 200, semester: 4 }],
  );

  it('memakai kurikulum angkatan lebih dulu', () => {
    const result = resolveSemesterMk(
      { programStudiId: 1, angkatan: '2026', mataKuliahId: 100, kodeMk: '104RM2T' },
      maps,
    );
    expect(result.semester).toBe(1);
    expect(result.sumber).toBe('kurikulum-angkatan');
  });

  it('jatuh ke kurikulum prodi bila angkatan tidak terpetakan', () => {
    const result = resolveSemesterMk(
      { programStudiId: 1, angkatan: '2026', mataKuliahId: 200, kodeMk: '204RM2T' },
      maps,
    );
    expect(result.semester).toBe(4);
    expect(result.sumber).toBe('kurikulum-prodi');
  });

  it('memakai digit kode MK ketika tidak ada kurikulum', () => {
    const result = resolveSemesterMk(
      { programStudiId: 1, angkatan: '2026', mataKuliahId: 501, kodeMk: '501PPM4P' },
      maps,
    );
    expect(result.semester).toBe(5);
    expect(result.sumber).toBe('kode-mk');
  });

  it('mengembalikan tidak diketahui bila semua fallback gagal', () => {
    const result = resolveSemesterMk(
      { programStudiId: 1, angkatan: '2026', mataKuliahId: 999, kodeMk: 'MK-UMUM' },
      maps,
    );
    expect(result.semester).toBeNull();
    expect(result.sumber).toBe('tidak-diketahui');
    expect(semesterFromKode('MK-UMUM')).toBeNull();
  });
});

describe('label kelas', () => {
  it('memformat XY dan XY · spesialisasi', () => {
    expect(formatKelasLabel(1, 'a')).toBe('1A');
    expect(formatKelasLabel(2, 'B', '  Pengelasan  ')).toBe('2B · Pengelasan');
    expect(formatKelasLabel(3, 'C', '')).toBe('3C');
  });

  it('menormalisasi dan menurunkan kunci spesialisasi', () => {
    expect(normalizeSpesialisasi('  Mesin   Industri ')).toBe('Mesin Industri');
    expect(spesialisasiKey(' Mesin   INDUSTRI ')).toBe('mesin industri');
    expect(spesialisasiKey('')).toBe('');
  });

  it('mem-parse berbagai bentuk nama kelas lama', () => {
    expect(parseKelasLabel('1C')).toEqual({ tingkat: 1, huruf: 'C', spesialisasi: '' });
    expect(parseKelasLabel('TI-3A')).toEqual({ tingkat: 3, huruf: 'A', spesialisasi: '' });
    expect(parseKelasLabel('101RM1T-1C')).toEqual({ tingkat: 1, huruf: 'C', spesialisasi: '' });
    expect(parseKelasLabel('A')).toEqual({ tingkat: null, huruf: 'A', spesialisasi: '' });
    expect(parseKelasLabel('Kelas A')).toEqual({ tingkat: null, huruf: 'A', spesialisasi: '' });
    expect(parseKelasLabel('LEGACY')).toBeNull();
    expect(parseKelasLabel('')).toBeNull();
  });
});
