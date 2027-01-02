import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  bahanKajian,
  cpl,
  cpmk,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  kurikulum,
  mataKuliah,
  periodeAkademik,
  profilLulusan,
  programStudi,
  rps,
  rpsTopik,
  userProdiScopes,
  users,
  versiKurikulum,
  versiKurikulumStatusLog,
} from '../models/schema';
import { BahanKajianCplMappingService } from '../services/bahan-kajian-cpl-mapping.service';
import { CplMappingService } from '../services/cpl-mapping.service';
import { CpmkCplMappingService } from '../services/cpmk-cpl-mapping.service';
import { RpsTopikCpmkService } from '../services/rps-topik-cpmk.service';
import { VersiKurikulumService } from '../services/versi-kurikulum.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

const putJson = (path: string, token: string, body: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

const postJson = (path: string, token: string, body?: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

async function seed() {
  const [prodiA] = await db
    .insert(programStudi)
    .values({ kode: 'HA', nama: 'Prodi A Hardening', jenjang: 'D4' })
    .returning();
  const [prodiB] = await db
    .insert(programStudi)
    .values({ kode: 'HB', nama: 'Prodi B Hardening', jenjang: 'D4' })
    .returning();
  const [periode] = await db.insert(periodeAkademik).values({ id: '20271', nama: 'Ganjil 2027/2028' }).returning();

  const [kurA] = await db
    .insert(kurikulum)
    .values({
      kode: 'KUR-HA',
      nama: 'Kurikulum A',
      programStudiId: prodiA.id,
      semesterMulai: periode.id,
      jumlahSksLulus: 144,
      jumlahSksWajib: 120,
      jumlahSksPilihan: 24,
    })
    .returning();
  const [kurB] = await db
    .insert(kurikulum)
    .values({
      kode: 'KUR-HB',
      nama: 'Kurikulum B',
      programStudiId: prodiB.id,
      semesterMulai: periode.id,
      jumlahSksLulus: 144,
      jumlahSksWajib: 120,
      jumlahSksPilihan: 24,
    })
    .returning();

  const [mkA] = await db
    .insert(mataKuliah)
    .values({ programStudiId: prodiA.id, kode: 'MKA', nama: 'MK A', sksTotal: 3 })
    .returning();
  const [mkB] = await db
    .insert(mataKuliah)
    .values({ programStudiId: prodiB.id, kode: 'MKB', nama: 'MK B', sksTotal: 3 })
    .returning();

  const [cpmkA] = await db
    .insert(cpmk)
    .values({ mataKuliahId: mkA.id, kode: 'MKA-CPMK-001', deskripsi: 'CPMK A' })
    .returning();
  const [cpmkB] = await db
    .insert(cpmk)
    .values({ mataKuliahId: mkB.id, kode: 'MKB-CPMK-001', deskripsi: 'CPMK B' })
    .returning();

  const [cplA1] = await db
    .insert(cpl)
    .values({ programStudiId: prodiA.id, kode: 'CPL-A1', deskripsi: 'CPL A1', urutan: 1, aspek: 'pengetahuan' })
    .returning();
  const [cplA2] = await db
    .insert(cpl)
    .values({ programStudiId: prodiA.id, kode: 'CPL-A2', deskripsi: 'CPL A2', urutan: 2, aspek: 'pengetahuan' })
    .returning();
  const [cplB] = await db
    .insert(cpl)
    .values({ programStudiId: prodiB.id, kode: 'CPL-B1', deskripsi: 'CPL B1', urutan: 1, aspek: 'pengetahuan' })
    .returning();

  const [plA] = await db
    .insert(profilLulusan)
    .values({ programStudiId: prodiA.id, kode: 'PL-A1', deskripsi: 'PL A1', urutan: 1 })
    .returning();
  const [plB] = await db
    .insert(profilLulusan)
    .values({ programStudiId: prodiB.id, kode: 'PL-B1', deskripsi: 'PL B1', urutan: 1 })
    .returning();

  const [bkA] = await db
    .insert(bahanKajian)
    .values({ programStudiId: prodiA.id, kode: 'BK-A1', nama: 'BK A1', urutan: 1 })
    .returning();
  const [bkB] = await db
    .insert(bahanKajian)
    .values({ programStudiId: prodiB.id, kode: 'BK-B1', nama: 'BK B1', urutan: 1 })
    .returning();

  const [rpsA] = await db.insert(rps).values({ mataKuliahId: mkA.id, periodeId: periode.id }).returning();
  const [topikA] = await db.insert(rpsTopik).values({ rpsId: rpsA.id, pertemuanKe: 1, topik: 'Topik A' }).returning();

  return {
    prodiA,
    prodiB,
    periode,
    kurA,
    kurB,
    mkA,
    mkB,
    cpmkA,
    cpmkB,
    cplA1,
    cplA2,
    cplB,
    plA,
    plB,
    bkA,
    bkB,
    topikA,
  };
}

describe('Hardening OBE (review PR #895)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('RpsTopikCpmkService.create menolak CPMK lintas MK dan bobot invalid', async () => {
    const s = await seed();
    await expect(RpsTopikCpmkService.create({ rpsTopikId: s.topikA.id, cpmkId: s.cpmkB.id })).rejects.toThrow(
      'CPMK harus berasal dari mata kuliah yang sama dengan RPS',
    );
    await expect(
      RpsTopikCpmkService.create({ rpsTopikId: s.topikA.id, cpmkId: s.cpmkA.id, bobot: -5 }),
    ).rejects.toThrow('Bobot CPMK harus antara 0 dan 100');
    await expect(RpsTopikCpmkService.setForTopik(s.topikA.id, [{ cpmkId: s.cpmkA.id, bobot: -5 }])).rejects.toThrow(
      'Bobot CPMK harus antara 0 dan 100',
    );
  });

  it('Mapping atomik menolak bobot invalid, total >100, dan target lintas prodi', async () => {
    const s = await seed();
    await expect(CpmkCplMappingService.setForCpmk(s.cpmkA.id, [{ cplId: s.cplB.id }])).rejects.toThrow(
      'CPL harus berasal dari program studi yang sama dengan CPMK',
    );
    await expect(CpmkCplMappingService.setForCpmk(s.cpmkA.id, [{ cplId: s.cplA1.id, bobot: -1 }])).rejects.toThrow(
      'Bobot harus di antara 0 dan 100',
    );
    await expect(
      CpmkCplMappingService.setForCpmk(s.cpmkA.id, [
        { cplId: s.cplA1.id, bobot: 60 },
        { cplId: s.cplA2.id, bobot: 50 },
      ]),
    ).rejects.toThrow('Total bobot maksimal 100');
    await expect(CplMappingService.setForCpl(s.cplA1.id, [{ profilLulusanId: s.plB.id }])).rejects.toThrow(
      'Profil Lulusan harus berasal dari program studi yang sama dengan CPL',
    );
    await expect(BahanKajianCplMappingService.setForBahanKajian(s.bkA.id, [{ cplId: s.cplB.id }])).rejects.toThrow(
      'CPL harus berasal dari program studi yang sama dengan Bahan Kajian',
    );
  });

  it('Transisi versi kurikulum atomik: log status konsisten & double-approve ditolak', async () => {
    const s = await seed();
    const draft = await VersiKurikulumService.createDraft({ kurikulumId: s.kurA.id });
    const diajukan = await VersiKurikulumService.ajukan(draft.id, undefined, 'Ajukan');
    expect(diajukan.status).toBe('diajukan');

    const disetujui = await VersiKurikulumService.setujui(draft.id, undefined, 'OK');
    expect(disetujui.status).toBe('disetujui');
    await expect(VersiKurikulumService.setujui(draft.id, undefined, 'OK lagi')).rejects.toThrow(
      'Hanya versi berstatus diajukan/diperiksa yang dapat disetujui',
    );

    const logs = await db
      .select()
      .from(versiKurikulumStatusLog)
      .where(eq(versiKurikulumStatusLog.versiKurikulumId, draft.id));
    expect(logs.length).toBe(3);

    const kur = await db.query.kurikulum.findFirst({ where: eq(kurikulum.id, s.kurA.id) });
    expect(kur?.isAktif).toBe(true);
    expect(kur?.isLocked).toBe(true);

    const ver = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, draft.id) });
    expect(ver?.status).toBe('disetujui');
  });

  it('Prodi user tidak dapat menulis perangkat/mapping OBE prodi lain', async () => {
    const s = await seed();
    const token = await getAuthToken('prodi_hardening@test.com', 'prodi');
    const prodiUser = await db.query.users.findFirst({ where: eq(users.email, 'prodi_hardening@test.com') });
    expect(prodiUser).toBeTruthy();
    await db.insert(userProdiScopes).values({ userId: prodiUser!.id, programStudiId: s.prodiA.id });

    const foreignDraft = await postJson('/versi-kurikulum', token, { kurikulumId: s.kurB.id });
    expect(foreignDraft.status).toBe(403);

    const ownDraft = await postJson('/versi-kurikulum', token, { kurikulumId: s.kurA.id });
    expect(ownDraft.status).toBe(201);

    const foreignCpl = await putJson(`/cpl-mapping/cpl/${s.cplB.id}`, token, { items: [] });
    expect(foreignCpl.status).toBe(403);
    const foreignCpmk = await putJson(`/cpmk-cpl-mapping/cpmk/${s.cpmkB.id}`, token, { items: [] });
    expect(foreignCpmk.status).toBe(403);
    const foreignBk = await putJson(`/bahan-kajian-cpl-mapping/bahan-kajian/${s.bkB.id}`, token, { items: [] });
    expect(foreignBk.status).toBe(403);

    const ownCpl = await putJson(`/cpl-mapping/cpl/${s.cplA1.id}`, token, { items: [] });
    expect(ownCpl.status).toBe(200);
  });

  it('DELETE /rps-topik-cpmk/:id ditolak untuk dosen non-pengampu', async () => {
    const s = await seed();
    const mapping = await RpsTopikCpmkService.create({ rpsTopikId: s.topikA.id, cpmkId: s.cpmkA.id });
    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: s.mkA.id, periodeId: s.periode.id, namaKelas: 'HA-A' })
      .returning();
    const [dosenAmpu] = await db
      .insert(dosen)
      .values({
        nip: 'HARD-A',
        nama: 'Dosen Ampu Hardening',
        email: 'dosen_ampu_hardening@test.com',
        programStudiId: s.prodiA.id,
      })
      .returning();
    await db.insert(dosen).values({
      nip: 'HARD-B',
      nama: 'Dosen Lain Hardening',
      email: 'dosen_lain_hardening@test.com',
      programStudiId: s.prodiB.id,
    });
    await db.insert(dosenPengajarKelas).values({ dosenId: dosenAmpu.id, kelasKuliahId: kelas.id });

    const tokenAmpu = await getAuthToken('dosen_ampu_hardening@test.com', 'dosen');
    const tokenLain = await getAuthToken('dosen_lain_hardening@test.com', 'dosen');

    const deleteLain = await app.handle(
      new Request(`http://localhost/rps-topik-cpmk/${mapping.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenLain}` },
      }),
    );
    expect(deleteLain.status).toBe(403);

    const deleteAmpu = await app.handle(
      new Request(`http://localhost/rps-topik-cpmk/${mapping.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenAmpu}` },
      }),
    );
    expect(deleteAmpu.status).toBe(200);
  });
});
