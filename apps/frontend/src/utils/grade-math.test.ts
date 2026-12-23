import { describe, expect, it } from 'bun:test';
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
} from './grade-math';

describe('grade-math (frontend parity with backend decimal-math)', () => {
  it('menyelesaikan kasus 70/5/10/15 × 8.20/8.50/9.40/7.80 = 8.28', () => {
    expect(
      computeWeightedScore(
        [
          { value: 8.2, weight: 70 },
          { value: 8.5, weight: 5 },
          { value: 9.4, weight: 10 },
          { value: 7.8, weight: 15 },
        ],
        100,
        2,
      ),
    ).toBe(8.28);
  });

  it('menyelesaikan batas IEEE 754 dengan pembulatan Round Half Up', () => {
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(2.675, 2)).toBe(2.68);
    expect(roundHalfUp(3.775, 2)).toBe(3.78);
    expect(roundHalfUp(8.275, 2)).toBe(8.28);
    expect(roundHalfUp(8.274, 2)).toBe(8.27);
    expect(roundHalfUp(80.475, 2)).toBe(80.48);
    expect(roundHalfUp('8,275', 2)).toBe(8.28);
    expect(formatHalfUp(8.275, 2)).toBe('8.28');
    expect(formatHalfUp(0, 2)).toBe('0.00');
  });

  it('menghitung IPS/IPK dan rata-rata secara eksak', () => {
    expect(roundRatioHalfUp('30.20', 8, 2)).toBe(3.78);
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

  it('isValidNumericValue, compareRational, dan guard decimals non-finite', () => {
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
    expect(compareRational(toRational('9.50'), toRational('10.00'))).toBe(-1);
    expect(formatRationalHalfUp(toRational('8.275'), Number.NaN)).toBe('8.28');
  });
});
