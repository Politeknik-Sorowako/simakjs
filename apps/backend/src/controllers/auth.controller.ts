import { eq, sql } from 'drizzle-orm';
import { Resend } from 'resend';
import { users } from '../models/schema';
import { AccountActivationService } from '../services/account-activation.service';
import { AuthService } from '../services/auth.service';
import { EmailOtpService } from '../services/email-otp.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { SsoService } from '../services/sso.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { TwoFactorService } from '../services/two-factor.service';
import { resolveAuthGlobalLimit } from '../utils/auth-rate-limit-paths';
import { db } from '../utils/db';
import { getEmailFrom } from '../utils/email';
import { isValidNormalizedEmail, normalizeEmailInput } from '../utils/email-normalize';
import { getFrontendBaseUrl } from '../utils/frontend-url';
import { escapeHtml } from '../utils/html-escape';
import { PasswordValidationError, validatePassword } from '../utils/password-policy';
import { createRateLimiter, rateLimitMessage, sweepAllRateLimiters } from '../utils/rate-limit';
import { isSuperAdmin, isSuperAdminOrAdmin } from '../utils/role';
import { verifyTurnstile } from '../utils/turnstile';
import type { AuthContext } from '../utils/types';

const TWO_FA_INTERIM_TTL_SECONDS = 10 * 60;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const FORGOT_MAX_ATTEMPTS = 3;
const REGISTER_MAX_ATTEMPTS = 5;
const RESEND_MAX_ATTEMPTS = 3;
const RESET_MAX_ATTEMPTS = 5;
const ACTIVATE_MAX_ATTEMPTS = 10;
/**
 * Plafon langit-langit per-IP untuk endpoint kredensial. Sengaja longgar:
 * satu laboratorium bisa berbagi satu IP publik (NAT), sehingga 60 request
 * membuat seluruh ruangan terkunci. GET (/auth/me) tidak dihitung.
 */
const AUTH_GLOBAL_MAX_ATTEMPTS = 300;

const rateLimitEnabled = process.env.NODE_ENV !== 'test';

const loginRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: LOGIN_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const forgotRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: FORGOT_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const registerRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: REGISTER_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const resendRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: RESEND_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const resetRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: RESET_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const activateRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: ACTIVATE_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
const authGlobalRateLimit = createRateLimiter({
  windowMs: RATE_LIMIT_WINDOW_MS,
  maxAttempts: AUTH_GLOBAL_MAX_ATTEMPTS,
  enabled: rateLimitEnabled,
});
/** Plafon terpisah untuk GET yang menyentuh DB (probe sesi & verifikasi undangan). */
const authReadRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxAttempts: 120,
  enabled: rateLimitEnabled,
});

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

function rateLimitKey(prefix: string, request: Request, email: string): string {
  return `${prefix}:${getClientIp(request)}:${email.toLowerCase().trim()}`;
}

// Bersihkan entri kedaluwarsa agar Map tidak bocor tak terbatas.
let rateLimitSweepTimer: ReturnType<typeof setInterval> | undefined;
function ensureRateLimitSweep() {
  if (rateLimitSweepTimer) return;
  rateLimitSweepTimer = setInterval(() => {
    sweepAllRateLimiters();
  }, RATE_LIMIT_WINDOW_MS);
  if (rateLimitSweepTimer.unref) rateLimitSweepTimer.unref();
}

/** Rate-limit endpoint aksi (forgot/reset/resend/register) — hitung tiap request. */
function consumeRateLimit(
  limiter: ReturnType<typeof createRateLimiter>,
  prefix: string,
  request: Request,
  email: string,
): { limited: boolean; retryAfter?: number } {
  ensureRateLimitSweep();
  return limiter.consume(rateLimitKey(prefix, request, email));
}

export class AuthController {
  /**
   * Rate-limit global per-IP untuk seluruh endpoint /auth/* — plafon langit-langit
   * agar rotasi email/IP tidak membypass limiter per-endpoint.
   */
  static checkAuthGlobalRateLimit(request: Request): { limited: boolean; retryAfter?: number } {
    const path = new URL(request.url).pathname;
    const decision = resolveAuthGlobalLimit(request.method, path);

    if (decision === 'skip') return { limited: false };

    ensureRateLimitSweep();
    if (decision === 'read') {
      return authReadRateLimit.consume(`authRead:${getClientIp(request)}:`);
    }
    return authGlobalRateLimit.consume(`authGlobal:${getClientIp(request)}:`);
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async logout({ set, cookie }: AuthContext): Promise<any> {
    if (cookie?.access_token) {
      cookie.access_token.remove();
    }
    set.status = 200;
    return { message: 'Logout berhasil' };
  }

  /**
   * Profil sesi yang sedang aktif, di-resolve dari cookie access_token (httpOnly)
   * maupun header Authorization. Endpoint ini menjadi sumber kebenaran frontend
   * untuk cookie-only auth: kembalikan identitas user + `exp` sesi (epoch detik)
   * untuk keperluan idle timer tanpa perlu menyimpan token di client.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async me({ getCurrentUser, jwt, headers, cookie, set }: AuthContext & { jwt: any }): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }

    const authHeader = headers?.['authorization'];
    const rawToken = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : cookie?.access_token?.value;
    let exp: number | undefined;
    if (typeof rawToken === 'string') {
      try {
        const payload = (await jwt.verify(rawToken)) as { exp?: number } | null;
        exp = payload?.exp;
      } catch {
        exp = undefined;
      }
    }

    const userResponse: Record<string, unknown> = {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      roles: user.roles,
      mustChangePassword: user.mustChangePassword,
      isGlobalScope: user.isGlobalScope ?? false,
      // Scope prodi efektif agar frontend bisa menyaring pilihan prodi
      // (null = akses global, array = prodi yang boleh diakses).
      prodiIds: await ProdiScopeService.getEffectiveProdiScopeIds(user),
    };
    if (user.impersonator) {
      userResponse.impersonator = user.impersonator;
    }
    return { user: userResponse, exp: typeof exp === 'number' ? exp : null };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async register({ body, set, request }: AuthContext): Promise<any> {
    const regResult = consumeRateLimit(registerRateLimit, 'register', request, body.email);
    if (regResult.limited) {
      set.status = 429;
      return {
        error: rateLimitMessage('percobaan pendaftaran', regResult.retryAfter),
        retryAfter: regResult.retryAfter,
      };
    }

    const turnstile = await verifyTurnstile(
      (body as { turnstileToken?: string })?.turnstileToken,
      getClientIp(request),
    );
    if (!turnstile.ok) {
      set.status = 400;
      return { error: turnstile.error };
    }

    if (!(await SystemParameterService.isRegistrationEnabled())) {
      set.status = 403;
      return { error: 'Registrasi akun baru sedang dinonaktifkan oleh admin.' };
    }
    const allowedRoles: string[] = ['dosen', 'mahasiswa', 'guest'];
    if (body.role && !allowedRoles.includes(body.role)) {
      set.status = 403;
      return { error: 'Registrasi dengan role tersebut tidak diizinkan.' };
    }
    try {
      const user = await AuthService.register(body.email, body.password, body.nama, body.role);
      set.status = 201;
      return {
        message: 'Registrasi berhasil. Silakan cek email Anda untuk mengaktifkan akun.',
        user,
      };
    } catch (e) {
      if (e instanceof PasswordValidationError) {
        set.status = 422;
        return { error: e.message };
      }
      set.status = 400;
      return { error: 'Email sudah terdaftar' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async login({ body, jwt, set, cookie, request }: AuthContext & { jwt: any }): Promise<any> {
    const normalizedEmail = normalizeEmailInput(body.email);
    const loginKey = rateLimitKey('login', request, normalizedEmail);
    ensureRateLimitSweep();
    const loginResult = loginRateLimit.isLimited(loginKey);
    if (loginResult.limited) {
      set.status = 429;
      return {
        error: rateLimitMessage('percobaan login', loginResult.retryAfter),
        retryAfter: loginResult.retryAfter,
      };
    }

    // Turnstile di login bersifat opsional via konfigurasi admin.
    const loginTurnstile = await SystemParameterService.isLoginTurnstileEnabled();
    if (loginTurnstile) {
      const turnstile = await verifyTurnstile(
        (body as { turnstileToken?: string })?.turnstileToken,
        getClientIp(request),
      );
      if (!turnstile.ok) {
        set.status = 400;
        return { error: turnstile.error };
      }
    }

    if (!normalizedEmail || !isValidNormalizedEmail(normalizedEmail)) {
      loginRateLimit.record(loginKey);
      set.status = 401;
      return { error: 'Email atau password salah' };
    }

    const user = await AuthService.validateUser(normalizedEmail, body.password);
    if (!user) {
      loginRateLimit.record(loginKey);
      set.status = 401;
      return { error: 'Email atau password salah' };
    }
    if (!user.isActive) {
      set.status = 403;
      return { error: 'Akun Anda belum diaktifkan' };
    }

    if (user.twoFactorEnabled) {
      loginRateLimit.reset(loginKey);
      const now = Math.floor(Date.now() / 1000);
      const twoFactorToken = await jwt.sign({
        id: user.id,
        stage: '2fa_required',
        iat: now,
        exp: now + TWO_FA_INTERIM_TTL_SECONDS,
      });
      set.status = 200;
      return {
        requires2FA: true,
        twoFactorToken,
        message: 'Verifikasi 2FA diperlukan.',
      };
    }

    const sessionDurationSeconds = await SystemParameterService.getSessionDurationSeconds();
    const sessionEpoch = await SystemParameterService.getSessionEpoch();
    const now = Math.floor(Date.now() / 1000);
    const token = await jwt.sign({
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      roles: user.roles,
      mustChangePassword: user.mustChangePassword,
      isGlobalScope: user.isGlobalScope ?? false,
      sessEpoch: sessionEpoch,
      iat: now,
      exp: now + sessionDurationSeconds,
    });

    if (cookie?.access_token) {
      cookie.access_token.set({
        value: token,
        httpOnly: true,
        secure: process.env.NODE_ENV !== 'development',
        path: '/',
        sameSite: 'strict',
        maxAge: sessionDurationSeconds,
      });
    }

    loginRateLimit.reset(loginKey);

    set.status = 200;
    const userResponse: Record<string, unknown> = {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      roles: user.roles,
      mustChangePassword: user.mustChangePassword,
      twoFactorEnabled: user.twoFactorEnabled ?? false,
    };
    if (user.theme) userResponse.theme = user.theme;
    if (user.avatar) userResponse.avatar = user.avatar;
    return {
      message: 'Login berhasil',
      token,
      user: userResponse,
    };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async googleAuthUrl({ query, set }: AuthContext & { query?: { state?: string } }): Promise<any> {
    try {
      const state = query?.state || 'sso';
      const url = SsoService.getGoogleAuthUrl(state);
      set.status = 200;
      return { url };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghasilkan URL autentikasi Google' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async googleCallback({ body, jwt, set, cookie }: AuthContext & { jwt: any }): Promise<any> {
    try {
      const code = (body as { code?: string })?.code;
      if (!code) {
        set.status = 400;
        return { error: 'Kode otorisasi Google wajib diisi.' };
      }

      const googleUser = await SsoService.exchangeCodeForGoogleUser(code);
      const user = await SsoService.findOrCreateGoogleUser(googleUser);

      if (!user.isActive) {
        set.status = 403;
        return { error: 'Akun Anda belum aktif.', email: user.email, needsActivation: true };
      }

      if (user.twoFactorEnabled) {
        const now = Math.floor(Date.now() / 1000);
        const twoFactorToken = await jwt.sign({
          id: user.id,
          stage: '2fa_required',
          iat: now,
          exp: now + TWO_FA_INTERIM_TTL_SECONDS,
        });
        set.status = 200;
        return {
          requires2FA: true,
          twoFactorToken,
          message: 'Verifikasi 2FA diperlukan.',
        };
      }

      const sessionDurationSeconds = await SystemParameterService.getSessionDurationSeconds();
      const sessionEpoch = await SystemParameterService.getSessionEpoch();
      const now = Math.floor(Date.now() / 1000);
      const token = await jwt.sign({
        id: user.id,
        email: user.email,
        nama: user.nama,
        role: user.role,
        roles: user.roles,
        mustChangePassword: user.mustChangePassword,
        isGlobalScope: user.isGlobalScope ?? false,
        sessEpoch: sessionEpoch,
        iat: now,
        exp: now + sessionDurationSeconds,
      });

      if (cookie?.access_token) {
        cookie.access_token.set({
          value: token,
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          path: '/',
          sameSite: 'strict',
          maxAge: sessionDurationSeconds,
        });
      }

      set.status = 200;
      return {
        message: 'Login Google berhasil',
        token,
        user: {
          id: user.id,
          email: user.email,
          nama: user.nama,
          role: user.role,
          roles: user.roles,
          mustChangePassword: user.mustChangePassword,
          theme: user.theme,
          avatar: user.avatar,
          twoFactorEnabled: user.twoFactorEnabled ?? false,
        },
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses login Google Workspace.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async activateAccount({ body, set, request }: AuthContext): Promise<any> {
    try {
      const payload = body as { email?: string; otp?: string; token?: string; password?: string };
      const rawEmail = payload?.email;
      const email = rawEmail ? normalizeEmailInput(rawEmail) : undefined;
      const otp = payload?.otp;
      const token = payload?.token;
      const password = payload?.password;

      const actResult = consumeRateLimit(activateRateLimit, 'activate', request, email || '');
      if (actResult.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan aktivasi', actResult.retryAfter),
          retryAfter: actResult.retryAfter,
        };
      }

      if (password !== undefined && password.length > 0) {
        const passwordError = validatePassword(password);
        if (passwordError) {
          set.status = 400;
          return { error: passwordError };
        }
      }

      // If OTP pattern
      if (email && otp) {
        if (!isValidNormalizedEmail(email)) {
          set.status = 400;
          return { error: 'Format email atau username tidak valid.' };
        }

        const verifyRes = await EmailOtpService.verifyOtp(email, otp, 'activation');
        if (!verifyRes.valid) {
          set.status = 400;
          return { error: verifyRes.message };
        }

        const now = new Date();
        const updatePayload: {
          isActive: boolean;
          invitationStatus: string;
          invitationAcceptedAt: Date;
          password?: string;
          mustChangePassword?: boolean;
        } = {
          isActive: true,
          invitationStatus: 'teraktivasi',
          invitationAcceptedAt: now,
        };

        if (password !== undefined && password.length > 0) {
          updatePayload.password = await AuthService.hashPassword(password);
          updatePayload.mustChangePassword = false;
        }

        // Set user active (dan simpan kata sandi baru bila diisi)
        await db.update(users).set(updatePayload).where(sql`lower(${users.email}) = ${email}`);
        set.status = 200;
        return {
          message:
            password && password.length > 0
              ? 'Akun Anda berhasil diaktifkan dan kata sandi telah disimpan. Silakan login.'
              : 'Akun Anda berhasil diaktifkan. Silakan login.',
          email,
        };
      }

      if (!token) {
        set.status = 400;
        return { error: 'Email & kode OTP 6-digit atau tautan aktivasi wajib diisi.' };
      }

      const result = await AccountActivationService.verifyActivationToken(token, password);
      set.status = 200;
      return {
        message:
          password && password.length > 0
            ? 'Akun Anda berhasil diaktifkan dan kata sandi telah disimpan. Silakan login.'
            : 'Akun Anda berhasil diaktifkan. Silakan login.',
        email: result.email,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengaktifkan akun.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async resendActivation({ body, set, request }: AuthContext): Promise<any> {
    try {
      const rawEmail = (body as { email?: string })?.email;
      const email = normalizeEmailInput(rawEmail);
      if (!email) {
        set.status = 400;
        return { error: 'Email atau username wajib diisi.' };
      }
      if (!isValidNormalizedEmail(email)) {
        set.status = 400;
        return { error: 'Format email atau username tidak valid.' };
      }

      const resendResult = consumeRateLimit(resendRateLimit, 'resend', request, email);
      if (resendResult.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan kirim ulang', resendResult.retryAfter),
          retryAfter: resendResult.retryAfter,
        };
      }

      const turnstile = await verifyTurnstile(
        (body as { turnstileToken?: string })?.turnstileToken,
        getClientIp(request),
      );
      if (!turnstile.ok) {
        set.status = 400;
        return { error: turnstile.error };
      }

      const activationRes = await AccountActivationService.sendUnifiedActivationEmail(email);
      if (!activationRes.success) {
        set.status = activationRes.cooldownRemaining ? 400 : 500;
        return {
          error: activationRes.message,
          ...(activationRes.cooldownRemaining ? { cooldownRemaining: activationRes.cooldownRemaining } : {}),
        };
      }

      set.status = 200;
      return {
        message: activationRes.message,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal mengirim ulang email aktivasi.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async forgotPassword({ body, set, request }: AuthContext): Promise<any> {
    try {
      const rawEmail = (body as { email?: string })?.email;
      const email = normalizeEmailInput(rawEmail);
      if (!email) {
        set.status = 400;
        return { error: 'Email atau username wajib diisi' };
      }
      if (!isValidNormalizedEmail(email)) {
        set.status = 400;
        return { error: 'Format email atau username tidak valid.' };
      }

      const forgotResult = consumeRateLimit(forgotRateLimit, 'forgot', request, email);
      if (forgotResult.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan reset password', forgotResult.retryAfter),
          retryAfter: forgotResult.retryAfter,
        };
      }

      const turnstile = await verifyTurnstile(
        (body as { turnstileToken?: string })?.turnstileToken,
        getClientIp(request),
      );
      if (!turnstile.ok) {
        set.status = 400;
        return { error: turnstile.error };
      }

      const otpResult = await EmailOtpService.generateAndSendOtp(email, 'password_reset');
      if (!otpResult.success) {
        set.status = 400;
        return { error: otpResult.message, cooldownRemaining: otpResult.cooldownRemaining };
      }

      // Trigger legacy token reset link as fallback
      await AuthService.createPasswordResetForEmail(email);

      return { message: otpResult.message };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memproses permintaan reset password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async resetPassword({ body, set, request }: AuthContext): Promise<any> {
    try {
      const rawEmail = (body as { email?: string; otp?: string; token?: string; password?: string })?.email;
      const email = rawEmail ? normalizeEmailInput(rawEmail) : undefined;
      const otp = (body as { email?: string; otp?: string; token?: string; password?: string })?.otp;
      const token = (body as { email?: string; otp?: string; token?: string; password?: string })?.token;
      const password = (body as { email?: string; otp?: string; token?: string; password?: string })?.password;

      if (!password) {
        set.status = 400;
        return { error: 'Password baru wajib diisi' };
      }

      const resetResult = consumeRateLimit(resetRateLimit, 'reset', request, email || '');
      if (resetResult.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan reset password', resetResult.retryAfter),
          retryAfter: resetResult.retryAfter,
        };
      }

      const passwordError = validatePassword(password);
      if (passwordError) {
        set.status = 400;
        return { error: passwordError };
      }

      // If OTP mode
      if (email && otp) {
        if (!isValidNormalizedEmail(email)) {
          set.status = 400;
          return { error: 'Format email atau username tidak valid.' };
        }

        const verifyRes = await EmailOtpService.verifyOtp(email, otp, 'password_reset');
        if (!verifyRes.valid) {
          set.status = 400;
          return { error: verifyRes.message };
        }

        const user = await AuthService.findByEmail(email);
        if (!user) {
          set.status = 404;
          return { error: 'Pengguna tidak ditemukan' };
        }

        const hashedPassword = await AuthService.hashPassword(password);
        await AuthService.updatePassword(user.id, hashedPassword);
        return { message: 'Password Anda berhasil diubah. Silakan login kembali.' };
      }

      if (!token) {
        set.status = 400;
        return { error: 'Token atau kode OTP 6-digit wajib diisi' };
      }

      const resetRecord = await AuthService.getPasswordReset(token);
      if (!resetRecord) {
        set.status = 400;
        return { error: 'Token reset password tidak valid atau kedaluwarsa' };
      }

      if (resetRecord.expiresAt < new Date()) {
        await AuthService.deletePasswordReset(resetRecord.id);
        set.status = 400;
        return { error: 'Token reset password telah kedaluwarsa' };
      }

      const user = await AuthService.findByEmail(resetRecord.email);
      if (!user) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      const hashedPassword = await AuthService.hashPassword(password);
      await AuthService.updatePassword(user.id, hashedPassword);
      await AuthService.deletePasswordReset(resetRecord.id);

      return { message: 'Password Anda berhasil diubah. Silakan login kembali.' };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal menyetel ulang password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async twoFactorSetup({ set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const { secret, otpauthUri } = TwoFactorService.generateSecret(currentUser.email);
      const qrCodeUrl = await TwoFactorService.generateQrCode(otpauthUri);

      set.status = 200;
      return { secret, qrCodeUrl, otpauthUri };
    } catch (err: unknown) {
      set.status = 500;
      return { error: 'Gagal menyiapkan 2FA.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async twoFactorEnable({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const secret = (body as { secret?: string; code?: string })?.secret;
      const code = (body as { secret?: string; code?: string })?.code;

      if (!secret || !code) {
        set.status = 400;
        return { error: 'Secret dan kode 6-digit wajib diisi.' };
      }

      const isValid = TwoFactorService.verifyTotp(code, secret);
      if (!isValid) {
        set.status = 400;
        return { error: 'Kode 6-digit TOTP tidak valid. Pastikan waktu di perangkat Anda sesuai.' };
      }

      const { plainCodes, hashedCodes } = await TwoFactorService.generateRecoveryCodes();

      await db
        .update(users)
        .set({
          twoFactorEnabled: true,
          twoFactorSecret: secret,
          twoFactorRecoveryCodes: hashedCodes,
        })
        .where(eq(users.id, currentUser.id));

      set.status = 200;
      return {
        message: 'Autentikasi Dua Faktor (2FA) berhasil diaktifkan.',
        recoveryCodes: plainCodes,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: 'Gagal mengaktifkan 2FA.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async twoFactorDisable({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu.' };
      }

      const password = (body as { password?: string; code?: string })?.password;
      const code = (body as { password?: string; code?: string })?.code;

      if (!password || !code) {
        set.status = 400;
        return { error: 'Kata sandi dan kode 6-digit wajib diisi.' };
      }

      const [fullUser] = await db.select().from(users).where(eq(users.id, currentUser.id)).limit(1);
      if (!fullUser) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan.' };
      }

      const isMatch = await Bun.password.verify(password, fullUser.password);
      if (!isMatch) {
        set.status = 400;
        return { error: 'Kata sandi Anda salah.' };
      }

      if (!fullUser.twoFactorSecret) {
        set.status = 400;
        return { error: '2FA belum diaktifkan.' };
      }

      const isValid = TwoFactorService.verifyTotp(code, fullUser.twoFactorSecret);
      if (!isValid) {
        set.status = 400;
        return { error: 'Kode 6-digit TOTP tidak valid.' };
      }

      await db
        .update(users)
        .set({
          twoFactorEnabled: false,
          twoFactorSecret: null,
          twoFactorRecoveryCodes: [],
        })
        .where(eq(users.id, currentUser.id));

      set.status = 200;
      return { message: 'Autentikasi Dua Faktor (2FA) telah dinonaktifkan.' };
    } catch (err: unknown) {
      set.status = 500;
      return { error: 'Gagal menonaktifkan 2FA.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async twoFactorVerifyLogin({ body, jwt, set, cookie }: AuthContext & { jwt: any }): Promise<any> {
    try {
      const twoFactorToken = (body as { twoFactorToken?: string; code?: string; isRecovery?: boolean })?.twoFactorToken;
      const code = (body as { twoFactorToken?: string; code?: string; isRecovery?: boolean })?.code;
      const isRecovery = (body as { twoFactorToken?: string; code?: string; isRecovery?: boolean })?.isRecovery;

      if (!twoFactorToken || !code) {
        set.status = 400;
        return { error: 'Token 2FA dan kode wajib diisi.' };
      }

      const payload = await jwt.verify(twoFactorToken);
      if (!payload || payload.stage !== '2fa_required' || !payload.id) {
        set.status = 401;
        return { error: 'Sesi 2FA tidak valid atau telah kedaluwarsa. Silakan login kembali.' };
      }

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.id as number))
        .limit(1);
      if (!user || !user.isActive) {
        set.status = 401;
        return { error: 'Pengguna tidak ditemukan atau tidak aktif.' };
      }

      let isVerified = false;
      if (isRecovery) {
        isVerified = await TwoFactorService.verifyAndConsumeRecoveryCode(user.id, code);
      } else if (user.twoFactorSecret) {
        isVerified = TwoFactorService.verifyTotp(code, user.twoFactorSecret);
      }

      if (!isVerified) {
        set.status = 400;
        return {
          error: isRecovery ? 'Kode pemulihan backup tidak valid atau sudah digunakan.' : 'Kode 6-digit TOTP salah.',
        };
      }

      const roles = await AuthService.getRolesForUser(user.id);
      const sessionDurationSeconds = await SystemParameterService.getSessionDurationSeconds();
      const sessionEpoch = await SystemParameterService.getSessionEpoch();
      const now = Math.floor(Date.now() / 1000);
      const token = await jwt.sign({
        id: user.id,
        email: user.email,
        nama: user.nama,
        role: user.role,
        roles,
        mustChangePassword: user.mustChangePassword,
        isGlobalScope: user.isGlobalScope ?? false,
        sessEpoch: sessionEpoch,
        iat: now,
        exp: now + sessionDurationSeconds,
      });

      if (cookie?.access_token) {
        cookie.access_token.set({
          value: token,
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          path: '/',
          sameSite: 'strict',
          maxAge: sessionDurationSeconds,
        });
      }

      set.status = 200;
      const userResponse: Record<string, unknown> = {
        id: user.id,
        email: user.email,
        nama: user.nama,
        role: user.role,
        roles,
        mustChangePassword: user.mustChangePassword,
        twoFactorEnabled: true,
      };
      if (user.theme) userResponse.theme = user.theme;
      if (user.avatar) userResponse.avatar = user.avatar;

      return {
        message: 'Login 2FA berhasil',
        token,
        user: userResponse,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: 'Gagal memverifikasi 2FA.' };
    }
  }

  static async getResetTokenDetails({ params, set }: { params: { token: string }; set: { status: number } }) {
    try {
      const token = params.token;
      if (!token) {
        set.status = 400;
        return { error: 'Token wajib diisi' };
      }

      const resetRecord = await AuthService.getPasswordReset(token);
      if (!resetRecord) {
        set.status = 400;
        return { error: 'Token reset password tidak valid atau kedaluwarsa' };
      }

      if (resetRecord.expiresAt < new Date()) {
        await AuthService.deletePasswordReset(resetRecord.id);
        set.status = 400;
        return { error: 'Token reset password telah kedaluwarsa' };
      }

      return { email: resetRecord.email };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memverifikasi token reset password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async validateResetToken({ body, set, request }: AuthContext): Promise<any> {
    try {
      const token = (body as { token?: string })?.token;
      if (!token) {
        set.status = 400;
        return { error: 'Token wajib diisi' };
      }

      const validateResult = consumeRateLimit(resetRateLimit, 'reset', request, '');
      if (validateResult.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan validasi token', validateResult.retryAfter),
          retryAfter: validateResult.retryAfter,
        };
      }

      const resetRecord = await AuthService.getPasswordReset(token);
      if (!resetRecord) {
        set.status = 400;
        return { error: 'Token reset password tidak valid atau kedaluwarsa' };
      }

      if (resetRecord.expiresAt < new Date()) {
        await AuthService.deletePasswordReset(resetRecord.id);
        set.status = 400;
        return { error: 'Token reset password telah kedaluwarsa' };
      }

      return { email: resetRecord.email };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memverifikasi token reset password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async clearRateLimit({ body, request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!isSuperAdminOrAdmin(user)) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin.' };
    }

    const rawEmail = (body as { email?: string })?.email;
    const emailLower = normalizeEmailInput(rawEmail);
    if (!emailLower) {
      set.status = 400;
      return { error: 'Email wajib diisi' };
    }

    const requestedIp = (body as { ip?: string })?.ip?.trim();
    const targetIp = requestedIp || getClientIp(request);

    const loginCleared = loginRateLimit.clearWhere((key) => key.startsWith('login:') && key.endsWith(`:${emailLower}`));
    const forgotCleared = forgotRateLimit.clearWhere(
      (key) => key.startsWith('forgot:') && key.endsWith(`:${emailLower}`),
    );
    // Bucket global per-IP tidak lagi memakai email; tanpa ini admin tidak bisa
    // membuka lock seluruh jaringan setelah akumulasi percobaan.
    const globalCleared = authGlobalRateLimit.clearWhere((key) => key === `authGlobal:${targetIp}:`);

    if (loginCleared === 0 && forgotCleared === 0 && globalCleared === 0) {
      set.status = 404;
      return { error: 'Tidak ada rate limit aktif untuk email/IP tersebut.' };
    }

    return {
      message: 'Rate limit berhasil dibersihkan.',
      loginCleared: loginCleared > 0,
      forgotCleared: forgotCleared > 0,
      globalCleared: globalCleared > 0,
      ip: targetIp,
    };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async impersonate({ body, jwt, set, cookie, getCurrentUser }: AuthContext & { jwt: any }): Promise<any> {
    try {
      const caller = await getCurrentUser();
      if (!caller) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }

      if (!isSuperAdminOrAdmin(caller)) {
        set.status = 403;
        return { error: 'Akses ditolak. Fitur ini hanya untuk Admin atau Super Admin.' };
      }

      if (caller.impersonator) {
        set.status = 403;
        return { error: 'Tidak dapat melakukan penyamaran bertingkat (nested impersonation).' };
      }

      const targetId = Number((body as { userId?: number })?.userId);
      if (!targetId || Number.isNaN(targetId)) {
        set.status = 400;
        return { error: 'ID pengguna target wajib diisi.' };
      }

      if (targetId === caller.id) {
        set.status = 400;
        return { error: 'Tidak dapat melakukan penyamaran ke akun sendiri.' };
      }

      const targetUser = await AuthService.getUserForImpersonation(targetId);
      if (!targetUser) {
        set.status = 404;
        return { error: 'Pengguna target tidak ditemukan.' };
      }

      if (!targetUser.isActive) {
        set.status = 400;
        return { error: 'Akun pengguna target belum diaktifkan.' };
      }

      const isCallerSuper = isSuperAdmin(caller);
      const isTargetSuper = targetUser.role === 'super_admin' || targetUser.roles.includes('super_admin');
      const isTargetAdmin = targetUser.role === 'admin' || targetUser.roles.includes('admin');

      if (isTargetSuper) {
        set.status = 403;
        return { error: 'Tidak diizinkan melakukan penyamaran ke sesama Super Admin.' };
      }

      if (!isCallerSuper && isTargetAdmin) {
        set.status = 403;
        return { error: 'Admin tidak diizinkan melakukan penyamaran ke sesama Admin.' };
      }

      const sessionDurationSeconds = await SystemParameterService.getSessionDurationSeconds();
      const sessionEpoch = await SystemParameterService.getSessionEpoch();
      const now = Math.floor(Date.now() / 1000);

      const token = await jwt.sign({
        id: targetUser.id,
        email: targetUser.email,
        nama: targetUser.nama,
        role: targetUser.role,
        roles: targetUser.roles,
        mustChangePassword: false, // Bypass agar tidak terblokir di layar ganti password
        isGlobalScope: targetUser.isGlobalScope ?? false,
        impersonator: {
          id: caller.id,
          email: caller.email,
          nama: caller.nama,
          role: caller.role,
        },
        sessEpoch: sessionEpoch,
        iat: now,
        exp: now + sessionDurationSeconds,
      });

      if (cookie?.access_token) {
        cookie.access_token.set({
          value: token,
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          path: '/',
          sameSite: 'strict',
          maxAge: sessionDurationSeconds,
        });
      }

      set.status = 200;
      const userResponse: Record<string, unknown> = {
        id: targetUser.id,
        email: targetUser.email,
        nama: targetUser.nama,
        role: targetUser.role,
        roles: targetUser.roles,
        mustChangePassword: false,
        twoFactorEnabled: targetUser.twoFactorEnabled ?? false,
        impersonator: {
          id: caller.id,
          email: caller.email,
          nama: caller.nama,
          role: caller.role,
        },
      };
      if (targetUser.theme) userResponse.theme = targetUser.theme;
      if (targetUser.avatar) userResponse.avatar = targetUser.avatar;

      return {
        message: `Berhasil masuk sebagai ${targetUser.nama}`,
        token,
        user: userResponse,
      };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Terjadi kesalahan saat memulai penyamaran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async stopImpersonate({ jwt, set, cookie, getCurrentUser }: AuthContext & { jwt: any }): Promise<any> {
    try {
      const current = await getCurrentUser();
      if (!current) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }

      if (!current.impersonator) {
        set.status = 400;
        return { error: 'Anda tidak sedang berada dalam sesi penyamaran.' };
      }

      const adminId = current.impersonator.id;
      const adminEmail = current.impersonator.email;
      let adminUser = adminId ? await AuthService.getSuperAdminById(adminId) : null;
      if (!adminUser && adminEmail) {
        adminUser = await AuthService.getSuperAdminByEmail(adminEmail);
      }
      if (!adminUser) {
        set.status = 404;
        return { error: 'Akun Administrator asli tidak ditemukan.' };
      }

      if (!adminUser.isActive) {
        set.status = 403;
        return { error: 'Akun Administrator asli tidak aktif.' };
      }

      if (!isSuperAdminOrAdmin(adminUser)) {
        set.status = 403;
        return { error: 'Akun asal bukan lagi Admin atau Super Admin.' };
      }

      const sessionDurationSeconds = await SystemParameterService.getSessionDurationSeconds();
      const sessionEpoch = await SystemParameterService.getSessionEpoch();
      const now = Math.floor(Date.now() / 1000);

      const token = await jwt.sign({
        id: adminUser.id,
        email: adminUser.email,
        nama: adminUser.nama,
        role: adminUser.role,
        roles: adminUser.roles,
        mustChangePassword: adminUser.mustChangePassword,
        isGlobalScope: adminUser.isGlobalScope ?? false,
        sessEpoch: sessionEpoch,
        iat: now,
        exp: now + sessionDurationSeconds,
      });

      if (cookie?.access_token) {
        cookie.access_token.set({
          value: token,
          httpOnly: true,
          secure: process.env.NODE_ENV !== 'development',
          path: '/',
          sameSite: 'strict',
          maxAge: sessionDurationSeconds,
        });
      }

      set.status = 200;
      const userResponse: Record<string, unknown> = {
        id: adminUser.id,
        email: adminUser.email,
        nama: adminUser.nama,
        role: adminUser.role,
        roles: adminUser.roles,
        mustChangePassword: adminUser.mustChangePassword,
        twoFactorEnabled: adminUser.twoFactorEnabled ?? false,
      };
      if (adminUser.theme) userResponse.theme = adminUser.theme;
      if (adminUser.avatar) userResponse.avatar = adminUser.avatar;

      return {
        message: 'Berhasil kembali ke akun Admin',
        token,
        user: userResponse,
      };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Terjadi kesalahan saat mengakhiri penyamaran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async verifyInvitation({ query, set }: AuthContext): Promise<any> {
    try {
      const token = (query as { token?: string })?.token;
      if (!token) {
        set.status = 400;
        return { error: 'Token undangan wajib disertakan.' };
      }

      const { UserInvitationService } = await import('../services/user-invitation.service');
      const user = await UserInvitationService.verifyInvitationToken(token);

      set.status = 200;
      return {
        valid: true,
        user,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Token undangan tidak valid atau kedaluwarsa.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async acceptInvitation({ body, set }: AuthContext): Promise<any> {
    try {
      const token = (body as { token?: string; password?: string })?.token;
      const password = (body as { token?: string; password?: string })?.password;

      if (!token) {
        set.status = 400;
        return { error: 'Token undangan wajib diisi.' };
      }

      if (!password) {
        set.status = 400;
        return { error: 'Password baru wajib diisi.' };
      }

      const passwordError = validatePassword(password);
      if (passwordError) {
        set.status = 400;
        return { error: passwordError };
      }

      const { UserInvitationService } = await import('../services/user-invitation.service');
      const result = await UserInvitationService.acceptInvitation(token, password);

      set.status = 200;
      return {
        message: 'Akun Anda berhasil diaktifkan dan password baru telah disimpan. Silakan masuk.',
        email: result.email,
      };
    } catch (err: unknown) {
      set.status = 400;
      return { error: err instanceof Error ? err.message : 'Gagal memproses aktivasi undangan.' };
    }
  }
}
