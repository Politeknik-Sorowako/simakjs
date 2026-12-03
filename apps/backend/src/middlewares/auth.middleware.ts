import { Elysia } from 'elysia';
import { jwtPlugin } from '../plugins/jwt.plugin';
import { isSessionClaimsValid } from '../utils/session-token';
import type { UserPayload, UserRole } from '../utils/types';

export const authMiddleware = new Elysia({ name: 'auth-middleware' }).use(jwtPlugin).derive({ as: 'global' }, (ctx) => {
  return {
    getCurrentUser: async (): Promise<UserPayload | null> => {
      const cookieToken = ctx.cookie?.access_token?.value;
      const authHeader = ctx.headers['authorization'];
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

      // Cookie adalah sumber kebenaran (cookie-only auth). Header Bearer hanya jalur
      // legacy/API-client dan tidak boleh membayangi sesi cookie yang valid. Tanpa ini,
      // token lama di localStorage dapat membuat halaman CBT memakai identitas pengguna
      // yang salah (mis. daftar sesi proctor kosong di profil browser normal).
      const candidates = [cookieToken, bearerToken].filter((t): t is string => typeof t === 'string' && t.length > 0);

      for (const token of candidates) {
        try {
          const payload = await ctx.jwt.verify(token);
          if (!(await isSessionClaimsValid(payload))) continue;
          const base = payload as unknown as { role: UserRole; roles?: unknown };
          const roles: UserRole[] = Array.isArray(base.roles) && base.roles.length > 0 ? base.roles : [base.role];
          return { ...(payload as unknown as UserPayload), roles };
        } catch {
          // Token kandidat tidak valid/kedaluwarsa; coba kandidat berikutnya.
        }
      }

      return null;
    },
  };
});
