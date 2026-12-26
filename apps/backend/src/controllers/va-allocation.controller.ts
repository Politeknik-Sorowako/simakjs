import type { PaymentKategori } from '../services/payment-provider';
import { VaAllocationService, type VaAllocationStatus } from '../services/va-allocation.service';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

const KEUANGAN_ROLES = ['admin', 'keuangan'] as const;

export class VaAllocationController {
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
  static async getAll({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await VaAllocationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const data = await VaAllocationService.list({
        search: query?.search ? String(query.search) : undefined,
        status: (query?.status as VaAllocationStatus | 'all' | undefined) ?? 'all',
        kategori: (query?.kategori as PaymentKategori | 'all' | undefined) ?? 'all',
      });
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil data alokasi VA' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async create({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await VaAllocationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const created = await VaAllocationService.create({
        vaNumber: body.vaNumber,
        nim: body.nim ?? null,
        noPendaftar: body.noPendaftar ?? null,
        kategori: body.kategori ?? null,
        rekeningId: body.rekeningId ?? null,
      });
      set.status = 201;
      return { message: 'Alokasi VA berhasil ditambahkan', data: created };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan alokasi VA' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async importCsv({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await VaAllocationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const summary = await VaAllocationService.importCsv(String(body.content ?? ''), auth.user.id, {
        fileName: body.fileName,
        rekeningId: body.rekeningId ? Number(body.rekeningId) : null,
        kategori: body.kategori ?? null,
      });
      return { message: 'Impor alokasi VA berhasil diproses', data: summary };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengimpor alokasi VA' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async release({ params, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await VaAllocationController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const released = await VaAllocationService.release(Number(params.id));
      return { message: 'Alokasi VA berhasil dirilis', data: released };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal merilis alokasi VA';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }
}
