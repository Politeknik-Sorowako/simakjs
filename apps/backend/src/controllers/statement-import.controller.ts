import { StatementImportService } from '../services/statement-import.service';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

const KEUANGAN_ROLES = ['admin', 'keuangan'] as const;

export class StatementImportController {
  private static async authorize(getCurrentUser: AuthContext['getCurrentUser'], set: { status?: number | string }) {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { user: null, error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, [...KEUANGAN_ROLES])) {
      set.status = 403;
      return { user: null, error: 'Akses ditolak. Khusus admin atau staf keuangan.' };
    }
    return { user, error: null };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async import({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await StatementImportController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const summary = await StatementImportService.import(
        String(body.content ?? ''),
        Number(body.rekeningId),
        auth.user.id,
        body.fileName,
      );
      return { message: 'Impor mutasi berhasil diproses', data: summary };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengimpor mutasi bank' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getImports({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await StatementImportController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const rekeningId = query?.rekeningId ? Number(query.rekeningId) : undefined;
      const data = await StatementImportService.getImports(rekeningId);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil riwayat impor mutasi' };
    }
  }
}
