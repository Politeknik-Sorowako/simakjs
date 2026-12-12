import { KelasMahasiswaService } from '../services/kelas-mahasiswa.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { canAccessAllProdi, hasRole } from '../utils/role';
import { AuthContext, UserPayload } from '../utils/types';

const KELAS_MAHASISWA_ROLES = ['admin', 'super_admin', 'prodi', 'kaprodi'] as const;

export class KelasMahasiswaController {
  private static isAuthorized(user: UserPayload | null | undefined): boolean {
    return hasRole(user, [...KELAS_MAHASISWA_ROLES]);
  }

  private static async assertProdiAccess(
    user: UserPayload,
    programStudiId: number,
  ): Promise<{ allowed: boolean; message?: string }> {
    if (canAccessAllProdi(user)) return { allowed: true };
    const scope = await ProdiScopeService.getEffectiveProdiScopeIds(user);
    if (scope === null) return { allowed: true };
    if (!scope.includes(programStudiId)) {
      return { allowed: false, message: 'Akses ditolak ke program studi tersebut.' };
    }
    return { allowed: true };
  }

  /**
   * Scope untuk endpoint berbasis id kelas: kelas tidak membawa `programStudiId`
   * pada URL, sehingga kepemilikan harus diambil dari baris tersimpan sebelum
   * `prodi`/`kaprodi` diizinkan membaca atau mengubah.
   */
  private static async assertKelasAccess(
    user: UserPayload,
    kelasMahasiswaId: number,
  ): Promise<{ allowed: boolean; notFound?: boolean; message?: string }> {
    const row = await KelasMahasiswaService.getById(kelasMahasiswaId);
    if (!row) {
      return { allowed: false, notFound: true, message: 'Kelas mahasiswa tidak ditemukan.' };
    }
    return await KelasMahasiswaController.assertProdiAccess(user, row.programStudiId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const q = (query || {}) as Record<string, string | undefined>;
      const periodeId = q.periodeId;
      const programStudiId = Number.parseInt(String(q.programStudiId ?? ''), 10);
      if (!periodeId || Number.isNaN(programStudiId)) {
        set.status = 400;
        return { error: 'Periode dan program studi wajib diisi.' };
      }
      const access = await KelasMahasiswaController.assertProdiAccess(user, programStudiId);
      if (!access.allowed) {
        set.status = 403;
        return { error: access.message };
      }
      const data = await KelasMahasiswaService.getAll({
        periodeId,
        programStudiId,
        search: q.search,
        includeInactive: q.includeInactive === 'true' || q.includeInactive === '1',
      });
      return { success: true, data, meta: { total: data.length } };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal mengambil data kelas mahasiswa' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAnggota({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const access = await KelasMahasiswaController.assertKelasAccess(user, Number(params.id));
      if (!access.allowed) {
        set.status = access.notFound ? 404 : 403;
        return { error: access.message };
      }
      const data = await KelasMahasiswaService.getAnggota(Number(params.id));
      return { success: true, data };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal mengambil anggota kelas' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const payload = body as {
        periodeId: string;
        programStudiId: number;
        tingkat: number | string;
        huruf: string;
        spesialisasi?: string | null;
      };
      const access = await KelasMahasiswaController.assertProdiAccess(user, Number(payload.programStudiId));
      if (!access.allowed) {
        set.status = 403;
        return { error: access.message };
      }
      const data = await KelasMahasiswaService.create({ ...payload, programStudiId: Number(payload.programStudiId) });
      return { success: true, data };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal membuat kelas mahasiswa' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async update({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const access = await KelasMahasiswaController.assertKelasAccess(user, Number(params.id));
      if (!access.allowed) {
        set.status = access.notFound ? 404 : 403;
        return { error: access.message };
      }
      const data = await KelasMahasiswaService.update(Number(params.id), body);
      return { success: true, data };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memperbarui kelas mahasiswa' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async delete({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const access = await KelasMahasiswaController.assertKelasAccess(user, Number(params.id));
      if (!access.allowed) {
        set.status = access.notFound ? 404 : 403;
        return { error: access.message };
      }
      const result = await KelasMahasiswaService.delete(Number(params.id));
      return {
        success: true,
        ...result,
        message: result.deleted ? 'Kelas mahasiswa dihapus.' : 'Kelas dinonaktifkan karena masih memiliki anggota.',
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal menghapus kelas mahasiswa' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importDefinisi({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const payload = body as {
        periodeId: string;
        programStudiId: number;
        items: { tingkat: number | string; huruf: string; spesialisasi?: string | null }[];
      };
      const access = await KelasMahasiswaController.assertProdiAccess(user, Number(payload.programStudiId));
      if (!access.allowed) {
        set.status = 403;
        return { error: access.message };
      }
      return await KelasMahasiswaService.importDefinisi(
        payload.periodeId,
        Number(payload.programStudiId),
        payload.items,
      );
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengimpor definisi kelas' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importAnggota({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const payload = body as {
        periodeId: string;
        programStudiId: number;
        items: { nim: string; tingkat: number | string; huruf: string; spesialisasi?: string | null }[];
      };
      const access = await KelasMahasiswaController.assertProdiAccess(user, Number(payload.programStudiId));
      if (!access.allowed) {
        set.status = 403;
        return { error: access.message };
      }
      return await KelasMahasiswaService.importAnggota(
        payload.periodeId,
        Number(payload.programStudiId),
        payload.items,
      );
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengimpor anggota kelas' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async copy({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const payload = body as {
        sourcePeriodeId: string;
        targetPeriodeId: string;
        programStudiId: number;
        tingkatOffset?: number;
        includeAnggota?: boolean;
        mode?: 'merge' | 'replace';
      };
      const access = await KelasMahasiswaController.assertProdiAccess(user, Number(payload.programStudiId));
      if (!access.allowed) {
        set.status = 403;
        return { error: access.message };
      }
      const data = await KelasMahasiswaService.copyFromPeriode({
        ...payload,
        programStudiId: Number(payload.programStudiId),
      });
      return { success: true, data };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal menyalin kelas mahasiswa' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async removeAnggota({ query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!KelasMahasiswaController.isAuthorized(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const q = (query || {}) as Record<string, string | undefined>;
      if (!q.periodeId || !q.mahasiswaId) {
        set.status = 400;
        return { error: 'Periode dan mahasiswa wajib diisi.' };
      }
      const mahasiswaId = Number(q.mahasiswaId);
      // Otorisasi mengikuti prodi kelas keanggotaan (bukan prodi mahasiswa saat
      // ini) agar baris tetap bisa dibersihkan setelah mahasiswa pindah prodi.
      const anggota = await KelasMahasiswaService.findAnggota(String(q.periodeId), mahasiswaId);
      if (anggota) {
        const access = await KelasMahasiswaController.assertProdiAccess(user, anggota.programStudiId);
        if (!access.allowed) {
          set.status = 403;
          return { error: access.message };
        }
      }
      await KelasMahasiswaService.removeAnggota(String(q.periodeId), mahasiswaId);
      return { success: true };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengeluarkan mahasiswa dari kelas' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getTemplateDefinisi({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    set.headers['content-type'] = 'text/csv; charset=utf-8';
    set.headers['content-disposition'] = 'attachment; filename=template-kelas-mahasiswa.csv';
    return KelasMahasiswaService.getTemplateCsv();
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getTemplateAnggota({ set, getCurrentUser }: AuthContext<any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    set.headers['content-type'] = 'text/csv; charset=utf-8';
    set.headers['content-disposition'] = 'attachment; filename=template-anggota-kelas-mahasiswa.csv';
    return KelasMahasiswaService.getTemplateAnggotaCsv();
  }
}
