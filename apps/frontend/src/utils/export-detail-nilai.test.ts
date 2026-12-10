import { describe, expect, it } from 'bun:test';
import * as XLSX from 'xlsx';
import type { DetailNilaiMk } from '../controllers/khsController';
import { buildDetailNilaiWorkbook } from './export-detail-nilai';

const detail: DetailNilaiMk = {
  mataKuliah: {
    id: 1,
    kode: '1001PM1T',
    nama: 'BAHASA INGGRIS 1',
    sksTotal: 1,
    prodiNama: 'Perawatan dan Perbaikan Mesin',
  },
  dosenPengampu: ['Dosen A', 'Dosen B'],
  bapList: [
    { id: 1, pertemuanKe: 1, tanggal: '2026-09-01', materi: 'Introduction', durasiMenit: 100, dosenNama: 'Dosen A' },
    { id: 2, pertemuanKe: 2, tanggal: '2026-09-08', materi: 'Tenses', durasiMenit: 100, dosenNama: 'Dosen B' },
  ],
  peserta: [
    {
      mahasiswaId: 1,
      nim: 'NIM202600875',
      nama: 'Mahasiswa 875',
      nilaiAngka: '85.50',
      nilaiHuruf: 'A',
      nilaiIndeks: '4.00',
    },
    {
      mahasiswaId: 2,
      nim: 'NIM202600876',
      nama: 'Mahasiswa 876',
      nilaiAngka: null,
      nilaiHuruf: null,
      nilaiIndeks: null,
    },
  ],
};

describe('export detail nilai mata kuliah (Excel)', () => {
  it('membuat tiga sheet: Info, Daftar Nilai, dan BAP Perkuliahan', () => {
    const wb = buildDetailNilaiWorkbook(detail, {
      periodeLabel: '2026/2027 Ganjil',
      periodeId: '20261',
    });

    expect(wb.SheetNames).toEqual(['Info', 'Daftar Nilai', 'BAP Perkuliahan']);
  });

  it('menulis identitas MK dan baris peserta dengan nilai numerik', () => {
    const wb = buildDetailNilaiWorkbook(detail, {
      periodeLabel: '2026/2027 Ganjil',
      periodeId: '20261',
    });
    const ws = wb.Sheets['Daftar Nilai'];
    const aoa = XLSX.utils.sheet_to_json<Array<string | number | null>>(ws, { header: 1 });

    expect(aoa[0]?.[0]).toBe('POLITEKNIK SOROWAKO');
    expect(String(aoa[2]?.[0])).toContain('1001PM1T');
    expect(String(aoa[3]?.[0])).toContain('2026/2027 Ganjil');

    const header = aoa[6];
    expect(header).toEqual(['No', 'NIM', 'Nama Mahasiswa', 'Nilai Angka', 'Nilai Huruf', 'Nilai Indeks']);

    const baris1 = aoa[7];
    expect(baris1?.[0]).toBe(1);
    expect(baris1?.[1]).toBe('NIM202600875');
    expect(baris1?.[3]).toBe(85.5);
    expect(baris1?.[4]).toBe('A');
    expect(baris1?.[5]).toBe(4);

    const baris2 = aoa[8];
    expect(baris2?.[1]).toBe('NIM202600876');
    // Sel kosong tertinggal sebagai undefined setelah sheet_to_json.
    expect(baris2?.[3] ?? null).toBeNull();
    expect(baris2?.[5] ?? null).toBeNull();

    const teks = aoa.map((row) => String(row?.[0] ?? '')).join(' | ');
    expect(teks).toContain('Jumlah Peserta');
    expect(teks).toContain('Sudah Bernilai');
  });

  it('menulis BAP dan menandai bila belum ada pertemuan', () => {
    const wb = buildDetailNilaiWorkbook(detail, { periodeLabel: 'Ganjil', periodeId: '20261' });
    const ws = wb.Sheets['BAP Perkuliahan'];
    const aoa = XLSX.utils.sheet_to_json<Array<string | number | null>>(ws, { header: 1 });

    expect(aoa[0]?.[0]).toBe('BERITA ACARA PERKULIAHAN (BAP)');
    expect(aoa[3]).toEqual(['Pertemuan', 'Tanggal', 'Materi / Pokok Bahasan', 'Durasi (Menit)', 'Dosen Pengajar']);
    expect(aoa[4]?.[0]).toBe(1);
    expect(aoa[4]?.[1]).toBe('01/09/2026');
    expect(aoa[4]?.[3]).toBe(100);

    const kosong = buildDetailNilaiWorkbook({ ...detail, bapList: [] }, { periodeLabel: 'Ganjil' });
    const aoaKosong = XLSX.utils.sheet_to_json<Array<string | number | null>>(kosong.Sheets['BAP Perkuliahan'], {
      header: 1,
    });
    expect(String(aoaKosong[4]?.[2])).toContain('Belum ada BAP');
  });
});
