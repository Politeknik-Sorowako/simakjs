import { and, eq, ne } from 'drizzle-orm';
import { jenisTransaksi } from '../models/schema';
import { db } from '../utils/db';

export const JENIS_TRANSAKSI_REF_TYPES = ['tagihan', 'application', 'mahasiswa', 'none'] as const;
export type JenisTransaksiRefType = (typeof JENIS_TRANSAKSI_REF_TYPES)[number];

export const JENIS_TRANSAKSI_KELOMPOK = ['ukt', 'pmb', 'lainnya'] as const;
export type JenisTransaksiKelompok = (typeof JENIS_TRANSAKSI_KELOMPOK)[number];

export interface JenisTransaksiInput {
  kode: string;
  nama: string;
  refType?: JenisTransaksiRefType;
  kelompok?: JenisTransaksiKelompok;
  isActive?: boolean;
}

export interface JenisTransaksiUpdateInput {
  kode?: string;
  nama?: string;
  refType?: JenisTransaksiRefType;
  kelompok?: JenisTransaksiKelompok;
  isActive?: boolean;
}

const SYSTEM_DEFAULTS: Array<{
  kode: string;
  nama: string;
  refType: JenisTransaksiRefType;
  kelompok: JenisTransaksiKelompok;
}> = [
  { kode: 'ukt', nama: 'UKT / SPP', refType: 'tagihan', kelompok: 'ukt' },
  { kode: 'pmb_pendaftaran', nama: 'Biaya Pendaftaran PMB', refType: 'application', kelompok: 'pmb' },
  { kode: 'pmb_daftar_ulang', nama: 'Daftar Ulang PMB', refType: 'application', kelompok: 'pmb' },
];

function assertKode(value: string): string {
  const kode = value.trim().toLowerCase();
  if (!/^[a-z0-9_]{2,30}$/.test(kode)) {
    throw new Error('Kode hanya boleh huruf kecil, angka, dan underscore (2–30 karakter)');
  }
  return kode;
}

function assertNama(value: string): string {
  const nama = value.trim();
  if (!nama) throw new Error('Nama jenis transaksi wajib diisi');
  if (nama.length > 100) throw new Error('Nama jenis transaksi maksimal 100 karakter');
  return nama;
}

function assertRefType(value: string): JenisTransaksiRefType {
  if (!JENIS_TRANSAKSI_REF_TYPES.includes(value as JenisTransaksiRefType)) {
    throw new Error(`refType tidak valid. Pilihan: ${JENIS_TRANSAKSI_REF_TYPES.join(', ')}`);
  }
  return value as JenisTransaksiRefType;
}

function assertKelompok(value: string): JenisTransaksiKelompok {
  if (!JENIS_TRANSAKSI_KELOMPOK.includes(value as JenisTransaksiKelompok)) {
    throw new Error(`kelompok tidak valid. Pilihan: ${JENIS_TRANSAKSI_KELOMPOK.join(', ')}`);
  }
  return value as JenisTransaksiKelompok;
}

export class JenisTransaksiService {
  /** Pastikan seed bawaan sistem tersedia (idempoten, single batch insert). */
  static async ensureDefaults(): Promise<void> {
    await db
      .insert(jenisTransaksi)
      .values(
        SYSTEM_DEFAULTS.map((item) => ({
          kode: item.kode,
          nama: item.nama,
          refType: item.refType,
          kelompok: item.kelompok,
          isSystem: true,
          isActive: true,
        })),
      )
      .onConflictDoNothing();
  }

  static async getAll() {
    await JenisTransaksiService.ensureDefaults();
    return await db.select().from(jenisTransaksi).orderBy(jenisTransaksi.kelompok, jenisTransaksi.kode);
  }

  static async getById(id: number) {
    const [row] = await db.select().from(jenisTransaksi).where(eq(jenisTransaksi.id, id)).limit(1);
    return row ?? null;
  }

  static async getByKode(kode: string) {
    const [row] = await db.select().from(jenisTransaksi).where(eq(jenisTransaksi.kode, kode)).limit(1);
    return row ?? null;
  }

  private static async assertKodeUnique(kode: string, excludeId?: number): Promise<void> {
    const condition =
      excludeId !== undefined
        ? and(eq(jenisTransaksi.kode, kode), ne(jenisTransaksi.id, excludeId))
        : eq(jenisTransaksi.kode, kode);
    const [existing] = await db.select({ id: jenisTransaksi.id }).from(jenisTransaksi).where(condition).limit(1);
    if (existing) throw new Error(`Kode jenis transaksi "${kode}" sudah digunakan`);
  }

  static async create(input: JenisTransaksiInput) {
    const kode = assertKode(String(input.kode ?? ''));
    const nama = assertNama(String(input.nama ?? ''));
    const refType = assertRefType(String(input.refType ?? 'none'));
    const kelompok = assertKelompok(String(input.kelompok ?? 'lainnya'));
    await JenisTransaksiService.assertKodeUnique(kode);

    const [created] = await db
      .insert(jenisTransaksi)
      .values({
        kode,
        nama,
        refType,
        kelompok,
        isSystem: false,
        isActive: input.isActive ?? true,
      })
      .returning();
    return created;
  }

  static async update(id: number, input: JenisTransaksiUpdateInput) {
    const [existing] = await db.select().from(jenisTransaksi).where(eq(jenisTransaksi.id, id)).limit(1);
    if (!existing) throw new Error('Jenis transaksi tidak ditemukan');

    const updates: Partial<typeof jenisTransaksi.$inferInsert> = {};
    if (input.kode !== undefined) {
      const kode = assertKode(String(input.kode));
      if (existing.isSystem && kode !== existing.kode) {
        throw new Error('Kode jenis transaksi bawaan sistem tidak dapat diubah');
      }
      if (kode !== existing.kode) await JenisTransaksiService.assertKodeUnique(kode, id);
      updates.kode = kode;
    }
    if (input.nama !== undefined) updates.nama = assertNama(String(input.nama));
    if (input.refType !== undefined) updates.refType = assertRefType(String(input.refType));
    if (input.kelompok !== undefined) updates.kelompok = assertKelompok(String(input.kelompok));
    if (input.isActive !== undefined) updates.isActive = Boolean(input.isActive);

    if (Object.keys(updates).length === 0) return existing;

    const [updated] = await db
      .update(jenisTransaksi)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(jenisTransaksi.id, id))
      .returning();
    return updated;
  }

  static async delete(id: number) {
    const [existing] = await db.select().from(jenisTransaksi).where(eq(jenisTransaksi.id, id)).limit(1);
    if (!existing) throw new Error('Jenis transaksi tidak ditemukan');
    if (existing.isSystem) {
      throw new Error('Jenis transaksi bawaan sistem tidak dapat dihapus (boleh dinonaktifkan)');
    }
    const [deleted] = await db.delete(jenisTransaksi).where(eq(jenisTransaksi.id, id)).returning();
    return deleted;
  }
}
