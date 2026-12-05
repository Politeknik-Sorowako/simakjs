import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { programStudi, userProdiScopes, users } from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

const api = (path: string, token: string, method: string, body?: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

describe('User prodi-scope: validasi & sinkronisasi dua store', () => {
  let adminToken: string;
  let prodiAId: number;

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin_userscope@test.com', 'admin');
    const [p] = await db
      .insert(programStudi)
      .values({ kode: `USP_${Date.now()}`, nama: 'Prodi USP', jenjang: 'D4' })
      .returning();
    prodiAId = p.id;
  });

  const createUser = (email: string, prodiIds: number[]) =>
    api('/users', adminToken, 'POST', {
      email,
      password: 'Password123',
      nama: 'User Scope',
      role: 'kaprodi',
      prodiIds,
    });

  it('createUser menyinkronkan users.prodi_ids dan user_prodi_scopes', async () => {
    const res = await createUser('new_scope@test.com', [prodiAId]);
    expect(res.status).toBe(201);

    const [u] = await db.select().from(users).where(eq(users.email, 'new_scope@test.com'));
    expect(u.prodiIds).toEqual([prodiAId]);
    const scopes = await db.select().from(userProdiScopes).where(eq(userProdiScopes.userId, u.id));
    expect(scopes.map((s) => s.programStudiId)).toEqual([prodiAId]);
  });

  it('createUser menolak prodiId yang tidak ada (400) tanpa membuat akun', async () => {
    const res = await createUser('bad_scope@test.com', [99999999]);
    expect(res.status).toBe(400);

    const found = await db.select().from(users).where(eq(users.email, 'bad_scope@test.com'));
    expect(found.length).toBe(0);
  });

  it('updateProdiScope menolak prodiId yang tidak ada (400) dan tidak mengubah store', async () => {
    await createUser('upd_scope@test.com', [prodiAId]);
    const [u] = await db.select().from(users).where(eq(users.email, 'upd_scope@test.com'));

    const res = await api(`/users/${u.id}/prodi-scope`, adminToken, 'PUT', { prodiIds: [99999999] });
    expect(res.status).toBe(400);

    const [after] = await db.select().from(users).where(eq(users.id, u.id));
    expect(after.prodiIds).toEqual([prodiAId]);
  });

  it('updateProdiScope valid menyinkronkan kedua store (dedupe)', async () => {
    await createUser('upd_ok@test.com', []);
    const [u] = await db.select().from(users).where(eq(users.email, 'upd_ok@test.com'));

    const res = await api(`/users/${u.id}/prodi-scope`, adminToken, 'PUT', { prodiIds: [prodiAId, prodiAId] });
    expect(res.status).toBe(200);

    const [after] = await db.select().from(users).where(eq(users.id, u.id));
    expect(after.prodiIds).toEqual([prodiAId]);
    const scopes = await db.select().from(userProdiScopes).where(eq(userProdiScopes.userId, u.id));
    expect(scopes.map((s) => s.programStudiId)).toEqual([prodiAId]);
  });

  it('createUser tidak membocorkan field sensitif pada response', async () => {
    const res = await createUser('nopw_scope@test.com', [prodiAId]);
    expect(res.status).toBe(201);

    const body = (await res.json()) as Record<string, unknown>;
    for (const sensitive of ['password', 'twoFactorSecret', 'twoFactorRecoveryCodes', 'googleId']) {
      expect(sensitive in body).toBe(false);
    }
    expect(body.email).toBe('nopw_scope@test.com');
    expect(body.prodiIds).toEqual([prodiAId]);
  });

  it('PUT /prodi-scope/:userId menolak prodiId tidak ada (400) tanpa mengubah store', async () => {
    await createUser('sib_invalid@test.com', [prodiAId]);
    const [u] = await db.select().from(users).where(eq(users.email, 'sib_invalid@test.com'));

    const res = await api(`/prodi-scope/${u.id}`, adminToken, 'PUT', { prodiIds: [99999999] });
    expect(res.status).toBe(400);

    const [after] = await db.select().from(users).where(eq(users.id, u.id));
    expect(after.prodiIds).toEqual([prodiAId]);
    const scopes = await db.select().from(userProdiScopes).where(eq(userProdiScopes.userId, u.id));
    expect(scopes.map((s) => s.programStudiId)).toEqual([prodiAId]);
  });

  it('PUT /prodi-scope/:userId menolak ID pengguna tidak valid (400), bukan 500', async () => {
    const res = await api('/prodi-scope/abc', adminToken, 'PUT', { prodiIds: [prodiAId] });
    expect(res.status).toBe(400);

    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('ID pengguna tidak valid');
  });

  it('PUT /prodi-scope/:userId mengembalikan 404 bila pengguna tidak ada', async () => {
    const res = await api('/prodi-scope/99999999', adminToken, 'PUT', { prodiIds: [prodiAId] });
    expect(res.status).toBe(404);
  });

  it('PUT /prodi-scope/:userId valid menyinkronkan kedua store (dedupe)', async () => {
    await createUser('sib_ok@test.com', []);
    const [u] = await db.select().from(users).where(eq(users.email, 'sib_ok@test.com'));

    const res = await api(`/prodi-scope/${u.id}`, adminToken, 'PUT', { prodiIds: [prodiAId, prodiAId] });
    expect(res.status).toBe(200);

    const [after] = await db.select().from(users).where(eq(users.id, u.id));
    expect(after.prodiIds).toEqual([prodiAId]);
    const scopes = await db.select().from(userProdiScopes).where(eq(userProdiScopes.userId, u.id));
    expect(scopes.map((s) => s.programStudiId)).toEqual([prodiAId]);
  });
});
