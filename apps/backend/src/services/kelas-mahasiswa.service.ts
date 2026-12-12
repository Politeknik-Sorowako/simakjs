import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { kelasMahasiswa, kelasMahasiswaAnggota, mahasiswa, periodeAkademik } from '../models/schema';
import { db } from '../utils/db';
import {
  formatKelasLabel,
  isValidHuruf,
  isValidTingkat,
  normalizeSpesialisasi,
  spesialisasiKey,
} from '../utils/kelas-label';

export interface KelasMahasiswaRow {
  id: number;
  periodeId: string;
  programStudiId: number;
  tingkat: number;
  huruf: string;
  spesialisasi: string;
  label: string;
  isActive: boolean;
  jumlahAnggota: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface KelasMahasiswaAnggotaRow {
  id: number;
  kelasMahasiswaId: number;
  mahasiswaId: number;
  nim: string;
  nama: string;
  angkatan: string | null;
}

export interface KelasMahasiswaImportResult {
  success: number;
  skipped: number;
  failed: number;
  errors: { row: number; pesan: string }[];
}

export interface KelasMahasiswaDefinisiInput {
  tingkat: number | string;
  huruf: string;
  spesialisasi?: string | null;
}

export interface KelasMahasiswaAnggotaInput {
  nim: string;
  tingkat: number | string;
  huruf: string;
  spesialisasi?: string | null;
}

export interface CopyKelasOptions {
  sourcePeriodeId: string;
  targetPeriodeId: string;
  programStudiId: number;
  /** Naikkan tingkat (mis. +1 saat mahasiswa naik tingkat). Default 0. */
  tingkatOffset?: number;
  includeAnggota?: boolean;
  /** `merge` = lewati yang sudah ada; `replace` = timpa anggota target. */
  mode?: 'merge' | 'replace';
}

interface NormalizedKelas {
  tingkat: number;
  huruf: string;
  spesialisasi: string;
  spesialisasiKey: string;
}

function normalizeKelasInput(input: KelasMahasiswaDefinisiInput): NormalizedKelas {
  const tingkat = typeof input.tingkat === 'string' ? Number.parseInt(input.tingkat.trim(), 10) : input.tingkat;
  if (!isValidTingkat(tingkat)) {
    throw new Error('Tingkat kelas harus bilangan bulat 1 sampai 8.');
  }
  const huruf = String(input.huruf ?? '')
    .trim()
    .toUpperCase();
  if (!isValidHuruf(huruf)) {
    throw new Error('Huruf kelas harus satu karakter A sampai Z.');
  }
  const spesialisasi = normalizeSpesialisasi(input.spesialisasi);
  if (spesialisasi.length > 100) {
    throw new Error('Spesialisasi maksimal 100 karakter.');
  }
  return { tingkat, huruf, spesialisasi, spesialisasiKey: spesialisasiKey(spesialisasi) };
}

export class KelasMahasiswaService {
  static async assertPeriodeExists(periodeId: string): Promise<void> {
    const [row] = await db
      .select({ id: periodeAkademik.id })
      .from(periodeAkademik)
      .where(eq(periodeAkademik.id, periodeId))
      .limit(1);
    if (!row) throw new Error(`Periode akademik "${periodeId}" tidak ditemukan.`);
  }

  static async getAll(params: {
    periodeId: string;
    programStudiId: number;
    search?: string;
    includeInactive?: boolean;
  }): Promise<KelasMahasiswaRow[]> {
    const conditions = [
      eq(kelasMahasiswa.periodeId, params.periodeId),
      eq(kelasMahasiswa.programStudiId, params.programStudiId),
    ];
    if (!params.includeInactive) conditions.push(eq(kelasMahasiswa.isActive, true));

    const rows = await db
      .select()
      .from(kelasMahasiswa)
      .where(and(...conditions))
      .orderBy(asc(kelasMahasiswa.tingkat), asc(kelasMahasiswa.huruf), asc(kelasMahasiswa.spesialisasi));

    // Hitung anggota hanya untuk kelas yang benar-benar dikembalikan agar
    // agregat tidak menyapu seluruh periode (termasuk prodi lain).
    const kelasIds = rows.map((row) => row.id);
    const counts =
      kelasIds.length > 0
        ? await db
            .select({ kelasMahasiswaId: kelasMahasiswaAnggota.kelasMahasiswaId, jumlah: count() })
            .from(kelasMahasiswaAnggota)
            .where(inArray(kelasMahasiswaAnggota.kelasMahasiswaId, kelasIds))
            .groupBy(kelasMahasiswaAnggota.kelasMahasiswaId)
        : [];
    const countMap = new Map(counts.map((c) => [c.kelasMahasiswaId, Number(c.jumlah)]));

    const search = params.search?.trim().toLocaleLowerCase('id-ID');
    return rows
      .map((row) => ({
        ...row,
        label: formatKelasLabel(row.tingkat, row.huruf, row.spesialisasi),
        jumlahAnggota: countMap.get(row.id) ?? 0,
      }))
      .filter((row) => {
        if (!search) return true;
        return row.label.toLocaleLowerCase('id-ID').includes(search);
      });
  }

  /** Baris minimal (id + kepemilikan) untuk penegakan scope prodi di controller. */
  static async getById(id: number): Promise<{ id: number; periodeId: string; programStudiId: number } | null> {
    if (!Number.isInteger(id) || id <= 0) return null;
    const [row] = await db
      .select({
        id: kelasMahasiswa.id,
        periodeId: kelasMahasiswa.periodeId,
        programStudiId: kelasMahasiswa.programStudiId,
      })
      .from(kelasMahasiswa)
      .where(eq(kelasMahasiswa.id, id))
      .limit(1);
    return row ?? null;
  }

  static async getAnggota(kelasMahasiswaId: number): Promise<KelasMahasiswaAnggotaRow[]> {
    return await db
      .select({
        id: kelasMahasiswaAnggota.id,
        kelasMahasiswaId: kelasMahasiswaAnggota.kelasMahasiswaId,
        mahasiswaId: kelasMahasiswaAnggota.mahasiswaId,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        angkatan: mahasiswa.angkatan,
      })
      .from(kelasMahasiswaAnggota)
      .innerJoin(mahasiswa, eq(kelasMahasiswaAnggota.mahasiswaId, mahasiswa.id))
      .where(eq(kelasMahasiswaAnggota.kelasMahasiswaId, kelasMahasiswaId))
      .orderBy(asc(mahasiswa.nim));
  }

  /**
   * Baris keanggotaan + prodi kelasnya. Dipakai otorisasi `removeAnggota`:
   * kepemilikan baris ditentukan prodi kelas, bukan prodi mahasiswa saat ini
   * (mahasiswa bisa sudah pindah prodi).
   */
  static async findAnggota(
    periodeId: string,
    mahasiswaId: number,
  ): Promise<{ id: number; kelasMahasiswaId: number; programStudiId: number } | null> {
    if (!Number.isInteger(mahasiswaId) || mahasiswaId <= 0) return null;
    const [row] = await db
      .select({
        id: kelasMahasiswaAnggota.id,
        kelasMahasiswaId: kelasMahasiswaAnggota.kelasMahasiswaId,
        programStudiId: kelasMahasiswa.programStudiId,
      })
      .from(kelasMahasiswaAnggota)
      .innerJoin(kelasMahasiswa, eq(kelasMahasiswaAnggota.kelasMahasiswaId, kelasMahasiswa.id))
      .where(and(eq(kelasMahasiswaAnggota.periodeId, periodeId), eq(kelasMahasiswaAnggota.mahasiswaId, mahasiswaId)))
      .limit(1);
    return row ?? null;
  }

  static async create(data: {
    periodeId: string;
    programStudiId: number;
    tingkat: number | string;
    huruf: string;
    spesialisasi?: string | null;
  }): Promise<KelasMahasiswaRow> {
    await this.assertPeriodeExists(data.periodeId);
    const normalized = normalizeKelasInput(data);

    const existing = await this.findByKey(data.periodeId, data.programStudiId, normalized);
    if (existing)
      throw new Error('Kelas dengan tingkat, huruf, dan spesialisasi yang sama sudah ada pada periode ini.');

    const [inserted] = await db
      .insert(kelasMahasiswa)
      .values({
        periodeId: data.periodeId,
        programStudiId: data.programStudiId,
        ...normalized,
      })
      .returning();

    return {
      ...inserted,
      label: formatKelasLabel(inserted.tingkat, inserted.huruf, inserted.spesialisasi),
      jumlahAnggota: 0,
    };
  }

  static async update(
    id: number,
    data: {
      tingkat?: number | string;
      huruf?: string;
      spesialisasi?: string | null;
      isActive?: boolean;
    },
  ): Promise<KelasMahasiswaRow> {
    const [current] = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.id, id)).limit(1);
    if (!current) throw new Error('Kelas mahasiswa tidak ditemukan.');

    const normalized = normalizeKelasInput({
      tingkat: data.tingkat ?? current.tingkat,
      huruf: data.huruf ?? current.huruf,
      spesialisasi: data.spesialisasi !== undefined ? data.spesialisasi : current.spesialisasi,
    });

    const existing = await this.findByKey(current.periodeId, current.programStudiId, normalized);
    if (existing && existing.id !== id) {
      throw new Error('Kelas dengan tingkat, huruf, dan spesialisasi yang sama sudah ada pada periode ini.');
    }

    const [updated] = await db
      .update(kelasMahasiswa)
      .set({
        ...normalized,
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        updatedAt: new Date(),
      })
      .where(eq(kelasMahasiswa.id, id))
      .returning();

    const [countRow] = await db
      .select({ jumlah: count() })
      .from(kelasMahasiswaAnggota)
      .where(eq(kelasMahasiswaAnggota.kelasMahasiswaId, id));

    return {
      ...updated,
      label: formatKelasLabel(updated.tingkat, updated.huruf, updated.spesialisasi),
      jumlahAnggota: Number(countRow?.jumlah ?? 0),
    };
  }

  /**
   * Hapus permanen bila belum punya anggota; jika sudah punya anggota, kelas
   * dinonaktifkan agar data keanggotaan historis tidak hilang.
   */
  static async delete(id: number): Promise<{ deleted: boolean; deactivated: boolean }> {
    const [countRow] = await db
      .select({ jumlah: count() })
      .from(kelasMahasiswaAnggota)
      .where(eq(kelasMahasiswaAnggota.kelasMahasiswaId, id));
    if (Number(countRow?.jumlah ?? 0) > 0) {
      await db.update(kelasMahasiswa).set({ isActive: false, updatedAt: new Date() }).where(eq(kelasMahasiswa.id, id));
      return { deleted: false, deactivated: true };
    }
    await db.delete(kelasMahasiswa).where(eq(kelasMahasiswa.id, id));
    return { deleted: true, deactivated: false };
  }

  static async importDefinisi(
    periodeId: string,
    programStudiId: number,
    items: KelasMahasiswaDefinisiInput[],
  ): Promise<KelasMahasiswaImportResult> {
    await this.assertPeriodeExists(periodeId);
    const result: KelasMahasiswaImportResult = { success: 0, skipped: 0, failed: 0, errors: [] };
    if (!Array.isArray(items) || items.length === 0) return result;

    const existingRows = await db
      .select()
      .from(kelasMahasiswa)
      .where(and(eq(kelasMahasiswa.periodeId, periodeId), eq(kelasMahasiswa.programStudiId, programStudiId)));
    const existingKeys = new Set(existingRows.map((row) => this.keyOf(row)));

    for (let i = 0; i < items.length; i++) {
      const rowNum = i + 1;
      try {
        const normalized = normalizeKelasInput(items[i]);
        const key = `${normalized.tingkat}:${normalized.huruf}:${normalized.spesialisasiKey}`;
        if (existingKeys.has(key)) {
          result.skipped++;
          continue;
        }
        await db.insert(kelasMahasiswa).values({
          periodeId,
          programStudiId,
          ...normalized,
        });
        existingKeys.add(key);
        result.success++;
      } catch (err: unknown) {
        result.failed++;
        result.errors.push({ row: rowNum, pesan: err instanceof Error ? err.message : 'Gagal menyimpan kelas.' });
      }
    }
    return result;
  }

  static async importAnggota(
    periodeId: string,
    programStudiId: number,
    items: KelasMahasiswaAnggotaInput[],
  ): Promise<KelasMahasiswaImportResult> {
    await this.assertPeriodeExists(periodeId);
    const result: KelasMahasiswaImportResult = { success: 0, skipped: 0, failed: 0, errors: [] };
    if (!Array.isArray(items) || items.length === 0) return result;

    const nims = [...new Set(items.map((item) => String(item.nim ?? '').trim()).filter(Boolean))];
    const mhsRows: Array<{ id: number; nim: string; programStudiId: number | null }> = [];
    for (let i = 0; i < nims.length; i += 1000) {
      const found = await db
        .select({ id: mahasiswa.id, nim: mahasiswa.nim, programStudiId: mahasiswa.programStudiId })
        .from(mahasiswa)
        .where(inArray(mahasiswa.nim, nims.slice(i, i + 1000)));
      mhsRows.push(...found);
    }
    const mhsByNim = new Map(mhsRows.map((m) => [m.nim, m]));

    const classRows = await db
      .select()
      .from(kelasMahasiswa)
      .where(
        and(
          eq(kelasMahasiswa.periodeId, periodeId),
          eq(kelasMahasiswa.programStudiId, programStudiId),
          eq(kelasMahasiswa.isActive, true),
        ),
      );

    interface ValidAnggota {
      row: number;
      mahasiswaId: number;
      targetKelasId: number;
    }

    // 1. Validasi per baris. NIM duplikat: entri terakhir menang, sama seperti
    // impor lain. Insert ditunda agar bisa di-batch.
    const perMahasiswa = new Map<number, ValidAnggota>();
    for (let i = 0; i < items.length; i++) {
      const rowNum = i + 1;
      const item = items[i];
      const nim = String(item.nim ?? '').trim();
      if (!nim) {
        result.failed++;
        result.errors.push({ row: rowNum, pesan: 'NIM wajib diisi.' });
        continue;
      }
      const mhs = mhsByNim.get(nim);
      if (!mhs) {
        result.failed++;
        result.errors.push({ row: rowNum, pesan: `Mahasiswa dengan NIM "${nim}" tidak ditemukan.` });
        continue;
      }
      if (mhs.programStudiId !== programStudiId) {
        result.failed++;
        result.errors.push({ row: rowNum, pesan: `Mahasiswa "${nim}" bukan anggota program studi ini.` });
        continue;
      }

      try {
        const normalized = normalizeKelasInput(item);
        const candidates = classRows.filter(
          (row) =>
            row.tingkat === normalized.tingkat &&
            row.huruf === normalized.huruf &&
            (normalized.spesialisasiKey ? row.spesialisasiKey === normalized.spesialisasiKey : true),
        );

        if (candidates.length === 0) {
          result.failed++;
          result.errors.push({
            row: rowNum,
            pesan: `Kelas ${normalized.tingkat}${normalized.huruf}${normalized.spesialisasi ? ` · ${normalized.spesialisasi}` : ''} belum didefinisikan pada periode ini.`,
          });
          continue;
        }
        if (candidates.length > 1) {
          result.failed++;
          result.errors.push({
            row: rowNum,
            pesan: `Kelas ${normalized.tingkat}${normalized.huruf} ambigu (${candidates.length} spesialisasi). Isi kolom spesialisasi.`,
          });
          continue;
        }

        if (perMahasiswa.has(mhs.id)) result.skipped++;
        perMahasiswa.set(mhs.id, { row: rowNum, mahasiswaId: mhs.id, targetKelasId: candidates[0].id });
      } catch (err: unknown) {
        result.failed++;
        result.errors.push({ row: rowNum, pesan: err instanceof Error ? err.message : 'Gagal menyimpan anggota.' });
      }
    }

    // 2. Insert batch per kelas (chunk 500) agar cohort besar tidak memicu
    // timeout reverse proxy. Kegagalan satu chunk dilaporkan per baris.
    const perKelas = new Map<number, ValidAnggota[]>();
    for (const entry of perMahasiswa.values()) {
      const list = perKelas.get(entry.targetKelasId) ?? [];
      list.push(entry);
      perKelas.set(entry.targetKelasId, list);
    }

    for (const [targetKelasId, entries] of perKelas) {
      for (let i = 0; i < entries.length; i += 500) {
        const chunk = entries.slice(i, i + 500);
        try {
          await db
            .insert(kelasMahasiswaAnggota)
            .values(
              chunk.map((entry) => ({
                kelasMahasiswaId: targetKelasId,
                mahasiswaId: entry.mahasiswaId,
                periodeId,
              })),
            )
            .onConflictDoUpdate({
              target: [kelasMahasiswaAnggota.periodeId, kelasMahasiswaAnggota.mahasiswaId],
              set: { kelasMahasiswaId: targetKelasId },
            });
          result.success += chunk.length;
        } catch (err: unknown) {
          result.failed += chunk.length;
          const pesan = err instanceof Error ? err.message : 'Gagal menyimpan anggota.';
          for (const entry of chunk) result.errors.push({ row: entry.row, pesan });
        }
      }
    }
    return result;
  }

  static async copyFromPeriode(options: CopyKelasOptions): Promise<{
    kelasDibuat: number;
    kelasDilewati: number;
    anggotaDibuat: number;
    anggotaDilewati: number;
  }> {
    const { sourcePeriodeId, targetPeriodeId, programStudiId } = options;
    const tingkatOffset = options.tingkatOffset ?? 0;
    const includeAnggota = options.includeAnggota ?? true;
    const mode = options.mode ?? 'merge';

    if (sourcePeriodeId === targetPeriodeId) {
      throw new Error('Periode sumber dan target tidak boleh sama.');
    }
    await this.assertPeriodeExists(targetPeriodeId);
    await this.assertPeriodeExists(sourcePeriodeId);

    const sourceKelas = await db
      .select()
      .from(kelasMahasiswa)
      .where(
        and(
          eq(kelasMahasiswa.periodeId, sourcePeriodeId),
          eq(kelasMahasiswa.programStudiId, programStudiId),
          eq(kelasMahasiswa.isActive, true),
        ),
      );
    if (sourceKelas.length === 0) {
      throw new Error('Tidak ada kelas pada periode sumber untuk program studi ini.');
    }

    const targetKelas = await db
      .select()
      .from(kelasMahasiswa)
      .where(and(eq(kelasMahasiswa.periodeId, targetPeriodeId), eq(kelasMahasiswa.programStudiId, programStudiId)));
    const targetByKey = new Map(targetKelas.map((row) => [this.keyOf(row), row]));

    let kelasDibuat = 0;
    let kelasDilewati = 0;
    const sourceToTarget = new Map<number, number>();

    for (const source of sourceKelas) {
      const targetTingkat = source.tingkat + tingkatOffset;
      if (!isValidTingkat(targetTingkat)) {
        kelasDilewati++;
        continue;
      }
      const key = `${targetTingkat}:${source.huruf}:${source.spesialisasiKey}`;
      const existing = targetByKey.get(key);
      if (existing) {
        // Kelas target bisa sudah ada dalam status nonaktif (mis. pernah
        // dihapus saat masih punya anggota). Aktifkan kembali agar anggota hasil
        // salin tidak tersembunyi dari UI sekaligus tetap ada di periode target.
        if (!existing.isActive) {
          await db
            .update(kelasMahasiswa)
            .set({ isActive: true, updatedAt: new Date() })
            .where(eq(kelasMahasiswa.id, existing.id));
          existing.isActive = true;
          kelasDibuat++;
        } else {
          kelasDilewati++;
        }
        sourceToTarget.set(source.id, existing.id);
        continue;
      }
      const [inserted] = await db
        .insert(kelasMahasiswa)
        .values({
          periodeId: targetPeriodeId,
          programStudiId,
          tingkat: targetTingkat,
          huruf: source.huruf,
          spesialisasi: source.spesialisasi,
          spesialisasiKey: source.spesialisasiKey,
        })
        .returning();
      targetByKey.set(key, inserted);
      sourceToTarget.set(source.id, inserted.id);
      kelasDibuat++;
    }

    let anggotaDibuat = 0;
    let anggotaDilewati = 0;

    if (includeAnggota) {
      if (mode === 'replace') {
        const targetIds = [...sourceToTarget.values()];
        if (targetIds.length > 0) {
          await db
            .delete(kelasMahasiswaAnggota)
            .where(
              and(
                eq(kelasMahasiswaAnggota.periodeId, targetPeriodeId),
                inArray(kelasMahasiswaAnggota.kelasMahasiswaId, targetIds),
              ),
            );
        }
      }

      const sourceIds = [...sourceToTarget.keys()];
      const sourceAnggota =
        sourceIds.length > 0
          ? await db
              .select()
              .from(kelasMahasiswaAnggota)
              .where(
                and(
                  eq(kelasMahasiswaAnggota.periodeId, sourcePeriodeId),
                  inArray(kelasMahasiswaAnggota.kelasMahasiswaId, sourceIds),
                ),
              )
          : [];

      if (sourceAnggota.length > 0) {
        const insertValues = sourceAnggota
          .map((row) => {
            const targetId = sourceToTarget.get(row.kelasMahasiswaId);
            if (!targetId) return null;
            return { kelasMahasiswaId: targetId, mahasiswaId: row.mahasiswaId, periodeId: targetPeriodeId };
          })
          .filter((v): v is { kelasMahasiswaId: number; mahasiswaId: number; periodeId: string } => v !== null);

        if (insertValues.length > 0) {
          const inserted = await db
            .insert(kelasMahasiswaAnggota)
            .values(insertValues)
            .onConflictDoNothing({
              target: [kelasMahasiswaAnggota.periodeId, kelasMahasiswaAnggota.mahasiswaId],
            })
            .returning({ id: kelasMahasiswaAnggota.id });
          anggotaDibuat = inserted.length;
          anggotaDilewati = insertValues.length - inserted.length;
        }
      }
    }

    return { kelasDibuat, kelasDilewati, anggotaDibuat, anggotaDilewati };
  }

  /**
   * Peta `mahasiswaId → label kelas` untuk periode tertentu. Dipakai laporan
   * agar kolom Kelas berasal dari referensi kelas mahasiswa, bukan dari
   * `kelas_kuliah.nama_kelas`.
   */
  static async getLabelMap(periodeId: string, mahasiswaIds: number[]): Promise<Map<number, string>> {
    if (mahasiswaIds.length === 0) return new Map();
    const rows = await db
      .select({
        mahasiswaId: kelasMahasiswaAnggota.mahasiswaId,
        tingkat: kelasMahasiswa.tingkat,
        huruf: kelasMahasiswa.huruf,
        spesialisasi: kelasMahasiswa.spesialisasi,
      })
      .from(kelasMahasiswaAnggota)
      .innerJoin(kelasMahasiswa, eq(kelasMahasiswaAnggota.kelasMahasiswaId, kelasMahasiswa.id))
      .where(
        and(eq(kelasMahasiswaAnggota.periodeId, periodeId), inArray(kelasMahasiswaAnggota.mahasiswaId, mahasiswaIds)),
      );
    return new Map(rows.map((row) => [row.mahasiswaId, formatKelasLabel(row.tingkat, row.huruf, row.spesialisasi)]));
  }

  private static keyOf(row: { tingkat: number; huruf: string; spesialisasiKey: string }): string {
    return `${row.tingkat}:${row.huruf}:${row.spesialisasiKey}`;
  }

  private static async findByKey(
    periodeId: string,
    programStudiId: number,
    normalized: NormalizedKelas,
  ): Promise<{ id: number } | null> {
    const [row] = await db
      .select({ id: kelasMahasiswa.id })
      .from(kelasMahasiswa)
      .where(
        and(
          eq(kelasMahasiswa.periodeId, periodeId),
          eq(kelasMahasiswa.programStudiId, programStudiId),
          eq(kelasMahasiswa.tingkat, normalized.tingkat),
          eq(kelasMahasiswa.huruf, normalized.huruf),
          eq(kelasMahasiswa.spesialisasiKey, normalized.spesialisasiKey),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** Template CSV impor definisi kelas (untuk tombol unduh). */
  static getTemplateCsv(): string {
    return 'tingkat,huruf,spesialisasi\n1,A,\n1,B,\n1,A,Pengelasan\n2,A,\n';
  }

  /** Template CSV impor anggota kelas. */
  static getTemplateAnggotaCsv(): string {
    return 'nim,tingkat,huruf,spesialisasi\n22030001,1,A,\n22030002,1,B,\n';
  }

  /** Hapus anggota tertentu (dipindahkan/dikeluarkan). */
  static async removeAnggota(periodeId: string, mahasiswaId: number): Promise<void> {
    await db
      .delete(kelasMahasiswaAnggota)
      .where(and(eq(kelasMahasiswaAnggota.periodeId, periodeId), eq(kelasMahasiswaAnggota.mahasiswaId, mahasiswaId)));
  }
}
