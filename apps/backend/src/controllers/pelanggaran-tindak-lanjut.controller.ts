import { DocumentSignatureService } from '../services/document-signature.service';
import { PelanggaranTindakLanjutService } from '../services/pelanggaran-tindak-lanjut.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { NotFoundError } from '../utils/errors';
import { hasRole, isStaff } from '../utils/role';
import type { AuthContext, UserPayload, UserRole } from '../utils/types';

export class PelanggaranTindakLanjutController {
  /**
   * Guard scoping prodi pada kasus tindak lanjut. Role global (admin/super_admin/
   * kemahasiswaan/wadir/direktur atau `isGlobalScope`) bebas; role non-global
   * (kaprodi/prodi) hanya boleh mengakses kasus pada prodi lingkupnya.
   * `programStudiId` null (mahasiswa tanpa prodi) → fail-closed.
   */
  private static async canAccessKasus(user: UserPayload, programStudiId: number | null): Promise<boolean> {
    const accessibleProdi = await ProdiScopeService.getEffectiveProdiScopeIds(user);
    if (accessibleProdi === null) return true;
    return accessibleProdi.includes(programStudiId ?? -1);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async list({ query, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }
      if (!isStaff(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      return await PelanggaranTindakLanjutService.list(user, {
        status: query?.status,
        tingkat: query?.tingkat,
        periodeId: query?.periodeId,
        page: query?.page ? parseInt(query.page, 10) : 1,
        limit: query?.limit ? parseInt(query.limit, 10) : 20,
      });
    } catch (e: unknown) {
      console.error('[PelanggaranTindakLanjutController.list] Error:', e);
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Terjadi kesalahan sistem.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getById({ params, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }
      if (!isStaff(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const id = parseInt(params.id, 10);
      if (isNaN(id)) {
        set.status = 400;
        return { error: 'ID kasus tidak valid.' };
      }

      const detail = await PelanggaranTindakLanjutService.getById(user, id);

      if (!(await PelanggaranTindakLanjutController.canAccessKasus(user, detail.programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Kasus berada di luar scope prodi Anda.' };
      }

      return detail;
    } catch (e: unknown) {
      if (e instanceof NotFoundError) {
        set.status = 404;
        return { error: e.message };
      }
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Terjadi kesalahan sistem.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async submitForm({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }
      if (!isStaff(user)) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const id = parseInt(params.id, 10);
      if (isNaN(id)) {
        set.status = 400;
        return { error: 'ID kasus tidak valid.' };
      }

      const prodiId = await PelanggaranTindakLanjutService.getKasusProdiId(id);
      if (!(await PelanggaranTindakLanjutController.canAccessKasus(user, prodiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Kasus berada di luar scope prodi Anda.' };
      }

      return await PelanggaranTindakLanjutService.submitForm(user, id, body);
    } catch (e: unknown) {
      if (e instanceof NotFoundError) {
        set.status = 404;
        return { error: e.message };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan formulir.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async approve({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const id = parseInt(params.id, 10);
      if (isNaN(id)) {
        set.status = 400;
        return { error: 'ID kasus tidak valid.' };
      }

      const metode: 'TTE' | 'MANUAL' = body.metode || body.tipe || 'TTE';
      let signatureUuid: string | undefined = body.signatureUuid;

      const detail = await PelanggaranTindakLanjutService.getById(user, id);
      if (!(await PelanggaranTindakLanjutController.canAccessKasus(user, detail.programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Kasus berada di luar scope prodi Anda.' };
      }

      // Jika metode TTE, tanda tangani dokumen snapshot
      if (metode === 'TTE') {
        const docType =
          detail.tingkat === 'LEVEL_4'
            ? 'TL_BA_KOMDIS'
            : detail.tingkat === 'LEVEL_2'
              ? 'TL_PEMANGGILAN_ORTU'
              : 'TL_COACHING';

        const activeStep = detail.persetujuanList.find((p) => p.status === 'MENUNGGU');
        const approverRole = activeStep?.approverRole || user.role;

        const signerJabatan =
          approverRole === 'direktur'
            ? 'Direktur'
            : approverRole === 'wadir1'
              ? 'Wakil Direktur 1'
              : approverRole === 'wadir3'
                ? 'Wakil Direktur 3'
                : approverRole === 'kaprodi'
                  ? `Kaprodi ${detail.prodiNama || ''}`
                  : approverRole;

        const signRes = await DocumentSignatureService.signTindakLanjut(
          id,
          docType,
          approverRole,
          {
            userId: user.id,
            nama: user.nama,
            jabatan: signerJabatan,
          },
          {
            mahasiswaId: detail.mahasiswaId,
            nim: detail.nim,
            nama: detail.namaMahasiswa,
            prodi: detail.prodiNama,
            tingkat: detail.tingkat,
            periodeId: detail.periodeId,
            formCoaching: detail.formCoaching,
            suratPemanggilanOrtu: detail.suratPemanggilanOrtu,
            beritaAcaraSidang: detail.beritaAcaraSidang,
          },
        );

        signatureUuid = signRes.verifyUuid;
      }

      return await PelanggaranTindakLanjutService.approve(user, id, {
        metode,
        catatan: body.catatan,
        signatureUuid,
        dokumenScanUrl: body.dokumenScanUrl,
      });
    } catch (e: unknown) {
      if (e instanceof NotFoundError) {
        set.status = 404;
        return { error: e.message };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memberikan persetujuan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async reject({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const id = parseInt(params.id, 10);
      if (isNaN(id)) {
        set.status = 400;
        return { error: 'ID kasus tidak valid.' };
      }

      const catatan = body.catatan || body.alasan || 'Permintaan revisi berkas';

      // Guard scope + otorisasi: hanya approver tahap aktif (atau admin/super_admin)
      // yang boleh mengembalikan berkas, dan hanya saat status menunggu persetujuan.
      const detail = await PelanggaranTindakLanjutService.getById(user, id);
      if (!(await PelanggaranTindakLanjutController.canAccessKasus(user, detail.programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Kasus berada di luar scope prodi Anda.' };
      }
      if (detail.status !== 'MENUNGGU_PERSETUJUAN') {
        set.status = 409;
        return { error: `Kasus tidak dalam status menunggu persetujuan (status saat ini: ${detail.status}).` };
      }
      const activeStep = detail.persetujuanList.find((p) => p.status === 'MENUNGGU');
      if (!activeStep) {
        set.status = 409;
        return { error: 'Tidak ada tahapan persetujuan yang aktif.' };
      }
      // Evaluasi terhadap gabungan `roles` (bukan hanya `role` legacy) agar admin
      // multi-role yang role primernya bukan admin tetap dapat menolak, konsisten
      // dengan `hasRole()` dan `isCurrentPendingApprover` di frontend.
      const rejectorRoles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role];
      const canReject =
        rejectorRoles.includes(activeStep.approverRole as UserRole) ||
        rejectorRoles.includes('admin') ||
        rejectorRoles.includes('super_admin');
      if (!canReject) {
        set.status = 403;
        return { error: `Akses ditolak. Tahap ini memerlukan peran ${activeStep.approverRole}.` };
      }

      return await PelanggaranTindakLanjutService.reject(user, id, catatan);
    } catch (e: unknown) {
      if (e instanceof NotFoundError) {
        set.status = 404;
        return { error: e.message };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menolak/meminta revisi.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async batal({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const id = parseInt(params.id, 10);
      if (isNaN(id)) {
        set.status = 400;
        return { error: 'ID kasus tidak valid.' };
      }

      if (!hasRole(user, ['admin', 'super_admin', 'kemahasiswaan'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin/Kemahasiswaan yang dapat membatalkan kasus.' };
      }

      const prodiId = await PelanggaranTindakLanjutService.getKasusProdiId(id);
      if (!(await PelanggaranTindakLanjutController.canAccessKasus(user, prodiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Kasus berada di luar scope prodi Anda.' };
      }

      return await PelanggaranTindakLanjutService.batal(user, id, body.alasan);
    } catch (e: unknown) {
      if (e instanceof NotFoundError) {
        set.status = 404;
        return { error: e.message };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membatalkan kasus.' };
    }
  }
}
