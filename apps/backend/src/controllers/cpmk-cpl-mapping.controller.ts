import { CpmkCplMappingService } from '../services/cpmk-cpl-mapping.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { guardMkScope } from '../utils/dosen-scope';
import { hasRole, isAdminOrProdi, isAdminOrProdiOrDosen } from '../utils/role';
import { AuthContext } from '../utils/types';

export class CpmkCplMappingController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, getCurrentUser }: AuthContext): Promise<any> {
    await getCurrentUser();
    const cpmkId = query.cpmkId ? parseInt(query.cpmkId) : undefined;
    const cplId = query.cplId ? parseInt(query.cplId) : undefined;
    return await CpmkCplMappingService.getAll(cpmkId, cplId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!isAdminOrProdiOrDosen(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const newData = await CpmkCplMappingService.create(body);
    set.status = 201;
    return newData;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setForCpmk({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!isAdminOrProdiOrDosen(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const cpmkId = parseInt(params.cpmkId);
    const ctx = await CpmkCplMappingService.getCpmkScopeContext(cpmkId);
    if (ctx) {
      const scopeError = await guardMkScope(user, ctx.mataKuliahId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
      if (hasRole(user, ['prodi', 'kaprodi']) && !(await ProdiScopeService.canAccessProdi(user, ctx.programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Data di luar lingkup prodi Anda.' };
      }
    }
    try {
      const result = await CpmkCplMappingService.setForCpmk(cpmkId, body.items);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async delete({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!isAdminOrProdi(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const deleted = await CpmkCplMappingService.delete(parseInt(params.id));
    if (!deleted) {
      set.status = 404;
      return { error: 'Data tidak ditemukan' };
    }
    return { message: 'Mapping berhasil dihapus' };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMatriks({ query, getCurrentUser }: AuthContext): Promise<any> {
    await getCurrentUser();
    const kurikulumId = parseInt(query.kurikulumId);
    if (!kurikulumId) {
      return { error: 'kurikulumId diperlukan' };
    }
    return await CpmkCplMappingService.getMatriks(kurikulumId);
  }
}
