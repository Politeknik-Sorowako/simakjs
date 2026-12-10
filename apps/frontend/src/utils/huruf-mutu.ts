/**
 * Huruf mutu standar SIMAK (urut indeks menurun).
 * Satu sumber untuk tabel sebaran nilai dan ekspornya.
 * Harus tetap sinkron dengan `HURUF_MUTU` di backend `khs.service.ts`.
 */
export const HURUF_MUTU = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D+', 'D', 'E'] as const;

export type HurufMutu = (typeof HURUF_MUTU)[number];

/**
 * Warna kolom sebaran nilai per kelompok huruf:
 * A (hijau), B (biru), C (kuning), D (oranye), E (merah).
 */
export function hurufTone(huruf: string): { header: string; cell: string } {
  if (huruf.startsWith('A')) {
    return {
      header: 'bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400',
      cell: 'text-emerald-600 bg-emerald-50/30 dark:bg-emerald-950/10',
    };
  }
  if (huruf.startsWith('B')) {
    return {
      header: 'bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-400',
      cell: 'text-blue-600 bg-blue-50/30 dark:bg-blue-950/10',
    };
  }
  if (huruf.startsWith('C')) {
    return {
      header: 'bg-yellow-50/50 dark:bg-yellow-950/20 text-yellow-700 dark:text-yellow-400',
      cell: 'text-amber-600 bg-yellow-50/30 dark:bg-yellow-950/10',
    };
  }
  if (huruf.startsWith('D')) {
    return {
      header: 'bg-orange-50/50 dark:bg-orange-950/20 text-orange-700 dark:text-orange-400',
      cell: 'text-orange-600 bg-orange-50/30 dark:bg-orange-950/10',
    };
  }
  return {
    header: 'bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-400',
    cell: 'text-rose-600 bg-rose-50/30 dark:bg-rose-950/10',
  };
}
