import { beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { app } from '../app';
import {
  kelasKuliah,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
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
    const body = (await res.json()) as { summary: { totalMahasiswa: number }; tingkat: unknown[] };
    expect(body.summary.totalMahasiswa).toBe(1);
    expect(body.tingkat).toHaveLength(1);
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

    expect(result.tingkat).toHaveLength(1);
    const mahasiswaData = result.tingkat[0].mahasiswa[0];
    // (4*3 + 3*2) / 5 = 3.6
    expect(mahasiswaData.sksSemester).toBe(5);
    expect(mahasiswaData.ips).toBe(3.6);
    expect(mahasiswaData.ipk).toBe(3.6);
    expect(mahasiswaData.statusSemester).toBe('LULUS');
    expect(mahasiswaData.kelas).toBe('1D');
    expect(result.tingkat[0].mataKuliah).toHaveLength(2);
    expect(result.tingkat[0].mataKuliah[0].sks).toBeGreaterThan(0);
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

    const data = result.tingkat[0].mahasiswa[0];
    expect(data.sksSemester).toBe(3);
    expect(data.ips).toBe(2);
    expect(result.tingkat[0].mataKuliah).toHaveLength(1);
    expect(result.warnings.some((w) => w.tipe === 'KRS_GANDA')).toBe(true);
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

    const byNim = new Map(result.tingkat[0].mahasiswa.map((m) => [m.nim, m]));
    expect(byNim.get('22602003')?.statusSemester).toBe('BELUM_LENGKAP');
    expect(byNim.get('22602003')?.jumlahMkNilaiKosong).toBe(1);
    expect(byNim.get('22602004')?.statusSemester).toBe('TUNDA');
    expect(byNim.get('22602004')?.jumlahMkGagal).toBe(1);
    expect(result.summary.jumlahBelumLengkap).toBe(1);
    expect(result.summary.jumlahTunda).toBe(1);
    expect(result.warnings.some((w) => w.tipe === 'NILAI_KOSONG')).toBe(true);
  });

  it('menampilkan mahasiswa tanpa KRS saat includeTanpaKrs = true', async () => {
    const mhs = await seedMahasiswa('22602009', 'Tanpa KRS', '2026');
    expect(mhs.id).toBeGreaterThan(0);

    const tanpa = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });
    expect(tanpa.tingkat).toHaveLength(0);

    const dengan = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
      includeTanpaKrs: true,
    });
    expect(dengan.summary.totalMahasiswa).toBe(1);
    expect(dengan.tingkat[0].mahasiswa[0].statusSemester).toBe('TANPA_KRS');
    expect(dengan.warnings.some((w) => w.tipe === 'TANPA_KRS')).toBe(true);
  });

  it('mengelompokkan mahasiswa berbeda angkatan ke tingkat berbeda', async () => {
    const mhs2026 = await seedMahasiswa('22602010', 'Angkatan 2026', '2026');
    const mhs2025 = await seedMahasiswa('22502010', 'Angkatan 2025', '2025');
    const mk1 = await seedMkKelas('101PF1T', 'BHI 1', 3);

    await seedNilai(mhs2026.id, mk1.kelas.id, { huruf: 'A', indeks: '4.00' });
    await seedNilai(mhs2025.id, mk1.kelas.id, { huruf: 'B', indeks: '3.00' });

    const result = await LaporanNilaiSemesterService.getLaporan({
      periodeId: '20261',
      programStudiId: prodiId,
    });

    expect(result.tingkat).toHaveLength(2);
    expect(result.tingkat[0].tingkat).toBe(1);
    expect(result.tingkat[1].tingkat).toBe(2);
    expect(result.summary.totalMahasiswa).toBe(2);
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

    const barisLaporan = laporan.tingkat[0].mahasiswa.find((m) => m.nim === '22602077');
    const barisKhs = khs.data.find((d) => d.nim === '22602077');

    expect(barisLaporan).toBeDefined();
    expect(barisKhs).toBeDefined();
    expect(barisLaporan?.sksSemester).toBe(barisKhs?.sksSemester);
    expect(barisLaporan?.ips).toBe(barisKhs?.ips);
    // (4.00 × 3) / (3 + 2) = 2.40, bukan 4.00 (hanya MK bernilai).
    expect(barisLaporan?.sksSemester).toBe(5);
    expect(barisLaporan?.ips).toBe(2.4);
    expect(barisLaporan?.jumlahMkNilai).toBe(1);
  });

  it('menolak periode yang tidak ada', async () => {
    await expect(
      LaporanNilaiSemesterService.getLaporan({ periodeId: '99991', programStudiId: prodiId }),
    ).rejects.toThrow('Periode akademik tidak ditemukan.');
  });
});
