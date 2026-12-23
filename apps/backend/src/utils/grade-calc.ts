import {
  compareRational,
  computeWeightedScore,
  type Rational,
  roundHalfUp,
  roundRationalHalfUp,
  toRational,
  type WeightedEntry,
} from './decimal-math';

export interface KomponenDef {
  id: number;
  bobot: number;
  /** Metode agregasi sub-komponen; default `BOBOT` bila tidak diisi. */
  metodeAgregasi?: AggregationMode | string | null;
}

export type AggregationMode = 'BOBOT' | 'TERTINGGI';

/** Normalisasi input bebas dari DB/API menjadi mode agregasi yang dikenal. */
export function resolveAggregationMode(mode?: string | null): AggregationMode {
  return mode === 'TERTINGGI' ? 'TERTINGGI' : 'BOBOT';
}

export interface SubKomponenDef {
  id: number;
  bobot: number;
}

export interface KomponenScoreResult {
  score: number | null;
  complete: boolean;
}

export interface FinalScoreResult {
  finalScore: number;
  registeredWeight: number;
  isComplete: boolean;
}

export interface KonversiRule {
  nilaiMin: number | string;
  nilaiMax: number | string;
  nilaiHuruf: string;
  bobotIndeks: number | string;
}

export interface GradeResult {
  huruf: string;
  indeks: number;
}

export interface NilaiEnvelope {
  min: number;
  max: number;
}

/**
 * Menentukan rentang nilai global yang berlaku dari aturan konversi nilai.
 * Skala ditentukan oleh nilai maksimum aturan: <= 10 berarti skala 0.00-10.00,
 * selain itu skala 0-100. Batas bawah selalu 0. Fallback ke 0-100 bila tidak
 * ada aturan valid.
 */
export function resolveNilaiEnvelope(rules: KonversiRule[]): NilaiEnvelope {
  let max = Number.NEGATIVE_INFINITY;

  for (const rule of rules) {
    const rMax = parseFloat(String(rule.nilaiMax));
    if (!Number.isFinite(rMax)) continue;
    if (rMax > max) max = rMax;
  }

  if (!Number.isFinite(max) || max <= 0) {
    return { min: 0, max: 100 };
  }
  return { min: 0, max: max <= 10 ? 10 : 100 };
}

export function isScoreInEnvelope(score: number, envelope: NilaiEnvelope): boolean {
  return Number.isFinite(score) && score >= envelope.min && score <= envelope.max;
}

export function round2(value: number | string): number {
  return roundHalfUp(value, 2);
}

/**
 * Menghitung nilai suatu komponen dari nilai sub-komponennya.
 *
 * - `BOBOT` (default): rata-rata berbobot. Komponen dianggap lengkap hanya bila
 *   seluruh sub terisi dan total bobot sub == 100.
 * - `TERTINGGI`: nilai komponen = nilai sub tertinggi yang terisi; bobot
 *   diabaikan dan komponen dianggap lengkap bila minimal satu sub terisi.
 */
export function computeKomponenScore(
  subGrades: ReadonlyMap<number, number | string>,
  subDefs: SubKomponenDef[],
  mode: AggregationMode = 'BOBOT',
): KomponenScoreResult {
  if (subDefs.length === 0) {
    return { score: null, complete: false };
  }

  if (resolveAggregationMode(mode) === 'TERTINGGI') {
    let highest: Rational | null = null;
    for (const def of subDefs) {
      const value = subGrades.get(def.id);
      if (value === undefined) continue;
      const rat = toRational(value);
      if (highest === null || compareRational(rat, highest) > 0) highest = rat;
    }
    return toHighestResult(highest);
  }

  const entries: WeightedEntry[] = [];
  let weight = 0;
  let missing = 0;

  for (const def of subDefs) {
    const value = subGrades.get(def.id);
    if (value === undefined) {
      // Sub ber-bobot 0 tidak wajib diisi dan tidak membuat komponen "belum lengkap".
      if (def.bobot > 0) missing += 1;
      continue;
    }
    entries.push({ value, weight: def.bobot });
    weight += def.bobot;
  }

  const complete = missing === 0 && weight === 100;
  if (weight === 0) {
    return { score: null, complete: false };
  }
  return { score: computeWeightedScore(entries, 100, 2), complete };
}

/** Bungkus nilai tertinggi (bila ada) menjadi hasil agregasi yang lengkap. */
function toHighestResult(highest: Rational | null): KomponenScoreResult {
  if (highest === null) return { score: null, complete: false };
  return { score: roundRationalHalfUp(highest, 2), complete: true };
}

/**
 * Menghitung nilai akhir mata kuliah (NA) dari seluruh komponen.
 * Preseden: nilai langsung (override eksplisit) menang atas agregasi sub.
 * Komponen tanpa nilai langsung memakai hasil agregasi sub bila lengkap.
 */
export function buildFinalScore(
  components: KomponenDef[],
  subDefsByKomponen: Map<number, SubKomponenDef[]>,
  directGrades: ReadonlyMap<number, number | string>,
  subGrades: ReadonlyMap<number, number | string>,
): FinalScoreResult {
  const entries: WeightedEntry[] = [];
  let registeredWeight = 0;
  let isComplete = true;

  for (const comp of components) {
    const subs = subDefsByKomponen.get(comp.id) ?? [];
    let score: number | string | null = null;
    let complete = false;

    const direct = directGrades.get(comp.id);
    const subResult =
      subs.length > 0
        ? computeKomponenScore(subGrades, subs, resolveAggregationMode(comp.metodeAgregasi))
        : { score: null, complete: false };

    if (direct !== undefined) {
      // Override langsung menang; nilai sub tetap tersimpan di level bawah.
      score = direct;
      complete = true;
    } else if (subResult.complete && subResult.score !== null) {
      // Tidak ada override → pakai agregasi sub yang lengkap.
      score = subResult.score;
      complete = true;
    } else {
      score = subResult.score;
      complete = false;
    }

    if (!complete || score === null) {
      isComplete = false;
      continue;
    }

    entries.push({ value: score, weight: comp.bobot });
    registeredWeight += comp.bobot;
  }

  return {
    finalScore: entries.length > 0 ? computeWeightedScore(entries, 100, 2) : 0,
    registeredWeight,
    isComplete: isComplete && registeredWeight === 100,
  };
}

/**
 * Menentukan huruf mutu & bobot indeks dari aturan konversi, dengan fallback statis.
 */
export function resolveGradeFromRules(rules: KonversiRule[], score: number): GradeResult {
  for (const rule of rules) {
    const min = parseFloat(String(rule.nilaiMin));
    const max = parseFloat(String(rule.nilaiMax));
    if (score >= min && score <= max) {
      return { huruf: rule.nilaiHuruf, indeks: parseFloat(String(rule.bobotIndeks)) };
    }
  }

  if (score >= 80) return { huruf: 'A', indeks: 4.0 };
  if (score >= 75) return { huruf: 'B+', indeks: 3.5 };
  if (score >= 70) return { huruf: 'B', indeks: 3.0 };
  if (score >= 65) return { huruf: 'C+', indeks: 2.5 };
  if (score >= 60) return { huruf: 'C', indeks: 2.0 };
  if (score >= 50) return { huruf: 'D', indeks: 1.0 };
  return { huruf: 'E', indeks: 0.0 };
}
