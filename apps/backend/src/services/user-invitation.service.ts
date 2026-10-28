import { and, eq } from 'drizzle-orm';
import { userInvitations, users } from '../models/schema';
import { db } from '../utils/db';
import { getFrontendBaseUrl } from '../utils/frontend-url';
import { escapeHtml } from '../utils/html-escape';

async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface VerifiedInvitationUser {
  userId: number;
  email: string;
  nama: string;
  role: string;
}

export class UserInvitationService {
  /**
   * Create or replace an invitation token for a user.
   * Default validity: 72 hours (3 days).
   */
  static async createInvitation(userId: number, email: string, sentByUserId?: number): Promise<string> {
    const rawToken = crypto.randomUUID();
    const tokenHash = await hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 72 * 3600 * 1000); // 72 jam

    // Batalkan / revoke token invitation pending sebelumnya untuk user ini
    await db
      .update(userInvitations)
      .set({ status: 'revoked' })
      .where(and(eq(userInvitations.userId, userId), eq(userInvitations.status, 'pending')));

    await db.insert(userInvitations).values({
      userId,
      email: email.toLowerCase().trim(),
      token: tokenHash,
      status: 'pending',
      expiresAt,
      sentByUserId: sentByUserId ?? null,
    });

    return rawToken;
  }

  /**
   * Mark invitation status as terkirim in users table
   */
  static async recordInvitationSuccess(userId: number): Promise<void> {
    await db
      .update(users)
      .set({
        invitationStatus: 'terkirim',
        invitationSentAt: new Date(),
      })
      .where(eq(users.id, userId));
  }

  /**
   * Mark invitation status as gagal in users table if delivery fails
   */
  static async recordInvitationFailure(userId: number): Promise<void> {
    await db
      .update(users)
      .set({
        invitationStatus: 'gagal',
      })
      .where(eq(users.id, userId));
  }

  /**
   * Send the invitation email via MailService (Google Workspace API with Resend fallback)
   * with professional SIMAK Vokasi branding.
   */
  static async sendInvitationEmail(
    email: string,
    nama: string,
    role: string,
    rawToken: string,
  ): Promise<{ success: boolean; error?: string }> {
    if (process.env.NODE_ENV === 'test') {
      return { success: true };
    }

    const setPasswordLink = `${getFrontendBaseUrl()}/set-password?token=${rawToken}`;
    const roleLabel = role.charAt(0).toUpperCase() + role.slice(1).replace('_', ' ');

    try {
      const { MailService } = await import('./mail.service');
      const sendRes = await MailService.send({
        to: email,
        subject: 'Undangan Aktivasi Akun & Penetapan Password SIMAK Vokasi',
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e5e7eb; border-radius: 16px; background-color: #ffffff; color: #1f2937;">
            <div style="text-align: center; margin-bottom: 24px;">
              <h2 style="color: #0066cc; margin: 0 0 8px 0; font-size: 22px; font-weight: 700;">SIMAK Vokasi</h2>
              <p style="color: #6b7280; font-size: 13px; margin: 0;">Politeknik Sorowako</p>
            </div>
            <div style="border-top: 1px solid #f3f4f6; padding-top: 20px;">
              <p style="font-size: 15px; line-height: 1.6; margin-top: 0;">Halo <strong>${escapeHtml(nama)}</strong>,</p>
              <p style="font-size: 15px; line-height: 1.6;">Akun Anda telah didaftarkan pada Sistem Informasi Akademik Vokasi (SIMAK) dengan peran sebagai <strong>${escapeHtml(roleLabel)}</strong>.</p>
              <p style="font-size: 15px; line-height: 1.6;">Silakan klik tombol di bawah ini untuk mengaktifkan akun dan menetapkan password masuk Anda:</p>
              <div style="margin: 32px 0; text-align: center;">
                <a href="${escapeHtml(setPasswordLink)}" style="background-color: #0066cc; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 9999px; font-weight: 600; display: inline-block; font-size: 15px; box-shadow: 0 4px 6px -1px rgba(0, 102, 204, 0.2);">
                  Aktifkan Akun & Buat Password
                </a>
              </div>
              <p style="color: #6b7280; font-size: 13px; line-height: 1.5;">Tautan undangan ini berlaku selama <strong>72 jam (3 hari)</strong>. Jika Anda merasa tidak berkepentingan dengan akun ini, Anda dapat mengabaikan email ini.</p>
            </div>
            <div style="margin-top: 28px; border-top: 1px solid #f3f4f6; padding-top: 16px; text-align: center;">
              <p style="color: #9ca3af; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} Politeknik Sorowako. Seluruh hak cipta dilindungi.</p>
            </div>
          </div>
        `,
      });

      if (!sendRes.success) {
        return { success: false, error: sendRes.error };
      }
      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Gagal mengirim email';
      return { success: false, error: errorMsg };
    }
  }

  /**
   * Verify an invitation token and return user metadata.
   */
  static async verifyInvitationToken(rawToken: string): Promise<VerifiedInvitationUser> {
    const tokenHash = await hashToken(rawToken);

    const [record] = await db
      .select({
        id: userInvitations.id,
        userId: userInvitations.userId,
        email: userInvitations.email,
        status: userInvitations.status,
        expiresAt: userInvitations.expiresAt,
        userName: users.nama,
        userRole: users.role,
        userIsActive: users.isActive,
      })
      .from(userInvitations)
      .innerJoin(users, eq(userInvitations.userId, users.id))
      .where(eq(userInvitations.token, tokenHash))
      .limit(1);

    if (!record) {
      throw new Error('Token undangan tidak valid.');
    }

    if (record.status === 'accepted') {
      throw new Error('Undangan ini sudah pernah digunakan untuk mengaktifkan akun.');
    }

    if (record.status === 'revoked') {
      throw new Error('Tautan undangan ini telah dibatalkan karena telah diterbitkan undangan baru.');
    }

    if (record.expiresAt < new Date()) {
      await db.update(userInvitations).set({ status: 'expired' }).where(eq(userInvitations.id, record.id));
      await db.update(users).set({ invitationStatus: 'kedaluwarsa' }).where(eq(users.id, record.userId));
      throw new Error('Tautan undangan telah kedaluwarsa. Silakan hubungi admin untuk mengirim ulang undangan.');
    }

    return {
      userId: record.userId,
      email: record.email,
      nama: record.userName,
      role: record.userRole,
    };
  }

  /**
   * Accept invitation, set new password, activate account, and complete setup.
   */
  static async acceptInvitation(rawToken: string, newPassword: string): Promise<{ userId: number; email: string }> {
    const tokenHash = await hashToken(rawToken);

    const [record] = await db
      .select({
        id: userInvitations.id,
        userId: userInvitations.userId,
        email: userInvitations.email,
        status: userInvitations.status,
        expiresAt: userInvitations.expiresAt,
      })
      .from(userInvitations)
      .where(eq(userInvitations.token, tokenHash))
      .limit(1);

    if (!record) {
      throw new Error('Token undangan tidak valid.');
    }

    if (record.status === 'accepted') {
      throw new Error('Undangan ini sudah pernah digunakan.');
    }

    if (record.expiresAt < new Date()) {
      await db.update(userInvitations).set({ status: 'expired' }).where(eq(userInvitations.id, record.id));
      await db.update(users).set({ invitationStatus: 'kedaluwarsa' }).where(eq(users.id, record.userId));
      throw new Error('Tautan undangan telah kedaluwarsa.');
    }

    const hashedPassword = await Bun.password.hash(newPassword, {
      algorithm: 'bcrypt',
      cost: 12,
    });

    const now = new Date();

    await db.transaction(async (tx) => {
      // 1. Update user
      await tx
        .update(users)
        .set({
          password: hashedPassword,
          isActive: true,
          mustChangePassword: false,
          invitationStatus: 'teraktivasi',
          invitationAcceptedAt: now,
        })
        .where(eq(users.id, record.userId));

      // 2. Update status undangan
      await tx
        .update(userInvitations)
        .set({
          status: 'accepted',
          acceptedAt: now,
        })
        .where(eq(userInvitations.id, record.id));
    });

    return {
      userId: record.userId,
      email: record.email,
    };
  }
}
