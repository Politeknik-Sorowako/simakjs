import { describe, expect, it } from 'bun:test';
import { sortTranskripItems, type TranskripItem } from '../controllers/khsController';
import { formatDateTimeWita } from './format';

const item = (id: number, semester: number | undefined, kode: string, periodeId = '20261'): TranskripItem => ({
  id,
  nilaiAngka: null,
  nilaiHuruf: null,
  nilaiIndeks: null,
  periodeId,
  semester,
  mataKuliah: { kode, nama: `MK ${kode}`, sksTotal: 1 },
});

describe('transkrip — urutan & tanggal cetak', () => {
  it('mengurutkan semester naik lalu kode mata kuliah, semester kosong di akhir', () => {
    const rows = [item(1, 2, 'B'), item(2, undefined, 'A'), item(3, 1, 'B'), item(4, 1, 'A'), item(5, 2, 'A')];
    expect(sortTranskripItems(rows).map((r) => r.id)).toEqual([4, 3, 5, 1, 2]);
  });

  it('mengembalikan array kosong aman untuk undefined', () => {
    expect(sortTranskripItems(undefined)).toEqual([]);
  });

  it('memformat tanggal cetak dalam WITA secara deterministik', () => {
    // 2026-12-25 06:30 UTC = 14:30 WITA
    expect(formatDateTimeWita('2026-12-25T06:30:00Z')).toContain('14.30');
    expect(formatDateTimeWita('2026-12-25T06:30:00Z')).toContain('WITA');
    expect(formatDateTimeWita('tidak-valid')).toBe('-');
  });
});
