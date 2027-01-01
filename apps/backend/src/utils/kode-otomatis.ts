/**
 * Util kodifikasi otomatis perangkat OBE.
 *
 * Skema: `[komponen penyusun] + 3 digit angka` agar unik dan mudah dibaca.
 * - PL: `PL-001` (per prodi)
 * - CPL: `CPL-001` (per prodi; butir baku SN-DIKTI memakai kode baku)
 * - CPMK: `{MK.kode}-CPMK-001` (per mata kuliah)
 * - Sub-CPMK: `{CPMK.kode}.001` (per CPMK)
 */

const PAD = 3;

/** Ambil angka terbesar dari kode yang diawali `prefix`, lalu tambah 1. */
export function nextSequenceNumber(existingKodes: string[], prefix: string): number {
  let max = 0;
  for (const kode of existingKodes) {
    if (!kode || !kode.startsWith(prefix)) continue;
    const tail = kode.slice(prefix.length);
    const m = /^(\d+)$/.exec(tail);
    if (m) {
      max = Math.max(max, Number(m[1]));
    }
  }
  return max + 1;
}

/** Hasilkan kode berurutan `prefix + NNN`. */
export function nextSequenceCode(existingKodes: string[], prefix: string): string {
  const n = nextSequenceNumber(existingKodes, prefix);
  return `${prefix}${String(n).padStart(PAD, '0')}`;
}

export const KODE_PREFIX = {
  pl: 'PL-',
  cpl: 'CPL-',
  cpmk: (kodeMk: string) => `${kodeMk}-CPMK-`,
  subCpmk: (kodeCpmk: string) => `${kodeCpmk}.`,
} as const;
