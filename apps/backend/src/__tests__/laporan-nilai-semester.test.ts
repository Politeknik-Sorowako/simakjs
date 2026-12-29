import { beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  angkatanKurikulum,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  kelasMahasiswa,
  kelasMahasiswaAnggota,
  komponenNilai,
  konversiNilai,
  krs,
  kurikulum,
  kurikulumMataKuliah,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  periodeAkademik,
  programStudi,
  subKomponenNilai,
} from '../models/schema';
import { KhsService } from '../services/khs.service';
import { LaporanNilaiSemesterService } from '../services/laporan-nilai-semester.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

let prodiId: number;
let adminToken = '';

async function seedDasar() {
  await db.insert(periodeAkademik).values([
    { id: '20251', nama: 'Ganjil 2025/2026', aktif: false },
    { id: '20261', nama: 'Ganjil 2026/2027', aktif: true },
  ]);
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: 'TRPF', nama: 'Teknologi Rekayasa Pengelasan dan Fabrikasi', jenjang: 'D4' })
    .returning();
  prodiId = prodi.id;

  await db.insert(konversiNilai).values([
    {
      programStudiId: null,
      nilaiHuruf: 'A',
      bobotIndeks: '4.00',
      nilaiMin: '85',
      nilaiMax: '100',
      predikat: 'Sangat Baik',
    },
    { programStudiId: null, nilaiHuruf: 'B', bobotIndeks: '3.00', nilaiMin: '75', nilaiMax: '84.99', predikat: 'Baik' },
    {
      programStudiId: null,
      nilaiHuruf: 'C',
      bobotIndeks: '2.00',
      nilaiMin: '60',
      nilaiMax: '74.99',
      predikat: 'Cukup',
    },
    {
      programStudiId: null,
      nilaiHuruf: 'E',
      bobotIndeks: '0.00',
      nilaiMin: '0',
      nilaiMax: '39.99',
      predikat: 'Kurang',
    },
  ]);
}

async function seedMahasiswa(nim: string, nama: string, angkatan: string, status = 'aktif') {
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim,
      nama,
      email: `${nim}@test.com`,
      angkatan,
      programStudiId: prodiId,
      status,
      namaIbuKandung: 'Ibu',
      nik: `nik${nim}`,
      jenisKelamin: 'L',
      tanggalLahir: '2003-01-01',
    })
    .returning();
  return mhs;
}

async function seedMkKelas(kode: string, nama: string, sks: number, periodeId = '20261', namaKelas = '1D') {
  const [mk] = await db.insert(mataKuliah).values({ kode, nama, sksTotal: sks, programStudiId: prodiId }).returning();
  const [kelas] = await db
    .insert(kelasKuliah)
    .values({ mataKuliahId: mk.id, periodeId, namaKelas, isLocked: true })
    .returning();
  return { mk, kelas };
}

async function seedKurikulum(options: { semesterByKode: Record<string, number>; angkatanBinding?: string }) {
  const [kur] = await db
    .insert(kurikulum)
    .values({
      kode: `KUR_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      nama: 'Kurikulum Uji',
      programStudiId: prodiId,
      semesterMulai: '20251',
      jumlahSksLulus: 144,
      jumlahSksWajib: 144,
      jumlahSksPilihan: 0,
    })
    .returning();

  for (const [kode, semester] of Object.entries(options.semesterByKode)) {
    const [mk] = await db.select().from(mataKuliah).where(eq(mataKuliah.kode, kode));
    if (!mk) continue;
    await db
      .insert(kurikulumMataKuliah)
      .values({ kurikulumId: kur.id, mataKuliahId: mk.id, semester, sksMataKuliah: mk.sksTotal });
  }

  if (options.angkatanBinding) {
    await db.insert(angkatanKurikulum).values({
      programStudiId: prodiId,
      angkatan: options.angkatanBinding,
      kurikulumId: kur.id,
      isActive: true,
    });
  }

  return kur;
}

async function seedNilai(
  mahasiswaId: number,
  kelasId: number,
  nilai: { huruf: string | null; indeks: string | null; angka?: string | null },
  options?: { useInGpa?: boolean; isApproved?: boolean },
) {
  await db.insert(krs).values({
    mahasiswaId,
    kelasKuliahId: kelasId,
    nilaiHuruf: nilai.huruf,
    nilaiIndeks: nilai.indeks,
    nilaiAngka: nilai.angka ?? null,
    useInGpa: options?.useInGpa ?? true,
    isApproved: options?.isApproved ?? true,
  });
}

describe('LaporanNilaiSemesterService', () => {
  beforeAll(async () => {
    adminToken = await getAuthToken('admin-nilai-semester@test.com', 'admin');
  });

  beforeEach(async () => {
    await clearDatabase();
    await seedDasar();
  });

  it('melayani endpoint /khs/laporan-nilai-semester untuk admin', async () => {
    const mhs = await seedMahasiswa('22602099', 'Endpoint Test', '2026');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    await seedNilai(mhs.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00' });

    const res = await app.handle(
      new Request(`http://localhost/khs/laporan-nilai-semester?periodeId=20261&programStudiId=${prodiId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { summary: { totalMahasiswa: number }; kelompok: unknown[] };
    expect(body.summary.totalMahasiswa).toBe(1);
    expect(body.kelompok).toHaveLength(1);
  });

  it('mengizinkan direktur (audiens laporan managerial hingga direksi)', async () => {
    const direkturToken = await getAuthToken('direktur-nilai-semester@test.com', 'direktur');
    const res = await app.handle(
      new Request(`http://localhost/khs/laporan-nilai-semester?periodeId=20261&programStudiId=${prodiId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${direkturToken}` },
      }),
    );
    expect(res.status).toBe(200);
  });

  it('menolak role dosen dari laporan managerial', async () => {
    const dosenToken = await getAuthToken('dosen-nilai-semester@test.com', 'dosen');
    const res = await app.handle(
      new Request(`http://localhost/khs/laporan-nilai-semester?periodeId=20261&programStudiId=${prodiId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('menolak permintaan tanpa periode', async () => {
    const res = await app.handle(
      new Request('http://localhost/khs/laporan-nilai-semester', {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('menolak permintaan tanpa program studi (wajib dipilih)', async () => {
    const res = await app.handle(
      new Request('http://localhost/khs/laporan-nilai-semester?periodeId=20261', {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect([400, 422]).toContain(res.status);
    const body = (await res.json()) as { error?: string; message?: string };
    const pesan = `${body.error ?? ''} ${body.message ?? ''}`.toLowerCase();
    expect(pesan).toContain('programstudi');
  });

  it('menghitung IPS, IPK, sebaran huruf, dan status LULUS', async () => {
    const mhs = await seedMahasiswa('22602001', 'Achmad Nur Aksan', '2026');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    const mk2 = await seedMkKelas('102PF2T', 'K3L', 2);

    await seedNilai(mhs.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00', angka: '90' });
    await seedNilai(mhs.id, mk2.kelas.id, { huruf: 'B', indeks: '3.00', angka: '80' });

    const result = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });

    expect(result.kelompok).toHaveLength(1);
    const mahasiswaData = result.kelompok[0].mahasiswa[0];
    // (4*3 + 3*2) / 5 = 3.6
    expect(mahasiswaData.sksSemester).toBe(5);
    expect(mahasiswaData.ips).toBe(3.6);
    expect(mahasiswaData.ipk).toBe(3.6);
    expect(mahasiswaData.statusSemester).toBe('LULUS');
    expect(mahasiswaData.kelas).toBe('1D');
    expect(result.kelompok[0].mataKuliah).toHaveLength(2);
    expect(result.kelompok[0].mataKuliah[0].sks).toBeGreaterThan(0);
    expect(result.summary.totalMahasiswa).toBe(1);
    expect(result.summary.jumlahLulus).toBe(1);
    expect(result.grafik.trenIps.length).toBeGreaterThan(0);
  });

  it('tidak menghitung dobel KRS untuk MK yang sama (pakai attempt useInGpa)', async () => {
    const mhs = await seedMahasiswa('22602002', 'Alan Sarungallo', '2026');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    const kelasLain = await db
      .insert(kelasKuliah)
      .values({
        mataKuliahId: mk1.mk.id,
        periodeId: '20261',
        namaKelas: '1E',
        isLocked: true,
      })
      .returning();

    await seedNilai(mhs.id, mk1.kelas.id, { huruf: 'C', indeks: '2.00', angka: '65' }, { useInGpa: true });
    await seedNilai(mhs.id, kelasLain[0].id, { huruf: 'A', indeks: '4.00', angka: '90' }, { useInGpa: false });

    const result = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });

    const data = result.kelompok[0].mahasiswa[0];
    expect(data.sksSemester).toBe(3);
    expect(data.ips).toBe(2);
    expect(result.kelompok[0].mataKuliah).toHaveLength(1);
    expect(result.warnings.some((w) => w.tipe === 'KRS_GANDA')).toBe(true);
    expect(result.warningCounts.KRS_GANDA).toBe(1);
  });

  it('menandai BELUM_LENGKAP bila ada nilai kosong dan TUNDA bila ada nilai gagal', async () => {
    const mhsKosong = await seedMahasiswa('22602003', 'Nilai Kosong', '2026');
    const mhsGagal = await seedMahasiswa('22602004', 'Nilai Gagal', '2026');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    const mk2 = await seedMkKelas('102PF2T', 'K3L', 2);

    await seedNilai(mhsKosong.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00' });
    await seedNilai(mhsKosong.id, mk2.kelas.id, { huruf: null, indeks: null });
    await seedNilai(mhsGagal.id, mk1.kelas.id, { huruf: 'E', indeks: '0.00' });
    await seedNilai(mhsGagal.id, mk2.kelas.id, { huruf: 'B', indeks: '3.00' });

    const result = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });

    const byNim = new Map(result.kelompok[0].mahasiswa.map((m) => [m.nim, m]));
    expect(byNim.get('22602003')?.statusSemester).toBe('BELUM_LENGKAP');
    expect(byNim.get('22602003')?.jumlahMkNilaiKosong).toBe(1);
    expect(byNim.get('22602004')?.statusSemester).toBe('TUNDA');
    expect(byNim.get('22602004')?.jumlahMkGagal).toBe(1);
    expect(result.summary.jumlahBelumLengkap).toBe(1);
    expect(result.summary.jumlahTunda).toBe(1);
    expect(result.warnings.some((w) => w.tipe === 'NILAI_KOSONG')).toBe(true);
    expect(result.warningCounts.NILAI_KOSONG).toBe(1);
  });

  it('menampilkan mahasiswa tanpa KRS saat includeTanpaKrs = true', async () => {
    const mhs = await seedMahasiswa('22602009', 'Tanpa KRS', '2026');
    expect(mhs.id).toBeGreaterThan(0);

    const tanpa = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });
    expect(tanpa.kelompok).toHaveLength(0);

    const dengan = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      includeTanpaKrs: true,
    });
    expect(dengan.summary.totalMahasiswa).toBe(1);
    expect(dengan.kelompok[0].mahasiswa[0].statusSemester).toBe('TANPA_KRS');
    expect(dengan.warnings.some((w) => w.tipe === 'TANPA_KRS')).toBe(true);
    expect(dengan.warningCounts.TANPA_KRS).toBe(1);
  });

  it('mengelompokkan per semester mata kuliah, bukan angkatan mahasiswa', async () => {
    const mhs2026 = await seedMahasiswa('22602010', 'Angkatan 2026', '2026');
    // Mahasiswa angkatan 2025 yang kembali aktif dan mengambil MK semester 1.
    const mhs2025 = await seedMahasiswa('22502010', 'Angkatan 2025', '2025');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);

    await seedKurikulum({ semesterByKode: { '101PF1T': 1 }, angkatanBinding: '2026' });
    await seedNilai(mhs2026.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00' });
    await seedNilai(mhs2025.id, mk1.kelas.id, { huruf: 'B', indeks: '3.00' });

    const result = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });

    expect(result.kelompok).toHaveLength(1);
    expect(result.kelompok[0].semesterMk).toBe(1);
    expect(result.kelompok[0].mahasiswa.map((m) => m.nim).sort()).toEqual(['22502010', '22602010']);
    expect(result.meta.daftarSemesterMk).toEqual([1]);
    expect(result.summary.totalMahasiswa).toBe(2);
  });

  it('memfilter kelompok berdasarkan semester mata kuliah', async () => {
    const mhs = await seedMahasiswa('22602011', 'Dua Semester', '2026');
    const mkSmt1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    const mkSmt2 = await seedMkKelas('102PF2T', 'K3L', 2);

    await seedKurikulum({ semesterByKode: { '101PF1T': 1, '102PF2T': 2 }, angkatanBinding: '2026' });
    await seedNilai(mhs.id, mkSmt1.kelas.id, { huruf: 'A', indeks: '4.00' });
    await seedNilai(mhs.id, mkSmt2.kelas.id, { huruf: 'B', indeks: '3.00' });

    const semua = await LaporanNilaiSemesterService.getLaporan({ periodeId: '20261', programStudiId: prodiId });
    expect(semua.kelompok.map((k) => k.semesterMk)).toEqual([1, 2]);
    expect(semua.summary.sebaranHuruf.find((s) => s.huruf === 'A')?.jumlah).toBe(1);
    expect(semua.summary.sebaranHuruf.find((s) => s.huruf === 'B')?.jumlah).toBe(1);

    const smt2 = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      semesterMk: 2,
    });
    expect(smt2.kelompok).toHaveLength(1);
    expect(smt2.kelompok[0].semesterMk).toBe(2);
    expect(smt2.kelompok[0].mataKuliah.map((mk) => mk.kode)).toEqual(['102PF2T']);
    expect(smt2.kelompok[0].mahasiswa[0].nilai.map((n) => n.huruf)).toEqual(['B']);
    expect(smt2.kelompok[0].mahasiswa[0].sebaran.find((s) => s.huruf === 'A')?.jumlah).toBe(0);
    expect(smt2.kelompok[0].mahasiswa[0].sebaran.find((s) => s.huruf === 'B')?.jumlah).toBe(1);
    expect(smt2.summary.sebaranHuruf.find((s) => s.huruf === 'A')?.jumlah).toBe(0);
    expect(smt2.summary.sebaranHuruf.find((s) => s.huruf === 'B')?.jumlah).toBe(1);
  });

  it('memfilter grafik trenIps dan sebaranHuruf lintas periode sesuai semesterMk dan tanpaSemester', async () => {
    const mhs2025 = await seedMahasiswa('22502021', 'Kohort 2025', '2025');
    const mhs2026 = await seedMahasiswa('22602021', 'Kohort 2026', '2026');

    const [mkSmt1] = await db
      .insert(mataKuliah)
      .values({ kode: '101PF1T', nama: 'BHI 1', sksTotal: 3, programStudiId: prodiId })
      .returning();
    const [mkSmt2] = await db
      .insert(mataKuliah)
      .values({ kode: '201PF2T', nama: 'K3L 2', sksTotal: 2, programStudiId: prodiId })
      .returning();
    const [mkUnknown] = await db
      .insert(mataKuliah)
      .values({ kode: 'X99PF1T', nama: 'MK Tanpa Semester', sksTotal: 1, programStudiId: prodiId })
      .returning();

    const [kelasSmt1_20251] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkSmt1.id, periodeId: '20251', namaKelas: '1A', isLocked: true })
      .returning();
    const [kelasSmt1_20261] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkSmt1.id, periodeId: '20261', namaKelas: '1A', isLocked: true })
      .returning();
    const [kelasSmt2_20261] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkSmt2.id, periodeId: '20261', namaKelas: '2A', isLocked: true })
      .returning();
    const [kelasUnknown_20261] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkUnknown.id, periodeId: '20261', namaKelas: '2A', isLocked: true })
      .returning();

    await seedKurikulum({ semesterByKode: { '101PF1T': 1, '201PF2T': 2 }, angkatanBinding: '2026' });

    // Kohort 2025 mengambil MK Smt 1 pada 20251 (nilai B = 3.00) & MK Smt 2 + Unknown pada 20261 (C = 2.00 & E = 0.00)
    await seedNilai(mhs2025.id, kelasSmt1_20251.id, { huruf: 'B', indeks: '3.00' });
    await seedNilai(mhs2025.id, kelasSmt2_20261.id, { huruf: 'C', indeks: '2.00' });
    await seedNilai(mhs2025.id, kelasUnknown_20261.id, { huruf: 'E', indeks: '0.00' });

    // Kohort 2026 mengambil MK Smt 1 pada 20261 (nilai A = 4.00)
    await seedNilai(mhs2026.id, kelasSmt1_20261.id, { huruf: 'A', indeks: '4.00' });

    // 1. Filter Semester 1: tren 20251 = 3.00 (Kohort 2025) → 20261 = 4.00 (Kohort 2026); sebaran hanya A=1
    const smt1 = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      semesterMk: 1,
    });
    expect(smt1.summary.totalMahasiswa).toBe(1);
    expect(smt1.summary.sebaranHuruf.find((s) => s.huruf === 'A')?.jumlah).toBe(1);
    expect(smt1.summary.sebaranHuruf.find((s) => s.huruf === 'C')?.jumlah).toBe(0);
    expect(smt1.summary.sebaranHuruf.find((s) => s.huruf === 'E')?.jumlah).toBe(0);
    expect(smt1.grafik.trenIps).toEqual([
      { periodeId: '20251', periodeNama: 'Ganjil 2025/2026', ips: 3, sks: 3 },
      { periodeId: '20261', periodeNama: 'Ganjil 2026/2027', ips: 4, sks: 3 },
    ]);

    // 2. Filter Semester 2: tren hanya 20261 = 2.00; sebaran hanya C=1
    const smt2 = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      semesterMk: 2,
    });
    expect(smt2.summary.totalMahasiswa).toBe(1);
    expect(smt2.summary.sebaranHuruf.find((s) => s.huruf === 'C')?.jumlah).toBe(1);
    expect(smt2.summary.sebaranHuruf.find((s) => s.huruf === 'A')?.jumlah).toBe(0);
    expect(smt2.grafik.trenIps).toEqual([{ periodeId: '20261', periodeNama: 'Ganjil 2026/2027', ips: 2, sks: 2 }]);

    // 3. Filter Tanpa Semester: tren hanya 20261 = 0.00; sebaran hanya E=1
    const tanpaSmt = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      tanpaSemester: true,
    });
    expect(tanpaSmt.summary.totalMahasiswa).toBe(1);
    expect(tanpaSmt.summary.sebaranHuruf.find((s) => s.huruf === 'E')?.jumlah).toBe(1);
    expect(tanpaSmt.summary.sebaranHuruf.find((s) => s.huruf === 'A')?.jumlah).toBe(0);
    expect(tanpaSmt.grafik.trenIps).toEqual([{ periodeId: '20261', periodeNama: 'Ganjil 2026/2027', ips: 0, sks: 1 }]);
  });

  it('IPS identik dengan KHS walau ada MK belum bernilai', async () => {
    const mhs = await seedMahasiswa('22602077', 'Cek Paritas IPS', '2026');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);
    const mk2 = await seedMkKelas('102PF2T', 'K3L', 2);

    await seedNilai(mhs.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00', angka: '90' });
    // MK belum dinilai: tetap masuk penyebut SKS agar sama dengan KHS.
    await seedNilai(mhs.id, mk2.kelas.id, { huruf: null, indeks: null });

    const laporan = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });
    const khs = await KhsService.getLaporanIpk({
      periodeId: '20261',
      programStudiId: prodiId,
      exportAll: true,
    });

    const barisLaporan = laporan.kelompok[0].mahasiswa.find((m) => m.nim === '22602077');
    const barisKhs = khs.data.find((d) => d.nim === '22602077');

    expect(barisLaporan).toBeDefined();
    expect(barisKhs).toBeDefined();
    expect(barisLaporan?.sksSemester).toBe(barisKhs?.sksSemester);
    expect(barisLaporan?.ips).toBe(barisKhs?.ips);
    // (4.00 × 3) / (3 + 2) = 2.40, bukan 4.00 (hanya MK bernilai).
    expect(barisLaporan?.sksSemester).toBe(5);
    expect(barisLaporan?.ips).toBe(2.4);
    expect(barisLaporan?.jumlahMkNilai).toBe(1);
    expect(laporan.grafik.trenIps).toEqual([{ periodeId: '20261', periodeNama: 'Ganjil 2026/2027', ips: 2.4, sks: 5 }]);

    const laporanSmt1 = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      semesterMk: 1,
    });
    expect(laporanSmt1.grafik.trenIps).toEqual([
      { periodeId: '20261', periodeNama: 'Ganjil 2026/2027', ips: 2.4, sks: 5 },
    ]);
  });

  it('menolak periode yang tidak ada', async () => {
    await expect(
      LaporanNilaiSemesterService.getLaporan({ periodeId: '99991', programStudiId: prodiId }),
    ).rejects.toThrow('Periode akademik tidak ditemukan.');
  });
  it('filter hanya nilai dirilis, dosen pengampu, dan detail MK per komponen', async () => {
    const mhs = await seedMahasiswa('20269901', 'Mahasiswa Rilis', '2026');
    const { mk: mkRilis, kelas: kelasRilis } = await seedMkKelas('RIL1', 'MK Sudah Dirilis', 3, '20261', '1A');
    const { mk: mkDraft, kelas: kelasDraft } = await seedMkKelas('DRA1', 'MK Belum Dirilis', 2, '20261', '1B');
    await db.update(kelasKuliah).set({ isLocked: false }).where(eq(kelasKuliah.id, kelasDraft.id));

    await seedNilai(mhs.id, kelasRilis.id, { huruf: 'A', indeks: '4.00', angka: '88' });
    await seedNilai(mhs.id, kelasDraft.id, { huruf: 'E', indeks: '0.00', angka: '20' });

    const [dsn] = await db
      .insert(dosen)
      .values({ nip: 'NIP-RILIS-1', nama: 'Dr. Dosen Rilis', email: 'dosen-rilis@test.com', programStudiId: prodiId })
      .returning();
    await db.insert(dosenPengajarKelas).values({ dosenId: dsn.id, kelasKuliahId: kelasRilis.id });

    // Komponen & nilai komponen untuk detail MK.
    const [komponen] = await db
      .insert(komponenNilai)
      .values({ kelasKuliahId: kelasRilis.id, nama: 'UAS', bobot: 100 })
      .returning();
    const [krsRilis] = await db
      .select()
      .from(krs)
      .where(and(eq(krs.mahasiswaId, mhs.id), eq(krs.kelasKuliahId, kelasRilis.id)));
    await db.insert(nilaiKomponenMahasiswa).values({ krsId: krsRilis.id, komponenNilaiId: komponen.id, nilai: '88' });

    const raw = await LaporanNilaiSemesterService.getLaporan({ periodeId: '20261', programStudiId: prodiId });
    const rawNilai = raw.kelompok
      .flatMap((k) => k.mahasiswa)
      .find((m) => m.nim === '20269901')
      ?.nilai.find((n) => n.mkKey === String(mkDraft.id));
    expect(rawNilai?.huruf).toBe('E');

    const filtered = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      hanyaDirilis: true,
    });
    const studentFiltered = filtered.kelompok.flatMap((k) => k.mahasiswa).find((m) => m.nim === '20269901');
    expect(studentFiltered?.nilai.find((n) => n.mkKey === String(mkRilis.id))?.huruf).toBe('A');
    expect(studentFiltered?.nilai.find((n) => n.mkKey === String(mkDraft.id))?.huruf).toBeNull();
    expect(studentFiltered?.statusSemester).toBe('BELUM_LENGKAP');
    expect(filtered.warnings.some((w) => w.tipe === 'NILAI_BELUM_DIRILIS')).toBe(true);

    const mkRilisMeta = filtered.kelompok.flatMap((k) => k.mataKuliah).find((m) => m.mataKuliahId === mkRilis.id);
    expect(mkRilisMeta?.dosen).toEqual(['Dr. Dosen Rilis']);

    const detail = await LaporanNilaiSemesterService.getDetailMk({
      periodeId: '20261',
      programStudiIds: [prodiId],
      mataKuliahId: mkRilis.id,
      hanyaDirilis: true,
    });
    expect(detail.meta.dosen).toEqual(['Dr. Dosen Rilis']);
    expect(detail.mahasiswa.length).toBe(1);
    expect(detail.mahasiswa[0].isReleased).toBe(true);
    expect(detail.mahasiswa[0].kelas).toBe('1A');
    expect(detail.mahasiswa[0].kelasKuliah).toBe('1A');
    expect(detail.mahasiswa[0].komponen[0].nama).toBe('UAS');
    expect(detail.mahasiswa[0].komponen[0].nilai).toBe(88);
    expect(detail.mahasiswa[0].komponen[0].isAggregated).toBe(false);
    expect(detail.mahasiswa[0].komponen[0].isComplete).toBe(true);
  });

  it('menghitung nilai komponen dari sub-komponen pada detail MK', async () => {
    const mhs = await seedMahasiswa('20269902', 'Detail Agregasi', '2026');
    const mk = await seedMkKelas('114RM1P', 'Praktik Mesin', 1);
    await seedNilai(mhs.id, mk.kelas.id, { huruf: 'A', indeks: '4.00', angka: '88' });

    const [krsRow] = await db
      .select()
      .from(krs)
      .where(and(eq(krs.mahasiswaId, mhs.id), eq(krs.kelasKuliahId, mk.kelas.id)));

    const [komponenLaporan] = await db
      .insert(komponenNilai)
      .values({ kelasKuliahId: mk.kelas.id, nama: 'LAPORAN', bobot: 40, metodeAgregasi: 'BOBOT' })
      .returning();
    const [komponenSikap] = await db
      .insert(komponenNilai)
      .values({ kelasKuliahId: mk.kelas.id, nama: 'SIKAP', bobot: 20, metodeAgregasi: 'TERTINGGI' })
      .returning();
    const [komponenUts] = await db
      .insert(komponenNilai)
      .values({ kelasKuliahId: mk.kelas.id, nama: 'UTS', bobot: 40, metodeAgregasi: 'BOBOT' })
      .returning();

    // LAPORAN: bobot sub lengkap 100% → 7*0.55 + 8*0.45 = 7.45
    const [laporanA] = await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenLaporan.id, nama: 'Kelengkapan', bobot: 55, urutan: 1 })
      .returning();
    const [laporanB] = await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenLaporan.id, nama: 'Penyajian', bobot: 45, urutan: 2 })
      .returning();
    await db.insert(nilaiSubKomponenMahasiswa).values([
      { krsId: krsRow.id, subKomponenNilaiId: laporanA.id, nilai: '7' },
      { krsId: krsRow.id, subKomponenNilaiId: laporanB.id, nilai: '8' },
    ]);

    // SIKAP mode TERTINGGI: bobot diabaikan, ambil nilai sub tertinggi.
    const [sikapA] = await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenSikap.id, nama: 'Disiplin', bobot: 60, urutan: 1 })
      .returning();
    const [sikapB] = await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenSikap.id, nama: 'Safety', bobot: 40, urutan: 2 })
      .returning();
    await db.insert(nilaiSubKomponenMahasiswa).values([
      { krsId: krsRow.id, subKomponenNilaiId: sikapA.id, nilai: '6' },
      { krsId: krsRow.id, subKomponenNilaiId: sikapB.id, nilai: '9' },
    ]);

    // UTS: nilai langsung, sub belum lengkap (hanya 1 dari 2 terisi).
    const [utsA] = await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenUts.id, nama: 'Soal A', bobot: 50, urutan: 1 })
      .returning();
    await db
      .insert(subKomponenNilai)
      .values({ komponenNilaiId: komponenUts.id, nama: 'Soal B', bobot: 50, urutan: 2 })
      .returning();
    await db.insert(nilaiSubKomponenMahasiswa).values({ krsId: krsRow.id, subKomponenNilaiId: utsA.id, nilai: '8' });

    const detail = await LaporanNilaiSemesterService.getDetailMk({
      periodeId: '20261',
      programStudiIds: [prodiId],
      mataKuliahId: mk.mk.id,
      hanyaDirilis: true,
    });

    const komponen = new Map(detail.mahasiswa[0].komponen.map((k) => [k.nama, k]));
    expect(komponen.get('LAPORAN')?.nilai).toBe(7.45);
    expect(komponen.get('LAPORAN')?.isAggregated).toBe(true);
    expect(komponen.get('LAPORAN')?.isComplete).toBe(true);
    expect(komponen.get('SIKAP')?.nilai).toBe(9);
    expect(komponen.get('SIKAP')?.isAggregated).toBe(true);
    expect(komponen.get('UTS')?.nilai).toBeNull();
    expect(komponen.get('UTS')?.isComplete).toBe(false);
  });

  it('memakai kelas dari referensi kelas mahasiswa', async () => {
    const mhs = await seedMahasiswa('20269801', 'Kelas Ref', '2026');
    const mk = await seedMkKelas('104RM2T', 'Mekanika', 2);
    await seedNilai(mhs.id, mk.kelas.id, { huruf: 'A', indeks: '4.00' });

    const [kelasRef] = await db
      .insert(kelasMahasiswa)
      .values({
        periodeId: '20261',
        programStudiId: prodiId,
        tingkat: 1,
        huruf: 'A',
        spesialisasi: 'Pengelasan',
        spesialisasiKey: 'pengelasan',
      })
      .returning();
    await db
      .insert(kelasMahasiswaAnggota)
      .values({ kelasMahasiswaId: kelasRef.id, mahasiswaId: mhs.id, periodeId: '20261' });

    const result = await LaporanNilaiSemesterService.getLaporan({ periodeId: '20261', programStudiId: prodiId });
    const student = result.kelompok.flatMap((k) => k.mahasiswa).find((m) => m.nim === '20269801');
    expect(student?.kelas).toBe('1A · Pengelasan');
    expect(result.warnings.some((w) => w.tipe === 'KELAS_MAHASISWA_TIDAK_TERDEFINISI')).toBe(false);
    expect(result.meta.periodeBelumDimulai).toBe(false);
  });

  it('memakai digit kode MK ketika kurikulum tidak memetakan MK', async () => {
    const mhs = await seedMahasiswa('20269802', 'Fallback Kode', '2026');
    const mk = await seedMkKelas('501PPM4P', 'Praktik Pemesinan', 4);
    await seedNilai(mhs.id, mk.kelas.id, { huruf: 'A', indeks: '4.00' });

    const result = await LaporanNilaiSemesterService.getLaporan({ periodeId: '20261', programStudiId: prodiId });
    const kelompok = result.kelompok.find((k) => k.mataKuliah.some((m) => m.mataKuliahId === mk.mk.id));
    expect(kelompok?.semesterMk).toBe(5);
    expect(result.warnings.some((w) => w.tipe === 'SEMESTER_MK_TIDAK_DIKETAHUI')).toBe(false);
  });

  it('menandai periode yang belum dimulai', async () => {
    // Periode jauh di depan agar selalu "belum dimulai" tanpa bergantung
    // tanggal eksekusi test.
    const tahunDepan = new Date().getUTCFullYear() + 10;
    const periodeDepan = `${tahunDepan}1`;
    await db
      .insert(periodeAkademik)
      .values({ id: periodeDepan, nama: `Ganjil ${tahunDepan}/${tahunDepan + 1}`, aktif: false });
    const mhs = await seedMahasiswa('20269803', 'Periode Depan', '2026');
    const mk = await seedMkKelas('102RM2T', 'Statika', 2, periodeDepan);
    await seedNilai(mhs.id, mk.kelas.id, { huruf: 'A', indeks: '4.00' });

    const result = await LaporanNilaiSemesterService.getLaporan({ periodeId: periodeDepan, programStudiId: prodiId });
    expect(result.meta.periodeBelumDimulai).toBe(true);
    expect(result.meta.tahunAkademik).toBe(`${tahunDepan}/${tahunDepan + 1}`);
    expect(result.warnings.some((w) => w.tipe === 'PERIODE_BELUM_DIMULAI')).toBe(true);
  });
});
