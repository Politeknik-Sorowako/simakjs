import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { users } from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Super Admin Impersonation (/auth/impersonate)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('menolak impersonasi jika pemanggil bukan Admin atau Super Admin (403)', async () => {
    const token = await getAuthToken('dosen_regular@test.com', 'dosen');

    const res = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: 999 }),
      }),
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('hanya untuk Admin atau Super Admin');
  });

  it('admin dapat melakukan impersonasi ke mahasiswa atau dosen, namun dilarang ke sesama admin (403)', async () => {
    const adminToken = await getAuthToken('admin_unit@test.com', 'admin');
    const [otherAdmin] = await db
      .insert(users)
      .values({
        email: 'other_admin@test.com',
        nama: 'Other Admin',
        password: 'hashedpassword',
        role: 'admin',
        isActive: true,
      })
      .returning();

    // Impersonate another admin -> rejected 403
    const resReject = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: otherAdmin.id }),
      }),
    );
    expect(resReject.status).toBe(403);
    const rejectBody = (await resReject.json()) as { error: string };
    expect(rejectBody.error).toContain('sesama Admin');

    // Impersonate regular mahasiswa -> success 200
    const [mhsUser] = await db
      .insert(users)
      .values({
        email: 'mhs_target@test.com',
        nama: 'Mhs Target',
        password: 'hashedpassword',
        role: 'mahasiswa',
        isActive: true,
      })
      .returning();

    const resOk = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: mhsUser.id }),
      }),
    );
    expect(resOk.status).toBe(200);
    const okBody = (await resOk.json()) as { user: { email: string } };
    expect(okBody.user.email).toBe('mhs_target@test.com');
  });

  it('menolak impersonasi ke akun sendiri (400)', async () => {
    const saToken = await getAuthToken('superadmin@test.com', 'super_admin');
    const [saUser] = await db.select().from(users).where(eq(users.email, 'superadmin@test.com')).limit(1);

    const res = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ userId: saUser.id }),
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('akun sendiri');
  });

  it('menolak impersonasi ke akun yang tidak ditemukan (404)', async () => {
    const saToken = await getAuthToken('superadmin@test.com', 'super_admin');

    const res = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ userId: 999999 }),
      }),
    );

    expect(res.status).toBe(404);
  });

  it('menolak impersonasi ke akun yang belum aktif (400)', async () => {
    const saToken = await getAuthToken('superadmin@test.com', 'super_admin');
    const [inactiveUser] = await db
      .insert(users)
      .values({
        email: 'inactive@test.com',
        nama: 'Inactive User',
        password: 'hashedpassword',
        role: 'mahasiswa',
        isActive: false,
      })
      .returning();

    const res = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ userId: inactiveUser.id }),
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('belum diaktifkan');
  });

  it('menolak impersonasi ke sesama super_admin (403)', async () => {
    const saToken = await getAuthToken('superadmin@test.com', 'super_admin');
    const [otherSa] = await db
      .insert(users)
      .values({
        email: 'other_sa@test.com',
        nama: 'Other SA',
        password: 'hashedpassword',
        role: 'super_admin',
        isActive: true,
      })
      .returning();

    const res = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ userId: otherSa.id }),
      }),
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('sesama Super Admin');
  });

  it('berhasil impersonasi ke pengguna lain dan kembali ke Super Admin', async () => {
    const saToken = await getAuthToken('superadmin@test.com', 'super_admin');
    const [saUser] = await db.select().from(users).where(eq(users.email, 'superadmin@test.com')).limit(1);

    const [targetUser] = await db
      .insert(users)
      .values({
        email: 'dosen_target@test.com',
        nama: 'Dosen Target',
        password: 'hashedpassword',
        role: 'dosen',
        isActive: true,
        mustChangePassword: true,
      })
      .returning();

    // 1. Start impersonation
    const impersonateRes = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ userId: targetUser.id }),
      }),
    );

    expect(impersonateRes.status).toBe(200);
    const impersonateBody = (await impersonateRes.json()) as {
      token: string;
      user: {
        id: number;
        email: string;
        nama: string;
        role: string;
        mustChangePassword: boolean;
        impersonator: { id: number; email: string; nama: string; role: string };
      };
    };

    expect(impersonateBody.user.id).toBe(targetUser.id);
    expect(impersonateBody.user.email).toBe('dosen_target@test.com');
    expect(impersonateBody.user.mustChangePassword).toBe(false); // bypassed
    expect(impersonateBody.user.impersonator.id).toBe(saUser.id);
    expect(impersonateBody.user.impersonator.email).toBe('superadmin@test.com');

    const impersonatedToken = impersonateBody.token;

    // 2. Cek GET /auth/me menggunakan token impersonasi
    const meRes = await app.handle(
      new Request('http://localhost/auth/me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${impersonatedToken}`,
        },
      }),
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      user: {
        id: number;
        email: string;
        impersonator?: { id: number; email: string };
      };
    };
    expect(meBody.user.id).toBe(targetUser.id);
    expect(meBody.user.impersonator).toBeDefined();
    expect(meBody.user.impersonator?.id).toBe(saUser.id);

    // 3. Menolak nested impersonation saat sedang dalam mode impersonasi
    const nestedRes = await app.handle(
      new Request('http://localhost/auth/impersonate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${impersonatedToken}`,
        },
        body: JSON.stringify({ userId: 123 }),
      }),
    );
    expect(nestedRes.status).toBe(403);

    // 4. Stop impersonation
    const stopRes = await app.handle(
      new Request('http://localhost/auth/impersonate/stop', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${impersonatedToken}`,
        },
      }),
    );
    expect(stopRes.status).toBe(200);
    const stopBody = (await stopRes.json()) as {
      token: string;
      user: {
        id: number;
        email: string;
        impersonator?: unknown;
      };
    };
    expect(stopBody.user.id).toBe(saUser.id);
    expect(stopBody.user.email).toBe('superadmin@test.com');
    expect(stopBody.user.impersonator).toBeUndefined();

    // 5. User normal tanpa penyamaran memanggil stop -> 400
    const nonImpersonateStop = await app.handle(
      new Request('http://localhost/auth/impersonate/stop', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${saToken}`,
        },
      }),
    );
    expect(nonImpersonateStop.status).toBe(400);

    // 6. Stop impersonasi berhasil memulihkan akun via email ketika adminId lama/tidak cocok
    const now = Math.floor(Date.now() / 1000);
    const { jwtPlugin } = await import('../plugins/jwt.plugin');
    const { Elysia } = await import('elysia');
    let staleIdToken = '';
    const tokenMaker = new Elysia().use(jwtPlugin).get('/sign', async ({ jwt }) => {
      staleIdToken = await jwt.sign({
        id: targetUser.id,
        email: targetUser.email,
        nama: targetUser.nama,
        role: targetUser.role,
        roles: [targetUser.role],
        impersonator: {
          id: 999999, // Stale / non-existent ID
          email: saUser.email, // Matched email
          nama: saUser.nama,
          role: saUser.role,
        },
        sessEpoch: 1,
        iat: now,
        exp: now + 3600,
      });
      return { ok: true };
    });
    await tokenMaker.handle(new Request('http://localhost/sign'));

    const fallbackStopRes = await app.handle(
      new Request('http://localhost/auth/impersonate/stop', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${staleIdToken}`,
        },
      }),
    );
    expect(fallbackStopRes.status).toBe(200);
    const fallbackStopBody = (await fallbackStopRes.json()) as { user: { id: number; email: string } };
    expect(fallbackStopBody.user.id).toBe(saUser.id);
    expect(fallbackStopBody.user.email).toBe(saUser.email);
  });
});
