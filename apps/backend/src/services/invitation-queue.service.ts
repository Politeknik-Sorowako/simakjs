import { inArray } from 'drizzle-orm';
import { notifications, users } from '../models/schema';
import { db } from '../utils/db';
import { UserInvitationService } from './user-invitation.service';

export interface InvitationJobStatus {
  id: string;
  adminUserId: number;
  total: number;
  processed: number;
  success: number;
  failed: number;
  errors: string[];
  status: 'queued' | 'processing' | 'completed' | 'failed';
  startedAt: string;
  completedAt?: string;
}

// In-memory tracker untuk live progress monitoring
const jobs = new Map<string, InvitationJobStatus>();

export class InvitationQueueService {
  /**
   * Mendapatkan status job berdasarkan ID.
   */
  static getJobStatus(jobId: string): InvitationJobStatus | null {
    return jobs.get(jobId) || null;
  }

  /**
   * Menjalankan batch invitation asynchronously dalam chunks (5 email/chunk)
   * dengan jeda 250ms antar-chunk untuk mengamankan rate-limit Resend.
   */
  static startBatchJob(adminUserId: number, targetUserIds: number[]): string {
    const jobId = crypto.randomUUID();
    const job: InvitationJobStatus = {
      id: jobId,
      adminUserId,
      total: targetUserIds.length,
      processed: 0,
      success: 0,
      failed: 0,
      errors: [],
      status: 'queued',
      startedAt: new Date().toISOString(),
    };

    jobs.set(jobId, job);

    // Jalankan asynchronously tanpa memblokir response
    setTimeout(async () => {
      job.status = 'processing';
      try {
        // Ambil data user yang valid
        const targetUsers = await db
          .select({
            id: users.id,
            email: users.email,
            nama: users.nama,
            role: users.role,
          })
          .from(users)
          .where(inArray(users.id, targetUserIds));

        const chunkSize = 5;
        for (let i = 0; i < targetUsers.length; i += chunkSize) {
          const chunk = targetUsers.slice(i, i + chunkSize);

          await Promise.all(
            chunk.map(async (u) => {
              try {
                if (!u.email || !u.email.includes('@')) {
                  job.failed++;
                  job.errors.push(`Pengguna ${u.nama} (ID: ${u.id}) tidak memiliki email valid.`);
                  return;
                }

                // Buat token undangan
                const rawToken = await UserInvitationService.createInvitation(u.id, u.email, adminUserId);

                // Kirim email
                const sendRes = await UserInvitationService.sendInvitationEmail(u.email, u.nama, u.role, rawToken);

                if (sendRes.success) {
                  await UserInvitationService.recordInvitationSuccess(u.id);
                  job.success++;
                } else {
                  await UserInvitationService.recordInvitationFailure(u.id);
                  job.failed++;
                  job.errors.push(`Gagal mengirim ke ${u.email}: ${sendRes.error || 'Unknown error'}`);
                }
              } catch (err: unknown) {
                await UserInvitationService.recordInvitationFailure(u.id).catch(() => {});
                job.failed++;
                job.errors.push(`Gagal memproses ID ${u.id}: ${err instanceof Error ? err.message : 'Error'}`);
              } finally {
                job.processed++;
              }
            }),
          );

          // Beri jeda kecil antar chunk
          if (i + chunkSize < targetUsers.length) {
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
        }

        job.status = 'completed';
        job.completedAt = new Date().toISOString();

        // Kirim in-app notification ke admin
        await db.insert(notifications).values({
          userId: adminUserId,
          title: 'Pengiriman Undangan Massal Selesai',
          message: `Berhasil mengirim ${job.success} undangan. ${job.failed > 0 ? `${job.failed} gagal.` : ''}`,
          link: '/kelola-pengguna',
        });
      } catch (err: unknown) {
        job.status = 'failed';
        job.completedAt = new Date().toISOString();
        job.errors.push(err instanceof Error ? err.message : 'Kesalahan fatal pada worker');

        try {
          await db.insert(notifications).values({
            userId: adminUserId,
            title: 'Pengiriman Undangan Massal Gagal',
            message: err instanceof Error ? err.message : 'Terjadi kesalahan sistem saat mengirim undangan.',
            link: '/kelola-pengguna',
          });
        } catch {
          // ignore notification insert failure
        }
      }
    }, 20);

    return jobId;
  }
}
