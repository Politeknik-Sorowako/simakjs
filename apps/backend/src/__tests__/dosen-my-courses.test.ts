import { beforeEach, describe, expect, it } from 'bun:test';
import { app } from '../app';
import {
  bap,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mataKuliah,
  periodeAkademik,
  programStudi,
  rencanaEvaluasi,
  rombelPraktikum,
  rps,
  rpsTopik,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('GET /dosen-pengajar/my-courses (Lintas Prodi & Lintas Periode + Katalog RPS)', () => {
  let adminToken: string;
  let dosenAToken: string;
  let dosenBToken: string;
  let dosenUnlinkedToken: string;
  let mhsToken: string;

  let dosenAId: number;
  let dosenBId: number;
  let prodiTrplId: number;
  let prodiMesinId: number;
  let prodiListrikId: number;

  let mkWebId: number;
  let mkOtomasiId: number;
  let mkPlcId: number;
  let mkMekatronikaId: number;
  let kelasPlcId: number;

  beforeEach(async () => {
    await clearDatabase();

    adminToken = await getAuthToken('admin-mycourses@test.com', 'admin');
    dosenAToken = await getAuthToken('dosenA-mycourses@test.com', 'dosen');
    dosenBToken = await getAuthToken('dosenB-mycourses@test.com', 'dosen');
    dosenUnlinkedToken = await getAuthToken('dosen-nolink-mycourses@test.com', 'dosen');
    mhsToken = await getAuthToken('mhs-mycourses@test.com', 'mahasiswa');

    const [prodiTrpl, prodiMesin, prodiListrik] = await db
      .insert(programStudi)
      .values([
        { kode: 'TRPL-MC', nama: 'Teknologi Rekayasa Perangkat Lunak', jenjang: 'D4' },
        { kode: 'TMES-MC', nama: 'Teknik Perawatan Mesin', jenjang: 'D3' },
        { kode: 'TLIS-MC', nama: 'Teknik Listrik Industri', jenjang: 'D3' },
      ])
      .returning();

    prodiTrplId = prodiTrpl.id;
    prodiMesinId = prodiMesin.id;
    prodiListrikId = prodiListrik.id;

    await db.insert(periodeAkademik).values([
      { id: '20241', nama: '2024/2025 Ganjil', aktif: false },
      { id: '20242', nama: '2024/2025 Genap', aktif: false },
      { id: '20251', nama: '2025/2026 Ganjil', aktif: true },
    ]);

    const [mkWeb, mkOtomasi, mkPlc, mkMekatronika] = await db
      .insert(mataKuliah)
      .values([
        {
          programStudiId: prodiTrplId,
          kode: 'TRPL-304',
          nama: 'Pemrograman Web Lanjut',
          sksTotal: 3,
          sksTatapMuka: 1,
          sksPraktek: 2,
        },
        {
          programStudiId: prodiMesinId,
          kode: 'TMES-108',
          nama: 'Otomasi Industri Mesin',
          sksTotal: 3,
          sksTatapMuka: 1,
          sksPraktek: 2,
        },
        {
          programStudiId: prodiListrikId,
          kode: 'TLIS-205',
          nama: 'Sistem Kendali PLC',
          sksTotal: 3,
          sksTatapMuka: 1,
          sksPraktek: 2,
        },
        {
          programStudiId: prodiMesinId,
          kode: 'TMES-210',
          nama: 'Mekatronika & Sensor',
          sksTotal: 3,
          sksTatapMuka: 2,
          sksPraktek: 1,
        },
      ])
      .returning();

    mkWebId = mkWeb.id;
    mkOtomasiId = mkOtomasi.id;
    mkPlcId = mkPlc.id;
    mkMekatronikaId = mkMekatronika.id;

    const [dA, dB] = await db
      .insert(dosen)
      .values([
        {
          nip: '198801012015011001',
          nama: 'Dr. Budi Pengampu',
          email: 'dosenA-mycourses@test.com',
          programStudiId: prodiTrplId, // Homebase TRPL
        },
        {
          nip: '198902022016011002',
          nama: 'Ir. Hendra Mesin',
          email: 'dosenB-mycourses@test.com',
          programStudiId: prodiMesinId,
        },
      ])
      .returning();

    dosenAId = dA.id;
    dosenBId = dB.id;

    // Kelas Kuliah lintas periode & prodi:
    // 1. Web Lanjut (TRPL) di 20241 & 20251 -> Dosen A (pengajar)
    // 2. Otomasi Industri (Mesin, lintas prodi) di 20251 -> Dosen A (pengajar)
    // 3. Sistem Kendali PLC (Listrik, lintas prodi) di 20242 -> Dosen B pengajar kelas, Dosen A instruktur praktikum rombel
    // 4. Mekatronika (Mesin) di 20251 -> Murni Dosen B (bukan ampuan Dosen A)
    const [kWeb241, kWeb251, kOto251, kPlc242, kMeka251] = await db
      .insert(kelasKuliah)
      .values([
        { mataKuliahId: mkWebId, periodeId: '20241', namaKelas: '3A' },
        { mataKuliahId: mkWebId, periodeId: '20251', namaKelas: '3A' },
        { mataKuliahId: mkOtomasiId, periodeId: '20251', namaKelas: '2A' },
        { mataKuliahId: mkPlcId, periodeId: '20242', namaKelas: '2B' },
        { mataKuliahId: mkMekatronikaId, periodeId: '20251', namaKelas: '2C' },
      ])
      .returning();
    kelasPlcId = kPlc242.id;

    await db.insert(dosenPengajarKelas).values([
      { dosenId: dosenAId, kelasKuliahId: kWeb241.id, sksBebanMengajar: 3 },
      { dosenId: dosenAId, kelasKuliahId: kWeb251.id, sksBebanMengajar: 3 },
      { dosenId: dosenAId, kelasKuliahId: kOto251.id, sksBebanMengajar: 3 },
      { dosenId: dosenBId, kelasKuliahId: kPlc242.id, sksBebanMengajar: 3 },
      { dosenId: dosenBId, kelasKuliahId: kMeka251.id, sksBebanMengajar: 3 },
    ]);

    // Dosen A juga ditugaskan sebagai instruktur rombel praktikum pada kelas PLC (Prodi Listrik, 20242)
    await db.insert(rombelPraktikum).values({
      kelasKuliahId: kPlc242.id,
      namaGroup: 'Lab PLC Grup 1',
      instrukturId: dosenAId,
    });

    // Seed RPS & Topik untuk Web 20251, PLC 20242, dan Mekatronika 20251 (Otomasi 20251 sengaja belum ada RPS)
    const [rpsWeb251, rpsPlc242, rpsMeka251] = await db
      .insert(rps)
      .values([
        {
          mataKuliahId: mkWebId,
          periodeId: '20251',
          deskripsi: 'Arsitektur API TypeScript & Drizzle ORM',
          cplProdi: 'CPL-04',
        },
        {
          mataKuliahId: mkPlcId,
          periodeId: '20242',
          deskripsi: 'Pemrograman Ladder Diagram & SCADA Modbus',
          cplProdi: 'CPL-06',
        },
        {
          mataKuliahId: mkMekatronikaId,
          periodeId: '20251',
          deskripsi: 'Transduser jembatan Wheatstone & aktuator',
          cplProdi: 'CPL-05',
        },
      ])
      .returning();

    await db.insert(rpsTopik).values([
      {
        rpsId: rpsWeb251.id,
        pertemuanKe: 1,
        topik: 'Kontrak Kuliah & Bun Monorepo',
        subTopik: 'Setup workspace apps/backend dan apps/frontend',
        metode: 'Ceramah',
      },
      {
        rpsId: rpsWeb251.id,
        pertemuanKe: 2,
        topik: 'Drizzle ORM & Migrasi Idempotent',
        subTopik: 'Pencegahan N+1 query dengan batch inArray',
        metode: 'Praktikum',
      },
      {
        rpsId: rpsPlc242.id,
        pertemuanKe: 1,
        topik: 'Wiring I/O PLC & Interlock Motor 3 Fasa',
        subTopik: 'Standar keselamatan panel K3',
        metode: 'Bengkel',
      },
      {
        rpsId: rpsMeka251.id,
        pertemuanKe: 1,
        topik: 'Kalibrasi Sensor Proximity Induktif',
        subTopik: 'Pengujian lini perakitan otomatis',
        metode: 'Demo Lab',
      },
    ]);

    await db.insert(rencanaEvaluasi).values([
      { mataKuliahId: mkWebId, namaEvaluasi: 'Proyek API', bobotEvaluasi: '50' },
      { mataKuliahId: mkWebId, namaEvaluasi: 'UTS CBT', bobotEvaluasi: '50' },
    ]);

    // Seed BAP pada kelas Web 20251
    await db.insert(bap).values({
      kelasKuliahId: kWeb251.id,
      tanggal: '2025-09-02',
      pertemuanKe: 1,
      tema: 'Monorepo Setup',
      materi: 'Pengenalan struktur SIMAK Vokasi',
      durasiMenit: 100,
      dosenId: dosenAId,
    });
  });

  it('mengembalikan seluruh MK yang diampu dosen lintas prodi & lintas periode (pengajar teori + instruktur praktikum)', async () => {
    const res = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses', {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();

    // Dosen A punya 4 kombinasi (MK, Periode): Web 20251, Otomasi 20251, PLC 20242 (via rombel), Web 20241
    expect(body.summary.totalMyCourses).toBe(4);
    expect(body.summary.uniqueProdiCount).toBe(3); // TRPL, Mesin, Listrik
    expect(body.summary.uniquePeriodeCount).toBe(3); // 20241, 20242, 20251
    expect(body.summary.myRpsReadyCount).toBe(2); // Web 20251 & PLC 20242
    expect(body.items).toHaveLength(4);

    // Pastikan Mekatronika milik Dosen B TIDAK bocor pada scope=mine
    expect(body.items.some((it: { mataKuliahId: number }) => it.mataKuliahId === mkMekatronikaId)).toBe(false);

    // Cek item Web 20251 (homebase -> isCrossProdi: false)
    const web251 = body.items.find((it: { key: string }) => it.key === `${mkWebId}:20251`);
    expect(web251).toBeDefined();
    expect(web251.isTeaching).toBe(true);
    expect(web251.canEditRps).toBe(true);
    expect(web251.isCrossProdi).toBe(false);
    expect(web251.rpsSummary.topikCount).toBe(2);
    expect(web251.rpsSummary.evaluasiCount).toBe(2);
    expect(web251.kelasList[0].bapCount).toBe(1);

    // Cek item Otomasi 20251 (lintas prodi Mesin -> isCrossProdi: true, RPS kosong)
    const oto251 = body.items.find((it: { key: string }) => it.key === `${mkOtomasiId}:20251`);
    expect(oto251).toBeDefined();
    expect(oto251.isCrossProdi).toBe(true);
    expect(oto251.rpsSummary.rpsId).toBeNull();

    // Cek item PLC 20242 (diampu via rombelPraktikum.instrukturId -> peran instruktur_praktikum)
    const plc242 = body.items.find((it: { key: string }) => it.key === `${mkPlcId}:20242`);
    expect(plc242).toBeDefined();
    expect(plc242.isTeaching).toBe(true);
    expect(plc242.isCrossProdi).toBe(true);
    expect(plc242.kelasList[0].peran).toBe('instruktur_praktikum');
  });

  it('instruktur rombel praktikum juga lolos canEdit=true di GET /rps dan boleh membaca BAP kelas terkait', async () => {
    const rpsRes = await app.handle(
      new Request(`http://localhost/rps?mataKuliahId=${mkPlcId}&periodeId=20242`, {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    expect(rpsRes.status).toBe(200);
    const rpsBody = await rpsRes.json();
    expect(rpsBody.canEdit).toBe(true);

    const bapRes = await app.handle(
      new Request(`http://localhost/bap/kelas/${kelasPlcId}`, {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    expect(bapRes.status).toBe(200);
  });

  it('mendukung filter periodeId, programStudiId, rpsFilter, dan pencarian kata kunci di dalam topik/sub-topik RPS', async () => {
    // Filter hanya yang belum ada RPS
    const emptyRes = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses?rpsFilter=empty', {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    const emptyBody = await emptyRes.json();
    expect(emptyBody.items).toHaveLength(2); // Otomasi 20251 & Web 20241

    // Cari berdasarkan kata kunci di dalam subTopik RPS ("inArray")
    const searchRes = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses?search=inArray', {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    const searchBody = await searchRes.json();
    expect(searchBody.items).toHaveLength(1);
    expect(searchBody.items[0].key).toBe(`${mkWebId}:20251`);

    // Filter lintas prodi spesifik (Prodi Listrik) & periode 20242
    const filterRes = await app.handle(
      new Request(`http://localhost/dosen-pengajar/my-courses?programStudiId=${prodiListrikId}&periodeId=20242`, {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    const filterBody = await filterRes.json();
    expect(filterBody.items).toHaveLength(1);
    expect(filterBody.items[0].mataKuliahId).toBe(mkPlcId);
  });

  it('scope=catalog menyertakan katalog RPS dosen lain dengan isTeaching=false dan canEditRps=false', async () => {
    const res = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses?scope=catalog', {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(5);

    const meka = body.items.find((it: { mataKuliahId: number }) => it.mataKuliahId === mkMekatronikaId);
    expect(meka).toBeDefined();
    expect(meka.isTeaching).toBe(false);
    expect(meka.canEditRps).toBe(false);
    expect(meka.pengampuNames).toContain('Ir. Hendra Mesin');
    expect(meka.rpsSummary.topikCount).toBe(1);
  });

  it('mencegah IDOR: Dosen A tidak dapat mengintip portofolio pribadi Dosen B via ?dosenId=, sedangkan Admin bisa', async () => {
    const idorRes = await app.handle(
      new Request(`http://localhost/dosen-pengajar/my-courses?dosenId=${dosenBId}`, {
        headers: { Authorization: `Bearer ${dosenAToken}` },
      }),
    );
    expect(idorRes.status).toBe(200);
    const idorBody = await idorRes.json();
    // Tetap dikunci ke 4 MK milik Dosen A, bukan 2 MK milik Dosen B
    expect(idorBody.items).toHaveLength(4);
    expect(idorBody.items.some((it: { mataKuliahId: number }) => it.mataKuliahId === mkMekatronikaId)).toBe(false);

    // Admin boleh menginspeksi dosenId=dosenBId
    const adminRes = await app.handle(
      new Request(`http://localhost/dosen-pengajar/my-courses?dosenId=${dosenBId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(adminRes.status).toBe(200);
    const adminBody = await adminRes.json();
    expect(adminBody.items).toHaveLength(2); // PLC 20242 & Mekatronika 20251

    // Dosen tanpa tautan profil mengembalikan list kosong pada scope=mine
    const unlinkedRes = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses', {
        headers: { Authorization: `Bearer ${dosenUnlinkedToken}` },
      }),
    );
    expect(unlinkedRes.status).toBe(200);
    const unlinkedBody = await unlinkedRes.json();
    expect(unlinkedBody.items).toHaveLength(0);
    expect(unlinkedBody.summary.totalMyCourses).toBe(0);

    // Mahasiswa ditolak 403
    const mhsRes = await app.handle(
      new Request('http://localhost/dosen-pengajar/my-courses', {
        headers: { Authorization: `Bearer ${mhsToken}` },
      }),
    );
    expect(mhsRes.status).toBe(403);

    // Role prodi murni (tanpa role dosen/admin) boleh inspeksi dosenId namun canEditRps tetap false (selaras canEditMkScope)
    const prodiOnlyToken = await getAuthToken('prodi-only-mycourses@test.com', 'prodi');
    const prodiRes = await app.handle(
      new Request(`http://localhost/dosen-pengajar/my-courses?dosenId=${dosenAId}`, {
        headers: { Authorization: `Bearer ${prodiOnlyToken}` },
      }),
    );
    expect(prodiRes.status).toBe(200);
    const prodiBody = await prodiRes.json();
    expect(prodiBody.items).toHaveLength(4);
    expect(prodiBody.items.every((it: { canEditRps: boolean }) => it.canEditRps === false)).toBe(true);
  });
});
