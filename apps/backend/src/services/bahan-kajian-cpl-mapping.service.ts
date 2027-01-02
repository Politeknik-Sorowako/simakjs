import { and, eq, inArray } from 'drizzle-orm';
import { bahanKajian, bahanKajianCpl, cpl } from '../models/schema';
import { db } from '../utils/db';
import { assertValidObeWeights } from '../utils/obe-weight';

export interface CreateBahanKajianCplMappingDto {
  bahanKajianId: number;
  cplId: number;
  bobot?: number | null;
}

export class BahanKajianCplMappingService {
  static async getAll(bahanKajianId?: number, cplId?: number, prodiId?: number) {
    const conditions = [];
    if (bahanKajianId) conditions.push(eq(bahanKajianCpl.bahanKajianId, bahanKajianId));
    if (cplId) conditions.push(eq(bahanKajianCpl.cplId, cplId));

    if (prodiId) {
      const bkIds = await db.query.bahanKajian.findMany({
        where: eq(bahanKajian.programStudiId, prodiId),
        columns: { id: true },
      });
      const bkIdList = bkIds.map((bk) => bk.id);
      if (bkIdList.length === 0) return [];
      conditions.push(inArray(bahanKajianCpl.bahanKajianId, bkIdList));
    }

    return db.query.bahanKajianCpl.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: {
        bahanKajian: true,
        cpl: true,
      },
    });
  }

  static async create(data: CreateBahanKajianCplMappingDto) {
    const [newData] = await db
      .insert(bahanKajianCpl)
      .values({ ...data, bobot: data.bobot ? data.bobot.toString() : null })
      .returning();
    return newData;
  }

  static async delete(id: number) {
    const [deleted] = await db.delete(bahanKajianCpl).where(eq(bahanKajianCpl.id, id)).returning();
    return deleted || null;
  }

  static async getBahanKajianProdiId(bahanKajianId: number): Promise<number | null> {
    const row = await db.query.bahanKajian.findFirst({
      where: eq(bahanKajian.id, bahanKajianId),
      columns: { programStudiId: true },
    });
    return row?.programStudiId ?? null;
  }

  /** Ganti seluruh pemetaan CPL untuk satu Bahan Kajian secara atomik. Bobot kosong = merata. */
  static async setForBahanKajian(bahanKajianId: number, items: { cplId: number; bobot?: number | null }[]) {
    const parent = await db.query.bahanKajian.findFirst({ where: eq(bahanKajian.id, bahanKajianId) });
    if (!parent) throw new Error('Bahan Kajian tidak ditemukan');
    assertValidObeWeights(items);
    const uniqueIds = [...new Set(items.map((i) => i.cplId))];
    if (uniqueIds.length !== items.length) throw new Error('CPL duplikat dalam satu Bahan Kajian');
    if (uniqueIds.length > 0) {
      const found = await db
        .select({ id: cpl.id, programStudiId: cpl.programStudiId })
        .from(cpl)
        .where(inArray(cpl.id, uniqueIds));
      if (found.length !== uniqueIds.length) throw new Error('Sebagian CPL tidak ditemukan');
      if (found.some((c) => c.programStudiId !== parent.programStudiId)) {
        throw new Error('CPL harus berasal dari program studi yang sama dengan Bahan Kajian');
      }
    }
    return db.transaction(async (tx) => {
      await tx.delete(bahanKajianCpl).where(eq(bahanKajianCpl.bahanKajianId, bahanKajianId));
      if (items.length === 0) return [];
      return tx
        .insert(bahanKajianCpl)
        .values(
          items.map((i) => ({
            bahanKajianId,
            cplId: i.cplId,
            bobot: i.bobot === null || i.bobot === undefined ? null : String(i.bobot),
          })),
        )
        .returning();
    });
  }

  static async getMatriks(prodiId: number) {
    const allBk = await db.query.bahanKajian.findMany({
      where: eq(bahanKajian.programStudiId, prodiId),
      orderBy: bahanKajian.urutan,
    });

    const allCpl = await db.query.cpl.findMany({
      where: eq(cpl.programStudiId, prodiId),
      orderBy: cpl.urutan,
    });

    const bkIds = allBk.map((bk) => bk.id);
    const cplIds = allCpl.map((c) => c.id);

    if (bkIds.length === 0 || cplIds.length === 0) {
      return { bk: allBk, cpl: allCpl, matriks: [] };
    }

    const mappings = await db.query.bahanKajianCpl.findMany({
      where: and(inArray(bahanKajianCpl.bahanKajianId, bkIds), inArray(bahanKajianCpl.cplId, cplIds)),
      with: {
        bahanKajian: true,
        cpl: true,
      },
    });

    const matriks: {
      bk: (typeof allBk)[0];
      bobotPerCpl: { cplId: number; bobot: number }[];
    }[] = allBk.map((bk) => {
      const bobotPerCpl = allCpl.map((c) => {
        const mapping = mappings.find((m) => m.bahanKajianId === bk.id && m.cplId === c.id);
        const rawBobot = mapping ? parseFloat(mapping.bobot || '0') : 0;
        const totalBobotBk = allCpl
          .map((c2) => {
            const m2 = mappings.find((m) => m.bahanKajianId === bk.id && m.cplId === c2.id);
            return m2 ? parseFloat(m2.bobot || '0') : 0;
          })
          .reduce((s, v) => s + v, 0);

        return {
          cplId: c.id,
          bobot: totalBobotBk > 0 ? rawBobot / totalBobotBk : allCpl.length > 0 ? 1 / allCpl.length : 0,
        };
      });
      return { bk: bk, bobotPerCpl };
    });

    return { bk: allBk, cpl: allCpl, matriks };
  }
}
