import { and, eq, ne } from 'drizzle-orm';
import { paymentOrders, paymentProviderConfig, rekeningPembayaran } from '../models/schema';
import { db } from '../utils/db';
import type { PaymentKategori } from './payment-provider';

export const PAYMENT_KATEGORI_VALUES: PaymentKategori[] = ['ukt', 'pmb_pendaftaran', 'pmb_daftar_ulang'];

export interface RekeningPembayaranInput {
  kategori: PaymentKategori;
  namaRekening: string;
  nomorRekening: string;
  bank: string;
  merchantId?: string | null;
  vaPrefix?: string | null;
  providerId?: number | null;
  isActive?: boolean;
}

export interface RekeningPembayaranUpdateInput {
  kategori?: PaymentKategori;
  namaRekening?: string;
  nomorRekening?: string;
  bank?: string;
  merchantId?: string | null;
  vaPrefix?: string | null;
  providerId?: number | null;
  isActive?: boolean;
}

function cleanOptional(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function assertNonEmpty(value: string, label: string, maxLength: number): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} wajib diisi`);
  if (trimmed.length > maxLength) throw new Error(`${label} maksimal ${maxLength} karakter`);
  return trimmed;
}

export class RekeningService {
  static async getAll(kategori?: PaymentKategori) {
    const base = db
      .select({
        id: rekeningPembayaran.id,
        kategori: rekeningPembayaran.kategori,
        namaRekening: rekeningPembayaran.namaRekening,
        nomorRekening: rekeningPembayaran.nomorRekening,
        bank: rekeningPembayaran.bank,
        merchantId: rekeningPembayaran.merchantId,
        vaPrefix: rekeningPembayaran.vaPrefix,
        providerId: rekeningPembayaran.providerId,
        isActive: rekeningPembayaran.isActive,
        createdAt: rekeningPembayaran.createdAt,
        updatedAt: rekeningPembayaran.updatedAt,
        provider: paymentProviderConfig.provider,
      })
      .from(rekeningPembayaran)
      .leftJoin(paymentProviderConfig, eq(rekeningPembayaran.providerId, paymentProviderConfig.id));
    if (kategori) {
      return await base.where(eq(rekeningPembayaran.kategori, kategori)).orderBy(rekeningPembayaran.id);
    }
    return await base.orderBy(rekeningPembayaran.id);
  }

  static async getById(id: number) {
    const [row] = await db.select().from(rekeningPembayaran).where(eq(rekeningPembayaran.id, id)).limit(1);
    return row ?? null;
  }

  private static async assertProviderExists(providerId: number | null | undefined): Promise<void> {
    if (providerId === undefined || providerId === null) return;
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new Error('Provider config tidak valid');
    }
    const [cfg] = await db
      .select({ id: paymentProviderConfig.id })
      .from(paymentProviderConfig)
      .where(eq(paymentProviderConfig.id, providerId))
      .limit(1);
    if (!cfg) throw new Error('Konfigurasi provider tidak ditemukan');
  }

  private static async assertKategoriUnique(kategori: string, excludeId?: number): Promise<void> {
    if (!PAYMENT_KATEGORI_VALUES.includes(kategori as PaymentKategori)) {
      throw new Error(`Kategori tidak valid. Pilihan: ${PAYMENT_KATEGORI_VALUES.join(', ')}`);
    }
    const condition =
      excludeId !== undefined
        ? and(eq(rekeningPembayaran.kategori, kategori as PaymentKategori), ne(rekeningPembayaran.id, excludeId))
        : eq(rekeningPembayaran.kategori, kategori as PaymentKategori);
    const [existing] = await db
      .select({ id: rekeningPembayaran.id })
      .from(rekeningPembayaran)
      .where(condition)
      .limit(1);
    if (existing) {
      throw new Error(`Rekening untuk kategori "${kategori}" sudah terdaftar`);
    }
  }

  static async create(input: RekeningPembayaranInput) {
    const kategori = String(input.kategori ?? '').trim();
    await RekeningService.assertKategoriUnique(kategori);
    const namaRekening = assertNonEmpty(String(input.namaRekening ?? ''), 'Nama rekening', 150);
    const nomorRekening = assertNonEmpty(String(input.nomorRekening ?? ''), 'Nomor rekening', 50);
    const bank = assertNonEmpty(String(input.bank ?? ''), 'Bank', 100);
    const merchantId = cleanOptional(input.merchantId);
    const vaPrefix = cleanOptional(input.vaPrefix);
    if (merchantId && merchantId.length > 100) throw new Error('Merchant ID maksimal 100 karakter');
    if (vaPrefix && vaPrefix.length > 30) throw new Error('VA prefix maksimal 30 karakter');
    const providerId = input.providerId ?? null;
    await RekeningService.assertProviderExists(providerId);

    const [created] = await db
      .insert(rekeningPembayaran)
      .values({
        kategori: kategori as PaymentKategori,
        namaRekening,
        nomorRekening,
        bank,
        merchantId,
        vaPrefix,
        providerId,
        isActive: input.isActive ?? true,
      })
      .returning();
    return created;
  }

  static async update(id: number, input: RekeningPembayaranUpdateInput) {
    const [existing] = await db.select().from(rekeningPembayaran).where(eq(rekeningPembayaran.id, id)).limit(1);
    if (!existing) throw new Error('Rekening pembayaran tidak ditemukan');

    const updates: Partial<typeof rekeningPembayaran.$inferInsert> = {};
    if (input.kategori !== undefined) {
      const kategori = String(input.kategori).trim();
      await RekeningService.assertKategoriUnique(kategori, id);
      updates.kategori = kategori as PaymentKategori;
    }
    if (input.namaRekening !== undefined) {
      updates.namaRekening = assertNonEmpty(String(input.namaRekening), 'Nama rekening', 150);
    }
    if (input.nomorRekening !== undefined) {
      updates.nomorRekening = assertNonEmpty(String(input.nomorRekening), 'Nomor rekening', 50);
    }
    if (input.bank !== undefined) {
      updates.bank = assertNonEmpty(String(input.bank), 'Bank', 100);
    }
    if (input.merchantId !== undefined) {
      const merchantId = cleanOptional(input.merchantId);
      if (merchantId && merchantId.length > 100) throw new Error('Merchant ID maksimal 100 karakter');
      updates.merchantId = merchantId;
    }
    if (input.vaPrefix !== undefined) {
      const vaPrefix = cleanOptional(input.vaPrefix);
      if (vaPrefix && vaPrefix.length > 30) throw new Error('VA prefix maksimal 30 karakter');
      updates.vaPrefix = vaPrefix;
    }
    if (input.providerId !== undefined) {
      await RekeningService.assertProviderExists(input.providerId);
      updates.providerId = input.providerId ?? null;
    }
    if (input.isActive !== undefined) {
      updates.isActive = Boolean(input.isActive);
    }
    if (Object.keys(updates).length === 0) return existing;

    const [updated] = await db
      .update(rekeningPembayaran)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(rekeningPembayaran.id, id))
      .returning();
    return updated;
  }

  static async delete(id: number) {
    const [existing] = await db.select().from(rekeningPembayaran).where(eq(rekeningPembayaran.id, id)).limit(1);
    if (!existing) throw new Error('Rekening pembayaran tidak ditemukan');
    const [referencedOrder] = await db
      .select({ id: paymentOrders.id })
      .from(paymentOrders)
      .where(eq(paymentOrders.rekeningId, id))
      .limit(1);
    if (referencedOrder) {
      throw new Error('Rekening sudah digunakan transaksi pembayaran; nonaktifkan saja agar riwayat tetap terjaga');
    }
    const [deleted] = await db.delete(rekeningPembayaran).where(eq(rekeningPembayaran.id, id)).returning();
    return deleted;
  }
}
