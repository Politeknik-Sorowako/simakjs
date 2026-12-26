import {
  type JenisTransaksiKelompok,
  type JenisTransaksiRefType,
  JenisTransaksiService,
} from '../services/jenis-transaksi.service';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

const KEUANGAN_ROLES = ['admin', 'keuangan'] as const;

export class JenisTransaksiController {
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
  static async getAll({ set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await JenisTransaksiController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const data = await JenisTransaksiService.getAll();
      return { success: true, data };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil data jenis transaksi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async create({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await JenisTransaksiController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const created = await JenisTransaksiService.create({
        kode: body.kode,
        nama: body.nama,
        refType: (body.refType ?? 'none') as JenisTransaksiRefType,
        kelompok: (body.kelompok ?? 'lainnya') as JenisTransaksiKelompok,
        isActive: body.isActive ?? true,
      });
      set.status = 201;
      return { message: 'Jenis transaksi berhasil ditambahkan', data: created };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menambahkan jenis transaksi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async update({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await JenisTransaksiController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const updated = await JenisTransaksiService.update(Number(params.id), {
        ...(body.kode !== undefined ? { kode: body.kode } : {}),
        ...(body.nama !== undefined ? { nama: body.nama } : {}),
        ...(body.refType !== undefined ? { refType: body.refType as JenisTransaksiRefType } : {}),
        ...(body.kelompok !== undefined ? { kelompok: body.kelompok as JenisTransaksiKelompok } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      });
      return { message: 'Jenis transaksi berhasil diperbarui', data: updated };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal memperbarui jenis transaksi';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async delete({ params, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const auth = await JenisTransaksiController.authorize(getCurrentUser, set);
    if (!auth.user) return { error: auth.error };
    try {
      const deleted = await JenisTransaksiService.delete(Number(params.id));
      return { message: 'Jenis transaksi berhasil dihapus', data: deleted };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal menghapus jenis transaksi';
      set.status = message.includes('tidak ditemukan') ? 404 : 400;
      return { error: message };
    }
  }
}
