import { eq } from 'drizzle-orm';
import { dosen, mahasiswa } from '../models/schema';
import { CsvImportService } from '../services/csv-import.service';
import { PelanggaranService } from '../services/pelanggaran.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

const DB_ERROR_PATTERN = /Failed query|does not exist|violates .* constraint|syntax error/i;

// Kembalikan pesan kesalahan bisnis yang bermakna, tetapi tutup detail DB/SQL agar tidak bocor ke client.
function safeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && !DB_ERROR_PATTERN.test(err.message)) {
    return err.message;
  }
  return fallback;
}

export class PelanggaranController {
  private static async getMahasiswaIdByEmail(email: string): Promise<number | null> {
    const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.email, email));
    return mhs ? mhs.id : null;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async create({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur', 'super_admin', 'kemahasiswaan', 'wadir3'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Dosen, Prodi, Instruktur, Kemahasiswaan, atau Wadir 3.' };
    }

    try {
      const payload = {
        ...body,
        dibuatOleh: user.id,
      };
      const newViolation = await PelanggaranService.createPelanggaran(payload);
      set.status = 201;
      return newViolation;
    } catch (err: unknown) {
      console.error('[PelanggaranController.create]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal memproses permintaan') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getByMhsId({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // RBAC check: Jika memiliki peran staf/pimpinan institusi atau prodi, izinkan akses langsung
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

    if (!isElevatedStaff) {
      if (hasRole(user, ['mahasiswa'])) {
        const myMhsId = await PelanggaranController.getMahasiswaIdByEmail(user.email);
        if (!myMhsId || myMhsId !== targetMhsId) {
          set.status = 403;
          return { error: 'Akses ditolak. Anda hanya dapat melihat riwayat kedisiplinan Anda sendiri.' };
        }
      } else if (hasRole(user, ['dosen'])) {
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
    }

    try {
      return await PelanggaranService.getPelanggaranByMahasiswa(targetMhsId);
    } catch (err: unknown) {
      console.error('[PelanggaranController.getByMhsId]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal memproses permintaan') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, set, getCurrentUser }: AuthContext): Promise<any> {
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
        'kaprodi',
        'instruktur',
        'super_admin',
        'kemahasiswaan',
        'wadir3',
        'wadir2',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    try {
      const parsedPage = query?.page ? Number.parseInt(query.page, 10) : Number.NaN;
      const parsedLimit = query?.limit ? Number.parseInt(query.limit, 10) : Number.NaN;
      const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : undefined;
      const limit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined;
      const search = query?.search;
      const rawProdi = query?.prodiId ?? query?.programStudiId;
      const parsedProdi = rawProdi ? Number.parseInt(rawProdi, 10) : Number.NaN;
      const prodiId = Number.isInteger(parsedProdi) && parsedProdi > 0 ? parsedProdi : undefined;
      const periodeId = query?.periodeId;
      const parsedPasalId = query?.pasalId ? Number.parseInt(query.pasalId, 10) : Number.NaN;
      const pasalId = Number.isInteger(parsedPasalId) && parsedPasalId > 0 ? parsedPasalId : undefined;
      const tanpaPasal = query?.tanpaPasal === 'true' || query?.tanpaPasal === '1';
      const jenisPelanggaran =
        typeof query?.jenisPelanggaran === 'string' && query.jenisPelanggaran.trim().length > 0
          ? query.jenisPelanggaran
          : undefined;
      const excludeTop10 = query?.excludeTop10 === 'true' || query?.excludeTop10 === '1';
      const pasalFilter =
        pasalId || tanpaPasal || jenisPelanggaran || excludeTop10
          ? { pasalId, tanpaPasal, jenisPelanggaran, excludeTop10 }
          : undefined;

      return await PelanggaranService.getAllPelanggaran(page, limit, search, prodiId, periodeId, pasalFilter);
    } catch (err: unknown) {
      console.error('[PelanggaranController.getAll]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal mengambil data pelanggaran') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMahasiswaPredikat({ query, set, getCurrentUser }: AuthContext): Promise<any> {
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

    try {
      const search = query?.search;
      const periodeId = query?.periodeId;
      const predikat = query?.predikat;
      const programStudiId = query?.programStudiId ? parseInt(query.programStudiId, 10) : undefined;

      // Scoping prodi: admin/super_admin/kemahasiswaan/wadir (global) bebas; dosen/instruktur/prodi
      // dibatasi ke prodi yang menjadi scope-nya sendiri.
      let scopedProdiIds: number[] | null = await ProdiScopeService.getUserAccessibleProdiIds(user);
      if (scopedProdiIds !== null) {
        if (programStudiId !== undefined) {
          if (!scopedProdiIds.includes(programStudiId)) {
            set.status = 403;
            return { error: 'Akses ditolak ke program studi tersebut.' };
          }
          scopedProdiIds = [programStudiId];
        } else if (scopedProdiIds.length === 0) {
          return [];
        }
      } else if (programStudiId !== undefined) {
        scopedProdiIds = [programStudiId];
      }

      return await PelanggaranService.getMahasiswaPredikatList({
        search,
        programStudiIds: scopedProdiIds ?? undefined,
        periodeId,
        predikat,
      });
    } catch (err: unknown) {
      console.error('[PelanggaranController.getMahasiswaPredikat]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal mengambil daftar mahasiswa TXLY') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRekapPasal({ query, set, getCurrentUser }: AuthContext): Promise<any> {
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
        'kaprodi',
        'instruktur',
        'super_admin',
        'kemahasiswaan',
        'wadir3',
        'wadir2',
        'wadir1',
        'direktur',
      ])
    ) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    try {
      const rawProdi = query?.prodiId ?? query?.programStudiId;
      const parsedProdi = rawProdi ? Number.parseInt(rawProdi, 10) : Number.NaN;
      const prodiId = Number.isInteger(parsedProdi) && parsedProdi > 0 ? parsedProdi : undefined;
      const periodeId = query?.periodeId;
      return await PelanggaranService.getRekapPasalTop10(prodiId, periodeId);
    } catch (err: unknown) {
      console.error('[PelanggaranController.getRekapPasal]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal mengambil rekap pasal pelanggaran') };
    }
  }

  static async getRekap({
    query,
    set,
    getCurrentUser,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, { programStudiId?: string }>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'super_admin', 'kemahasiswaan', 'wadir3', 'wadir1', 'direktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    try {
      const prodiId = query?.programStudiId ? parseInt(query.programStudiId) : undefined;
      return await PelanggaranService.getRekap(prodiId);
    } catch (err: unknown) {
      console.error('[PelanggaranController.getRekap]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal mengambil rekap pelanggaran') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async update({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin atau Kemahasiswaan.' };
    }
    try {
      const id = parseInt(params.id);
      const updated = await PelanggaranService.updatePelanggaran(id, body);
      if (!updated) {
        set.status = 404;
        return { error: 'Data pelanggaran tidak ditemukan' };
      }
      return updated;
    } catch (err: unknown) {
      console.error('[PelanggaranController.update]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal memproses permintaan') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async remove({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'super_admin', 'kemahasiswaan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, atau Kemahasiswaan.' };
    }
    try {
      const id = parseInt(params.id);
      if (Number.isNaN(id)) {
        set.status = 400;
        return { error: 'ID tidak valid.' };
      }
      const deleted = await PelanggaranService.remove(id);
      if (!deleted) {
        set.status = 404;
        return { error: 'Data pelanggaran tidak ditemukan' };
      }
      return { message: 'Catatan pelanggaran berhasil dihapus', id: deleted.id };
    } catch (err: unknown) {
      console.error('[PelanggaranController.remove]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal menghapus data pelanggaran') };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importCsv({ request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'super_admin', 'kemahasiswaan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Admin Prodi, atau Kemahasiswaan.' };
    }

    try {
      const formData = await request.formData();
      const file = formData.get('file') as File;
      const mode = (formData.get('mode') as string) || 'skip';
      if (!file) {
        set.status = 400;
        return { error: 'File CSV tidak ditemukan.' };
      }

      const text = await file.text();
      const result = await CsvImportService.importPelanggaran(text, mode, user.id);
      return result;
    } catch (err: unknown) {
      console.error('[PelanggaranController.importCsv]', err);
      set.status = 400;
      return { error: safeErrorMessage(err, 'Gagal mengimpor data pelanggaran') };
    }
  }
}
