import { beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  bahanKajian,
  cpl,
  cplBaku,
  cplProfilLulusan,
  cpmk,
  cpmkCpl,
  kurikulum,
  kurikulumMataKuliah,
  mataKuliah,
  periodeAkademik,
  profilLulusan,
  programStudi,
  rps,
  rpsTopik,
  versiKurikulum,
} from '../models/schema';
import { BahanKajianCplMappingService } from '../services/bahan-kajian-cpl-mapping.service';
import { CplService } from '../services/cpl.service';
import { CplMappingService } from '../services/cpl-mapping.service';
import { CpmkService } from '../services/cpmk.service';
import { CpmkCplMappingService } from '../services/cpmk-cpl-mapping.service';
import { ObeReportService } from '../services/obe-report.service';
import { ProfilLulusanService } from '../services/profil-lulusan.service';
import { RpsTopikCpmkService } from '../services/rps-topik-cpmk.service';
import { SubCpmkService } from '../services/sub-cpmk.service';
import { VersiKurikulumService } from '../services/versi-kurikulum.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

async function seedProdi() {
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: 'TI-OBE-X', nama: 'Teknik Informatika X', jenjang: 'D4' })
    .returning();
  return prodi;
}

describe('OBE relasi berbobot: RPS→CPMK→CPL→PL', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('CPL aspek SN-DIKTI & adopsi butir baku', async () => {
    const prodi = await seedProdi();
    let baku = await db.query.cplBaku.findFirst({
      where: and(eq(cplBaku.aspek, 'sikap'), eq(cplBaku.jenjang, 'SEMUA')),
    });
    if (!baku) {
      [baku] = await db
        .insert(cplBaku)
        .values({
          aspek: 'sikap',
          jenjang: 'SEMUA',
          kode: 'S1',
          deskripsi: 'Bertakwa kepada Tuhan Yang Maha Esa.',
          rujukan: 'SN-DIKTI',
          urutan: 1,
        })
        .returning();
    }
    expect(baku).toBeTruthy();

    const cplSikap = await CplService.create({
      programStudiId: prodi.id,
      kode: 'X',
      deskripsi: 'X',
      urutan: 1,
      aspek: 'sikap',
      cplBakuId: baku!.id,
    });
    expect(cplSikap.aspek).toBe('sikap');
    expect(cplSikap.sumber).toBe('sn_dikti');
    expect(cplSikap.kode).toBe(baku!.kode);

    const cplPen = await CplService.create({
      programStudiId: prodi.id,
      kode: 'CPL-P',
      deskripsi: 'Pengetahuan khusus',
      urutan: 2,
      aspek: 'pengetahuan',
    });
    expect(cplPen.sumber).toBe('prodi');
  });

  it('pivot topik→CPMK berbobot dan getObeMap ternormalisasi', async () => {
    const prodi = await seedProdi();
    const [per] = await db.insert(periodeAkademik).values({ id: '20261', nama: 'Ganjil 2026' }).returning();
    const [kur] = await db
      .insert(kurikulum)
      .values({
        kode: 'KUR-X',
        nama: 'Kurikulum X',
        programStudiId: prodi.id,
        semesterMulai: per.id,
        jumlahSksLulus: 144,
        jumlahSksWajib: 120,
        jumlahSksPilihan: 24,
      })
      .returning();
    const [mk] = await db
      .insert(mataKuliah)
      .values({ programStudiId: prodi.id, kode: 'MK-X', nama: 'Mata Kuliah X', sksTotal: 3 })
      .returning();
    await db
      .insert(kurikulumMataKuliah)
      .values({ kurikulumId: kur.id, mataKuliahId: mk.id, semester: 1, sksMataKuliah: 3 });

    const [pl] = await db
      .insert(profilLulusan)
      .values({ programStudiId: prodi.id, kode: 'PL-1', deskripsi: 'Profil 1', urutan: 1 })
      .returning();
    const [c1] = await db
      .insert(cpl)
      .values({ programStudiId: prodi.id, kode: 'CPL-1', deskripsi: 'CPL 1', urutan: 1, aspek: 'pengetahuan' })
      .returning();
    const [c2] = await db
      .insert(cpl)
      .values({ programStudiId: prodi.id, kode: 'CPL-2', deskripsi: 'CPL 2', urutan: 2, aspek: 'sikap' })
      .returning();
    await db.insert(cplProfilLulusan).values({ cplId: c1.id, profilLulusanId: pl.id, bobot: '100' });

    const [cm1] = await db
      .insert(cpmk)
      .values({ mataKuliahId: mk.id, kode: 'CPMK-1', deskripsi: 'CPMK 1' })
      .returning();
    const [cm2] = await db
      .insert(cpmk)
      .values({ mataKuliahId: mk.id, kode: 'CPMK-2', deskripsi: 'CPMK 2' })
      .returning();
    await db.insert(cpmkCpl).values([
      { cpmkId: cm1.id, cplId: c1.id, bobot: '60' },
      { cpmkId: cm1.id, cplId: c2.id, bobot: '40' },
    ]);

    const [rpsRow] = await db
      .insert(rps)
      .values({ mataKuliahId: mk.id, periodeId: per.id, deskripsi: 'RPS X' })
      .returning();
    const [topik] = await db
      .insert(rpsTopik)
      .values({ rpsId: rpsRow.id, pertemuanKe: 1, topik: 'Pengenalan' })
      .returning();

    await RpsTopikCpmkService.setForTopik(topik.id, [
      { cpmkId: cm1.id, bobot: 70 },
      { cpmkId: cm2.id, bobot: 30 },
    ]);
    const mappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(mappings.length).toBe(2);

    await expect(RpsTopikCpmkService.setForTopik(topik.id, [{ cpmkId: cm1.id, bobot: 120 }])).rejects.toThrow(
      'Total bobot CPMK per topik maksimal 100',
    );

    const map = await ObeReportService.getObeMap(prodi.id, per.id);
    expect(map.kurikulum?.id).toBe(kur.id);
    const mapTopik = map.rps.find((r) => r.id === rpsRow.id)?.topik.find((t) => t.id === topik.id);
    expect(mapTopik?.bobotKeCpmk.length).toBe(2);
    const sumNorm = mapTopik!.bobotKeCpmk.reduce((s, b) => s + b.normalized, 0);
    expect(sumNorm).toBeCloseTo(1, 5);
    const cpmk1 = map.cpmk.find((c) => c.id === cm1.id);
    expect(cpmk1?.bobotKeCpl.map((b) => b.normalized)).toEqual([0.6, 0.4]);
  });

  it('versi kurikulum: draft -> ajukan (snapshot) -> setujui', async () => {
    const prodi = await seedProdi();
    const [per] = await db.insert(periodeAkademik).values({ id: '20262', nama: 'Genap 2026' }).returning();
    const [kur] = await db
      .insert(kurikulum)
      .values({
        kode: 'KUR-Y',
        nama: 'Kurikulum Y',
        programStudiId: prodi.id,
        semesterMulai: per.id,
        jumlahSksLulus: 144,
        jumlahSksWajib: 120,
        jumlahSksPilihan: 24,
      })
      .returning();

    const draft = await VersiKurikulumService.createDraft({ kurikulumId: kur.id });
    expect(draft.status).toBe('draft');
    const diajukan = await VersiKurikulumService.ajukan(draft.id, undefined, 'Ajukan');
    expect(diajukan.status).toBe('diajukan');
    expect(diajukan.snapshotJson).toBeTruthy();
    const disetujui = await VersiKurikulumService.setujui(draft.id, undefined, 'OK');
    expect(disetujui.status).toBe('disetujui');

    const kurAfter = await db.query.kurikulum.findFirst({ where: eq(kurikulum.id, kur.id) });
    expect(kurAfter?.isAktif).toBe(true);
    expect(kurAfter?.isLocked).toBe(true);

    const versiRow = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, draft.id) });
    expect(versiRow?.snapshotJson).toBeTruthy();
  });

  it('kodifikasi otomatis & setForCpmk atomik (bobot kosong = merata)', async () => {
    const prodi = await seedProdi();
    const [mk] = await db
      .insert(mataKuliah)
      .values({ programStudiId: prodi.id, kode: 'MKX', nama: 'MK X', sksTotal: 3 })
      .returning();

    const pl1 = await ProfilLulusanService.create({ programStudiId: prodi.id, kode: '', deskripsi: 'PL 1' });
    const pl2 = await ProfilLulusanService.create({ programStudiId: prodi.id, kode: '  ', deskripsi: 'PL 2' });
    expect(pl1.kode).toBe('PL-001');
    expect(pl2.kode).toBe('PL-002');

    const c1 = await CplService.create({
      programStudiId: prodi.id,
      kode: '',
      deskripsi: 'CPL 1',
      aspek: 'pengetahuan',
    });
    const c2 = await CplService.create({ programStudiId: prodi.id, kode: '', deskripsi: 'CPL 2', aspek: 'sikap' });
    expect(c1.kode).toBe('CPL-001');
    expect(c2.kode).toBe('CPL-002');

    const cm1 = await CpmkService.create({ mataKuliahId: mk.id, kode: '', deskripsi: 'CPMK 1' });
    const cm2 = await CpmkService.create({ mataKuliahId: mk.id, kode: '', deskripsi: 'CPMK 2' });
    expect(cm1.kode).toBe('MKX-CPMK-001');
    expect(cm2.kode).toBe('MKX-CPMK-002');

    const sc1 = await SubCpmkService.create({ cpmkId: cm1.id, kode: '', deskripsi: 'Sub 1' });
    expect(sc1.kode).toBe('MKX-CPMK-001.001');

    await CpmkCplMappingService.setForCpmk(cm1.id, [
      { cplId: c1.id, bobot: null },
      { cplId: c2.id, bobot: 40 },
    ]);
    const mappings = await CpmkCplMappingService.getAll(cm1.id);
    expect(mappings.length).toBe(2);
    expect(mappings.find((m) => m.cplId === c1.id)?.bobot).toBeNull();
    expect(Number(mappings.find((m) => m.cplId === c2.id)?.bobot)).toBe(40);

    // replace-all: simpan ulang hanya c2 → c1 terhapus
    await CpmkCplMappingService.setForCpmk(cm1.id, [{ cplId: c2.id, bobot: null }]);
    const after = await CpmkCplMappingService.getAll(cm1.id);
    expect(after.length).toBe(1);
    expect(after[0].cplId).toBe(c2.id);
  });

  it('setForCpl & setForBahanKajian atomik (bobot kosong = merata)', async () => {
    const prodi = await seedProdi();
    const [pl] = await db
      .insert(profilLulusan)
      .values({ programStudiId: prodi.id, kode: 'PL-A', deskripsi: 'PL A', urutan: 1 })
      .returning();
    const [c1] = await db
      .insert(cpl)
      .values({ programStudiId: prodi.id, kode: 'CPL-A', deskripsi: 'CPL A', urutan: 1, aspek: 'pengetahuan' })
      .returning();
    const [c2] = await db
      .insert(cpl)
      .values({ programStudiId: prodi.id, kode: 'CPL-B', deskripsi: 'CPL B', urutan: 2, aspek: 'sikap' })
      .returning();
    const [bk] = await db
      .insert(bahanKajian)
      .values({ programStudiId: prodi.id, kode: 'BK-A', nama: 'Bahan A', urutan: 1 })
      .returning();

    await CplMappingService.setForCpl(c1.id, [{ profilLulusanId: pl.id, bobot: null }]);
    const cplMaps = await CplMappingService.getAll(undefined, c1.id);
    expect(cplMaps.length).toBe(1);
    expect(cplMaps[0].bobot).toBeNull();

    await BahanKajianCplMappingService.setForBahanKajian(bk.id, [
      { cplId: c1.id, bobot: null },
      { cplId: c2.id, bobot: 25 },
    ]);
    const bkMaps = await BahanKajianCplMappingService.getAll(bk.id);
    expect(bkMaps.length).toBe(2);
    expect(bkMaps.find((m) => m.cplId === c1.id)?.bobot).toBeNull();
    expect(Number(bkMaps.find((m) => m.cplId === c2.id)?.bobot)).toBe(25);

    // replace-all: simpan ulang hanya c2
    await BahanKajianCplMappingService.setForBahanKajian(bk.id, [{ cplId: c2.id, bobot: null }]);
    const after = await BahanKajianCplMappingService.getAll(bk.id);
    expect(after.length).toBe(1);
    expect(after[0].cplId).toBe(c2.id);
  });

  it('GET /cpmk menyertakan relasi mataKuliah, subCpmk, dan cplMappings', async () => {
    const prodi = await seedProdi();
    const [mk] = await db
      .insert(mataKuliah)
      .values({ programStudiId: prodi.id, kode: 'MKR', nama: 'MK Relasi', sksTotal: 3 })
      .returning();
    const [cRow] = await db
      .insert(cpl)
      .values({ programStudiId: prodi.id, kode: 'CPL-R', deskripsi: 'CPL Relasi', urutan: 1, aspek: 'pengetahuan' })
      .returning();
    const cm = await CpmkService.create({ mataKuliahId: mk.id, kode: '', deskripsi: 'CPMK Relasi' });
    await SubCpmkService.create({ cpmkId: cm.id, kode: '', deskripsi: 'Sub Relasi' });
    await CpmkCplMappingService.setForCpmk(cm.id, [{ cplId: cRow.id, bobot: null }]);

    const token = await getAuthToken('admin-cpmk-relasi@test.com', 'admin');
    const res = await app.handle(
      new Request(`http://localhost/cpmk?page=1&limit=10&mataKuliahId=${mk.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: Array<{
        id: number;
        mataKuliah?: { kode: string };
        subCpmk?: unknown[];
        cplMappings?: unknown[];
      }>;
    };
    const row = body.data.find((d) => d.id === cm.id);
    expect(row?.mataKuliah?.kode).toBe('MKR');
    expect(row?.subCpmk?.length).toBe(1);
    expect(row?.cplMappings?.length).toBe(1);
  });
});
