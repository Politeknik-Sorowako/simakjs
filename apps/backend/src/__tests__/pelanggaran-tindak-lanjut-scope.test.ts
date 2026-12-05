import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  mahasiswa,
  pelanggaranTindakLanjut,
  pelanggaranTindakLanjutPersetujuan,
  periodeAkademik,
  programStudi,
  userProdiScopes,
  userRoles,
  users,
} from '../models/schema';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

interface TindakLanjutList {
  data: Array<{ id: number; programStudiId: number | null }>;
  total: number;
  page: number;
  limit: number;
}

const authRequest = (path: string, token: string, method = 'GET', body?: unknown) =>
  app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

describe('Prodi-scope pada tindak lanjut kedisiplinan (SP)', () => {
  const periode = '20261';
  let adminToken: string;
  let kaprodiAToken: string;
  let prodiAId: number;
  let mhsAId: number;
  let tlAId: number;
  let tlBId: number;

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin_tl_scope@test.com', 'admin');

    const [prodiA] = await db
      .insert(programStudi)
      .values({ kode: `TLA_${Date.now()}`, nama: 'Prodi TL A', jenjang: 'D4' })
      .returning();
    const [prodiB] = await db
      .insert(programStudi)
      .values({ kode: `TLB_${Date.now()}`, nama: 'Prodi TL B', jenjang: 'D4' })
      .returning();
    prodiAId = prodiA.id;

    await db.insert(periodeAkademik).values({ id: periode, nama: 'Ganjil 2026/2027', aktif: true });

    const ts = Date.now();
    const [mhsA] = await db
      .insert(mahasiswa)
      .values({
        nim: `TLA${String(ts).slice(-5)}`,
        nama: 'Mhs TL A',
        email: `mhs_tl_a_${ts}@test.com`,
        programStudiId: prodiA.id,
        status: 'aktif',
        angkatan: '2026',
        namaIbuKandung: 'Ibu A',
        nik: `NIKT${String(ts).slice(-12)}`,
        jenisKelamin: 'L',
        tanggalLahir: '2000-01-01',
      })
      .returning();
    mhsAId = mhsA.id;
    const [mhsB] = await db
      .insert(mahasiswa)
      .values({
        nim: `TLB${String(ts).slice(-5)}`,
        nama: 'Mhs TL B',
        email: `mhs_tl_b_${ts}@test.com`,
        programStudiId: prodiB.id,
        status: 'aktif',
        angkatan: '2026',
        namaIbuKandung: 'Ibu B',
        nik: `NIKU${String(ts).slice(-12)}`,
        jenisKelamin: 'P',
        tanggalLahir: '2001-01-01',
      })
      .returning();

    const [tlA] = await db
      .insert(pelanggaranTindakLanjut)
      .values({
        mahasiswaId: mhsA.id,
        periodeId: periode,
        tingkat: 'LEVEL_1',
        pemicuTipe: 'SEMESTER',
        pemicuTNilai: 1,
      })
      .returning();
    const [tlB] = await db
      .insert(pelanggaranTindakLanjut)
      .values({
        mahasiswaId: mhsB.id,
        periodeId: periode,
        tingkat: 'LEVEL_1',
        pemicuTipe: 'SEMESTER',
        pemicuTNilai: 1,
      })
      .returning();
    tlAId = tlA.id;
    tlBId = tlB.id;

    // Kaprodi yang di-scope hanya ke prodi A (via tabel scope).
    kaprodiAToken = await getAuthToken('kaprodi_tl_scope_a@test.com', 'kaprodi');
    const [kaprodiUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, 'kaprodi_tl_scope_a@test.com'));
    await db.insert(userProdiScopes).values({ userId: kaprodiUser.id, programStudiId: prodiAId });
  });

  /** Buat kasus LEVEL_2 berstatus menunggu persetujuan dengan rantai step tertentu. */
  const seedApprovalCase = async (approverRoles: string[]): Promise<number> => {
    const [tl] = await db
      .insert(pelanggaranTindakLanjut)
      .values({
        mahasiswaId: mhsAId,
        periodeId: periode,
        tingkat: 'LEVEL_2',
        pemicuTipe: 'SEMESTER',
        pemicuTNilai: 2,
        status: 'MENUNGGU_PERSETUJUAN',
      })
      .returning();
    await db.insert(pelanggaranTindakLanjutPersetujuan).values(
      approverRoles.map((role, i) => ({
        tindakLanjutId: tl.id,
        approverRole: role,
        urutan: i + 1,
        status: 'MENUNGGU',
      })),
    );
    return tl.id;
  };

  const scopedUserToken = async (email: string, role: 'prodi' | 'kaprodi', prodiId: number) => {
    const token = await getAuthToken(email, role);
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    await db.insert(userProdiScopes).values({ userId: u.id, programStudiId: prodiId });
    return token;
  };

  describe('GET /pelanggaran/tindak-lanjut/:id', () => {
    it('kaprodi dapat membaca kasus pada prodi yang di-scope', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlAId}`, kaprodiAToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { id: number; programStudiId: number };
      expect(body.id).toBe(tlAId);
      expect(body.programStudiId).toBe(prodiAId);
    });

    it('kaprodi ditolak membaca kasus prodi lain (403)', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlBId}`, kaprodiAToken);
      expect(res.status).toBe(403);
    });

    it('admin (global) dapat membaca kasus prodi mana pun', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlBId}`, adminToken);
      expect(res.status).toBe(200);
    });
  });

  describe('GET /pelanggaran/tindak-lanjut (listing)', () => {
    it('kaprodi hanya melihat kasus pada prodi yang di-scope', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut?limit=50', kaprodiAToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(1);
      expect(body.data.map((r) => r.id)).toEqual([tlAId]);
    });

    it('admin global melihat seluruh kasus', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut?limit=50', adminToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(2);
    });

    it('kaprodi tanpa scope prodi → list kosong (fail-closed)', async () => {
      const noScopeToken = await getAuthToken('kaprodi_tl_noscope@test.com', 'kaprodi');
      const res = await authRequest('/pelanggaran/tindak-lanjut?limit=50', noScopeToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(0);
    });

    it('anti-lockout: scope legacy users.prodi_ids tetap diakui tanpa user_prodi_scopes', async () => {
      const legacyToken = await getAuthToken('kaprodi_tl_legacy@test.com', 'kaprodi');
      await db
        .update(users)
        .set({ prodiIds: [prodiAId] })
        .where(eq(users.email, 'kaprodi_tl_legacy@test.com'));
      const res = await authRequest('/pelanggaran/tindak-lanjut?limit=50', legacyToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(1);
      expect(body.data.map((r) => r.id)).toEqual([tlAId]);
    });
  });

  describe('POST /pelanggaran/tindak-lanjut/:id/reject (otorisasi)', () => {
    it('approver tahap aktif (kaprodi) boleh mengembalikan berkas', async () => {
      const tlId = await seedApprovalCase(['kaprodi', 'wadir1', 'wadir3']);
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlId}/reject`, kaprodiAToken, 'POST', {
        catatan: 'Perlu perbaikan',
      });
      expect(res.status).toBe(200);
    });

    it('staf dalam scope tetapi bukan approver tahap aktif → 403', async () => {
      const tlId = await seedApprovalCase(['kaprodi', 'wadir1', 'wadir3']);
      const prodiToken = await scopedUserToken('prodi_tl_reject@test.com', 'prodi', prodiAId);
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlId}/reject`, prodiToken, 'POST', {
        catatan: 'Coba kembalikan',
      });
      expect(res.status).toBe(403);
    });

    it('admin multi-role (role legacy bukan admin) tetap boleh menolak', async () => {
      // Regresi: `users.role` diisi role pertama dari `roles[]` (lihat user.controller),
      // sehingga admin multi-role bisa punya role legacy `kaprodi`. Bypass admin harus
      // dievaluasi terhadap gabungan `roles`, bukan hanya `user.role`.
      const email = 'admin_multi_tl@test.com';
      await getAuthToken(email, 'kaprodi');
      const [multiUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      await db.insert(userRoles).values({ userId: multiUser.id, role: 'admin' });
      // Login ulang agar JWT memuat roles gabungan ['kaprodi', 'admin'].
      const loginRes = await app.handle(
        new Request('http://localhost/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: 'password123' }),
        }),
      );
      const { token } = (await loginRes.json()) as { token: string };

      // Tahap aktif = wadir1 (bukan role primer user) agar hanya bypass admin yang lolos.
      const tlId = await seedApprovalCase(['wadir1', 'wadir3']);
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlId}/reject`, token, 'POST', {
        catatan: 'Ditolak admin multi-role',
      });
      expect(res.status).toBe(200);
    });
  });

  describe('POST /pelanggaran/tindak-lanjut/:id/batal (otorisasi)', () => {
    it('kaprodi tidak boleh membatalkan kasus (403)', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlAId}/batal`, kaprodiAToken, 'POST', {
        alasan: 'Batal uji',
      });
      expect(res.status).toBe(403);
    });

    it('kemahasiswaan boleh membatalkan kasus', async () => {
      const kemhsToken = await getAuthToken('kemhs_tl_batal@test.com', 'kemahasiswaan');
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlAId}/batal`, kemhsToken, 'POST', {
        alasan: 'Batal uji',
      });
      expect(res.status).toBe(200);
    });
  });

  describe('kasus mahasiswa tanpa prodi (programStudiId null)', () => {
    it('non-global ditolak (fail-closed), global tetap boleh membaca', async () => {
      const ts = Date.now();
      const [mhsTanpaProdi] = await db
        .insert(mahasiswa)
        .values({
          nim: `TLN${String(ts).slice(-5)}`,
          nama: 'Mhs TL Tanpa Prodi',
          email: `mhs_tl_noprodi_${ts}@test.com`,
          programStudiId: null,
          status: 'aktif',
          angkatan: '2026',
          nik: `NIKN${String(ts).slice(-12)}`,
          jenisKelamin: 'L',
          tanggalLahir: '2000-01-01',
        })
        .returning();
      const [tlTanpaProdi] = await db
        .insert(pelanggaranTindakLanjut)
        .values({
          mahasiswaId: mhsTanpaProdi.id,
          periodeId: periode,
          tingkat: 'LEVEL_1',
          pemicuTipe: 'SEMESTER',
          pemicuTNilai: 1,
        })
        .returning();

      const resKaprodi = await authRequest(`/pelanggaran/tindak-lanjut/${tlTanpaProdi.id}`, kaprodiAToken);
      expect(resKaprodi.status).toBe(403);

      const resAdmin = await authRequest(`/pelanggaran/tindak-lanjut/${tlTanpaProdi.id}`, adminToken);
      expect(resAdmin.status).toBe(200);

      // Baris tanpa prodi tidak boleh ikut terhitung pada listing non-global.
      const resList = await authRequest('/pelanggaran/tindak-lanjut?limit=50', kaprodiAToken);
      const listBody = (await resList.json()) as TindakLanjutList;
      expect(listBody.total).toBe(1);
      expect(listBody.data.map((r) => r.id)).not.toContain(tlTanpaProdi.id);
    });
  });

  describe('aksi tulis lintas prodi', () => {
    it('kaprodi tidak dapat mengisi form kasus prodi lain (403) dan status tidak berubah', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlBId}/form`, kaprodiAToken, 'PUT', {
        formCoaching: { ringkasanMasalah: 'lintas prodi' },
      });
      expect(res.status).toBe(403);

      const [row] = await db
        .select({ status: pelanggaranTindakLanjut.status })
        .from(pelanggaranTindakLanjut)
        .where(eq(pelanggaranTindakLanjut.id, tlBId));
      expect(row.status).toBe('MENUNGGU_FORM');
    });

    it('kaprodi dapat mengisi form kasus pada prodi sendiri', async () => {
      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlAId}/form`, kaprodiAToken, 'PUT', {
        formCoaching: { ringkasanMasalah: 'dalam prodi' },
      });
      expect(res.status).toBe(200);

      const [row] = await db
        .select({ status: pelanggaranTindakLanjut.status })
        .from(pelanggaranTindakLanjut)
        .where(eq(pelanggaranTindakLanjut.id, tlAId));
      expect(row.status).toBe('MENUNGGU_PERSETUJUAN');
    });

    it('kaprodi tidak dapat menyetujui kasus prodi lain (403)', async () => {
      await db
        .update(pelanggaranTindakLanjut)
        .set({ status: 'MENUNGGU_PERSETUJUAN' })
        .where(eq(pelanggaranTindakLanjut.id, tlBId));
      await db.insert(pelanggaranTindakLanjutPersetujuan).values({
        tindakLanjutId: tlBId,
        approverRole: 'kaprodi',
        urutan: 1,
        status: 'MENUNGGU',
      });

      const res = await authRequest(`/pelanggaran/tindak-lanjut/${tlBId}/approve`, kaprodiAToken, 'POST', {
        metode: 'MANUAL',
        catatan: 'lintas prodi',
      });
      expect(res.status).toBe(403);
    });
  });

  describe('404 saat kasus tidak ditemukan', () => {
    it('GET /:id kasus tidak ada → 404', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut/99999999', adminToken);
      expect(res.status).toBe(404);
    });

    it('POST /:id/reject kasus tidak ada → 404', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut/99999999/reject', adminToken, 'POST', {
        catatan: 'x',
      });
      expect(res.status).toBe(404);
    });

    it('POST /:id/approve kasus tidak ada → 404', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut/99999999/approve', adminToken, 'POST', {
        metode: 'MANUAL',
      });
      expect(res.status).toBe(404);
    });

    it('POST /:id/batal kasus tidak ada → 404', async () => {
      const res = await authRequest('/pelanggaran/tindak-lanjut/99999999/batal', adminToken, 'POST', {
        alasan: 'tidak ada',
      });
      expect(res.status).toBe(404);
    });
  });

  describe('Rekonsiliasi store scope (users.prodi_ids mirror)', () => {
    it('setUserScopes & removeUserScope menyinkronkan users.prodi_ids', async () => {
      await getAuthToken('kaprodi_mirror@test.com', 'kaprodi');
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'kaprodi_mirror@test.com'));

      await ProdiScopeService.setUserScopes(u.id, [prodiAId]);
      const [afterSet] = await db.select({ prodiIds: users.prodiIds }).from(users).where(eq(users.id, u.id));
      expect(afterSet.prodiIds).toEqual([prodiAId]);

      await ProdiScopeService.removeUserScope(u.id, prodiAId);
      const [afterRemove] = await db.select({ prodiIds: users.prodiIds }).from(users).where(eq(users.id, u.id));
      expect(afterRemove.prodiIds).toEqual([]);
    });

    it('addUserScope menyinkronkan users.prodi_ids (idempoten)', async () => {
      await getAuthToken('kaprodi_mirror_add@test.com', 'kaprodi');
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'kaprodi_mirror_add@test.com'));

      await ProdiScopeService.addUserScope(u.id, prodiAId);
      await ProdiScopeService.addUserScope(u.id, prodiAId);
      const [row] = await db.select({ prodiIds: users.prodiIds }).from(users).where(eq(users.id, u.id));
      expect(row.prodiIds).toEqual([prodiAId]);
    });

    it('PUT /users/:id/prodi-scope menyinkronkan kedua store & menormalkan duplikat', async () => {
      await getAuthToken('kaprodi_put_scope@test.com', 'kaprodi');
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'kaprodi_put_scope@test.com'));

      const res = await authRequest(`/users/${u.id}/prodi-scope`, adminToken, 'PUT', {
        prodiIds: [prodiAId, prodiAId],
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { user: { prodiIds: number[] } };
      expect(body.user.prodiIds).toEqual([prodiAId]);

      const scopes = await db
        .select({ programStudiId: userProdiScopes.programStudiId })
        .from(userProdiScopes)
        .where(eq(userProdiScopes.userId, u.id));
      expect(scopes.map((s) => s.programStudiId)).toEqual([prodiAId]);

      const [row] = await db.select({ prodiIds: users.prodiIds }).from(users).where(eq(users.id, u.id));
      expect(row.prodiIds).toEqual([prodiAId]);
    });

    it('PUT /users/:id/prodi-scope menolak ID bukan bilangan bulat positif', async () => {
      await getAuthToken('kaprodi_put_bad@test.com', 'kaprodi');
      const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'kaprodi_put_bad@test.com'));

      const res = await authRequest(`/users/${u.id}/prodi-scope`, adminToken, 'PUT', {
        prodiIds: [prodiAId, 0],
      });
      expect(res.status).toBe(400);
    });
  });
});
