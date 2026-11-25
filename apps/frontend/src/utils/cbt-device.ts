const CBT_DEVICE_ID_KEY = 'cbt_device_id';

/**
 * Mengambil atau membuat identitas perangkat stabil per browser untuk pembatasan 1 perangkat per sesi CBT.
 */
export function getOrCreateCbtDeviceId(): string {
  try {
    const existing = localStorage.getItem(CBT_DEVICE_ID_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `cbt_dev_${crypto.randomUUID()}`
        : `cbt_dev_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CBT_DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `cbt_dev_mem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
