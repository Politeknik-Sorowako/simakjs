/**
 * Label kelas mahasiswa berformat `XY` (mis. `1C`) dengan spesialisasi opsional.
 *
 * - `X` = tingkat (1–8), `Y` = huruf rombel (A–Z).
 * - Spesialisasi disimpan bebas (boleh kosong) dan digabung pada satu kolom
 *   tampilan: `1A` atau `1A · Pengelasan`.
 * - `nama_kelas` lama di data kelas kuliah bisa berbentuk `1C`, `TI-3A`,
 *   `101RM1T-1C`, `A`, atau `LEGACY`; parser di sini dipakai sebagai fallback
 *   ketika keanggotaan kelas mahasiswa belum didefinisikan.
 */

export interface KelasLabelParts {
  tingkat: number | null;
  huruf: string | null;
  spesialisasi: string;
}

export const TINGKAT_MIN = 1;
export const TINGKAT_MAX = 8;

/** Rapikan spasi berlebih pada teks bebas spesialisasi. */
export function normalizeSpesialisasi(value: string | null | undefined): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ');
}

/** Kunci perbandingan case-insensitive untuk constraint unik. */
export function spesialisasiKey(value: string | null | undefined): string {
  return normalizeSpesialisasi(value).toLocaleLowerCase('id-ID');
}

export function isValidTingkat(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= TINGKAT_MIN && value <= TINGKAT_MAX;
}

export function isValidHuruf(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[A-Z]$/.test(value.trim().toUpperCase());
}

/** Format satu kolom kelas: `1A` atau `1A · Pengelasan`. */
export function formatKelasLabel(
  tingkat: number | null | undefined,
  huruf: string | null | undefined,
  spesialisasi?: string | null,
): string {
  const base =
    isValidTingkat(tingkat) && isValidHuruf(huruf) ? `${tingkat}${huruf.toUpperCase()}` : (huruf?.toUpperCase() ?? '');
  const sp = normalizeSpesialisasi(spesialisasi);
  if (!base) return sp || '';
  return sp ? `${base} · ${sp}` : base;
}

/**
 * Parse label kelas lama menjadi bagian terstruktur.
 * Mengembalikan `null` bila tidak ada pola `XY` maupun huruf tunggal yang bisa
 * ditafsirkan (mis. `LEGACY`).
 */
export function parseKelasLabel(namaKelas: string | null | undefined): KelasLabelParts | null {
  if (!namaKelas) return null;
  const raw = namaKelas.trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (upper === 'LEGACY' || upper === 'LAMA') return null;

  // `XY` polos atau berakhiran pemisah: `1C`, `TI-3A`, `101RM1T-1C`, `Kelas A`.
  const withDigit = upper.match(/(?:^|[^0-9])(\d{1,2})\s*[-_ ]?\s*([A-Z])$/);
  if (withDigit) {
    const tingkat = Number.parseInt(withDigit[1], 10);
    const huruf = withDigit[2];
    if (isValidTingkat(tingkat)) return { tingkat, huruf, spesialisasi: '' };
  }

  // Huruf tunggal: `A`, `Kelas B`.
  const letterOnly = upper.match(/(?:^|[^A-Z])([A-Z])$/);
  if (letterOnly) {
    const huruf = letterOnly[1];
    // Hindari menafsirkan kata biasa (mis. `KELAS A` sudah tertangkap di atas).
    if (upper.length <= 20) return { tingkat: null, huruf, spesialisasi: '' };
  }

  return null;
}
