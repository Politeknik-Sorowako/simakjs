import { describe, expect, it } from 'bun:test';
import type { RecalcChangeRecord, RecalcPreviewItem } from '../controllers/khsController';
import {
  buildRecalcCsvContent,
  buildRecalcHistoryCsvContent,
  buildRecalcKelasSummaryRows,
  escapeCsvCell,
} from './export-recalc-nilai';

const sampleItems: RecalcPreviewItem[] = [
  {
    krsId: 101,
    kelasKuliahId: 1,
    periodeId: '20261',
    programStudiId: 10,
    prodiKode: 'PPM',
    prodiNama: 'Perawatan dan Perbaikan Mesin',
    kodeMk: '1002PM2T',
    namaMk: 'MATEMATIKA TEKNIK 1',
    namaKelas: '1A',
    isLocked: false,
    dosenPengampu: ['Ir. Budi, M.T.'],
    nim: '2026001',
    namaMahasiswa: 'Ani "Putri", S.',
    nilaiLama: '7.99',
    nilaiBaru: '8.00',
    selisih: '+0.01',
    hurufLama: 'B+',
    hurufBaru: 'A-',
    berubahHuruf: true,
    indeksBaru: '3.75',
    kategori: 'PRESISI_FLOAT',
  },
  {
    krsId: 102,
    kelasKuliahId: 1,
    periodeId: '20261',
    programStudiId: 10,
    prodiKode: 'PPM',
    prodiNama: 'Perawatan dan Perbaikan Mesin',
    kodeMk: '1002PM2T',
    namaMk: 'MATEMATIKA TEKNIK 1',
    namaKelas: '1A',
    isLocked: false,
    dosenPengampu: ['Ir. Budi, M.T.'],
    nim: '2026002',
    namaMahasiswa: 'Dedi Pratama',
    nilaiLama: '8.27',
    nilaiBaru: '8.28',
    selisih: '+0.01',
    hurufLama: 'A',
    hurufBaru: 'A',
    berubahHuruf: false,
    indeksBaru: '4.00',
    kategori: 'PRESISI_FLOAT',
  },
  {
    krsId: 201,
    kelasKuliahId: 2,
    periodeId: '20261',
    programStudiId: 10,
    prodiKode: 'PPM',
    prodiNama: 'Perawatan dan Perbaikan Mesin',
    kodeMk: '2043PM2P',
    namaMk: 'Teknik Perawatan 2',
    namaKelas: '2B',
    isLocked: true,
    dosenPengampu: ['Siti Aminah', 'Andi Wijaya'],
    nim: '2025014',
    namaMahasiswa: 'Rina Kusuma',
    nilaiLama: '7.40',
    nilaiBaru: '7.55',
    selisih: '+0.15',
    hurufLama: 'B',
    hurufBaru: 'B+',
    berubahHuruf: true,
    indeksBaru: '3.25',
    kategori: 'NON_PRESISI_OVERRIDE',
  },
];

const sampleHistoryChanges: RecalcChangeRecord[] = [
  {
    krsId: 101,
    nim: '2026001',
    namaMahasiswa: 'Ani, Putri',
    nilaiLama: '7.99',
    nilaiBaru: '8.00',
    selisih: '+0.01',
    hurufLama: 'B+',
    hurufBaru: 'A-',
    berubahHuruf: true,
  },
  {
    krsId: 102,
    nim: '2026002',
    namaMahasiswa: 'Dedi Pratama',
    nilaiLama: '8.27',
    nilaiBaru: '8.28',
    selisih: '+0.01',
    hurufLama: 'A',
    hurufBaru: 'A',
    berubahHuruf: false,
  },
];

describe('export-recalc-nilai', () => {
  it('escapeCsvCell mengutip nilai yang mengandung koma, kutip ganda, atau newline', () => {
    expect(escapeCsvCell('normal')).toBe('normal');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('buildRecalcCsvContent menghasilkan UTF-8 BOM, header lengkap, dan escaping aman', () => {
    const csv = buildRecalcCsvContent(sampleItems);
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const lines = csv.slice(1).trimEnd().split('\n');
    expect(lines.length).toBe(4);
    expect(lines[0]).toBe(
      'No,Kategori,Periode,Prodi,KodeMK,MataKuliah,Kelas,StatusKelas,DosenPengampu,NIM,NamaMahasiswa,NilaiLama,NilaiBaru,Selisih,HurufLama,HurufBaru,BerubahHuruf',
    );
    expect(lines[1]).toContain('"Ir. Budi, M.T."');
    expect(lines[1]).toContain('"Ani ""Putri"", S."');
    expect(lines[1]).toEndWith(',YA');
    expect(lines[2]).toEndWith(',TIDAK');
    expect(lines[3]).toContain('FINAL');
    expect(lines[3]).toContain('Siti Aminah; Andi Wijaya');
  });

  it('buildRecalcKelasSummaryRows mengelompokkan per kelas dengan hitungan presisi & huruf berubah akurat', () => {
    const summary = buildRecalcKelasSummaryRows(sampleItems);
    expect(summary).toHaveLength(2);
    expect(summary[0]).toEqual([1, 'PPM', '1002PM2T', 'MATEMATIKA TEKNIK 1', '1A', 'DRAFT', 'Ir. Budi, M.T.', 2, 2, 1]);
    expect(summary[1]).toEqual([
      2,
      'PPM',
      '2043PM2P',
      'Teknik Perawatan 2',
      '2B',
      'FINAL',
      'Siti Aminah; Andi Wijaya',
      1,
      0,
      1,
    ]);
  });

  it('buildRecalcHistoryCsvContent menghasilkan UTF-8 BOM dan format before/after lengkap', () => {
    const csv = buildRecalcHistoryCsvContent(sampleHistoryChanges);
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const lines = csv.slice(1).trimEnd().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('No,NIM,NamaMahasiswa,NilaiLama,NilaiBaru,Selisih,HurufLama,HurufBaru,BerubahHuruf');
    expect(lines[1]).toBe('1,2026001,"Ani, Putri",7.99,8.00,+0.01,B+,A-,YA');
    expect(lines[2]).toBe('2,2026002,Dedi Pratama,8.27,8.28,+0.01,A,A,TIDAK');
  });
});
