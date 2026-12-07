import { readFileSync } from 'node:fs';

/**
 * Menilai tekanan memori proses untuk endpoint `/health`.
 *
 * `heapUsed / heapTotal` adalah rasio internal V8/Bun yang berfluktuasi dan
 * rutin mendekati ~98% sesaat sebelum GC, sehingga tidak layak dijadikan alarm
 * (sumber `checks.memory: "warning"` palsu di produksi). Bila container dibatasi
 * cgroup, kita bandingkan RSS terhadap limit cgroup; tanpa limit, pakai ambang
 * RSS absolut yang konservatif.
 */
export interface MemoryPressure {
  status: 'ok' | 'warning';
  usedMb: number;
  limitMb: number | null;
  percent: number | null;
}

const CGROUP_LIMIT_PATHS = ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes'];

/** Nilai sentinel cgroup "tak terbatas" (v1 ~9.2e18, v2 menulis `max`). */
const UNLIMITED_THRESHOLD_BYTES = 1e15;

/** Ambang peringatan saat limit container tidak terdeteksi. */
const ABSOLUTE_WARNING_MB = 1536;

function readCgroupLimitBytes(): number | null {
  for (const path of CGROUP_LIMIT_PATHS) {
    try {
      const raw = readFileSync(path, 'utf8').trim();
      if (!raw || raw === 'max') continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0 || value >= UNLIMITED_THRESHOLD_BYTES) continue;
      return value;
    } catch {
      // Coba path berikutnya; cgroup v2 & v1 memakai lokasi berbeda.
    }
  }
  return null;
}

export function getMemoryPressure(): MemoryPressure {
  const rss = process.memoryUsage().rss;
  const usedMb = Math.round(rss / (1024 * 1024));
  const limitBytes = readCgroupLimitBytes();

  if (limitBytes) {
    const percent = Math.round((rss / limitBytes) * 1000) / 10;
    return {
      status: percent >= 90 ? 'warning' : 'ok',
      usedMb,
      limitMb: Math.round(limitBytes / (1024 * 1024)),
      percent,
    };
  }

  return {
    status: usedMb >= ABSOLUTE_WARNING_MB ? 'warning' : 'ok',
    usedMb,
    limitMb: null,
    percent: null,
  };
}
