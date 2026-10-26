import { and, asc, desc, eq, gte, ilike, lte, or, type SQL, sql } from 'drizzle-orm';
import {
  applications,
  mahasiswa,
  paymentOrders,
  programStudi,
  tagihan,
  transaksiPembayaran,
  users,
} from '../models/schema';
import { db } from '../utils/db';

export interface CashFlowFilter {
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  kategori?: 'all' | 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  metode?: 'all' | 'qris' | 'va' | 'transfer_manual' | 'kasir';
  programStudiId?: number;
  search?: string;
  page?: number;
  limit?: number;
}

export class CashFlowService {
  /**
   * Mengambil Ringkasan Eksekutif Arus Kas (Inflow, Outflow/Void, Net, Breakdown)
   */
  static async getSummary(filter: CashFlowFilter) {
    const conditionsInflow: SQL<unknown>[] = [eq(paymentOrders.status, 'paid')];

    if (filter.startDate) {
      conditionsInflow.push(gte(paymentOrders.paidAt, new Date(`${filter.startDate}T00:00:00+08:00`)));
    }
    if (filter.endDate) {
      conditionsInflow.push(lte(paymentOrders.paidAt, new Date(`${filter.endDate}T23:59:59+08:00`)));
    }
    if (filter.kategori && filter.kategori !== 'all') {
      conditionsInflow.push(eq(paymentOrders.kategori, filter.kategori));
    }
    if (filter.metode && filter.metode !== 'all') {
      conditionsInflow.push(eq(paymentOrders.metodePembayaran, filter.metode));
    }

    const whereInflow = and(...conditionsInflow);

    // 1. Total Inflow dari payment_orders
    const [inflowRes] = await db
      .select({
        totalNominal: sql<number>`COALESCE(SUM(${paymentOrders.nominal}), 0)`,
        totalTransaksi: sql<number>`COUNT(*)`,
      })
      .from(paymentOrders)
      .where(whereInflow);

    const totalInflow = Number(inflowRes?.totalNominal || 0);
    const countInflow = Number(inflowRes?.totalTransaksi || 0);

    // 2. Total Outflow / Void dari transaksiPembayaran
    const conditionsOutflow: SQL<unknown>[] = [eq(transaksiPembayaran.isVoid, true)];
    if (filter.startDate) {
      conditionsOutflow.push(gte(transaksiPembayaran.updatedAt, new Date(`${filter.startDate}T00:00:00+08:00`)));
    }
    if (filter.endDate) {
      conditionsOutflow.push(lte(transaksiPembayaran.updatedAt, new Date(`${filter.endDate}T23:59:59+08:00`)));
    }

    const [outflowRes] = await db
      .select({
        totalNominal: sql<number>`COALESCE(SUM(${transaksiPembayaran.nominalBayar}), 0)`,
        totalTransaksi: sql<number>`COUNT(*)`,
      })
      .from(transaksiPembayaran)
      .where(and(...conditionsOutflow));

    const totalOutflow = Number(outflowRes?.totalNominal || 0);
    const countOutflow = Number(outflowRes?.totalTransaksi || 0);
    const netCashFlow = totalInflow - totalOutflow;

    // 3. Breakdown per Kategori
    const categoryBreakdown = await db
      .select({
        kategori: paymentOrders.kategori,
        totalNominal: sql<number>`COALESCE(SUM(${paymentOrders.nominal}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(paymentOrders)
      .where(whereInflow)
      .groupBy(paymentOrders.kategori);

    // 4. Breakdown per Metode Pembayaran
    const methodBreakdown = await db
      .select({
        metode: paymentOrders.metodePembayaran,
        channel: paymentOrders.channelKode,
        totalNominal: sql<number>`COALESCE(SUM(${paymentOrders.nominal}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(paymentOrders)
      .where(whereInflow)
      .groupBy(paymentOrders.metodePembayaran, paymentOrders.channelKode);

    return {
      totalInflow,
      totalOutflow,
      netCashFlow,
      totalTransaksi: countInflow + countOutflow,
      avgTransaksi: countInflow > 0 ? Math.round(totalInflow / countInflow) : 0,
      breakdownKategori: categoryBreakdown.map((c) => ({
        kategori: c.kategori,
        nominal: Number(c.totalNominal),
        count: Number(c.count),
      })),
      breakdownMetode: methodBreakdown.map((m) => ({
        metode: m.metode,
        channel: m.channel || 'standard',
        nominal: Number(m.totalNominal),
        count: Number(m.count),
      })),
    };
  }

  /**
   * Mengambil Tren Harian Arus Kas untuk Grafik Visualisasi
   */
  static async getTrend(filter: CashFlowFilter) {
    const conditions: SQL<unknown>[] = [eq(paymentOrders.status, 'paid')];
    if (filter.startDate) {
      conditions.push(gte(paymentOrders.paidAt, new Date(`${filter.startDate}T00:00:00+08:00`)));
    }
    if (filter.endDate) {
      conditions.push(lte(paymentOrders.paidAt, new Date(`${filter.endDate}T23:59:59+08:00`)));
    }
    if (filter.kategori && filter.kategori !== 'all') {
      conditions.push(eq(paymentOrders.kategori, filter.kategori));
    }

    const rows = await db
      .select({
        tanggal: sql<string>`TO_CHAR(timezone('Asia/Makassar', ${paymentOrders.paidAt}), 'YYYY-MM-DD')`,
        nominal: sql<number>`COALESCE(SUM(${paymentOrders.nominal}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(paymentOrders)
      .where(and(...conditions))
      .groupBy(sql`TO_CHAR(timezone('Asia/Makassar', ${paymentOrders.paidAt}), 'YYYY-MM-DD')`)
      .orderBy(sql`TO_CHAR(timezone('Asia/Makassar', ${paymentOrders.paidAt}), 'YYYY-MM-DD')`);

    return rows.map((r) => ({
      tanggal: r.tanggal,
      nominal: Number(r.nominal),
      count: Number(r.count),
    }));
  }

  /**
   * Buku Besar Kas (Ledger Table) Transaksi Masuk dan Keluar Terpadu
   */
  static async getLedger(filter: CashFlowFilter) {
    const page = filter.page || 1;
    const limit = filter.limit || 20;
    const offset = (page - 1) * limit;

    const conditions: SQL<unknown>[] = [eq(paymentOrders.status, 'paid')];

    if (filter.startDate) {
      conditions.push(gte(paymentOrders.paidAt, new Date(`${filter.startDate}T00:00:00+08:00`)));
    }
    if (filter.endDate) {
      conditions.push(lte(paymentOrders.paidAt, new Date(`${filter.endDate}T23:59:59+08:00`)));
    }
    if (filter.kategori && filter.kategori !== 'all') {
      conditions.push(eq(paymentOrders.kategori, filter.kategori));
    }
    if (filter.metode && filter.metode !== 'all') {
      conditions.push(eq(paymentOrders.metodePembayaran, filter.metode));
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

    const whereClause = and(...conditions);

    const [totalRes] = await db
      .select({ total: sql<number>`COUNT(*)` })
      .from(paymentOrders)
      .leftJoin(mahasiswa, eq(paymentOrders.mahasiswaId, mahasiswa.id))
      .leftJoin(applications, eq(paymentOrders.applicationId, applications.id))
      .where(whereClause);

    const total = Number(totalRes?.total || 0);

    const rows = await db
      .select({
        id: paymentOrders.id,
        orderId: paymentOrders.orderId,
        kategori: paymentOrders.kategori,
        nominal: paymentOrders.nominal,
        metodePembayaran: paymentOrders.metodePembayaran,
        channelKode: paymentOrders.channelKode,
        paidAt: paymentOrders.paidAt,
        gatewayRef: paymentOrders.gatewayRef,
        catatanVerifikasi: paymentOrders.catatanVerifikasi,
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
      .orderBy(desc(paymentOrders.paidAt))
      .limit(limit)
      .offset(offset);

    return {
      data: rows,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
