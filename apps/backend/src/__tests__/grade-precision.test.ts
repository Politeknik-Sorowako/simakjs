import { describe, expect, it } from 'bun:test';
import { computePengujiNilaiTotal, type RubrikKriteriaRef } from '../services/tugas-akhir-sidang.service';
import {
  compareRational,
  computeAverage,
  computeWeightedAverage,
  computeWeightedScore,
  formatAverageHalfUp,
  formatHalfUp,
  formatRationalHalfUp,
  isValidNumericValue,
  roundHalfUp,
  roundRatioHalfUp,
  toRational,
} from '../utils/decimal-math';
import { buildFinalScore, computeKomponenScore } from '../utils/grade-calc';

describe('Exact Decimal Math — Round Half Up (Excel ROUND parity)', () => {
  it('menyelesaikan kasus IEEE 754 klasik tanpa galat biner', () => {
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(2.675, 2)).toBe(2.68);
    expect(roundHalfUp(3.775, 2)).toBe(3.78);
    expect(roundHalfUp(8.275, 2)).toBe(8.28);
    expect(roundHalfUp(8.274, 2)).toBe(8.27);
    expect(roundHalfUp(80.475, 2)).toBe(80.48);
    expect(roundHalfUp(0, 2)).toBe(0);
    expect(roundHalfUp(10, 2)).toBe(10);
    expect(roundHalfUp('8,275', 2)).toBe(8.28);
    expect(formatHalfUp('8.275', 2)).toBe('8.28');
    expect(formatHalfUp(0, 2)).toBe('0.00');
  });

  it('membulatkan nilai negatif half away from zero', () => {
    expect(roundHalfUp(-1.005, 2)).toBe(-1.01);
    expect(formatHalfUp(-8.275, 2)).toBe('-8.28');
  });

  it('menghitung skenario laporan user (70/5/10/15 × 8.20/8.50/9.40/7.80) = 8.28', () => {
    const components = [
      { id: 1, bobot: 70 }, // kualitas
      { id: 2, bobot: 5 }, // kreativitas
      { id: 3, bobot: 10 }, // sikap
      { id: 4, bobot: 15 }, // laporan
    ];
    const directGrades = new Map<number, number>([
      [1, 8.2],
      [2, 8.5],
      [3, 9.4],
      [4, 7.8],
    ]);

    const result = buildFinalScore(components, new Map(), directGrades, new Map());
    expect(result.registeredWeight).toBe(100);
    expect(result.isComplete).toBe(true);
    expect(result.finalScore).toBe(8.28);
  });

  it('computeWeightedScore bekerja identik dengan string dan number', () => {
    const score = computeWeightedScore(
      [
        { value: '8.20', weight: 70 },
        { value: '8.50', weight: 5 },
        { value: '9.40', weight: 10 },
        { value: '7.80', weight: 15 },
      ],
      100,
      2,
    );
    expect(score).toBe(8.28);
  });

  it('membulatkan nilai komponen (L1) ke 2 desimal dulu sebelum dihitung ke NA', () => {
    // Sub 1 = 8.275 (50%) + Sub 2 = 8.275 (50%) -> L1 = 8.28 (dibulatkan dulu)
    // Lalu L1 = 8.28 (50%) + Komp 2 = 8.27 (50%) -> 8.275 -> 8.28
    // Bandingkan bila sub menghasilkan L1 = 8.274 -> dibulatkan 8.27 (bukan 8.274):
    // L1 = 8.274 (50%) + Komp 2 = 8.276 (50%) -> jika tidak dibulatkan dulu: 8.275 -> 8.28;
    // jika dibulatkan L1 dulu: L1 = 8.27, Komp 2 = 8.28 -> 8.275 -> 8.28.
    // Kasus pembeda tegas: Sub1=8.26, Sub2=8.27 (bobot 50/50 => 8.265 -> L1=8.27)
    // L1=8.27 (50%) + Komp2=8.28 (50%) => 8.275 -> NA=8.28
    // (tanpa pembulatan L1: 8.265*0.5 + 8.28*0.5 = 8.2725 -> 8.27)
    const components = [
      { id: 1, bobot: 50 },
      { id: 2, bobot: 50 },
    ];
    const subDefs = new Map([
      [
        1,
        [
          { id: 101, bobot: 50 },
          { id: 102, bobot: 50 },
        ],
      ],
    ]);
    const subGrades = new Map([
      [101, 8.26],
      [102, 8.27],
    ]);
    const directGrades = new Map([[2, 8.28]]);

    const l1 = computeKomponenScore(subGrades, subDefs.get(1) ?? []);
    expect(l1.score).toBe(8.27);
    expect(l1.complete).toBe(true);

    const final = buildFinalScore(components, subDefs, directGrades, subGrades);
    expect(final.finalScore).toBe(8.28);
  });

  it('mode TERTINGGI tetap memilih nilai tertinggi dan membulatkan half up', () => {
    const subDefs = [
      { id: 1, bobot: 40 },
      { id: 2, bobot: 60 },
    ];
    const grades = new Map([
      [1, 7.12],
      [2, 8.275],
    ]);
    const result = computeKomponenScore(grades, subDefs, 'TERTINGGI');
    expect(result.complete).toBe(true);
    expect(result.score).toBe(8.28);
  });

  it('menghitung IPS/IPK rasional eksak tanpa drift', () => {
    // 30.20 / 8 = 3.775 -> 3.78
    expect(roundRatioHalfUp('30.20', 8, 2)).toBe(3.78);
    expect(roundRatioHalfUp('15.10', 4, 2)).toBe(3.78);
    expect(
      computeWeightedAverage(
        [
          { value: '4.00', weight: 3 },
          { value: '3.70', weight: 4 },
          { value: '3.40', weight: 1 },
        ],
        8,
        2,
      ),
    ).toBe(3.78);
    expect(computeAverage([8.27, 8.28], 2)).toBe(8.28);
    expect(formatAverageHalfUp(['8.27', '8.28'], 2)).toBe('8.28');
  });

  it('computePengujiNilaiTotal menghitung rubrik TA 30/35/35, penguji-only, pembimbing-only, dan fallback', () => {
    const kriteriaMap = new Map<number, RubrikKriteriaRef>([
      [1, { id: 1, kategori: 'pembimbingan', bobot: 100 }],
      [2, { id: 2, kategori: 'alat_mesin', bobot: 100 }],
      [3, { id: 3, kategori: 'laporan', bobot: 100 }],
    ]);

    // 0.30*8.20 + 0.35*8.30 + 0.35*8.30 = 2.46 + 2.905 + 2.905 = 8.27
    expect(
      computePengujiNilaiTotal(
        [
          { kriteriaId: 1, nilai: '8.20' },
          { kriteriaId: 2, nilai: '8.30' },
          { kriteriaId: 3, nilai: '8.30' },
        ],
        kriteriaMap,
      ),
    ).toBe('8.27');

    // Boundary .xx5: 0.30*8.25 + 0.35*8.25 + 0.35*8.35 = 8.285 -> 8.29
    expect(
      computePengujiNilaiTotal(
        [
          { kriteriaId: 1, nilai: '8.25' },
          { kriteriaId: 2, nilai: '8.25' },
          { kriteriaId: 3, nilai: '8.35' },
        ],
        kriteriaMap,
      ),
    ).toBe('8.29');

    // Penguji-only (B & C -> 50:50): (8.27 + 8.28)/2 = 8.275 -> 8.28
    expect(
      computePengujiNilaiTotal(
        [
          { kriteriaId: 2, nilai: '8.27' },
          { kriteriaId: 3, nilai: '8.28' },
        ],
        kriteriaMap,
      ),
    ).toBe('8.28');

    // Pembimbing-only (A)
    expect(computePengujiNilaiTotal([{ kriteriaId: 1, nilai: '8.275' }], kriteriaMap)).toBe('8.28');

    // Fallback tanpa kategori khusus
    const umumMap = new Map<number, RubrikKriteriaRef>([
      [10, { id: 10, kategori: 'umum', bobot: 50 }],
      [11, { id: 11, kategori: 'umum', bobot: 50 }],
    ]);
    expect(
      computePengujiNilaiTotal(
        [
          { kriteriaId: 10, nilai: '8.27' },
          { kriteriaId: 11, nilai: '8.28' },
        ],
        umumMap,
      ),
    ).toBe('8.28');
  });

  it('isValidNumericValue memvalidasi angka & string numerik secara ketat', () => {
    expect(isValidNumericValue('8.20')).toBe(true);
    expect(isValidNumericValue('8,275')).toBe(true);
    expect(isValidNumericValue('0.00')).toBe(true);
    expect(isValidNumericValue(0)).toBe(true);
    expect(isValidNumericValue('   ')).toBe(false);
    expect(isValidNumericValue('')).toBe(false);
    expect(isValidNumericValue('abc')).toBe(false);
    expect(isValidNumericValue(null)).toBe(false);
    expect(isValidNumericValue(undefined)).toBe(false);
    expect(isValidNumericValue(Number.NaN)).toBe(false);
    expect(isValidNumericValue(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('formatRationalHalfUp aman terhadap decimals non-finite (NaN/Infinity)', () => {
    expect(formatRationalHalfUp(toRational('8.275'), Number.NaN)).toBe('8.28');
    expect(formatRationalHalfUp(toRational('8.275'), Number.POSITIVE_INFINITY)).toBe('8.28');
    expect(compareRational(toRational('9.50'), toRational('10.00'))).toBe(-1);
  });

  it('computeKomponenScore & buildFinalScore menerima Map<number, string> termasuk TERTINGGI', () => {
    const subDefs = [
      { id: 1, bobot: 50 },
      { id: 2, bobot: 50 },
    ];
    // '9.50' vs '10.00' — tidak boleh perbandingan leksikografis ('9.50' > '10.00')
    const highest = computeKomponenScore(
      new Map<number, string>([
        [1, '9.50'],
        [2, '10.00'],
      ]),
      subDefs,
      'TERTINGGI',
    );
    expect(highest.complete).toBe(true);
    expect(highest.score).toBe(10);

    const components = [
      { id: 1, bobot: 70 },
      { id: 2, bobot: 5 },
      { id: 3, bobot: 10 },
      { id: 4, bobot: 15 },
    ];
    const result = buildFinalScore(
      components,
      new Map(),
      new Map<number, string>([
        [1, '8.20'],
        [2, '8.50'],
        [3, '9.40'],
        [4, '7.80'],
      ]),
      new Map<number, string>(),
    );
    expect(result.isComplete).toBe(true);
    expect(result.finalScore).toBe(8.28);
  });
});
