import { RpsTopikCpmkService } from '../services/rps-topik-cpmk.service';
import { getTopikRpsMataKuliah, guardMkScope, RPS_EDITOR_ROLES } from '../utils/dosen-scope';
import { hasRole, isStaff } from '../utils/role';
import { AuthContext } from '../utils/types';

export class RpsTopikCpmkController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const topikId = query.topikId ? parseInt(query.topikId) : undefined;
    const cpmkId = query.cpmkId ? parseInt(query.cpmkId) : undefined;
    return RpsTopikCpmkService.getAll(topikId, cpmkId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const info = await getTopikRpsMataKuliah(body.rpsTopikId);
    if (!info) {
      set.status = 404;
      return { error: 'Topik RPS tidak ditemukan' };
    }
    const scopeError = await guardMkScope(user, info.mataKuliahId, info.periodeId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    try {
      const created = await RpsTopikCpmkService.create(body);
      set.status = 201;
      return created;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setForTopik({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const topikId = parseInt(params.topikId);
    const info = await getTopikRpsMataKuliah(topikId);
    if (!info) {
      set.status = 404;
      return { error: 'Topik RPS tidak ditemukan' };
    }
    const scopeError = await guardMkScope(user, info.mataKuliahId, info.periodeId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    try {
      const result = await RpsTopikCpmkService.setForTopik(topikId, body.items);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async delete({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mappingId = parseInt(params.id);
    const mapping = await RpsTopikCpmkService.getById(mappingId);
    if (!mapping) {
      set.status = 404;
      return { error: 'Mapping tidak ditemukan' };
    }
    const info = await getTopikRpsMataKuliah(mapping.rpsTopikId);
    if (!info) {
      set.status = 404;
      return { error: 'Topik RPS tidak ditemukan' };
    }
    const scopeError = await guardMkScope(user, info.mataKuliahId, info.periodeId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    const deleted = await RpsTopikCpmkService.delete(mappingId);
    if (!deleted) {
      set.status = 404;
      return { error: 'Mapping tidak ditemukan' };
    }
    return { message: 'Mapping topik ke CPMK berhasil dihapus' };
  }
}
