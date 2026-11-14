import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { mahasiswa, userRoles, users } from '../models/schema';
import { AuthService } from '../services/auth.service';
import { MailService } from '../services/mail.service';
import { db } from '../utils/db';
import { clearDatabase, ErrorResponse, LoginSuccessResponse, RegisterSuccessResponse } from './test-helper';

describe('1. Autentikasi (/auth)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  describe('POST /auth/register', () => {
    it('harus sukses registrasi user baru dengan data valid', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'dosen@test.com',
            password: 'Password123',
            nama: 'Dosen Test',
            role: 'dosen',
          }),
        }),
      );

      expect(response.status).toBe(201);
      const body = (await response.json()) as RegisterSuccessResponse;
      expect(body.message).toContain('Registrasi berhasil');
      expect(body.user).toBeDefined();
      expect(body.user.email).toBe('dosen@test.com');
      expect(body.user.role).toBe('dosen');
      expect((body.user as Record<string, unknown>).password).toBeUndefined();
    });

    it('harus gagal registrasi jika email sudah terdaftar', async () => {
      const payload = {
        email: 'duplicate@test.com',
        password: 'Password123',
        nama: 'Duplicate Test',
        role: 'mahasiswa' as const,
      };

      await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );

      const response = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );

      expect(response.status).toBe(400);
      const body = (await response.json()) as ErrorResponse;
      expect(body.error).toBe('Email sudah terdaftar');
    });

    it('harus gagal registrasi jika format email tidak valid', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'invalid-email-format',
            password: 'Password123',
            nama: 'Invalid Test',
            role: 'mahasiswa',
          }),
        }),
      );

      expect(response.status).toBe(422);
    });

    it('harus gagal registrasi jika password kurang dari 6 karakter', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'shortpass@test.com',
            password: '12345',
            nama: 'Short Test',
            role: 'mahasiswa',
          }),
        }),
      );

      expect(response.status).toBe(422);
    });

    it('harus gagal registrasi jika password tanpa huruf kapital dan angka', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'nocaps@test.com',
            password: 'lowercaseonly',
            nama: 'No Caps Test',
            role: 'mahasiswa',
          }),
        }),
      );

      expect(response.status).toBe(422);
      const body = (await response.json()) as ErrorResponse;
      expect(body.error).toContain('huruf kapital dan angka');
    });

    it('harus menolak registrasi dengan role sensitif (allowlist)', async () => {
      for (const role of ['admin', 'super_admin', 'kaprodi', 'plp', 'instruktur', 'keuangan', 'prodi']) {
        const response = await app.handle(
          new Request('http://localhost/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `${role}-${Date.now()}@test.com`,
              password: 'Password123',
              nama: 'Role Test',
              role,
            }),
          }),
        );

        expect([403, 422]).toContain(response.status);
      }
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'user@test.com',
            password: 'Password123',
            nama: 'User Test',
            role: 'mahasiswa',
          }),
        }),
      );
    });

    it('harus gagal login jika akun belum diaktifkan (inactive)', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'user@test.com',
            password: 'Password123',
          }),
        }),
      );

      expect(response.status).toBe(403);
      const body = (await response.json()) as ErrorResponse;
      expect(body.error).toContain('belum diaktifkan');
    });

    it('harus sukses login jika akun sudah diaktifkan (active)', async () => {
      // Activate user directly in database
      await db.update(users).set({ isActive: true }).where(eq(users.email, 'user@test.com'));

      const response = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'user@test.com',
            password: 'Password123',
          }),
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as LoginSuccessResponse;
      expect(body.message).toBe('Login berhasil');
      expect(body.token).toBeDefined();
      expect(body.user.email).toBe('user@test.com');
    });

    it('harus gagal login jika email belum terdaftar', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'unregistered@test.com',
            password: 'Password123',
          }),
        }),
      );

      expect(response.status).toBe(401);
      const body = (await response.json()) as ErrorResponse;
      expect(body.error).toBe('Email atau password salah');
    });

    it('harus gagal login dengan password yang salah', async () => {
      // Activate user first
      await db.update(users).set({ isActive: true }).where(eq(users.email, 'user@test.com'));

      const response = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'user@test.com',
            password: 'wrongpassword',
          }),
        }),
      );

      expect(response.status).toBe(401);
      const body = (await response.json()) as ErrorResponse;
      expect(body.error).toBe('Email atau password salah');
    });
  });

  describe('Password Reset Flow', () => {
    beforeEach(async () => {
      await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'reset@test.com',
            password: 'OldPassword123',
            nama: 'Reset Test',
            role: 'mahasiswa',
          }),
        }),
      );
    });

    it('harus sukses membuat token reset password untuk email terdaftar', async () => {
      const token = await AuthService.createPasswordResetForEmail('reset@test.com');
      expect(token).toBeDefined();

      const response = await app.handle(
        new Request('http://localhost/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'reset@test.com' }),
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body.message).toBeDefined();
      // Token tidak boleh bocor ke response body publik.
      expect(body.token).toBeUndefined();
    });

    it('harus memberikan response 200 untuk email tidak terdaftar (security: no user enumeration)', async () => {
      const response = await app.handle(
        new Request('http://localhost/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nonexistent@test.com' }),
        }),
      );

      expect(response.status).toBe(200);
    });

    it('harus sukses mereset password dengan token valid', async () => {
      const token = await AuthService.createPasswordResetForEmail('reset@test.com');
      expect(token).toBeDefined();

      const resetResponse = await app.handle(
        new Request('http://localhost/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, password: 'NewPass123' }),
        }),
      );

      expect(resetResponse.status).toBe(200);
      const resetBody = (await resetResponse.json()) as Record<string, unknown>;
      expect(resetBody.message).toBe('Password Anda berhasil diubah. Silakan login kembali.');

      // Try logging in with new password (activate first)
      await db.update(users).set({ isActive: true }).where(eq(users.email, 'reset@test.com'));
      const loginResponse = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'reset@test.com', password: 'NewPass123' }),
        }),
      );
      expect(loginResponse.status).toBe(200);
    });
  });

  describe('Username-Only Normalization & Resend Activation', () => {
    it('harus sukses login dengan username saja (auto @politekniksorowako.ac.id) dan mengirim resend-activation', async () => {
      const regRes = await app.handle(
        new Request('http://localhost/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'budi.santoso@politekniksorowako.ac.id',
            password: 'Password123',
            nama: 'Budi Santoso',
            role: 'dosen',
          }),
        }),
      );
      expect(regRes.status).toBe(201);

      // Pengguna belum aktif bisa meminta ulang link aktivasi & OTP hanya dengan username
      const resendRes = await app.handle(
        new Request('http://localhost/auth/resend-activation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: '  Budi.Santoso  ' }),
        }),
      );
      expect(resendRes.status).toBe(200);
      const resendBody = (await resendRes.json()) as Record<string, unknown>;
      expect(String(resendBody.message)).toContain('tautan aktivasi');

      // Aktifkan user lalu uji login hanya dengan username (tanpa domain)
      await db.update(users).set({ isActive: true }).where(eq(users.email, 'budi.santoso@politekniksorowako.ac.id'));

      const loginRes = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: '  Budi.Santoso ', password: 'Password123' }),
        }),
      );
      expect(loginRes.status).toBe(200);
      const loginBody = (await loginRes.json()) as LoginSuccessResponse;
      expect(loginBody.user.email).toBe('budi.santoso@politekniksorowako.ac.id');

      // Forgot password dengan username saja harus sukses (anti-enumeration)
      const forgotRes = await app.handle(
        new Request('http://localhost/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'budi.santoso' }),
        }),
      );
      expect(forgotRes.status).toBe(200);

      // Input login dengan spasi / format invalid ditolak aman dengan 401
      const invalidRes = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'budi santoso', password: 'Password123' }),
        }),
      );
      expect(invalidRes.status).toBe(401);

      // Resend activation dengan format tidak valid ditolak dengan 400
      const invalidResendRes = await app.handle(
        new Request('http://localhost/auth/resend-activation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'budi santoso' }),
        }),
      );
      expect(invalidResendRes.status).toBe(400);
    });

    it('harus mengirim link aktivasi & OTP untuk akun hasil generate admin (isActive=true, belum_dikirim) dan mengizinkan set password baru', async () => {
      const targetEmail = 'nasrul.aktivasi@politekniksorowako.ac.id';
      const tempHash = await AuthService.hashPassword('TempPass123');
      const [created] = await db
        .insert(users)
        .values({
          email: targetEmail,
          password: tempHash,
          nama: 'Nasrul Aktivasi',
          role: 'dosen',
          isActive: true,
          mustChangePassword: true,
          invitationStatus: 'belum_dikirim',
        })
        .returning();
      await db.insert(userRoles).values({ userId: created.id, role: 'dosen' });

      let capturedHtml = '';
      const mailSpy = spyOn(MailService, 'send').mockImplementation(async (params) => {
        capturedHtml = params.html;
        return { success: true, id: 'mock-msg-1' };
      });

      try {
        const resendRes = await app.handle(
          new Request('http://localhost/auth/resend-activation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'nasrul.aktivasi' }),
          }),
        );
        expect(resendRes.status).toBe(200);
        expect(mailSpy).toHaveBeenCalledTimes(1);
        expect(capturedHtml).toContain('/aktivasi-akun?token=');

        const tokenMatch = capturedHtml.match(/\/aktivasi-akun\?token=([^&"]+)/);
        expect(tokenMatch?.[1]).toBeDefined();
        const rawToken = decodeURIComponent(tokenMatch![1]);

        const activateRes = await app.handle(
          new Request('http://localhost/auth/activate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: rawToken, password: 'BrandNewPassword123' }),
          }),
        );
        expect(activateRes.status).toBe(200);

        const [updatedUser] = await db.select().from(users).where(eq(users.id, created.id)).limit(1);
        expect(updatedUser?.mustChangePassword).toBe(false);
        expect(updatedUser?.invitationStatus).toBe('teraktivasi');

        const loginRes = await app.handle(
          new Request('http://localhost/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'nasrul.aktivasi', password: 'BrandNewPassword123' }),
          }),
        );
        expect(loginRes.status).toBe(200);
      } finally {
        mailSpy.mockRestore();
      }
    });

    it('harus auto-provision akun dari tabel master mahasiswa jika belum ada di users dan mempropagasi error jika pengiriman email gagal', async () => {
      const mhsEmail = 'maba.aktivasi@politekniksorowako.ac.id';
      await db.insert(mahasiswa).values({
        nim: '2026999001',
        nama: 'Mahasiswa Baru Aktivasi',
        email: mhsEmail,
        jenisKelamin: 'L',
      });

      const mailSpy = spyOn(MailService, 'send').mockResolvedValueOnce({
        success: false,
        error: 'Simulated SMTP failure',
      });

      try {
        const failRes = await app.handle(
          new Request('http://localhost/auth/resend-activation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'maba.aktivasi' }),
          }),
        );
        expect(failRes.status).toBe(500);
        const failBody = (await failRes.json()) as { error?: string };
        expect(failBody.error).toContain('Simulated SMTP failure');

        const [provisioned] = await db.select().from(users).where(eq(users.email, mhsEmail)).limit(1);
        expect(provisioned).toBeDefined();
        expect(provisioned?.invitationStatus).toBe('gagal');
      } finally {
        mailSpy.mockRestore();
      }
    });
  });
});
