import { RpsService } from '../services/rps.service';
import {
  canEditMkScope,
  getRencanaEvaluasiMataKuliahId,
  getRpsMataKuliah,
  getTopikRpsMataKuliah,
  guardMkScope,
  RPS_EDITOR_ROLES,
} from '../utils/dosen-scope';
import { hasRole, isStaff } from '../utils/role';
import { AuthContext } from '../utils/types';

export class RpsController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async bulkGenerate({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin.' };
    }
    const result = await RpsService.bulkGenerateRps(body.kurikulumId, body.semester, body.periodeId);
    set.status = 201;
    return {
      message: `${result.created.length} RPS berhasil dibuat dari kurikulum semester ${body.semester}`,
      ...result,
    };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRps({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = query?.mataKuliahId ? parseInt(query.mataKuliahId) : undefined;
    const periodeId = query?.periodeId;
    if (!mkId || !periodeId) {
      set.status = 400;
      return { error: 'mataKuliahId dan periodeId harus dikirim' };
    }
    // Semua staf boleh MEMBACA RPS (termasuk dosen/instruktur non-pengampu);
    // hak ubah ditandai lewat `canEdit` agar frontend menampilkan mode baca-saja.
    const canEdit = await canEditMkScope(user, mkId, periodeId);
    const rps = await RpsService.getRps(mkId, periodeId);
    return { rps, canEdit };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async createRps({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const scopeError = await guardMkScope(user, body.mataKuliahId, body.periodeId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    const newRps = await RpsService.createRps(body);
    set.status = 201;
    return newRps;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateRps({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const rpsInfo = await getRpsMataKuliah(parseInt(params.id));
    if (rpsInfo) {
      const scopeError = await guardMkScope(user, rpsInfo.mataKuliahId, rpsInfo.periodeId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const updated = await RpsService.updateRps(parseInt(params.id), body);
    if (!updated) {
      set.status = 404;
      return { error: 'RPS tidak ditemukan' };
    }
    return updated;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async addTopik({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const rpsInfo = await getRpsMataKuliah(parseInt(params.id));
    if (rpsInfo) {
      const scopeError = await guardMkScope(user, rpsInfo.mataKuliahId, rpsInfo.periodeId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const newTopik = await RpsService.addTopik(parseInt(params.id), body);
    set.status = 201;
    return newTopik;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateTopik({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const rpsInfo = await getTopikRpsMataKuliah(parseInt(params.topikId));
    if (rpsInfo) {
      const scopeError = await guardMkScope(user, rpsInfo.mataKuliahId, rpsInfo.periodeId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const updated = await RpsService.updateTopik(parseInt(params.topikId), body);
    if (!updated) {
      set.status = 404;
      return { error: 'Topik tidak ditemukan' };
    }
    return updated;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async deleteTopik({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const rpsInfo = await getTopikRpsMataKuliah(parseInt(params.topikId));
    if (rpsInfo) {
      const scopeError = await guardMkScope(user, rpsInfo.mataKuliahId, rpsInfo.periodeId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const deleted = await RpsService.deleteTopik(parseInt(params.topikId));
    if (!deleted) {
      set.status = 404;
      return { error: 'Topik tidak ditemukan' };
    }
    return { message: 'Topik RPS berhasil dihapus' };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRencanaEvaluasi({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = query?.mataKuliahId ? parseInt(query.mataKuliahId) : undefined;
    if (!mkId) {
      set.status = 400;
      return { error: 'mataKuliahId harus dikirim' };
    }
    // Rencana evaluasi bersifat baca-saja bagi staf (termasuk dosen non-pengampu).
    return await RpsService.getRencanaEvaluasi(mkId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async createRencanaEvaluasi({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const scopeError = await guardMkScope(user, body.mataKuliahId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    try {
      const newEval = await RpsService.createRencanaEvaluasi(body);
      set.status = 201;
      return newEval;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateRencanaEvaluasi({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = await getRencanaEvaluasiMataKuliahId(parseInt(params.id));
    if (mkId) {
      const scopeError = await guardMkScope(user, mkId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    try {
      const updated = await RpsService.updateRencanaEvaluasi(parseInt(params.id), body);
      if (!updated) {
        set.status = 404;
        return { error: 'Data tidak ditemukan' };
      }
      return updated;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async copyRps({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const scopeError = await guardMkScope(user, body.targetMataKuliahId, body.targetPeriodeId);
    if (scopeError) {
      set.status = 403;
      return { error: scopeError };
    }
    try {
      const newRps = await RpsService.copyRps(body.sourceRpsId, body.targetPeriodeId, body.targetMataKuliahId, {
        copyCpmk: body.copyCpmk,
        copyRencanaEvaluasi: body.copyRencanaEvaluasi,
      });
      set.status = 201;
      return newRps;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAvailableSources({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'dosen', 'instruktur', 'prodi', 'kaprodi', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }
      const search = query?.search;
      const prodiId = query?.prodiId ? parseInt(query.prodiId) : undefined;
      const periodeId = query?.periodeId;
      return await RpsService.getAvailableSources({ search, prodiId, periodeId });
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat daftar sumber RPS' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async deleteRencanaEvaluasi({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = await getRencanaEvaluasiMataKuliahId(parseInt(params.id));
    if (mkId) {
      const scopeError = await guardMkScope(user, mkId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const deleted = await RpsService.deleteRencanaEvaluasi(parseInt(params.id));
    if (!deleted) {
      set.status = 404;
      return { error: 'Data tidak ditemukan' };
    }
    return { message: 'Rencana Evaluasi berhasil dihapus' };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getEvaluasiSubCpmk({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isStaff(user)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    // Baca-saja: pemetaan Sub-CPMK ke rencana evaluasi boleh dilihat staf.
    const evaluasiId = parseInt(params.id);
    return await RpsService.getEvaluasiSubCpmk(evaluasiId);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async attachEvaluasiSubCpmk({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = await getRencanaEvaluasiMataKuliahId(parseInt(params.id));
    if (mkId) {
      const scopeError = await guardMkScope(user, mkId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const evaluasiId = parseInt(params.id);
    const newData = await RpsService.attachEvaluasiSubCpmk(evaluasiId, body);
    set.status = 201;
    return newData;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async detachEvaluasiSubCpmk({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, RPS_EDITOR_ROLES)) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const mkId = await getRencanaEvaluasiMataKuliahId(parseInt(params.id));
    if (mkId) {
      const scopeError = await guardMkScope(user, mkId);
      if (scopeError) {
        set.status = 403;
        return { error: scopeError };
      }
    }
    const evaluasiId = parseInt(params.id);
    const subCpmkId = parseInt(params.subCpmkId);
    const deleted = await RpsService.detachEvaluasiSubCpmk(evaluasiId, subCpmkId);
    if (!deleted) {
      set.status = 404;
      return { error: 'Data tidak ditemukan' };
    }
    return { message: 'SubCPMK berhasil diunlink dari Evaluasi' };
  }
}
