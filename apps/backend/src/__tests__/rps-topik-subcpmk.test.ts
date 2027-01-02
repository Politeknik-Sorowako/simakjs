import { beforeEach, describe, expect, it } from 'bun:test';
import { cpmk, mataKuliah, periodeAkademik, programStudi, rps, subCpmk } from '../models/schema';
import { ObeReportService } from '../services/obe-report.service';
import { RpsService } from '../services/rps.service';
import { RpsTopikCpmkService } from '../services/rps-topik-cpmk.service';
import { RpsTopikSubCpmkService } from '../services/rps-topik-sub-cpmk.service';
import { db } from '../utils/db';
import { clearDatabase } from './test-helper';

async function seedRps() {
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `PR${Date.now()}`, nama: 'Prodi Sub-CPMK', jenjang: 'D4' })
    .returning();
  const [periode] = await db.insert(periodeAkademik).values({ id: '20263', nama: 'Ganjil 2026/2027' }).returning();
  const [mk] = await db
    .insert(mataKuliah)
    .values({ programStudiId: prodi.id, kode: `MK${String(Date.now()).slice(-5)}`, nama: 'MK Sub', sksTotal: 3 })
    .returning();
  const [rpsRow] = await db
    .insert(rps)
    .values({ mataKuliahId: mk.id, periodeId: periode.id, deskripsi: 'RPS Sub' })
    .returning();
  const [c1] = await db
    .insert(cpmk)
    .values({ mataKuliahId: mk.id, kode: 'MK-CPMK-001', deskripsi: 'CPMK 1' })
    .returning();
  const [c2] = await db
    .insert(cpmk)
    .values({ mataKuliahId: mk.id, kode: 'MK-CPMK-002', deskripsi: 'CPMK 2' })
    .returning();
  const [sub1] = await db
    .insert(subCpmk)
    .values({ cpmkId: c1.id, kode: 'MK-CPMK-001.001', deskripsi: 'Sub 1', urutan: 1 })
    .returning();
  const [sub2] = await db
    .insert(subCpmk)
    .values({ cpmkId: c2.id, kode: 'MK-CPMK-002.001', deskripsi: 'Sub 2', urutan: 1 })
    .returning();
  return { prodi, periode, mk, rpsRow, c1, c2, sub1, sub2 };
}

describe('RPS topik → Sub-CPMK auto-link ke CPMK induk', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('memilih Sub-CPMK otomatis menambahkan CPMK induk ke pivot & getRps mengembalikan relasi', async () => {
    const { mk, periode, rpsRow, c1, sub1 } = await seedRps();

    const topik = await RpsService.addTopik(rpsRow.id, {
      pertemuanKe: 1,
      topik: 'Topik dengan Sub-CPMK',
      subCpmkId: sub1.id,
      cpmkItems: [],
    });

    const mappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(mappings.length).toBe(1);
    expect(mappings[0].cpmkId).toBe(c1.id);
    expect(mappings[0].bobot).toBeNull();

    const loaded = await RpsService.getRps(mk.id, periode.id);
    const loadedTopik = loaded?.topik.find((t) => t.id === topik.id);
    expect(loadedTopik?.subCpmkId).toBe(sub1.id);
    expect(loadedTopik?.subCpmkMappings.map((m) => m.subCpmkId)).toEqual([sub1.id]);
    expect(loadedTopik?.cpmkMappings.map((m) => m.cpmkId)).toContain(c1.id);

    const map = await ObeReportService.getObeMap(mk.programStudiId, periode.id);
    const mapTopik = map.rps.find((r) => r.id === rpsRow.id)?.topik.find((t) => t.id === topik.id);
    expect(mapTopik?.bobotKeCpmk.map((b) => b.cpmkId)).toContain(c1.id);
  });

  it('memindahkan Sub-CPMK melakukan rewiring CPMK induk lama yang auto-link', async () => {
    const { rpsRow, c2, sub1, sub2 } = await seedRps();
    const topik = await RpsService.addTopik(rpsRow.id, {
      pertemuanKe: 1,
      topik: 'Topik awal',
      subCpmkId: sub1.id,
    });

    await RpsService.updateTopik(topik.id, { subCpmkId: sub2.id });

    const mappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(mappings.map((m) => m.cpmkId)).toEqual([c2.id]);
    expect(mappings[0].bobot).toBeNull();
  });

  it('beberapa Sub-CPMK lintas CPMK disimpan dan CPMK induknya diturunkan otomatis', async () => {
    const { mk, periode, rpsRow, c1, c2, sub1, sub2 } = await seedRps();
    const topik = await RpsService.addTopik(rpsRow.id, {
      pertemuanKe: 1,
      topik: 'Topik multi Sub-CPMK',
      subCpmkIds: [sub1.id, sub2.id],
    });

    const subMappings = await RpsTopikSubCpmkService.getByTopik(topik.id);
    expect(subMappings.map((m) => m.subCpmkId).sort((a, b) => a - b)).toEqual([sub1.id, sub2.id].sort((a, b) => a - b));

    const cpmkMappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(cpmkMappings.map((m) => m.cpmkId).sort((a, b) => a - b)).toEqual([c1.id, c2.id].sort((a, b) => a - b));
    expect(cpmkMappings.every((m) => m.bobot === null)).toBe(true);

    const loaded = await RpsService.getRps(mk.id, periode.id);
    const loadedTopik = loaded?.topik.find((t) => t.id === topik.id);
    expect(loadedTopik?.subCpmkMappings.length).toBe(2);
    expect(loadedTopik?.cpmkMappings.length).toBe(2);

    await RpsService.updateTopik(topik.id, { subCpmkIds: [sub2.id, sub2.id] });
    const afterUpdate = await RpsTopikSubCpmkService.getByTopik(topik.id);
    expect(afterUpdate.map((m) => m.subCpmkId)).toEqual([sub2.id]);
    const cpmkAfter = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(cpmkAfter.map((m) => m.cpmkId)).toEqual([c2.id]);
  });

  it('kontribusi langsung ke CPMK tanpa Sub-CPMK tetap didukung', async () => {
    const { rpsRow, c2 } = await seedRps();
    const topik = await RpsService.addTopik(rpsRow.id, {
      pertemuanKe: 1,
      topik: 'Topik kontribusi langsung',
      cpmkItems: [{ cpmkId: c2.id, bobot: null }],
    });

    const mappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(mappings.map((m) => m.cpmkId)).toEqual([c2.id]);
    const subMappings = await RpsTopikSubCpmkService.getByTopik(topik.id);
    expect(subMappings.length).toBe(0);
  });

  it('cpmkItems eksplisit tetap dihormati dan induk Sub-CPMK tidak diduplikasi', async () => {
    const { rpsRow, c1, sub1 } = await seedRps();
    const topik = await RpsService.addTopik(rpsRow.id, {
      pertemuanKe: 1,
      topik: 'Topik berbobot',
      subCpmkId: sub1.id,
      cpmkItems: [{ cpmkId: c1.id, bobot: 75 }],
    });

    const mappings = await RpsTopikCpmkService.getByTopik(topik.id);
    expect(mappings.length).toBe(1);
    expect(mappings[0].cpmkId).toBe(c1.id);
    expect(Number(mappings[0].bobot)).toBe(75);
  });

  it('menolak Sub-CPMK dari mata kuliah lain', async () => {
    const { rpsRow } = await seedRps();
    const [prodiLain] = await db
      .insert(programStudi)
      .values({ kode: `PL${Date.now()}`, nama: 'Prodi Lain', jenjang: 'D4' })
      .returning();
    const [mkLain] = await db
      .insert(mataKuliah)
      .values({ programStudiId: prodiLain.id, kode: `ML${Date.now()}`, nama: 'MK Lain', sksTotal: 2 })
      .returning();
    const [cpmkLain] = await db
      .insert(cpmk)
      .values({ mataKuliahId: mkLain.id, kode: 'L-CPMK-001', deskripsi: 'CPMK Lain' })
      .returning();
    const [subLain] = await db
      .insert(subCpmk)
      .values({ cpmkId: cpmkLain.id, kode: 'L-CPMK-001.001', deskripsi: 'Sub Lain', urutan: 1 })
      .returning();

    await expect(
      RpsService.addTopik(rpsRow.id, {
        pertemuanKe: 1,
        topik: 'Topik invalid',
        subCpmkId: subLain.id,
      }),
    ).rejects.toThrow('Sub-CPMK harus berasal dari mata kuliah yang sama dengan RPS');
  });
});
