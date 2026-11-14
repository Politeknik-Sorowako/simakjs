import { beforeEach, describe, expect, it } from 'bun:test';
import { desc, eq } from 'drizzle-orm';
import { app } from '../app';
import { auditLogs } from '../models/schema';
import { AuditService } from '../services/audit.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Audit Log & Backup System', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  describe('AuditService', () => {
    it('should log system activities correctly', async () => {
      const logEntry = await AuditService.log({
        userId: null,
        userRole: 'system',
        ipAddress: '127.0.0.1',
        userAgent: 'TestAgent',
        actionType: 'CREATE',
        module: 'prodi',
        entityId: '1',
        description: 'Test create prodi log',
        metadata: { key: 'value' },
      });

      expect(logEntry).not.toBeNull();
      expect(logEntry?.module).toBe('prodi');
      expect(logEntry?.actionType).toBe('CREATE');
      expect(logEntry?.description).toBe('Test create prodi log');

      const logs = await AuditService.getAll(1, 10, 'prodi');
      expect(logs.data.length).toBe(1);
      expect(logs.meta.total).toBe(1);
    });

    it('should filter audit logs by actionType and search keyword', async () => {
      await AuditService.log({
        actionType: 'UPDATE',
        module: 'mahasiswa',
        description: 'Mengubah data mahasiswa NIM 12345',
      });

      await AuditService.log({
        actionType: 'DELETE',
        module: 'mahasiswa',
        description: 'Menghapus data mahasiswa NIM 67890',
      });

      const updateLogs = await AuditService.getAll(1, 10, undefined, 'UPDATE');
      expect(updateLogs.data.length).toBe(1);
      expect(updateLogs.data[0].actionType).toBe('UPDATE');

      const searchLogs = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        '12345',
      );
      expect(searchLogs.data.length).toBe(1);
      expect(searchLogs.data[0].description).toContain('12345');
    });

    it('should persist user name, table name and detail', async () => {
      const logEntry = await AuditService.log({
        userId: null,
        userName: 'Budi',
        userRole: 'admin',
        actionType: 'CREATE',
        module: 'mahasiswa',
        tableName: 'mahasiswa',
        entityId: '123',
        entityName: 'Budi Santoso (12345)',
        description: '[2026-09-10 14:00:00] Budi (admin) melakukan tambah data pada tabel mahasiswa record id 123.',
        detail: 'Modul mahasiswa url /api/mahasiswa. Entitas yang terdampak: NIM: 12345 Nama: Budi Santoso',
      });

      expect(logEntry).not.toBeNull();
      expect(logEntry?.userName).toBe('Budi');
      expect(logEntry?.tableName).toBe('mahasiswa');
      expect(logEntry?.detail).toContain('Entitas yang terdampak');

      const logs = await AuditService.getAll(1, 10, 'mahasiswa');
      expect(logs.data[0].userName).toBe('Budi');
      expect(logs.data[0].tableName).toBe('mahasiswa');
    });

    it('should filter by tableName and search detail', async () => {
      await AuditService.log({
        actionType: 'UPDATE',
        module: 'mata-kuliah',
        tableName: 'mata_kuliah',
        detail: 'Modul mata-kuliah url /api/mata-kuliah/9. Entitas yang terdampak: Mata Kuliah: Algoritma',
        description: 'Mengubah mata kuliah',
      });

      const byTable = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'mata_kuliah',
      );
      expect(byTable.data.length).toBe(1);

      const byDetail = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'Algoritma',
      );
      expect(byDetail.data.length).toBe(1);
    });

    it('should search audit logs by ipAddress, userName, or entityId', async () => {
      await AuditService.log({
        actionType: 'READ',
        module: 'system',
        ipAddress: '85.239.151.78',
        userName: 'AttackerBot',
        entityId: 'ATTACK_99',
        description: 'Suspicious request',
      });

      const byIp = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        '85.239.151.78',
      );
      expect(byIp.data.length).toBe(1);
      expect(byIp.data[0].ipAddress).toBe('85.239.151.78');

      const byUser = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'AttackerBot',
      );
      expect(byUser.data.length).toBe(1);

      const byEntity = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'ATTACK_99',
      );
      expect(byEntity.data.length).toBe(1);
    });

    it('should export CSV with the required 10-column header including Status HTTP', async () => {
      await AuditService.log({
        actionType: 'DELETE',
        module: 'krs',
        tableName: 'krs',
        description: 'Menghapus krs',
        statusCode: 200,
      });

      const csv = await AuditService.exportCsv();
      const header = csv.split('\r\n')[0];
      expect(header).toBe('Waktu,User,Role,Aksi,Module,Entitas,Deskripsi,Status HTTP,IP,Detail');
    });

    it('should filter audit logs by statusCategory (success vs failed)', async () => {
      await AuditService.log({
        actionType: 'CREATE',
        module: 'mahasiswa',
        description: 'Berhasil membuat mahasiswa',
        statusCode: 200,
        isSuccess: true,
      });

      await AuditService.log({
        actionType: 'CREATE',
        module: 'mahasiswa',
        description: 'Gagal membuat mahasiswa (422)',
        statusCode: 422,
        isSuccess: false,
      });

      const successLogs = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'success',
      );
      expect(successLogs.data.length).toBe(1);
      expect(successLogs.data[0].statusCode).toBe(200);

      const failedLogs = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'failed',
      );
      expect(failedLogs.data.length).toBe(1);
      expect(failedLogs.data[0].statusCode).toBe(422);
    });

    it('should filter audit logs by client_error vs server_error categories', async () => {
      await AuditService.log({
        actionType: 'CREATE',
        module: 'mahasiswa',
        description: 'Validasi gagal',
        statusCode: 422,
        isSuccess: false,
      });
      await AuditService.log({
        actionType: 'CREATE',
        module: 'mahasiswa',
        description: 'Kesalahan server',
        statusCode: 500,
        isSuccess: false,
      });

      const clientErrors = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'client_error',
      );
      expect(clientErrors.data.length).toBe(1);
      expect(clientErrors.data[0].statusCode).toBe(422);

      const serverErrors = await AuditService.getAll(
        1,
        10,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        'server_error',
      );
      expect(serverErrors.data.length).toBe(1);
      expect(serverErrors.data[0].statusCode).toBe(500);
    });
  });

  describe('Audit Log API Endpoints', () => {
    it('should reject non-admin users with 403 Forbidden', async () => {
      const token = await getAuthToken('mahasiswa_audit@test.com', 'mahasiswa');

      const response = await app.handle(
        new Request('http://localhost/audit-logs', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );

      expect(response.status).toBe(403);
    });

    it('should allow admin users to retrieve audit logs', async () => {
      const token = await getAuthToken('admin_audit@test.com', 'admin');

      await AuditService.log({
        actionType: 'CREATE',
        module: 'users',
        userName: 'Admin Audit',
        tableName: 'users',
        description: 'Admin created a user',
      });

      const response = await app.handle(
        new Request('http://localhost/audit-logs', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        data: Array<{ module: string; userName?: string | null }>;
        meta: { total: number };
      };
      expect(body.data.length).toBeGreaterThanOrEqual(1);
      expect(body.data.some((row) => row.userName === 'Admin Audit')).toBe(true);
    });

    it('should respect the requested page size (limit=50)', async () => {
      const token = await getAuthToken('admin_pg@test.com', 'admin');
      for (let i = 0; i < 3; i++) {
        await AuditService.log({
          actionType: 'CREATE',
          module: 'users',
          description: `Log pembatas ${i}`,
        });
      }

      const response = await app.handle(
        new Request('http://localhost/audit-logs?limit=50', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { meta: { limit: number; page: number } };
      expect(body.meta.limit).toBe(50);
    });

    it('should fall back to limit=20 for unapproved page sizes', async () => {
      const token = await getAuthToken('admin_pg2@test.com', 'admin');

      const response = await app.handle(
        new Request('http://localhost/audit-logs?limit=999', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { meta: { limit: number; page: number } };
      expect(body.meta.limit).toBe(20);
    });

    it('should paginate correctly with page=2&limit=50', async () => {
      const token = await getAuthToken('admin_pg3@test.com', 'admin');
      for (let i = 0; i < 60; i++) {
        await AuditService.log({
          actionType: 'CREATE',
          module: 'users',
          description: `Log paginasi ${i}`,
        });
      }

      const response = await app.handle(
        new Request('http://localhost/audit-logs?page=2&limit=50', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        data: unknown[];
        meta: { page: number; limit: number; total: number };
      };
      expect(body.meta.page).toBe(2);
      expect(body.meta.limit).toBe(50);
      expect(body.meta.total).toBeGreaterThanOrEqual(60);
      expect(body.data.length).toBe(body.meta.total - 50);
    });

    it('should log a bulk import result with success/failure summary', async () => {
      const token = await getAuthToken('admin_import_audit@test.com', 'admin');

      const csvContent = 'nim,nama,email,programStudiKode\n1234567890,Nama Satu,import1@test.com,PRODI-TIDAK-ADA\n';
      const formData = new FormData();
      formData.append('file', new File([csvContent], 'import.csv', { type: 'text/csv' }));

      const response = await app.handle(
        new Request('http://localhost/mahasiswa/import', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        }),
      );

      expect(response.status).toBe(200);
      const result = (await response.json()) as { successCount: number; errors: unknown[] };
      expect(result.successCount).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);

      // onAfterResponse berjalan asinkron dan tidak di-await oleh app.handle;
      // tunggu/poll sampai baris log tertulis.
      let row: typeof auditLogs.$inferSelect | undefined;
      for (let i = 0; i < 20; i++) {
        [row] = await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.module, 'mahasiswa'))
          .orderBy(desc(auditLogs.timestamp))
          .limit(1);
        if (row) break;
        await new Promise((r) => setTimeout(r, 100));
      }

      expect(row).toBeDefined();
      expect(row!.tableName).toBe('mahasiswa');
      expect(row!.description).toContain('tabel mahasiswa');
      expect(row!.description).toContain('0 sukses');
      expect(row!.detail).toContain('Ringkasan');
    });

    it('should ignore 404 Not Found bot probe requests', async () => {
      const response = await app.handle(new Request('http://localhost/rds/execute', { method: 'POST' }));
      expect(response.status).toBe(404);

      // onAfterResponse runs asynchronously; give it time before asserting.
      await new Promise((r) => setTimeout(r, 300));

      const logs = await AuditService.getAll(1, 100);
      expect(logs.meta.total).toBe(0);
    });

    it('should record failed mutations with isSuccess=false and the real HTTP status', async () => {
      const token = await getAuthToken('mhs_fail_audit@test.com', 'mahasiswa');

      const response = await app.handle(
        new Request('http://localhost/mahasiswa/999999', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(response.status).toBeGreaterThanOrEqual(400);

      let row: typeof auditLogs.$inferSelect | undefined;
      for (let i = 0; i < 20; i++) {
        [row] = await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.module, 'mahasiswa'))
          .orderBy(desc(auditLogs.timestamp))
          .limit(1);
        if (row) break;
        await new Promise((r) => setTimeout(r, 100));
      }

      expect(row).toBeDefined();
      expect(row!.isSuccess).toBe(false);
      expect(row!.statusCode).toBe(response.status);
    });
  });

  describe('CBT Portal Audit Log Exclusions', () => {
    it('should NOT create audit logs for /cbt/portal exam execution endpoints even when authenticated', async () => {
      const mhsToken = await getAuthToken('mhs_cbt_no_audit@test.com', 'mahasiswa');
      // Tunggu onAfterResponse dari proses register/login getAuthToken lalu bersihkan audit_logs
      await new Promise((r) => setTimeout(r, 200));
      await db.delete(auditLogs);

      const portalRequests = [
        new Request('http://localhost/cbt/portal/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ nomorPeserta: 'X', accessPin: 'Y', tokenRuang: 'Z' }),
        }),
        new Request('http://localhost/cbt/portal/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ participantId: 999999, scheduleId: 999999, activeSessionToken: 'T' }),
        }),
        new Request('http://localhost/cbt/portal/session/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ attemptId: 999999, questionId: 1 }),
        }),
        new Request('http://localhost/cbt/portal/session/answers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ attemptId: 999999, answers: [{ questionId: 1 }] }),
        }),
        new Request('http://localhost/cbt/portal/session/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ attemptId: 999999 }),
        }),
        new Request('http://localhost/cbt/portal/session/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mhsToken}` },
          body: JSON.stringify({ attemptId: 999999 }),
        }),
      ];

      for (const req of portalRequests) {
        await app.handle(req);
      }

      // Beri waktu onAfterResponse async selesai jika ada
      await new Promise((r) => setTimeout(r, 300));

      const logs = await AuditService.getAll(1, 100);
      expect(logs.meta.total).toBe(0);
    });

    it('should still record audit logs for /cbt/portal/session/reopen proctor action', async () => {
      const adminToken = await getAuthToken('admin_cbt_reopen_audit@test.com', 'admin');

      const res = await app.handle(
        new Request('http://localhost/cbt/portal/session/reopen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ scheduleId: 999999, participantId: 999999, reason: 'Uji audit reopen' }),
        }),
      );
      expect(res.status).toBeGreaterThanOrEqual(400);

      let row: typeof auditLogs.$inferSelect | undefined;
      for (let i = 0; i < 20; i++) {
        [row] = await db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp)).limit(1);
        if (row) break;
        await new Promise((r) => setTimeout(r, 100));
      }

      expect(row).toBeDefined();
      expect(row!.module).toBe('cbt');
    });
  });
});
