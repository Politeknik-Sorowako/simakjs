import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import {
  angsuranTagihan,
  applications,
  mahasiswa,
  paymentCallbacks,
  paymentOrders,
  paymentProviderConfig,
  paymentVaAllocations,
  rekeningPembayaran,
  tagihan,
  transaksiPembayaran,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import { getNowDateString } from '../utils/timezone';
import {
  type CallbackPayload,
  getPaymentProviderById,
  isMidtransProductionEnv,
  type PaymentKategori,
  type PaymentProvider,
  resolvePaymentProvider,
  resolvePaymentProviderContext,
} from './payment-provider';
import {
  getHeader,
  normalizeHeaders,
  readObjectField,
  readStringField,
  roundRupiah,
  sha256Hex,
} from './payment-provider.utils';
import { SystemParameterService } from './system-parameter.service';

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface CreateOrderParams {
  kategori: 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  nominal: number;
  metodePembayaran: 'qris' | 'va' | 'transfer_manual' | 'kasir';
  channelKode?: string; // 'gopay', 'bca', 'bni', 'bri', 'mandiri', 'manual'
  tagihanId?: number;
  terminKe?: number;
  applicationId?: number;
  userId?: number;
  mahasiswaId?: number;
  catatanPembayar?: string;
  buktiBayarUrl?: string;
}

export interface PaymentWebhookContext {
  rawBody?: string;
  headers?: Record<string, string | string[] | undefined> | Headers;
  providerHint?: string | null;
  path?: string;
}

export interface PaymentWebhookResult {
  received: true;
  status: 'processed' | 'duplicate' | 'unmatched' | 'mismatch' | 'ignored';
  duplicate?: boolean;
  provider?: string;
  orderId?: string;
  transactionStatus?: string;
  vaNumber?: string;
  idempotencyKey?: string;
}

const GENERIC_SUCCESS_STATUS = new Set([
  'success',
  'sukses',
  'settlement',
  'settled',
  'paid',
  'paid_success',
  'completed',
  'complete',
  'capture',
  'berhasil',
  'lunas',
  '00',
]);
const GENERIC_EXPIRE_STATUS = new Set(['expire', 'expired', 'kedaluwarsa', '04']);
const GENERIC_FAIL_STATUS = new Set([
  'fail',
  'failed',
  'deny',
  'denied',
  'cancel',
  'cancelled',
  'canceled',
  'gagal',
  'ditolak',
  'batal',
  '05',
  '06',
]);
const WEBHOOK_CONTAINER_KEYS = [
  'additionalInfo',
  'virtualAccountData',
  'paymentRequest',
  'amount',
  'totalAmount',
  'paidAmount',
  'trxAmount',
  'billDetails',
];
function readWebhookField(body: Record<string, unknown>, keys: string[]): string {
  const direct = readStringField(body, keys);
  if (direct) return direct;
  for (const containerKey of WEBHOOK_CONTAINER_KEYS) {
    const nested = readObjectField(body, containerKey);
    if (!nested) continue;
    const value = readStringField(nested, keys);
    if (value) return value;
  }
  return '';
}

function parseWebhookAmountValue(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return roundRupiah(value);
  if (typeof value === 'object' && !Array.isArray(value)) {
    const objectValue = value as Record<string, unknown>;
    const nested = readStringField(objectValue, ['value', 'total', 'amount', 'nominal']);
    if (nested) return roundRupiah(nested);
  }
  return null;
}

function extractWebhookNominal(body: Record<string, unknown>): number | null {
  const keys = [
    'nominal',
    'gross_amount',
    'grossAmount',
    'amount',
    'totalAmount',
    'total_amount',
    'paidAmount',
    'paid_amount',
    'trxAmount',
    'trx_amount',
  ];
  for (const key of keys) {
    if (key in body) {
      const parsed = parseWebhookAmountValue(body[key]);
      if (parsed !== null) return parsed;
    }
  }
  for (const containerKey of WEBHOOK_CONTAINER_KEYS) {
    const nested = readObjectField(body, containerKey);
    if (!nested) continue;
    const nestedAmount = parseWebhookAmountValue(nested);
    if (nestedAmount !== null) return nestedAmount;
    for (const key of ['value', 'amount', 'total', 'nominal']) {
      const parsed = parseWebhookAmountValue(nested[key]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

function extractWebhookVaNumber(body: Record<string, unknown>): string {
  const direct = readWebhookField(body, [
    'vaNumber',
    'va_number',
    'virtualAccountNo',
    'virtual_account_no',
    'virtualAccount',
    'virtual_account',
  ]);
  if (direct) return direct.replace(/\s+/g, '');
  const vaNumbers = body.va_numbers;
  if (Array.isArray(vaNumbers)) {
    for (const item of vaNumbers) {
      if (item === null || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const value = readStringField(entry, ['va_number', 'vaNumber', 'virtualAccountNo']);
      if (value) return value.replace(/\s+/g, '');
    }
  }
  const billKey = readWebhookField(body, ['bill_key', 'billKey']);
  const billerCode = readWebhookField(body, ['biller_code', 'billerCode']);
  if (billKey) return (billerCode ? `${billerCode}${billKey}` : billKey).replace(/\s+/g, '');
  return '';
}

function classifyGenericWebhookStatus(rawStatus: string): 'settle' | 'fail' | 'expire' | 'none' {
  const normalized = rawStatus.trim().toLowerCase();
  if (!normalized) return 'none';
  if (GENERIC_SUCCESS_STATUS.has(normalized)) return 'settle';
  if (GENERIC_EXPIRE_STATUS.has(normalized)) return 'expire';
  if (GENERIC_FAIL_STATUS.has(normalized)) return 'fail';
  return 'none';
}

interface NormalizedWebhookPayload {
  orderId: string;
  vaNumber: string;
  nominal: number | null;
  rawStatus: string;
  action: 'settle' | 'fail' | 'expire' | 'none';
}

export class PaymentGatewayService {
  /**
   * Format nomor order standar SIMAK:
   * UKT-YYYYMMDD-HHMMSS-XXXX atau PMB-YYYYMMDD-HHMMSS-XXXX
   */
  static generateOrderId(kategori: 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang'): string {
    const prefix = kategori.startsWith('pmb') ? 'PMB' : 'UKT';
    const now = new Date();
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
    const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
    return `${prefix}-${ymd}-${Date.now().toString().slice(-4)}${rand}`;
  }

  /**
   * Membuat order pembayaran baru (UKT atau PMB)
   */
  static async createOrder(params: CreateOrderParams) {
    if (!params.nominal || params.nominal <= 0) {
      throw new Error('Nominal pembayaran harus lebih besar dari 0');
    }

    if (params.metodePembayaran === 'va' && !(await SystemParameterService.getBoolean('PAYMENT_VA_ENABLED'))) {
      throw new Error('Kanal pembayaran Virtual Account sedang dinonaktifkan');
    }
    if (params.metodePembayaran === 'qris' && !(await SystemParameterService.getBoolean('PAYMENT_QRIS_ENABLED'))) {
      throw new Error('Kanal pembayaran QRIS sedang dinonaktifkan');
    }
    if (params.metodePembayaran === 'kasir' && !(await SystemParameterService.getBoolean('PAYMENT_CASHIER_ENABLED'))) {
      throw new Error('Kanal pembayaran tunai/kasir sedang dinonaktifkan');
    }

    const [minNominal, maxNominal] = await Promise.all([
      SystemParameterService.getNumber('PAYMENT_MIN_NOMINAL'),
      SystemParameterService.getNumber('PAYMENT_MAX_NOMINAL'),
    ]);
    if (minNominal > 0 && params.nominal < minNominal) {
      throw new Error(`Nominal pembayaran minimal Rp ${minNominal.toLocaleString('id-ID')}`);
    }
    if (maxNominal > 0 && params.nominal > maxNominal) {
      throw new Error(`Nominal pembayaran maksimal Rp ${maxNominal.toLocaleString('id-ID')}`);
    }

    // Validasi eksistensi tagihan jika UKT
    if (params.kategori === 'ukt') {
      if (!params.tagihanId) {
        throw new Error('Tagihan ID wajib disertakan untuk pembayaran UKT');
      }
      const [tag] = await db.select().from(tagihan).where(eq(tagihan.id, params.tagihanId)).limit(1);
      if (!tag) throw new Error('Tagihan tidak ditemukan');
      if (tag.status === 'lunas') throw new Error('Tagihan sudah lunas');

      const sisaTagihan = Number(tag.nominal) - Number(tag.nominalTerbayar);
      if (params.nominal > sisaTagihan) {
        throw new Error(`Nominal pembayaran melebihi sisa tagihan (Rp ${sisaTagihan.toLocaleString('id-ID')})`);
      }
    }

    // Validasi eksistensi pendaftaran jika PMB
    if (params.kategori.startsWith('pmb')) {
      if (!params.applicationId) {
        throw new Error('Application ID pendaftaran wajib disertakan');
      }
      const [app] = await db.select().from(applications).where(eq(applications.id, params.applicationId)).limit(1);
      if (!app) throw new Error('Pendaftaran PMB tidak ditemukan');
    }

    const orderId = this.generateOrderId(params.kategori);
    let expiredAt: Date;
    if (params.metodePembayaran === 'qris') {
      const minutes = await SystemParameterService.getNumber('PAYMENT_QRIS_EXPIRY_MINUTES');
      const safeMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 15;
      expiredAt = new Date(Date.now() + safeMinutes * 60 * 1000);
    } else {
      const hours = await SystemParameterService.getNumber('PAYMENT_VA_EXPIRY_HOURS');
      const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 24;
      expiredAt = new Date(Date.now() + safeHours * 60 * 60 * 1000);
    }

    const { provider, rekening } = await resolvePaymentProviderContext(params.kategori);

    let qrString: string | null = null;
    let vaNumber: string | null = null;
    let gatewayRef: string | null = null;

    // Inisialisasi QRIS / VA melalui provider abstraction
    if (params.metodePembayaran === 'qris') {
      const qr = await provider.generateQRIS({
        kategori: params.kategori,
        nominal: params.nominal,
        orderId,
        expiredAt,
      });
      qrString = qr.qrString;
      gatewayRef = qr.externalRef;
    } else if (params.metodePembayaran === 'va') {
      const va = await provider.createVA({
        kategori: params.kategori,
        nominal: params.nominal,
        orderId,
        channelKode: params.channelKode,
        merchantId: rekening?.merchantId ?? undefined,
        expiredAt,
      });
      vaNumber = va.vaNumber;
      gatewayRef = va.externalRef;
    }

    const [order] = await db
      .insert(paymentOrders)
      .values({
        orderId,
        kategori: params.kategori,
        tagihanId: params.tagihanId || null,
        terminKe: params.terminKe || null,
        applicationId: params.applicationId || null,
        userId: params.userId || null,
        mahasiswaId: params.mahasiswaId || null,
        nominal: params.nominal,
        metodePembayaran: params.metodePembayaran,
        channelKode: params.channelKode || null,
        status: 'pending',
        qrString,
        vaNumber,
        buktiBayarUrl: params.buktiBayarUrl || null,
        catatanPembayar: params.catatanPembayar || null,
        gatewayRef,
        provider: provider.id,
        rekeningId: rekening?.id ?? null,
        externalRef: gatewayRef,
        expiredAt,
      })
      .returning();

    return order;
  }

  /**
   * Ambil status order berdasarkan orderId
   */
  static async getOrderStatus(orderId: string) {
    const [order] = await db
      .select({
        id: paymentOrders.id,
        orderId: paymentOrders.orderId,
        kategori: paymentOrders.kategori,
        nominal: paymentOrders.nominal,
        metodePembayaran: paymentOrders.metodePembayaran,
        channelKode: paymentOrders.channelKode,
        status: paymentOrders.status,
        qrString: paymentOrders.qrString,
        vaNumber: paymentOrders.vaNumber,
        buktiBayarUrl: paymentOrders.buktiBayarUrl,
        catatanPembayar: paymentOrders.catatanPembayar,
        catatanVerifikasi: paymentOrders.catatanVerifikasi,
        paidAt: paymentOrders.paidAt,
        expiredAt: paymentOrders.expiredAt,
        createdAt: paymentOrders.createdAt,
        tagihanId: paymentOrders.tagihanId,
        applicationId: paymentOrders.applicationId,
        userId: paymentOrders.userId,
        provider: paymentOrders.provider,
        rekeningId: paymentOrders.rekeningId,
        externalRef: paymentOrders.externalRef,
      })
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, orderId))
      .limit(1);

    if (!order) return null;

    // Query status ke provider terkait (best-effort) hanya untuk order yang masih pending,
    // agar status terminal lokal (paid/expired/failed) tidak tertimpa status mock.
    let providerStatus: string | null = null;
    if (order.status === 'pending' && order.externalRef) {
      try {
        const provider =
          getPaymentProviderById(order.provider) ?? (await resolvePaymentProvider(order.kategori as PaymentKategori));
        const result = await provider.queryStatus(order.externalRef);
        providerStatus = result.status;
      } catch {
        providerStatus = null;
      }
    }

    return { ...order, providerStatus };
  }

  /**
   * Pastikan order pembayaran idempoten untuk sebuah alokasi VA statis.
   * - Reuse order pending milik identitas + kategori yang sama.
   * - Bila sudah pernah lunas dan tidak ada tagihan baru (UKT) / pendaftaran sudah selesai (PMB),
   *   kembalikan order lunas tersebut agar pemanggilan ganda tidak membuat order baru.
   * - Selain itu buat order baru dari alokasi + tagihan aktif (UKT) atau application (PMB).
   */
  static async ensureOrderForAllocation(
    tx: DbTransaction,
    alloc: typeof paymentVaAllocations.$inferSelect,
    nominal: number,
    metode: 'va' | 'qris',
    providerId: 'kopra_h2h' | 'snap' | 'midtrans' = 'kopra_h2h',
  ) {
    if (!Number.isFinite(nominal) || nominal <= 0) {
      throw new Error('Nominal pembayaran harus lebih besar dari 0');
    }
    const roundedNominal = Math.round(nominal);
    const isUkt = alloc.kategori === 'ukt';
    if (isUkt && !alloc.mahasiswaId) {
      throw new Error('Alokasi VA UKT tidak memiliki mahasiswa');
    }
    if (!isUkt && !alloc.applicationId) {
      throw new Error('Alokasi VA PMB tidak memiliki pendaftaran');
    }

    const identityCondition = isUkt
      ? eq(paymentOrders.mahasiswaId, alloc.mahasiswaId as number)
      : eq(paymentOrders.applicationId, alloc.applicationId as number);
    const vaCondition = or(eq(paymentOrders.vaNumber, alloc.vaNumber), isNull(paymentOrders.vaNumber));

    let tagihanId: number | null = null;
    if (isUkt) {
      const [activeTagihan] = await tx
        .select()
        .from(tagihan)
        .where(and(eq(tagihan.mahasiswaId, alloc.mahasiswaId as number), ne(tagihan.status, 'lunas')))
        .orderBy(asc(tagihan.createdAt))
        .limit(1);
      if (!activeTagihan) {
        const [paid] = await tx
          .select()
          .from(paymentOrders)
          .where(
            and(
              eq(paymentOrders.kategori, alloc.kategori),
              identityCondition,
              eq(paymentOrders.vaNumber, alloc.vaNumber),
              eq(paymentOrders.status, 'paid'),
            ),
          )
          .orderBy(desc(paymentOrders.createdAt))
          .limit(1);
        if (paid) return paid;
        throw new Error('Tagihan aktif untuk mahasiswa ini tidak ditemukan');
      }
      const sisaTagihan = Number(activeTagihan.nominal) - Number(activeTagihan.nominalTerbayar);
      if (roundedNominal > sisaTagihan) {
        throw new Error(`Nominal pembayaran melebihi sisa tagihan (Rp ${sisaTagihan.toLocaleString('id-ID')})`);
      }
      tagihanId = activeTagihan.id;
    } else {
      const [app] = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.id, alloc.applicationId as number))
        .limit(1);
      if (!app) throw new Error('Pendaftaran PMB tidak ditemukan');
      const [paid] = await tx
        .select()
        .from(paymentOrders)
        .where(and(eq(paymentOrders.kategori, alloc.kategori), identityCondition, eq(paymentOrders.status, 'paid')))
        .orderBy(desc(paymentOrders.createdAt))
        .limit(1);
      if (paid) return paid;
    }

    const pendingConditions = [
      eq(paymentOrders.kategori, alloc.kategori),
      identityCondition,
      eq(paymentOrders.status, 'pending'),
      eq(paymentOrders.metodePembayaran, metode),
      vaCondition,
    ];
    if (tagihanId !== null) {
      pendingConditions.push(eq(paymentOrders.tagihanId, tagihanId));
    }
    const [pending] = await tx
      .select()
      .from(paymentOrders)
      .where(and(...pendingConditions))
      .orderBy(desc(paymentOrders.createdAt))
      .limit(1);

    if (pending) {
      if (
        pending.vaNumber !== alloc.vaNumber ||
        pending.nominal !== roundedNominal ||
        pending.rekeningId !== alloc.rekeningId
      ) {
        const [updatedPending] = await tx
          .update(paymentOrders)
          .set({
            vaNumber: alloc.vaNumber,
            nominal: roundedNominal,
            rekeningId: pending.rekeningId ?? alloc.rekeningId,
            provider: providerId,
            gatewayRef: `VA-${alloc.vaNumber}`,
            externalRef: `VA-${alloc.vaNumber}`,
            updatedAt: new Date(),
          })
          .where(eq(paymentOrders.id, pending.id))
          .returning();
        return updatedPending;
      }
      return pending;
    }

    const orderId = PaymentGatewayService.generateOrderId(alloc.kategori);
    const [created] = await tx
      .insert(paymentOrders)
      .values({
        orderId,
        kategori: alloc.kategori,
        tagihanId,
        applicationId: isUkt ? null : alloc.applicationId,
        mahasiswaId: isUkt ? alloc.mahasiswaId : null,
        nominal: roundedNominal,
        metodePembayaran: metode,
        channelKode: 'mandiri',
        status: 'pending',
        vaNumber: alloc.vaNumber,
        provider: providerId,
        rekeningId: alloc.rekeningId,
        gatewayRef: `VA-${alloc.vaNumber}`,
        externalRef: `VA-${alloc.vaNumber}`,
      })
      .returning();
    return created;
  }

  /**
   * Catat VA tak dikenal ke antrean rekonsiliasi (payment_callbacks status unmatched),
   * best-effort dan idempoten per hari.
   */
  private static async recordUnmatchedVaCallback(
    vaNumber: string,
    nominal: number,
    verifierId?: number,
    catatan?: string,
  ): Promise<void> {
    try {
      const today = getNowDateString();
      const idempotencyKey = `va-unmatched:${vaNumber}:${today}:${Math.round(nominal)}`.slice(0, 150);
      await db
        .insert(paymentCallbacks)
        .values({
          idempotencyKey,
          provider: null,
          vaNumber,
          nominal: Math.round(nominal),
          status: 'unmatched',
          rawPayload: {
            vaNumber,
            nominal,
            verifierId: verifierId ?? null,
            catatan: catatan ?? null,
            reason: 'VA tidak terdaftar / belum dialokasikan',
          },
          signatureValid: false,
          errorMessage: 'VA tidak terdaftar / belum dialokasikan',
        })
        .onConflictDoNothing();
    } catch {
      // Pencatatan antrean tidak boleh menutupi error utama VA tak dikenal.
    }
  }

  /**
   * Settlement dari nomor VA statis (entrypoint webhook / impor mutasi).
   * Resolve payment_va_allocations → ensureOrderForAllocation → settleOrderInTx (atomik & idempoten).
   */
  static async settleByVaNumber(
    vaNumber: string,
    nominal: number,
    verifierId?: number,
    catatan?: string,
    providerId: 'kopra_h2h' | 'snap' | 'midtrans' = 'kopra_h2h',
  ) {
    const normalizedVa = String(vaNumber ?? '').trim();
    const amount = Number(nominal);
    if (!normalizedVa) throw new Error('Nomor VA wajib diisi');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Nominal pembayaran harus lebih besar dari 0');
    }

    const activeAllocation = await db
      .select()
      .from(paymentVaAllocations)
      .where(and(eq(paymentVaAllocations.vaNumber, normalizedVa), eq(paymentVaAllocations.status, 'active')))
      .limit(1);
    if (!activeAllocation[0]) {
      await PaymentGatewayService.recordUnmatchedVaCallback(normalizedVa, amount, verifierId, catatan);
      throw new Error('VA tidak terdaftar / belum dialokasikan');
    }

    return await db.transaction(async (tx) => {
      const [alloc] = await tx
        .select()
        .from(paymentVaAllocations)
        .where(and(eq(paymentVaAllocations.vaNumber, normalizedVa), eq(paymentVaAllocations.status, 'active')))
        .limit(1);
      if (!alloc) throw new Error('VA tidak terdaftar / belum dialokasikan');

      const order = await PaymentGatewayService.ensureOrderForAllocation(tx, alloc, amount, 'va', providerId);
      if (order.metodePembayaran === 'kasir' || order.metodePembayaran === 'transfer_manual') {
        throw new Error('Metode ini memerlukan verifikasi manual admin');
      }
      return await PaymentGatewayService.settleOrderInTx(
        tx,
        order.orderId,
        verifierId,
        catatan ?? `Settlement VA ${normalizedVa}`,
      );
    });
  }

  /**
   * Eksekusi penyelesaian pembayaran atomik di dalam transaksi yang sudah berjalan.
   */
  static async settleOrderInTx(tx: DbTransaction, orderId: string, verifierId?: number, catatanVerifikasi?: string) {
    const [order] = await tx.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderId)).limit(1);

    if (!order) {
      throw new Error(`Order pembayaran ${orderId} tidak ditemukan`);
    }

    if (order.status === 'paid') {
      return order; // Idempoten jika sudah lunas
    }

    const now = new Date();

    // 1. Update status order menjadi paid
    const [updatedOrder] = await tx
      .update(paymentOrders)
      .set({
        status: 'paid',
        paidAt: now,
        verifiedBy: verifierId || null,
        verifiedAt: now,
        catatanVerifikasi: catatanVerifikasi || 'Terverifikasi otomatis realtime',
      })
      .where(eq(paymentOrders.id, order.id))
      .returning();

    // 2. Jika kategori UKT -> Catat transaksi, alokasi angsuran, update status tagihan & mahasiswa
    if (order.kategori === 'ukt' && order.tagihanId) {
      const [tag] = await tx.select().from(tagihan).where(eq(tagihan.id, order.tagihanId)).limit(1);

      if (tag) {
        // Log transaksi_pembayaran
        await tx.insert(transaksiPembayaran).values({
          tagihanId: order.tagihanId,
          nominalBayar: order.nominal,
          petugasId: verifierId || null,
          isVoid: false,
          catatanKoreksi: `Order #${order.orderId} via ${order.metodePembayaran.toUpperCase()} ${order.channelKode || ''}`,
        });

        const currentTerbayar = Number(tag.nominalTerbayar) || 0;
        const totalBill = Number(tag.nominal) || 0;
        const newTerbayar = currentTerbayar + order.nominal;
        const isFullyPaid = newTerbayar >= totalBill;
        const determinedStatus = isFullyPaid ? 'lunas' : 'cicilan';

        await tx
          .update(tagihan)
          .set({
            nominalTerbayar: newTerbayar,
            status: determinedStatus,
            tanggalBayar: isFullyPaid ? now : null,
          })
          .where(eq(tagihan.id, order.tagihanId));

        // Alokasikan pembayaran FIFO ke angsuran
        const angsuran = await tx
          .select()
          .from(angsuranTagihan)
          .where(eq(angsuranTagihan.tagihanId, order.tagihanId))
          .orderBy(asc(angsuranTagihan.terminKe));

        let sisa = order.nominal;
        for (const ang of angsuran) {
          if (sisa <= 0) break;
          const sisaAng = Number(ang.nominal) - Number(ang.nominalTerbayar);
          if (sisaAng <= 0) continue;
          const alokasi = Math.min(sisa, sisaAng);
          const angTerbayarBaru = Number(ang.nominalTerbayar) + alokasi;
          const angStatus: 'belum_bayar' | 'cicilan' | 'lunas' =
            angTerbayarBaru >= Number(ang.nominal) ? 'lunas' : 'cicilan';

          await tx
            .update(angsuranTagihan)
            .set({ nominalTerbayar: angTerbayarBaru, status: angStatus })
            .where(eq(angsuranTagihan.id, ang.id));

          sisa -= alokasi;
        }

        // Otomatis aktifkan status mahasiswa jika lunas
        if (isFullyPaid) {
          await tx.update(mahasiswa).set({ status: 'aktif' }).where(eq(mahasiswa.id, tag.mahasiswaId));
        }
      }
    }

    // 3. Jika kategori PMB -> Update status application ke submitted
    if (order.kategori.startsWith('pmb') && order.applicationId) {
      if (order.kategori === 'pmb_pendaftaran') {
        await tx.update(applications).set({ status: 'submitted' }).where(eq(applications.id, order.applicationId));
      } else if (order.kategori === 'pmb_daftar_ulang') {
        await tx
          .update(applications)
          .set({ isReRegistered: true, reRegisteredAt: now })
          .where(eq(applications.id, order.applicationId));
      }
    }

    return updatedOrder;
  }

  /**
   * Eksekusi penyelesaian pembayaran atomik (Settlement Handler)
   */
  static async settleOrder(orderId: string, verifierId?: number, catatanVerifikasi?: string) {
    return await db.transaction(async (tx) => {
      return await PaymentGatewayService.settleOrderInTx(tx, orderId, verifierId, catatanVerifikasi);
    });
  }

  private static async resolveWebhookProviderCandidates(
    body: Record<string, unknown>,
    headers: Record<string, string>,
    context: PaymentWebhookContext,
    existingOrder: typeof paymentOrders.$inferSelect | null,
    vaNumberInput: string,
  ): Promise<PaymentProvider[]> {
    const candidates: PaymentProvider[] = [];
    const push = (provider: PaymentProvider | null | undefined) => {
      if (provider && !candidates.some((item) => item.id === provider.id)) candidates.push(provider);
    };

    const hint = (context.providerHint ?? getHeader(headers, 'x-payment-provider') ?? '').trim().toLowerCase();
    if (hint) {
      const provider = getPaymentProviderById(hint);
      if (!provider) throw new Error(`Provider pembayaran "${hint}" tidak dikenal`);
      if (provider.id === 'mock' || provider.id === 'statement_import') {
        throw new Error(`Provider pembayaran "${hint}" tidak diizinkan untuk verifikasi webhook`);
      }
      return [provider];
    }

    let orderProvider: PaymentProvider | null = existingOrder?.provider
      ? getPaymentProviderById(existingOrder.provider)
      : null;
    if (!orderProvider && vaNumberInput) {
      const [allocation] = await db
        .select({ provider: paymentProviderConfig.provider })
        .from(paymentVaAllocations)
        .leftJoin(rekeningPembayaran, eq(paymentVaAllocations.rekeningId, rekeningPembayaran.id))
        .leftJoin(paymentProviderConfig, eq(rekeningPembayaran.providerId, paymentProviderConfig.id))
        .where(eq(paymentVaAllocations.vaNumber, vaNumberInput))
        .limit(1);
      if (allocation?.provider) orderProvider = getPaymentProviderById(allocation.provider);
    }

    const hasSnapHeaders =
      Boolean(getHeader(headers, 'x-signature')) ||
      Boolean(getHeader(headers, 'x-timestamp')) ||
      Boolean(getHeader(headers, 'x-partner-id')) ||
      Boolean(getHeader(headers, 'channel-id'));
    const isMidtransShape =
      !hasSnapHeaders &&
      ('signature_key' in body ||
        'transaction_status' in body ||
        ('order_id' in body && ('gross_amount' in body || 'status_code' in body)));

    if (isMidtransShape) {
      if (orderProvider && orderProvider.id === 'midtrans') return [orderProvider];
      // Callback bergaya Midtrans selalu diverifikasi dengan MidtransProvider
      // (fail-closed) agar provider mock/legacy tidak bisa meloloskan signature palsu.
      push(getPaymentProviderById('midtrans'));
      return candidates;
    }

    if (orderProvider && orderProvider.id !== 'mock' && orderProvider.id !== 'statement_import') {
      push(orderProvider);
    }

    const snapConfigured = Boolean(
      process.env.SNAP_CLIENT_SECRET || process.env.SNAP_SIGNATURE_PUBLIC_KEY || process.env.SNAP_CLIENT_ID,
    );
    const kopraConfigured = Boolean(
      process.env.KOPRA_CLIENT_SECRET || process.env.KOPRA_CLIENT_ID || process.env.KOPRA_WEBHOOK_SECRET,
    );
    if (snapConfigured) push(getPaymentProviderById('snap'));
    if (kopraConfigured) push(getPaymentProviderById('kopra_h2h'));
    if (candidates.length === 0 || (orderProvider && candidates.length === 1)) {
      const looksKopra = 'trxId' in body || 'va_number' in body || Boolean(getHeader(headers, 'x-callback-signature'));
      const looksSnap =
        'virtualAccountNo' in body ||
        'partnerServiceId' in body ||
        'originalPartnerReferenceNo' in body ||
        Boolean(getHeader(headers, 'x-partner-id')) ||
        Boolean(getHeader(headers, 'channel-id'));
      // Tetap sertakan kedua adapter bank direct: signature tetap diverifikasi
      // kriptografis oleh masing-masing provider sebelum salah satu diterima.
      if (looksKopra && !looksSnap) {
        push(getPaymentProviderById('kopra_h2h'));
        push(getPaymentProviderById('snap'));
      } else {
        push(getPaymentProviderById('snap'));
        push(getPaymentProviderById('kopra_h2h'));
      }
    }
    return candidates;
  }

  private static normalizeWebhookPayload(providerId: string, body: Record<string, unknown>): NormalizedWebhookPayload {
    const orderId = readWebhookField(body, [
      'order_id',
      'orderId',
      'trxId',
      'trx_id',
      'originalPartnerReferenceNo',
      'partnerReferenceNo',
      'merchantOrderId',
      'merchant_order_id',
    ]);
    const vaNumber = extractWebhookVaNumber(body);
    const nominal = extractWebhookNominal(body);
    const rawStatus = readWebhookField(body, [
      'transaction_status',
      'transactionStatus',
      'paymentStatus',
      'latestTransactionStatus',
      'status',
      'paymentFlagStatus',
    ]);

    if (providerId === 'midtrans') {
      const status = rawStatus.toLowerCase();
      const fraudStatus = (readWebhookField(body, ['fraud_status', 'fraudStatus']) || 'accept').toLowerCase();
      const action: NormalizedWebhookPayload['action'] =
        (status === 'capture' && fraudStatus === 'accept') || status === 'settlement'
          ? 'settle'
          : status === 'cancel' || status === 'deny'
            ? 'fail'
            : status === 'expire'
              ? 'expire'
              : 'none';
      return {
        orderId,
        vaNumber,
        nominal,
        rawStatus: status || (action === 'settle' ? 'settlement' : 'pending'),
        action,
      };
    }

    if (!rawStatus && vaNumber && nominal !== null && nominal > 0) {
      // Notifikasi pembayaran VA (mis. SNAP transfer-va/payment) tanpa field status eksplisit
      // dianggap sukses setelah signature terverifikasi.
      return { orderId, vaNumber, nominal, rawStatus: 'settlement', action: 'settle' };
    }
    const action = classifyGenericWebhookStatus(rawStatus);
    return {
      orderId,
      vaNumber,
      nominal,
      rawStatus: rawStatus || (action === 'settle' ? 'settlement' : 'pending'),
      action,
    };
  }

  private static buildWebhookIdempotencyKey(
    providerId: string,
    normalized: NormalizedWebhookPayload,
    headers: Record<string, string>,
    body: Record<string, unknown>,
  ): string {
    const explicit =
      readWebhookField(body, [
        'paymentRequestId',
        'payment_request_id',
        'originalExternalId',
        'original_external_id',
        'externalId',
        'external_id',
        'transactionId',
        'transaction_id',
        'trxId',
        'trx_id',
      ]) || getHeader(headers, 'x-external-id');
    const statusPart = normalized.rawStatus || normalized.action;
    const base = explicit
      ? `${providerId}:${explicit}:${statusPart}`
      : `${providerId}:${normalized.orderId || normalized.vaNumber || 'unknown'}:${statusPart}:${normalized.nominal ?? ''}`;
    if (base.length <= 150) return base;
    return `${base.slice(0, 100)}:${sha256Hex(base).slice(0, 40)}`;
  }

  private static classifyWebhookProcessingError(message: string): 'unmatched' | 'mismatch' | 'failed' {
    const lower = message.toLowerCase();
    if (lower.includes('va tidak terdaftar') || lower.includes('belum dialokasikan')) return 'unmatched';
    if (lower.includes('nominal') || lower.includes('melebihi sisa tagihan') || lower.includes('tidak sesuai')) {
      return 'mismatch';
    }
    return 'failed';
  }

  /**
   * Handle webhook callback realtime dari provider pembayaran (Midtrans, SNAP, Kopra H2H).
   * Alur: verifikasi signature -> idempotensi (payment_callbacks.idempotency_key) ->
   * settlement (settleOrder / settleByVaNumber) -> catat hasil callback.
   */
  static async handleWebhook(
    body: Record<string, unknown>,
    context: PaymentWebhookContext = {},
  ): Promise<PaymentWebhookResult> {
    if (!(await SystemParameterService.getBoolean('PAYMENT_WEBHOOK_ENABLED'))) {
      throw new Error('Webhook pembayaran sedang dinonaktifkan (PAYMENT_WEBHOOK_ENABLED=false)');
    }

    const headers = normalizeHeaders(context.headers);
    const rawBody = context.rawBody;
    const orderIdInput = readWebhookField(body, [
      'order_id',
      'orderId',
      'trxId',
      'trx_id',
      'originalPartnerReferenceNo',
      'partnerReferenceNo',
      'merchantOrderId',
      'merchant_order_id',
    ]);
    const vaNumberInput = extractWebhookVaNumber(body);
    const nominalInput = extractWebhookNominal(body);

    let existingOrder: typeof paymentOrders.$inferSelect | null = null;
    if (orderIdInput) {
      const [row] = await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderIdInput)).limit(1);
      existingOrder = row ?? null;
    }
    if (!existingOrder && vaNumberInput) {
      const [row] = await db
        .select()
        .from(paymentOrders)
        .where(eq(paymentOrders.vaNumber, vaNumberInput))
        .orderBy(desc(paymentOrders.createdAt))
        .limit(1);
      existingOrder = row ?? null;
    }

    const candidates = await PaymentGatewayService.resolveWebhookProviderCandidates(
      body,
      headers,
      context,
      existingOrder,
      vaNumberInput,
    );
    if (candidates.length === 0) {
      throw new Error('Provider pembayaran webhook tidak dapat ditentukan');
    }

    const rawStatus = readWebhookField(body, [
      'transaction_status',
      'transactionStatus',
      'paymentStatus',
      'latestTransactionStatus',
      'status',
      'paymentFlagStatus',
    ]);
    const signatureFromBody = readWebhookField(body, ['signature_key', 'signatureKey', 'signature']);
    const callbackPayload: CallbackPayload = {
      ...body,
      orderId: orderIdInput,
      order_id: body.order_id,
      status: rawStatus,
      vaNumber: vaNumberInput || undefined,
      signatureKey:
        signatureFromBody ||
        getHeader(headers, 'x-signature') ||
        getHeader(headers, 'x-callback-signature') ||
        undefined,
      signature_key: body.signature_key,
      statusCode: readWebhookField(body, ['status_code', 'statusCode']) || undefined,
      grossAmount: readWebhookField(body, ['gross_amount', 'grossAmount']) || undefined,
      fraudStatus: readWebhookField(body, ['fraud_status', 'fraudStatus']) || 'accept',
      rawBody: rawBody ?? undefined,
      headers: Object.fromEntries(Object.entries(headers)),
      callbackPath: context.path || '/payments/webhook',
    };

    let verifiedProvider: PaymentProvider | null = null;
    for (const candidate of candidates) {
      if (candidate.verifyCallback(callbackPayload)) {
        verifiedProvider = candidate;
        break;
      }
    }
    if (!verifiedProvider) {
      throw new Error('Invalid signature webhook pembayaran');
    }

    const normalized = PaymentGatewayService.normalizeWebhookPayload(verifiedProvider.id, body);
    const idempotencyKey = PaymentGatewayService.buildWebhookIdempotencyKey(
      verifiedProvider.id,
      normalized,
      headers,
      body,
    );

    const [insertedCallback] = await db
      .insert(paymentCallbacks)
      .values({
        idempotencyKey,
        provider: verifiedProvider.id,
        orderId: normalized.orderId || null,
        vaNumber: normalized.vaNumber || null,
        nominal: normalized.nominal ?? null,
        status: 'received',
        rawPayload: body,
        signatureValid: true,
      })
      .onConflictDoNothing()
      .returning();

    let callbackRecord = insertedCallback;
    if (!callbackRecord) {
      const [existingCallback] = await db
        .select({
          id: paymentCallbacks.id,
          status: paymentCallbacks.status,
          orderId: paymentCallbacks.orderId,
          vaNumber: paymentCallbacks.vaNumber,
        })
        .from(paymentCallbacks)
        .where(eq(paymentCallbacks.idempotencyKey, idempotencyKey))
        .limit(1);

      // Callback yang sebelumnya gagal (mis. error transien) boleh diproses ulang
      // saat provider mengirim retry; callback sukses/unmatched/mismatch tetap idempoten.
      if (existingCallback && existingCallback.status === 'failed') {
        const [retried] = await db
          .update(paymentCallbacks)
          .set({
            status: 'received',
            errorMessage: null,
            processedAt: null,
            signatureValid: true,
            rawPayload: body,
            orderId: normalized.orderId || null,
            vaNumber: normalized.vaNumber || null,
            nominal: normalized.nominal ?? null,
          })
          .where(and(eq(paymentCallbacks.id, existingCallback.id), eq(paymentCallbacks.status, 'failed')))
          .returning();
        callbackRecord = retried;
      }

      if (!callbackRecord) {
        return {
          received: true,
          duplicate: true,
          status: 'duplicate',
          provider: verifiedProvider.id,
          orderId: existingCallback?.orderId ?? (normalized.orderId || undefined),
          vaNumber: existingCallback?.vaNumber ?? (normalized.vaNumber || undefined),
          transactionStatus: normalized.rawStatus,
          idempotencyKey,
        };
      }
    }

    const finishCallback = async (
      status: string,
      extra: {
        orderId?: string | null;
        vaNumber?: string | null;
        nominal?: number | null;
        errorMessage?: string | null;
      } = {},
    ) => {
      await db
        .update(paymentCallbacks)
        .set({
          status,
          errorMessage: extra.errorMessage ?? null,
          processedAt: new Date(),
          orderId: extra.orderId ?? callbackRecord.orderId,
          vaNumber: extra.vaNumber ?? callbackRecord.vaNumber,
          nominal: extra.nominal ?? callbackRecord.nominal,
        })
        .where(eq(paymentCallbacks.id, callbackRecord.id));
    };

    const baseResult = {
      received: true as const,
      provider: verifiedProvider.id,
      orderId: normalized.orderId || existingOrder?.orderId || undefined,
      transactionStatus: normalized.rawStatus,
      vaNumber: normalized.vaNumber || undefined,
      idempotencyKey,
    };

    try {
      if (normalized.action === 'settle') {
        const isMidtransCallback = verifiedProvider.id === 'midtrans';
        if (isMidtransCallback || (!normalized.vaNumber && normalized.orderId)) {
          const order = normalized.orderId
            ? (await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, normalized.orderId)).limit(1))[0]
            : existingOrder;
          if (!order) {
            const errorMessage = `Order pembayaran ${normalized.orderId || '-'} tidak ditemukan`;
            await finishCallback('unmatched', { errorMessage });
            return { ...baseResult, status: 'unmatched' };
          }
          if (order.metodePembayaran === 'kasir' || order.metodePembayaran === 'transfer_manual') {
            const errorMessage = 'Metode ini memerlukan verifikasi manual admin';
            await finishCallback('failed', { errorMessage, orderId: order.orderId, nominal: order.nominal });
            throw new Error(errorMessage);
          }
          if (normalized.nominal !== null && Math.round(normalized.nominal) !== Number(order.nominal)) {
            const errorMessage = `Nominal webhook (${normalized.nominal}) tidak sesuai dengan order pembayaran (${order.nominal})`;
            await finishCallback('mismatch', {
              errorMessage,
              orderId: order.orderId,
              nominal: normalized.nominal,
            });
            return {
              ...baseResult,
              orderId: order.orderId,
              status: 'mismatch',
            };
          }
          const settled = await this.settleOrder(
            order.orderId,
            undefined,
            `Webhook settlement (${normalized.rawStatus})`,
          );
          await finishCallback('processed', {
            orderId: settled.orderId,
            vaNumber: settled.vaNumber,
            nominal: settled.nominal,
          });
          return {
            ...baseResult,
            orderId: settled.orderId,
            vaNumber: settled.vaNumber ?? undefined,
            status: 'processed',
          };
        }

        if (normalized.vaNumber) {
          if (normalized.nominal === null || normalized.nominal <= 0) {
            const errorMessage = 'Nominal pembayaran pada webhook tidak valid';
            await finishCallback('mismatch', { errorMessage });
            return { ...baseResult, status: 'mismatch' };
          }
          const [allocation] = await db
            .select({ id: paymentVaAllocations.id })
            .from(paymentVaAllocations)
            .where(
              and(eq(paymentVaAllocations.vaNumber, normalized.vaNumber), eq(paymentVaAllocations.status, 'active')),
            )
            .limit(1);
          if (!allocation) {
            const errorMessage = 'VA tidak terdaftar / belum dialokasikan';
            await finishCallback('unmatched', { errorMessage });
            return { ...baseResult, status: 'unmatched' };
          }
          const settlementProvider: 'kopra_h2h' | 'snap' | 'midtrans' =
            verifiedProvider.id === 'snap' || verifiedProvider.id === 'midtrans' ? verifiedProvider.id : 'kopra_h2h';
          const settled = await this.settleByVaNumber(
            normalized.vaNumber,
            normalized.nominal,
            undefined,
            `Webhook settlement (${normalized.rawStatus})`,
            settlementProvider,
          );
          await finishCallback('processed', {
            orderId: settled.orderId,
            vaNumber: normalized.vaNumber,
            nominal: settled.nominal,
          });
          return {
            ...baseResult,
            orderId: settled.orderId,
            vaNumber: normalized.vaNumber,
            status: 'processed',
          };
        }

        if (normalized.orderId) {
          const [order] = await db
            .select()
            .from(paymentOrders)
            .where(eq(paymentOrders.orderId, normalized.orderId))
            .limit(1);
          if (!order) {
            const errorMessage = `Order pembayaran ${normalized.orderId} tidak ditemukan`;
            await finishCallback('unmatched', { errorMessage });
            return { ...baseResult, status: 'unmatched' };
          }
          if (order.metodePembayaran === 'kasir' || order.metodePembayaran === 'transfer_manual') {
            const errorMessage = 'Metode ini memerlukan verifikasi manual admin';
            await finishCallback('failed', { errorMessage });
            throw new Error(errorMessage);
          }
          if (normalized.nominal !== null && Math.round(normalized.nominal) !== Number(order.nominal)) {
            const errorMessage = `Nominal webhook (${normalized.nominal}) tidak sesuai dengan order pembayaran (${order.nominal})`;
            await finishCallback('mismatch', { errorMessage });
            return { ...baseResult, status: 'mismatch' };
          }
          const settled = await this.settleOrder(
            order.orderId,
            undefined,
            `Webhook settlement (${normalized.rawStatus})`,
          );
          await finishCallback('processed', { orderId: settled.orderId, nominal: settled.nominal });
          return { ...baseResult, orderId: settled.orderId, status: 'processed' };
        }

        const errorMessage = 'Identitas pembayaran (orderId/VA) tidak ditemukan pada webhook';
        await finishCallback('unmatched', { errorMessage });
        return { ...baseResult, status: 'unmatched' };
      }

      if (normalized.action === 'fail' || normalized.action === 'expire') {
        const targetOrderId = normalized.orderId || existingOrder?.orderId || '';
        if (targetOrderId) {
          const targetStatus = normalized.action === 'expire' ? 'expired' : 'failed';
          await db
            .update(paymentOrders)
            .set({
              status: targetStatus,
              catatanVerifikasi:
                normalized.action === 'expire'
                  ? 'Waktu pembayaran kadaluarsa'
                  : `Pembayaran dibatalkan gateway (${normalized.rawStatus})`,
            })
            .where(and(eq(paymentOrders.orderId, targetOrderId), ne(paymentOrders.status, 'paid')));
        }
        await finishCallback('processed', { errorMessage: normalized.rawStatus });
        return { ...baseResult, status: 'processed' };
      }

      await finishCallback('processed');
      return { ...baseResult, status: 'ignored' };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      const classified = PaymentGatewayService.classifyWebhookProcessingError(message);
      if (classified !== 'failed') {
        await finishCallback(classified, { errorMessage: message });
        return { ...baseResult, status: classified };
      }
      await finishCallback('failed', { errorMessage: message });
      throw e;
    }
  }

  /**
   * Endpoint Sandbox Simulator: Langsung selesaikan order untuk testing
   */
  static async simulateSuccess(orderId: string) {
    if (process.env.NODE_ENV === 'production' || isMidtransProductionEnv()) {
      throw new Error('Simulasi pembayaran dinonaktifkan pada lingkungan produksi');
    }
    return await this.settleOrder(orderId, undefined, 'Simulasi Pembayaran Berhasil (Sandbox Mode)');
  }

  /**
   * Upload bukti pembayaran transfer manual
   */
  static async submitManualProof(orderId: string, buktiBayarUrl: string, catatan?: string) {
    const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.orderId, orderId)).limit(1);

    if (!order) throw new Error('Order pembayaran tidak ditemukan');
    if (order.status === 'paid') throw new Error('Order sudah lunas');

    const [updated] = await db
      .update(paymentOrders)
      .set({
        metodePembayaran: 'transfer_manual',
        buktiBayarUrl,
        catatanPembayar: catatan || null,
        status: 'pending',
      })
      .where(eq(paymentOrders.id, order.id))
      .returning();

    return updated;
  }
}
