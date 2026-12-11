/**
 * Helper terpusat untuk identitas & siklus hidup periode akademik.
 *
 * Konvensi ID mengikuti seluruh sistem (`KhsService.hitungSemester`, impor
 * legacy, dll.): 5 karakter `YYYYT` di mana `YYYY` adalah **tahun awal** tahun
 * akademik dan `T` adalah term (1 = Ganjil, 2 = Genap).
 *
 * Contoh: `20261` = Ganjil 2026/2027, `20262` = Genap 2026/2027.
 *
 * Batas hari mengikuti zona waktu institusi (Asia/Makassar, UTC+8) agar
 * penentuan periode berjalan dan "periode sudah dimulai" tidak bergeser pada
 * 00:00–08:00 WITA di hari pertama semester.
 */

export type PeriodeTerm = 1 | 2;

/** Offset Asia/Makassar (WITA) terhadap UTC dalam milidetik. */
const INSTITUTION_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface PeriodeInfo {
  id: string;
  /** Tahun awal tahun akademik. */
  tahun: number;
  term: PeriodeTerm;
  semesterNama: 'GANJIL' | 'GENAP';
  /** Label tahun akademik, mis. `2026/2027`. */
  tahunAkademik: string;
}

export function parsePeriodeId(periodeId: string | null | undefined): PeriodeInfo | null {
  if (!periodeId) return null;
  const trimmed = periodeId.trim();
  if (!/^\d{5}$/.test(trimmed)) return null;
  const tahun = Number.parseInt(trimmed.slice(0, 4), 10);
  const termRaw = Number.parseInt(trimmed.slice(4, 5), 10);
  if (!Number.isFinite(tahun) || (termRaw !== 1 && termRaw !== 2)) return null;
  return {
    id: trimmed,
    tahun,
    term: termRaw,
    semesterNama: termRaw === 1 ? 'GANJIL' : 'GENAP',
    tahunAkademik: `${tahun}/${tahun + 1}`,
  };
}

/**
 * Tanggal mulai periode menurut kalender akademik (tanggal kalender murni,
 * dipakai untuk tampilan/audit):
 * - Ganjil (tahun T) mulai 1 September T.
 * - Genap (tahun T) mulai 1 Februari T+1.
 * Mengembalikan `null` bila ID tidak valid.
 */
export function getPeriodeStartDate(periodeId: string | null | undefined): Date | null {
  const info = parsePeriodeId(periodeId);
  if (!info) return null;
  return info.term === 1 ? new Date(Date.UTC(info.tahun, 8, 1)) : new Date(Date.UTC(info.tahun + 1, 1, 1));
}

/** Instan UTC saat periode benar-benar dimulai (00:00 WITA hari pertama). */
function getPeriodeStartInstant(periodeId: string | null | undefined): Date | null {
  const start = getPeriodeStartDate(periodeId);
  if (!start) return null;
  return new Date(start.getTime() - INSTITUTION_UTC_OFFSET_MS);
}

/** Tanggal selesai (eksklusif) periode: awal periode berikutnya. */
export function getPeriodeEndDate(periodeId: string | null | undefined): Date | null {
  const info = parsePeriodeId(periodeId);
  if (!info) return null;
  return info.term === 1 ? new Date(Date.UTC(info.tahun + 1, 1, 1)) : new Date(Date.UTC(info.tahun + 1, 8, 1));
}

/** Apakah periode sudah dimulai pada `now` (default sekarang)? */
export function isPeriodeStarted(periodeId: string | null | undefined, now: Date = new Date()): boolean {
  const start = getPeriodeStartInstant(periodeId);
  if (!start) return false;
  return now.getTime() >= start.getTime();
}

/** ID periode yang sedang berjalan pada `now` (kalender WITA). */
export function getCurrentPeriodeId(now: Date = new Date()): string | null {
  const local = new Date(now.getTime() + INSTITUTION_UTC_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth(); // 0-based
  // Ganjil: Sep (8) – Jan berikutnya. Genap: Feb (1) – Agu (7).
  if (month >= 8) return `${year}1`;
  if (month === 0) return `${year - 1}1`;
  return `${year - 1}2`;
}

/** Nama periode kanonik, mis. `Ganjil 2026/2027`. */
export function formatPeriodeName(periodeId: string | null | undefined): string | null {
  const info = parsePeriodeId(periodeId);
  if (!info) return null;
  const term = info.term === 1 ? 'Ganjil' : 'Genap';
  return `${term} ${info.tahunAkademik}`;
}
