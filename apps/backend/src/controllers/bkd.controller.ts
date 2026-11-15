import { BkdService } from '../services/bkd.service';
import { hasRole } from '../utils/role';
import type { AuthContext } from '../utils/types';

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
}
