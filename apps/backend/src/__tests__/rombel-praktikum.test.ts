import { beforeEach, describe, expect, it } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../app';
import {
  bap,
  bapPraktikum,
  dosen,
  kelasKuliah,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  presensi,
  presensiPraktikum,
  programStudi,
  rombelPraktikum,
  rombelPraktikumMahasiswa,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Rombel Praktikum & BAP Praktikum API', () => {
  let adminToken: string;
  let dosenToken: string;
  let mhsToken: string;

  let prodiId: number;
  let dosenId: number;
  let mhsId: number;
  let matkulId: number;
  let kelasId: number;
  const periodeId = '20231';

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin@test.com', 'admin');
    dosenToken = await getAuthToken('dosen@test.com', 'dosen');
    mhsToken = await getAuthToken('mhs@test.com', 'mahasiswa');

    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: 'TI', nama: 'Teknik Informatika', jenjang: 'D4' })
      .returning();
    prodiId = prodi.id;

    const [dsn] = await db
      .insert(dosen)
      .values({ nip: '199001012020011001', nama: 'Instruktur Test', email: 'dosen@test.com', programStudiId: prodiId })
      .returning();
    dosenId = dsn.id;

    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20200001',
        nama: 'Mahasiswa Praktikum',
        email: 'mhs@test.com',
        programStudiId: prodiId,
        status: 'aktif',
        namaIbuKandung: 'Ibu Test',
        nik: '1234567890123456',
        jenisKelamin: 'L',
        tanggalLahir: '2000-01-01',
      })
      .returning();
    mhsId = mhs.id;

    await db.insert(periodeAkademik).values({ id: periodeId, nama: 'Ganjil 2023/2024', aktif: true });

    const [matkul] = await db
      .insert(mataKuliah)
      .values({ kode: 'MKP01', nama: 'Praktikum Jaringan Komputer', sksTotal: 2, programStudiId: prodiId })
      .returning();
    matkulId = matkul.id;

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: matkulId, periodeId: periodeId, namaKelas: 'P1' })
      .returning();
    kelasId = kelas.id;
  });

  it('harus sukses membuat rombel praktikum, plot anggota, dan mencatat BAP praktikum', async () => {
    // 1. Buat rombel praktikum
    const rombelRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({
          kelasKuliahId: kelasId,
          namaGroup: 'Kelompok A1',
          instrukturId: dosenId,
          keterangan: 'Kelompok Pagi',
        }),
      }),
    );
    expect(rombelRes.status).toBe(200);
    const rombel = await rombelRes.json();
    expect(rombel.id).toBeDefined();

    // 2. Assign Mahasiswa ke Rombel
    const assignRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/mahasiswa`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({
          mahasiswaIds: [mhsId],
        }),
      }),
    );
    expect(assignRes.status).toBe(200);

    // 3. Buat BAP Praktikum
    const bapPrakRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/bap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({
          rombelPraktikumId: rombel.id,
          tanggal: '2026-04-10',
          sesiKe: 1,
          materi: 'Crimping UTP Cable & Testing',
          durasiMenit: 120,
          instrukturId: dosenId,
        }),
      }),
    );
    expect(bapPrakRes.status).toBe(200);
    const bapPrak = await bapPrakRes.json();

    // 4. Save Presensi Bulk Praktikum
    const presPrakRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/presensi', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({
          bapPraktikumId: bapPrak.id,
          presensiList: [
            {
              mahasiswaId: mhsId,
              status: 'hadir',
            },
          ],
        }),
      }),
    );
    expect(presPrakRes.status).toBe(200);
  });

  it('harus menghapus rombel beserta data terkait (cascade) oleh admin', async () => {
    // Buat rombel + anggota + BAP praktikum + presensi
    const createRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          kelasKuliahId: kelasId,
          namaGroup: 'Kelompok Hapus',
          instrukturId: dosenId,
        }),
      }),
    );
    expect(createRes.status).toBe(200);
    const rombel = await createRes.json();
    expect(rombel.id).toBeDefined();

    await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/mahasiswa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ mahasiswaIds: [mhsId] }),
      }),
    );

    const bapPrakRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/bap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          rombelPraktikumId: rombel.id,
          tanggal: '2026-04-11',
          sesiKe: 1,
          materi: 'Troubleshooting Jaringan',
          durasiMenit: 120,
          instrukturId: dosenId,
        }),
      }),
    );
    expect(bapPrakRes.status).toBe(200);
    const bapPrak = await bapPrakRes.json();

    await app.handle(
      new Request('http://localhost/rombel-praktikum/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          bapPraktikumId: bapPrak.id,
          presensiList: [{ mahasiswaId: mhsId, status: 'hadir' }],
        }),
      }),
    );

    // Hapus rombel
    const deleteRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(deleteRes.status).toBe(200);

    // Rombel hilang dari daftar
    const getRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/kelas/${kelasId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    const list = await getRes.json();
    expect(list.find((r: { id: number }) => r.id === rombel.id)).toBeUndefined();

    // Cascade: anggota, BAP, dan presensi praktikum ikut terhapus
    const members = await db
      .select()
      .from(rombelPraktikumMahasiswa)
      .where(eq(rombelPraktikumMahasiswa.rombelPraktikumId, rombel.id));
    expect(members).toHaveLength(0);

    const baps = await db.select().from(bapPraktikum).where(eq(bapPraktikum.rombelPraktikumId, rombel.id));
    expect(baps).toHaveLength(0);

    const presensis = await db.select().from(presensiPraktikum).where(eq(presensiPraktikum.bapPraktikumId, bapPrak.id));
    expect(presensis).toHaveLength(0);

    const direct = await db.select().from(rombelPraktikum).where(eq(rombelPraktikum.id, rombel.id));
    expect(direct).toHaveLength(0);
  });

  it('harus mengizinkan dosen pengampu (instruktur rombel) menghapus rombel', async () => {
    const createRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
        body: JSON.stringify({ kelasKuliahId: kelasId, namaGroup: 'Kelompok Dosen Pengampu', instrukturId: dosenId }),
      }),
    );
    expect(createRes.status).toBe(200);
    const rombel = await createRes.json();

    const deleteRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(deleteRes.status).toBe(200);

    const stillExists = await db.select().from(rombelPraktikum).where(eq(rombelPraktikum.id, rombel.id));
    expect(stillExists).toHaveLength(0);
  });

  it('harus menolak hapus rombel oleh dosen yang bukan pengampu (403)', async () => {
    const createRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ kelasKuliahId: kelasId, namaGroup: 'Kelompok Dosen Lain' }),
      }),
    );
    expect(createRes.status).toBe(200);
    const rombel = await createRes.json();

    const deleteRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(deleteRes.status).toBe(403);

    const stillExists = await db.select().from(rombelPraktikum).where(eq(rombelPraktikum.id, rombel.id));
    expect(stillExists).toHaveLength(1);
  });

  it('harus menginisialisasi presensi default 100% hadir saat create BAP (single & multi-sesi)', async () => {
    const createRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ kelasKuliahId: kelasId, namaGroup: 'Kelompok Auto Hadir', instrukturId: dosenId }),
      }),
    );
    expect(createRes.status).toBe(200);
    const rombel = await createRes.json();

    await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/mahasiswa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ mahasiswaIds: [mhsId] }),
      }),
    );

    const singleRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/bap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          rombelPraktikumId: rombel.id,
          tanggal: '2026-04-10',
          sesiKe: 1,
          materi: 'Sesi 1 Auto',
          durasiMenit: 100,
        }),
      }),
    );
    expect(singleRes.status).toBe(200);

    const multiRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/bap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          rombelPraktikumId: rombel.id,
          tanggal: '2026-04-11',
          sesiKe: 2,
          sesiIds: [2, 3],
          materi: 'Sesi 2-3 Auto',
          durasiMenit: 100,
        }),
      }),
    );
    expect(multiRes.status).toBe(200);

    const listRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/bap`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(listRes.status).toBe(200);
    const baps = (await listRes.json()) as Array<{
      id: number;
      sesiKe: number;
      presensiList?: Array<{ mahasiswaId: number; status: string; durasiMangkir: number }>;
    }>;
    expect(baps).toHaveLength(3);
    expect(baps.map((b) => b.sesiKe)).toEqual([1, 2, 3]);
    for (const item of baps) {
      expect(item.presensiList).toHaveLength(1);
      expect(item.presensiList?.[0]).toMatchObject({
        mahasiswaId: mhsId,
        status: 'hadir',
        durasiMangkir: 0,
      });
    }
  });

  it('harus mendukung operasi massal generate-presensi-bulk, sync-presensi-bulk, dan delete-bap-bulk', async () => {
    const createRes = await app.handle(
      new Request('http://localhost/rombel-praktikum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ kelasKuliahId: kelasId, namaGroup: 'Kelompok Bulk Ops', instrukturId: dosenId }),
      }),
    );
    const rombel = await createRes.json();

    await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/mahasiswa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ mahasiswaIds: [mhsId] }),
      }),
    );

    const [b1, b2, b3] = await db
      .insert(bapPraktikum)
      .values([
        { rombelPraktikumId: rombel.id, tanggal: '2026-04-12', sesiKe: 1, materi: 'Sesi 1', durasiMenit: 100 },
        { rombelPraktikumId: rombel.id, tanggal: '2026-04-12', sesiKe: 2, materi: 'Sesi 2', durasiMenit: 100 },
        { rombelPraktikumId: rombel.id, tanggal: '2026-04-13', sesiKe: 3, materi: 'Sesi 3', durasiMenit: 100 },
      ])
      .returning();

    const genRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/generate-presensi-bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ bapPraktikumIds: [b1.id, b2.id] }),
      }),
    );
    expect(genRes.status).toBe(200);
    const genBody = await genRes.json();
    expect(genBody).toMatchObject({ success: true, sessionCount: 2, initializedCount: 2 });

    const syncRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/sync-presensi-bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ bapPraktikumIds: [b1.id, b2.id, b3.id] }),
      }),
    );
    expect(syncRes.status).toBe(200);
    const syncBody = await syncRes.json();
    expect(syncBody).toMatchObject({ success: true, sessionCount: 3, totalSyncedCount: 3 });

    // Tanggal yang sama (2026-04-12) tidak boleh membuat duplikat BAP induk
    const teoriBaps = await db.select().from(bap).where(eq(bap.kelasKuliahId, kelasId));
    expect(teoriBaps).toHaveLength(2);
    const syncedTeoriPresensi = await db
      .select()
      .from(presensi)
      .where(
        inArray(
          presensi.bapId,
          teoriBaps.map((t) => t.id),
        ),
      );
    expect(syncedTeoriPresensi).toHaveLength(2);
    expect(syncedTeoriPresensi.every((p) => p.status === 'hadir')).toBe(true);

    const delRes = await app.handle(
      new Request(`http://localhost/rombel-praktikum/${rombel.id}/delete-bap-bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ bapPraktikumIds: [b1.id, b2.id] }),
      }),
    );
    expect(delRes.status).toBe(200);
    const delBody = await delRes.json();
    expect(delBody).toMatchObject({ success: true, deletedCount: 2 });

    const remainingBaps = await db.select().from(bapPraktikum).where(eq(bapPraktikum.rombelPraktikumId, rombel.id));
    expect(remainingBaps).toHaveLength(1);
    expect(remainingBaps[0].id).toBe(b3.id);
  });
});
