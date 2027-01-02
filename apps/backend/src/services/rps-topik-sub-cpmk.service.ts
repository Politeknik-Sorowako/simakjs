import { eq, inArray, sql } from 'drizzle-orm';
import { cpmk, rpsTopik, rpsTopikSubCpmk, subCpmk } from '../models/schema';
import { db } from '../utils/db';

export interface ResolvedSubCpmkSelection {
  /** ID Sub-CPMK unik sesuai urutan input. */
  subCpmkIds: number[];
  /** CPMK induk unik yang diturunkan dari Sub-CPMK terpilih. */
  parentCpmkIds: number[];
}

export class RpsTopikSubCpmkService {
  static async getByTopik(topikId: number) {
    return db.query.rpsTopikSubCpmk.findMany({
      where: eq(rpsTopikSubCpmk.rpsTopikId, topikId),
      with: { subCpmk: true },
      orderBy: (m, { asc }) => [asc(m.id)],
    });
  }

  static async getByTopikIds(topikIds: number[]) {
    if (topikIds.length === 0) return [];
    return db.query.rpsTopikSubCpmk.findMany({
      where: inArray(rpsTopikSubCpmk.rpsTopikId, topikIds),
      with: { subCpmk: true },
    });
  }

  /**
   * Validasi Sub-CPMK terpilih terhadap mata kuliah RPS dan turunkan CPMK induknya.
   */
  static async resolveSelection(mataKuliahId: number, subCpmkIds: number[]): Promise<ResolvedSubCpmkSelection> {
    const uniqueIds = [...new Set(subCpmkIds)];
    if (uniqueIds.length === 0) return { subCpmkIds: [], parentCpmkIds: [] };

    const rows = await db
      .select({ id: subCpmk.id, cpmkId: subCpmk.cpmkId, mataKuliahId: cpmk.mataKuliahId })
      .from(subCpmk)
      .innerJoin(cpmk, eq(subCpmk.cpmkId, cpmk.id))
      .where(inArray(subCpmk.id, uniqueIds));

    if (rows.length !== uniqueIds.length) throw new Error('Sebagian Sub-CPMK tidak ditemukan');
    if (rows.some((r) => r.mataKuliahId !== mataKuliahId)) {
      throw new Error('Sub-CPMK harus berasal dari mata kuliah yang sama dengan RPS');
    }

    const parentBySub = new Map(rows.map((r) => [r.id, r.cpmkId]));
    const orderedIds = uniqueIds.filter((id) => parentBySub.has(id));
    const parentIds = [...new Set(orderedIds.map((id) => parentBySub.get(id)!))];
    return { subCpmkIds: orderedIds, parentCpmkIds: parentIds };
  }

  /**
   * Ganti seluruh relasi topik → Sub-CPMK dalam transaksi.
   */
  static async setForTopik(topikId: number, subCpmkIds: number[]) {
    const topik = await db.query.rpsTopik.findFirst({
      where: eq(rpsTopik.id, topikId),
      with: { rps: true },
    });
    if (!topik) throw new Error('Topik RPS tidak ditemukan');

    const resolved = await this.resolveSelection(topik.rps.mataKuliahId, subCpmkIds);

    return db.transaction(async (tx) => {
      await tx.delete(rpsTopikSubCpmk).where(eq(rpsTopikSubCpmk.rpsTopikId, topikId));
      if (resolved.subCpmkIds.length === 0) return [];
      return tx
        .insert(rpsTopikSubCpmk)
        .values(resolved.subCpmkIds.map((subCpmkId) => ({ rpsTopikId: topikId, subCpmkId })))
        .returning();
    });
  }

  static async countBySubCpmk(subCpmkId: number) {
    const [row] = await db
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(rpsTopikSubCpmk)
      .where(eq(rpsTopikSubCpmk.subCpmkId, subCpmkId));
    return row?.total ?? 0;
  }
}
