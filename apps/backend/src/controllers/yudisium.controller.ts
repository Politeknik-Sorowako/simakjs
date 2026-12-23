import { eq } from 'drizzle-orm';
import { kelasKuliah, mahasiswa, mataKuliah } from '../models/schema';
import { CsvImportService } from '../services/csv-import.service';
import { GradeRecalcService } from '../services/grade-recalc.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { YudisiumService } from '../services/yudisium.service';
import { db } from '../utils/db';
import { guardKelasScope } from '../utils/dosen-scope';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

export class YudisiumController {
  private static async getMahasiswaIdByEmail(email: string): Promise<number | null> {
    const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.email, email));
    return mhs ? mhs.id : null;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getPengajuan({ params, set, getCurrentUser }: AuthContext): Promise<any> {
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

    // RBAC check
    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await YudisiumController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || myMhsId !== targetMhsId) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
    }

    const result = await YudisiumService.getPengajuan(targetMhsId);
    if (!result) {
      set.status = 404;
      return { error: 'Pengajuan yudisium tidak ditemukan' };
    }
    return result;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async submitPengajuan({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    // RBAC check: student can only submit their own, admin/dosen can submit for anyone
    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await YudisiumController.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || myMhsId !== targetMhsId) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
    } else if (!hasRole(user, ['admin', 'dosen', 'prodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    try {
      const result = await YudisiumService.createOrUpdatePengajuan(targetMhsId, body);
      set.status = 201;
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan pengajuan yudisium.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateStatus({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Prodi, atau Dosen.' };
    }

    const targetMhsId = parseInt(params.mhsId);
    if (isNaN(targetMhsId)) {
      set.status = 400;
      return { error: 'ID Mahasiswa tidak valid.' };
    }

    try {
      const result = await YudisiumService.updateStatus(targetMhsId, body.status, body.catatan);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memperbarui status yudisium.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    return await YudisiumService.getAllPengajuan();
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getStats({ query, set, getCurrentUser }: AuthContext<any, { periodeId?: string }>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    return await YudisiumService.getStats(query?.periodeId);
  }

  // --- GRADE COMPONENTS CONTROLLERS ---

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getKomponen({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const kelasKuliahId = parseInt(params.kelasKuliahId);
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    return await YudisiumService.getKomponen(kelasKuliahId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveKomponen({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const scopeError = await guardKelasScope(user, body.kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.saveKomponen(body.kelasKuliahId, body.komponenList);
      set.status = 200;
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan komponen nilai.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getNilaiMahasiswa({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId);
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    return await YudisiumService.getNilaiMahasiswa(kelasKuliahId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveNilaiMahasiswa({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const scopeError = await guardKelasScope(user, body.kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.saveNilaiMahasiswa(body.kelasKuliahId, body.nilaiList);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan nilai komponen mahasiswa.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveNilaiSub({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const scopeError = await guardKelasScope(user, body.kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.saveNilaiSub(body.kelasKuliahId, body.nilaiSubList);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan nilai sub-komponen mahasiswa.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getSubKomponen({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const kelasKuliahId = parseInt(params.kelasKuliahId);
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    return await YudisiumService.getSubKomponen(kelasKuliahId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveSubKomponen({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const scopeError = await guardKelasScope(user, body.kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.saveSubKomponen(
        body.kelasKuliahId,
        body.komponenNilaiId,
        body.subKomponenList,
      );
      set.status = 200;
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan sub-komponen nilai.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async saveNilaiAkhir({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const scopeError = await guardKelasScope(user, body.kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.saveNilaiAkhir(body.kelasKuliahId, body.nilaiAkhirList);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan nilai akhir mahasiswa.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setNilaiWithheld({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId);
    if (Number.isNaN(kelasKuliahId)) {
      set.status = 400;
      return { error: 'ID Kelas Kuliah tidak valid.' };
    }
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    const krsIds: number[] = ((body.krsIds || []) as unknown[])
      .map((id: unknown) => Number(id))
      .filter((id: number) => Number.isInteger(id) && id > 0);
    if (krsIds.length === 0) {
      set.status = 400;
      return { error: 'Minimal satu data mahasiswa (KRS) harus dipilih.' };
    }

    try {
      return await YudisiumService.setNilaiWithheld(kelasKuliahId, krsIds, Boolean(body.withheld));
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengubah status rilis nilai mahasiswa.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async lockKelas({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'dosen', 'prodi', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId);
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.lockKelas(kelasKuliahId);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengunci nilai kelas.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async unlockKelas({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Prodi, atau Kaprodi yang dapat membuka kunci nilai kelas.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId);
    const scopeError = await guardKelasScope(user, kelasKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }

    try {
      const result = await YudisiumService.unlockKelas(kelasKuliahId);
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka kunci nilai kelas.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importNilaiLegacy({ request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin, Prodi, atau Kaprodi.' };
    }

    try {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const rawPeriode = formData.get('periodeId');
      const periodeId = rawPeriode ? String(rawPeriode).trim() : undefined;
      const namaKelas = String(formData.get('namaKelas') ?? '').trim() || undefined;

      if (!file) {
        set.status = 400;
        return { error: 'File CSV tidak ditemukan.' };
      }

      const text = await file.text();
      const result = await CsvImportService.importNilaiLegacy(
        text,
        periodeId && periodeId.toUpperCase() !== 'AUTO' ? periodeId : undefined,
        { namaKelas },
      );
      return result;
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengimpor nilai legacy.' };
    }
  }

  private static async getKelasProgramStudiId(kelasKuliahId: number): Promise<number | null> {
    const [row] = await db
      .select({ programStudiId: mataKuliah.programStudiId })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(kelasKuliah.id, kelasKuliahId))
      .limit(1);
    return row?.programStudiId ?? null;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async previewPrecisionRecalc({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }

    const q = (query ?? {}) as { periodeId?: string; prodiId?: string | number; kelasKuliahId?: string | number };
    const periodeId = q.periodeId ? String(q.periodeId).trim() : undefined;
    const prodiId = q.prodiId !== undefined && q.prodiId !== '' ? Number(q.prodiId) : undefined;
    const kelasId = q.kelasKuliahId !== undefined && q.kelasKuliahId !== '' ? Number(q.kelasKuliahId) : undefined;

    if (prodiId !== undefined && !Number.isInteger(prodiId)) {
      set.status = 400;
      return { error: 'Parameter prodiId tidak valid.' };
    }
    if (kelasId !== undefined && !Number.isInteger(kelasId)) {
      set.status = 400;
      return { error: 'Parameter kelasKuliahId tidak valid.' };
    }

    let scopedProdiIds: number[] | null = null;

    if (hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      const allowed = await ProdiScopeService.getUserAccessibleProdiIds(user);
      if (kelasId !== undefined) {
        const kelasProdiId = await YudisiumController.getKelasProgramStudiId(kelasId);
        if (kelasProdiId === null) {
          set.status = 404;
          return { error: 'Kelas kuliah tidak ditemukan.' };
        }
        if (allowed !== null && !allowed.includes(kelasProdiId)) {
          set.status = 403;
          return { error: 'Akses ditolak: kelas berada di luar cakupan program studi Anda.' };
        }
        scopedProdiIds = allowed;
      } else {
        if (!periodeId) {
          set.status = 400;
          return { error: 'Parameter periodeId atau kelasKuliahId wajib diisi.' };
        }
        if (prodiId !== undefined) {
          if (allowed !== null && !allowed.includes(prodiId)) {
            set.status = 403;
            return { error: 'Akses ditolak: program studi berada di luar cakupan Anda.' };
          }
          scopedProdiIds = [prodiId];
        } else {
          scopedProdiIds = allowed;
        }
      }
    } else if (hasRole(user, ['dosen', 'instruktur'])) {
      if (kelasId === undefined) {
        set.status = 403;
        return { error: 'Akses ditolak. Dosen hanya dapat melakukan preview pada kelas ampuannya.' };
      }
      const scopeError = await guardKelasScope(user, kelasId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    } else {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    try {
      return await GradeRecalcService.previewPrecisionRecalc({
        periodeId,
        prodiIds: scopedProdiIds,
        kelasKuliahId: kelasId,
      });
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat preview hitung ulang nilai.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async applyPrecisionRecalc({ body, request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin atau Pengelola Prodi yang dapat menerapkan hitung ulang nilai.' };
    }

    const payload = (body ?? {}) as {
      krsIds?: number[];
      allowLocked?: boolean;
      reason?: string;
      notifyDosen?: boolean;
    };

    try {
      const allowedProdiIds = await ProdiScopeService.getUserAccessibleProdiIds(user);
      const ipAddress =
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || null;
      const userAgent = request.headers.get('user-agent') || null;

      return await GradeRecalcService.applyPrecisionRecalc({
        krsIds: Array.isArray(payload.krsIds) ? payload.krsIds : [],
        allowLocked: Boolean(payload.allowLocked),
        reason: typeof payload.reason === 'string' ? payload.reason : '',
        notifyDosen: payload.notifyDosen !== false,
        actor: user,
        allowedProdiIds,
        ipAddress,
        userAgent,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Gagal menerapkan hitung ulang nilai.';
      set.status = msg.toLowerCase().includes('akses ditolak') ? 403 : 400;
      return { error: msg };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getKelasRecalcHistory({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi', 'dosen', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId, 10);
    if (Number.isNaN(kelasKuliahId)) {
      set.status = 400;
      return { error: 'ID Kelas tidak valid.' };
    }

    if (hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      const allowed = await ProdiScopeService.getUserAccessibleProdiIds(user);
      if (allowed !== null) {
        const kelasProdiId = await YudisiumController.getKelasProgramStudiId(kelasKuliahId);
        if (kelasProdiId === null) {
          set.status = 404;
          return { error: 'Kelas kuliah tidak ditemukan.' };
        }
        if (!allowed.includes(kelasProdiId)) {
          set.status = 403;
          return { error: 'Akses ditolak: kelas berada di luar cakupan program studi Anda.' };
        }
      }
    } else {
      const scopeError = await guardKelasScope(user, kelasKuliahId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }

    try {
      return await GradeRecalcService.getLatestRecalcHistoryForKelas(kelasKuliahId, user.id);
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal memuat riwayat hitung ulang nilai.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async acknowledgeKelasRecalc({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi', 'dosen', 'instruktur'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const kelasKuliahId = parseInt(params.kelasKuliahId, 10);
    if (Number.isNaN(kelasKuliahId)) {
      set.status = 400;
      return { error: 'ID Kelas tidak valid.' };
    }

    if (hasRole(user, ['super_admin', 'admin', 'prodi', 'kaprodi'])) {
      const allowed = await ProdiScopeService.getUserAccessibleProdiIds(user);
      if (allowed !== null) {
        const kelasProdiId = await YudisiumController.getKelasProgramStudiId(kelasKuliahId);
        if (kelasProdiId === null) {
          set.status = 404;
          return { error: 'Kelas kuliah tidak ditemukan.' };
        }
        if (!allowed.includes(kelasProdiId)) {
          set.status = 403;
          return { error: 'Akses ditolak: kelas berada di luar cakupan program studi Anda.' };
        }
      }
    } else {
      const scopeError = await guardKelasScope(user, kelasKuliahId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }

    const payload = (body ?? {}) as { recalcLogId?: string };
    const recalcLogId = typeof payload.recalcLogId === 'string' ? payload.recalcLogId.trim() : '';
    if (!recalcLogId) {
      set.status = 400;
      return { error: 'Parameter recalcLogId wajib diisi.' };
    }

    try {
      return await GradeRecalcService.acknowledgeRecalc(kelasKuliahId, recalcLogId, user);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menandai tinjauan hitung ulang.' };
    }
  }
}
