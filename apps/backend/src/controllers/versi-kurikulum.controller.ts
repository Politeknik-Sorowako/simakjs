import { ProdiScopeService } from '../services/prodi-scope.service';
import { VersiKurikulumService } from '../services/versi-kurikulum.service';
import { hasRole, isKurikulumTeam, isStaff, isWadir1 } from '../utils/role';
import { AuthContext } from '../utils/types';

export class VersiKurikulumController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getList({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const kurikulumId = query.kurikulumId ? parseInt(query.kurikulumId) : undefined;
    const prodiId = query.prodiId ? parseInt(query.prodiId) : undefined;
    return VersiKurikulumService.getList(kurikulumId, prodiId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getById({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const data = await VersiKurikulumService.getById(parseInt(params.id));
    if (!data) {
      set.status = 404;
      return { error: 'Versi kurikulum tidak ditemukan' };
    }
    return data;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async createDraft({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isKurikulumTeam(user)) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya tim kurikulum.' };
    }
    const prodiId = await VersiKurikulumService.getKurikulumProdiId(body.kurikulumId);
    if (prodiId == null) {
      set.status = 404;
      return { error: 'Kurikulum tidak ditemukan' };
    }
    if (!(await ProdiScopeService.canAccessProdi(user, prodiId))) {
      set.status = 403;
      return { error: 'Akses ditolak. Data di luar lingkup prodi Anda.' };
    }
    try {
      const created = await VersiKurikulumService.createDraft(body, user.id);
      set.status = 201;
      return created;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async ajukan({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isKurikulumTeam(user)) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya tim kurikulum.' };
    }
    const versiId = parseInt(params.id);
    const prodiId = await VersiKurikulumService.getVersiProdiId(versiId);
    if (prodiId == null) {
      set.status = 404;
      return { error: 'Versi kurikulum tidak ditemukan' };
    }
    if (!(await ProdiScopeService.canAccessProdi(user, prodiId))) {
      set.status = 403;
      return { error: 'Akses ditolak. Data di luar lingkup prodi Anda.' };
    }
    try {
      return await VersiKurikulumService.ajukan(versiId, user.id, body?.catatan);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setujui({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isWadir1(user) && !hasRole(user, ['admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Wakil Direktur 1.' };
    }
    try {
      return await VersiKurikulumService.setujui(parseInt(params.id), user.id, body?.catatan);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async tolak({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isWadir1(user) && !hasRole(user, ['admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Wakil Direktur 1.' };
    }
    try {
      return await VersiKurikulumService.tolak(parseInt(params.id), user.id, body.alasan);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async batalkan({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isKurikulumTeam(user)) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya tim kurikulum.' };
    }
    const versiId = parseInt(params.id);
    const prodiId = await VersiKurikulumService.getVersiProdiId(versiId);
    if (prodiId == null) {
      set.status = 404;
      return { error: 'Versi kurikulum tidak ditemukan' };
    }
    if (!(await ProdiScopeService.canAccessProdi(user, prodiId))) {
      set.status = 403;
      return { error: 'Akses ditolak. Data di luar lingkup prodi Anda.' };
    }
    try {
      return await VersiKurikulumService.batalkan(versiId, user.id, body?.alasan);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async compare({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    try {
      return await VersiKurikulumService.compare(parseInt(query.idA), parseInt(query.idB));
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }
}
