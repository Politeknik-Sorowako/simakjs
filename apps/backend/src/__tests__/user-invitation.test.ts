import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { userInvitations, users } from '../models/schema';
import { InvitationQueueService } from '../services/invitation-queue.service';
import { UserInvitationService } from '../services/user-invitation.service';
import { db } from '../utils/db';

describe('User Invitation & Queue Integration Tests', () => {
  let adminId: number;
  let testUserId: number;
  const testEmail = `test_invite_${Date.now()}@test.politekniksorowako.ac.id`;

  beforeAll(async () => {
    // 1. Create admin user
    const [admin] = await db
      .insert(users)
      .values({
        email: `admin_invite_${Date.now()}@test.politekniksorowako.ac.id`,
        password: await Bun.password.hash('adminpassword123', { algorithm: 'bcrypt', cost: 12 }),
        nama: 'Admin Invitation Test',
        role: 'admin',
        isActive: true,
      })
      .returning();
    adminId = admin.id;

    // 2. Create inactive test user
    const [u] = await db
      .insert(users)
      .values({
        email: testEmail,
        password: await Bun.password.hash('temppassword123', { algorithm: 'bcrypt', cost: 12 }),
        nama: 'Calon Mahasiswa Undangan',
        role: 'mahasiswa',
        isActive: false,
        invitationStatus: 'belum_dikirim',
      })
      .returning();
    testUserId = u.id;
  });

  afterAll(async () => {
    if (testUserId) {
      await db.delete(users).where(eq(users.id, testUserId));
    }
    if (adminId) {
      await db.delete(users).where(eq(users.id, adminId));
    }
  });

  it('1. should create an invitation token and update user status to terkirim upon send success', async () => {
    const rawToken = await UserInvitationService.createInvitation(testUserId, testEmail, adminId);
    expect(typeof rawToken).toBe('string');
    expect(rawToken.length).toBeGreaterThan(10);

    // Initial creation leaves status pending until send succeeds
    await UserInvitationService.recordInvitationSuccess(testUserId);

    const [updatedUser] = await db.select().from(users).where(eq(users.id, testUserId)).limit(1);
    expect(updatedUser.invitationStatus).toBe('terkirim');
    expect(updatedUser.invitationSentAt).toBeDefined();

    const [inviteRecord] = await db
      .select()
      .from(userInvitations)
      .where(eq(userInvitations.userId, testUserId))
      .limit(1);
    expect(inviteRecord).toBeDefined();
    expect(inviteRecord.status).toBe('pending');
    expect(inviteRecord.email).toBe(testEmail);
  });

  it('2. should verify invitation token and return user metadata', async () => {
    const rawToken = await UserInvitationService.createInvitation(testUserId, testEmail, adminId);
    const verified = await UserInvitationService.verifyInvitationToken(rawToken);

    expect(verified.userId).toBe(testUserId);
    expect(verified.email).toBe(testEmail);
    expect(verified.nama).toBe('Calon Mahasiswa Undangan');
    expect(verified.role).toBe('mahasiswa');
  });

  it('3. should accept invitation, set new password, and activate account', async () => {
    const rawToken = await UserInvitationService.createInvitation(testUserId, testEmail, adminId);
    const newPassword = 'PasswordBaru123!';

    const result = await UserInvitationService.acceptInvitation(rawToken, newPassword);
    expect(result.userId).toBe(testUserId);
    expect(result.email).toBe(testEmail);

    // Verify user is now active with updated invitation status
    const [userRecord] = await db.select().from(users).where(eq(users.id, testUserId)).limit(1);
    expect(userRecord.isActive).toBe(true);
    expect(userRecord.invitationStatus).toBe('teraktivasi');
    expect(userRecord.invitationAcceptedAt).toBeDefined();

    // Verify password was changed and matches new password
    const matches = await Bun.password.verify(newPassword, userRecord.password);
    expect(matches).toBe(true);

    // Verify token cannot be reused
    await expect(UserInvitationService.verifyInvitationToken(rawToken)).rejects.toThrow();
    await expect(UserInvitationService.acceptInvitation(rawToken, 'AnotherPass123!')).rejects.toThrow();
  });

  it('4. should process batch invitations via InvitationQueueService', async () => {
    // Create second inactive user
    const secondEmail = `batch_invite_${Date.now()}@test.politekniksorowako.ac.id`;
    const [secondUser] = await db
      .insert(users)
      .values({
        email: secondEmail,
        password: await Bun.password.hash('temp123456', { algorithm: 'bcrypt', cost: 12 }),
        nama: 'Batch User Test',
        role: 'dosen',
        isActive: false,
        invitationStatus: 'belum_dikirim',
      })
      .returning();

    try {
      const jobId = InvitationQueueService.startBatchJob(adminId, [secondUser.id]);
      expect(typeof jobId).toBe('string');

      // Wait briefly for the asynchronous worker to execute chunk
      await new Promise((resolve) => setTimeout(resolve, 600));

      const jobStatus = InvitationQueueService.getJobStatus(jobId);
      expect(jobStatus).toBeDefined();
      expect(jobStatus!.total).toBe(1);
      expect(jobStatus!.processed).toBe(1);
      expect(jobStatus!.success).toBe(1);
      expect(jobStatus!.status).toBe('completed');

      const [checkedUser] = await db.select().from(users).where(eq(users.id, secondUser.id)).limit(1);
      expect(checkedUser.invitationStatus).toBe('terkirim');
    } finally {
      await db.delete(users).where(eq(users.id, secondUser.id));
    }
  });
});
