import { and, desc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { applications, mahasiswa, paymentOrders, tagihan, users } from '../models/schema';
import { db } from '../utils/db';
import { PaymentGatewayService } from './payment-gateway.service';

export interface VerificationFilter {
  page?: number;
  limit?: number;
  search?: string;
  kategori?: 'all' | 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  status?: 'pending' | 'paid' | 'rejected' | 'all';
}

export class FinanceVerificationService {
  /**
   * Mengambil antrean pembayaran (khususnya transfer_manual yang perlu verifikasi admin)
   */
  static async getQueue(filter: VerificationFilter) {
    const page = filter.page || 1;
    const limit = filter.limit || 15;
    const offset = (page - 1) * limit;

    const conditions: SQL<unknown>[] = [];

    if (filter.status && filter.status !== 'all') {
      conditions.push(eq(paymentOrders.status, filter.status));
    } else if (!filter.status) {
      conditions.push(eq(paymentOrders.status, 'pending'));
    }

    if (filter.kategori && filter.kategori !== 'all') {
      conditions.push(eq(paymentOrders.kategori, filter.kategori));
    }

    if (filter.search) {
      const q = `%${filter.search}%`;
      const searchCond = or(
        ilike(paymentOrders.orderId, q),
        ilike(mahasiswa.nama, q),
        ilike(mahasiswa.nim, q),
        ilike(applications.namaLengkap, q),
        ilike(applications.noPendaftar, q),
      );
      if (searchCond) conditions.push(searchCond);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [totalRes] = await db
      .select({ total: sql<number>`count(*)` })
      .from(paymentOrders)
      .leftJoin(mahasiswa, eq(paymentOrders.mahasiswaId, mahasiswa.id))
      .leftJoin(applications, eq(paymentOrders.applicationId, applications.id))
      .where(whereClause);

    const total = Number(totalRes?.total || 0);

    const items = await db
      .select({
        id: paymentOrders.id,
        orderId: paymentOrders.orderId,
        kategori: paymentOrders.kategori,
        nominal: paymentOrders.nominal,
        metodePembayaran: paymentOrders.metodePembayaran,
        channelKode: paymentOrders.channelKode,
        status: paymentOrders.status,
        buktiBayarUrl: paymentOrders.buktiBayarUrl,
        catatanPembayar: paymentOrders.catatanPembayar,
        catatanVerifikasi: paymentOrders.catatanVerifikasi,
        verifiedAt: paymentOrders.verifiedAt,
        paidAt: paymentOrders.paidAt,
        createdAt: paymentOrders.createdAt,
        tagihanId: paymentOrders.tagihanId,
        applicationId: paymentOrders.applicationId,
        mahasiswa: {
          id: mahasiswa.id,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
        },
        application: {
          id: applications.id,
          noPendaftar: applications.noPendaftar,
          namaLengkap: applications.namaLengkap,
        },
        verifier: {
          id: users.id,
          nama: users.nama,
        },
      })
      .from(paymentOrders)
      .leftJoin(mahasiswa, eq(paymentOrders.mahasiswaId, mahasiswa.id))
      .leftJoin(applications, eq(paymentOrders.applicationId, applications.id))
      .leftJoin(users, eq(paymentOrders.verifiedBy, users.id))
      .where(whereClause)
      .orderBy(desc(paymentOrders.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Setujui pembayaran manual oleh admin keuangan
   */
  static async approve(orderId: string, adminId: number, catatan?: string) {
    const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderId)).limit(1);

    if (!order) throw new Error('Order pembayaran tidak ditemukan');
    if (order.status === 'paid') throw new Error('Order sudah berstatus lunas');

    return await PaymentGatewayService.settleOrder(
      orderId,
      adminId,
      catatan || 'Pembayaran disetujui oleh Admin Keuangan',
    );
  }

  /**
   * Tolak pembayaran manual (misal bukti transfer tidak valid/kurang)
   */
  static async reject(orderId: string, adminId: number, alasan: string) {
    if (!alasan || alasan.trim().length === 0) {
      throw new Error('Alasan penolakan pembayaran wajib diisi');
    }

    const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderId)).limit(1);

    if (!order) throw new Error('Order pembayaran tidak ditemukan');
    if (order.status === 'paid') throw new Error('Pembayaran yang sudah lunas tidak dapat ditolak');

    const [updated] = await db
      .update(paymentOrders)
      .set({
        status: 'rejected',
        verifiedBy: adminId,
        verifiedAt: new Date(),
        catatanVerifikasi: alasan,
      })
      .where(eq(paymentOrders.id, order.id))
      .returning();

    return updated;
  }
}
