/**
 * Helper periode akademik untuk frontend.
 *
 * Harus tetap sinkron dengan `apps/backend/src/utils/periode-akademik.ts`:
 * ID 5 karakter `YYYYT` dengan `YYYY` = tahun awal tahun akademik
 * (`20262` = Genap 2026/2027). Batas hari mengikuti Asia/Makassar (UTC+8).
 */

/** Offset Asia/Makassar (WITA) terhadap UTC dalam milidetik. */
const INSTITUTION_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface PeriodeInfoFrontend {
  id: string;
  tahun: number;
  term: 1 | 2;
  semesterNama: 'GANJIL' | 'GENAP';
  tahunAkademik: string;
}

export function parsePeriodeId(periodeId: string | null | undefined): PeriodeInfoFrontend | null {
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

/** Tanggal mulai periode (kalender): Ganjil 1 Sep, Genap 1 Feb tahun berikutnya. */
export function getPeriodeStartDate(periodeId: string | null | undefined): Date | null {
  const info = parsePeriodeId(periodeId);
  if (!info) return null;
  return info.term === 1 ? new Date(Date.UTC(info.tahun, 8, 1)) : new Date(Date.UTC(info.tahun + 1, 1, 1));
}

/** Apakah periode sudah dimulai (00:00 WITA hari pertama). */
export function isPeriodeStarted(periodeId: string | null | undefined, now: Date = new Date()): boolean {
  const start = getPeriodeStartDate(periodeId);
  if (!start) return false;
  return now.getTime() >= start.getTime() - INSTITUTION_UTC_OFFSET_MS;
}
