import { describe, expect, it } from 'bun:test';
import { getMemoryPressure } from '../utils/memory-health';

describe('getMemoryPressure', () => {
  it('mengembalikan status valid dan RSS positif', () => {
    const pressure = getMemoryPressure();

    expect(['ok', 'warning']).toContain(pressure.status);
    expect(pressure.usedMb).toBeGreaterThan(0);
    expect(Number.isFinite(pressure.usedMb)).toBe(true);
  });

  it('konsisten antara limit container dan persentase', () => {
    const pressure = getMemoryPressure();

    if (pressure.limitMb === null) {
      // Tanpa cgroup: persentase tidak dihitung.
      expect(pressure.percent).toBeNull();
      return;
    }

    expect(pressure.limitMb).toBeGreaterThan(0);
    expect(pressure.percent).not.toBeNull();
    expect(pressure.percent).toBeGreaterThanOrEqual(0);
  });
});
