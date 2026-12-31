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
