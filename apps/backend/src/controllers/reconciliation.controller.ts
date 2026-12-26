import { ReconciliationService, type ReconciliationStatus } from '../services/reconciliation.service';
import { hasRole } from '../utils/role';
import { getNowDateString } from '../utils/timezone';
import { AuthContext } from '../utils/types';

const KEUANGAN_ROLES = ['admin', 'keuangan'] as const;

export class ReconciliationController {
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
  static async getList({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await ReconciliationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const data = await ReconciliationService.list({
        tanggal: query?.tanggal ? String(query.tanggal) : undefined,
        rekeningId: query?.rekeningId ? Number(query.rekeningId) : undefined,
        status: (query?.status as ReconciliationStatus | 'all' | undefined) ?? 'all',
      });
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil data rekonsiliasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async run({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await ReconciliationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const tanggal = body?.tanggal ? String(body.tanggal) : getNowDateString();
      const data = await ReconciliationService.runDailyReconciliation(tanggal, {
        rekeningId: body?.rekeningId ? Number(body.rekeningId) : null,
        actorId: auth.user.id,
      });
      return { message: 'Rekonsiliasi harian berhasil dijalankan', data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menjalankan rekonsiliasi harian' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getUnmatchedQueue({ set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await ReconciliationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const data = await ReconciliationService.getUnmatchedQueue();
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil antrean rekonsiliasi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async matchRow({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await ReconciliationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const updated = await ReconciliationService.matchStatementRow(
        Number(params.id),
        body?.orderId ? String(body.orderId) : undefined,
        auth.user.id,
      );
      return { message: 'Baris mutasi berhasil dicocokkan', data: updated };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal mencocokkan baris mutasi';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async unmatchRow({ params, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await ReconciliationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const updated = await ReconciliationService.unmatchStatementRow(Number(params.id));
      return { message: 'Kecocokan baris mutasi berhasil dicabut', data: updated };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal mencabut kecocokan baris mutasi';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }
}
