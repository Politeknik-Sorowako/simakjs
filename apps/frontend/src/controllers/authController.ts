import { User } from '../contexts/AuthContext';
import {
  AccountInactiveError,
  eden,
  extractErrorText,
  getEdenErrorBody,
  getEdenErrorStatus,
  unwrap,
} from '../utils/eden';

export interface AuthResponse {
  token?: string;
  user?: User;
  requires2FA?: boolean;
  twoFactorToken?: string;
  message?: string;
}

type GenericEden<T> = Promise<{ data?: T; error?: unknown }>;

export const authController = {
  async login(email: string, password: string, turnstileToken?: string): Promise<AuthResponse> {
    return unwrap<AuthResponse>(
      eden.auth.login.post({
        email,
        password,
        ...(turnstileToken ? { turnstileToken } : {}),
      }) as unknown as GenericEden<AuthResponse>,
    );
  },

  async register(
    email: string,
    password: string,
    nama: string,
    role: string,
    turnstileToken?: string,
  ): Promise<{ message: string; user: User }> {
    const bodyRole = (['dosen', 'mahasiswa', 'guest'].includes(role) ? role : 'mahasiswa') as
      | 'dosen'
      | 'mahasiswa'
      | 'guest';
    return unwrap<{ message: string; user: User }>(
      eden.auth.register.post({
        nama,
        email,
        password,
        role: bodyRole,
        ...(turnstileToken ? { turnstileToken } : {}),
      }) as unknown as GenericEden<{ message: string; user: User }>,
    );
  },

  async getGoogleAuthUrl(state?: string): Promise<{ url: string }> {
    return unwrap<{ url: string }>(
      eden.auth.google.url.get({ $query: state ? { state } : {} }) as unknown as GenericEden<{ url: string }>,
    );
  },

  async googleCallback(code: string): Promise<AuthResponse> {
    const res = (await eden.auth.google.callback.post({ code })) as unknown as {
      data?: AuthResponse;
      error?: unknown;
    };
    if (res.error) {
      const status = getEdenErrorStatus(res.error);
      const body = getEdenErrorBody(res.error);
      if (status === 403 && body?.needsActivation === true && typeof body.email === 'string') {
        throw new AccountInactiveError(extractErrorText(res.error), body.email);
      }
      throw new Error(extractErrorText(res.error));
    }
    return res.data as AuthResponse;
  },

  async activateAccount(token: string, password?: string): Promise<{ message: string; email: string }> {
    return unwrap<{ message: string; email: string }>(
      eden.auth.activate.post({
        token,
        ...(password ? { password } : {}),
      }) as unknown as GenericEden<{ message: string; email: string }>,
    );
  },

  async activateAccountWithOtp(
    email: string,
    otp: string,
    password?: string,
  ): Promise<{ message: string; email: string }> {
    return unwrap<{ message: string; email: string }>(
      eden.auth.activate.post({
        email,
        otp,
        ...(password ? { password } : {}),
      }) as unknown as GenericEden<{ message: string; email: string }>,
    );
  },

  async resendActivation(email: string, turnstileToken?: string): Promise<{ message: string }> {
    return unwrap<{ message: string }>(
      eden.auth['resend-activation'].post({
        email,
        ...(turnstileToken ? { turnstileToken } : {}),
      }) as unknown as GenericEden<{ message: string }>,
    );
  },

  async twoFactorSetup(): Promise<{ secret: string; qrCodeUrl: string; otpauthUri: string }> {
    return unwrap<{ secret: string; qrCodeUrl: string; otpauthUri: string }>(
      eden.auth['2fa'].setup.post() as unknown as GenericEden<{
        secret: string;
        qrCodeUrl: string;
        otpauthUri: string;
      }>,
    );
  },

  async twoFactorEnable(secret: string, code: string): Promise<{ message: string; recoveryCodes: string[] }> {
    return unwrap<{ message: string; recoveryCodes: string[] }>(
      eden.auth['2fa'].enable.post({ secret, code }) as unknown as GenericEden<{
        message: string;
        recoveryCodes: string[];
      }>,
    );
  },

  async twoFactorDisable(password: string, code: string): Promise<{ message: string }> {
    return unwrap<{ message: string }>(
      eden.auth['2fa'].disable.post({ password, code }) as unknown as GenericEden<{ message: string }>,
    );
  },

  async twoFactorVerifyLogin(twoFactorToken: string, code: string, isRecovery?: boolean): Promise<AuthResponse> {
    return unwrap<AuthResponse>(
      eden.auth['2fa'].verify.post({ twoFactorToken, code, isRecovery }) as unknown as GenericEden<AuthResponse>,
    );
  },

  async forgotPassword(email: string, turnstileToken?: string): Promise<{ message: string }> {
    return unwrap<{ message: string }>(
      eden.auth['forgot-password'].post({
        email,
        ...(turnstileToken ? { turnstileToken } : {}),
      }) as unknown as GenericEden<{ message: string }>,
    );
  },

  async resetPassword(token: string, password: string): Promise<{ message: string }> {
    return unwrap<{ message: string }>(
      eden.auth['reset-password'].post({ token, password }) as unknown as GenericEden<{ message: string }>,
    );
  },

  async resetPasswordWithOtp(email: string, otp: string, password: string): Promise<{ message: string }> {
    return unwrap<{ message: string }>(
      eden.auth['reset-password'].post({ email, otp, password }) as unknown as GenericEden<{ message: string }>,
    );
  },

  async validateResetToken(token: string): Promise<{ email: string }> {
    return unwrap<{ email: string }>(
      eden.auth['reset-password']['validate'].post({ token }) as unknown as GenericEden<{ email: string }>,
    );
  },

  async clearRateLimit(email: string): Promise<{ message: string; loginCleared: boolean; forgotCleared: boolean }> {
    return unwrap<{ message: string; loginCleared: boolean; forgotCleared: boolean }>(
      eden.auth['clear-rate-limit'].post({ email }) as unknown as GenericEden<{
        message: string;
        loginCleared: boolean;
        forgotCleared: boolean;
      }>,
    );
  },

  async impersonate(userId: number): Promise<{ message: string; user: User; token: string }> {
    return unwrap<{ message: string; user: User; token: string }>(
      eden.auth.impersonate.post({ userId }) as unknown as GenericEden<{
        message: string;
        user: User;
        token: string;
      }>,
    );
  },

  async stopImpersonate(): Promise<{ message: string; user: User; token: string }> {
    return unwrap<{ message: string; user: User; token: string }>(
      eden.auth.impersonate.stop.post() as unknown as GenericEden<{
        message: string;
        user: User;
        token: string;
      }>,
    );
  },

  async verifyInvitation(
    token: string,
  ): Promise<{ valid: boolean; user: { userId: number; email: string; nama: string; role: string } }> {
    return unwrap<{ valid: boolean; user: { userId: number; email: string; nama: string; role: string } }>(
      eden.auth.invitation.verify.get({
        $query: { token },
      }) as unknown as GenericEden<{
        valid: boolean;
        user: { userId: number; email: string; nama: string; role: string };
      }>,
    );
  },

  async acceptInvitation(token: string, password: string): Promise<{ message: string; email?: string }> {
    return unwrap<{ message: string; email?: string }>(
      eden.auth.invitation.accept.post({ token, password }) as unknown as GenericEden<{
        message: string;
        email?: string;
      }>,
    );
  },
};
