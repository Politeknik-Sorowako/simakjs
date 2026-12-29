import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { paymentProviderConfig, rekeningPembayaran } from '../models/schema';
import { db } from '../utils/db';
import { parseRupiahAmount, parseStatementCsv, type StatementRow } from '../utils/payment-statement-csv';
import { KopraWebhookProvider } from './payment-provider.kopra';
import { MidtransProvider } from './payment-provider.midtrans';
import { SnapProvider } from './payment-provider.snap';
import { isProductionLike } from './payment-provider.utils';
import { SystemParameterService } from './system-parameter.service';

export type { StatementRow } from '../utils/payment-statement-csv';
export { KopraH2hProvider, KopraWebhookProvider } from './payment-provider.kopra';
export { MidtransProvider } from './payment-provider.midtrans';
export { SnapProvider } from './payment-provider.snap';

export type PaymentKategori = 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
export type PaymentProviderId = 'mock' | 'statement_import' | 'kopra_h2h' | 'snap' | 'midtrans';

export interface CreateVaParams {
  kategori: PaymentKategori;
  nominal: number;
  /** Static VA yang sudah dialokasikan (opsional — bila kosong provider generate). */
  vaNumber?: string;
  merchantId?: string;
  orderId: string;
  channelKode?: string;
  expiredAt: Date;
}

export interface CreateQrisParams {
  kategori: PaymentKategori;
  nominal: number;
  orderId: string;
  expiredAt: Date;
}

export interface CallbackPayload {
  vaNumber?: string;
  orderId?: string;
  nominal?: number;
  status: string;
  signatureKey?: string;
  statusCode?: string;
  grossAmount?: string;
  fraudStatus?: string;
  [key: string]: unknown;
}

export interface PaymentProvider {
  readonly id: PaymentProviderId;
  createVA(params: CreateVaParams): Promise<{ vaNumber: string; externalRef: string }>;
  generateQRIS(params: CreateQrisParams): Promise<{ qrString: string; externalRef: string }>;
  verifyCallback(payload: CallbackPayload): boolean;
  queryStatus(externalRef: string): Promise<{ status: string }>;
  importStatement(raw: string): Promise<StatementRow[]>;
}

const providers = new Map<PaymentProviderId, PaymentProvider>();

export function registerPaymentProvider(provider: PaymentProvider): void {
  providers.set(provider.id, provider);
}

export function getPaymentProviderById(id: string | null | undefined): PaymentProvider | null {
  if (!id) return null;
  return providers.get(id as PaymentProviderId) ?? null;
}

export function listRegisteredProviders(): PaymentProviderId[] {
  return [...providers.keys()];
}

const BANK_VA_PREFIXES: Record<string, string> = {
  bca: '12345',
  bni: '8808',
  bri: '7788',
  mandiri: '8910',
  permata: '8522',
};

/** Status lingkungan Midtrans (env-only). Dipusatkan di modul provider. */
export function isMidtransProductionEnv(): boolean {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true';
}

/**
 * Verifikasi signature webhook Midtrans (kompatibilitas perilaku lama).
 * Semua pembacaan env `MIDTRANS_*` dipusatkan di modul provider ini.
 */
function verifyLegacyCallbackSignature(payload: CallbackPayload): boolean {
  const nodeEnv = process.env.NODE_ENV;
  const requireVerification = nodeEnv === 'production' || nodeEnv === 'staging' || isMidtransProductionEnv();
  if (!requireVerification) {
    return true;
  }
  const serverKey = process.env.MIDTRANS_SERVER_KEY || '';
  const signatureKey = String(payload.signatureKey ?? '');
  // Fail-closed: di production tanpa server key / signature harus ditolak.
  if (!serverKey || !signatureKey) return false;
  const orderId = String(payload.orderId ?? '');
  const statusCode = String(payload.statusCode ?? '');
  const grossAmount = String(payload.grossAmount ?? '');
  const expectedSignature = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const actualBuf = Buffer.from(signatureKey, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/** Provider mock (warisan perilaku mock lama agar dev/sandbox tidak regresi). */
export const MockProvider: PaymentProvider = {
  id: 'mock',
  async createVA(params) {
    const bank = (params.channelKode || 'bni').toLowerCase();
    const prefix = BANK_VA_PREFIXES[bank] || '8808';
    const generated =
      params.vaNumber ?? `${prefix}${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`;
    return {
      vaNumber: generated,
      externalRef: `MOCK-VA-${bank.toUpperCase()}-${params.orderId}`,
    };
  },
  async generateQRIS({ orderId, nominal }) {
    return {
      qrString: `00020101021226600016ID.CO.POLTEK-SW011893600999${orderId}520458125303360540${nominal}5802ID5918POLITEKNIK SOROWAKO6008SOROWAKO6304`,
      externalRef: `MOCK-QRIS-${orderId}`,
    };
  },
  verifyCallback(payload) {
    return verifyLegacyCallbackSignature(payload);
  },
  async queryStatus() {
    return { status: 'pending' };
  },
  async importStatement() {
    return [];
  },
};

/**
 * Provider kanal impor mutasi/statement CSV. Untuk pembuatan VA/QRIS tetap
 * mendelegasikan ke perilaku mock agar alur order berjalan tanpa API bank.
 */
export const StatementImportProvider: PaymentProvider = {
  id: 'statement_import',
  async createVA(params) {
    return MockProvider.createVA(params);
  },
  async generateQRIS(params) {
    return MockProvider.generateQRIS(params);
  },
  verifyCallback(payload) {
    return verifyLegacyCallbackSignature(payload);
  },
  async queryStatus() {
    return { status: 'pending' };
  },
  async importStatement(raw) {
    const { entries, headerError } = parseStatementCsv(raw);
    if (headerError) return [];
    const rows: StatementRow[] = [];
    for (const entry of entries) {
      if (entry.row) rows.push(entry.row);
    }
    return rows;
  },
};

registerPaymentProvider(MockProvider);
registerPaymentProvider(StatementImportProvider);
registerPaymentProvider(MidtransProvider);
registerPaymentProvider(KopraWebhookProvider);
registerPaymentProvider(SnapProvider);

export interface PaymentProviderResolution {
  provider: PaymentProvider;
  rekening: typeof rekeningPembayaran.$inferSelect | null;
  config: typeof paymentProviderConfig.$inferSelect | null;
}

/**
 * Resolusi provider: rekening_pembayaran(kategori) → payment_provider_config →
 * parameter global `PAYMENT_PROVIDER` (termasuk default) → fallback mock bila kosong.
 * Provider yang dikonfigurasi tetapi belum terdaftar akan gagal eksplisit.
 */
export async function resolvePaymentProviderContext(kategori: PaymentKategori): Promise<PaymentProviderResolution> {
  let rekening: typeof rekeningPembayaran.$inferSelect | null = null;
  let config: typeof paymentProviderConfig.$inferSelect | null = null;

  const [row] = await db
    .select()
    .from(rekeningPembayaran)
    .where(and(eq(rekeningPembayaran.kategori, kategori), eq(rekeningPembayaran.isActive, true)))
    .limit(1);
  if (row) {
    rekening = row;
    if (row.providerId) {
      const [cfg] = await db
        .select()
        .from(paymentProviderConfig)
        .where(and(eq(paymentProviderConfig.id, row.providerId), eq(paymentProviderConfig.isActive, true)))
        .limit(1);
      if (cfg) {
        config = cfg;
        const provider = providers.get(cfg.provider);
        if (!provider) {
          throw new Error(`Provider pembayaran "${cfg.provider}" belum diimplementasikan`);
        }
        return { provider, rekening, config };
      }
    }
  }

  const configured = ((await SystemParameterService.getRaw('PAYMENT_PROVIDER')) ?? '').trim();
  if (!configured) {
    if (isProductionLike()) {
      throw new Error('Provider pembayaran belum dikonfigurasi; fallback diam-diam ke mock dinonaktifkan di produksi');
    }
    return { provider: MockProvider, rekening, config };
  }
  const provider = providers.get(configured as PaymentProviderId);
  if (!provider) {
    throw new Error(`Provider pembayaran "${configured}" belum diimplementasikan`);
  }
  return { provider, rekening, config };
}

export async function resolvePaymentProvider(kategori: PaymentKategori): Promise<PaymentProvider> {
  const { provider } = await resolvePaymentProviderContext(kategori);
  return provider;
}

// Re-export helper parser nominal agar test/provider dapat memakai normalisasi yang sama.
export { parseRupiahAmount };
