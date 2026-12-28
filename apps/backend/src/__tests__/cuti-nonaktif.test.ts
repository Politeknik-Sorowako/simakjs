import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { dosen, mahasiswa, periodeAkademik, programStudi, userProdiScopes, users } from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Modul Cuti & Mahasiswa Keluar', () => {
  let adminToken: string;
  let dosenToken: string;
  let mhsToken: string;
  let prodiId: number;
  let testPeriodId = '20241';
  let mhsId: number;
  let dosenId: number;

  beforeEach(async () => {
    await clearDatabase();

    // 1. Setup Auth tokens
    adminToken = await getAuthToken('admin@test.com', 'admin');
    dosenToken = await getAuthToken('dosen@test.com', 'dosen');
    mhsToken = await getAuthToken('mhs@test.com', 'mahasiswa');

    // 2. Setup Program Studi
    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: 'IF', nama: 'Informatika', jenjang: 'D4' })
      .returning();
    prodiId = prodi.id;

    // 3. Setup Periode Akademik
    await db.insert(periodeAkademik).values({ id: testPeriodId, nama: 'Semester Ganjil 2024/2025', aktif: true });

    // 4. Resolve Dosen PA
    const [dsn] = await db
      .insert(dosen)
      .values({
        nip: '1987654321',
        nama: 'Dosen Wali PA',
        email: 'dosen@test.com',
        programStudiId: prodiId,
        jenisKelamin: 'L',
        nik: '9876543210987654',
        tanggalLahir: '1980-01-01',
      })
      .returning();
    dosenId = dsn.id;

    // 5. Setup Mahasiswa record
    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20240001',
        nama: 'Mahasiswa Cuti',
        email: 'mhs@test.com',
        programStudiId: prodiId,
        dosenPaId: dosenId,
        status: 'aktif',
        namaIbuKandung: 'Ibu Mahasiswa',
        nik: '1234567890123456',
        jenisKelamin: 'L',
        tanggalLahir: '2004-01-01',
      })
      .returning();
    mhsId = mhs.id;
  });

  describe('Pengajuan Cuti', () => {
    it('Harus berhasil mengajukan cuti oleh Mahasiswa', async () => {
      const response = await app.handle(
        new Request('http://localhost/cuti', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            periodeId: testPeriodId,
            alasan: 'Ingin fokus magang mandiri',
          }),
        }),
      );

      expect(response.status).toBe(201);
      const data = (await response.json()) as Record<string, unknown>;
      expect(data.status).toBe('pending');
      expect(data.alasan).toBe('Ingin fokus magang mandiri');
    });

    it('Harus gagal jika mengajukan cuti ganda pada periode yang sama', async () => {
      // Pengajuan pertama
      await app.handle(
        new Request('http://localhost/cuti', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            periodeId: testPeriodId,
            alasan: 'Alasan 1',
          }),
        }),
      );

      // Pengajuan kedua
      const response2 = await app.handle(
        new Request('http://localhost/cuti', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            periodeId: testPeriodId,
            alasan: 'Alasan 2',
          }),
        }),
      );

      expect(response2.status).toBe(400);
      const data2 = (await response2.json()) as Record<string, unknown>;
      expect(data2.error).toContain('sudah mengajukan cuti');
    });

    it('Harus berhasil melalui seluruh alur approval cuti', async () => {
      // 1. Ajukan Cuti
      const submitRes = await app.handle(
        new Request('http://localhost/cuti', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            periodeId: testPeriodId,
            alasan: 'Alasan Cuti',
          }),
        }),
      );
      const cuti = (await submitRes.json()) as Record<string, unknown>;
      const cutiId = cuti.id;

      // 2. Approve oleh Dosen PA
      const paRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiId}/approve`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            action: 'approve',
            catatan: 'Disetujui PA',
          }),
        }),
      );
      expect(paRes.status).toBe(200);
      const paData = (await paRes.json()) as Record<string, unknown>;
      expect(paData.status).toBe('disetujui_pa');

      // 3. Approve oleh Keuangan (menggunakan admin token karena role keuangan/admin memiliki akses staff)
      const finRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiId}/approve`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            action: 'approve',
            catatan: 'Lunas biaya administrasi cuti',
          }),
        }),
      );
      // Wait, let's look at the approval logic in service. Keuangan is the one approving disetujui_pa
      // Since admin token has role 'admin', let's temporarily simulate keuangan or check admin access.
      // In service, role 'admin' gets access when status is 'disetujui_keuangan' to approve finally.
      // But can admin bypass or approve as finance? Let's check service logic:
      // "else if (role === 'keuangan') { ... nextStatus = 'disetujui_keuangan' }"
      // Let's obtain a Keuangan token to be precise!
      const keuanganToken = await getAuthToken('keuangan@test.com', 'keuangan');
      const finResReal = await app.handle(
        new Request(`http://localhost/cuti/${cutiId}/approve`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${keuanganToken}`,
          },
          body: JSON.stringify({
            action: 'approve',
            catatan: 'Bebas tunggakan',
          }),
        }),
      );
      expect(finResReal.status).toBe(200);
      const finData = (await finResReal.json()) as Record<string, unknown>;
      expect(finData.status).toBe('disetujui_keuangan');

      // 4. Approve Final oleh Admin/Prodi (dengan input SK Cuti)
      const finalRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiId}/approve`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            action: 'approve',
            noSuratIzin: '123/DIR/CUTI/2024',
            tanggalSuratIzin: '2024-07-04',
            catatan: 'SK terbit',
          }),
        }),
      );
      expect(finalRes.status).toBe(200);
      const finalData = (await finalRes.json()) as Record<string, unknown>;
      expect(finalData.status).toBe('disetujui_prodi');

      // 5. Cek status mahasiswa diperbarui
      const [mhsDb] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, mhsId));
      expect(mhsDb.status).toBe('cuti');
      expect(finalData.semesterMulaiCuti).toBe(testPeriodId);
      expect(finalData.semesterBerakhirCuti).toBe('20242');
    });

    it('Filter periode pada daftar mahasiswa cuti: tidak tampil sebelum cuti, tetap tampil beserta record pada semester kembali masuk (kasus 22301040: 20252-20261 -> 20262)', async () => {
      await db.insert(periodeAkademik).values([
        { id: '20251', nama: '2025/2026 Ganjil', aktif: false },
        { id: '20252', nama: '2025/2026 Genap', aktif: false },
        { id: '20261', nama: '2026/2027 Ganjil', aktif: false },
        { id: '20262', nama: '2026/2027 Genap', aktif: false },
      ]);

      const [mhsTarget] = await db
        .insert(mahasiswa)
        .values({
          nim: '22301040',
          nama: 'ENGHEL QUEEN',
          email: 'enghel@test.com',
          programStudiId: prodiId,
          dosenPaId: dosenId,
          status: 'aktif',
          namaIbuKandung: 'Ibu Enghel',
          nik: '1234567890223010',
          jenisKelamin: 'P',
          tanggalLahir: '2004-05-10',
        })
        .returning();

      // Admin mencatat cuti 2 semester: 20252 s/d 20261 (jadwal masuk kembali: 20262)
      const inputRes = await app.handle(
        new Request('http://localhost/cuti/input', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsTarget.id,
            periodeId: '20252',
            semesterMulaiCuti: '20252',
            semesterBerakhirCuti: '20261',
            alasan: 'Tidak hadir karena sakit lebih dari 176 jam',
            noSuratIzin: 'SK/CUTI/2026/014',
            tanggalSuratIzin: '2026-02-12',
          }),
        }),
      );
      expect(inputRes.status).toBe(201);
      const createdCuti = (await inputRes.json()) as { id: number };

      // 1. Pada semester sebelum pengajuan cuti (20251) -> TIDAK ditampilkan
      const beforeRes = await app.handle(
        new Request('http://localhost/cuti/mahasiswa-cuti?periodeId=20251', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(beforeRes.status).toBe(200);
      const beforeJson = (await beforeRes.json()) as {
        data: Array<{ nim: string }>;
        meta: { total: number };
      };
      expect(beforeJson.data.some((m) => m.nim === '22301040')).toBe(false);
      expect(beforeJson.meta.total).toBe(0);

      // 2. Pada semester cuti ke-1 (20252) & ke-2 (20261) -> Tampil lengkap dengan record pengajuanCuti
      for (const pid of ['20252', '20261']) {
        const duringRes = await app.handle(
          new Request(`http://localhost/cuti/mahasiswa-cuti?periodeId=${pid}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        );
        expect(duringRes.status).toBe(200);
        const duringJson = (await duringRes.json()) as {
          data: Array<{ nim: string; pengajuanCuti: Array<{ id: number; status: string }> }>;
        };
        const found = duringJson.data.find((m) => m.nim === '22301040');
        expect(found).toBeDefined();
        expect(found?.pengajuanCuti).toHaveLength(1);
        expect(found?.pengajuanCuti[0].id).toBe(createdCuti.id);
        expect(found?.pengajuanCuti[0].status).toBe('disetujui_prodi');
      }

      // 3. Pada semester masuk kembali (20262) -> Tetap tampil lengkap dengan record cuti aktif agar tombol Aktifkan Kembali muncul
      const returnRes = await app.handle(
        new Request('http://localhost/cuti/mahasiswa-cuti?periodeId=20262', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(returnRes.status).toBe(200);
      const returnJson = (await returnRes.json()) as {
        data: Array<{
          nim: string;
          pengajuanCuti: Array<{
            id: number;
            status: string;
            semesterMulaiCuti: string;
            semesterBerakhirCuti: string;
          }>;
        }>;
      };
      const foundOnReturn = returnJson.data.find((m) => m.nim === '22301040');
      expect(foundOnReturn).toBeDefined();
      expect(foundOnReturn?.pengajuanCuti).toHaveLength(1);
      expect(foundOnReturn?.pengajuanCuti[0].id).toBe(createdCuti.id);
      expect(foundOnReturn?.pengajuanCuti[0].status).toBe('disetujui_prodi');
      expect(foundOnReturn?.pengajuanCuti[0].semesterMulaiCuti).toBe('20252');
      expect(foundOnReturn?.pengajuanCuti[0].semesterBerakhirCuti).toBe('20261');

      // 4. Eksekusi proses masuk kembali kuliah (PUT /cuti/:id/aktif-kembali)
      const activateRes = await app.handle(
        new Request(`http://localhost/cuti/${createdCuti.id}/aktif-kembali`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(activateRes.status).toBe(200);

      // 5. Status mahasiswa kembali 'aktif' dan tidak lagi berada di antrean mahasiswa cuti pada 20262
      const [mhsAfter] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, mhsTarget.id));
      expect(mhsAfter.status).toBe('aktif');

      const afterActivateRes = await app.handle(
        new Request('http://localhost/cuti/mahasiswa-cuti?periodeId=20262', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      const afterJson = (await afterActivateRes.json()) as { data: Array<{ nim: string }>; meta: { total: number } };
      expect(afterJson.data.some((m) => m.nim === '22301040')).toBe(false);
      expect(afterJson.meta.total).toBe(0);
    });

    it('Harus berhasil memperpanjang masa cuti aktif via PUT /cuti/:id/perpanjang dan menolak semester berakhir yang tidak maju', async () => {
      await db.insert(periodeAkademik).values([
        { id: '20252', nama: '2025/2026 Genap', aktif: false },
        { id: '20261', nama: '2026/2027 Ganjil', aktif: false },
        { id: '20262', nama: '2026/2027 Genap', aktif: false },
      ]);

      // 1. Input cuti 1 semester (20252 - 20252)
      const inputRes = await app.handle(
        new Request('http://localhost/cuti/input', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            periodeId: '20252',
            semesterMulaiCuti: '20252',
            semesterBerakhirCuti: '20252',
            alasan: 'Cuti awal 1 semester',
            noSuratIzin: 'SK/CUTI/2025/001',
            tanggalSuratIzin: '2025-08-01',
          }),
        }),
      );
      expect(inputRes.status).toBe(201);
      const cutiAwal = (await inputRes.json()) as { id: number };

      // 2. Gagal bila semesterBerakhirBaru <= semesterBerakhirCuti saat ini
      const invalidExtRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiAwal.id}/perpanjang`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            semesterBerakhirBaru: '20252',
          }),
        }),
      );
      expect(invalidExtRes.status).toBe(400);

      // 3. Berhasil perpanjang sampai 20261 disertai SK baru & catatan
      const extRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiAwal.id}/perpanjang`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            semesterBerakhirBaru: '20261',
            noSuratIzin: 'SK/CUTI-EXT/2026/002',
            tanggalSuratIzin: '2026-01-15',
            catatan: 'Perpanjangan pemulihan kesehatan',
          }),
        }),
      );
      expect(extRes.status).toBe(200);
      const extJson = (await extRes.json()) as {
        data: { semesterMulaiCuti: string; semesterBerakhirCuti: string; noSuratIzin: string; catatan: string };
      };
      expect(extJson.data.semesterMulaiCuti).toBe('20252');
      expect(extJson.data.semesterBerakhirCuti).toBe('20261');
      expect(extJson.data.noSuratIzin).toBe('SK/CUTI-EXT/2026/002');
      expect(extJson.data.catatan).toContain('20252 → 20261');

      // 4. Mahasiswa tidak boleh memanggil endpoint perpanjang admin langsung (403)
      const mhsExtRes = await app.handle(
        new Request(`http://localhost/cuti/${cutiAwal.id}/perpanjang`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            semesterBerakhirBaru: '20262',
          }),
        }),
      );
      expect(mhsExtRes.status).toBe(403);

      // 5. Mahasiswa dapat mengajukan pengajuan perpanjangan cuti baru untuk semester berikutnya (auto-ensure periode 20271)
      const mhsNewReqRes = await app.handle(
        new Request('http://localhost/cuti', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            periodeId: '20271',
            semesterMulaiCuti: '20271',
            semesterBerakhirCuti: '20271',
            alasan: 'Perpanjangan masa cuti akademik',
          }),
        }),
      );
      expect(mhsNewReqRes.status).toBe(201);
    });

    it('RBAC & Prodi/Dosen PA Scoping: hanya Admin/Prodi ber-scope atau Dosen PA terkait yang dapat mengaktifkan kembali / memperpanjang cuti', async () => {
      const [prodiLain] = await db
        .insert(programStudi)
        .values({ kode: 'SI', nama: 'Sistem Informasi', jenjang: 'D4' })
        .returning();

      await db.insert(dosen).values({
        nip: '1987659999',
        nama: 'Dosen Bukan PA',
        email: 'bukanpa@test.com',
        programStudiId: prodiId,
        jenisKelamin: 'L',
        nik: '9876543210999999',
        tanggalLahir: '1982-01-01',
      });

      const bukanPaToken = await getAuthToken('bukanpa@test.com', 'dosen');
      const keuanganToken = await getAuthToken('keuangan-rbac@test.com', 'keuangan');
      const prodiLainToken = await getAuthToken('prodilain@test.com', 'prodi');
      const [prodiLainUser] = await db.select().from(users).where(eq(users.email, 'prodilain@test.com'));
      await db.insert(userProdiScopes).values({ userId: prodiLainUser.id, programStudiId: prodiLain.id });

      const inputRes = await app.handle(
        new Request('http://localhost/cuti/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            periodeId: testPeriodId,
            semesterMulaiCuti: testPeriodId,
            semesterBerakhirCuti: testPeriodId,
            alasan: 'Cuti RBAC test',
            noSuratIzin: 'SK/RBAC/001',
            tanggalSuratIzin: '2024-08-01',
          }),
        }),
      );
      expect(inputRes.status).toBe(201);
      const cutiRow = (await inputRes.json()) as { id: number };

      // Prodi luar scope tidak boleh memperpanjang atau mengaktifkan kembali (403)
      const extOutScope = await app.handle(
        new Request(`http://localhost/cuti/${cutiRow.id}/perpanjang`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${prodiLainToken}` },
          body: JSON.stringify({ semesterBerakhirBaru: '20242' }),
        }),
      );
      expect(extOutScope.status).toBe(403);

      const actOutScope = await app.handle(
        new Request(`http://localhost/cuti/${cutiRow.id}/aktif-kembali`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${prodiLainToken}` },
        }),
      );
      expect(actOutScope.status).toBe(403);

      // Role Keuangan & Dosen bukan PA ditolak saat aktif-kembali (403)
      const actKeuangan = await app.handle(
        new Request(`http://localhost/cuti/${cutiRow.id}/aktif-kembali`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${keuanganToken}` },
        }),
      );
      expect(actKeuangan.status).toBe(403);

      const actBukanPa = await app.handle(
        new Request(`http://localhost/cuti/${cutiRow.id}/aktif-kembali`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${bukanPaToken}` },
        }),
      );
      expect(actBukanPa.status).toBe(403);

      // Dosen PA asli diizinkan mengaktifkan kembali (200)
      const actDosenPa = await app.handle(
        new Request(`http://localhost/cuti/${cutiRow.id}/aktif-kembali`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${dosenToken}` },
        }),
      );
      expect(actDosenPa.status).toBe(200);
    });
  });

  describe('Mahasiswa Keluar (Keluar, DO, dll.)', () => {
    it('Admin harus berhasil mencatat status Mahasiswa Keluar / DO', async () => {
      const response = await app.handle(
        new Request('http://localhost/mahasiswa-keluar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            periodeId: testPeriodId,
            statusBaru: 'drop_out',
            tanggalKeluar: '2024-07-04',
            alasanKeluar: 'Pelanggaran berat tata tertib',
            noSk: 'DO-001/SK/2024',
            tanggalSk: '2024-07-01',
            ipk: 2.15,
          }),
        }),
      );

      expect(response.status).toBe(201);
      const data = (await response.json()) as Record<string, unknown>;
      expect(data.statusBaru).toBe('drop_out');

      // Verifikasi status mahasiswa berubah
      const [mhsDb] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, mhsId));
      expect(mhsDb.status).toBe('drop_out');
    });

    it('Admin harus berhasil membatalkan pencatatan keluar (Kembali Aktif)', async () => {
      // 1. Catat keluar terlebih dahulu
      const keluarRes = await db
        .insert(mahasiswa)
        .values({
          nim: '20240002',
          nama: 'Mahasiswa Keluar',
          email: 'mhs2@test.com',
          programStudiId: prodiId,
          status: 'aktif',
          namaIbuKandung: 'Ibu Mahasiswa',
          nik: '1234567890123455',
          jenisKelamin: 'P',
          tanggalLahir: '2004-02-02',
        })
        .returning();
      const tempMhsId = keluarRes[0].id;

      const recordRes = await app.handle(
        new Request('http://localhost/mahasiswa-keluar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: tempMhsId,
            periodeId: testPeriodId,
            statusBaru: 'keluar',
            tanggalKeluar: '2024-07-04',
          }),
        }),
      );
      const record = (await recordRes.json()) as Record<string, unknown>;
      const recordId = record.id;

      // 2. Batalkan status keluar
      const deleteRes = await app.handle(
        new Request(`http://localhost/mahasiswa-keluar/${recordId}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        }),
      );
      expect(deleteRes.status).toBe(200);

      // 3. Verifikasi status mahasiswa kembali menjadi aktif
      const [mhsDb] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, tempMhsId));
      expect(mhsDb.status).toBe('aktif');
    });
  });
});
