/**
 * Rate limiter in-memory sederhana dengan dua mode:
 * - `consume(key)`: hitung setiap request (untuk endpoint aksi seperti forgot/reset).
 * - `isLimited(key)` + `record(key)` + `reset(key)`: hitung hanya kegagalan
 *   (untuk kredensial login) sehingga login yang berhasil tidak mengunci akun.
 *
 * Semua limiter didaftarkan agar satu interval sweeper bisa membersihkan entri
 * kedaluwarsa tanpa membuat Map bocor.
 */

export interface RateLimitState {
  limited: boolean;
  retryAfter?: number;
}

interface RateLimitRecord {
  count: number;
  resetTime: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxAttempts: number;
  enabled?: boolean;
}

const registry = new Set<RateLimiter>();

export function sweepAllRateLimiters(now = Date.now()): void {
  for (const limiter of registry) limiter.sweep(now);
}

export class RateLimiter {
  private readonly map = new Map<string, RateLimitRecord>();
  private readonly windowMs: number;
  private readonly maxAttempts: number;
  private readonly enabled: boolean;

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxAttempts = options.maxAttempts;
    this.enabled = options.enabled ?? true;
    registry.add(this);
  }

  private retryAfter(record: RateLimitRecord): number {
    return Math.max(1, Math.ceil((record.resetTime - Date.now()) / 1000));
  }

  /** True bila key sudah mencapai batas; tidak menambah hitungan. */
  isLimited(key: string): RateLimitState {
    if (!this.enabled) return { limited: false };
    const record = this.map.get(key);
    if (!record || Date.now() >= record.resetTime) return { limited: false };
    if (record.count >= this.maxAttempts) {
      return { limited: true, retryAfter: this.retryAfter(record) };
    }
    return { limited: false };
  }

  /** Tambah satu hitungan kegagalan. */
  record(key: string): RateLimitState {
    if (!this.enabled) return { limited: false };
    const now = Date.now();
    const record = this.map.get(key);
    if (!record || now >= record.resetTime) {
      this.map.set(key, { count: 1, resetTime: now + this.windowMs });
      return { limited: false };
    }
    record.count += 1;
    return this.isLimited(key);
  }

  /** Hapus hitungan untuk key (mis. login berhasil). */
  reset(key: string): void {
    this.map.delete(key);
  }

  /**
   * Hitung request apa adanya lalu laporkan status. Dipakai endpoint aksi
   * (forgot/reset/resend) yang memang membatasi jumlah permintaan.
   */
  consume(key: string): RateLimitState {
    if (!this.enabled) return { limited: false };
    const now = Date.now();
    const record = this.map.get(key);
    if (!record || now >= record.resetTime) {
      this.map.set(key, { count: 1, resetTime: now + this.windowMs });
      return { limited: false };
    }
    record.count += 1;
    if (record.count >= this.maxAttempts) {
      return { limited: true, retryAfter: this.retryAfter(record) };
    }
    return { limited: false };
  }

  /** Hapus semua key yang cocok; mengembalikan jumlah yang terhapus. */
  clearWhere(predicate: (key: string) => boolean): number {
    let removed = 0;
    for (const key of Array.from(this.map.keys())) {
      if (predicate(key)) {
        this.map.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  sweep(now = Date.now()): void {
    for (const [key, record] of this.map) {
      if (now >= record.resetTime) this.map.delete(key);
    }
  }
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  return new RateLimiter(options);
}

/** Pesan 429 yang menyebut sisa waktu sebenarnya, bukan hardcode 15 menit. */
export function rateLimitMessage(scope: string, retryAfterSeconds?: number, windowMs?: number): string {
  const seconds = retryAfterSeconds ?? (windowMs ? Math.ceil(windowMs / 1000) : 60);
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Terlalu banyak ${scope}. Silakan coba lagi dalam ${minutes} menit.`;
}
