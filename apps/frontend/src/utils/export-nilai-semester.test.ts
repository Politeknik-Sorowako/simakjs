import { describe, expect, it } from 'bun:test';
import * as XLSX from 'xlsx';
import type { LaporanNilaiSemesterResponse } from '../controllers/khsController';
import { buildNilaiSemesterWorkbook } from './export-nilai-semester';

const mk = { key: '1', mataKuliahId: 1, kode: 'MK1', nama: 'Mata Kuliah 1', sks: 3, jenis: 'teori' as const };

const mhs = {
  mahasiswaId: 1,
  nim: '22602001',
  nama: 'Mahasiswa Uji',
  kelas: '1A',
  tingkat: 1,
  semester: 1,
  angkatan: '2026',
  programStudiKode: 'TRPF',
  programStudiNama: 'TRPF',
  nilai: [{ mkKey: '1', angka: 90, huruf: 'A', indeks: 4 }],
  sksSemester: 3,
  ips: 4,
  sksKumulatif: 3,
  ipk: 4,
  predikat: 'Sangat Memuaskan',
  sebaran: [{ huruf: 'A', jumlah: 1 }],
  statusSemester: 'LULUS' as const,
  statusYudisium: null,
  jumlahMkGagal: 0,
  jumlahMkNilaiKosong: 0,
  jumlahMkNilai: 1,
};

function buatData(): LaporanNilaiSemesterResponse {
  const kelompokDasar = {
    semesterMk: 1,
    programStudiKode: 'TRPF',
    programStudiNama: 'TRPF',
    mataKuliah: [mk],
    rekapIps: {
      jumlahMahasiswa: 1,
      rataIps: 4,
      belumAdaNilai: 0,
      buckets: [{ label: '3,5 – 4,0', min: 3.5, max: 4.0001, jumlah: 1, persentase: 100 }],
    },
  };

  return {
    meta: {
      periodeId: '20261',
      periodeNama: 'Ganjil 2026/2027',
      semesterNama: 'GANJIL',
      tahunAkademik: '2026/2027',
      programStudi: [{ id: 1, kode: 'TRPF', nama: 'TRPF', jenjang: 'D4' }],
      daftarHuruf: [
        { huruf: 'A', indeks: 4 },
        { huruf: 'B', indeks: 3 },
      ],
      daftarSemesterMk: [1, 2],
      adaSemesterTidakDiketahui: false,
      periodeBelumDimulai: false,
      generatedAt: new Date().toISOString(),
    },
    kelompok: [
      { ...kelompokDasar, label: 'Semester 1 · TRPF', mahasiswa: [mhs] },
      // Kelompok semester lain (mis. MK semester 2).
      {
        ...kelompokDasar,
        semesterMk: 2,
        label: 'Semester 2 · TRPF',
        mahasiswa: [{ ...mhs, mahasiswaId: 2, nim: '22502001', angkatan: '2025' }],
      },
    ],
    summary: {
      totalMahasiswa: 2,
      rataRataIps: 4,
      rataRataIpk: 4,
      jumlahLulus: 2,
      jumlahTunda: 0,
      jumlahBelumLengkap: 0,
      jumlahCuti: 0,
      jumlahTanpaKrs: 0,
      sebaranHuruf: [{ huruf: 'A', jumlah: 2 }],
    },
    grafik: { distribusiIps: [], trenIps: [] },
    warnings: [],
    warningCounts: {},
  };
}

describe('export nilai semester (Excel)', () => {
  it('membuat satu sheet per semester mata kuliah dengan nama unik', () => {
    const wb = buildNilaiSemesterWorkbook(buatData(), { prodiLabel: 'TRPF' });

    const sheetNilai = wb.SheetNames.filter((name) => name.startsWith('Nilai'));
    expect(sheetNilai).toHaveLength(2);
    expect(new Set(wb.SheetNames).size).toBe(wb.SheetNames.length);
    expect(sheetNilai).toEqual(['Nilai Smt1', 'Nilai Smt2']);
    expect(wb.SheetNames).toContain('Info');
    expect(wb.SheetNames).toContain('Resume');
    expect(wb.SheetNames).toContain('Status Kelulusan');
  });

  it('menulis matriks nilai dengan header merge dan angka bertipe numerik', () => {
    const wb = buildNilaiSemesterWorkbook(buatData(), { prodiLabel: 'TRPF' });
    const ws = wb.Sheets['Nilai Smt1'];

    expect(ws).toBeDefined();
    expect(ws['!merges']?.length ?? 0).toBeGreaterThan(0);

    const aoa = XLSX.utils.sheet_to_json<Array<string | number | null>>(ws, { header: 1 });
    const headerMk = aoa[3];
    expect(headerMk).toContain('MK1 (3 SKS)');

    const barisData = aoa[6];
    // NO, KELAS, NIM, NAMA, A, H, M, IPS, sebaran A, sebaran B
    expect(barisData?.slice(0, 8)).toEqual([1, '1A', '22602001', 'Mahasiswa Uji', 90, 'A', 4, 4]);
  });
});
