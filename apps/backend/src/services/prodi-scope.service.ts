import { and, eq, inArray } from 'drizzle-orm';
import { mahasiswa, programStudi, userProdiScopes, users } from '../models/schema';
import { db } from '../utils/db';
import { canAccessAllProdi, hasRole } from '../utils/role';
import type { UserPayload, UserRole } from '../utils/types';

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class ProdiScopeService {
  static async getUserScopes(userId: number) {
    const rows = await db
      .select({
        id: userProdiScopes.id,
        programStudiId: userProdiScopes.programStudiId,
        kode: programStudi.kode,
        nama: programStudi.nama,
        jenjang: programStudi.jenjang,
      })
      .from(userProdiScopes)
      .innerJoin(programStudi, eq(userProdiScopes.programStudiId, programStudi.id))
      .where(eq(userProdiScopes.userId, userId));
    return rows;
  }

  static async setUserScopes(userId: number, prodiIds: number[], outerTx?: DbTx) {
    const uniqueIds = [...new Set(prodiIds.filter((id) => Number.isInteger(id) && id > 0))];
    const run = async (tx: DbTx) => {
      await tx.delete(userProdiScopes).where(eq(userProdiScopes.userId, userId));
      if (uniqueIds.length > 0) {
        await tx
          .insert(userProdiScopes)
          .values(uniqueIds.map((programStudiId) => ({ userId, programStudiId })))
          .onConflictDoNothing();
      }
      // Mirror kanonik → kolom legacy agar kedua store tidak drift (scope yang
      // dicabut tidak "hidup lagi" lewat `users.prodi_ids`).
      await tx.update(users).set({ prodiIds: uniqueIds }).where(eq(users.id, userId));
      return { userId, scopeCount: uniqueIds.length, prodiIds: uniqueIds };
    };
    return outerTx ? run(outerTx) : db.transaction(run);
  }

  /** Selaraskan kolom legacy `users.prodi_ids` dengan isi `user_prodi_scopes`. */
  private static async mirrorLegacyProdiIds(tx: DbTx, userId: number): Promise<void> {
    const rows = await tx
      .select({ programStudiId: userProdiScopes.programStudiId })
      .from(userProdiScopes)
      .where(eq(userProdiScopes.userId, userId));
    await tx
      .update(users)
      .set({ prodiIds: rows.map((r) => r.programStudiId) })
      .where(eq(users.id, userId));
  }

  static async addUserScope(userId: number, programStudiId: number) {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(userProdiScopes)
        .values({ userId, programStudiId })
        .onConflictDoNothing()
        .returning();
      await ProdiScopeService.mirrorLegacyProdiIds(tx, userId);
      return row || null;
    });
  }

  static async removeUserScope(userId: number, programStudiId: number) {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .delete(userProdiScopes)
        .where(and(eq(userProdiScopes.userId, userId), eq(userProdiScopes.programStudiId, programStudiId)))
        .returning();
      await ProdiScopeService.mirrorLegacyProdiIds(tx, userId);
      return row || null;
    });
  }

  static async toggleGlobalScope(userId: number, isGlobalScope: boolean) {
    const [row] = await db
      .update(users)
      .set({ isGlobalScope })
      .where(eq(users.id, userId))
      .returning({ id: users.id, isGlobalScope: users.isGlobalScope });
    return row || null;
  }

  /**
   * Returns the list of prodi IDs the user may access, or null if the user
   * has an unrestricted (global) scope. Empty array means "no access".
   */
  static async getUserAccessibleProdiIds(user: UserPayload | null): Promise<number[] | null> {
    if (!user) return [];
    if (canAccessAllProdi(user)) return null;
    const rows = await db
      .select({ programStudiId: userProdiScopes.programStudiId })
      .from(userProdiScopes)
      .where(eq(userProdiScopes.userId, user.id));
    return rows.map((r) => r.programStudiId);
  }

  static canScopeUnrestricted(user: UserPayload | null): boolean {
    return canAccessAllProdi(user);
  }

  /**
   * Scope prodi efektif (anti-lockout data lama): gabungan `user_prodi_scopes`
   * dan kolom legacy `users.prodi_ids`. Pola yang sama dipakai
   * `status-mahasiswa-access` & `document-signature` agar staf yang hanya
   * terisi di salah satu mekanisme tidak kehilangan akses. `null` = global.
   */
  static async getEffectiveProdiScopeIds(user: UserPayload | null): Promise<number[] | null> {
    if (!user) return [];
    if (canAccessAllProdi(user)) return null;
    const [scopeRows, legacyRows] = await Promise.all([
      db
        .select({ programStudiId: userProdiScopes.programStudiId })
        .from(userProdiScopes)
        .where(eq(userProdiScopes.userId, user.id)),
      db.select({ prodiIds: users.prodiIds }).from(users).where(eq(users.id, user.id)),
    ]);
    const result = new Set<number>(scopeRows.map((r) => r.programStudiId));
    const legacy = legacyRows[0]?.prodiIds;
    if (Array.isArray(legacy)) {
      for (const id of legacy) {
        if (typeof id === 'number') result.add(id);
      }
    }
    return [...result];
  }

  /**
   * True bila user boleh mengakses data mahasiswa pada program studi tertentu.
   * Admin/super_admin dan user ber-scope global selalu diizinkan.
   */
  static async canAccessProdi(user: UserPayload | null, programStudiId: number | null | undefined): Promise<boolean> {
    if (!user) return false;
    if (programStudiId == null) return false;
    if (canAccessAllProdi(user)) return true;
    const ids = await this.getUserAccessibleProdiIds(user);
    if (ids === null) return true;
    return ids.includes(programStudiId);
  }

  /**
   * Menegaskan seluruh mahasiswa (berdasarkan ID) berada dalam scope prodi user.
   * Melempar Error bila ada yang di luar jangkauan — dipakai endpoint tulis.
   */
  static async assertMahasiswaInScope(user: UserPayload | null, mahasiswaIds: number[]): Promise<void> {
    if (!user || mahasiswaIds.length === 0) return;
    if (canAccessAllProdi(user)) return;
    const uniqueIds = [...new Set(mahasiswaIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))];
    if (uniqueIds.length === 0) return;
    const rows = await db
      .select({ id: mahasiswa.id, programStudiId: mahasiswa.programStudiId })
      .from(mahasiswa)
      .where(inArray(mahasiswa.id, uniqueIds));
    const scoped = await this.getUserAccessibleProdiIds(user);
    const allowedIds = scoped === null ? null : new Set(scoped);
    const outOfScope = rows.filter((r) => allowedIds !== null && !allowedIds.has(r.programStudiId ?? -1));
    if (outOfScope.length > 0) {
      throw new Error('Akses ditolak. Ada data mahasiswa di luar lingkup prodi Anda.');
    }
  }
}
