/**
 * Menentukan perlakuan limiter global `/auth/*` untuk sebuah request.
 * Pure function agar mudah diuji tanpa database.
 *
 * - `credential`: dihitung ke bucket global per-IP (POST kredensial).
 * - `read`: endpoint GET yang menyentuh DB; memakai bucket read terpisah.
 * - `skip`: tidak dihitung sama sekali (logout, SSO URL, dsb).
 */
export type AuthGlobalLimitDecision = 'credential' | 'read' | 'skip';

const READ_PATHS = ['/auth/me', '/auth/invitation/verify'];
const SKIP_PATHS = ['/auth/logout', '/auth/impersonate/stop', '/auth/clear-rate-limit'];

export function resolveAuthGlobalLimit(method: string, pathname: string): AuthGlobalLimitDecision {
  if (method.toUpperCase() === 'GET') {
    return READ_PATHS.some((path) => pathname.endsWith(path)) ? 'read' : 'skip';
  }

  if (SKIP_PATHS.some((path) => pathname.endsWith(path))) {
    return 'skip';
  }

  return 'credential';
}
