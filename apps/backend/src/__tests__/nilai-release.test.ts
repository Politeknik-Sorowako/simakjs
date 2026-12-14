import { beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  komponenNilai,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
  subKomponenNilai,
} from '../models/schema';
import { KhsService } from '../services/khs.service';
import { LaporanNilaiSemesterService } from '../services/laporan-nilai-semester.service';
import { YudisiumService } from '../services/yudisium.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

const PERIODE = '20261';

let prodiId: number;
let kelasId: number;
let mataKuliahId: number;
let mhsAId: number;
let mhsBId: number;
let krsAId: number;
let krsBId: number;
let komponenId: number;
let subAId: number;
let subBId: number;
let adminToken = '';
let dosenToken = '';
let dosenLainToken = '';
let mhsToken = '';

async function seedDasar() {
  adminToken = await getAuthToken('admin-release@test.com', 'admin');
  dosenToken = await getAuthToken('dosen-release@test.com', 'dosen');
  dosenLainToken = await getAuthToken('dosen-lain-release@test.com', 'dosen');
  mhsToken = await getAuthToken('mhs-release@test.com', 'mahasiswa');

  await db.insert(periodeAkademik).values({ id: PERIODE, nama: 'Ganjil 2026/2027', aktif: true });

  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: 'TRPR', nama: 'Teknik Rekayasa Uji', jenjang: 'D4' })
    .returning();
  prodiId = prodi.id;

  await db.insert(konversiNilai).values([
    { programStudiId: null, nilaiHuruf: 'A', bobotIndeks: '4.00', nilaiMin: '85', nilaiMax: '100', predikat: 'A' },
    { programStudiId: null, nilaiHuruf: 'B', bobotIndeks: '3.00', nilaiMin: '75', nilaiMax: '84.99', predikat: 'B' },
    { programStudiId: null, nilaiHuruf: 'E', bobotIndeks: '0.00', nilaiMin: '0', nilaiMax: '74.99', predikat: 'E' },
  ]);

  const [dsnPengampu] = await db
    .insert(dosen)
    .values({ nip: 'NIP-REL-1', nama: 'Dosen Pengampu', email: 'dosen-release@test.com', programStudiId: prodiId })
    .returning();
  await db
    .insert(dosen)
    .values({ nip: 'NIP-REL-2', nama: 'Dosen Lain', email: 'dosen-lain-release@test.com', programStudiId: prodiId });

  const [mhsA] = await db
    .insert(mahasiswa)
    .values({
      nim: '22603001',
      nama: 'Mahasiswa A',
      email: 'mhsA@test.com',
      programStudiId: prodiId,
      status: 'aktif',
      namaIbuKandung: 'Ibu A',
      nik: '1111111111111111',
      jenisKelamin: 'L',
      tanggalLahir: '2003-01-01',
      angkatan: '2026',
    })
    .returning();
  const [mhsB] = await db
    .insert(mahasiswa)
    .values({
      nim: '22603002',
      nama: 'Mahasiswa B',
      email: 'mhsB@test.com',
      programStudiId: prodiId,
      status: 'aktif',
      namaIbuKandung: 'Ibu B',
      nik: '2222222222222222',
      jenisKelamin: 'P',
      tanggalLahir: '2003-02-02',
      angkatan: '2026',
    })
    .returning();
  mhsAId = mhsA.id;
  mhsBId = mhsB.id;

  const [mk] = await db
    .insert(mataKuliah)
    .values({ kode: 'REL101', nama: 'Mata Kuliah Rilis', sksTotal: 2, programStudiId: prodiId })
    .returning();
  mataKuliahId = mk.id;

  const [kelas] = await db
    .insert(kelasKuliah)
    .values({ mataKuliahId: mk.id, periodeId: PERIODE, namaKelas: '1A', isLocked: true })
    .returning();
  kelasId = kelas.id;

  await db.insert(dosenPengajarKelas).values({ dosenId: dsnPengampu.id, kelasKuliahId: kelasId });

  const [krsA] = await db
    .insert(krs)
    .values({
      mahasiswaId: mhsAId,
      kelasKuliahId: kelasId,
      nilaiAngka: '88.00',
      nilaiHuruf: 'A',
      nilaiIndeks: '4.00',
      isApproved: true,
      useInGpa: true,
    })
    .returning();
  const [krsB] = await db
    .insert(krs)
    .values({
      mahasiswaId: mhsBId,
      kelasKuliahId: kelasId,
      nilaiAngka: '70.00',
      nilaiHuruf: 'E',
      nilaiIndeks: '0.00',
      isApproved: true,
      useInGpa: true,
    })
    .returning();
  krsAId = krsA.id;
  krsBId = krsB.id;

  const [komponen] = await db
    .insert(komponenNilai)
    .values({ kelasKuliahId: kelasId, nama: 'Proyek', bobot: 100 })
    .returning();
  komponenId = komponen.id;
  const [subA] = await db
    .insert(subKomponenNilai)
    .values({ komponenNilaiId: komponenId, nama: 'Tahap A', bobot: 50, urutan: 1 })
    .returning();
  const [subB] = await db
    .insert(subKomponenNilai)
    .values({ komponenNilaiId: komponenId, nama: 'Tahap B', bobot: 50, urutan: 2 })
    .returning();
  subAId = subA.id;
  subBId = subB.id;
}

describe('Rilis nilai per mahasiswa (is_withheld)', () => {
  beforeEach(async () => {
    await clearDatabase();
    await seedDasar();
  });

  it('menyembunyikan nilai mahasiswa yang ditahan dari KHS, Transkrip, Rincian, Riwayat & Rekap', async () => {
    // Sebelum ditahan: nilai terlihat mahasiswa
    const khsBefore = await KhsService.getKhs(mhsAId, PERIODE, true);
    expect(khsBefore.krsList[0].isFinal).toBe(true);
    expect(Number(khsBefore.krsList[0].nilaiAngka)).toBe(88);
    expect(khsBefore.summary.ipk).toBe(4);

    await YudisiumService.setNilaiWithheld(kelasId, [krsAId], true);

    const khsAfter = await KhsService.getKhs(mhsAId, PERIODE, true);
    expect(khsAfter.krsList[0].isFinal).toBe(false);
    expect(khsAfter.krsList[0].nilaiAngka).toBeNull();
    expect(khsAfter.krsList[0].nilaiHuruf).toBeNull();
    expect(khsAfter.krsList[0].nilaiIndeks).toBeNull();
    expect(khsAfter.summary.ipSemester).toBe(0);
    expect(khsAfter.summary.ipk).toBe(0);

    const transkrip = await KhsService.getTranskrip(mhsAId, true);
    expect(transkrip.transkripList).toHaveLength(0);

    const rincian = await KhsService.getRincianKomponen(mhsAId, kelasId, true);
    expect(rincian.isReleased).toBe(false);
    expect(rincian.nilaiAngka).toBeNull();
    expect(rincian.komponen.every((k) => k.nilai === null)).toBe(true);

    const riwayat = await KhsService.getRiwayatNilaiMk(mataKuliahId, mhsAId, true);
    expect(riwayat.attempts[0].nilaiHuruf).toBeNull();
    expect(riwayat.attempts[0].isWithheld).toBe(true);

    const rekap = await KhsService.getRekapNilai(mhsAId, PERIODE, true);
    expect(rekap.mataKuliah[0].nilaiHuruf).toBeNull();
    expect(rekap.summary.totalSks).toBe(0);

    // Mahasiswa lain tidak terpengaruh
    const khsB = await KhsService.getKhs(mhsBId, PERIODE, true);
    expect(khsB.krsList[0].isFinal).toBe(true);
    expect(Number(khsB.krsList[0].nilaiAngka)).toBe(70);

    // Staf tetap melihat nilai lengkap
    const khsStaff = await KhsService.getKhs(mhsAId, PERIODE, false);
    expect(Number(khsStaff.krsList[0].nilaiAngka)).toBe(88);
  });

  it('laporan semester memperlakukan mahasiswa ditahan sebagai belum dirilis', async () => {
    await YudisiumService.setNilaiWithheld(kelasId, [krsAId], true);

    const laporan = await LaporanNilaiSemesterService.getLaporan({
      periodeId: PERIODE,
      programStudiId: prodiId,
      hanyaDirilis: true,
    });
    expect(laporan.warnings.some((w) => w.tipe === 'NILAI_BELUM_DIRILIS')).toBe(true);

    const detail = await LaporanNilaiSemesterService.getDetailMk({
      periodeId: PERIODE,
      programStudiIds: [prodiId],
      mataKuliahId,
      hanyaDirilis: true,
    });
    expect(detail.mahasiswa.find((m) => m.nim === '22603001')).toBeUndefined();
    expect(detail.mahasiswa.find((m) => m.nim === '22603002')).toBeDefined();

    // Tanpa filter hanyaDirilis, mahasiswa ditahan muncul dengan isReleased=false
    const detailSemua = await LaporanNilaiSemesterService.getDetailMk({
      periodeId: PERIODE,
      programStudiIds: [prodiId],
      mataKuliahId,
      hanyaDirilis: false,
    });
    expect(detailSemua.mahasiswa.find((m) => m.nim === '22603001')?.isReleased).toBe(false);
  });

  it('endpoint withhold: admin & dosen pengampu boleh, dosen non-pengampu & mahasiswa ditolak', async () => {
    const call = (token: string, krsIds: number[] = [krsAId], withheld = true) =>
      app.handle(
        new Request(`http://localhost/yudisium/kelas/${kelasId}/withhold`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ krsIds, withheld }),
        }),
      );

    const forbiddenMhs = await call(mhsToken);
    expect(forbiddenMhs.status).toBe(403);

    const forbiddenOther = await call(dosenLainToken);
    expect(forbiddenOther.status).toBe(403);

    const okDosen = await call(dosenToken, [krsAId], true);
    expect(okDosen.status).toBe(200);
    const bodyDosen = (await okDosen.json()) as { updatedCount: number; withheld: boolean };
    expect(bodyDosen.updatedCount).toBe(1);
    expect(bodyDosen.withheld).toBe(true);

    // Respons daftar nilai harus menyertakan isWithheld agar UI mengaktifkan edit baris ditahan.
    const nilaiRes = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasId}/nilai`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(nilaiRes.status).toBe(200);
    const nilaiList = (await nilaiRes.json()) as Array<{ krsId: number; isWithheld?: boolean }>;
    expect(nilaiList.find((n) => n.krsId === krsAId)?.isWithheld).toBe(true);
    expect(nilaiList.find((n) => n.krsId === krsBId)?.isWithheld).toBe(false);

    const okAdmin = await call(adminToken, [krsAId, krsBId], false);
    expect(okAdmin.status).toBe(200);
    const bodyAdmin = (await okAdmin.json()) as { updatedCount: number };
    expect(bodyAdmin.updatedCount).toBe(2);

    const rows = await db.select().from(krs).where(eq(krs.kelasKuliahId, kelasId));
    expect(rows.every((row) => row.isWithheld === false)).toBe(true);
  });

  it('mengizinkan edit nilai hanya untuk KRS yang ditahan saat kelas terkunci', async () => {
    await YudisiumService.setNilaiWithheld(kelasId, [krsAId], true);

    // KRS A ditahan → boleh simpan nilai sub
    const saved = await YudisiumService.saveNilaiSub(kelasId, [
      { krsId: krsAId, subNilaiList: [{ subKomponenNilaiId: subAId, nilai: 80 }] },
    ]);
    expect(saved).toBeDefined();

    // KRS B tidak ditahan → ditolak saat kelas terkunci
    await expect(
      YudisiumService.saveNilaiSub(kelasId, [
        { krsId: krsBId, subNilaiList: [{ subKomponenNilaiId: subAId, nilai: 90 }] },
      ]),
    ).rejects.toThrow(/dikunci/i);

    // Payload campuran (ada KRS tidak ditahan) → ditolak
    await expect(
      YudisiumService.saveNilaiMahasiswa(kelasId, [
        { krsId: krsAId, nilaiKomponenList: [{ komponenNilaiId: komponenId, nilai: 85 }] },
        { krsId: krsBId, nilaiKomponenList: [{ komponenNilaiId: komponenId, nilai: 85 }] },
      ]),
    ).rejects.toThrow(/dikunci/i);

    // Definisi komponen tetap terkunci walau ada KRS ditahan
    await expect(
      YudisiumService.saveKomponen(kelasId, [{ id: komponenId, nama: 'Proyek', bobot: 100 }]),
    ).rejects.toThrow(/dikunci/i);

    // Status awal KRS terverifikasi tetap ada
    const [row] = await db
      .select()
      .from(krs)
      .where(and(eq(krs.id, krsAId), eq(krs.kelasKuliahId, kelasId)));
    expect(row.isWithheld).toBe(true);
  });
});
