import { API_URL } from './api';
import { applyRefreshedToken } from './token';

/**
 * Fetch khusus modul CBT.
 *
 * Autentikasi memakai cookie httpOnly (`credentials: 'include'`) tanpa header
 * Authorization. Aplikasi sudah cookie-only; menyisipkan token dari localStorage
 * membuat sesi bisa "tertutup" oleh token legacy yang kedaluwarsa (gejala: daftar
 * sesi CBT kosong di profil browser normal tetapi normal di mode private).
 */
export async function cbtFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const isForm = init.body instanceof FormData;
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Accept: '*/*',
      ...(isForm || init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(init.headers || {}),
    },
  });
  applyRefreshedToken(response);
  return response;
}
