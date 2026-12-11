/**
 * Resolusi semester mata kuliah dengan fallback bertingkat.
 *
 * Urutan baku (dipakai laporan **dan** impor nilai legacy):
 * 1. `kurikulum_mata_kuliah` pada kurikulum yang terikat ke angkatan mahasiswa.
 * 2. `kurikulum_mata_kuliah` mana pun pada prodi yang sama (semester terkecil,
 *    deterministik).
 * 3. Digit pertama kode MK bila 1–8 (konvensi kode institusi).
 * 4. Tidak diketahui → `null` + warning di pemanggil.
 *
 * Pemanggil cukup menyiapkan peta (Map) sekali, lalu memanggil resolver murni
 * ini per baris tanpa query tambahan.
 */

export type SumberSemesterMk = 'kurikulum-angkatan' | 'kurikulum-prodi' | 'kode-mk' | 'tidak-diketahui';

export interface SemesterMkMaps {
  /** `${programStudiId}:${angkatan}` → kurikulumId. */
  kurikulumByAngkatan: Map<string, number>;
  /** `${kurikulumId}:${mataKuliahId}` → semester. */
  semesterByKurikulum: Map<string, number>;
  /** `${programStudiId}:${mataKuliahId}` → semester (terkecil). */
  semesterByProdi: Map<string, number>;
}

export interface ResolveSemesterMkInput {
  programStudiId: number;
  angkatan: string | null | undefined;
  mataKuliahId: number;
  kodeMk: string;
}

export interface ResolveSemesterMkResult {
  semester: number | null;
  sumber: SumberSemesterMk;
  /** Kurikulum yang dipakai, bila sumbernya kurikulum. */
  kurikulumId: number | null;
}

/** Ekstrak nomor semester dari digit pertama kode MK (mis. `104RM2T` → 1). */
export function semesterFromKode(kode: string | null | undefined): number | null {
  if (!kode) return null;
  const first = kode.trim().charAt(0);
  if (first < '1' || first > '8') return null;
  return Number.parseInt(first, 10);
}

function isSemesterValid(value: number | undefined | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1;
}

export function resolveSemesterMk(input: ResolveSemesterMkInput, maps: SemesterMkMaps): ResolveSemesterMkResult {
  const { programStudiId, angkatan, mataKuliahId, kodeMk } = input;

  if (angkatan) {
    const kurikulumId = maps.kurikulumByAngkatan.get(`${programStudiId}:${angkatan}`);
    if (kurikulumId !== undefined) {
      const semester = maps.semesterByKurikulum.get(`${kurikulumId}:${mataKuliahId}`);
      if (isSemesterValid(semester)) {
        return { semester, sumber: 'kurikulum-angkatan', kurikulumId };
      }
    }
  }

  const prodiSemester = maps.semesterByProdi.get(`${programStudiId}:${mataKuliahId}`);
  if (isSemesterValid(prodiSemester)) {
    return { semester: prodiSemester, sumber: 'kurikulum-prodi', kurikulumId: null };
  }

  const dariKode = semesterFromKode(kodeMk);
  if (dariKode !== null) {
    return { semester: dariKode, sumber: 'kode-mk', kurikulumId: null };
  }

  return { semester: null, sumber: 'tidak-diketahui', kurikulumId: null };
}

/** Kumpulan semester valid untuk opsi filter di UI. */
export function buildSemesterMkMaps(
  bindings: Array<{ programStudiId: number; angkatan: string; kurikulumId: number }>,
  kurikulumRows: Array<{ kurikulumId: number; mataKuliahId: number; semester: number }>,
  prodiRows: Array<{ programStudiId: number; mataKuliahId: number; semester: number }>,
  wantedPairs?: Map<number, Set<string>>,
): SemesterMkMaps {
  const kurikulumByAngkatan = new Map<string, number>();
  for (const binding of bindings) {
    if (wantedPairs) {
      const angkatans = wantedPairs.get(binding.programStudiId);
      if (!angkatans?.has(binding.angkatan)) continue;
    }
    kurikulumByAngkatan.set(`${binding.programStudiId}:${binding.angkatan}`, binding.kurikulumId);
  }

  const semesterByKurikulum = new Map<string, number>();
  for (const row of kurikulumRows) {
    semesterByKurikulum.set(`${row.kurikulumId}:${row.mataKuliahId}`, row.semester);
  }

  const semesterByProdi = new Map<string, number>();
  for (const row of prodiRows) {
    const key = `${row.programStudiId}:${row.mataKuliahId}`;
    const existing = semesterByProdi.get(key);
    if (existing === undefined || row.semester < existing) semesterByProdi.set(key, row.semester);
  }

  return { kurikulumByAngkatan, semesterByKurikulum, semesterByProdi };
}
