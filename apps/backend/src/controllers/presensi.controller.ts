import { basename, join } from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { dosen, kompensasiBayar, mahasiswa } from '../models/schema';
import { CsvImportService } from '../services/csv-import.service';
import { getSuratUploadDir, PresensiService } from '../services/presensi.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { getBapKelasId, guardKelasScope } from '../utils/dosen-scope';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

export class PresensiController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveBulk({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const bapKelasId = await getBapKelasId(Number(body.bapId));
    if (bapKelasId) {
      const scopeError = await guardKelasScope(user, bapKelasId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    // Dosen/instruktur only may set hadir, telat( +durasi) or unknown; admin & prodi may validate unknown into sakit/izin/alpa.
    if (!hasRole(user, ['admin', 'super_admin', 'prodi'])) {
      const allowedStatuses = new Set(['hadir', 'telat', 'unknown']);
      const restricted = (body.presensiList || []).filter((p: { status: string }) => !allowedStatuses.has(p.status));
      if (restricted.length > 0) {
        set.status = 400;
        return { error: 'Dosen hanya dapat menetapkan status Hadir, Telat, atau Unknown untuk presensi.' };
      }
    }
    return await PresensiService.saveBulkPresensi(body.bapId, body.presensiList, user.id);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getByBap({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Akses ditolak. Silakan login.' };
    }
    const bapKelasId = await getBapKelasId(parseInt(params.bapId));
    if (bapKelasId) {
      const scopeError = await guardKelasScope(user, bapKelasId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    return await PresensiService.getPresensiByBap(parseInt(params.bapId));
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getLaporanKompensasi({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (
        !hasRole(user, [
          'admin',
          'super_admin',
          'prodi',
          'kaprodi',
          'dosen',
          'kemahasiswaan',
          'wadir3',
          'wadir1',
          'direktur',
        ])
      ) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const page = query?.page ? parseInt(query.page) : 1;
      const limit = query?.limit ? parseInt(query.limit) : 20;
      const search = query?.search;
      const prodiId = query?.prodiId ? parseInt(query.prodiId) : undefined;
      const sortBy = query?.sortBy || 'sisa';
      const sortOrder = query?.sortOrder || 'desc';
      const statusLunas = query?.statusLunas;
      const exportAll = query?.exportAll === 'true';
      return await PresensiService.getLaporanKompensasi(
        page,
        limit,
        search,
        prodiId,
        sortBy,
        sortOrder,
        statusLunas,
        exportAll,
      );
    } catch (e: unknown) {
      console.error('[PresensiController.getLaporanKompensasi]', {
        error: e instanceof Error ? e.message : e,
      });
      set.status = 500;
      return { error: 'Gagal memuat laporan kompensasi. Silakan coba lagi.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getLaporanKompensasiStats({ set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (
      !hasRole(user, [
        'admin',
        'super_admin',
        'prodi',
        'kaprodi',
        'dosen',
        'kemahasiswaan',
        'wadir3',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    return await PresensiService.getLaporanKompensasiStats();
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getKompensasiDetail({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized' };
    }
    if (
      !hasRole(user, [
        'admin',
        'super_admin',
        'prodi',
        'kaprodi',
        'dosen',
        'mahasiswa',
        'kemahasiswaan',
        'wadir3',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const targetMhsId = parseInt(params.mahasiswaId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    const isElevatedStaff = hasRole(user, [
      'admin',
      'super_admin',
      'prodi',
      'kaprodi',
      'kemahasiswaan',
      'wadir1',
      'wadir2',
      'wadir3',
      'direktur',
    ]);

    // Dosen hanya boleh melihat detail kompensasi mahasiswa binaannya (Dosen PA) jika bukan elevated staff.
    if (!isElevatedStaff && hasRole(user, ['dosen'])) {
      const [mhs] = await db
        .select({ dosenPaId: mahasiswa.dosenPaId })
        .from(mahasiswa)
        .where(eq(mahasiswa.id, targetMhsId));
      if (!mhs) {
        set.status = 404;
        return { error: 'Mahasiswa tidak ditemukan.' };
      }
      const [dsn] = await db.select({ id: dosen.id }).from(dosen).where(eq(dosen.email, user.email));
      if (!dsn || mhs.dosenPaId !== dsn.id) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda bukan Dosen PA mahasiswa ini.' };
      }
    }

    const detail = await PresensiService.getKompensasiDetail(targetMhsId);
    if (hasRole(user, ['mahasiswa']) && detail.mahasiswa.email !== user.email) {
      set.status = 403;
      return { error: 'Akses ditolak. Anda hanya dapat melihat data Anda sendiri.' };
    }
    if (hasRole(user, ['mahasiswa']) && detail?.summary) {
      detail.summary.sisaKompensasi = Math.max(0, detail.summary.sisaKompensasi);
    }
    return detail;
  }

  static async getRekapKehadiran({
    query,
    set,
    getCurrentUser,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, { kelasKuliahId?: string }>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const kelasKuliahId = query?.kelasKuliahId ? parseInt(query.kelasKuliahId) : undefined;
    if (!kelasKuliahId) {
      set.status = 400;
      return { error: 'Parameter kelasKuliahId diperlukan.' };
    }
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    return await PresensiService.getRekapKehadiran(kelasKuliahId);
  }

  static async getRekapKehadiranMahasiswa({
    query,
    set,
    getCurrentUser,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, { mahasiswaId?: string; periodeId?: string }>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized' };
    }
    const mahasiswaId = query?.mahasiswaId ? parseInt(query.mahasiswaId) : undefined;
    if (!mahasiswaId) {
      set.status = 400;
      return { error: 'Parameter mahasiswaId diperlukan.' };
    }
    return await PresensiService.getRekapKehadiranMahasiswa(mahasiswaId, query?.periodeId);
  }

  static async getRekapKelasList({
    query,
    set,
    getCurrentUser,
  }: AuthContext<
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    any,
    { periodeId?: string; prodiId?: string; search?: string; page?: string; limit?: string }
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  >): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const prodiId = query?.prodiId ? parseInt(query.prodiId) : undefined;
    const page = query?.page ? parseInt(query.page) : undefined;
    const limit = query?.limit ? parseInt(query.limit) : undefined;
    return await PresensiService.getRekapKelasList(query?.periodeId, prodiId, query?.search, page, limit);
  }

  static async getRekapMahasiswaList({
    query,
    set,
    getCurrentUser,
  }: AuthContext<
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    any,
    { periodeId?: string; prodiId?: string; search?: string; page?: string; limit?: string }
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  >): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (
      !hasRole(user, [
        'admin',
        'dosen',
        'prodi',
        'instruktur',
        'super_admin',
        'kemahasiswaan',
        'wadir3',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const prodiId = query?.prodiId ? parseInt(query.prodiId) : undefined;
    const page = query?.page ? parseInt(query.page) : undefined;
    const limit = query?.limit ? parseInt(query.limit) : undefined;
    return await PresensiService.getRekapMahasiswaList(query?.periodeId, prodiId, query?.search, page, limit);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getKompensasiBayarConfig({ set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (
      !hasRole(user, [
        'admin',
        'super_admin',
        'prodi',
        'kaprodi',
        'kemahasiswaan',
        'keuangan',
        'wadir3',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    return await PresensiService.getKompensasiBayarConfig();
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async bayarKompensasi({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kemahasiswaan', 'keuangan', 'wadir3'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, Kemahasiswaan, Keuangan, atau Wadir 3.' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'keuangan', 'wadir3'])) {
      try {
        await ProdiScopeService.assertMahasiswaInScope(user, [Number(body.mahasiswaId)]);
      } catch (err: unknown) {
        set.status = 403;
        return { error: err instanceof Error ? err.message : 'Akses ditolak.' };
      }
    }
    const payload = {
      ...body,
      petugasId: user.id,
    };
    try {
      const newPayment = await PresensiService.bayarKompensasi(payload);
      set.status = 201;
      return newPayment;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal menyimpan pembayaran kompensasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateKompensasiBayar({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kemahasiswaan', 'keuangan', 'wadir3'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, Kemahasiswaan, Keuangan, atau Wadir 3.' };
    }
    try {
      const id = parseInt(params.id);
      if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'keuangan', 'wadir3'])) {
        const [pay] = await db
          .select({ mahasiswaId: kompensasiBayar.mahasiswaId })
          .from(kompensasiBayar)
          .where(eq(kompensasiBayar.id, id));
        if (!pay) {
          set.status = 404;
          return { error: 'Data penyelesaian kompensasi tidak ditemukan.' };
        }
        try {
          await ProdiScopeService.assertMahasiswaInScope(user, [pay.mahasiswaId]);
        } catch (err: unknown) {
          set.status = 403;
          return { error: err instanceof Error ? err.message : 'Akses ditolak.' };
        }
      }
      const updated = await PresensiService.updateKompensasiBayar(id, body);
      if (!updated) {
        set.status = 404;
        return { error: 'Data penyelesaian kompensasi tidak ditemukan.' };
      }
      return updated;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importKompensasiBayar({ request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'keuangan', 'kemahasiswaan', 'wadir3'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, Keuangan, Kemahasiswaan, atau Wadir 3.' };
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const mode = (formData.get('mode') as string) || 'skip';
    if (!file) {
      set.status = 400;
      return { error: 'File CSV tidak ditemukan.' };
    }

    const unrestricted = hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'keuangan', 'wadir3']);
    const allowedProdiIds = unrestricted ? null : await ProdiScopeService.getEffectiveProdiScopeIds(user);

    const text = await file.text();
    return await CsvImportService.importKompensasiBayar(text, mode, user.id, allowedProdiIds);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRiwayatPembayaran({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (
        !hasRole(user, [
          'admin',
          'super_admin',
          'prodi',
          'kaprodi',
          'kemahasiswaan',
          'keuangan',
          'wadir3',
          'wadir1',
          'direktur',
        ])
      ) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const q = (query || {}) as Record<string, unknown>;
      const params = {
        page: q.page ? parseInt(String(q.page), 10) : undefined,
        limit: q.limit ? parseInt(String(q.limit), 10) : undefined,
        search: typeof q.search === 'string' && q.search.trim() ? q.search.trim() : undefined,
        prodiId: typeof q.prodiId === 'string' && q.prodiId ? parseInt(q.prodiId, 10) : undefined,
        prodiIds: undefined as number[] | undefined,
        tglDari: typeof q.tglDari === 'string' ? q.tglDari || undefined : undefined,
        tglSampai: typeof q.tglSampai === 'string' ? q.tglSampai || undefined : undefined,
        sortBy: typeof q.sortBy === 'string' ? q.sortBy : undefined,
        sortOrder: typeof q.sortOrder === 'string' ? q.sortOrder : undefined,
      };
      if (hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'keuangan', 'wadir3', 'wadir1', 'direktur'])) {
        params.prodiIds = params.prodiId ? [params.prodiId] : undefined;
      } else {
        const scoped = (await ProdiScopeService.getUserAccessibleProdiIds(user)) || undefined;
        params.prodiIds = params.prodiId ? scoped?.filter((id) => id === params.prodiId) || [] : scoped;
      }
      return await PresensiService.getRiwayatPembayaran(params);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat riwayat pembayaran kompensasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async deleteKompensasiBayar({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kemahasiswaan', 'wadir3'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, Kemahasiswaan, atau Wadir 3.' };
      }
      const id = parseInt(params.id);
      if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'wadir3'])) {
        const [pay] = await db
          .select({ mahasiswaId: kompensasiBayar.mahasiswaId })
          .from(kompensasiBayar)
          .where(eq(kompensasiBayar.id, id));
        if (!pay) {
          set.status = 404;
          return { error: 'Data pembayaran kompensasi tidak ditemukan.' };
        }
        try {
          await ProdiScopeService.assertMahasiswaInScope(user, [pay.mahasiswaId]);
        } catch (err: unknown) {
          set.status = 403;
          return { error: err instanceof Error ? err.message : 'Akses ditolak.' };
        }
      }
      const deleted = await PresensiService.deleteKompensasiBayar(id);
      if (!deleted) {
        set.status = 404;
        return { error: 'Data pembayaran kompensasi tidak ditemukan.' };
      }
      return { success: true, id: deleted.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus pembayaran kompensasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async bulkDeleteKompensasiBayar({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kemahasiswaan', 'wadir3'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, Kemahasiswaan, atau Wadir 3.' };
      }
      const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).map(Number) : [];
      if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan', 'wadir3'])) {
        const validIds = ids.filter((n) => Number.isFinite(n) && n > 0);
        if (validIds.length > 0) {
          const pays = await db
            .select({ mahasiswaId: kompensasiBayar.mahasiswaId })
            .from(kompensasiBayar)
            .where(inArray(kompensasiBayar.id, validIds));
          try {
            await ProdiScopeService.assertMahasiswaInScope(
              user,
              pays.map((p) => p.mahasiswaId),
            );
          } catch (err: unknown) {
            set.status = 403;
            return { error: err instanceof Error ? err.message : 'Akses ditolak.' };
          }
        }
      }
      const deleted = await PresensiService.bulkDeleteKompensasiBayar(ids);
      return { success: true, deleted };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus pembayaran kompensasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getUnknownPresensi({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin/Admin Prodi.' };
    }
    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 20;
    const search = query?.search;
    const statusFilter =
      query?.statusFilter === 'belum' || query?.statusFilter === 'sudah' ? query.statusFilter : undefined;
    let prodiIds: number[] | undefined;
    if (hasRole(user, ['admin', 'super_admin'])) {
      const prodiId = query?.prodiId ? parseInt(query.prodiId) : undefined;
      prodiIds = prodiId ? [prodiId] : undefined;
    } else {
      prodiIds = (await ProdiScopeService.getUserAccessibleProdiIds(user)) || undefined;
    }
    return await PresensiService.getUnknownPresensi(page, limit, search, prodiIds, statusFilter);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async resolveUnknown({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin/Admin Prodi.' };
    }
    try {
      const id = parseInt(params.id);
      const updated = await PresensiService.resolveUnknownPresensi(
        id,
        body.newStatus,
        user.id,
        body.keteranganAdmin,
        body.lampiranEvidens,
        body.isAnulir,
      );
      if (!updated) {
        set.status = 404;
        return { error: 'Data presensi tidak ditemukan.' };
      }
      return updated;
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async uploadSuratIzin({ request, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const mhs = await PresensiService.getMahasiswaByEmail(user.email);
      if (!mhs) {
        set.status = 403;
        return { error: 'Profil mahasiswa tidak ditemukan. Hubungi admin.' };
      }

      const formData = await request.formData();
      const presensiId = Number(formData.get('presensiId'));
      const jenis = (formData.get('jenis') as string) || '';
      const keterangan = (formData.get('keterangan') as string) || undefined;
      const file = formData.get('file') as File | null;

      if (!presensiId || !file) {
        set.status = 400;
        return { error: 'presensiId dan file wajib diisi.' };
      }
      if (jenis !== 'sakit' && jenis !== 'izin') {
        set.status = 400;
        return { error: 'Jenis surat harus sakit atau izin.' };
      }

      const updated = await PresensiService.uploadSuratIzin({
        presensiId,
        mahasiswaId: mhs.id,
        jenis,
        keterangan,
        file,
      });
      if (!updated) {
        set.status = 404;
        return { error: 'Data presensi tidak ditemukan.' };
      }
      return {
        message: 'Surat berhasil diunggah dan menunggu verifikasi admin',
        presensiId: updated.id,
        lampiranEvidens: updated.lampiranEvidens,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMahasiswaPresensiList({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const periodeId = query?.periodeId || undefined;

      if (hasRole(user, ['mahasiswa'])) {
        const mhs = await PresensiService.getMahasiswaByEmail(user.email);
        if (!mhs) {
          set.status = 403;
          return { error: 'Profil mahasiswa tidak ditemukan. Hubungi admin.' };
        }
        return await PresensiService.getMahasiswaPresensiList(mhs.id, periodeId);
      }

      if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'dosen', 'instruktur'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const mahasiswaId = query?.mahasiswaId ? parseInt(query.mahasiswaId) : undefined;
      if (!mahasiswaId) {
        set.status = 400;
        return { error: 'Parameter mahasiswaId diperlukan untuk akses non-mahasiswa.' };
      }
      return await PresensiService.getMahasiswaPresensiList(mahasiswaId, periodeId);
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memuat riwayat presensi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getLampiranBerkas({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const raw = String(params.filename || '');
      const filename = basename(raw);
      if (filename !== raw || !filename.startsWith('surat_')) {
        set.status = 404;
        return { error: 'Berkas tidak ditemukan' };
      }
      const allowed = await PresensiService.canAccessLampiran(user, filename);
      if (!allowed) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const file = Bun.file(join(getSuratUploadDir(), filename));
      if (!(await file.exists())) {
        set.status = 404;
        return { error: 'Berkas tidak ditemukan' };
      }
      set.headers['Content-Type'] = file.type || 'application/octet-stream';
      set.headers['Content-Disposition'] = `inline; filename="${filename}"`;
      return file;
    } catch (err: unknown) {
      set.status = 404;
      return { error: err instanceof Error ? err.message : 'Berkas tidak ditemukan' };
    }
  }
}
