import { eq, inArray } from 'drizzle-orm';
import { programStudi, users } from '../models/schema';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { isSuperAdminOrAdmin } from '../utils/role';
import { AuthContext } from '../utils/types';

export class ProdiScopeController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getScopes({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const userId = parseInt((params as Record<string, unknown>)?.userId as string);
    const scopes = await ProdiScopeService.getUserScopes(userId);
    return { data: scopes };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setScopes({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const userId = Number((params as Record<string, unknown>)?.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      set.status = 400;
      return { error: 'ID pengguna tidak valid' };
    }
    const prodiIds = (body as { prodiIds?: number[] })?.prodiIds ?? [];
    if (!Array.isArray(prodiIds) || prodiIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      set.status = 400;
      return { error: 'prodiIds harus berupa array of number ID' };
    }
    const uniqueProdiIds = [...new Set(prodiIds)];
    if (uniqueProdiIds.length > 0) {
      const found = await db
        .select({ id: programStudi.id })
        .from(programStudi)
        .where(inArray(programStudi.id, uniqueProdiIds));
      if (found.length !== uniqueProdiIds.length) {
        set.status = 400;
        return { error: 'Sebagian prodiIds tidak ditemukan' };
      }
    }
    // Jangan laporkan sukses palsu bila target user tidak ada (konsisten dengan
    // `PUT /users/:id/prodi-scope`).
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (!target) {
      set.status = 404;
      return { error: 'Pengguna tidak ditemukan' };
    }
    const result = await ProdiScopeService.setUserScopes(userId, uniqueProdiIds);
    return result;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async addScope({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const userId = parseInt((params as Record<string, unknown>)?.userId as string);
    const programStudiId = (body as { programStudiId?: number })?.programStudiId;
    if (!programStudiId) {
      set.status = 400;
      return { error: 'programStudiId wajib diisi' };
    }
    const row = await ProdiScopeService.addUserScope(userId, programStudiId);
    return row || { message: 'Scope sudah ada' };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async removeScope({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const userId = parseInt((params as Record<string, unknown>)?.userId as string);
    const programStudiId = parseInt((params as Record<string, unknown>)?.prodiId as string);
    const row = await ProdiScopeService.removeUserScope(userId, programStudiId);
    if (!row) {
      set.status = 404;
      return { error: 'Scope tidak ditemukan' };
    }
    return { message: 'Scope dihapus' };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async toggleGlobal({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const userId = parseInt((params as Record<string, unknown>)?.userId as string);
    const isGlobalScope = !!(body as { isGlobalScope?: boolean })?.isGlobalScope;
    const row = await ProdiScopeService.toggleGlobalScope(userId, isGlobalScope);
    if (!row) {
      set.status = 404;
      return { error: 'User tidak ditemukan' };
    }
    return row;
  }
}
