import { and, eq, inArray } from 'drizzle-orm';
import { cpmk, rpsTopik, rpsTopikCpmk } from '../models/schema';
import { db } from '../utils/db';

export interface RpsTopikCpmkInput {
  cpmkId: number;
  bobot?: number | null;
}

export class RpsTopikCpmkService {
  static async getAll(topikId?: number, cpmkId?: number) {
    const conditions = [];
    if (topikId) conditions.push(eq(rpsTopikCpmk.rpsTopikId, topikId));
    if (cpmkId) conditions.push(eq(rpsTopikCpmk.cpmkId, cpmkId));
    return db.query.rpsTopikCpmk.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: { cpmk: true },
      orderBy: (m, { asc }) => [asc(m.id)],
    });
  }

  static async getByTopik(topikId: number) {
    return db.query.rpsTopikCpmk.findMany({
      where: eq(rpsTopikCpmk.rpsTopikId, topikId),
      with: { cpmk: true },
      orderBy: (m, { asc }) => [asc(m.id)],
    });
  }

  static async getById(id: number) {
    return db.query.rpsTopikCpmk.findFirst({ where: eq(rpsTopikCpmk.id, id) });
  }

  static async create(data: { rpsTopikId: number; cpmkId: number; bobot?: number | null }) {
    const topik = await db.query.rpsTopik.findFirst({
      where: eq(rpsTopik.id, data.rpsTopikId),
      with: { rps: true },
    });
    if (!topik) throw new Error('Topik RPS tidak ditemukan');

    const parentCpmk = await db.query.cpmk.findFirst({ where: eq(cpmk.id, data.cpmkId) });
    if (!parentCpmk) throw new Error('CPMK tidak ditemukan');
    if (parentCpmk.mataKuliahId !== topik.rps.mataKuliahId) {
      throw new Error('CPMK harus berasal dari mata kuliah yang sama dengan RPS');
    }

    if (data.bobot !== undefined && data.bobot !== null) {
      const bobot = Number(data.bobot);
      if (!Number.isFinite(bobot) || bobot < 0 || bobot > 100) {
        throw new Error('Bobot CPMK harus antara 0 dan 100');
      }
    }

    const existing = await db.query.rpsTopikCpmk.findFirst({
      where: and(eq(rpsTopikCpmk.rpsTopikId, data.rpsTopikId), eq(rpsTopikCpmk.cpmkId, data.cpmkId)),
    });
    if (existing) throw new Error('CPMK sudah dipetakan ke topik ini');
    const [created] = await db
      .insert(rpsTopikCpmk)
      .values({
        rpsTopikId: data.rpsTopikId,
        cpmkId: data.cpmkId,
        bobot: data.bobot === undefined || data.bobot === null ? null : String(data.bobot),
      })
      .returning();
    return created;
  }

  static async delete(id: number) {
    const [deleted] = await db.delete(rpsTopikCpmk).where(eq(rpsTopikCpmk.id, id)).returning();
    return deleted || null;
  }

  /**
   * Ganti seluruh pemetaan CPMK untuk satu topik (transaction). Validasi:
   * - CPMK harus milik mata kuliah topik yang sama;
   * - bila ada bobot diisi, total bobot tidak boleh melebihi 100.
   */
  static async setForTopik(topikId: number, items: RpsTopikCpmkInput[]) {
    const topik = await db.query.rpsTopik.findFirst({
      where: eq(rpsTopik.id, topikId),
      with: { rps: true },
    });
    if (!topik) throw new Error('Topik RPS tidak ditemukan');

    const uniqueIds = [...new Set(items.map((i) => i.cpmkId))];
    if (uniqueIds.length !== items.length) throw new Error('CPMK duplikat dalam satu topik');

    if (uniqueIds.length > 0) {
      const found = await db
        .select({ id: cpmk.id, mataKuliahId: cpmk.mataKuliahId })
        .from(cpmk)
        .where(inArray(cpmk.id, uniqueIds));
      if (found.length !== uniqueIds.length) throw new Error('Sebagian CPMK tidak ditemukan');
      const mkId = topik.rps.mataKuliahId;
      if (found.some((c) => c.mataKuliahId !== mkId)) {
        throw new Error('CPMK harus berasal dari mata kuliah yang sama dengan RPS');
      }
    }

    const filled = items.filter((i) => i.bobot !== null && i.bobot !== undefined);
    if (filled.length > 0) {
      const total = filled.reduce((s, i) => s + Number(i.bobot), 0);
      if (total > 100) throw new Error('Total bobot CPMK per topik maksimal 100');
    }
    for (const item of filled) {
      const bobot = Number(item.bobot);
      if (!Number.isFinite(bobot) || bobot < 0 || bobot > 100) {
        throw new Error('Bobot CPMK harus antara 0 dan 100');
      }
    }

    return db.transaction(async (tx) => {
      await tx.delete(rpsTopikCpmk).where(eq(rpsTopikCpmk.rpsTopikId, topikId));
      if (items.length === 0) return [];
      const inserted = await tx
        .insert(rpsTopikCpmk)
        .values(
          items.map((i) => ({
            rpsTopikId: topikId,
            cpmkId: i.cpmkId,
            bobot: i.bobot === undefined || i.bobot === null ? null : String(i.bobot),
          })),
        )
        .returning();
      return inserted;
    });
  }
}
