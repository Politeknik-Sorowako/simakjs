import type { PaymentKategori } from '../services/payment-provider';
import { RekeningService } from '../services/rekening-pembayaran.service';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

const KEUANGAN_ROLES = ['admin', 'keuangan'] as const;

export class RekeningPembayaranController {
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
    const auth = await RekeningPembayaranController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const kategori = query?.kategori as PaymentKategori | undefined;
      const data = await RekeningService.getAll(kategori);
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil data rekening pembayaran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async create({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await RekeningPembayaranController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const created = await RekeningService.create({
        kategori: body.kategori,
        namaRekening: body.namaRekening,
        nomorRekening: body.nomorRekening,
        bank: body.bank,
        merchantId: body.merchantId ?? null,
        vaPrefix: body.vaPrefix ?? null,
        providerId: body.providerId ?? null,
        isActive: body.isActive ?? true,
      });
      set.status = 201;
      return { message: 'Rekening pembayaran berhasil ditambahkan', data: created };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan rekening pembayaran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async update({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await RekeningPembayaranController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const updated = await RekeningService.update(Number(params.id), {
        ...(body.kategori !== undefined ? { kategori: body.kategori } : {}),
        ...(body.namaRekening !== undefined ? { namaRekening: body.namaRekening } : {}),
        ...(body.nomorRekening !== undefined ? { nomorRekening: body.nomorRekening } : {}),
        ...(body.bank !== undefined ? { bank: body.bank } : {}),
        ...(body.merchantId !== undefined ? { merchantId: body.merchantId } : {}),
        ...(body.vaPrefix !== undefined ? { vaPrefix: body.vaPrefix } : {}),
        ...(body.providerId !== undefined ? { providerId: body.providerId } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      });
      return { message: 'Rekening pembayaran berhasil diperbarui', data: updated };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal memperbarui rekening pembayaran';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async delete({ params, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await RekeningPembayaranController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const deleted = await RekeningService.delete(Number(params.id));
      return { message: 'Rekening pembayaran berhasil dihapus', data: deleted };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal menghapus rekening pembayaran';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }
}
