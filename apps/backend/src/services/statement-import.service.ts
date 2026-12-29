import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { paymentOrders, paymentStatementImports, paymentStatementRows, rekeningPembayaran } from '../models/schema';
import { db } from '../utils/db';
import { parseStatementCsv } from '../utils/payment-statement-csv';
import { SystemParameterService } from './system-parameter.service';

export type StatementClassification = 'matched' | 'unmatched' | 'mismatch' | 'error';

export interface StatementImportRowResult {
  row: number;
  tanggal: string | null;
  vaNumber: string | null;
  nominal: number | null;
  direction: string | null;
  status: string | null;
  berita: string | null;
  classification: StatementClassification;
  message: string;
  matchedOrderId: number | null;
}

export interface StatementImportSummary {
  importId: number;
  rekeningId: number;
  fileName: string | null;
  totalRows: number;
  matched: number;
  unmatched: number;
  mismatch: number;
  error: number;
  results: StatementImportRowResult[];
}

const FAILED_STATUS_TOKENS = new Set([
  'gagal',
  'failed',
  'fail',
  'batal',
  'cancel',
  'canceled',
  'cancelled',
  'ditolak',
  'rejected',
  'reversal',
  'reversed',
  'void',
  'expired',
  'kedaluwarsa',
]);

function isFailedStatus(status: string | undefined): boolean {
  if (!status) return false;
  return FAILED_STATUS_TOKENS.has(status.trim().toLowerCase());
}

export class StatementImportService {
  /** Parser CSV baris-per-baris yang menghormati quoted newline (bukan split naif). */
  static parseCsv(raw: string): Array<Record<string, string>> {
    return parseStatementCsv(raw).entries.map((entry) => entry.raw);
  }

  private static async getBatchSize(): Promise<number> {
    try {
      const raw = await SystemParameterService.getNumber('PAYMENT_STATEMENT_BATCH_SIZE');
      const size = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 50;
      return Math.min(500, Math.max(1, size));
    } catch {
      return 50;
    }
  }

  /**
   * Impor mutasi CSV: normalisasi → cocokkan ke paymentOrders (VA/nomor atau orderId)
   * → klasifikasi matched/unmatched/mismatch/error per baris dan simpan untuk rekonsiliasi.
   */
  static async import(
    raw: string,
    rekeningId: number,
    actorId: number,
    fileName?: string,
  ): Promise<StatementImportSummary> {
    const [rekening] = await db
      .select({ id: rekeningPembayaran.id, kategori: rekeningPembayaran.kategori })
      .from(rekeningPembayaran)
      .where(eq(rekeningPembayaran.id, rekeningId))
      .limit(1);
    if (!rekening) throw new Error('Rekening pembayaran tidak ditemukan');

    const { entries, headerError } = parseStatementCsv(raw);
    if (headerError) throw new Error(headerError);
    if (entries.length === 0) throw new Error('File CSV tidak memiliki baris data mutasi');

    const [importRecord] = await db
      .insert(paymentStatementImports)
      .values({
        rekeningId,
        fileName: fileName?.trim() ? fileName.trim().slice(0, 255) : null,
        importedBy: actorId > 0 ? actorId : null,
        totalRows: entries.length,
      })
      .returning();

    const results: StatementImportRowResult[] = [];
    let matched = 0;
    let unmatched = 0;
    let mismatch = 0;
    let error = 0;

    const batchSize = await StatementImportService.getBatchSize();
    const tolerance = Math.max(
      0,
      Math.floor((await SystemParameterService.getNumber('PAYMENT_RECONCILE_TOLERANCE_RUPIAH')) || 0),
    );

    try {
      for (let start = 0; start < entries.length; start += batchSize) {
        const chunk = entries.slice(start, start + batchSize);
        const rowsToInsert: Array<typeof paymentStatementRows.$inferInsert> = [];

        // Prefetch order terkait per chunk (hindari N+1 query per baris mutasi).
        const identifiers = [
          ...new Set(
            chunk
              .map((entry) => entry.row?.vaNumber)
              .filter((value): value is string => typeof value === 'string' && value.trim() !== ''),
          ),
        ];
        const orderByIdentifier = new Map<string, { id: number; orderId: string; nominal: number; status: string }>();
        if (identifiers.length > 0) {
          const matchedOrders = await db
            .select({
              id: paymentOrders.id,
              orderId: paymentOrders.orderId,
              nominal: paymentOrders.nominal,
              status: paymentOrders.status,
              vaNumber: paymentOrders.vaNumber,
            })
            .from(paymentOrders)
            .where(
              and(
                or(inArray(paymentOrders.vaNumber, identifiers), inArray(paymentOrders.orderId, identifiers)),
                eq(paymentOrders.kategori, rekening.kategori),
                or(isNull(paymentOrders.rekeningId), eq(paymentOrders.rekeningId, rekeningId)),
              ),
            )
            .orderBy(desc(paymentOrders.createdAt));
          for (const order of matchedOrders) {
            const normalized = {
              id: order.id,
              orderId: order.orderId,
              nominal: order.nominal,
              status: order.status,
            };
            if (order.vaNumber && !orderByIdentifier.has(order.vaNumber)) {
              orderByIdentifier.set(order.vaNumber, normalized);
            }
            if (!orderByIdentifier.has(order.orderId)) {
              orderByIdentifier.set(order.orderId, normalized);
            }
          }
        }

        for (const entry of chunk) {
          const rawRow = entry.raw;
          const baseResult: StatementImportRowResult = {
            row: entry.rowNumber,
            tanggal: entry.row?.tanggal ?? rawRow.Tanggal ?? rawRow.tanggal ?? null,
            vaNumber: entry.row?.vaNumber ?? rawRow['VA'] ?? rawRow['No VA'] ?? rawRow.va_number ?? null,
            nominal: entry.row?.nominal ?? null,
            direction: entry.row?.direction ?? null,
            status: entry.row?.status ?? null,
            berita: entry.row?.berita ?? null,
            classification: 'error',
            message: '',
            matchedOrderId: null,
          };

          if (!entry.row) {
            const message = entry.error ?? 'Baris tidak valid';
            results.push({ ...baseResult, classification: 'error', message });
            error += 1;
            rowsToInsert.push({
              importId: importRecord.id,
              rowNumber: entry.rowNumber,
              tanggal: null,
              vaNumber: baseResult.vaNumber ?? null,
              nominal: null,
              direction: null,
              rawStatus: null,
              berita: null,
              classification: 'error',
              message,
              matchedOrderId: null,
            });
            continue;
          }

          const row = entry.row;
          const rowBase = {
            ...baseResult,
            tanggal: row.tanggal,
            vaNumber: row.vaNumber,
            nominal: row.nominal,
            direction: row.direction,
            status: row.status ?? null,
            berita: row.berita ?? null,
          };

          try {
            let classification: StatementClassification;
            let message: string;
            let matchedOrderId: number | null = null;

            if (row.direction === 'debit') {
              classification = 'unmatched';
              message = 'Mutasi keluar (debit) bukan pembayaran masuk';
            } else if (isFailedStatus(row.status)) {
              classification = 'error';
              message = `Status mutasi tidak berhasil: ${row.status}`;
            } else {
              const order = orderByIdentifier.get(row.vaNumber);

              if (!order) {
                classification = 'unmatched';
                message = `Tidak ada order dengan VA/nomor ${row.vaNumber}`;
              } else if (order.status !== 'pending') {
                classification = 'unmatched';
                message = `Order ${order.orderId} berstatus ${order.status} (bukan kandidat settle)`;
                matchedOrderId = order.id;
              } else if (Math.abs(Number(order.nominal) - row.nominal) > tolerance) {
                classification = 'mismatch';
                message = `Nominal mutasi Rp ${row.nominal.toLocaleString('id-ID')} berbeda dengan order ${order.orderId} (Rp ${Number(order.nominal).toLocaleString('id-ID')})`;
                matchedOrderId = order.id;
              } else {
                classification = 'matched';
                message = `Cocok dengan order ${order.orderId}`;
                matchedOrderId = order.id;
              }
            }

            if (classification === 'matched') matched += 1;
            else if (classification === 'unmatched') unmatched += 1;
            else if (classification === 'mismatch') mismatch += 1;
            else error += 1;

            results.push({ ...rowBase, classification, message, matchedOrderId });
            rowsToInsert.push({
              importId: importRecord.id,
              rowNumber: entry.rowNumber,
              tanggal: row.tanggal,
              vaNumber: row.vaNumber,
              nominal: row.nominal,
              direction: row.direction,
              rawStatus: row.status ?? null,
              berita: row.berita ?? null,
              classification,
              message,
              matchedOrderId,
            });
          } catch (e: unknown) {
            const message = e instanceof Error ? e.message : 'Gagal mencocokkan baris mutasi';
            error += 1;
            results.push({ ...rowBase, classification: 'error', message, matchedOrderId: null });
            rowsToInsert.push({
              importId: importRecord.id,
              rowNumber: entry.rowNumber,
              tanggal: row.tanggal,
              vaNumber: row.vaNumber,
              nominal: row.nominal,
              direction: row.direction,
              rawStatus: row.status ?? null,
              berita: row.berita ?? null,
              classification: 'error',
              message,
              matchedOrderId: null,
            });
          }
        }

        if (rowsToInsert.length > 0) {
          await db.insert(paymentStatementRows).values(rowsToInsert);
        }
      }

      await db
        .update(paymentStatementImports)
        .set({
          totalRows: entries.length,
          matchedCount: matched,
          unmatchedCount: unmatched,
          mismatchCount: mismatch,
          errorCount: error,
        })
        .where(eq(paymentStatementImports.id, importRecord.id));
    } catch (e: unknown) {
      // Kegagalan fatal (mis. DB error) tidak boleh meninggalkan riwayat impor parsial.
      await db.delete(paymentStatementImports).where(eq(paymentStatementImports.id, importRecord.id));
      throw e;
    }

    return {
      importId: importRecord.id,
      rekeningId,
      fileName: importRecord.fileName,
      totalRows: entries.length,
      matched,
      unmatched,
      mismatch,
      error,
      results,
    };
  }

  static async getImports(rekeningId?: number) {
    const base = db
      .select({
        id: paymentStatementImports.id,
        rekeningId: paymentStatementImports.rekeningId,
        fileName: paymentStatementImports.fileName,
        totalRows: paymentStatementImports.totalRows,
        matchedCount: paymentStatementImports.matchedCount,
        unmatchedCount: paymentStatementImports.unmatchedCount,
        mismatchCount: paymentStatementImports.mismatchCount,
        errorCount: paymentStatementImports.errorCount,
        importedBy: paymentStatementImports.importedBy,
        createdAt: paymentStatementImports.createdAt,
      })
      .from(paymentStatementImports);
    if (rekeningId) {
      return await base
        .where(eq(paymentStatementImports.rekeningId, rekeningId))
        .orderBy(desc(paymentStatementImports.createdAt))
        .limit(100);
    }
    return await base.orderBy(desc(paymentStatementImports.createdAt)).limit(100);
  }
}
