import { describe, expect, it } from 'bun:test';
import { buildOAuthState, getSafeRedirectUrl, parseOAuthState } from './auth-redirect';

describe('auth-redirect utils', () => {
  describe('getSafeRedirectUrl', () => {
    it('menerima path relatif yang valid seperti halaman enrol rombel', () => {
      expect(getSafeRedirectUrl('/rombel/enroll/abc123token')).toBe('/rombel/enroll/abc123token');
      expect(getSafeRedirectUrl('/dashboard')).toBe('/dashboard');
      expect(getSafeRedirectUrl('/mahasiswa/krs?semester=2')).toBe('/mahasiswa/krs?semester=2');
    });

    it('menolak URL eksternal, protocol-relative, dan skema berbahaya (pencegahan Open Redirect)', () => {
      expect(getSafeRedirectUrl('https://evil.com')).toBeNull();
      expect(getSafeRedirectUrl('http://evil.com/rombel/enroll/123')).toBeNull();
      expect(getSafeRedirectUrl('//evil.com/path')).toBeNull();
      expect(getSafeRedirectUrl('/\\evil.com')).toBeNull();
      expect(getSafeRedirectUrl('javascript:alert(1)')).toBeNull();
      expect(getSafeRedirectUrl('/javascript:alert(1)')).toBeNull();
      expect(getSafeRedirectUrl('')).toBeNull();
      expect(getSafeRedirectUrl(undefined)).toBeNull();
      expect(getSafeRedirectUrl(null)).toBeNull();
    });
  });

  describe('buildOAuthState & parseOAuthState', () => {
    it('mengkodekan dan mendekodekan URL redirect rombel dengan benar', () => {
      const target = '/rombel/enroll/dok-1c-w15-token';
      const state = buildOAuthState(target);
      expect(state).toBe('redirect:%2Frombel%2Fenroll%2Fdok-1c-w15-token');

      const parsed = parseOAuthState(state);
      expect(parsed.isCbt).toBe(false);
      expect(parsed.redirectUrl).toBe(target);
    });

    it('mendukung state cbt untuk portal ujian CBT', () => {
      const state = buildOAuthState(null, true);
      expect(state).toBe('cbt');

      const parsed = parseOAuthState('cbt');
      expect(parsed.isCbt).toBe(true);
      expect(parsed.redirectUrl).toBe('/cbt/login');
    });

    it('mengembalikan default sso bila tidak ada redirectUrl', () => {
      const state = buildOAuthState(null);
      expect(state).toBe('sso');

      const parsed = parseOAuthState(state);
      expect(parsed.isCbt).toBe(false);
      expect(parsed.redirectUrl).toBeNull();
    });

    it('menolak payload berbahaya di dalam parameter state redirect:', () => {
      const parsed = parseOAuthState('redirect:https%3A%2F%2Fevil.com');
      expect(parsed.redirectUrl).toBeNull();
      expect(parsed.isCbt).toBe(false);
    });
  });
});

