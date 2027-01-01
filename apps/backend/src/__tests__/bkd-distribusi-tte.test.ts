import { beforeEach, describe, expect, it } from 'bun:test';
import { app } from '../app';
import {
  bap,
  bapPraktikum,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
  rombelPraktikum,
  rombelPraktikumMahasiswa,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

const SIGN_KEYS = JSON.stringify({ k1: 'a'.repeat(64) });
const VERIFY_BASE = 'https://verify.test';

describe('BKD Distribusi BAP & TTE', () => {
  let adminToken: string;
  let dosenToken: string;
  let dosenP: number;
  let dosenPNip: string;
  let dosenI: number;
  let rombelId: number;
  let kelasId: number;
  const periodeId = '20251';

  beforeEach(async () => {
    await clearDatabase();
    process.env.SIGN_HMAC_KEYS = SIGN_KEYS;
    process.env.SIGN_ACTIVE_KID = 'k1';
    process.env.VERIFY_BASE_URL = VERIFY_BASE;

    adminToken = await getAuthToken('admin_bkd2@test.com', 'admin');
    dosenToken = await getAuthToken('dosen_bkd2@test.com', 'dosen');

    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `BKD2_${Date.now()}`, nama: 'Teknik Mesin', jenjang: 'D4' })
      .returning();

    const [p] = await db
      .insert(dosen)
      .values({
        nip: `NIPP_${Date.now()}`,
        nama: 'Dosen Pengampu',
        email: 'dosen_bkd2@test.com',
        programStudiId: prodi.id,
        nidn: `NIDNP_${Date.now()}`,
      })
      .returning();
    dosenP = p.id;
    dosenPNip = p.nip;

    const [i] = await db
      .insert(dosen)
      .values({
        nip: `NIPI_${Date.now()}`,
        nama: 'Instruktur Praktikum',
        email: 'dosen_i@test.com',
        programStudiId: prodi.id,
        nidn: `NIDNI_${Date.now()}`,
      })
      .returning();
    dosenI = i.id;

    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20250101',
        nama: 'Mahasiswa BKD2',
        email: 'mhs_bkd2@test.com',
        programStudiId: prodi.id,
        status: 'aktif',
        namaIbuKandung: 'Ibu BKD2',
        nik: '1234567890123601',
        jenisKelamin: 'L',
        tanggalLahir: '2003-01-01',
      })
      .returning();

    await db.insert(periodeAkademik).values({ id: periodeId, nama: 'Ganjil 2025/2026', aktif: true });

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        programStudiId: prodi.id,
        kode: `MK2_${Date.now()}`,
        nama: 'Mekatronika',
        sksTotal: 3,
        sksTatapMuka: 2,
        sksPraktek: 1,
      })
      .returning();

    const [kelas] = await db.insert(kelasKuliah).values({ mataKuliahId: mk.id, periodeId, namaKelas: 'A' }).returning();
    kelasId = kelas.id;

    // Dosen pengampu mengampu kelas induk (teori); instruktur berbeda mengisi rombel praktikum.
    await db.insert(dosenPengajarKelas).values({ dosenId: dosenP, kelasKuliahId: kelas.id, sksBebanMengajar: 2 });

    await db.insert(bap).values({
      kelasKuliahId: kelas.id,
      tanggal: '2025-09-01',
      pertemuanKe: 1,
      tema: 'Teori',
      materi: 'Pengantar Teori',
      durasiMenit: 100,
      dosenId: dosenP,
    });

    const [rombel] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelas.id, namaGroup: 'Prak-A', instrukturId: dosenI })
      .returning();
    rombelId = rombel.id;
    await db.insert(rombelPraktikumMahasiswa).values({ rombelPraktikumId: rombel.id, mahasiswaId: mhs.id });
    await db.insert(bapPraktikum).values({
      rombelPraktikumId: rombel.id,
      tanggal: '2025-09-03',
      sesiKe: 1,
      materi: 'Praktik Mekatronika',
      durasiMenit: 100,
      instrukturId: dosenI,
    });
  });

  const getRekap = async (dosenId: number) => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajarPraktikum: { rombelId: number; distribusi: { kreditKe: string } | null }[];
        ringkasan: {
          sksDiampu: { teori: number; praktikum: number; total: number; jumlahMkUnik: number };
          totalSksTeori: number;
          totalSksPraktikum: number;
          grandSks: number;
        };
      };
    };
    return body.data;
  };

  it('SKS Diampu: teori memakai sks_tatap_muka sehingga grandSks tidak dobel', async () => {
    const setRes = await app.handle(
      new Request('http://localhost/bkd/distribusi-bap', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rombelPraktikumId: rombelId, periodeId, dosenPengampuId: dosenP }),
      }),
    );
    expect(setRes.status).toBe(200);

    const data = await getRekap(dosenP);
    expect(data.ringkasan.sksDiampu).toEqual({ teori: 2, praktikum: 1, total: 3, jumlahMkUnik: 1 });
    expect(data.ringkasan.totalSksTeori).toBe(2);
    expect(data.ringkasan.totalSksPraktikum).toBe(1);
    expect(data.ringkasan.grandSks).toBe(3);
  });

  it('distribusi BAP: kredit dialihkan penuh ke dosen pengampu secara eksklusif, lalu bisa dicabut', async () => {
    const beforeP = await getRekap(dosenP);
    expect(beforeP.mengajarPraktikum).toHaveLength(0);
    const beforeI = await getRekap(dosenI);
    expect(beforeI.mengajarPraktikum).toHaveLength(1);

    const setRes = await app.handle(
      new Request('http://localhost/bkd/distribusi-bap', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rombelPraktikumId: rombelId,
          periodeId,
          dosenPengampuId: dosenP,
          catatan: 'Praktikum dikerjakan instruktur, kredit ke pengampu',
        }),
      }),
    );
    expect(setRes.status).toBe(200);
    const setBody = (await setRes.json()) as {
      data: { rombelId: number; distribusi: { id: number; dosenPengampuId: number } | null }[];
    };
    const distId = setBody.data.find((r) => r.rombelId === rombelId)?.distribusi?.id;
    expect(distId).toBeTruthy();

    const afterP = await getRekap(dosenP);
    expect(afterP.mengajarPraktikum).toHaveLength(1);
    expect(afterP.mengajarPraktikum[0].distribusi?.kreditKe).toBe('DOSEN_PENGAMPU');
    const afterI = await getRekap(dosenI);
    expect(afterI.mengajarPraktikum).toHaveLength(0);

    const revokeRes = await app.handle(
      new Request(`http://localhost/bkd/distribusi-bap/${distId}/cabut`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(revokeRes.status).toBe(200);

    const revertedP = await getRekap(dosenP);
    expect(revertedP.mengajarPraktikum).toHaveLength(0);
    const revertedI = await getRekap(dosenI);
    expect(revertedI.mengajarPraktikum).toHaveLength(1);
  });

  it('distribusi BAP: dosen ditolak (403) dan dosen non-pengampu ditolak', async () => {
    const listDosen = await app.handle(
      new Request(`http://localhost/bkd/distribusi-bap?periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(listDosen.status).toBe(403);

    const invalid = await app.handle(
      new Request('http://localhost/bkd/distribusi-bap', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rombelPraktikumId: rombelId, periodeId, dosenPengampuId: dosenI }),
      }),
    );
    expect(invalid.status).toBe(400);
  });

  it('TTE BKD: dosen tanda tangan → prodi setujui → verifikasi publik VALID', async () => {
    const approveBeforeSign = await app.handle(
      new Request('http://localhost/bkd/signature/kaprodi-approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    expect(approveBeforeSign.status).toBe(400);

    const signRes = await app.handle(
      new Request('http://localhost/bkd/signature/dosen-sign', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    expect(signRes.status).toBe(200);
    const signBody = (await signRes.json()) as { data: { status: string; dosenNama: string } };
    expect(signBody.data.status).toBe('DITANDATANGANI');
    expect(signBody.data.dosenNama).toContain('Dosen Pengampu');

    const approveRes = await app.handle(
      new Request('http://localhost/bkd/signature/kaprodi-approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      data: { status: string; verifyUuid: string; verifyUrl: string; qrDataUrl: string };
    };
    expect(approveBody.data.status).toBe('DISETUJUI');
    expect(approveBody.data.verifyUuid).toBeTruthy();
    expect(approveBody.data.qrDataUrl.startsWith('data:image/png')).toBe(true);

    const verifyRes = await app.handle(
      new Request('http://localhost/document-signatures/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: approveBody.data.verifyUuid, turnstileToken: 'test-token' }),
      }),
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      status: string;
      docType: string;
      approvalTracking: { label: string }[];
    };
    expect(verifyBody.status).toBe('VALID');
    expect(verifyBody.docType).toBe('BKD');
    expect(verifyBody.approvalTracking).toHaveLength(2);
  });

  it('TTE BKD: perubahan data setelah disetujui mencabut TTE secara otomatis (stale)', async () => {
    await app.handle(
      new Request('http://localhost/bkd/signature/dosen-sign', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    const approveRes = await app.handle(
      new Request('http://localhost/bkd/signature/kaprodi-approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    expect(approveRes.status).toBe(200);

    // Tambah BAP teori baru → isi BKD dosen pengampu berubah.
    await db.insert(bap).values({
      kelasKuliahId: kelasId,
      tanggal: '2025-09-10',
      pertemuanKe: 2,
      tema: 'Teori Lanjutan',
      materi: 'Materi Tambahan',
      durasiMenit: 100,
      dosenId: dosenP,
    });

    const statusRes = await app.handle(
      new Request(`http://localhost/bkd/signature?dosenId=${dosenP}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(statusRes.status).toBe(200);
    const statusBody = (await statusRes.json()) as { data: { status: string; isStale: boolean } };
    expect(statusBody.data.isStale).toBe(true);
    expect(statusBody.data.status).toBe('DICABUT');
  });

  it('pembatalan TTE: dosen dapat batalkan tanda tangannya sendiri; TTE disetujui hanya Prodi/Admin', async () => {
    const sign = () =>
      app.handle(
        new Request('http://localhost/bkd/signature/dosen-sign', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ dosenId: dosenP, periodeId }),
        }),
      );

    expect((await sign()).status).toBe(200);

    const cancelByDosen = await app.handle(
      new Request('http://localhost/bkd/signature/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${dosenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodeId, reason: 'Perbaikan data BAP' }),
      }),
    );
    expect(cancelByDosen.status).toBe(200);
    const cancelBody = (await cancelByDosen.json()) as { data: { status: string; revokeReason: string } };
    expect(cancelBody.data.status).toBe('DICABUT');
    expect(cancelBody.data.revokeReason).toBe('Perbaikan data BAP');

    // Alasan whitespace-only tetap ditolak setelah trim.
    expect((await sign()).status).toBe(200);
    const whitespaceReason = await app.handle(
      new Request('http://localhost/bkd/signature/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${dosenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodeId, reason: '   ' }),
      }),
    );
    expect(whitespaceReason.status).toBe(400);
    // Batalkan tanda tangan yang baru dibuat agar alur berikutnya tetap bersih.
    const cancelAgain = await app.handle(
      new Request('http://localhost/bkd/signature/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${dosenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodeId, reason: 'Reset setelah uji validasi' }),
      }),
    );
    expect(cancelAgain.status).toBe(200);

    // Tanda tangan ulang lalu disetujui Prodi.
    expect((await sign()).status).toBe(200);
    const approveRes = await app.handle(
      new Request('http://localhost/bkd/signature/kaprodi-approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    expect(approveRes.status).toBe(200);
    const approved = (await approveRes.json()) as { data: { status: string; verifyUuid: string } };
    expect(approved.data.status).toBe('DISETUJUI');

    // Dosen tidak boleh mencabut TTE yang sudah disetujui.
    const cancelApprovedByDosen = await app.handle(
      new Request('http://localhost/bkd/signature/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${dosenToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodeId, reason: 'Ingin mencabut TTE' }),
      }),
    );
    expect(cancelApprovedByDosen.status).toBe(403);

    // Admin/Prodi boleh mencabut TTE yang sudah disetujui.
    const cancelApprovedByAdmin = await app.handle(
      new Request('http://localhost/bkd/signature/cancel', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId, reason: 'Koreksi laporan BKD' }),
      }),
    );
    expect(cancelApprovedByAdmin.status).toBe(200);
    const revoked = (await cancelApprovedByAdmin.json()) as { data: { status: string } };
    expect(revoked.data.status).toBe('DICABUT');

    const verifyRes = await app.handle(
      new Request('http://localhost/document-signatures/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: approved.data.verifyUuid, turnstileToken: 'test-token' }),
      }),
    );
    expect(verifyRes.status).toBe(410);
    const verifyBody = (await verifyRes.json()) as { status: string };
    expect(verifyBody.status).toBe('REVOKED');
  });

  it('snapshot publik BKD: konfirmasi NIP dosen membuka payload tersegel, salah ditolak', async () => {
    expect(
      (
        await app.handle(
          new Request('http://localhost/bkd/signature/dosen-sign', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ dosenId: dosenP, periodeId }),
          }),
        )
      ).status,
    ).toBe(200);
    const approveRes = await app.handle(
      new Request('http://localhost/bkd/signature/kaprodi-approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dosenId: dosenP, periodeId }),
      }),
    );
    const approved = (await approveRes.json()) as { data: { verifyUuid: string } };

    const wrong = await app.handle(
      new Request('http://localhost/document-signatures/verify/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: approved.data.verifyUuid, confirmValue: 'NIP-SALAH', turnstileToken: 'test' }),
      }),
    );
    expect(wrong.status).toBe(403);

    const ok = await app.handle(
      new Request('http://localhost/document-signatures/verify/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uuid: approved.data.verifyUuid, confirmValue: dosenPNip, turnstileToken: 'test' }),
      }),
    );
    expect(ok.status).toBe(200);
    const snap = (await ok.json()) as {
      docType: string;
      docHash: string;
      payloadSnapshot: { ringkasan?: { sksDiampu?: { total?: number } } };
    };
    expect(snap.docType).toBe('BKD');
    expect(snap.docHash).toHaveLength(64);
    expect(snap.payloadSnapshot.ringkasan?.sksDiampu?.total).toBe(2);
  });
});
