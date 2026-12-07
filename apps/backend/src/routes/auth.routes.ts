import { Elysia } from 'elysia';
import { AuthController } from '../controllers/auth.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import { jwtPlugin } from '../plugins/jwt.plugin';
import {
  acceptInvitationSchema,
  activateAccountSchema,
  clearRateLimitSchema,
  forgotPasswordSchema,
  googleAuthUrlSchema,
  googleCallbackSchema,
  impersonateSchema,
  loginSchema,
  registerSchema,
  resendActivationSchema,
  resetPasswordSchema,
  stopImpersonateSchema,
  twoFactorDisableSchema,
  twoFactorEnableSchema,
  twoFactorVerifyLoginSchema,
  validateResetTokenSchema,
  verifyInvitationSchema,
} from '../schemas/auth.schema';
import { rateLimitMessage } from '../utils/rate-limit';

export const authRoutes = new Elysia({ prefix: '/auth' })
  .use(jwtPlugin)
  .use(authMiddleware)
  .onBeforeHandle(({ request, set }) => {
    const globalResult = AuthController.checkAuthGlobalRateLimit(request);
    if (globalResult.limited) {
      set.status = 429;
      return {
        error: rateLimitMessage('permintaan autentikasi dari jaringan ini', globalResult.retryAfter),
        retryAfter: globalResult.retryAfter,
      };
    }
  })
  .post('/register', AuthController.register, registerSchema)
  .post('/login', AuthController.login, loginSchema)
  .post('/logout', AuthController.logout, {
    detail: { tags: ['Autentikasi'], summary: 'Logout' },
  })
  .get('/me', AuthController.me, {
    detail: {
      tags: ['Autentikasi'],
      summary: 'Profil sesi aktif',
      description: 'Mengembalikan identitas user + exp sesi dari cookie httpOnly (untuk cookie-only auth).',
    },
  })
  .post('/forgot-password', AuthController.forgotPassword, forgotPasswordSchema)
  .post('/reset-password', AuthController.resetPassword, resetPasswordSchema)
  .post('/reset-password/validate', AuthController.validateResetToken, validateResetTokenSchema)
  .post('/clear-rate-limit', AuthController.clearRateLimit, clearRateLimitSchema)
  .get('/google/url', AuthController.googleAuthUrl, googleAuthUrlSchema)
  .post('/google/callback', AuthController.googleCallback, googleCallbackSchema)
  .post('/activate', AuthController.activateAccount, activateAccountSchema)
  .post('/resend-activation', AuthController.resendActivation, resendActivationSchema)
  .post('/2fa/setup', AuthController.twoFactorSetup, {
    detail: { tags: ['Autentikasi'], summary: 'Inisialisasi 2FA' },
  })
  .post('/2fa/enable', AuthController.twoFactorEnable, twoFactorEnableSchema)
  .post('/2fa/disable', AuthController.twoFactorDisable, twoFactorDisableSchema)
  .post('/2fa/verify', AuthController.twoFactorVerifyLogin, twoFactorVerifyLoginSchema)
  .post('/impersonate', AuthController.impersonate, impersonateSchema)
  .post('/impersonate/stop', AuthController.stopImpersonate, stopImpersonateSchema)
  .get('/invitation/verify', AuthController.verifyInvitation, verifyInvitationSchema)
  .post('/invitation/accept', AuthController.acceptInvitation, acceptInvitationSchema);
