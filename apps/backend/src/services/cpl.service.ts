import { and, eq, inArray } from 'drizzle-orm';
import { cpl, cplBaku, programStudi } from '../models/schema';
import { db } from '../utils/db';
import { KODE_PREFIX, nextSequenceCode } from '../utils/kode-otomatis';

export interface CreateCplDto {
  programStudiId: number;
  kode: string;
  deskripsi: string;
  urutan?: number;
  aspek?: CplAspek;
  sumber?: 'sn_dikti' | 'prodi';
  cplBakuId?: number | null;
}

export type CplAspek = 'sikap' | 'pengetahuan' | 'keterampilan_umum' | 'keterampilan_khusus';

export const CPL_ASPEK_VALUES: CplAspek[] = ['sikap', 'pengetahuan', 'keterampilan_umum', 'keterampilan_khusus'];

export function isValidCplAspek(value: unknown): value is CplAspek {
  return typeof value === 'string' && (CPL_ASPEK_VALUES as string[]).includes(value);
}

/** Aspek yang bersumber dari ketentuan nasional SN-DIKTI; sisanya dirumuskan prodi. */
export function deriveSumber(aspek: CplAspek): 'sn_dikti' | 'prodi' {
  return aspek === 'sikap' || aspek === 'keterampilan_umum' ? 'sn_dikti' : 'prodi';
}

export interface ImportCplItem {
  kodeProdi?: string;
  kode: string;
  deskripsi: string;
  aspek?: string;
}

export interface ImportCplResult {
  success: number;
  failed: number;
  errors: { row: number; kode: string; error: string }[];
}

export class CplService {
  static async getAll(prodiId?: number) {
    if (prodiId) {
      return db.query.cpl.findMany({
        where: eq(cpl.programStudiId, prodiId),
        with: {
          programStudi: true,
          profilLulusanMappings: { with: { profilLulusan: true } },
        },
        orderBy: (c, { asc }) => [asc(c.urutan)],
      });
    }
    return db.query.cpl.findMany({
      with: {
        programStudi: true,
        profilLulusanMappings: { with: { profilLulusan: true } },
      },
      orderBy: (c, { asc }) => [asc(c.urutan)],
    });
  }

  static async getById(id: number) {
    return db.query.cpl.findFirst({
      where: eq(cpl.id, id),
      with: {
        programStudi: true,
        profilLulusanMappings: {
          with: { profilLulusan: true },
        },
        cpmkMappings: {
          with: {
            cpmk: {
              with: { mataKuliah: true },
            },
          },
        },
      },
    });
  }

  static async create(data: CreateCplDto) {
    const aspek: CplAspek = data.aspek && isValidCplAspek(data.aspek) ? data.aspek : 'pengetahuan';
    let cplBakuId = data.cplBakuId ?? null;
    let sumber: 'sn_dikti' | 'prodi' = deriveSumber(aspek);
    let kode = data.kode;
    let deskripsi = data.deskripsi;

    if (cplBakuId) {
      if (aspek !== 'sikap' && aspek !== 'keterampilan_umum') {
        throw new Error('Butir baku nasional hanya berlaku untuk aspek sikap atau keterampilan umum');
      }
      const baku = await db.query.cplBaku.findFirst({ where: eq(cplBaku.id, cplBakuId) });
      if (!baku) throw new Error('Butir baku tidak ditemukan');
      if (baku.aspek !== aspek) throw new Error('Aspek CPL tidak sesuai dengan aspek butir baku');
      sumber = 'sn_dikti';
      kode = baku.kode;
      deskripsi = baku.deskripsi;
    } else if (data.sumber === 'prodi' && (aspek === 'sikap' || aspek === 'keterampilan_umum')) {
      // kekhasan prodi tetap beraspek nasional
      sumber = 'sn_dikti';
    }

    if (!kode?.trim()) {
      const existing = await db.select({ kode: cpl.kode }).from(cpl).where(eq(cpl.programStudiId, data.programStudiId));
      kode = nextSequenceCode(
        existing.map((e) => e.kode),
        KODE_PREFIX.cpl,
      );
    }

    const [newData] = await db
      .insert(cpl)
      .values({ programStudiId: data.programStudiId, kode, deskripsi, urutan: data.urutan, aspek, sumber, cplBakuId })
      .returning();
    return newData;
  }

  static async update(id: number, data: Partial<CreateCplDto>) {
    const existing = await db.query.cpl.findFirst({ where: eq(cpl.id, id) });
    if (!existing) return null;

    const aspek: CplAspek = data.aspek && isValidCplAspek(data.aspek) ? data.aspek : existing.aspek;
    const updateData: Partial<typeof cpl.$inferInsert> = {};
    if (data.kode !== undefined) updateData.kode = data.kode;
    if (data.deskripsi !== undefined) updateData.deskripsi = data.deskripsi;
    if (data.urutan !== undefined) updateData.urutan = data.urutan;
    updateData.aspek = aspek;
    updateData.sumber = deriveSumber(aspek);

    if (data.cplBakuId !== undefined) {
      if (data.cplBakuId) {
        if (aspek !== 'sikap' && aspek !== 'keterampilan_umum') {
          throw new Error('Butir baku nasional hanya berlaku untuk aspek sikap atau keterampilan umum');
        }
        const baku = await db.query.cplBaku.findFirst({ where: eq(cplBaku.id, data.cplBakuId) });
        if (!baku) throw new Error('Butir baku tidak ditemukan');
        if (baku.aspek !== aspek) throw new Error('Aspek CPL tidak sesuai dengan aspek butir baku');
        updateData.cplBakuId = baku.id;
        updateData.kode = baku.kode;
        updateData.deskripsi = baku.deskripsi;
      } else {
        updateData.cplBakuId = null;
      }
    } else if (existing.cplBakuId && aspek !== 'sikap' && aspek !== 'keterampilan_umum') {
      updateData.cplBakuId = null;
    }

    const [updated] = await db.update(cpl).set(updateData).where(eq(cpl.id, id)).returning();
    return updated || null;
  }

  static async getBakuList(aspek?: string, jenjang?: string) {
    const conditions = [];
    if (aspek) conditions.push(eq(cplBaku.aspek, aspek as CplAspek));
    if (jenjang) conditions.push(eq(cplBaku.jenjang, jenjang));
    return db.query.cplBaku.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      orderBy: (b, { asc }) => [asc(b.urutan), asc(b.id)],
    });
  }

  static async delete(id: number) {
    const [deleted] = await db.delete(cpl).where(eq(cpl.id, id)).returning();
    return deleted || null;
  }

  static async import(programStudiId: number | undefined, items: ImportCplItem[]): Promise<ImportCplResult> {
    const result: ImportCplResult = { success: 0, failed: 0, errors: [] };

    const uniqueKodes = [...new Set(items.map((item) => item.kodeProdi).filter((k): k is string => !!k))];
    let kodeToId = new Map<string, number>();
    if (uniqueKodes.length > 0) {
      const prodis = await db
        .select({ id: programStudi.id, kode: programStudi.kode })
        .from(programStudi)
        .where(inArray(programStudi.kode, uniqueKodes));
      kodeToId = new Map(prodis.map((p) => [p.kode, p.id]));
    }

    if (programStudiId && !kodeToId.has(programStudiId.toString())) {
      kodeToId.set(programStudiId.toString(), programStudiId);
    }

    const uniqueCplKodes = [...new Set(items.map((i) => i.kode?.trim()).filter((k): k is string => !!k))];
    const prodiIds = Array.from(kodeToId.values());
    let existingKeySet = new Set<string>();
    if (uniqueCplKodes.length > 0 && prodiIds.length > 0) {
      const existingCpls = await db
        .select({ programStudiId: cpl.programStudiId, kode: cpl.kode })
        .from(cpl)
        .where(and(inArray(cpl.programStudiId, prodiIds), inArray(cpl.kode, uniqueCplKodes)));
      existingKeySet = new Set(existingCpls.map((c) => `${c.programStudiId}:${c.kode}`));
    }

    const validItems: {
      kode: string;
      deskripsi: string;
      urutan: number;
      resolvedProdiId: number;
      aspek: CplAspek;
      sumber: 'sn_dikti' | 'prodi';
    }[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const urutan = i + 1;
      const kode = item.kode?.trim();
      const deskripsi = item.deskripsi?.trim();

      let resolvedProdiId: number | undefined;
      if (item.kodeProdi) {
        const found = kodeToId.get(item.kodeProdi);
        if (!found) {
          result.failed++;
          result.errors.push({
            row: urutan,
            kode: kode || '',
            error: `Program studi dengan kode '${item.kodeProdi}' tidak ditemukan`,
          });
          continue;
        }
        resolvedProdiId = found;
      } else if (programStudiId) {
        resolvedProdiId = programStudiId;
      } else {
        result.failed++;
        result.errors.push({ row: urutan, kode: kode || '', error: 'kode_prodi wajib diisi' });
        continue;
      }

      if (!kode || !deskripsi) {
        result.failed++;
        result.errors.push({ row: urutan, kode: kode || '', error: 'Kode dan deskripsi wajib diisi' });
        continue;
      }

      if (kode.length > 20) {
        result.failed++;
        result.errors.push({ row: urutan, kode, error: 'Kode maksimal 20 karakter' });
        continue;
      }

      if (existingKeySet.has(`${resolvedProdiId}:${kode}`)) {
        result.failed++;
        result.errors.push({ row: urutan, kode, error: 'Kode sudah ada' });
        continue;
      }

      const rawAspek = item.aspek?.trim().toLowerCase() || 'pengetahuan';
      if (!isValidCplAspek(rawAspek)) {
        result.failed++;
        result.errors.push({
          row: urutan,
          kode,
          error: `Aspek '${item.aspek}' tidak valid (gunakan sikap/pengetahuan/keterampilan_umum/keterampilan_khusus)`,
        });
        continue;
      }

      validItems.push({
        kode,
        deskripsi,
        urutan,
        resolvedProdiId,
        aspek: rawAspek,
        sumber: deriveSumber(rawAspek),
      });
    }

    for (const item of validItems) {
      try {
        await db.insert(cpl).values({
          programStudiId: item.resolvedProdiId,
          kode: item.kode,
          deskripsi: item.deskripsi,
          urutan: item.urutan,
          aspek: item.aspek,
          sumber: item.sumber,
        });
        result.success++;
      } catch (err: unknown) {
        result.failed++;
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan data ke database';
        result.errors.push({ row: 0, kode: item.kode, error: msg });
      }
    }

    return result;
  }

  static getTemplateCsv(): string {
    return 'kode_prodi,kode,deskripsi,aspek\nTI,CPL-01,Mampu menerapkan konsep dasar pemrograman,pengetahuan\nTI,CPL-02,Mampu menganalisis kebutuhan sistem,keterampilan_khusus\nTK,CPL-03,Mampu merancang solusi teknologi informasi,keterampilan_umum';
  }
}
