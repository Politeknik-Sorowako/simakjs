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
  users,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

interface TindakLanjutList {
  data: Array<{ id: number; programStudiId: number | null }>;
  total: number;
  page: number;
  limit: number;
}

const authGet = (path: string, token: string) =>
  app.handle(new Request(`http://localhost${path}`, { headers: { Authorization: `Bearer ${token}` } }));

describe('Prodi-scope pada tindak lanjut kedisiplinan (SP)', () => {
  const periode = '20261';
  let adminToken: string;
  let kaprodiAToken: string;
  let prodiAId: number;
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

    // Kaprodi yang di-scope hanya ke prodi A.
    kaprodiAToken = await getAuthToken('kaprodi_tl_scope_a@test.com', 'kaprodi');
    const [kaprodiUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, 'kaprodi_tl_scope_a@test.com'));
    await db.insert(userProdiScopes).values({ userId: kaprodiUser.id, programStudiId: prodiAId });
  });

  describe('GET /pelanggaran/tindak-lanjut/:id', () => {
    it('kaprodi dapat membaca kasus pada prodi yang di-scope', async () => {
      const res = await authGet(`/pelanggaran/tindak-lanjut/${tlAId}`, kaprodiAToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { id: number; programStudiId: number };
      expect(body.id).toBe(tlAId);
      expect(body.programStudiId).toBe(prodiAId);
    });

    it('kaprodi ditolak membaca kasus prodi lain (403)', async () => {
      const res = await authGet(`/pelanggaran/tindak-lanjut/${tlBId}`, kaprodiAToken);
      expect(res.status).toBe(403);
    });

    it('admin (global) dapat membaca kasus prodi mana pun', async () => {
      const res = await authGet(`/pelanggaran/tindak-lanjut/${tlBId}`, adminToken);
      expect(res.status).toBe(200);
    });
  });

  describe('GET /pelanggaran/tindak-lanjut (listing)', () => {
    it('kaprodi hanya melihat kasus pada prodi yang di-scope', async () => {
      const res = await authGet('/pelanggaran/tindak-lanjut?limit=50', kaprodiAToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(1);
      expect(body.data.map((r) => r.id)).toEqual([tlAId]);
    });

    it('admin global melihat seluruh kasus', async () => {
      const res = await authGet('/pelanggaran/tindak-lanjut?limit=50', adminToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(2);
    });

    it('kaprodi tanpa scope prodi → list kosong (fail-closed)', async () => {
      const noScopeToken = await getAuthToken('kaprodi_tl_noscope@test.com', 'kaprodi');
      const res = await authGet('/pelanggaran/tindak-lanjut?limit=50', noScopeToken);
      expect(res.status).toBe(200);
      const body = (await res.json()) as TindakLanjutList;
      expect(body.total).toBe(0);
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

      const resKaprodi = await authGet(`/pelanggaran/tindak-lanjut/${tlTanpaProdi.id}`, kaprodiAToken);
      expect(resKaprodi.status).toBe(403);

      const resAdmin = await authGet(`/pelanggaran/tindak-lanjut/${tlTanpaProdi.id}`, adminToken);
      expect(resAdmin.status).toBe(200);

      // Baris tanpa prodi tidak boleh ikut terhitung pada listing non-global.
      const resList = await authGet('/pelanggaran/tindak-lanjut?limit=50', kaprodiAToken);
      const listBody = (await resList.json()) as TindakLanjutList;
      expect(listBody.total).toBe(1);
      expect(listBody.data.map((r) => r.id)).not.toContain(tlTanpaProdi.id);
    });
  });

  describe('aksi tulis lintas prodi', () => {
    it('kaprodi tidak dapat mengisi form kasus prodi lain (403) dan status tidak berubah', async () => {
      const res = await app.handle(
        new Request(`http://localhost/pelanggaran/tindak-lanjut/${tlBId}/form`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${kaprodiAToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ formCoaching: { ringkasanMasalah: 'lintas prodi' } }),
        }),
      );
      expect(res.status).toBe(403);

      const [row] = await db
        .select({ status: pelanggaranTindakLanjut.status })
        .from(pelanggaranTindakLanjut)
        .where(eq(pelanggaranTindakLanjut.id, tlBId));
      expect(row.status).toBe('MENUNGGU_FORM');
    });

    it('kaprodi dapat mengisi form kasus pada prodi sendiri', async () => {
      const res = await app.handle(
        new Request(`http://localhost/pelanggaran/tindak-lanjut/${tlAId}/form`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${kaprodiAToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ formCoaching: { ringkasanMasalah: 'dalam prodi' } }),
        }),
      );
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

      const res = await app.handle(
        new Request(`http://localhost/pelanggaran/tindak-lanjut/${tlBId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${kaprodiAToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ metode: 'MANUAL', catatan: 'lintas prodi' }),
        }),
      );
      expect(res.status).toBe(403);
    });
  });
});
