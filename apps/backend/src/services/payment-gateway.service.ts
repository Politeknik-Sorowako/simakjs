import { and, asc, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import {
  angsuranTagihan,
  applications,
  mahasiswa,
  paymentOrders,
  tagihan,
  transaksiPembayaran,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import {
  type CallbackPayload,
  getPaymentProviderById,
  isMidtransProductionEnv,
  type PaymentKategori,
  resolvePaymentProvider,
  resolvePaymentProviderContext,
} from './payment-provider';
import { SystemParameterService } from './system-parameter.service';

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
   * Eksekusi penyelesaian pembayaran atomik (Settlement Handler)
   */
  static async settleOrder(orderId: string, verifierId?: number, catatanVerifikasi?: string) {
    return await db.transaction(async (tx) => {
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
    });
  }

  /**
   * Handle webhook callback dari Payment Gateway (Midtrans)
   */
  static async handleWebhook(body: Record<string, unknown>) {
    if (!(await SystemParameterService.getBoolean('PAYMENT_WEBHOOK_ENABLED'))) {
      throw new Error('Webhook pembayaran sedang dinonaktifkan (PAYMENT_WEBHOOK_ENABLED=false)');
    }

    const orderId = String(body.order_id || '');
    const transactionStatus = String(body.transaction_status || '');
    const fraudStatus = String(body.fraud_status || 'accept');
    const statusCode = String(body.status_code || '');
    const grossAmount = String(body.gross_amount || '');
    const signatureKey = String(body.signature_key || '');

    if (!orderId) {
      throw new Error('Invalid webhook payload: order_id is missing');
    }

    const [existingOrder] = await db
      .select({
        kategori: paymentOrders.kategori,
        provider: paymentOrders.provider,
        nominal: paymentOrders.nominal,
      })
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, orderId))
      .limit(1);
    const provider =
      getPaymentProviderById(existingOrder?.provider) ??
      (existingOrder
        ? await resolvePaymentProvider(existingOrder.kategori as PaymentKategori)
        : getPaymentProviderById('mock'));
    const callbackPayload: CallbackPayload = {
      ...body,
      orderId,
      status: transactionStatus,
      signatureKey,
      statusCode,
      grossAmount,
      fraudStatus,
    };
    if (provider && !provider.verifyCallback(callbackPayload)) {
      throw new Error('Invalid signature key from payment gateway');
    }
    if (existingOrder && grossAmount) {
      const gross = Number(grossAmount);
      if (!Number.isFinite(gross) || gross !== Number(existingOrder.nominal)) {
        throw new Error('Nominal webhook tidak sesuai dengan order pembayaran');
      }
    }

    // Evaluasi status transaksi
    if ((transactionStatus === 'capture' && fraudStatus === 'accept') || transactionStatus === 'settlement') {
      return await this.settleOrder(orderId, undefined, `Webhook settlement (${transactionStatus})`);
    } else if (transactionStatus === 'cancel' || transactionStatus === 'deny') {
      await db
        .update(paymentOrders)
        .set({ status: 'failed', catatanVerifikasi: `Pembayaran dibatalkan gateway (${transactionStatus})` })
        .where(eq(paymentOrders.orderId, orderId));
    } else if (transactionStatus === 'expire') {
      await db
        .update(paymentOrders)
        .set({ status: 'expired', catatanVerifikasi: 'Waktu pembayaran kadaluarsa' })
        .where(eq(paymentOrders.orderId, orderId));
    }

    return { received: true, orderId, transactionStatus };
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
