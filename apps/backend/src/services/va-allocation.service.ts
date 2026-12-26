import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { applications, mahasiswa, paymentVaAllocations, rekeningPembayaran } from '../models/schema';
import { db } from '../utils/db';
import { parseCsvMatrix } from '../utils/payment-statement-csv';
import type { PaymentKategori } from './payment-provider';
import { PAYMENT_KATEGORI_VALUES } from './rekening-pembayaran.service';

export type VaAllocationStatus = 'active' | 'released';

export interface VaAllocationImportResultRow {
  row: number;
  vaNumber: string | null;
  nim: string | null;
  noPendaftar: string | null;
  kategori: string | null;
  status: 'created' | 'reactivated' | 'error';
  message: string;
}

export interface VaAllocationImportSummary {
  totalRows: number;
  created: number;
  reactivated: number;
  failed: number;
  results: VaAllocationImportResultRow[];
}

export interface VaAllocationImportOptions {
  /** Rekening tujuan dipaksa untuk semua baris (opsional). */
  rekeningId?: number | null;
  /** Kategori default bila kolom kategori tidak ada di CSV (opsional). */
  kategori?: PaymentKategori | null;
  fileName?: string;
}

export interface VaAllocationCreateInput {
  vaNumber: string;
  nim?: string | null;
  noPendaftar?: string | null;
  kategori?: PaymentKategori | null;
  rekeningId?: number | null;
}

export interface VaAllocationListFilter {
  search?: string;
  status?: VaAllocationStatus | 'all';
  kategori?: PaymentKategori | 'all';
}

const CHUNK_SIZE = 50;

function normalizeHeader(header: string): string {
  return header
    .replace(/^\ufeff/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function resolveColumnIndex(headers: string[], aliases: Set<string>): number {
  const normalized = headers.map(normalizeHeader);
  return normalized.findIndex((h) => aliases.has(h));
}

const VA_ALIASES = new Set(['vanumber', 'va', 'nova', 'nomorva', 'nonova', 'virtualaccount']);
const NIM_ALIASES = new Set(['nim', 'nomahasiswa']);
const NO_PENDAFTAR_ALIASES = new Set(['nopendaftar', 'nopendaftaran', 'nomorpendafter', 'nomorpendafteran']);
const KATEGORI_ALIASES = new Set(['kategori', 'paymentkategori']);

function normalizeVaNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

function isValidVaNumber(vaNumber: string): boolean {
  return /^\d{6,30}$/.test(vaNumber);
}

function assertKategori(value: string): PaymentKategori {
  if (!PAYMENT_KATEGORI_VALUES.includes(value as PaymentKategori)) {
    throw new Error(`Kategori tidak valid. Pilihan: ${PAYMENT_KATEGORI_VALUES.join(', ')}`);
  }
  return value as PaymentKategori;
}

interface IdentityRow {
  mahasiswaId: number | null;
  applicationId: number | null;
  kategori: PaymentKategori;
}

export class VaAllocationService {
  /** Parser CSV mapping VA (va_number,nim atau va_number,no_pendaftar). */
  static parseCsv(raw: string): Array<Record<string, string>> {
    const matrix = parseCsvMatrix(raw);
    if (matrix.length === 0) return [];
    const headers = matrix[0];
    const rows: Array<Record<string, string>> = [];
    for (let r = 1; r < matrix.length; r += 1) {
      const record: Record<string, string> = {};
      for (let c = 0; c < headers.length; c += 1) {
        record[headers[c].trim()] = (matrix[r][c] ?? '').trim();
      }
      rows.push(record);
    }
    return rows;
  }

  private static async resolveActiveRekeningMap(): Promise<Map<PaymentKategori, number>> {
    const rows = await db
      .select({ id: rekeningPembayaran.id, kategori: rekeningPembayaran.kategori })
      .from(rekeningPembayaran)
      .where(eq(rekeningPembayaran.isActive, true));
    const map = new Map<PaymentKategori, number>();
    for (const row of rows) {
      map.set(row.kategori as PaymentKategori, row.id);
    }
    return map;
  }

  private static async resolveRekeningId(
    kategori: PaymentKategori,
    requestedRekeningId: number | null | undefined,
    activeMap: Map<PaymentKategori, number>,
  ): Promise<number | null> {
    if (requestedRekeningId !== undefined && requestedRekeningId !== null) {
      if (!Number.isInteger(requestedRekeningId) || requestedRekeningId <= 0) {
        throw new Error('Rekening pembayaran tidak valid');
      }
      const [rek] = await db
        .select({ id: rekeningPembayaran.id, kategori: rekeningPembayaran.kategori })
        .from(rekeningPembayaran)
        .where(eq(rekeningPembayaran.id, requestedRekeningId))
        .limit(1);
      if (!rek) throw new Error('Rekening pembayaran tidak ditemukan');
      if (rek.kategori !== kategori) {
        throw new Error(`Rekening pembayaran tidak sesuai dengan kategori ${kategori}`);
      }
      return rek.id;
    }
    return activeMap.get(kategori) ?? null;
  }

  /**
   * Impor massal mapping VA ↔ NIM/NoPendaftar dari CSV/tempel.
   * Diproses per chunk 50 baris dengan error granular per baris (mitigasi 504).
   */
  static async importCsv(
    raw: string,
    actorId?: number,
    options: VaAllocationImportOptions = {},
  ): Promise<VaAllocationImportSummary> {
    const matrix = parseCsvMatrix(raw);
    if (matrix.length === 0) {
      throw new Error('File CSV kosong atau tidak memiliki header.');
    }
    const headers = matrix[0];
    const vaIdx = resolveColumnIndex(headers, VA_ALIASES);
    const nimIdx = resolveColumnIndex(headers, NIM_ALIASES);
    const noPendaftarIdx = resolveColumnIndex(headers, NO_PENDAFTAR_ALIASES);
    const kategoriIdx = resolveColumnIndex(headers, KATEGORI_ALIASES);

    if (vaIdx < 0) {
      throw new Error('Format CSV tidak valid: kolom va_number tidak ditemukan.');
    }
    if (nimIdx < 0 && noPendaftarIdx < 0) {
      throw new Error('Format CSV tidak valid: kolom nim atau no_pendaftar wajib ada.');
    }
    if (matrix.length <= 1) {
      throw new Error('File CSV tidak memiliki baris data.');
    }

    const rows = matrix.slice(1).map((cells, index) => ({
      rowNumber: index + 2,
      vaNumber: normalizeVaNumber(cells[vaIdx] ?? ''),
      nim: nimIdx >= 0 ? (cells[nimIdx] ?? '').trim() : '',
      noPendaftar: noPendaftarIdx >= 0 ? (cells[noPendaftarIdx] ?? '').trim() : '',
      kategori: kategoriIdx >= 0 ? (cells[kategoriIdx] ?? '').trim().toLowerCase() : '',
    }));

    const activeRekeningMap = await VaAllocationService.resolveActiveRekeningMap();
    const results: VaAllocationImportResultRow[] = [];
    let created = 0;
    let reactivated = 0;
    let failed = 0;

    // Duplikasi dalam berkas (lintas chunk) + identitas aktif dalam berkas.
    const seenVa = new Set<string>();
    const seenIdentity = new Set<string>();

    for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
      const chunk = rows.slice(start, start + CHUNK_SIZE);

      const nims = [...new Set(chunk.map((r) => r.nim).filter((v): v is string => v.length > 0))];
      const noPendaftars = [...new Set(chunk.map((r) => r.noPendaftar).filter((v): v is string => v.length > 0))];

      const mahasiswaByNim = new Map<string, { id: number }>();
      if (nims.length > 0) {
        const mhsRows = await db
          .select({ id: mahasiswa.id, nim: mahasiswa.nim })
          .from(mahasiswa)
          .where(inArray(mahasiswa.nim, nims));
        for (const m of mhsRows) mahasiswaByNim.set(m.nim, { id: m.id });
      }

      const appByNoPendaftar = new Map<string, { id: number }>();
      if (noPendaftars.length > 0) {
        const appRows = await db
          .select({ id: applications.id, noPendaftar: applications.noPendaftar })
          .from(applications)
          .where(inArray(applications.noPendaftar, noPendaftars));
        for (const a of appRows) {
          if (a.noPendaftar) appByNoPendaftar.set(a.noPendaftar, { id: a.id });
        }
      }

      const vaNumbers = [...new Set(chunk.map((r) => r.vaNumber).filter((v) => v.length > 0))];
      const existingByVa = new Map<string, typeof paymentVaAllocations.$inferSelect>();
      if (vaNumbers.length > 0) {
        const allocRows = await db
          .select()
          .from(paymentVaAllocations)
          .where(inArray(paymentVaAllocations.vaNumber, vaNumbers));
        for (const row of allocRows) existingByVa.set(row.vaNumber, row);
      }

      const mhsIds = [...mahasiswaByNim.values()].map((m) => m.id);
      const appIds = [...appByNoPendaftar.values()].map((a) => a.id);
      const activeIdentityKeys = new Set<string>();
      if (mhsIds.length > 0 || appIds.length > 0) {
        const identityConditions = [];
        if (mhsIds.length > 0) identityConditions.push(inArray(paymentVaAllocations.mahasiswaId, mhsIds));
        if (appIds.length > 0) identityConditions.push(inArray(paymentVaAllocations.applicationId, appIds));
        const activeRows = await db
          .select({
            id: paymentVaAllocations.id,
            vaNumber: paymentVaAllocations.vaNumber,
            mahasiswaId: paymentVaAllocations.mahasiswaId,
            applicationId: paymentVaAllocations.applicationId,
            kategori: paymentVaAllocations.kategori,
          })
          .from(paymentVaAllocations)
          .where(and(eq(paymentVaAllocations.status, 'active'), or(...identityConditions)));
        for (const row of activeRows) {
          if (row.mahasiswaId) activeIdentityKeys.add(`mhs:${row.mahasiswaId}:${row.kategori}`);
          if (row.applicationId) activeIdentityKeys.add(`app:${row.applicationId}:${row.kategori}`);
        }
      }

      for (const row of chunk) {
        const baseResult: VaAllocationImportResultRow = {
          row: row.rowNumber,
          vaNumber: row.vaNumber || null,
          nim: row.nim || null,
          noPendaftar: row.noPendaftar || null,
          kategori: row.kategori || null,
          status: 'error',
          message: '',
        };
        try {
          if (!row.vaNumber) throw new Error('Nomor VA wajib diisi');
          if (!isValidVaNumber(row.vaNumber)) {
            throw new Error('Format VA tidak valid (hanya angka, panjang 6–30 digit)');
          }
          if (seenVa.has(row.vaNumber)) {
            throw new Error('VA duplikat di dalam berkas');
          }
          if (row.nim && row.noPendaftar) {
            throw new Error('Isi salah satu saja: nim atau no_pendaftar');
          }
          if (!row.nim && !row.noPendaftar) {
            throw new Error('NIM atau No Pendaftar wajib diisi');
          }

          let identity: IdentityRow;
          if (row.nim) {
            const mhs = mahasiswaByNim.get(row.nim);
            if (!mhs) throw new Error(`Mahasiswa dengan NIM ${row.nim} tidak ditemukan`);
            const kategori = row.kategori ? assertKategori(row.kategori) : (options.kategori ?? 'ukt');
            if (kategori !== 'ukt') {
              throw new Error('Mapping NIM hanya dapat menggunakan kategori UKT');
            }
            identity = { mahasiswaId: mhs.id, applicationId: null, kategori };
          } else {
            const app = appByNoPendaftar.get(row.noPendaftar);
            if (!app) throw new Error(`Pendaftaran dengan No Pendaftar ${row.noPendaftar} tidak ditemukan`);
            const kategori = row.kategori ? assertKategori(row.kategori) : (options.kategori ?? 'pmb_pendaftaran');
            if (!kategori.startsWith('pmb')) {
              throw new Error('Mapping No Pendaftar hanya dapat menggunakan kategori PMB');
            }
            identity = { mahasiswaId: null, applicationId: app.id, kategori };
          }

          const identityKey = identity.mahasiswaId
            ? `mhs:${identity.mahasiswaId}:${identity.kategori}`
            : `app:${identity.applicationId}:${identity.kategori}`;
          if (seenIdentity.has(identityKey)) {
            throw new Error('Identitas duplikat di dalam berkas');
          }
          if (activeIdentityKeys.has(identityKey)) {
            throw new Error('Identitas sudah memiliki alokasi VA aktif untuk kategori ini');
          }

          const rekeningId = await VaAllocationService.resolveRekeningId(
            identity.kategori,
            options.rekeningId,
            activeRekeningMap,
          );

          const existing = existingByVa.get(row.vaNumber);
          if (existing && existing.status === 'active') {
            throw new Error(`VA ${row.vaNumber} sudah terdaftar dan aktif`);
          }

          if (existing) {
            await db
              .update(paymentVaAllocations)
              .set({
                mahasiswaId: identity.mahasiswaId,
                applicationId: identity.applicationId,
                kategori: identity.kategori,
                rekeningId,
                status: 'active',
                updatedAt: new Date(),
              })
              .where(eq(paymentVaAllocations.id, existing.id));
            existingByVa.set(row.vaNumber, { ...existing, ...identity, rekeningId, status: 'active' });
            reactivated += 1;
            results.push({
              ...baseResult,
              kategori: identity.kategori,
              status: 'reactivated',
              message: 'VA yang dirilis diaktifkan kembali dengan mapping baru',
            });
          } else {
            const [inserted] = await db
              .insert(paymentVaAllocations)
              .values({
                vaNumber: row.vaNumber,
                mahasiswaId: identity.mahasiswaId,
                applicationId: identity.applicationId,
                kategori: identity.kategori,
                rekeningId,
                status: 'active',
              })
              .returning();
            existingByVa.set(row.vaNumber, inserted);
            created += 1;
            results.push({
              ...baseResult,
              kategori: identity.kategori,
              status: 'created',
              message: actorId !== undefined ? 'Alokasi VA berhasil dibuat' : 'Alokasi VA berhasil dibuat',
            });
          }

          seenVa.add(row.vaNumber);
          seenIdentity.add(identityKey);
          activeIdentityKeys.add(identityKey);
        } catch (e: unknown) {
          failed += 1;
          results.push({
            ...baseResult,
            status: 'error',
            message: e instanceof Error ? e.message : 'Gagal mengimpor alokasi VA',
          });
        }
      }
    }

    return {
      totalRows: rows.length,
      created,
      reactivated,
      failed,
      results,
    };
  }

  static async create(input: VaAllocationCreateInput) {
    const vaNumber = normalizeVaNumber(String(input.vaNumber ?? ''));
    if (!vaNumber) throw new Error('Nomor VA wajib diisi');
    if (!isValidVaNumber(vaNumber)) {
      throw new Error('Format VA tidak valid (hanya angka, panjang 6–30 digit)');
    }
    const nim = (input.nim ?? '').trim();
    const noPendaftar = (input.noPendaftar ?? '').trim();
    if (nim && noPendaftar) throw new Error('Isi salah satu saja: nim atau no_pendaftar');
    if (!nim && !noPendaftar) throw new Error('NIM atau No Pendaftar wajib diisi');

    let identity: IdentityRow;
    if (nim) {
      const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.nim, nim)).limit(1);
      if (!mhs) throw new Error(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
      const kategori = input.kategori ? assertKategori(input.kategori) : 'ukt';
      if (kategori !== 'ukt') throw new Error('Mapping NIM hanya dapat menggunakan kategori UKT');
      identity = { mahasiswaId: mhs.id, applicationId: null, kategori };
    } else {
      const [app] = await db
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.noPendaftar, noPendaftar))
        .limit(1);
      if (!app) throw new Error(`Pendaftaran dengan No Pendaftar ${noPendaftar} tidak ditemukan`);
      const kategori = input.kategori ? assertKategori(input.kategori) : 'pmb_pendaftaran';
      if (!kategori.startsWith('pmb')) {
        throw new Error('Mapping No Pendaftar hanya dapat menggunakan kategori PMB');
      }
      identity = { mahasiswaId: null, applicationId: app.id, kategori };
    }

    const [existingVa] = await db
      .select()
      .from(paymentVaAllocations)
      .where(eq(paymentVaAllocations.vaNumber, vaNumber))
      .limit(1);
    if (existingVa && existingVa.status === 'active') {
      throw new Error(`VA ${vaNumber} sudah terdaftar dan aktif`);
    }

    const activeIdentityCondition = identity.mahasiswaId
      ? and(
          eq(paymentVaAllocations.mahasiswaId, identity.mahasiswaId),
          eq(paymentVaAllocations.kategori, identity.kategori),
          eq(paymentVaAllocations.status, 'active'),
        )
      : and(
          eq(paymentVaAllocations.applicationId, identity.applicationId as number),
          eq(paymentVaAllocations.kategori, identity.kategori),
          eq(paymentVaAllocations.status, 'active'),
        );
    const [existingIdentity] = await db
      .select({ id: paymentVaAllocations.id })
      .from(paymentVaAllocations)
      .where(activeIdentityCondition)
      .limit(1);
    if (existingIdentity) {
      throw new Error('Identitas sudah memiliki alokasi VA aktif untuk kategori ini');
    }

    const activeMap = await VaAllocationService.resolveActiveRekeningMap();
    const rekeningId = await VaAllocationService.resolveRekeningId(identity.kategori, input.rekeningId, activeMap);

    if (existingVa) {
      const [updated] = await db
        .update(paymentVaAllocations)
        .set({
          mahasiswaId: identity.mahasiswaId,
          applicationId: identity.applicationId,
          kategori: identity.kategori,
          rekeningId,
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(paymentVaAllocations.id, existingVa.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(paymentVaAllocations)
      .values({
        vaNumber,
        mahasiswaId: identity.mahasiswaId,
        applicationId: identity.applicationId,
        kategori: identity.kategori,
        rekeningId,
        status: 'active',
      })
      .returning();
    return created;
  }

  static async list(filter: VaAllocationListFilter = {}) {
    const conditions = [];
    const status = filter.status ?? 'all';
    if (status !== 'all') {
      conditions.push(eq(paymentVaAllocations.status, status));
    }
    const kategori = filter.kategori ?? 'all';
    if (kategori !== 'all') {
      conditions.push(eq(paymentVaAllocations.kategori, kategori as PaymentKategori));
    }
    const search = filter.search?.trim();
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          sql`${paymentVaAllocations.vaNumber} ILIKE ${pattern}`,
          sql`${mahasiswa.nim} ILIKE ${pattern}`,
          sql`${mahasiswa.nama} ILIKE ${pattern}`,
          sql`${applications.noPendaftar} ILIKE ${pattern}`,
          sql`${applications.namaLengkap} ILIKE ${pattern}`,
        ),
      );
    }

    const query = db
      .select({
        id: paymentVaAllocations.id,
        vaNumber: paymentVaAllocations.vaNumber,
        mahasiswaId: paymentVaAllocations.mahasiswaId,
        applicationId: paymentVaAllocations.applicationId,
        kategori: paymentVaAllocations.kategori,
        rekeningId: paymentVaAllocations.rekeningId,
        status: paymentVaAllocations.status,
        createdAt: paymentVaAllocations.createdAt,
        updatedAt: paymentVaAllocations.updatedAt,
        nim: mahasiswa.nim,
        namaMahasiswa: mahasiswa.nama,
        noPendaftar: applications.noPendaftar,
        namaPendaftar: applications.namaLengkap,
        namaRekening: rekeningPembayaran.namaRekening,
      })
      .from(paymentVaAllocations)
      .leftJoin(mahasiswa, eq(paymentVaAllocations.mahasiswaId, mahasiswa.id))
      .leftJoin(applications, eq(paymentVaAllocations.applicationId, applications.id))
      .leftJoin(rekeningPembayaran, eq(paymentVaAllocations.rekeningId, rekeningPembayaran.id));

    if (conditions.length > 0) {
      return await query
        .where(and(...conditions))
        .orderBy(paymentVaAllocations.id)
        .limit(500);
    }
    return await query.orderBy(paymentVaAllocations.id).limit(500);
  }

  static async release(id: number) {
    const [existing] = await db.select().from(paymentVaAllocations).where(eq(paymentVaAllocations.id, id)).limit(1);
    if (!existing) throw new Error('Alokasi VA tidak ditemukan');
    if (existing.status === 'released') return existing;
    const [updated] = await db
      .update(paymentVaAllocations)
      .set({ status: 'released', updatedAt: new Date() })
      .where(eq(paymentVaAllocations.id, id))
      .returning();
    return updated;
  }

  static async findActiveByVaNumber(vaNumber: string) {
    const [row] = await db
      .select()
      .from(paymentVaAllocations)
      .where(and(eq(paymentVaAllocations.vaNumber, vaNumber), eq(paymentVaAllocations.status, 'active')))
      .limit(1);
    return row ?? null;
  }
}
