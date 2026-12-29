import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
  paymentCallbacks,
  paymentOrders,
  paymentReconciliations,
  paymentStatementImports,
  paymentStatementRows,
  rekeningPembayaran,
} from '../models/schema';
import { db } from '../utils/db';
import { PaymentGatewayService } from './payment-gateway.service';
import { SystemParameterService } from './system-parameter.service';

export type ReconciliationStatus = 'matched' | 'unmatched' | 'mismatch';

export interface ReconciliationListFilter {
  tanggal?: string;
  rekeningId?: number;
  status?: ReconciliationStatus | 'all';
}

export interface UnmatchedQueueItem {
  source: 'statement' | 'callback';
  id: number;
  rekeningId: number | null;
  tanggal: string | null;
  vaNumber: string | null;
  nominal: number | null;
  status: string;
  message: string | null;
  matchedOrderId: number | null;
  createdAt: Date | string;
}

function assertTanggal(value: string): string {
  const trimmed = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new Error('Format tanggal harus YYYY-MM-DD');
  }
  return trimmed;
}

export class ReconciliationService {
  private static async getTolerance(): Promise<number> {
    try {
      const raw = await SystemParameterService.getNumber('PAYMENT_RECONCILE_TOLERANCE_RUPIAH');
      return Math.max(0, Math.floor(Number.isFinite(raw) ? raw : 0));
    } catch {
      return 0;
    }
  }

  /**
   * Jalankan rekonsiliasi harian per rekening:
   * - auto-settle baris mutasi berklasifikasi `matched` ke order pending,
   * - bandingkan total mutasi masuk vs total order lunas sistem,
   * - simpan/upsert ringkasan `payment_reconciliations` (matched/unmatched/mismatch).
   */
  static async runDailyReconciliation(
    tanggalInput: string,
    options: { rekeningId?: number | null; actorId?: number } = {},
  ) {
    const tanggal = assertTanggal(tanggalInput);
    const tolerance = await ReconciliationService.getTolerance();

    let rekenings: Array<{ id: number; kategori: string; namaRekening: string }> = [];
    if (options.rekeningId) {
      rekenings = await db
        .select({
          id: rekeningPembayaran.id,
          kategori: rekeningPembayaran.kategori,
          namaRekening: rekeningPembayaran.namaRekening,
        })
        .from(rekeningPembayaran)
        .where(eq(rekeningPembayaran.id, options.rekeningId))
        .limit(1);
      if (rekenings.length === 0) throw new Error('Rekening pembayaran tidak ditemukan');
    } else {
      rekenings = await db
        .select({
          id: rekeningPembayaran.id,
          kategori: rekeningPembayaran.kategori,
          namaRekening: rekeningPembayaran.namaRekening,
        })
        .from(rekeningPembayaran)
        .orderBy(rekeningPembayaran.id);
    }

    const results: Array<typeof paymentReconciliations.$inferSelect> = [];

    for (const rekening of rekenings) {
      const statementRows = await db
        .select({
          id: paymentStatementRows.id,
          nominal: paymentStatementRows.nominal,
          direction: paymentStatementRows.direction,
          classification: paymentStatementRows.classification,
          matchedOrderId: paymentStatementRows.matchedOrderId,
        })
        .from(paymentStatementRows)
        .innerJoin(paymentStatementImports, eq(paymentStatementRows.importId, paymentStatementImports.id))
        .where(
          and(
            eq(paymentStatementImports.rekeningId, rekening.id),
            eq(paymentStatementRows.tanggal, tanggal),
            ne(paymentStatementRows.classification, 'error'),
          ),
        );

      // Auto-settle baris matched yang masih menunjuk ke order pending (kanal nol-API).
      const matchedOrderIds = new Set<number>();
      for (const row of statementRows) {
        if (row.classification === 'matched' && row.matchedOrderId) {
          const [order] = await db
            .select()
            .from(paymentOrders)
            .where(eq(paymentOrders.id, row.matchedOrderId))
            .limit(1);
          if (order) {
            matchedOrderIds.add(order.id);
            if (order.status === 'pending') {
              if (order.metodePembayaran === 'kasir' || order.metodePembayaran === 'transfer_manual') {
                continue;
              }
              try {
                await PaymentGatewayService.settleOrder(
                  order.orderId,
                  options.actorId,
                  `Settle otomatis rekonsiliasi mutasi bank ${tanggal}`,
                );
              } catch {
                // Biarkan status mismatch/unmatched menangkap kegagalan settle.
              }
            }
          }
        }
      }

      const creditRows = statementRows.filter((row) => row.direction !== 'debit');
      const debitRows = statementRows.filter((row) => row.direction === 'debit');

      const totalMasuk = creditRows.reduce((sum, row) => sum + (row.nominal ?? 0), 0);
      const totalKeluar = debitRows.reduce((sum, row) => sum + (row.nominal ?? 0), 0);

      const matchedCount = creditRows.filter((row) => row.classification === 'matched').length;
      const unmatchedCount = creditRows.filter((row) => row.classification === 'unmatched').length;
      const mismatchCount = creditRows.filter((row) => row.classification === 'mismatch').length;

      const paidByDateCond = sql`(${paymentOrders.paidAt} AT TIME ZONE 'Asia/Makassar')::date = CAST(${tanggal} AS date)`;
      const paidByDate = await db
        .select({ id: paymentOrders.id, nominal: paymentOrders.nominal })
        .from(paymentOrders)
        .where(and(eq(paymentOrders.rekeningId, rekening.id), eq(paymentOrders.status, 'paid'), paidByDateCond));

      const paidByIds =
        matchedOrderIds.size > 0
          ? await db
              .select({ id: paymentOrders.id, nominal: paymentOrders.nominal })
              .from(paymentOrders)
              .where(and(inArray(paymentOrders.id, [...matchedOrderIds]), eq(paymentOrders.status, 'paid')))
          : [];

      const paidOrdersMap = new Map<number, number>();
      for (const order of paidByDate) paidOrdersMap.set(order.id, order.nominal);
      for (const order of paidByIds) paidOrdersMap.set(order.id, order.nominal);
      const totalSistem = [...paidOrdersMap.values()].reduce((sum, nominal) => sum + nominal, 0);

      const selisih = totalMasuk - totalSistem;
      let status: ReconciliationStatus;
      if (mismatchCount > 0) {
        status = 'mismatch';
      } else if (unmatchedCount > 0) {
        status = 'unmatched';
      } else if (Math.abs(selisih) > tolerance) {
        status = 'mismatch';
      } else if (matchedCount > 0 || (totalMasuk === 0 && totalSistem === 0)) {
        status = 'matched';
      } else {
        status = 'unmatched';
      }

      const [previous] = await db
        .select()
        .from(paymentReconciliations)
        .where(
          and(
            eq(paymentReconciliations.rekeningId, rekening.id),
            sql`${paymentReconciliations.tanggal} < CAST(${tanggal} AS date)`,
          ),
        )
        .orderBy(desc(paymentReconciliations.tanggal))
        .limit(1);
      const saldoAwal = previous ? previous.saldoAwal + previous.totalMasuk - previous.totalKeluar : 0;

      const catatan =
        status === 'matched'
          ? `Cocok: mutasi masuk Rp ${totalMasuk.toLocaleString('id-ID')} = order lunas Rp ${totalSistem.toLocaleString('id-ID')}`
          : status === 'mismatch'
            ? `Selisih Rp ${selisih.toLocaleString('id-ID')} antara mutasi masuk dan order lunas sistem`
            : `${unmatchedCount} baris mutasi belum cocok dengan order sistem`;

      const [saved] = await db
        .insert(paymentReconciliations)
        .values({
          rekeningId: rekening.id,
          tanggal,
          saldoAwal,
          totalMasuk,
          totalKeluar,
          totalSistem,
          selisih,
          matchedCount,
          unmatchedCount,
          mismatchCount,
          status,
          catatan,
        })
        .onConflictDoUpdate({
          target: [paymentReconciliations.rekeningId, paymentReconciliations.tanggal],
          set: {
            saldoAwal,
            totalMasuk,
            totalKeluar,
            totalSistem,
            selisih,
            matchedCount,
            unmatchedCount,
            mismatchCount,
            status,
            catatan,
            updatedAt: new Date(),
          },
        })
        .returning();
      results.push(saved);
    }

    return results;
  }

  static async list(filter: ReconciliationListFilter = {}) {
    const conditions = [];
    if (filter.tanggal) {
      conditions.push(eq(paymentReconciliations.tanggal, assertTanggal(filter.tanggal)));
    }
    if (filter.rekeningId) {
      conditions.push(eq(paymentReconciliations.rekeningId, filter.rekeningId));
    }
    if (filter.status && filter.status !== 'all') {
      conditions.push(eq(paymentReconciliations.status, filter.status));
    }

    const query = db
      .select({
        id: paymentReconciliations.id,
        rekeningId: paymentReconciliations.rekeningId,
        tanggal: paymentReconciliations.tanggal,
        saldoAwal: paymentReconciliations.saldoAwal,
        totalMasuk: paymentReconciliations.totalMasuk,
        totalKeluar: paymentReconciliations.totalKeluar,
        totalSistem: paymentReconciliations.totalSistem,
        selisih: paymentReconciliations.selisih,
        matchedCount: paymentReconciliations.matchedCount,
        unmatchedCount: paymentReconciliations.unmatchedCount,
        mismatchCount: paymentReconciliations.mismatchCount,
        status: paymentReconciliations.status,
        catatan: paymentReconciliations.catatan,
        createdAt: paymentReconciliations.createdAt,
        updatedAt: paymentReconciliations.updatedAt,
        namaRekening: rekeningPembayaran.namaRekening,
        kategoriRekening: rekeningPembayaran.kategori,
        bankRekening: rekeningPembayaran.bank,
      })
      .from(paymentReconciliations)
      .leftJoin(rekeningPembayaran, eq(paymentReconciliations.rekeningId, rekeningPembayaran.id));

    if (conditions.length > 0) {
      return await query
        .where(and(...conditions))
        .orderBy(desc(paymentReconciliations.tanggal), desc(paymentReconciliations.id))
        .limit(200);
    }
    return await query.orderBy(desc(paymentReconciliations.tanggal), desc(paymentReconciliations.id)).limit(200);
  }

  /**
   * Antrean rekonsiliasi: baris mutasi unmatched/mismatch + callback VA tak dikenal.
   */
  static async getUnmatchedQueue(): Promise<UnmatchedQueueItem[]> {
    const statementRows = await db
      .select({
        id: paymentStatementRows.id,
        rekeningId: paymentStatementImports.rekeningId,
        tanggal: paymentStatementRows.tanggal,
        vaNumber: paymentStatementRows.vaNumber,
        nominal: paymentStatementRows.nominal,
        classification: paymentStatementRows.classification,
        message: paymentStatementRows.message,
        matchedOrderId: paymentStatementRows.matchedOrderId,
        createdAt: paymentStatementRows.createdAt,
      })
      .from(paymentStatementRows)
      .innerJoin(paymentStatementImports, eq(paymentStatementRows.importId, paymentStatementImports.id))
      .where(
        and(
          inArray(paymentStatementRows.classification, ['unmatched', 'mismatch']),
          or(isNull(paymentStatementRows.direction), ne(paymentStatementRows.direction, 'debit')),
        ),
      )
      .orderBy(desc(paymentStatementRows.createdAt))
      .limit(200);

    const callbacks = await db
      .select({
        id: paymentCallbacks.id,
        rekeningId: sql<number | null>`NULL`,
        tanggal: sql<string | null>`NULL`,
        vaNumber: paymentCallbacks.vaNumber,
        nominal: paymentCallbacks.nominal,
        status: paymentCallbacks.status,
        errorMessage: paymentCallbacks.errorMessage,
        createdAt: paymentCallbacks.createdAt,
      })
      .from(paymentCallbacks)
      .where(inArray(paymentCallbacks.status, ['unmatched', 'mismatch', 'failed']))
      .orderBy(desc(paymentCallbacks.createdAt))
      .limit(200);

    const items: UnmatchedQueueItem[] = [
      ...statementRows.map((row) => ({
        source: 'statement' as const,
        id: row.id,
        rekeningId: row.rekeningId ?? null,
        tanggal: row.tanggal ?? null,
        vaNumber: row.vaNumber ?? null,
        nominal: row.nominal ?? null,
        status: row.classification,
        message: row.message ?? null,
        matchedOrderId: row.matchedOrderId ?? null,
        createdAt: row.createdAt,
      })),
      ...callbacks.map((cb) => ({
        source: 'callback' as const,
        id: cb.id,
        rekeningId: null,
        tanggal: null,
        vaNumber: cb.vaNumber ?? null,
        nominal: cb.nominal ?? null,
        status: cb.status,
        message: cb.errorMessage ?? null,
        matchedOrderId: null,
        createdAt: cb.createdAt,
      })),
    ];

    items.sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return tb - ta;
    });
    return items;
  }

  static async matchStatementRow(rowId: number, orderId?: string, actorId?: number) {
    const [row] = await db.select().from(paymentStatementRows).where(eq(paymentStatementRows.id, rowId)).limit(1);
    if (!row) throw new Error('Baris mutasi tidak ditemukan');

    let order: typeof paymentOrders.$inferSelect | undefined;
    if (orderId) {
      const [found] = await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderId)).limit(1);
      order = found;
    } else if (row.matchedOrderId) {
      const [found] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, row.matchedOrderId)).limit(1);
      order = found;
    } else if (row.vaNumber) {
      const [found] = await db
        .select()
        .from(paymentOrders)
        .where(eq(paymentOrders.vaNumber, row.vaNumber))
        .orderBy(desc(paymentOrders.createdAt))
        .limit(1);
      order = found;
    }
    if (!order) {
      throw new Error('Order pembayaran yang cocok tidak ditemukan');
    }

    const tolerance = await ReconciliationService.getTolerance();
    if (row.nominal !== null && Math.abs(row.nominal - order.nominal) > tolerance) {
      throw new Error(
        `Nominal mutasi Rp ${row.nominal.toLocaleString('id-ID')} tidak cocok dengan order ${order.orderId} (Rp ${order.nominal.toLocaleString('id-ID')})`,
      );
    }
    if (
      order.status === 'pending' &&
      (order.metodePembayaran === 'kasir' || order.metodePembayaran === 'transfer_manual')
    ) {
      throw new Error('Order metode manual tidak dapat di-settle otomatis; gunakan verifikasi admin');
    }

    // Settle lebih dulu sebelum menandai baris matched agar kegagalan settle tidak
    // meninggalkan baris mutasi dalam status cocok padahal order belum lunas.
    if (order.status === 'pending') {
      await PaymentGatewayService.settleOrder(order.orderId, actorId, 'Dicocokkan manual dari mutasi bank');
    }

    const [updatedRow] = await db
      .update(paymentStatementRows)
      .set({
        classification: 'matched',
        matchedOrderId: order.id,
        message: `Dicocokkan manual dengan order ${order.orderId}`,
      })
      .where(eq(paymentStatementRows.id, rowId))
      .returning();

    return updatedRow;
  }

  static async unmatchStatementRow(rowId: number) {
    const [row] = await db.select().from(paymentStatementRows).where(eq(paymentStatementRows.id, rowId)).limit(1);
    if (!row) throw new Error('Baris mutasi tidak ditemukan');
    const [updated] = await db
      .update(paymentStatementRows)
      .set({
        classification: 'unmatched',
        matchedOrderId: null,
        message: 'Dicabut kecocokannya (unmatch manual)',
      })
      .where(eq(paymentStatementRows.id, rowId))
      .returning();
    return updated;
  }
}
