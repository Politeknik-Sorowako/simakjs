import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { kompensasiBayar, mahasiswa, programStudi, userProdiScopes, users } from '../models/schema';
import { SystemParameterService } from '../services/system-parameter.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

function makeCsvRequest(csv: string, token: string, mode: string = 'skip'): Request {
  const formData = new FormData();
  formData.append('file', new File([csv], 'pembayaran.csv', { type: 'text/csv' }));
  formData.append('mode', mode);
  return new Request('http://localhost/presensi/kompensasi/bayar/import', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
}

describe('Pembayaran Kompensasi — Opsi Global Batas Harian', () => {
  let adminToken: string;
  let superAdminToken: string;
  let prodiToken: string;
  let kemahasiswaanToken: string;
  let keuanganToken: string;
  let mhsToken: string;
  let prodiId: number;
  let mhsId: number;
  let mhsNim: string;
  let mhs2Nim: string;

  beforeEach(async () => {
    await clearDatabase();
    SystemParameterService.clearCache();

    await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false');
    await SystemParameterService.set('DURASI_HARIAN_MENIT', '480');

    adminToken = await getAuthToken('admin_komp_bayar@test.com', 'admin');
    superAdminToken = await getAuthToken('super_komp_bayar@test.com', 'super_admin');
    prodiToken = await getAuthToken('prodi_komp_bayar@test.com', 'prodi');
    kemahasiswaanToken = await getAuthToken('kmh_komp_bayar@test.com', 'kemahasiswaan');
    keuanganToken = await getAuthToken('keu_komp_bayar@test.com', 'keuangan');
    mhsToken = await getAuthToken('mhs_komp_bayar@test.com', 'mahasiswa');

    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: 'TIF',
        nama: 'Teknik Informatika',
        jenjang: 'D4',
      })
      .returning();
    prodiId = prodi.id;

    const [prodiUser] = await db.select().from(users).where(eq(users.email, 'prodi_komp_bayar@test.com'));
    if (prodiUser) {
      await db.insert(userProdiScopes).values({ userId: prodiUser.id, programStudiId: prodiId }).onConflictDoNothing();
    }

    mhsNim = '20261001';
    mhs2Nim = '20261002';
    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: mhsNim,
        nama: 'Mahasiswa Bayar 1',
        email: 'mhs_bayar_1@test.com',
        programStudiId: prodiId,
        jenisKelamin: 'L',
      })
      .returning();
    mhsId = mhs.id;

    await db.insert(mahasiswa).values({
      nim: mhs2Nim,
      nama: 'Mahasiswa Bayar 2',
      email: 'mhs_bayar_2@test.com',
      programStudiId: prodiId,
      jenisKelamin: 'P',
    });
  });

  afterAll(async () => {
    await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false');
    await SystemParameterService.set('DURASI_HARIAN_MENIT', '480');
    SystemParameterService.clearCache();
  });

  it('GET /presensi/kompensasi/bayar/config mengembalikan konfigurasi untuk pengelola dan 403 untuk mahasiswa', async () => {
    for (const token of [adminToken, superAdminToken, prodiToken, kemahasiswaanToken, keuanganToken]) {
      const res = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar/config', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { maksHarianMenit: number; izinkanLebihHarian: boolean };
      expect(body.maksHarianMenit).toBe(480);
      expect(body.izinkanLebihHarian).toBe(false);
    }

    const mhsRes = await app.handle(
      new Request('http://localhost/presensi/kompensasi/bayar/config', {
        headers: { Authorization: `Bearer ${mhsToken}` },
      }),
    );
    expect(mhsRes.status).toBe(403);
  });

  describe('saat opsi global NONAKTIF (false — default)', () => {
    it('menerima tepat 480 menit dan menolak > 480 menit pada tanggal yang sama', async () => {
      const okRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 480,
            tanggal: '2026-09-01',
            keterangan: 'Kerja bakti penuh',
          }),
        }),
      );
      expect(okRes.status).toBe(201);

      // Tanggal sama melebihi 480 harus ditolak 400
      const failRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 1,
            tanggal: '2026-09-01',
            keterangan: 'Tambahan melebihi batas',
          }),
        }),
      );
      expect(failRes.status).toBe(400);
      const failBody = (await failRes.json()) as { error: string };
      expect(failBody.error).toContain('maks 480 menit/hari');

      // Input tunggal > 480 di tanggal lain juga ditolak
      const singleOverRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 600,
            tanggal: '2026-09-02',
            keterangan: 'Terlalu besar',
          }),
        }),
      );
      expect(singleOverRes.status).toBe(400);

      // Tanggal berbeda dengan <= 480 diterima
      const nextDayOk = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 480,
            tanggal: '2026-09-02',
            keterangan: 'Hari kedua penuh',
          }),
        }),
      );
      expect(nextDayOk.status).toBe(201);
    });

    it('menolak akumulasi dua pembayaran pada tanggal yang sama > 480 menit dan edit melebihi batas', async () => {
      const first = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 300,
            tanggal: '2026-09-03',
            keterangan: 'Sesi pagi',
          }),
        }),
      );
      expect(first.status).toBe(201);
      const firstData = (await first.json()) as { id: number };

      const secondOver = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 240,
            tanggal: '2026-09-03',
            keterangan: 'Sesi siang terlalu lama',
          }),
        }),
      );
      expect(secondOver.status).toBe(400);

      const editOver = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${firstData.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ jumlahMenit: 500 }),
        }),
      );
      expect(editOver.status).toBe(400);

      const editOk = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${firstData.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ jumlahMenit: 480 }),
        }),
      );
      expect(editOk.status).toBe(200);
    });

    it('impor CSV menolak baris & akumulasi > 480 sambil tetap meloloskan baris valid', async () => {
      const csv = [
        'nim,tanggal,jumlah_menit,keterangan',
        `${mhsNim},2026-09-04,600,Melebihi batas`,
        `${mhsNim},2026-09-05,300,Valid sesi 1`,
        `${mhsNim},2026-09-05,300,Akumulasi melebihi batas`,
        `${mhs2Nim},2026-09-05,240,Valid mhs 2`,
      ].join('\n');

      const res = await app.handle(makeCsvRequest(csv, adminToken));
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        successCount: number;
        skippedCount: number;
        errors: Array<{ line: number; error: string }>;
      };
      expect(body.successCount).toBe(2);
      expect(body.errors).toHaveLength(2);
      expect(body.errors.map((e) => e.line)).toEqual([2, 4]);
    });

    it('mencegah race condition paralel melewati 480 menit pada hari yang sama', async () => {
      const tanggal = '2026-09-06';
      const responses = await Promise.all(
        [1, 2].map((idx) =>
          app.handle(
            new Request('http://localhost/presensi/kompensasi/bayar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
              body: JSON.stringify({
                mahasiswaId: mhsId,
                jumlahMenit: 300,
                tanggal,
                keterangan: `Paralel ${idx}`,
              }),
            }),
          ),
        ),
      );
      const statuses = responses.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.filter((s) => s === 400)).toHaveLength(1);

      const rows = await db.select().from(kompensasiBayar).where(eq(kompensasiBayar.mahasiswaId, mhsId));
      const total = rows.reduce((sum, r) => sum + r.jumlahMenit, 0);
      expect(total).toBe(300);
      expect(total).toBeLessThanOrEqual(480);
    });

    it('mengikuti perubahan dinamis DURASI_HARIAN_MENIT', async () => {
      await SystemParameterService.set('DURASI_HARIAN_MENIT', '360');

      const rejectRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 400,
            tanggal: '2026-09-07',
            keterangan: 'Di atas 360',
          }),
        }),
      );
      expect(rejectRes.status).toBe(400);
      const rejectBody = (await rejectRes.json()) as { error: string };
      expect(rejectBody.error).toContain('maks 360 menit/hari');

      const acceptRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 360,
            tanggal: '2026-09-07',
            keterangan: 'Pas 360',
          }),
        }),
      );
      expect(acceptRes.status).toBe(201);
    });
  });

  describe('saat opsi global AKTIF (true)', () => {
    beforeEach(async () => {
      await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'true');
    });

    it('mengizinkan input > 480 menit/hari untuk admin, super_admin, prodi, dan kemahasiswaan', async () => {
      const tokens = [
        { name: 'admin', token: adminToken, date: '2026-09-10' },
        { name: 'super_admin', token: superAdminToken, date: '2026-09-11' },
        { name: 'prodi', token: prodiToken, date: '2026-09-12' },
        { name: 'kemahasiswaan', token: kemahasiswaanToken, date: '2026-09-13' },
      ];
      for (const item of tokens) {
        const res = await app.handle(
          new Request('http://localhost/presensi/kompensasi/bayar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${item.token}` },
            body: JSON.stringify({
              mahasiswaId: mhsId,
              jumlahMenit: 960,
              tanggal: item.date,
              keterangan: `Input oleh ${item.name}`,
            }),
          }),
        );
        expect(res.status).toBe(201);
      }

      const cfgRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar/config', {
          headers: { Authorization: `Bearer ${keuanganToken}` },
        }),
      );
      expect(cfgRes.status).toBe(200);
      const cfg = (await cfgRes.json()) as { maksHarianMenit: number; izinkanLebihHarian: boolean };
      expect(cfg.izinkanLebihHarian).toBe(true);
    });

    it('mengizinkan edit dan impor CSV > 480 menit/hari termasuk oleh super_admin dan keuangan', async () => {
      const createRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 300,
            tanggal: '2026-09-14',
            keterangan: 'Awal',
          }),
        }),
      );
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { id: number };

      const editRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${created.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ jumlahMenit: 720, keterangan: 'Diperbesar' }),
        }),
      );
      expect(editRes.status).toBe(200);

      const csv = [
        'nim,tanggal,jumlah_menit,keterangan',
        `${mhsNim},2026-09-15,720,Impor melebihi 480`,
        `${mhsNim},2026-09-15,240,Akumulasi di atas 480`,
      ].join('\n');

      for (const token of [superAdminToken, keuanganToken]) {
        const importRes = await app.handle(makeCsvRequest(csv, token));
        expect(importRes.status).toBe(200);
        const body = (await importRes.json()) as {
          successCount: number;
          errors: Array<{ line: number; error: string }>;
        };
        expect(body.successCount).toBe(2);
        expect(body.errors).toHaveLength(0);
      }
    });

    it('data historis > 480 tetap boleh diedit keterangannya atau diturunkan saat toggle dimatikan kembali', async () => {
      const createRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 600,
            tanggal: '2026-09-20',
            keterangan: 'Data historis',
          }),
        }),
      );
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { id: number };

      // Matikan kembali opsi global
      await SystemParameterService.set('IZINKAN_BAYAR_KOMPEN_LEBIH_HARIAN', 'false');

      // Edit keterangan saja -> boleh
      const editDesc = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${created.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ keterangan: 'Revisi keterangan historis' }),
        }),
      );
      expect(editDesc.status).toBe(200);

      // Turunkan durasi di tanggal sama (masih > 480) -> boleh
      const editDown = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${created.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ jumlahMenit: 500 }),
        }),
      );
      expect(editDown.status).toBe(200);

      // Naikkan durasi -> ditolak
      const editUp = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${created.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ jumlahMenit: 650 }),
        }),
      );
      expect(editUp.status).toBe(400);

      // Pindah ke tanggal lain (> 480) -> ditolak
      const moveDate = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${created.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ tanggal: '2026-09-21' }),
        }),
      );
      expect(moveDate.status).toBe(400);
    });
  });
});
