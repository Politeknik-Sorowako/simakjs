import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { accountActivations, dosen, emailVerificationCodes, mahasiswa, userRoles, users } from '../models/schema';
import { db } from '../utils/db';
import { normalizeEmailInput } from '../utils/email-normalize';
import { getFrontendBaseUrl } from '../utils/frontend-url';
import { escapeHtml } from '../utils/html-escape';
import { validatePassword } from '../utils/password-policy';
import { AuthService } from './auth.service';
import { generateNumericOtp, hashOtp } from './email-otp.service';

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;

async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class AccountActivationService {
  /**
   * Memastikan pengguna memiliki baris di tabel `users`.
   * Jika belum ada di `users` namun email terdaftar di master `mahasiswa` atau `dosen`,
   * otomatis buatkan akun `users` (same behavior seperti Generate Akun massal) agar
   * pengguna baru yang belum pernah login tetap dapat melakukan aktivasi mandiri.
   */
  static async ensureUserAccountForEmail(
    rawEmail: string,
  ): Promise<{ user: typeof users.$inferSelect | null; created: boolean }> {
    const normalizedEmail = normalizeEmailInput(rawEmail);
    if (!normalizedEmail) {
      return { user: null, created: false };
    }

    const [existingUser] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existingUser) {
      return { user: existingUser, created: false };
    }

    const [mhs] = await db
      .select({ nama: mahasiswa.nama, email: mahasiswa.email })
      .from(mahasiswa)
      .where(sql`lower(${mahasiswa.email}) = ${normalizedEmail}`)
      .limit(1);

    const [dsn] = mhs
      ? [undefined]
      : await db
          .select({ nama: dosen.nama, email: dosen.email })
          .from(dosen)
          .where(sql`lower(${dosen.email}) = ${normalizedEmail}`)
          .limit(1);

    const matched = mhs || dsn;
    if (!matched) {
      return { user: null, created: false };
    }

    const role = mhs ? ('mahasiswa' as const) : ('dosen' as const);
    // Kata sandi acak sementara yang memenuhi kebijakan kompleksitas sebelum user menetapkan sandi sendiri
    const placeholderPassword = `${randomBytes(16).toString('hex')}A1`;
    const hashedPassword = await AuthService.hashPassword(placeholderPassword);

    const [createdUser] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        password: hashedPassword,
        nama: matched.nama,
        role,
        isActive: true,
        mustChangePassword: true,
        invitationStatus: 'belum_dikirim',
      })
      .returning();

    await db.insert(userRoles).values({ userId: createdUser.id, role });

    return { user: createdUser, created: true };
  }

  static async createActivationToken(userId: number, email: string): Promise<string> {
    const rawToken = crypto.randomUUID();
    const tokenHash = await hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000); // 24 jam

    // Clean existing tokens for this user
    await db.delete(accountActivations).where(eq(accountActivations.userId, userId));

    await db.insert(accountActivations).values({
      userId,
      email: email.toLowerCase().trim(),
      token: tokenHash,
      expiresAt,
    });

    return rawToken;
  }

  /**
   * Mengirim 1 email terpadu berisi Tautan Aktivasi (/aktivasi-akun?token=...)
   * sekaligus Kode OTP 6-digit. Mendukung akun hasil Generate Akun/Admin
   * (isActive=true, invitationStatus belum_dikirim) maupun akun nonaktif.
   */
  static async sendUnifiedActivationEmail(emailInput: string): Promise<{
    success: boolean;
    sent: boolean;
    message: string;
    cooldownRemaining?: number;
  }> {
    const { user } = await AccountActivationService.ensureUserAccountForEmail(emailInput);

    // Anti-enumerasi bila email sama sekali tidak terdaftar di users maupun master mahasiswa/dosen
    if (!user) {
      return {
        success: true,
        sent: false,
        message: 'Jika akun terdaftar, tautan aktivasi serta kode OTP 6-digit telah dikirim ke email Anda.',
      };
    }

    const normalizedEmail = user.email.toLowerCase().trim();
    const now = new Date();

    // Cek cooldown resend OTP aktivasi (60 detik)
    const [existingOtp] = await db
      .select()
      .from(emailVerificationCodes)
      .where(and(eq(emailVerificationCodes.email, normalizedEmail), eq(emailVerificationCodes.context, 'activation')))
      .limit(1);

    if (existingOtp && existingOtp.resendAfter > now && process.env.NODE_ENV !== 'test') {
      const cooldownRemaining = Math.ceil((existingOtp.resendAfter.getTime() - now.getTime()) / 1000);
      return {
        success: false,
        sent: false,
        cooldownRemaining,
        message: `Harap tunggu ${cooldownRemaining} detik sebelum meminta tautan dan kode aktivasi baru.`,
      };
    }

    // 1. Terbitkan token tautan aktivasi (24 jam)
    const rawToken = await AccountActivationService.createActivationToken(user.id, normalizedEmail);

    // 2. Terbitkan kode OTP 6-digit aktivasi (10 menit)
    const otpCode = generateNumericOtp();
    const codeHash = await hashOtp(otpCode);
    const otpExpiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);
    const resendAfter = new Date(now.getTime() + RESEND_COOLDOWN_SECONDS * 1000);

    await db
      .delete(emailVerificationCodes)
      .where(and(eq(emailVerificationCodes.email, normalizedEmail), eq(emailVerificationCodes.context, 'activation')));

    await db.insert(emailVerificationCodes).values({
      userId: user.id,
      email: normalizedEmail,
      codeHash,
      context: 'activation',
      attempts: 0,
      expiresAt: otpExpiresAt,
      resendAfter,
    });

    const activationLink = `${getFrontendBaseUrl()}/aktivasi-akun?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(normalizedEmail)}`;

    // 3. Kirim 1 email terpadu dan propagasi error jika pengiriman gagal
    const { MailService } = await import('./mail.service');
    const sendRes = await MailService.send({
      to: normalizedEmail,
      subject: 'Aktivasi Akun & Kode OTP - SIMAK Vokasi Politeknik Sorowako',
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
          <div style="text-align: center; margin-bottom: 24px;">
            <h2 style="color: #0066cc; margin: 0 0 6px 0; font-size: 22px; font-weight: 700;">SIMAK Vokasi</h2>
            <p style="color: #64748b; font-size: 13px; margin: 0;">Politeknik Sorowako</p>
          </div>
          <p style="color: #334155; font-size: 15px; line-height: 1.6; margin-top: 0;">Halo <strong>${escapeHtml(user.nama)}</strong>,</p>
          <p style="color: #334155; font-size: 15px; line-height: 1.6;">Berikut adalah tautan aktivasi dan kode OTP untuk mengaktifkan akun serta menetapkan kata sandi masuk portal SIMAK Anda (<strong>${escapeHtml(normalizedEmail)}</strong>):</p>
          <div style="margin: 28px 0; text-align: center;">
            <a href="${escapeHtml(activationLink)}" style="background-color: #0066cc; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 9999px; font-weight: 600; display: inline-block; font-size: 15px; box-shadow: 0 4px 6px -1px rgba(0, 102, 204, 0.2);">
              Aktifkan Akun &amp; Buat Kata Sandi
            </a>
          </div>
          <div style="margin: 24px 0; padding: 16px; border-radius: 12px; background-color: #f8fafc; border: 1px solid #e2e8f0; text-align: center;">
            <p style="color: #64748b; font-size: 12px; margin: 0 0 8px 0;">Atau masukkan Kode OTP 6-digit berikut di halaman aktivasi:</p>
            <div style="display: inline-block; background-color: #ffffff; padding: 10px 24px; border-radius: 10px; letter-spacing: 8px; font-size: 26px; font-weight: 800; color: #0066cc; border: 1px solid #cbd5e1; font-family: monospace;">
              ${otpCode}
            </div>
            <p style="color: #94a3b8; font-size: 11px; margin: 8px 0 0 0;">Kode OTP berlaku selama <strong>10 menit</strong>. Tautan aktivasi berlaku selama <strong>24 jam</strong>.</p>
          </div>
          <p style="color: #64748b; font-size: 12px; line-height: 1.5; margin-bottom: 0;">Jika Anda tidak merasa melakukan permintaan aktivasi akun di SIMAK Vokasi, abaikan email ini.</p>
        </div>
      `,
    });

    if (!sendRes.success) {
      // Hapus OTP agar cooldown tidak memblokir pengguna saat pengiriman email gagal
      await db
        .delete(emailVerificationCodes)
        .where(
          and(eq(emailVerificationCodes.email, normalizedEmail), eq(emailVerificationCodes.context, 'activation')),
        );

      if (user.invitationStatus === 'belum_dikirim') {
        await db.update(users).set({ invitationStatus: 'gagal' }).where(eq(users.id, user.id));
      }

      return {
        success: false,
        sent: false,
        message: sendRes.error || 'Gagal mengirim email aktivasi. Silakan periksa konfigurasi atau coba lagi.',
      };
    }

    if (user.invitationStatus !== 'teraktivasi') {
      await db
        .update(users)
        .set({
          invitationStatus: 'terkirim',
          invitationSentAt: now,
        })
        .where(eq(users.id, user.id));
    }

    return {
      success: true,
      sent: true,
      message: 'Jika akun terdaftar, tautan aktivasi serta kode OTP 6-digit telah dikirim ke email Anda.',
    };
  }

  static async sendActivationEmail(email: string, nama: string, token: string): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    const activationLink = `${getFrontendBaseUrl()}/aktivasi-akun?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;

    try {
      const { MailService } = await import('./mail.service');
      const sendRes = await MailService.send({
        to: email,
        subject: 'Aktivasi Akun SIMAK Vokasi',
        html: `
          <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
            <h2 style="color: #1e3a8a; margin-top: 0; margin-bottom: 16px;">Selamat Datang di SIMAK Vokasi</h2>
            <p style="color: #334155; font-size: 15px;">Halo <strong>${escapeHtml(nama)}</strong>,</p>
            <p style="color: #334155; font-size: 15px;">Terima kasih telah mendaftar di Sistem Informasi Akademik Vokasi (SIMAK). Silakan aktifkan akun Anda dengan mengklik tombol di bawah ini:</p>
            <div style="margin: 28px 0; text-align: center;">
              <a href="${escapeHtml(activationLink)}" style="background-color: #2563eb; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; font-size: 15px; box-shadow: 0 2px 4px rgba(37,99,235,0.2);">Aktifkan Akun Saya</a>
            </div>
            <p style="color: #64748b; font-size: 13px;">Tautan ini berlaku selama 24 jam. Jika Anda tidak merasa mendaftar akun di SIMAK Vokasi, abaikan email ini.</p>
          </div>
        `,
      });

      if (!sendRes.success) {
        console.error('Gagal mengirim email aktivasi:', sendRes.error);
      }
    } catch (err: unknown) {
      console.error('Error saat mengirim email aktivasi:', err instanceof Error ? err.message : err);
    }
  }

  static async verifyActivationToken(
    rawToken: string,
    newPassword?: string,
  ): Promise<{ userId: number; email: string }> {
    const tokenHash = await hashToken(rawToken);

    const [record] = await db.select().from(accountActivations).where(eq(accountActivations.token, tokenHash)).limit(1);

    if (!record) {
      throw new Error('Token aktivasi tidak valid atau sudah digunakan.');
    }

    if (record.expiresAt < new Date()) {
      await db.delete(accountActivations).where(eq(accountActivations.id, record.id));
      throw new Error('Token aktivasi telah kedaluwarsa. Silakan minta tautan aktivasi baru.');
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

    if (newPassword !== undefined && newPassword.length > 0) {
      const passwordError = validatePassword(newPassword);
      if (passwordError) {
        throw new Error(passwordError);
      }
      updatePayload.password = await AuthService.hashPassword(newPassword);
      updatePayload.mustChangePassword = false;
    }

    // Set user active (and update password if provided)
    await db.update(users).set(updatePayload).where(eq(users.id, record.userId));

    // Delete used activation tokens for this user
    await db.delete(accountActivations).where(eq(accountActivations.userId, record.userId));

    return {
      userId: record.userId,
      email: record.email,
    };
  }

  static async resendActivationToken(email: string): Promise<{
    success: boolean;
    sent: boolean;
    message: string;
    cooldownRemaining?: number;
  }> {
    return AccountActivationService.sendUnifiedActivationEmail(email);
  }
}
