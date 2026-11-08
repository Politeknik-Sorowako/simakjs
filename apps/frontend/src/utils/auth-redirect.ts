const AUTH_REDIRECT_STORAGE_KEY = 'simak_auth_redirect_url';

/**
 * Memvalidasi bahwa URL target redirect merupakan path relatif internal yang aman
 * untuk mencegah kerentanan Open Redirect (diawali '/', bukan '//', tanpa skema/backslash).
 */
export function getSafeRedirectUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }
  if (trimmed.includes('://') || trimmed.includes('\\')) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('/javascript:') || lower.startsWith('/data:') || lower.startsWith('/vbscript:')) {
    return null;
  }
  return trimmed;
}

/**
 * Membentuk string parameter `state` untuk OAuth Google yang membawa informasi
 * tujuan redirect atau konteks portal (mis. CBT).
 */
export function buildOAuthState(redirectUrl?: string | null, isCbt = false): string {
  if (isCbt) return 'cbt';
  const safeRedirect = getSafeRedirectUrl(redirectUrl);
  if (safeRedirect) {
    return `redirect:${encodeURIComponent(safeRedirect)}`;
  }
  return 'sso';
}

/**
 * Mengekstrak informasi tujuan redirect dan flag CBT dari parameter `state` OAuth Google.
 */
export function parseOAuthState(state?: string | null): { redirectUrl: string | null; isCbt: boolean } {
  if (!state || typeof state !== 'string') {
    return { redirectUrl: null, isCbt: false };
  }
  if (state === 'cbt' || state.startsWith('cbt:')) {
    const customPath = state.startsWith('cbt:') ? getSafeRedirectUrl(state.slice(4)) : null;
    return { redirectUrl: customPath || '/cbt/login', isCbt: true };
  }
  if (state.startsWith('redirect:')) {
    try {
      const decoded = decodeURIComponent(state.slice(9));
      return { redirectUrl: getSafeRedirectUrl(decoded), isCbt: false };
    } catch {
      return { redirectUrl: null, isCbt: false };
    }
  }
  const directSafe = getSafeRedirectUrl(state);
  if (directSafe) {
    return { redirectUrl: directSafe, isCbt: false };
  }
  return { redirectUrl: null, isCbt: false };
}

/**
 * Menyimpan URL redirect aman ke sessionStorage sebagai fallback lintas-redirect OAuth/2FA.
 */
export function setStoredRedirectUrl(url?: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const safeUrl = getSafeRedirectUrl(url);
    if (safeUrl) {
      sessionStorage.setItem(AUTH_REDIRECT_STORAGE_KEY, safeUrl);
    } else {
      sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika sessionStorage tidak tersedia (mis. mode privat ketat)
  }
}

/**
 * Mengambil dan memvalidasi URL redirect yang tersimpan di sessionStorage.
 */
export function getStoredRedirectUrl(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return getSafeRedirectUrl(sessionStorage.getItem(AUTH_REDIRECT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/**
 * Menghapus URL redirect yang tersimpan di sessionStorage setelah digunakan.
 */
export function clearStoredRedirectUrl(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
  } catch {
    // Abaikan
  }
}

