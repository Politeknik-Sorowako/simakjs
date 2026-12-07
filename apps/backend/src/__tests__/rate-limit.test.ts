import { describe, expect, it } from 'bun:test';
import { resolveAuthGlobalLimit } from '../utils/auth-rate-limit-paths';
import { createRateLimiter, rateLimitMessage, sweepAllRateLimiters } from '../utils/rate-limit';

describe('RateLimiter', () => {
  it('mode kegagalan: login sukses tidak menambah hitungan', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 3 });
    const key = 'login:1.2.3.4:user@example.com';

    // Simulasi 100 login sukses: hanya reset, tidak pernah record.
    for (let i = 0; i < 100; i++) {
      expect(limiter.isLimited(key).limited).toBe(false);
      limiter.reset(key);
    }

    // Tiga kegagalan → limited pada pengecekan berikutnya.
    limiter.record(key);
    limiter.record(key);
    expect(limiter.isLimited(key).limited).toBe(false);
    limiter.record(key);
    const state = limiter.isLimited(key);
    expect(state.limited).toBe(true);
    expect(state.retryAfter).toBeGreaterThan(0);
  });

  it('reset membuka kembali akun yang terkunci', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 2 });
    const key = 'login:1.2.3.4:user@example.com';
    limiter.record(key);
    limiter.record(key);
    expect(limiter.isLimited(key).limited).toBe(true);

    limiter.reset(key);
    expect(limiter.isLimited(key).limited).toBe(false);
  });

  it('mode consume menghitung setiap request (endpoint aksi)', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 3 });
    const key = 'forgot:1.2.3.4:user@example.com';
    expect(limiter.consume(key).limited).toBe(false);
    expect(limiter.consume(key).limited).toBe(false);
    expect(limiter.consume(key).limited).toBe(true);
  });

  it('clearWhere hanya menghapus key yang cocok', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 1 });
    limiter.consume('authGlobal:10.0.0.1:');
    limiter.consume('authGlobal:10.0.0.1:');
    limiter.consume('authGlobal:10.0.0.2:');
    limiter.consume('authGlobal:10.0.0.2:');

    const removed = limiter.clearWhere((key) => key === 'authGlobal:10.0.0.1:');
    expect(removed).toBe(1);
    expect(limiter.isLimited('authGlobal:10.0.0.1:').limited).toBe(false);
    expect(limiter.isLimited('authGlobal:10.0.0.2:').limited).toBe(true);
  });

  it('sweep menghapus entri kedaluwarsa', () => {
    const limiter = createRateLimiter({ windowMs: 10, maxAttempts: 1 });
    limiter.consume('x:1');
    limiter.consume('x:1');
    expect(limiter.isLimited('x:1').limited).toBe(true);
    sweepAllRateLimiters(Date.now() + 1000);
    expect(limiter.isLimited('x:1').limited).toBe(false);
  });

  it('limiter nonaktif (NODE_ENV=test) tidak pernah membatasi', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 1, enabled: false });
    for (let i = 0; i < 50; i++) {
      expect(limiter.consume('x:1').limited).toBe(false);
      expect(limiter.record('x:1').limited).toBe(false);
    }
  });

  it('pesan 429 memakai sisa waktu sebenarnya', () => {
    expect(rateLimitMessage('percobaan login', 30)).toContain('1 menit');
    expect(rateLimitMessage('percobaan login', 120)).toContain('2 menit');
    expect(rateLimitMessage('percobaan login', 5)).toContain('1 menit');
  });
});

describe('resolveAuthGlobalLimit', () => {
  it('tidak memblokir endpoint pemulihan rate limit', () => {
    expect(resolveAuthGlobalLimit('POST', '/auth/clear-rate-limit')).toBe('skip');
  });

  it('menghitung POST kredensial, bukan logout', () => {
    expect(resolveAuthGlobalLimit('POST', '/auth/login')).toBe('credential');
    expect(resolveAuthGlobalLimit('POST', '/auth/2fa/verify')).toBe('credential');
    expect(resolveAuthGlobalLimit('POST', '/auth/logout')).toBe('skip');
    expect(resolveAuthGlobalLimit('POST', '/auth/impersonate/stop')).toBe('skip');
  });

  it('GET probe sesi memakai bucket read, GET lain dilewati', () => {
    expect(resolveAuthGlobalLimit('GET', '/auth/me')).toBe('read');
    expect(resolveAuthGlobalLimit('GET', '/auth/invitation/verify')).toBe('read');
    expect(resolveAuthGlobalLimit('GET', '/auth/google/url')).toBe('skip');
  });
});
