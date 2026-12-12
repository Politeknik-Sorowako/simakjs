import { beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { KelasMahasiswaController } from '../controllers/kelas-mahasiswa.controller';
import {
  kelasMahasiswa,
  kelasMahasiswaAnggota,
  mahasiswa,
  periodeAkademik,
  programStudi,
  users,
} from '../models/schema';
import { KelasMahasiswaService } from '../services/kelas-mahasiswa.service';
import { db } from '../utils/db';
import type { AuthContext, UserPayload } from '../utils/types';
import { clearDatabase } from './test-helper';

const PERIODE = '20261';
const PERIODE_BERIKUT = '20262';

async function seed() {
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `KM${Date.now()}`, nama: 'Teknik Mesin', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values([
    { id: PERIODE, nama: 'Ganjil 2026/2027', aktif: true },
    { id: PERIODE_BERIKUT, nama: 'Genap 2026/2027', aktif: false },
  ]);
  const stamp = Date.now();
  const [mhsA] = await db
    .insert(mahasiswa)
    .values({
      nim: `KM${stamp}A`,
      nama: 'Mahasiswa A',
      email: `km${stamp}a@test.com`,
      programStudiId: prodi.id,
      angkatan: '2026',
      jenisKelamin: 'L' as const,
    })
    .returning();
  const [mhsB] = await db
    .insert(mahasiswa)
    .values({
      nim: `KM${stamp}B`,
      nama: 'Mahasiswa B',
      email: `km${stamp}b@test.com`,
      programStudiId: prodi.id,
      angkatan: '2026',
      jenisKelamin: 'L' as const,
    })
    .returning();
  return { prodi, mhsA, mhsB };
}

describe('KelasMahasiswaService', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('mengimpor definisi kelas dan melewati duplikat', async () => {
    const { prodi } = await seed();
    const result = await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [
      { tingkat: 1, huruf: 'A', spesialisasi: '' },
      { tingkat: 1, huruf: 'a', spesialisasi: '' },
      { tingkat: 1, huruf: 'A', spesialisasi: 'Pengelasan' },
      { tingkat: 9, huruf: 'A' },
    ]);

    expect(result.success).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors[0].pesan).toContain('1 sampai 8');

    const rows = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.periodeId, PERIODE));
    expect(rows).toHaveLength(2);
  });

  it('menolak anggota pada kelas XY ambigu tanpa spesialisasi', async () => {
    const { prodi, mhsA, mhsB } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [
      { tingkat: 1, huruf: 'A', spesialisasi: '' },
      { tingkat: 1, huruf: 'A', spesialisasi: 'Pengelasan' },
    ]);

    const tanpaSpesialisasi = await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [
      { nim: mhsA.nim, tingkat: 1, huruf: 'A' },
    ]);
    expect(tanpaSpesialisasi.failed).toBe(1);
    expect(tanpaSpesialisasi.errors[0].pesan).toContain('ambigu');

    const denganSpesialisasi = await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [
      { nim: mhsA.nim, tingkat: 1, huruf: 'A', spesialisasi: 'pengelasan' },
      { nim: mhsB.nim, tingkat: 1, huruf: 'A' },
    ]);
    // mhsB tetap ambigu, mhsA cocok case-insensitive.
    expect(denganSpesialisasi.success).toBe(1);
    expect(denganSpesialisasi.failed).toBe(1);

    const labelMap = await KelasMahasiswaService.getLabelMap(PERIODE, [mhsA.id, mhsB.id]);
    expect(labelMap.get(mhsA.id)).toBe('1A · Pengelasan');
    expect(labelMap.get(mhsB.id)).toBeUndefined();
  });

  it('menyalin kelas & anggota dengan offset tingkat', async () => {
    const { prodi, mhsA } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [{ tingkat: 1, huruf: 'A', spesialisasi: '' }]);
    await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [{ nim: mhsA.nim, tingkat: 1, huruf: 'A' }]);

    const result = await KelasMahasiswaService.copyFromPeriode({
      sourcePeriodeId: PERIODE,
      targetPeriodeId: PERIODE_BERIKUT,
      programStudiId: prodi.id,
      tingkatOffset: 1,
      includeAnggota: true,
      mode: 'merge',
    });

    expect(result.kelasDibuat).toBe(1);
    expect(result.anggotaDibuat).toBe(1);

    const target = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.periodeId, PERIODE_BERIKUT));
    expect(target).toHaveLength(1);
    expect(target[0].tingkat).toBe(2);

    const labelMap = await KelasMahasiswaService.getLabelMap(PERIODE_BERIKUT, [mhsA.id]);
    expect(labelMap.get(mhsA.id)).toBe('2A');
  });

  it('impor anggota dengan NIM duplikat: entri terakhir menang', async () => {
    const { prodi, mhsA } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [
      { tingkat: 1, huruf: 'A' },
      { tingkat: 1, huruf: 'B' },
    ]);

    const result = await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [
      { nim: mhsA.nim, tingkat: 1, huruf: 'A' },
      { nim: mhsA.nim, tingkat: 1, huruf: 'B' },
    ]);
    expect(result.success).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.failed).toBe(0);

    const [anggota] = await db
      .select()
      .from(kelasMahasiswaAnggota)
      .where(eq(kelasMahasiswaAnggota.mahasiswaId, mhsA.id));
    const [kelasB] = await db
      .select()
      .from(kelasMahasiswa)
      .where(and(eq(kelasMahasiswa.periodeId, PERIODE), eq(kelasMahasiswa.huruf, 'B')));
    expect(anggota.kelasMahasiswaId).toBe(kelasB.id);
  });

  it('menonaktifkan kelas yang masih punya anggota', async () => {
    const { prodi, mhsA } = await seed();
    const created = await KelasMahasiswaService.create({
      periodeId: PERIODE,
      programStudiId: prodi.id,
      tingkat: 1,
      huruf: 'A',
    });
    await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [{ nim: mhsA.nim, tingkat: 1, huruf: 'A' }]);

    const deleted = await KelasMahasiswaService.delete(created.id);
    expect(deleted.deactivated).toBe(true);

    const [row] = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.id, created.id));
    expect(row.isActive).toBe(false);
  });
});

describe('KelasMahasiswaController — scope prodi', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  async function seedProdiUser(programStudiId: number): Promise<UserPayload> {
    const stamp = Date.now();
    const [row] = await db
      .insert(users)
      .values({
        email: `prodi-scope-${stamp}@test.com`,
        password: 'x',
        nama: 'Kaprodi Terbatas',
        role: 'prodi',
        prodiIds: [programStudiId],
        isActive: true,
      })
      .returning({ id: users.id, email: users.email, nama: users.nama });
    return { id: row.id, email: row.email, nama: row.nama, role: 'prodi', roles: ['prodi'] };
  }

  // biome-ignore lint/suspicious/noExplicitAny: test double for Elysia AuthContext
  function makeCtx(user: UserPayload, overrides: Record<string, unknown> = {}): any {
    return {
      set: { status: 200, headers: {} },
      params: {},
      query: {},
      body: {},
      getCurrentUser: async () => user,
      ...overrides,
    } satisfies Partial<AuthContext>;
  }

  it('menolak getAnggota/update/delete lintas prodi', async () => {
    const { prodi } = await seed();
    const [prodiLain] = await db
      .insert(programStudi)
      .values({ kode: `LAIN${Date.now()}`, nama: 'Prodi Lain', jenjang: 'D4' })
      .returning();
    const kelasLain = await KelasMahasiswaService.create({
      periodeId: PERIODE,
      programStudiId: prodiLain.id,
      tingkat: 1,
      huruf: 'A',
    });
    const user = await seedProdiUser(prodi.id);

    const ctxAnggota = makeCtx(user, { params: { id: String(kelasLain.id) } });
    await KelasMahasiswaController.getAnggota(ctxAnggota);
    expect(ctxAnggota.set.status).toBe(403);

    const ctxUpdate = makeCtx(user, { params: { id: String(kelasLain.id) }, body: { tingkat: 2 } });
    await KelasMahasiswaController.update(ctxUpdate);
    expect(ctxUpdate.set.status).toBe(403);

    const ctxDelete = makeCtx(user, { params: { id: String(kelasLain.id) } });
    await KelasMahasiswaController.delete(ctxDelete);
    expect(ctxDelete.set.status).toBe(403);

    const [row] = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.id, kelasLain.id));
    expect(row.tingkat).toBe(1);
    expect(row.isActive).toBe(true);
  });

  it('menolak removeAnggota untuk keanggotaan di kelas prodi lain', async () => {
    const { prodi } = await seed();
    const [prodiLain] = await db
      .insert(programStudi)
      .values({ kode: `LAINM${Date.now()}`, nama: 'Prodi Lain', jenjang: 'D4' })
      .returning();
    const [mhsLain] = await db
      .insert(mahasiswa)
      .values({
        nim: `LAIN${Date.now()}`,
        nama: 'Mahasiswa Prodi Lain',
        email: `lain${Date.now()}@test.com`,
        programStudiId: prodiLain.id,
        angkatan: '2026',
        jenisKelamin: 'L' as const,
      })
      .returning();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodiLain.id, [{ tingkat: 1, huruf: 'A' }]);
    await KelasMahasiswaService.importAnggota(PERIODE, prodiLain.id, [{ nim: mhsLain.nim, tingkat: 1, huruf: 'A' }]);
    const user = await seedProdiUser(prodi.id);

    const ctx = makeCtx(user, { query: { periodeId: PERIODE, mahasiswaId: String(mhsLain.id) } });
    await KelasMahasiswaController.removeAnggota(ctx);
    expect(ctx.set.status).toBe(403);
    const masihAda = await db
      .select()
      .from(kelasMahasiswaAnggota)
      .where(eq(kelasMahasiswaAnggota.mahasiswaId, mhsLain.id));
    expect(masihAda).toHaveLength(1);
  });

  it('mengizinkan removeAnggota pada kelas prodi sendiri', async () => {
    const { prodi, mhsA } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [{ tingkat: 1, huruf: 'A' }]);
    await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [{ nim: mhsA.nim, tingkat: 1, huruf: 'A' }]);
    const user = await seedProdiUser(prodi.id);

    const ctx = makeCtx(user, { query: { periodeId: PERIODE, mahasiswaId: String(mhsA.id) } });
    await KelasMahasiswaController.removeAnggota(ctx);
    expect(ctx.set.status).toBe(200);
    const sisa = await db.select().from(kelasMahasiswaAnggota).where(eq(kelasMahasiswaAnggota.mahasiswaId, mhsA.id));
    expect(sisa).toHaveLength(0);
  });

  it('mengizinkan akses ke kelas prodi sendiri', async () => {
    const { prodi } = await seed();
    const kelasSendiri = await KelasMahasiswaService.create({
      periodeId: PERIODE,
      programStudiId: prodi.id,
      tingkat: 1,
      huruf: 'A',
    });
    const user = await seedProdiUser(prodi.id);

    const ctx = makeCtx(user, { params: { id: String(kelasSendiri.id) } });
    const res = await KelasMahasiswaController.getAnggota(ctx);
    expect(ctx.set.status).toBe(200);
    expect(res.success).toBe(true);
  });

  it('handler tetap berjalan saat dipanggil Elysia tanpa binding this', async () => {
    const { prodi } = await seed();
    const kelasSendiri = await KelasMahasiswaService.create({
      periodeId: PERIODE,
      programStudiId: prodi.id,
      tingkat: 1,
      huruf: 'A',
    });
    const user = await seedProdiUser(prodi.id);

    // Elysia memanggil handler sebagai fungsi lepas: `this` tidak terikat.
    const handler = KelasMahasiswaController.getAnggota;
    const ctx = makeCtx(user, { params: { id: String(kelasSendiri.id) } });
    const res = await handler(ctx);
    expect(ctx.set.status).toBe(200);
    expect(res.success).toBe(true);
  });
});
