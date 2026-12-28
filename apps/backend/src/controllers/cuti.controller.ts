import { eq } from 'drizzle-orm';
import { dosen, mahasiswa } from '../models/schema';
import { CutiService } from '../services/cuti.service';
import { LampiranStatusService } from '../services/lampiran-status.service';
import { db } from '../utils/db';
import { lampiranFilePath } from '../utils/lampiran-storage';
import { getRoles, hasRole } from '../utils/role';
import { canDownloadLampiranMahasiswa, canViewLampiranMahasiswa } from '../utils/status-mahasiswa-access';
import { AuthContext } from '../utils/types';

export class CutiController {
  private static async getMahasiswaIdByEmail(email: string): Promise<number | null> {
    const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.email, email));
    return mhs ? mhs.id : null;
  }

  private static async getDosenIdByEmail(email: string): Promise<number | null> {
    const [dsn] = await db.select({ id: dosen.id }).from(dosen).where(eq(dosen.email, email));
    return dsn ? dsn.id : null;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['mahasiswa'])) {
      set.status = 403;
      return { error: 'Hanya mahasiswa yang dapat mengajukan cuti.' };
    }

    const mahasiswaId = await CutiController.getMahasiswaIdByEmail(user.email);
    if (!mahasiswaId) {
      set.status = 404;
      return { error: 'Profil mahasiswa tidak ditemukan.' };
    }

    try {
      const data = await CutiService.create({
        mahasiswaId,
        periodeId: body.periodeId,
        alasan: body.alasan,
        semesterMulaiCuti: body.semesterMulaiCuti,
        semesterBerakhirCuti: body.semesterBerakhirCuti,
      });
      set.status = 201;
      return data;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async inputByAdmin({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Hanya Admin atau Prodi yang dapat menginput cuti mahasiswa.' };
    }

    try {
      const data = await CutiService.inputByAdmin({
        mahasiswaId: body.mahasiswaId,
        periodeId: body.periodeId,
        alasan: body.alasan,
        semesterMulaiCuti: body.semesterMulaiCuti,
        semesterBerakhirCuti: body.semesterBerakhirCuti,
        noSuratIzin: body.noSuratIzin,
        tanggalSuratIzin: body.tanggalSuratIzin,
      });
      set.status = 201;
      return data;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    let filterMhsId: number | undefined = undefined;
    let filterDsnId: number | undefined = undefined;

    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await CutiController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId) {
        return { data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } };
      }
      filterMhsId = myMhsId;
    } else if (hasRole(user, ['dosen']) && !hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi', 'keuangan'])) {
      const myDsnId = await CutiController.getDosenIdByEmail(user.email);
      if (!myDsnId) {
        return { data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } };
      }
      filterDsnId = myDsnId;
    }

    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 10;
    const status = query?.status;
    const periodeId = query?.periodeId;

    return await CutiService.getAll({
      page,
      limit,
      periodeId,
      status,
      mahasiswaId: filterMhsId,
      dosenPaId: filterDsnId,
    });
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMahasiswaCuti({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 10;
    const search = query?.search;
    const periodeId = query?.periodeId;

    return await CutiService.getMahasiswaCuti({ page, limit, search, periodeId });
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getById({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const data = await CutiService.getById(parseInt(params.id));
    if (!data) {
      set.status = 404;
      return { error: 'Data tidak ditemukan.' };
    }

    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await CutiController.getMahasiswaIdByEmail(user.email);
      if (myMhsId !== data.mahasiswaId) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
    } else if (hasRole(user, ['dosen']) && !hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi', 'keuangan'])) {
      const myDsnId = await CutiController.getDosenIdByEmail(user.email);
      if (myDsnId !== data.mahasiswa?.dosenPaId) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
    }

    return data;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async update({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Hanya Admin atau Prodi yang dapat mengedit data cuti.' };
    }
    try {
      return await CutiService.update(parseInt(params.id), body);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async listLampiran({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    const cuti = await CutiService.getById(parseInt(params.id));
    if (!cuti) {
      set.status = 404;
      return { error: 'Data tidak ditemukan.' };
    }
    if (!(await canViewLampiranMahasiswa(user, cuti.mahasiswaId))) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    return await LampiranStatusService.list({ type: 'cuti', id: cuti.id });
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async uploadLampiran({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Hanya Admin atau Prodi yang dapat mengunggah lampiran.' };
    }
    try {
      const cuti = await CutiService.getById(parseInt(params.id));
      if (!cuti) {
        set.status = 404;
        return { error: 'Data tidak ditemukan.' };
      }
      const data = await LampiranStatusService.add(
        { type: 'cuti', id: cuti.id },
        body.file,
        body.jenis,
        body.keterangan,
        user.id,
      );
      set.status = 201;
      return data;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengunggah lampiran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async downloadLampiran({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    const cuti = await CutiService.getById(parseInt(params.id));
    if (!cuti) {
      set.status = 404;
      return { error: 'Data tidak ditemukan.' };
    }
    if (!(await canDownloadLampiranMahasiswa(user, cuti.mahasiswaId))) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const row = await LampiranStatusService.getOne({ type: 'cuti', id: cuti.id }, parseInt(params.lampiranId));
    const path = row ? lampiranFilePath(row.storageKey) : null;
    const file = path ? Bun.file(path) : null;
    if (!row || !file || !(await file.exists())) {
      set.status = 404;
      return { error: 'Lampiran tidak ditemukan.' };
    }
    set.headers['Content-Type'] = row.fileType;
    set.headers['Content-Disposition'] = `inline; filename*=UTF-8''${encodeURIComponent(row.fileName)}`;
    set.headers['Cache-Control'] = 'private, no-store';
    return file;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async deleteLampiran({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Hanya Admin atau Prodi yang dapat menghapus lampiran.' };
    }
    try {
      await LampiranStatusService.remove({ type: 'cuti', id: parseInt(params.id) }, parseInt(params.lampiranId));
      return { message: 'Lampiran berhasil dihapus.' };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus lampiran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async approve({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['mahasiswa', 'guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Anda tidak memiliki wewenang untuk memberikan persetujuan.' };
    }

    let userRefId: number | null = null;
    if (hasRole(user, ['dosen'])) {
      userRefId = await CutiController.getDosenIdByEmail(user.email);
      if (!userRefId && !hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi', 'keuangan'])) {
        set.status = 403;
        return { error: 'Profil dosen Anda tidak ditemukan.' };
      }
    }

    try {
      const data = await CutiService.approve(parseInt(params.id), getRoles(user), userRefId, {
        action: body.action,
        catatan: body.catatan,
        noSuratIzin: body.noSuratIzin,
        tanggalSuratIzin: body.tanggalSuratIzin,
        semesterMulaiCuti: body.semesterMulaiCuti,
        semesterBerakhirCuti: body.semesterBerakhirCuti,
      });
      return data;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async perpanjang({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Hanya Admin atau Prodi yang dapat memperpanjang cuti mahasiswa.' };
    }

    try {
      const data = await CutiService.perpanjang(parseInt(params.id), {
        semesterBerakhirBaru: body.semesterBerakhirBaru,
        noSuratIzin: body.noSuratIzin,
        tanggalSuratIzin: body.tanggalSuratIzin,
        catatan: body.catatan,
      });
      return { message: 'Masa cuti mahasiswa berhasil diperpanjang.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperpanjang cuti' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async aktifKembali({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['mahasiswa', 'guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya admin/prodi/dosen yang dapat mengaktifkan kembali.' };
    }

    try {
      const data = await CutiService.aktifKembali(parseInt(params.id));
      return { message: 'Mahasiswa berhasil diaktifkan kembali.', data };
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

    const isAdmin = hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi']);
    let filterMhsId: number | undefined = undefined;

    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await CutiController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId) {
        set.status = 404;
        return { error: 'Profil mahasiswa tidak ditemukan.' };
      }
      filterMhsId = myMhsId;
    }

    try {
      const data = await CutiService.delete(parseInt(params.id), filterMhsId, isAdmin);
      return { message: 'Pengajuan cuti berhasil dihapus.', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }
}
