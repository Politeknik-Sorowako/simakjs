import { DosenPengajarService } from '../services/dosen-pengajar.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { getDosenIdByEmail, isPrivilegedScope, RPS_EDITOR_ROLES } from '../utils/dosen-scope';
import { canAccessAllProdi, hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

export class DosenPengajarController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 10;
    const kelasKuliahId = query?.kelasKuliahId ? parseInt(query.kelasKuliahId) : undefined;
    let dosenId = query?.dosenId ? parseInt(query.dosenId) : undefined;
    const periodeId = query?.periodeId || undefined;
    const currentOnly = query?.currentOnly === true || query?.currentOnly === 'true';

    if (getCurrentUser) {
      const user = await getCurrentUser();
      if (user && hasRole(user, ['dosen', 'instruktur'])) {
        const userDosenId = await getDosenIdByEmail(user.email);
        if (!userDosenId) {
          return {
            data: [],
            meta: {
              total: 0,
              page,
              limit,
              totalPages: 0,
            },
          };
        }
        dosenId = userDosenId;
      }
    }

    return await DosenPengajarService.getAll(page, limit, kelasKuliahId, dosenId, periodeId, currentOnly);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMyCourses({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin', 'dosen', 'instruktur', 'prodi', 'kaprodi'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const scope: 'mine' | 'catalog' = query?.scope === 'catalog' ? 'catalog' : 'mine';
      const periodeId = query?.periodeId ? String(query.periodeId) : undefined;
      const programStudiId = query?.programStudiId ? parseInt(String(query.programStudiId), 10) : undefined;
      const search = query?.search ? String(query.search) : undefined;
      const rpsFilter: 'all' | 'ready' | 'empty' =
        query?.rpsFilter === 'ready' || query?.rpsFilter === 'empty' ? query.rpsFilter : 'all';

      const privileged = isPrivilegedScope(user);
      const canUserEditRpsRole = hasRole(user, RPS_EDITOR_ROLES);
      const isAdminEditor = privileged && canUserEditRpsRole;

      let targetDosenId: number | null = null;
      if (privileged && query?.dosenId) {
        const parsed = parseInt(String(query.dosenId), 10);
        targetDosenId = Number.isNaN(parsed) ? null : parsed;
      } else {
        targetDosenId = await getDosenIdByEmail(user.email);
      }

      return await DosenPengajarService.getTeachingCoursesCatalog({
        dosenId: targetDosenId,
        scope,
        periodeId,
        programStudiId: programStudiId && !Number.isNaN(programStudiId) ? programStudiId : undefined,
        search,
        rpsFilter,
        isAdminEditor,
        canUserEditRpsRole,
      });
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar mata kuliah diampu' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'dosen', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    try {
      if (!canAccessAllProdi(user)) {
        const kelasProdiId = await DosenPengajarService.getKelasProdiId(body.kelasKuliahId);
        if (kelasProdiId === undefined) {
          set.status = 404;
          return { error: 'Kelas kuliah tidak ditemukan.' };
        }
        if (hasRole(user, ['prodi', 'kaprodi'])) {
          const scopeIds = await ProdiScopeService.getEffectiveProdiScopeIds(user);
          if (scopeIds !== null && (kelasProdiId === null || !scopeIds.includes(kelasProdiId))) {
            set.status = 403;
            return { error: 'Akses ditolak. Kelas kuliah berada di luar lingkup program studi Anda.' };
          }
        } else if (hasRole(user, ['dosen'])) {
          const userDosenId = await getDosenIdByEmail(user.email);
          if (!userDosenId || userDosenId !== body.dosenId) {
            set.status = 403;
            return { error: 'Akses ditolak.' };
          }
        }
      }
      const newPlotting = await DosenPengajarService.create(body);
      set.status = 201;
      return newPlotting;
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
    if (!hasRole(user, ['admin', 'super_admin', 'dosen', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const plottingId = parseInt(params.id, 10);
    if (Number.isNaN(plottingId)) {
      set.status = 400;
      return { error: 'ID plotting tidak valid' };
    }
    if (!canAccessAllProdi(user)) {
      const ctx = await DosenPengajarService.getPlottingContext(plottingId);
      if (!ctx) {
        set.status = 404;
        return { error: 'Data tidak ditemukan' };
      }
      if (hasRole(user, ['prodi', 'kaprodi'])) {
        const scopeIds = await ProdiScopeService.getEffectiveProdiScopeIds(user);
        if (scopeIds !== null && (ctx.programStudiId === null || !scopeIds.includes(ctx.programStudiId))) {
          set.status = 403;
          return { error: 'Akses ditolak. Kelas kuliah berada di luar lingkup program studi Anda.' };
        }
      } else if (hasRole(user, ['dosen'])) {
        const userDosenId = await getDosenIdByEmail(user.email);
        if (!userDosenId || userDosenId !== ctx.dosenId) {
          set.status = 403;
          return { error: 'Akses ditolak.' };
        }
      }
    }
    const deleted = await DosenPengajarService.delete(plottingId);
    if (!deleted) {
      set.status = 404;
      return { error: 'Data tidak ditemukan' };
    }
    return { message: 'Plotting dosen berhasil dihapus' };
  }
}
