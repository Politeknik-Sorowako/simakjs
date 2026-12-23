export interface Rational {
  num: bigint;
  den: bigint;
}

export const ZERO_RATIONAL: Rational = { num: 0n, den: 1n };
export const ONE_RATIONAL: Rational = { num: 1n, den: 1n };

const DECIMAL_RE = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/;

function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value;
}

export function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function normalizeRational(num: bigint, den: bigint): Rational {
  if (den === 0n || num === 0n) {
    return ZERO_RATIONAL;
  }
  const signedNum = den < 0n ? -num : num;
  const positiveDen = den < 0n ? -den : den;
  const g = gcdBigInt(signedNum, positiveDen);
  return {
    num: signedNum / g,
    den: positiveDen / g,
  };
}

function parseDecimalString(raw: string): Rational {
  const cleaned = raw.trim().replace(',', '.');
  if (cleaned === '') {
    return ZERO_RATIONAL;
  }
  const match = DECIMAL_RE.exec(cleaned);
  if (!match) {
    return ZERO_RATIONAL;
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2] ?? '';
  const fracPart = match[3] ?? match[4] ?? '';
  const expPart = match[5] ? Number.parseInt(match[5], 10) : 0;

  if (!Number.isFinite(expPart)) {
    return ZERO_RATIONAL;
  }

  const totalExp = expPart - fracPart.length;
  if (Math.abs(totalExp) > 100) {
    return ZERO_RATIONAL;
  }

  const digitsRaw = `${intPart}${fracPart}`.replace(/^0+/, '');
  if (digitsRaw === '') {
    return ZERO_RATIONAL;
  }

  const digits = BigInt(digitsRaw) * sign;
  if (totalExp >= 0) {
    return { num: digits * 10n ** BigInt(totalExp), den: 1n };
  }
  return normalizeRational(digits, 10n ** BigInt(-totalExp));
}

export function toRational(value: number | string | Rational): Rational {
  if (typeof value === 'object' && value !== null) {
    return normalizeRational(value.num, value.den);
  }
  if (typeof value === 'string') {
    return parseDecimalString(value);
  }
  if (!Number.isFinite(value) || value === 0) {
    return ZERO_RATIONAL;
  }
  // Normalisasi noise biner IEEE 754 (mis. 8.274999999999999 -> '8.275')
  // sebelum diurai sebagai pecahan desimal eksak.
  return parseDecimalString(Number(value.toPrecision(12)).toString());
}

export function addRational(a: Rational, b: Rational): Rational {
  if (a.num === 0n) return normalizeRational(b.num, b.den);
  if (b.num === 0n) return normalizeRational(a.num, a.den);
  return normalizeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subRational(a: Rational, b: Rational): Rational {
  if (b.num === 0n) return normalizeRational(a.num, a.den);
  return normalizeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function mulRational(a: Rational, b: Rational): Rational {
  if (a.num === 0n || b.num === 0n) return ZERO_RATIONAL;
  return normalizeRational(a.num * b.num, a.den * b.den);
}

export function divRational(a: Rational, b: Rational): Rational {
  if (a.num === 0n || b.num === 0n) return ZERO_RATIONAL;
  return normalizeRational(a.num * b.den, a.den * b.num);
}

export function isValidNumericValue(value: number | string | null | undefined): value is number | string {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  const cleaned = value.trim().replace(',', '.');
  return cleaned !== '' && DECIMAL_RE.test(cleaned);
}

export function compareRational(a: Rational, b: Rational): number {
  const na = normalizeRational(a.num, a.den);
  const nb = normalizeRational(b.num, b.den);
  const lhs = na.num * nb.den;
  const rhs = nb.num * na.den;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

/**
 * Membulatkan bilangan rasional eksak ke string desimal tetap dengan aturan
 * **Round Half Up (half away from zero)** — selaras dengan fungsi `ROUND(x, d)` Excel.
 */
export function formatRationalHalfUp(r: Rational, decimals = 2): string {
  const norm = normalizeRational(r.num, r.den);
  const d = Number.isFinite(decimals) ? Math.max(0, Math.floor(decimals)) : 2;
  if (norm.num === 0n) {
    return d === 0 ? '0' : `0.${'0'.repeat(d)}`;
  }

  const absNum = absBigInt(norm.num);
  const scale = 10n ** BigInt(d);
  const scaled = absNum * scale;
  const quotient = scaled / norm.den;
  const remainder = scaled % norm.den;
  const rounded = remainder * 2n >= norm.den ? quotient + 1n : quotient;

  const sign = norm.num < 0n && rounded > 0n ? '-' : '';
  if (d === 0) {
    return `${sign}${rounded.toString()}`;
  }

  const digits = rounded.toString().padStart(d + 1, '0');
  const intPart = digits.slice(0, -d);
  const fracPart = digits.slice(-d);
  return `${sign}${intPart}.${fracPart}`;
}

export function roundRationalHalfUp(r: Rational, decimals = 2): number {
  return Number(formatRationalHalfUp(r, decimals));
}

export function formatHalfUp(value: number | string | Rational, decimals = 2): string {
  return formatRationalHalfUp(toRational(value), decimals);
}

export function roundHalfUp(value: number | string | Rational, decimals = 2): number {
  return roundRationalHalfUp(toRational(value), decimals);
}

export function formatRatioHalfUp(
  numerator: number | string | Rational,
  denominator: number | string | Rational,
  decimals = 2,
): string {
  const den = toRational(denominator);
  if (den.num === 0n) {
    return formatRationalHalfUp(ZERO_RATIONAL, decimals);
  }
  return formatRationalHalfUp(divRational(toRational(numerator), den), decimals);
}

export function roundRatioHalfUp(
  numerator: number | string | Rational,
  denominator: number | string | Rational,
  decimals = 2,
): number {
  return Number(formatRatioHalfUp(numerator, denominator, decimals));
}

export interface WeightedEntry {
  value: number | string | Rational;
  weight: number | string | Rational;
}

export function sumWeightedRational(entries: WeightedEntry[]): Rational {
  let acc = ZERO_RATIONAL;
  for (const entry of entries) {
    acc = addRational(acc, mulRational(toRational(entry.value), toRational(entry.weight)));
  }
  return acc;
}

export function computeWeightedScore(
  entries: WeightedEntry[],
  divisor: number | string | Rational = 100,
  decimals = 2,
): number {
  const div = toRational(divisor);
  if (entries.length === 0 || div.num === 0n) {
    return 0;
  }
  return roundRationalHalfUp(divRational(sumWeightedRational(entries), div), decimals);
}

export function computeWeightedAverage(
  entries: WeightedEntry[],
  totalWeight?: number | string | Rational,
  decimals = 2,
): number {
  if (entries.length === 0) {
    return 0;
  }
  let den: Rational;
  if (totalWeight !== undefined) {
    den = toRational(totalWeight);
  } else {
    den = ZERO_RATIONAL;
    for (const entry of entries) {
      den = addRational(den, toRational(entry.weight));
    }
  }
  if (den.num === 0n) {
    return 0;
  }
  return roundRationalHalfUp(divRational(sumWeightedRational(entries), den), decimals);
}

export function formatAverageHalfUp(values: Array<number | string | Rational>, decimals = 2): string {
  if (values.length === 0) {
    return formatRationalHalfUp(ZERO_RATIONAL, decimals);
  }
  let acc = ZERO_RATIONAL;
  for (const value of values) {
    acc = addRational(acc, toRational(value));
  }
  return formatRationalHalfUp(divRational(acc, { num: BigInt(values.length), den: 1n }), decimals);
}

export function computeAverage(values: Array<number | string | Rational>, decimals = 2): number {
  return Number(formatAverageHalfUp(values, decimals));
}
