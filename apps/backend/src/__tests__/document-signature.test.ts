import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  documentSignatures,
  dosen,
  kelasKuliah,
  khsApprovals,
  krs,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
  userProdiScopes,
  userRoles,
  users,
} from '../models/schema';
import { DocumentSignatureService } from '../services/document-signature.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

const SIGN_KEYS = JSON.stringify({ k1: 'a'.repeat(64) });
const VERIFY_BASE = 'https://verify.test';

beforeEach(async () => {
  await clearDatabase();
  await SystemParameterService.set('pejabat_akademik_global', JSON.stringify({}));
  process.env.SIGN_HMAC_KEYS = SIGN_KEYS;
  process.env.SIGN_ACTIVE_KID = 'k1';
  process.env.VERIFY_BASE_URL = VERIFY_BASE;
});

function verifyRequest(uuid: string): Request {
  return new Request('http://localhost/document-signatures/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid, turnstileToken: 'test-token' }),
  });
}

function snapshotRequest(uuid: string, nim: string): Request {
  return new Request('http://localhost/document-signatures/verify/khs-snapshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid, nim, turnstileToken: 'test-token' }),
  });
}

async function seedKhs() {
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: 'TI', nama: 'Teknik Informatika', jenjang: 'D4' })
    .returning();
  const [dsn] = await db
    .insert(dosen)
    .values({
      nip: '198001012010121001',
      nama: 'Dosen',
      email: 'dosen-test@test.com',
      programStudiId: prodi.id,
      nik: '1234567890123456',
      jenisKelamin: 'L',
      tanggalLahir: '1980-01-01',
    })
    .returning();
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim: '123456',
      nama: 'Test Student',
      email: 'student-sign@test.com',
      programStudiId: prodi.id,
      namaIbuKandung: 'Ibu',
      nik: '1234567890123456',
      jenisKelamin: 'L',
      tanggalLahir: '2000-01-01',
      dosenPaId: dsn.id,
    })
    .returning();
  await db.insert(periodeAkademik).values({ id: '20252', nama: 'Genap 2025/2026', aktif: true });
  const [mk] = await db
    .insert(mataKuliah)
    .values({ kode: 'MK1', nama: 'Mata Kuliah 1', sksTotal: 3, programStudiId: prodi.id })
    .returning();
  const [kelas] = await db
    .insert(kelasKuliah)
    .values({ mataKuliahId: mk.id, periodeId: '20252', namaKelas: 'Kelas A', isLocked: false })
    .returning();
  const [krsRow] = await db
    .insert(krs)
    .values({
      mahasiswaId: mhs.id,
      kelasKuliahId: kelas.id,
      isApproved: true,
      approvedById: dsn.id,
      approvedAt: new Date(),
      nilaiAngka: '85.00',
      nilaiHuruf: 'A',
      nilaiIndeks: '4.00',
    })
    .returning();
  return { prodi, dsn, mhs, krsRow, periodeId: '20252', mhsId: mhs.id };
}

async function createKaprodiToken(email: string, programStudiId: number | null): Promise<string> {
  const token = await getAuthToken(email, 'kaprodi');
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  await db.insert(userRoles).values({ userId: u.id, role: 'kaprodi' }).onConflictDoNothing();
  if (programStudiId != null) {
    await db.insert(userProdiScopes).values({ userId: u.id, programStudiId }).onConflictDoNothing();
  }
  return token;
}

async function createWadir1Token(email = 'wadir1-tte@test.com'): Promise<string> {
  const token = await getAuthToken(email, 'wadir1');
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  await db.insert(userRoles).values({ userId: u.id, role: 'wadir1' }).onConflictDoNothing();
  await db.update(users).set({ nama: 'Dr. Wadir Satu' }).where(eq(users.id, u.id));
  return token;
}

function signRequest(
  mhsId: number,
  periodeId: string,
  token: string,
  stage?: 'kaprodi' | 'wadir1' | 'override_full',
): Request {
  return new Request(`http://localhost/document-signatures/khs/${mhsId}/${periodeId}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: stage ? JSON.stringify({ stage }) : undefined,
  });
}

function bulkSignRequest(
  periodeId: string,
  mahasiswaIds: number[],
  token: string,
  stage?: 'kaprodi' | 'wadir1' | 'override_full',
): Request {
  return new Request('http://localhost/document-signatures/khs/bulk-sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ periodeId, mahasiswaIds, ...(stage ? { stage } : {}) }),
  });
}

function signStatusRequest(
  periodeId: string,
  programStudiId: number | undefined,
  token: string,
  extra?: { status?: string; limit?: number; page?: number },
): Request {
  const qs = new URLSearchParams({ periodeId });
  if (programStudiId !== undefined) qs.set('programStudiId', String(programStudiId));
  if (extra?.status) qs.set('status', extra.status);
  if (extra?.limit) qs.set('limit', String(extra.limit));
  if (extra?.page) qs.set('page', String(extra.page));
  return new Request(`http://localhost/document-signatures/khs/sign-status?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

function revokeRequest(uuid: string, token: string, reason: string): Request {
  return new Request(`http://localhost/document-signatures/${uuid}/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ reason }),
  });
}

function bulkRevokeRequest(uuids: string[], reason: string, token: string): Request {
  return new Request('http://localhost/document-signatures/bulk-revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ uuids, reason }),
  });
}

/** Menjalankan alur 2 tahap penuh (Kaprodi -> Wadir I) dan mengembalikan `verifyUuid`. */
async function approveTwoStageAndGetUuid(
  mhsId: number,
  periodeId: string,
  kaprodiToken: string,
  wadir1Token?: string,
): Promise<string> {
  const s1 = await app.handle(signRequest(mhsId, periodeId, kaprodiToken));
  expect(s1.status).toBe(200);
  const wToken = wadir1Token ?? (await createWadir1Token());
  const s2 = await app.handle(signRequest(mhsId, periodeId, wToken));
  expect(s2.status).toBe(200);
  const body = (await s2.json()) as { verifyUuid: string; status: string };
  expect(body.status).toBe('DISAHKAN');
  expect(body.verifyUuid).toBeTruthy();
  return body.verifyUuid;
}

async function addMahasiswa(nim: string, prodiId: number, dsnId: number) {
  const [m] = await db
    .insert(mahasiswa)
    .values({
      nim,
      nama: `Student ${nim}`,
      email: `${nim}@test.com`,
      programStudiId: prodiId,
      namaIbuKandung: 'Ibu',
      nik: `9${nim}`.padEnd(16, '0'),
      jenisKelamin: 'L',
      tanggalLahir: '2000-01-01',
      dosenPaId: dsnId,
    })
    .returning();
  return m;
}

describe('Document Signature & Approval Berjenjang KHS (Kaprodi -> Wadir I)', () => {
  it('alur berjenjang ketat: Kaprodi (MENUNGGU_WADIR1 tanpa QR) -> Wadir I (DISAHKAN + QR + tracking 2 pejabat)', async () => {
    const { mhsId, periodeId, prodi } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-stage@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();

    // Tahap 1: Kaprodi -> MENUNGGU_WADIR1, QR belum terbit
    const res1 = await app.handle(signRequest(mhsId, periodeId, kaprodiToken));
    expect(res1.status).toBe(200);
    const b1 = (await res1.json()) as { status: string; verifyUuid: string | null; qrDataUrl: string };
    expect(b1.status).toBe('MENUNGGU_WADIR1');
    expect(b1.verifyUuid).toBeNull();
    expect(b1.qrDataUrl).toBe('');

    // Tahap 2: Wadir I -> DISAHKAN, QR terbit + tracking 2 pejabat
    const res2 = await app.handle(signRequest(mhsId, periodeId, wadir1Token));
    expect(res2.status).toBe(200);
    const b2 = (await res2.json()) as {
      status: string;
      verifyUuid: string;
      verifyUrl: string;
      qrDataUrl: string;
      docHash: string;
    };
    expect(b2.status).toBe('DISAHKAN');
    expect(b2.verifyUuid).toBeTruthy();
    expect(b2.qrDataUrl).toContain('data:image/png;base64,');
    expect(b2.verifyUrl).toContain(`${VERIFY_BASE}/v/`);

    // Verifikasi idempotensi Tahap 2
    const res2Again = await app.handle(signRequest(mhsId, periodeId, wadir1Token));
    const b2Again = (await res2Again.json()) as { verifyUuid: string };
    expect(b2Again.verifyUuid).toBe(b2.verifyUuid);

    // Verifikasi publik menampilkan timeline 2 pejabat & docHash penuh
    const verifyRes = await app.handle(verifyRequest(b2.verifyUuid));
    expect(verifyRes.status).toBe(200);
    const v = (await verifyRes.json()) as {
      status: string;
      namaMask: string;
      nimMask: string;
      docHash: string;
      docHashShort: string;
      canDownloadSealedPdf: boolean;
      approvalTracking: { stage: string; status: string }[];
    };
    expect(v.status).toBe('VALID');
    expect(v.namaMask).toBe('T***t');
    expect(v.nimMask).toContain('***');
    expect(v.docHash).toBe(b2.docHash);
    expect(v.docHashShort).toHaveLength(16);
    expect(v.canDownloadSealedPdf).toBe(true);
    expect(v.approvalTracking).toHaveLength(2);
    expect(v.approvalTracking[0].stage).toBe('kaprodi');
    expect(v.approvalTracking[1].stage).toBe('wadir1');
  });

  it('Wadir I ditolak (400) jika mencoba mengesahkan KHS yang belum disetujui Kaprodi', async () => {
    const { mhsId, periodeId } = await seedKhs();
    const wadir1Token = await createWadir1Token();
    const res = await app.handle(signRequest(mhsId, periodeId, wadir1Token));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('Kaprodi');
  });

  it('perubahan nilai di antara Tahap 1 dan Tahap 2 menolak pengesahan Wadir I hingga Kaprodi ulang', async () => {
    const { mhsId, krsRow, periodeId, prodi } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-drift@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();

    expect((await app.handle(signRequest(mhsId, periodeId, kaprodiToken))).status).toBe(200);

    // Ubah nilai setelah Tahap 1
    await db
      .update(krs)
      .set({ nilaiAngka: '60.00', nilaiHuruf: 'C', nilaiIndeks: '2.00' })
      .where(eq(krs.id, krsRow.id));

    const blocked = await app.handle(signRequest(mhsId, periodeId, wadir1Token));
    expect(blocked.status).toBe(400);
    const err = (await blocked.json()) as { error: string };
    expect(err.error).toContain('berubah');

    // Kaprodi menyetujui ulang -> Wadir I kini sukses mengesahkan
    expect((await app.handle(signRequest(mhsId, periodeId, kaprodiToken))).status).toBe(200);
    const ok = await app.handle(signRequest(mhsId, periodeId, wadir1Token));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { status: string; verifyUuid: string };
    expect(body.status).toBe('DISAHKAN');
    expect(body.verifyUuid).toBeTruthy();
  });

  it('perubahan nilai pasca-DISAHKAN otomatis mencabut QR lama (REVOKED) saat status dibaca', async () => {
    const { mhsId, krsRow, periodeId, prodi } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-autodrift@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();
    const uuid = await approveTwoStageAndGetUuid(mhsId, periodeId, kaprodiToken, wadir1Token);

    await db
      .update(krs)
      .set({ nilaiAngka: '70.00', nilaiHuruf: 'B', nilaiIndeks: '3.00' })
      .where(eq(krs.id, krsRow.id));

    const adminToken = await getAuthToken('admin-drift@test.com', 'admin');
    const refRes = await app.handle(
      new Request(`http://localhost/document-signatures/khs/${mhsId}/${periodeId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(refRes.status).toBe(200);
    const refBody = (await refRes.json()) as { status: string; isStale: boolean };
    expect(refBody.status).toBe('DICABUT');
    expect(refBody.isStale).toBe(true);

    const verifyRes = await app.handle(verifyRequest(uuid));
    expect(verifyRes.status).toBe(410);
  });

  it('portal publik /verify/khs-snapshot: tolak NIM salah (403), tolak REVOKED (410), sukses NIM benar (200)', async () => {
    const { mhsId, mhs, periodeId, prodi } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-snap@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();
    const uuid = await approveTwoStageAndGetUuid(mhsId, periodeId, kaprodiToken, wadir1Token);

    // NIM salah -> 403
    const wrongRes = await app.handle(snapshotRequest(uuid, '999999'));
    expect(wrongRes.status).toBe(403);

    // NIM benar tanpa auth -> 200 dengan payload tersegel identik & kop surat
    const okRes = await app.handle(snapshotRequest(uuid, mhs.nim));
    expect(okRes.status).toBe(200);
    const snap = (await okRes.json()) as {
      verifyUuid: string;
      docHash: string;
      payloadSnapshot: {
        nim: string;
        mataKuliah: { kode: string; nilaiHuruf: string; namaKelas: string }[];
        approvalChain: { kaprodi: { nama: string }; wadir1: { nama: string } };
      };
      kop: { nama: string };
    };
    expect(snap.verifyUuid).toBe(uuid);
    expect(snap.payloadSnapshot.nim).toBe(mhs.nim);
    expect(snap.payloadSnapshot.mataKuliah).toHaveLength(1);
    expect(snap.payloadSnapshot.mataKuliah[0].kode).toBe('MK1');
    expect(snap.payloadSnapshot.mataKuliah[0].namaKelas).toBe('Kelas A');
    expect(snap.payloadSnapshot.approvalChain.wadir1.nama).toBe('Dr. Wadir Satu');
    expect(snap.kop.nama).toBeTruthy();

    // Setelah dicabut -> 410
    await app.handle(revokeRequest(uuid, wadir1Token, 'Pengujian revoke snapshot'));
    const revokedRes = await app.handle(snapshotRequest(uuid, mhs.nim));
    expect(revokedRes.status).toBe(410);
  });

  it('idempoten lintas pemanggil: admin override setelah DISAHKAN tidak mengganti verifyUuid', async () => {
    const { mhsId, periodeId, prodi } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-idem@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();
    const uuid = await approveTwoStageAndGetUuid(mhsId, periodeId, kaprodiToken, wadir1Token);

    const superAdminToken = await getAuthToken('superadmin-idem@test.com', 'super_admin');
    const res2 = await app.handle(signRequest(mhsId, periodeId, superAdminToken));
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as { verifyUuid: string };
    expect(body2.verifyUuid).toBe(uuid);
  });

  it('approval massal 2 tahap: Kaprodi Tahap 1 (scope prodi) -> Wadir I Tahap 2 (lintas prodi)', async () => {
    const { prodi, dsn, mhs, periodeId } = await seedKhs();
    const [prodi2] = await db
      .insert(programStudi)
      .values({ kode: 'TM', nama: 'Teknik Mesin', jenjang: 'D4' })
      .returning();
    const mhs2 = await addMahasiswa('123457', prodi.id, dsn.id);
    const mhsOtherProdi = await addMahasiswa('223456', prodi2.id, dsn.id);

    const kaprodi1Token = await createKaprodiToken('kaprodi-bulk1@test.com', prodi.id);
    const kaprodi2Token = await createKaprodiToken('kaprodi-bulk2@test.com', prodi2.id);
    const wadir1Token = await createWadir1Token();

    // Kaprodi 1 bulk Tahap 1 pada prodi 1
    const r1 = await app.handle(bulkSignRequest(periodeId, [mhs.id, mhs2.id], kaprodi1Token, 'kaprodi'));
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as { approvedCount: number; failedCount: number };
    expect(b1).toMatchObject({ approvedCount: 2, failedCount: 0 });

    // Kaprodi 2 bulk Tahap 1 pada prodi 2
    const r2 = await app.handle(bulkSignRequest(periodeId, [mhsOtherProdi.id], kaprodi2Token, 'kaprodi'));
    expect(r2.status).toBe(200);

    // Wadir I melihat lintas prodi (tanpa programStudiId)
    const listRes = await app.handle(
      signStatusRequest(periodeId, undefined, wadir1Token, { status: 'pending_wadir1' }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { total: number; summaryCounts: { pendingWadir1: number } };
    expect(listBody.total).toBe(3);
    expect(listBody.summaryCounts.pendingWadir1).toBe(3);

    // Wadir I bulk Tahap 2 lintas prodi sekaligus
    const rw = await app.handle(bulkSignRequest(periodeId, [mhs.id, mhs2.id, mhsOtherProdi.id], wadir1Token, 'wadir1'));
    expect(rw.status).toBe(200);
    const bw = (await rw.json()) as { approvedCount: number; failedCount: number };
    expect(bw).toMatchObject({ approvedCount: 3, failedCount: 0 });

    // Pastikan semua baris berstatus DISAHKAN dan memiliki signature aktif
    const sig1 = await DocumentSignatureService.getByRef('KHS', `khs:${mhs.id}:${periodeId}`);
    const sig3 = await DocumentSignatureService.getByRef('KHS', `khs:${mhsOtherProdi.id}:${periodeId}`);
    expect(sig1).not.toBeNull();
    expect(sig3).not.toBeNull();
  });

  it('otorisasi & guard: out-of-scope, prodi, mahasiswa, dan admin override', async () => {
    const { mhsId, periodeId } = await seedKhs();
    const [otherProdi] = await db
      .insert(programStudi)
      .values({ kode: 'TI2', nama: 'Teknik Elektro', jenjang: 'D4' })
      .returning();

    const kaprodiOut = await createKaprodiToken('kaprodi-out@test.com', otherProdi.id);
    expect((await app.handle(signRequest(mhsId, periodeId, kaprodiOut))).status).toBe(403);
    expect((await app.handle(bulkSignRequest(periodeId, [mhsId], kaprodiOut))).status).toBe(403);

    const prodiToken = await getAuthToken('prodi-nosign@test.com', 'prodi');
    expect((await app.handle(signRequest(mhsId, periodeId, prodiToken))).status).toBe(403);

    const mhsToken = await getAuthToken('student-sign@test.com', 'mahasiswa');
    expect((await app.handle(signRequest(mhsId, periodeId, mhsToken))).status).toBe(403);

    // Admin override langsung -> DISAHKAN + QR
    const adminToken = await getAuthToken('admin-override@test.com', 'admin');
    const adminRes = await app.handle(signRequest(mhsId, periodeId, adminToken));
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as { status: string; verifyUuid: string };
    expect(adminBody.status).toBe('DISAHKAN');
    expect(adminBody.verifyUuid).toBeTruthy();

    // Mahasiswa tidak boleh revoke
    expect((await app.handle(revokeRequest(adminBody.verifyUuid, mhsToken, 'coba'))).status).toBe(403);
  });

  it('revoke tunggal & massal menyinkronkan status khs_approvals menjadi DICABUT', async () => {
    const { prodi, dsn, mhs, periodeId } = await seedKhs();
    const mhs2 = await addMahasiswa('123460', prodi.id, dsn.id);
    const kaprodiToken = await createKaprodiToken('kaprodi-rev@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();

    const uuid1 = await approveTwoStageAndGetUuid(mhs.id, periodeId, kaprodiToken, wadir1Token);
    const uuid2 = await approveTwoStageAndGetUuid(mhs2.id, periodeId, kaprodiToken, wadir1Token);

    const rev1 = await app.handle(revokeRequest(uuid1, kaprodiToken, 'Koreksi nilai salah input'));
    expect(rev1.status).toBe(200);
    expect((await app.handle(verifyRequest(uuid1))).status).toBe(410);

    const [a1] = await db.select().from(khsApprovals).where(eq(khsApprovals.mahasiswaId, mhs.id)).limit(1);
    expect(a1?.status).toBe('DICABUT');

    const revBulk = await app.handle(bulkRevokeRequest([uuid2], 'Pencabutan massal', wadir1Token));
    expect(revBulk.status).toBe(200);
    expect((await app.handle(verifyRequest(uuid2))).status).toBe(410);

    const listRev = await app.handle(signStatusRequest(periodeId, prodi.id, kaprodiToken, { status: 'revoked' }));
    expect(listRev.status).toBe(200);
    const body = (await listRev.json()) as { total: number; summaryCounts: { revoked: number } };
    expect(body.total).toBe(2);
    expect(body.summaryCounts.revoked).toBe(2);
  });

  it('pengaturan global pejabat: admin approve tanpa akun kaprodi/wadir1 tetap mencantumkan nama & NIP global', async () => {
    const { mhs, mhsId, prodi, periodeId } = await seedKhs();
    await SystemParameterService.set(
      'pejabat_akademik_global',
      JSON.stringify({
        wadir1: {
          dosenId: null,
          nama: 'Dr. Budi Global, S.T., M.T.',
          nip: '197801012005011009',
          jabatan: 'Wakil Direktur I Bidang Akademik',
        },
        kaprodiByProdi: {
          [String(prodi.id)]: {
            dosenId: null,
            nama: 'Ir. Dewi Global, M.Kom.',
            nip: '198404042010122008',
            jabatan: `Ketua Program Studi ${prodi.nama}`,
          },
        },
      }),
    );

    const adminToken = await getAuthToken('admin-global-pejabat@test.com', 'admin');
    const approveRes = await app.handle(signRequest(mhsId, periodeId, adminToken));
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      status: string;
      verifyUuid: string;
      approval: {
        kaprodiNama: string;
        kaprodiNip: string;
        wadir1Nama: string;
        wadir1Nip: string;
      };
    };
    expect(approveBody.status).toBe('DISAHKAN');
    expect(approveBody.approval.kaprodiNama).toBe('Ir. Dewi Global, M.Kom.');
    expect(approveBody.approval.kaprodiNip).toBe('198404042010122008');
    expect(approveBody.approval.wadir1Nama).toBe('Dr. Budi Global, S.T., M.T.');
    expect(approveBody.approval.wadir1Nip).toBe('197801012005011009');

    const refRes = await app.handle(
      new Request(`http://localhost/document-signatures/khs/${mhsId}/${periodeId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(refRes.status).toBe(200);
    const refBody = (await refRes.json()) as { kaprodiNama: string; wadir1Nama: string; wadir1Nip: string };
    expect(refBody.kaprodiNama).toBe('Ir. Dewi Global, M.Kom.');
    expect(refBody.wadir1Nama).toBe('Dr. Budi Global, S.T., M.T.');
    expect(refBody.wadir1Nip).toBe('197801012005011009');

    const listRes = await app.handle(signStatusRequest(periodeId, prodi.id, adminToken, { status: 'signed' }));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { data: { kaprodiNama: string; wadir1Nama: string }[] };
    expect(listBody.data[0].kaprodiNama).toBe('Ir. Dewi Global, M.Kom.');
    expect(listBody.data[0].wadir1Nama).toBe('Dr. Budi Global, S.T., M.T.');

    const snapRes = await app.handle(snapshotRequest(approveBody.verifyUuid, mhs.nim));
    expect(snapRes.status).toBe(200);
    const snap = (await snapRes.json()) as {
      payloadSnapshot: {
        approvalChain: {
          kaprodi: { nama: string; nip: string };
          wadir1: { nama: string; nip: string };
        };
      };
      pejabatFallback?: { wadir1?: { nama: string } };
    };
    expect(snap.payloadSnapshot.approvalChain.kaprodi.nama).toBe('Ir. Dewi Global, M.Kom.');
    expect(snap.payloadSnapshot.approvalChain.wadir1.nama).toBe('Dr. Budi Global, S.T., M.T.');
    expect(snap.pejabatFallback?.wadir1?.nama).toBe('Dr. Budi Global, S.T., M.T.');
  });

  it('KHS legacy DISAHKAN (wadir1_nama NULL) diperkaya nama & NIP global saat baca tanpa mengubah QR VALID', async () => {
    const { mhsId, prodi, periodeId } = await seedKhs();
    const adminToken = await getAuthToken('admin-legacy-enrich@test.com', 'admin');
    const approveRes = await app.handle(signRequest(mhsId, periodeId, adminToken));
    const approveBody = (await approveRes.json()) as { verifyUuid: string };

    // Simulasikan baris backfill legacy yang wadir1Nama & kaprodiNama masih kosong/generik
    await db
      .update(khsApprovals)
      .set({
        kaprodiNama: 'Pimpinan Politeknik Sorowako',
        kaprodiNip: null,
        wadir1Nama: null,
        wadir1Nip: null,
      })
      .where(eq(khsApprovals.mahasiswaId, mhsId));

    await SystemParameterService.set(
      'pejabat_akademik_global',
      JSON.stringify({
        wadir1: {
          dosenId: null,
          nama: 'Dr. Wadir Backfill, M.T.',
          nip: '197501012000031001',
          jabatan: 'Wakil Direktur I Bidang Akademik',
        },
        kaprodiByProdi: {
          [String(prodi.id)]: {
            dosenId: null,
            nama: 'Ir. Kaprodi Backfill, M.Kom.',
            nip: '198602022014042002',
            jabatan: `Ketua Program Studi ${prodi.nama}`,
          },
        },
      }),
    );

    const refRes = await app.handle(
      new Request(`http://localhost/document-signatures/khs/${mhsId}/${periodeId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(refRes.status).toBe(200);
    const refBody = (await refRes.json()) as {
      kaprodiNama: string;
      kaprodiNuptk: string;
      kaprodiNip: string;
      wadir1Nama: string;
      wadir1Nuptk: string;
      wadir1Nip: string;
    };
    expect(refBody.kaprodiNama).toBe('Ir. Kaprodi Backfill, M.Kom.');
    expect(refBody.kaprodiNuptk).toBe('198602022014042002');
    expect(refBody.kaprodiNip).toBe('198602022014042002');
    expect(refBody.wadir1Nama).toBe('Dr. Wadir Backfill, M.T.');
    expect(refBody.wadir1Nuptk).toBe('197501012000031001');
    expect(refBody.wadir1Nip).toBe('197501012000031001');

    // QR lama tetap VALID karena docHash/payloadSnapshot DB tidak diubah
    const verifyRes = await app.handle(verifyRequest(approveBody.verifyUuid));
    expect(verifyRes.status).toBe(200);
    const v = (await verifyRes.json()) as {
      status: string;
      signerNama: string;
      approvalTracking: { stage: string; nama: string; nuptk: string | null; nip: string | null }[];
    };
    expect(v.status).toBe('VALID');
    expect(v.signerNama).toBe('Dr. Wadir Backfill, M.T.');
    expect(v.approvalTracking[0].nama).toBe('Ir. Kaprodi Backfill, M.Kom.');
    expect(v.approvalTracking[0].nuptk).toBe('198602022014042002');
    expect(v.approvalTracking[1].nama).toBe('Dr. Wadir Backfill, M.T.');
    expect(v.approvalTracking[1].nuptk).toBe('197501012000031001');

    // Pejabat historis berbeda dengan pejabat global baru -> NUPTK pejabat global baru TIDAK boleh bocor ke pejabat lama
    await db
      .update(khsApprovals)
      .set({
        kaprodiNama: 'Ir. Pejabat Lama Tanpa NUPTK, M.T.',
        kaprodiNip: 'ISTC-64',
        wadir1Nama: 'Dr. Wadir Lama Tanpa NUPTK, M.T.',
        wadir1Nip: 'ISTC-31',
      })
      .where(eq(khsApprovals.mahasiswaId, mhsId));
    const mismatchRes = await app.handle(
      new Request(`http://localhost/document-signatures/khs/${mhsId}/${periodeId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(mismatchRes.status).toBe(200);
    const mismatchBody = (await mismatchRes.json()) as {
      kaprodiNama: string;
      kaprodiNuptk: string | null;
      wadir1Nama: string;
      wadir1Nuptk: string | null;
    };
    expect(mismatchBody.kaprodiNama).toBe('Ir. Pejabat Lama Tanpa NUPTK, M.T.');
    expect(mismatchBody.kaprodiNuptk).toBeNull();
    expect(mismatchBody.wadir1Nama).toBe('Dr. Wadir Lama Tanpa NUPTK, M.T.');
    expect(mismatchBody.wadir1Nuptk).toBeNull();
  });

  it('wadir1 hanya boleh mencabut tanda tangan KHS; dokumen non-KHS (SKPI) ditolak 403', async () => {
    const { mhsId, prodi, periodeId } = await seedKhs();
    const kaprodiToken = await createKaprodiToken('kaprodi-wadir-rev@test.com', prodi.id);
    const wadir1Token = await createWadir1Token();
    const khsUuid = await approveTwoStageAndGetUuid(mhsId, periodeId, kaprodiToken, wadir1Token);

    const [skpiRow] = await db
      .insert(documentSignatures)
      .values({
        tenant: 'simak',
        docType: 'SKPI',
        refId: `skpi:${mhsId}`,
        docHash: 'c'.repeat(64),
        signature: 'sig-skpi',
        kid: 'k1',
        signerNama: 'Signer SKPI',
        payloadSnapshot: {},
      })
      .returning();

    // Wadir I ditolak mencabut SKPI (tunggal & massal)
    const denySingle = await app.handle(revokeRequest(skpiRow.verifyUuid, wadir1Token, 'Tidak berwenang SKPI'));
    expect(denySingle.status).toBe(403);
    const denyBulk = await app.handle(
      bulkRevokeRequest([khsUuid, skpiRow.verifyUuid], 'Campuran KHS & SKPI', wadir1Token),
    );
    expect(denyBulk.status).toBe(403);

    // Wadir I sukses mencabut KHS
    const okKhs = await app.handle(revokeRequest(khsUuid, wadir1Token, 'Koreksi nilai KHS resmi'));
    expect(okKhs.status).toBe(200);
  });

  it('validasi schema: >50 ID/UUID ditolak 422, status ilegal ditolak 422, GET verify lama 404', async () => {
    const { prodi, periodeId } = await seedKhs();
    const adminToken = await getAuthToken('admin-schema@test.com', 'admin');

    expect(
      (
        await app.handle(
          bulkSignRequest(
            periodeId,
            Array.from({ length: 51 }, (_, i) => i + 1),
            adminToken,
          ),
        )
      ).status,
    ).toBe(422);
    expect(
      (
        await app.handle(
          bulkRevokeRequest(
            Array.from({ length: 51 }, () => crypto.randomUUID()),
            'Alasan panjang',
            adminToken,
          ),
        )
      ).status,
    ).toBe(422);
    expect((await app.handle(signStatusRequest(periodeId, prodi.id, adminToken, { status: 'keliru' }))).status).toBe(
      422,
    );
    expect(
      (
        await app.handle(
          new Request('http://localhost/document-signatures/verify/00000000-0000-4000-8000-000000000000'),
        )
      ).status,
    ).toBe(404);
  });

  it('duplikat signature aktif legacy tidak menggandakan baris/total', async () => {
    const { prodi, mhs, periodeId } = await seedKhs();
    const token = await createKaprodiToken('kaprodi-dup@test.com', prodi.id);
    const refId = `khs:${mhs.id}:${periodeId}`;
    await db.insert(documentSignatures).values([
      {
        tenant: 'simak',
        docType: 'KHS',
        refId,
        docHash: 'a'.repeat(64),
        signature: 'sig-1',
        kid: 'k1',
        signerNama: 'X',
        payloadSnapshot: {},
      },
      {
        tenant: 'simak',
        docType: 'KHS',
        refId,
        docHash: 'b'.repeat(64),
        signature: 'sig-2',
        kid: 'k1',
        signerNama: 'Y',
        payloadSnapshot: {},
      },
    ]);

    const allRes = await app.handle(signStatusRequest(periodeId, prodi.id, token));
    expect(allRes.status).toBe(200);
    const all = (await allRes.json()) as { total: number; data: { signed: boolean }[] };
    expect(all.total).toBe(1);
    expect(all.data[0].signed).toBe(true);
  });
});
