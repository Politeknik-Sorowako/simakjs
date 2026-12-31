import { BkdService } from '../services/bkd.service';
import { BkdDistribusiService } from '../services/bkd-distribusi.service';
import { BkdSignatureService } from '../services/bkd-signature.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { hasRole } from '../utils/role';
import type { AuthContext, UserRole } from '../utils/types';

const DISTRIBUSI_ROLES: UserRole[] = ['admin', 'super_admin', 'prodi', 'kaprodi'];

export class BkdController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRekap({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest', 'mahasiswa'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const periodeId = query?.periodeId;
    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode akademik wajib diisi.' };
    }

    // Dosen/Instruktur hanya dapat melihat BKD miliknya sendiri; admin/prodi/kaprodi bebas filter.
    const hasPrivilege = hasRole(user, ['admin', 'super_admin', 'prodi', 'kaprodi']);
    const isTeachingRole = hasRole(user, ['dosen', 'instruktur']);
    if (!hasPrivilege && !isTeachingRole) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    const parsedQueryDosenId = Number(query?.dosenId);
    let dosenId: number;
    if (hasPrivilege && Number.isFinite(parsedQueryDosenId) && parsedQueryDosenId > 0) {
      dosenId = parsedQueryDosenId;
    } else if (isTeachingRole && !hasPrivilege) {
      const profil = await BkdService.getDosenByEmail(user.email);
      if (!profil) {
        set.status = 400;
        return { error: 'Profil Dosen Anda tidak ditemukan.' };
      }
      dosenId = profil.id;
    } else if (hasPrivilege && isTeachingRole) {
      const profil = await BkdService.getDosenByEmail(user.email);
      if (!profil) {
        set.status = 400;
        return { error: 'Dosen wajib diisi.' };
      }
      dosenId = profil.id;
    } else {
      if (!Number.isFinite(parsedQueryDosenId) || parsedQueryDosenId <= 0) {
        set.status = 400;
        return { error: 'Dosen wajib diisi.' };
      }
      dosenId = parsedQueryDosenId;
    }

    try {
      const data = await BkdService.getRekap(dosenId, periodeId);
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil laporan BKD.' };
    }
  }

  /** Resolusi dosen yang boleh diakses untuk endpoint TTE: admin bebas, dosen self-only. */
  private static async resolveTargetDosen(
    user: NonNullable<Awaited<ReturnType<AuthContext['getCurrentUser']>>>,
    rawDosenId: unknown,
  ): Promise<{ ok: true; dosenId: number } | { ok: false; status: number; error: string }> {
    const hasPrivilege = hasRole(user, ['admin', 'super_admin', 'prodi', 'kaprodi']);
    const isTeachingRole = hasRole(user, ['dosen', 'instruktur']);
    const parsed = Number(rawDosenId);
    if (hasPrivilege && Number.isFinite(parsed) && parsed > 0) {
      return { ok: true, dosenId: parsed };
    }
    if (isTeachingRole) {
      const profil = await BkdService.getDosenByEmail(user.email);
      if (!profil) return { ok: false, status: 400, error: 'Profil Dosen Anda tidak ditemukan.' };
      return { ok: true, dosenId: profil.id };
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, status: 400, error: 'Dosen wajib diisi.' };
    }
    return { ok: true, dosenId: parsed };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getSignature({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest', 'mahasiswa', 'calon_mahasiswa'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const periodeId = query?.periodeId;
    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode akademik wajib diisi.' };
    }
    const target = await BkdController.resolveTargetDosen(user, query?.dosenId);
    if (!target.ok) {
      set.status = target.status;
      return { error: target.error };
    }
    try {
      const data = await BkdSignatureService.getStatus(target.dosenId, periodeId);
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil status tanda tangan BKD.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async signDosen({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest', 'mahasiswa', 'calon_mahasiswa'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const payload = (body ?? {}) as { dosenId?: number; periodeId?: string };
    const periodeId = payload.periodeId;
    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode akademik wajib diisi.' };
    }
    const isAdmin = hasRole(user, ['admin', 'super_admin']);
    const isTeachingRole = hasRole(user, ['dosen', 'instruktur']);
    if (!isAdmin && !isTeachingRole) {
      set.status = 403;
      return { error: 'Hanya Dosen Pengampu atau Admin yang dapat menandatangani BKD.' };
    }
    const target = await BkdController.resolveTargetDosen(user, payload.dosenId);
    if (!target.ok) {
      set.status = target.status;
      return { error: target.error };
    }
    if (!isAdmin) {
      const selfProfil = await BkdService.getDosenByEmail(user.email);
      if (!selfProfil || selfProfil.id !== target.dosenId) {
        set.status = 403;
        return { error: 'Dosen hanya dapat menandatangani BKD miliknya sendiri.' };
      }
    }
    try {
      const data = await BkdSignatureService.signDosen({
        dosenId: target.dosenId,
        periodeId,
        actorUserId: user.id,
      });
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menandatangani BKD.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async approveKaprodi({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['kaprodi', 'prodi', 'admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Hanya Kaprodi/Prodi atau Admin yang dapat menyetujui BKD.' };
    }
    const payload = (body ?? {}) as { dosenId?: number; periodeId?: string };
    const periodeId = payload.periodeId;
    const dosenId = Number(payload.dosenId);
    if (!periodeId || !Number.isFinite(dosenId) || dosenId <= 0) {
      set.status = 400;
      return { error: 'Dosen dan periode akademik wajib diisi.' };
    }
    const profil = await BkdService.getDosenProfileById(dosenId);
    if (!profil) {
      set.status = 404;
      return { error: 'Profil Dosen tidak ditemukan.' };
    }
    if (!hasRole(user, ['admin', 'super_admin'])) {
      const allowed = await ProdiScopeService.canAccessProdi(user, profil.programStudiId ?? null);
      if (!allowed) {
        set.status = 403;
        return { error: 'Akses ditolak. Dosen berada di luar scope prodi Anda.' };
      }
    }
    try {
      const data = await BkdSignatureService.approveKaprodi({
        dosenId,
        periodeId,
        actorUserId: user.id,
      });
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyetujui BKD.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async cancelSignature({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (hasRole(user, ['guest', 'mahasiswa', 'calon_mahasiswa'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }
    const payload = (body ?? {}) as { dosenId?: number; periodeId?: string; reason?: string };
    const periodeId = payload.periodeId;
    const reason = (payload.reason ?? '').trim();
    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode akademik wajib diisi.' };
    }
    if (reason.length < 3) {
      set.status = 400;
      return { error: 'Alasan pembatalan minimal 3 karakter.' };
    }

    const target = await BkdController.resolveTargetDosen(user, payload.dosenId);
    if (!target.ok) {
      set.status = target.status;
      return { error: target.error };
    }

    const isAdmin = hasRole(user, ['admin', 'super_admin']);
    const isProdiRole = hasRole(user, ['kaprodi', 'prodi']);
    const isTeachingRole = hasRole(user, ['dosen', 'instruktur']);

    const profil = await BkdService.getDosenProfileById(target.dosenId);
    if (!profil) {
      set.status = 404;
      return { error: 'Profil Dosen tidak ditemukan.' };
    }

    if (!isAdmin) {
      if (isProdiRole) {
        const allowed = await ProdiScopeService.canAccessProdi(user, profil.programStudiId ?? null);
        if (!allowed) {
          set.status = 403;
          return { error: 'Akses ditolak. Dosen berada di luar scope prodi Anda.' };
        }
      } else if (isTeachingRole) {
        const selfProfil = await BkdService.getDosenByEmail(user.email);
        if (!selfProfil || selfProfil.id !== target.dosenId) {
          set.status = 403;
          return { error: 'Dosen hanya dapat membatalkan tanda tangan BKD miliknya sendiri.' };
        }
        const current = await BkdSignatureService.getStatus(target.dosenId, periodeId);
        if (current.status === 'DISETUJUI') {
          set.status = 403;
          return {
            error: 'TTE BKD yang sudah disetujui hanya dapat dicabut oleh Prodi/Admin.',
          };
        }
      } else {
        set.status = 403;
        return { error: 'Anda tidak memiliki izin membatalkan tanda tangan BKD.' };
      }
    }

    try {
      const data = await BkdSignatureService.cancel({
        dosenId: target.dosenId,
        periodeId,
        actorUserId: user.id,
        reason,
      });
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membatalkan tanda tangan BKD.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async listDistribusi({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, DISTRIBUSI_ROLES)) {
      set.status = 403;
      return { error: 'Hanya Prodi/Admin yang dapat mengatur distribusi BAP.' };
    }
    const periodeId = query?.periodeId;
    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode akademik wajib diisi.' };
    }
    try {
      const data = await BkdDistribusiService.list(periodeId, user);
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil daftar distribusi BAP.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async setDistribusi({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, DISTRIBUSI_ROLES)) {
      set.status = 403;
      return { error: 'Hanya Prodi/Admin yang dapat mengatur distribusi BAP.' };
    }
    const payload = (body ?? {}) as {
      rombelPraktikumId?: number;
      periodeId?: string;
      dosenPengampuId?: number;
      catatan?: string | null;
    };
    const rombelPraktikumId = Number(payload.rombelPraktikumId);
    const dosenPengampuId = Number(payload.dosenPengampuId);
    const periodeId = payload.periodeId;
    if (!periodeId || !Number.isFinite(rombelPraktikumId) || rombelPraktikumId <= 0) {
      set.status = 400;
      return { error: 'Rombel praktikum dan periode akademik wajib diisi.' };
    }
    if (!Number.isFinite(dosenPengampuId) || dosenPengampuId <= 0) {
      set.status = 400;
      return { error: 'Dosen pengampu wajib dipilih.' };
    }
    try {
      const data = await BkdDistribusiService.set({
        rombelPraktikumId,
        periodeId,
        dosenPengampuId,
        catatan: payload.catatan ?? null,
        actorUserId: user.id,
        user,
      });
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menetapkan distribusi BAP.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async revokeDistribusi({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, DISTRIBUSI_ROLES)) {
      set.status = 403;
      return { error: 'Hanya Prodi/Admin yang dapat mencabut distribusi BAP.' };
    }
    const distribusiId = Number(params?.id);
    if (!Number.isFinite(distribusiId) || distribusiId <= 0) {
      set.status = 400;
      return { error: 'ID distribusi tidak valid.' };
    }
    try {
      const data = await BkdDistribusiService.revoke({
        distribusiId,
        actorUserId: user.id,
        user,
      });
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mencabut distribusi BAP.' };
    }
  }
}
