/**
 * Validasi bobot kontribusi OBE: setiap bobot harus 0..100 dan total item berbobot ≤100.
 * Bobot null/undefined berarti merata (tidak dihitung).
 */
export function assertValidObeWeights(items: { bobot?: number | null }[]): void {
  let total = 0;
  for (const item of items) {
    if (item.bobot === null || item.bobot === undefined) continue;
    const bobot = Number(item.bobot);
    if (!Number.isFinite(bobot) || bobot < 0 || bobot > 100) {
      throw new Error('Bobot harus di antara 0 dan 100');
    }
    total += bobot;
  }
  if (total > 100) {
    throw new Error('Total bobot maksimal 100');
  }
}
