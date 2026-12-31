import type { BkdRekap } from '../controllers/bkdController';

/**
 * Tipe & helper tampilan laporan BKD yang dipakai bersama oleh halaman layar
 * (`LaporanBKD.tsx`) dan halaman cetak (`BkdCetak.tsx`) agar struktur
 * A. Berita Acara Perkuliahan / B. Bimbingan Akademik konsisten.
 */

export interface BkdPresensiAgg {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  persen: number;
}

export interface BkdGrouped {
  kode: string;
  namaMk: string;
}

export interface BkdGroup<T> {
  key: string;
  kode: string;
  namaMk: string;
  rows: T[];
}

/** Kelompokkan baris berdasarkan pasangan kode + nama mata kuliah, terurut nama MK. */
export function groupByMk<T extends BkdGrouped>(rows: T[]): BkdGroup<T>[] {
  const map = new Map<string, BkdGroup<T>>();
  for (const row of rows) {
    const key = `${row.kode}|${row.namaMk}`;
    let group = map.get(key);
    if (!group) {
      group = { key, kode: row.kode, namaMk: row.namaMk, rows: [] };
      map.set(key, group);
    }
    group.rows.push(row);
  }
  return [...map.values()].sort((a, b) => a.namaMk.localeCompare(b.namaMk, 'id'));
}

export interface BkdPerkuliahanRow extends BkdGrouped {
  jenis: 'Teori' | 'Praktikum';
  namaKelas: string;
  group: string;
  sksTeori: number | string;
  sksPrak: number | string;
  jumlahPertemuan: number;
  totalMenit: number;
  presensi: BkdPresensiAgg;
  kredit: string;
}

export interface BkdPresensiKelasRow extends BkdGrouped {
  jenis: 'Teori' | 'Praktikum';
  namaKelas: string;
  group: string;
  jumlahPertemuan: number;
  totalMenit: number;
  presensi: BkdPresensiAgg;
}

export interface BkdPresensiMhsRow extends BkdGrouped {
  jenis: 'Teori' | 'Praktikum';
  namaKelas: string;
  group: string;
  nim: string;
  nama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  telat: number;
  totalKehadiran: number;
  persentaseHadir: number;
}

export interface BkdRiwayatPertemuanRow extends BkdGrouped {
  jenis: 'Teori' | 'Praktikum';
  namaKelas: string;
  group: string;
  ke: number;
  tanggal: string;
  materi: string;
  durasiMenit: number;
  presensiRingkasan: { hadir: number; sakit: number; izin: number; alpa: number; telat: number; total: number };
}

function isZeroPerkuliahan(r: { jumlahPertemuan: number; totalMenit: number }): boolean {
  return r.jumlahPertemuan === 0 && r.totalMenit === 0;
}

/** A1. Rekap perkuliahan per mata kuliah (Teori + Praktikum). */
export function buildA1Rows(rekap: BkdRekap | null, hideZero: boolean): BkdPerkuliahanRow[] {
  if (!rekap) return [];
  const teori = (rekap.mengajar || []).filter((r) => !hideZero || !isZeroPerkuliahan(r));
  const praktikum = (rekap.mengajarPraktikum || []).filter((r) => !hideZero || !isZeroPerkuliahan(r));
  return [
    ...teori.map((r) => ({
      jenis: 'Teori' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: '-',
      sksTeori: r.mataKuliah.sks,
      sksPrak: r.mataKuliah.sksPraktek ?? '-',
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
      kredit: '-',
    })),
    ...praktikum.map((r) => ({
      jenis: 'Praktikum' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: r.namaGroup,
      sksTeori: '-',
      sksPrak: r.mataKuliah.sksPraktek ?? r.mataKuliah.sks,
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
      kredit: r.distribusi ? 'Dosen Pengampu' : 'Instruktur / Pengisi BAP',
    })),
  ];
}

/** A2. Rekap presensi per kelas/rombel (Teori + Praktikum). */
export function buildA2Rows(rekap: BkdRekap | null, hideZero: boolean): BkdPresensiKelasRow[] {
  if (!rekap) return [];
  const teori = (rekap.mengajar || []).filter((r) => !hideZero || !isZeroPerkuliahan(r));
  const praktikum = (rekap.mengajarPraktikum || []).filter((r) => !hideZero || !isZeroPerkuliahan(r));
  return [
    ...teori.map((r) => ({
      jenis: 'Teori' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: '-',
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
    })),
    ...praktikum.map((r) => ({
      jenis: 'Praktikum' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: r.namaGroup,
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
    })),
  ];
}

/** A3. Rekap presensi mahasiswa per kelas/rombel (Teori + Praktikum). */
export function buildA3Rows(rekap: BkdRekap | null, hideZero: boolean): BkdPresensiMhsRow[] {
  if (!rekap) return [];
  const list: BkdPresensiMhsRow[] = [];
  for (const r of rekap.rekapPresensi || []) {
    for (const m of r.mahasiswa) {
      if (hideZero && m.hadir + m.sakit + m.izin + m.alpa + m.telat === 0) continue;
      list.push({
        jenis: 'Teori',
        kode: r.mataKuliah.kode,
        namaMk: r.mataKuliah.nama,
        namaKelas: r.namaKelas,
        group: '-',
        nim: m.nim,
        nama: m.nama,
        hadir: m.hadir,
        sakit: m.sakit,
        izin: m.izin,
        alpa: m.alpa,
        telat: m.telat,
        totalKehadiran: m.totalKehadiran,
        persentaseHadir: m.persentaseHadir,
      });
    }
  }
  for (const r of rekap.rekapPresensiPraktikum || []) {
    for (const m of r.mahasiswa) {
      if (hideZero && m.hadir + m.sakit + m.izin + m.alpa + m.telat === 0) continue;
      list.push({
        jenis: 'Praktikum',
        kode: r.mataKuliah.kode,
        namaMk: r.mataKuliah.nama,
        namaKelas: r.namaKelas,
        group: r.namaGroup,
        nim: m.nim,
        nama: m.nama,
        hadir: m.hadir,
        sakit: m.sakit,
        izin: m.izin,
        alpa: m.alpa,
        telat: m.telat,
        totalKehadiran: m.totalKehadiran,
        persentaseHadir: m.persentaseHadir,
      });
    }
  }
  return list;
}

/** A4. Riwayat pertemuan (materi BAP) Teori + Praktikum. */
export function buildA4Rows(rekap: BkdRekap | null): BkdRiwayatPertemuanRow[] {
  if (!rekap) return [];
  const list: BkdRiwayatPertemuanRow[] = [];
  for (const m of rekap.mengajar || []) {
    for (const p of m.pertemuan) {
      list.push({
        jenis: 'Teori',
        kode: m.mataKuliah.kode,
        namaMk: m.mataKuliah.nama,
        namaKelas: m.namaKelas,
        group: '-',
        ke: p.pertemuanKe,
        tanggal: p.tanggal,
        materi: p.materi || p.tema || '-',
        durasiMenit: p.durasiMenit,
        presensiRingkasan: p.presensiRingkasan,
      });
    }
  }
  for (const m of rekap.mengajarPraktikum || []) {
    for (const p of m.pertemuan) {
      list.push({
        jenis: 'Praktikum',
        kode: m.mataKuliah.kode,
        namaMk: m.mataKuliah.nama,
        namaKelas: m.namaKelas,
        group: m.namaGroup,
        ke: p.sesiKe,
        tanggal: p.tanggal,
        materi: p.materi,
        durasiMenit: p.durasiMenit,
        presensiRingkasan: p.presensiRingkasan,
      });
    }
  }
  return list;
}

/** Kelompokkan lalu urutkan riwayat pertemuan per tanggal & sesi. */
export function buildA4Groups(rekap: BkdRekap | null): BkdGroup<BkdRiwayatPertemuanRow>[] {
  const groups = groupByMk(buildA4Rows(rekap));
  for (const g of groups) {
    g.rows.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.ke - b.ke);
  }
  return groups;
}
