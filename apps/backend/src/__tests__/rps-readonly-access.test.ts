import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mataKuliah,
  periodeAkademik,
  programStudi,
  rencanaEvaluasi,
  rps,
  rpsTopik,
} from '../models/schema';
import { db } from '../utils/db';
import { canEditMkScope } from '../utils/dosen-scope';
import type { UserPayload, UserRole } from '../utils/types';
import { clearDatabase, getAuthToken } from './test-helper';

interface RpsAccessResponse {
  rps: { id: number } | null;
  canEdit: boolean;
}

const getJson = (path: string, token?: string) =>
  app.handle(
    new Request(`http://localhost${path}`, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined),
  );

const postJson = (path: string, token: string, body: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

const asUser = (roles: UserRole[], email = 'user_rps_ro@test.com'): UserPayload => ({
  id: 1,
  email,
  nama: 'Test User',
  role: roles[0],
  roles,
});

describe('RPS read-only untuk dosen/instruktur non-pengampu', () => {
  const periode = '20251';
  let adminToken: string;
  let dosenAmpuToken: string;
  let dosenLainToken: string;
  let instrukturToken: string;
  let mkId: number;
  let rpsId: number;
  let evalId: number;

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin_rps_ro@test.com', 'admin');
    dosenAmpuToken = await getAuthToken('dosen_ampu_rps@test.com', 'dosen');
    dosenLainToken = await getAuthToken('dosen_lain_rps@test.com', 'dosen');
    instrukturToken = await getAuthToken('instruktur_ampu_rps@test.com', 'instruktur');

    const ts = Date.now();
    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `RPRO_${ts}`, nama: 'Prodi RPS RO', jenjang: 'D4' })
      .returning();
    const [prodiLain] = await db
      .insert(programStudi)
      .values({ kode: `RPRO2_${ts}`, nama: 'Prodi RPS RO Lain', jenjang: 'D4' })
      .returning();
    await db.insert(periodeAkademik).values({ id: periode, nama: 'Ganjil 2025/2026', aktif: true });

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        programStudiId: prodi.id,
        kode: `MKRO${String(ts).slice(-5)}`,
        nama: 'MK RPS RO',
        sksTotal: 3,
      })
      .returning();
    mkId = mk.id;

    const [dsnAmpu] = await db
      .insert(dosen)
      .values({
        nip: `AM${String(ts).slice(-15)}`,
        nama: 'Dosen Pengampu',
        email: 'dosen_ampu_rps@test.com',
        programStudiId: prodi.id,
      })
      .returning();
    await db.insert(dosen).values({
      nip: `LN${String(ts).slice(-15)}`,
      nama: 'Dosen Lain',
      email: 'dosen_lain_rps@test.com',
      programStudiId: prodiLain.id,
    });
    const [dsnInstruktur] = await db
      .insert(dosen)
      .values({
        nip: `IN${String(ts).slice(-15)}`,
        nama: 'Instruktur Pengampu',
        email: 'instruktur_ampu_rps@test.com',
        programStudiId: prodi.id,
      })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkId, periodeId: periode, namaKelas: 'RO-A' })
      .returning();
    await db.insert(dosenPengajarKelas).values([
      { dosenId: dsnAmpu.id, kelasKuliahId: kelas.id },
      { dosenId: dsnInstruktur.id, kelasKuliahId: kelas.id },
    ]);

    const [r] = await db
      .insert(rps)
      .values({ mataKuliahId: mkId, periodeId: periode, deskripsi: 'Deskripsi RPS', cplProdi: 'CPL' })
      .returning();
    rpsId = r.id;
    await db.insert(rpsTopik).values({ rpsId, pertemuanKe: 1, topik: 'Topik 1' });
    const [evalRow] = await db
      .insert(rencanaEvaluasi)
      .values({
        mataKuliahId: mkId,
        namaEvaluasi: 'UTS',
        bobotEvaluasi: '40',
        deskripsi: 'Ujian Tengah Semester',
      })
      .returning();
    evalId = evalRow.id;
  });

  it('dosen non-pengampu boleh membaca RPS dengan canEdit=false (lintas prodi)', async () => {
    const res = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, dosenLainToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as RpsAccessResponse;
    expect(body.canEdit).toBe(false);
    expect(body.rps?.id).toBe(rpsId);
  });

  it('dosen pengampu mendapat canEdit=true', async () => {
    const res = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, dosenAmpuToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as RpsAccessResponse;
    expect(body.canEdit).toBe(true);
    expect(body.rps?.id).toBe(rpsId);
  });

  it('admin mendapat canEdit=true', async () => {
    const res = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, adminToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as RpsAccessResponse;
    expect(body.canEdit).toBe(true);
  });

  it('instruktur pengampu mendapat canEdit=true dan dapat menulis topik', async () => {
    const getRes = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, instrukturToken);
    expect(getRes.status).toBe(200);
    const body = (await getRes.json()) as RpsAccessResponse;
    expect(body.canEdit).toBe(true);

    const writeRes = await postJson(`/rps/${rpsId}/topik`, instrukturToken, {
      pertemuanKe: 2,
      topik: 'Topik Instruktur',
    });
    expect(writeRes.status).toBe(201);
  });

  it('dosen non-pengampu tetap ditolak saat menulis topik (403)', async () => {
    const res = await postJson(`/rps/${rpsId}/topik`, dosenLainToken, { pertemuanKe: 2, topik: 'Topik 2' });
    expect(res.status).toBe(403);
  });

  it('dosen tanpa profil dosen dapat membaca RPS dengan canEdit=false', async () => {
    const token = await getAuthToken('dosen_noprofil_rps@test.com', 'dosen');
    const res = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as RpsAccessResponse;
    expect(body.canEdit).toBe(false);
    expect(body.rps?.id).toBe(rpsId);
  });

  it('dosen non-pengampu boleh membaca rencana evaluasi dan pemetaan sub-CPMK', async () => {
    const res = await getJson(`/rencana-evaluasi?mataKuliahId=${mkId}`, dosenLainToken);
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown[];
    expect(body.length).toBe(1);

    const subRes = await getJson(`/rencana-evaluasi/${evalId}/sub-cpmk`, dosenLainToken);
    expect(subRes.status).toBe(200);
  });

  it('menolak pembacaan RPS tanpa sesi (401) dan oleh non-staf (403)', async () => {
    const unauthRes = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`);
    expect(unauthRes.status).toBe(401);

    const mhsToken = await getAuthToken('mhs_rps_ro@test.com', 'mahasiswa');
    const mhsRes = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, mhsToken);
    expect(mhsRes.status).toBe(403);
    const mhsEvalRes = await getJson(`/rencana-evaluasi?mataKuliahId=${mkId}`, mhsToken);
    expect(mhsEvalRes.status).toBe(403);
  });

  it('canEditMkScope selaras dengan otorisasi tulis (role, multi-role, pengampu)', async () => {
    expect(await canEditMkScope(asUser(['mahasiswa']), mkId, periode)).toBe(false);
    expect(await canEditMkScope(asUser(['guest']), mkId, periode)).toBe(false);
    expect(await canEditMkScope(asUser(['prodi']), mkId, periode)).toBe(false);
    expect(await canEditMkScope(asUser(['dosen', 'prodi']), mkId, periode)).toBe(true);
    expect(await canEditMkScope(asUser(['super_admin']), mkId, periode)).toBe(true);
    expect(await canEditMkScope(asUser(['instruktur'], 'instruktur_ampu_rps@test.com'), mkId, periode)).toBe(true);
    expect(await canEditMkScope(asUser(['instruktur']), mkId, periode)).toBe(false);
    expect(await canEditMkScope(asUser(['dosen'], 'dosen_ampu_rps@test.com'), mkId, periode)).toBe(true);
    expect(await canEditMkScope(asUser(['dosen'], 'dosen_lain_rps@test.com'), mkId, periode)).toBe(false);
    expect(await canEditMkScope(asUser(['dosen'], 'tanpa_profil@test.com'), mkId, periode)).toBe(false);
  });

  it('RPS belum ada: non-pengampu dapat rps=null canEdit=false; pengampu canEdit=true', async () => {
    await db.delete(rps).where(eq(rps.id, rpsId));

    const resLain = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, dosenLainToken);
    const bodyLain = (await resLain.json()) as RpsAccessResponse;
    expect(bodyLain.rps).toBeNull();
    expect(bodyLain.canEdit).toBe(false);

    const resAmpu = await getJson(`/rps?mataKuliahId=${mkId}&periodeId=${periode}`, dosenAmpuToken);
    const bodyAmpu = (await resAmpu.json()) as RpsAccessResponse;
    expect(bodyAmpu.rps).toBeNull();
    expect(bodyAmpu.canEdit).toBe(true);
  });
});
