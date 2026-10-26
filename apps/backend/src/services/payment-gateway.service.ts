import crypto from 'node:crypto';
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
  private static isProduction(): boolean {
    return process.env.MIDTRANS_IS_PRODUCTION === 'true';
  }

  private static getServerKey(): string {
    return process.env.MIDTRANS_SERVER_KEY || '';
  }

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
    const expiredAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 jam expiry

    let qrString: string | null = null;
    let vaNumber: string | null = null;
    let gatewayRef: string | null = null;

    // Inisialisasi QRIS / VA jika online
    if (params.metodePembayaran === 'qris') {
      // Mock / Real Midtrans QRIS payload
      gatewayRef = `MOCK-QRIS-${orderId}`;
      qrString = `00020101021226600016ID.CO.POLTEK-SW011893600999${orderId}520458125303360540${params.nominal}5802ID5918POLITEKNIK SOROWAKO6008SOROWAKO6304`;
    } else if (params.metodePembayaran === 'va') {
      const bank = (params.channelKode || 'bni').toLowerCase();
      const bankPrefixes: Record<string, string> = {
        bca: '12345',
        bni: '8808',
        bri: '7788',
        mandiri: '8910',
        permata: '8522',
      };
      const prefix = bankPrefixes[bank] || '8808';
      vaNumber = `${prefix}${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`;
      gatewayRef = `MOCK-VA-${bank.toUpperCase()}-${orderId}`;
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
      })
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, orderId))
      .limit(1);

    return order || null;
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
    const orderId = String(body.order_id || '');
    const transactionStatus = String(body.transaction_status || '');
    const fraudStatus = String(body.fraud_status || 'accept');
    const statusCode = String(body.status_code || '');
    const grossAmount = String(body.gross_amount || '');
    const signatureKey = String(body.signature_key || '');

    if (!orderId) {
      throw new Error('Invalid webhook payload: order_id is missing');
    }

    // Verifikasi signature jika di production dan server key tersedia
    const serverKey = this.getServerKey();
    if (this.isProduction() && serverKey && signatureKey) {
      const payloadString = `${orderId}${statusCode}${grossAmount}${serverKey}`;
      const expectedSignature = crypto.createHash('sha512').update(payloadString).digest('hex');
      if (signatureKey !== expectedSignature) {
        throw new Error('Invalid signature key from payment gateway');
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
    if (process.env.NODE_ENV === 'production' || this.isProduction()) {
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
