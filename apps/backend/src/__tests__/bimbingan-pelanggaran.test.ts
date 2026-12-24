import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  dosen,
  mahasiswa,
  pasalPelanggaran,
  pelanggaran,
  pengajuanCuti,
  periodeAkademik,
  programStudi,
  userProdiScopes,
  users,
} from '../models/schema';
import { KhsService } from '../services/khs.service';
import { MahasiswaService } from '../services/mahasiswa.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Bimbingan & Pelanggaran API', () => {
  let adminToken: string;
  let dosenToken: string;
  let dosen2Token: string;
  let mhsToken: string;
  let mhs2Token: string;

  let prodiId: number;
  let dosenId: number;
  let dosen2Id: number;
  let mhsId: number;
  let mhs2Id: number;
  const periodeId = '20231';

  beforeEach(async () => {
    await clearDatabase();

    // Register users & get tokens
    adminToken = await getAuthToken('admin@test.com', 'admin');
    dosenToken = await getAuthToken('dosen@test.com', 'dosen');
    dosen2Token = await getAuthToken('dosen2@test.com', 'dosen');
    mhsToken = await getAuthToken('mhs@test.com', 'mahasiswa');
    mhs2Token = await getAuthToken('mhs2@test.com', 'mahasiswa');

    // Seed Prodi
    const uniqueKode = `TI_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: uniqueKode,
        nama: 'Teknik Informatika',
        jenjang: 'D4',
      })
      .returning();
    prodiId = prodi.id;

    // Seed Dosens
    const [dsn] = await db
      .insert(dosen)
      .values({
        nip: '199001012020011001',
        nama: 'Dosen Wali 1',
        email: 'dosen@test.com',
        programStudiId: prodiId,
      })
      .returning();
    dosenId = dsn.id;

    const [dsn2] = await db
      .insert(dosen)
      .values({
        nip: '199001012020011002',
        nama: 'Dosen Wali 2',
        email: 'dosen2@test.com',
        programStudiId: prodiId,
      })
      .returning();
    dosen2Id = dsn2.id;

    // Seed Mahasiswas (linking to Dosen PA)
    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20200001',
        nama: 'Mahasiswa Bimbingan 1',
        email: 'mhs@test.com',
        programStudiId: prodiId,
        dosenPaId: dosenId,
        status: 'aktif',
        namaIbuKandung: 'Ibu Test',
        nik: '1234567890123456',
        jenisKelamin: 'L',
        tanggalLahir: '2000-01-01',
      })
      .returning();
    mhsId = mhs.id;

    const [mhs2] = await db
      .insert(mahasiswa)
      .values({
        nim: '20200002',
        nama: 'Mahasiswa Bimbingan 2',
        email: 'mhs2@test.com',
        programStudiId: prodiId,
        dosenPaId: dosen2Id,
        status: 'aktif',
        namaIbuKandung: 'Ibu Test 2',
        nik: '1234567890123457',
        jenisKelamin: 'P',
        tanggalLahir: '2000-02-02',
      })
      .returning();
    mhs2Id = mhs2.id;

    // Seed active periode
    await db.insert(periodeAkademik).values({
      id: periodeId,
      nama: 'Ganjil 2023/2024',
      aktif: true,
    });
  });

  describe('MahasiswaService.getMahasiswaIdByEmail', () => {
    it('harus mencocokkan email tanpa membedakan huruf besar/kecil', async () => {
      const idUpper = await MahasiswaService.getMahasiswaIdByEmail('MHS@TEST.COM');
      const idMixed = await MahasiswaService.getMahasiswaIdByEmail('Mhs@Test.Com');

      expect(idUpper).toBe(mhsId);
      expect(idMixed).toBe(mhsId);
    });
  });

  describe('Bimbingan API', () => {
    it('mahasiswa harus sukses mengambil/membuat bimbingan miliknya sendiri', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.mahasiswaId).toBe(mhsId);
      expect(data.isApproved).toBe(false);
      expect(data.thread).toBeArray();
    });

    it('mahasiswa tidak boleh mengambil bimbingan mahasiswa lain', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhs2Id}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(response.status).toBe(403);
    });

    it('mahasiswa tetap dapat mengakses bimbingannya meski email berbeda kapitalisasi (case-insensitive)', async () => {
      const [mhsCase] = await db
        .insert(mahasiswa)
        .values({
          nim: '20200003',
          nama: 'Mahasiswa Case Insensitive',
          email: 'MhsCase@Test.com',
          programStudiId: prodiId,
          dosenPaId: dosenId,
          status: 'aktif',
          namaIbuKandung: 'Ibu Test',
          nik: '1234567890123458',
          jenisKelamin: 'L',
          tanggalLahir: '2000-03-03',
        })
        .returning();

      const caseToken = await getAuthToken('mhscase@test.com', 'mahasiswa');
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsCase.id}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${caseToken}`,
          },
        }),
      );

      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.mahasiswaId).toBe(mhsCase.id);
    });

    it('mahasiswa harus sukses mengirim pesan bimbingan', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}/thread`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({ pesan: 'Halo pak PA' }),
        }),
      );
      expect(response.status).toBe(201);
      const msg = await response.json();
      expect(msg.pesan).toBe('Halo pak PA');
      expect(msg.senderRole).toBe('mahasiswa');
    });

    it('dosen PA harus sukses membalas pesan bimbingan mahasiswa binaannya', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}/thread`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({ pesan: 'Silakan ajukan KRS Anda.' }),
        }),
      );
      expect(response.status).toBe(201);
      const msg = await response.json();
      expect(msg.pesan).toBe('Silakan ajukan KRS Anda.');
      expect(msg.senderRole).toBe('dosen');
    });

    it('dosen lain yang bukan PA tidak boleh membalas pesan bimbingan', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}/thread`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosen2Token}`,
          },
          body: JSON.stringify({ pesan: 'Mencoba mengganggu bimbingan orang lain.' }),
        }),
      );
      expect(response.status).toBe(403);
    });

    it('dosen PA harus sukses mengupdate ringkasan & memberikan persetujuan kelayakan ujian', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            ringkasan: 'Mahasiswa sudah berkonsultasi mengenai kelayakan ujian.',
            isApproved: true,
          }),
        }),
      );
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.isApproved).toBe(true);
      expect(data.ringkasan).toBe('Mahasiswa sudah berkonsultasi mengenai kelayakan ujian.');
    });

    it('mahasiswa dilarang mengupdate status kelayakan bimbingannya sendiri', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            ringkasan: 'Mencoba menyetujui sendiri.',
            isApproved: true,
          }),
        }),
      );
      expect(response.status).toBe(403);
    });

    it('dosen PA harus sukses mencatat riwayat bimbingan BKD (permasalahan, solusi, tanggal, status BKD)', async () => {
      const response = await app.handle(
        new Request(`http://localhost/bimbingan/mahasiswa/${mhsId}/sesi`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            pertemuanKe: 1,
            permasalahan: 'Kesulitan memahami materi Pemrograman Web.',
            solusi: 'Disarankan mengikuti bimbingan tambahan dengan asisten lab.',
            tanggalBimbingan: '2023-10-10',
            statusBkd: true,
          }),
        }),
      );
      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.permasalahan).toBe('Kesulitan memahami materi Pemrograman Web.');
      expect(data.solusi).toBe('Disarankan mengikuti bimbingan tambahan dengan asisten lab.');
      expect(data.statusBkd).toBe(true);

      // Verify the BKD report endpoint returns this record
      const rekapRes = await app.handle(
        new Request(`http://localhost/bimbingan/rekap-bkd?periodeId=${periodeId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dosenToken}`,
          },
        }),
      );
      expect(rekapRes.status).toBe(200);
      const rekapBody = await rekapRes.json();
      expect(rekapBody.data.length).toBe(1);
      expect(rekapBody.data[0].mahasiswa.nim).toBe('20200001');
      expect(rekapBody.data[0].statusBkd).toBe(true);
    });
  });

  describe('Pelanggaran/Kedisiplinan API', () => {
    it('admin harus sukses mencatat pelanggaran mahasiswa', async () => {
      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-15',
            jenisPelanggaran: 'Merusak Fasilitas Lab',
            keterangan: 'Memecahkan monitor kelas praktik.',
          }),
        }),
      );
      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.id).toBeDefined();
      expect(data.jenisSanksi).toBe(1);
    });

    it('mahasiswa dilarang keras mencatat pelanggaran', async () => {
      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mhsToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhs2Id,
            tanggal: '2023-10-15',
            jenisPelanggaran: 'Menuduh teman alpa',
            keterangan: 'Keterangan palsu.',
          }),
        }),
      );
      expect(response.status).toBe(403);
    });

    it('mahasiswa harus sukses melihat daftar pelanggaran dan akumulasi poin miliknya sendiri', async () => {
      // Seed first
      await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-15',
            jenisPelanggaran: 'Pelanggaran 1',
            jenisSanksi: 4,
            keterangan: 'Keterangan 1.',
          }),
        }),
      );

      const response = await app.handle(
        new Request(`http://localhost/pelanggaran/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.totalPoin).toBe(4);
      expect(data.pelanggaranList).toBeArray();
      expect(data.pelanggaranList.length).toBe(1);
    });

    it('mahasiswa dilarang melihat riwayat pelanggaran mahasiswa lain', async () => {
      const response = await app.handle(
        new Request(`http://localhost/pelanggaran/mahasiswa/${mhs2Id}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(response.status).toBe(403);
    });

    it('pencatatan pelanggaran dengan pelapor harus otomatis mengirim notifikasi ke Dosen PA', async () => {
      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-16',
            jenisPelanggaran: 'Merokok di Gedung Kuliah',
            keterangan: 'Tertangkap merokok di koridor lantai 2.',
            jenisSanksi: 4,
            pelapor: 'Satpam Irwan',
          }),
        }),
      );
      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.pelapor).toBe('Satpam Irwan');

      // Verify Mahasiswa view contains pelapor & degradasi nilai sikap
      const mhsViewRes = await app.handle(
        new Request(`http://localhost/pelanggaran/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(mhsViewRes.status).toBe(200);
      const mhsData = await mhsViewRes.json();
      expect(mhsData.pelanggaranList[0].pelapor).toBe('Satpam Irwan');
      expect(mhsData.degradasiNilaiSikap).toBe(1.0);

      // Verify notification created in db for Dosen PA
      const dsnUserRes = await app.handle(
        new Request('http://localhost/notifications', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dosenToken}`,
          },
        }),
      );
      expect(dsnUserRes.status).toBe(200);
      const notifData = await dsnUserRes.json();
      expect(notifData.length).toBeGreaterThan(0);
      const targetNotif = notifData.find((n: { title: string }) =>
        n.title.includes('Notifikasi Peringatan Pelanggaran'),
      );
      expect(targetNotif).toBeDefined();
      expect(targetNotif.message).toContain('Satpam Irwan');
    });

    it('admin harus sukses mencatat pelanggaran mahasiswa dengan keterangan markdown panjang (> 1000 karakter)', async () => {
      const longMarkdownKeterangan = `### Kronologi Pelanggaran
Mahasiswa ditemukan melakukan tindakan indisipliner di area workshop kampus.
- **Waktu Kejadian**: Pukul 14.30 WITA
- **Saksi di Lokasi**: Tim Keamanan Kampus & Instruktur
- **Temuan**:
  1. Mengoperasikan peralatan bubut tanpa APD (alat pelindung diri) lengkap.
  2. Mengabaikan SOP keselamatan kerja yang telah dijelaskan pada lembar kerja praktikum.
  3. Mengakibatkan kerusakan ringan pada perlengkapan kerja.

> *Catatan Pengawas*: Pelanggaran ini merupakan tindakan berulang yang perlu pembinaan intensif dari Dosen PA dan Prodi.

${'Uraian kronologi tambahan yang sangat rinci dan panjang untuk memastikan validasi lebih dari 1000 karakter tetap berhasil disimpan tanpa batasan ketat.'.repeat(15)}`;

      expect(longMarkdownKeterangan.length).toBeGreaterThan(1200);

      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-18',
            jenisPelanggaran: 'Pelanggaran K3 Workshop',
            keterangan: longMarkdownKeterangan,
            jenisSanksi: 4,
            pelapor: 'Instruktur Workshop',
          }),
        }),
      );
      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.keterangan).toBe(longMarkdownKeterangan);
    });

    it('admin/staff harus sukses mengambil daftar semua pelanggaran (GET /pelanggaran)', async () => {
      // Seed violation first
      const createRes = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-18',
            jenisPelanggaran: 'Pelanggaran Disiplin Bengkel',
            keterangan: 'Tidak memakai APD lengkap di bengkel mesin.',
            jenisSanksi: 1,
            pasalId: null,
            pelapor: 'Instruktur Budi',
          }),
        }),
      );
      expect(createRes.status).toBe(201);

      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        }),
      );
      expect(response.status).toBe(200);
      const list = await response.json();
      expect(list).toBeArray();
      expect(list.length).toBeGreaterThan(0);
      expect(list[0].namaMahasiswa).toBeDefined();
      expect(list[0].tanggal).toBeDefined();
      expect(list[0].pelapor).toBe('Instruktur Budi');
    });

    it('pasalId 0 / falsy harus disanitasi menjadi null saat menyimpan pelanggaran', async () => {
      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-19',
            jenisPelanggaran: 'Terlambat masuk kelas tanpa alasan sah',
            keterangan: 'Keterangan untuk kasus pasalId 0.',
            pasalId: 0,
          }),
        }),
      );
      expect(response.status).toBe(201);
      const data = await response.json();
      expect(data.pasalId).toBeNull();
    });

    it('pasalId yang tidak valid (tidak ada di master) harus ditolak dengan 400', async () => {
      const response = await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-19',
            jenisPelanggaran: 'Pelanggaran dengan pasal tidak dikenal',
            keterangan: 'Keterangan untuk kasus pasalId tidak valid.',
            pasalId: 999999,
          }),
        }),
      );
      expect(response.status).toBe(400);
      const errData = await response.json();
      expect(errData.error).toContain('Pasal pelanggaran tidak ditemukan');
    });
  });

  describe('Pasal Pelanggaran & Bulk Delete API', () => {
    it('admin harus sukses membuat dan menghapus massal butir pasal (bulk delete)', async () => {
      // 1. Create 3 pasals
      const p1Res = await app.handle(
        new Request('http://localhost/pasal-pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            nomorPasal: 'Pasal 25A',
            bunyiPasal: 'Mengabaikan instruksi K3L.',
            jenisSanksi: 1,
          }),
        }),
      );
      const p1 = await p1Res.json();

      const p2Res = await app.handle(
        new Request('http://localhost/pasal-pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            nomorPasal: 'Pasal 25B',
            bunyiPasal: 'Makan di ruang laboratorium.',
            jenisSanksi: 1,
          }),
        }),
      );
      const p2 = await p2Res.json();

      // 2. Bulk delete both pasals
      const bulkRes = await app.handle(
        new Request('http://localhost/pasal-pelanggaran/bulk-delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            ids: [p1.id, p2.id],
          }),
        }),
      );
      expect(bulkRes.status).toBe(200);
      const bulkData = await bulkRes.json();
      expect(bulkData.success).toBe(true);
      expect(bulkData.deletedCount).toBe(2);
    });

    it('single delete harus menolak pasal terpakai, bulk delete melewatinya tanpa menghapus apa pun', async () => {
      // 1. Create pasal
      const pRes = await app.handle(
        new Request('http://localhost/pasal-pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            nomorPasal: 'Pasal 26',
            bunyiPasal: 'Merusak alat ukur.',
            jenisSanksi: 4,
          }),
        }),
      );
      const pasal = await pRes.json();

      // 2. Reference in pelanggaran
      await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-18',
            jenisPelanggaran: 'Merusak Alat',
            keterangan: 'Jatuh saat praktikum',
            pasalId: pasal.id,
          }),
        }),
      );

      // 3. Try single delete -> 400
      const singleDeleteRes = await app.handle(
        new Request(`http://localhost/pasal-pelanggaran/${pasal.id}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        }),
      );
      expect(singleDeleteRes.status).toBe(400);

      // 4. Bulk delete with only the used pasal -> 200, nothing deleted, pasal skipped
      const bulkDeleteRes = await app.handle(
        new Request('http://localhost/pasal-pelanggaran/bulk-delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            ids: [pasal.id],
          }),
        }),
      );
      expect(bulkDeleteRes.status).toBe(200);
      const bulkData = await bulkDeleteRes.json();
      expect(bulkData.success).toBe(true);
      expect(bulkData.deletedCount).toBe(0);
      expect(bulkData.skippedCount).toBe(1);
      expect(bulkData.skippedPasal).toContain('Pasal 26');
    });

    it('bulk delete harus melewati pasal terpakai dan menghapus sisanya (partial delete)', async () => {
      // 1. Create 3 pasals
      const createPasal = async (nomorPasal: string, bunyiPasal: string, jenisSanksi: number) => {
        const res = await app.handle(
          new Request('http://localhost/pasal-pelanggaran', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ nomorPasal, bunyiPasal, jenisSanksi }),
          }),
        );
        expect(res.status).toBe(201);
        return (await res.json()) as { id: number };
      };

      const p1 = await createPasal('Pasal 27', 'Melanggar kebersihan laboratorium.', 1);
      const p2 = await createPasal('Pasal 28', 'Menggunakan gawai saat praktikum.', 1);
      const p3 = await createPasal('Pasal 29', 'Berada di area terlarang tanpa izin.', 4);

      // 2. Reference p2 in a violation (so it cannot be deleted)
      await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-20',
            jenisPelanggaran: 'Menggunakan gawai saat praktikum',
            keterangan: 'Keterangan pelanggaran p2.',
            pasalId: p2.id,
          }),
        }),
      );

      // 3. Bulk delete all 3 -> only p1 & p3 deleted, p2 skipped
      const bulkRes = await app.handle(
        new Request('http://localhost/pasal-pelanggaran/bulk-delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ ids: [p1.id, p2.id, p3.id] }),
        }),
      );
      expect(bulkRes.status).toBe(200);
      const data = await bulkRes.json();
      expect(data.success).toBe(true);
      expect(data.deletedCount).toBe(2);
      expect(data.skippedCount).toBe(1);
      expect(data.skippedPasal).toContain('Pasal 28');
    });

    it('harus dapat memfilter daftar pelanggaran dan rekap pasal berdasarkan periodeId', async () => {
      await db.insert(periodeAkademik).values({
        id: '20241',
        nama: 'Ganjil 2024/2025',
        aktif: false,
      });

      // 1. Catat 2 pelanggaran pada periode '20231' dan 1 pada '20241'
      await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2023-10-10',
            jenisPelanggaran: 'Terlambat Masuk Kelas',
            keterangan: 'Terlambat 15 menit',
            periodeId: '20231',
          }),
        }),
      );

      await app.handle(
        new Request('http://localhost/pelanggaran', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            tanggal: '2024-03-10',
            jenisPelanggaran: 'Merokok di Area Terlarang',
            keterangan: 'Pelanggaran area',
            periodeId: '20241',
          }),
        }),
      );

      // 2. Fetch list dengan filter periodeId=20231
      const resFilter = await app.handle(
        new Request('http://localhost/pelanggaran?periodeId=20231', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resFilter.status).toBe(200);
      const dataFilter = await resFilter.json();
      const items = Array.isArray(dataFilter) ? dataFilter : dataFilter.data;
      expect(items.length).toBe(1);
      expect(items[0].jenisPelanggaran).toBe('Terlambat Masuk Kelas');

      // 3. Fetch rekap pasal dengan filter periodeId=20241
      const resRekap = await app.handle(
        new Request('http://localhost/pelanggaran/rekap-pasal?periodeId=20241', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resRekap.status).toBe(200);
      const dataRekap = await resRekap.json();
      expect(dataRekap.total).toBe(1);

      // 4. Fetch daftar mahasiswa beserta predikat TXLY (GET /pelanggaran/mahasiswa-predikat)
      const resMhsPredikat = await app.handle(
        new Request('http://localhost/pelanggaran/mahasiswa-predikat', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resMhsPredikat.status).toBe(200);
      const dataMhsPredikat = await resMhsPredikat.json();
      expect(Array.isArray(dataMhsPredikat)).toBe(true);
      expect(dataMhsPredikat.length).toBeGreaterThanOrEqual(1);
      const targetMhs = dataMhsPredikat.find(
        (m: { mahasiswaId: number; predikat: string; totalPoin: number }) => m.mahasiswaId === mhsId,
      );
      expect(targetMhs).toBeDefined();
      expect(targetMhs?.predikat).toBeDefined();
      expect(targetMhs?.totalPoin).toBeGreaterThanOrEqual(2);
    });

    it('hitungSemesterBatch menghasilkan semester yang sama dengan hitungSemester (dengan & tanpa cuti)', async () => {
      const [mhsBatch] = await db
        .insert(mahasiswa)
        .values({
          nim: '20200099',
          nama: 'Batch Test Mhs',
          email: 'batch@test.com',
          programStudiId: prodiId,
          status: 'aktif',
          angkatan: '2020',
          namaIbuKandung: 'Ibu Test',
          nik: '1234567890123999',
          jenisKelamin: 'L',
          tanggalLahir: '2000-01-01',
        })
        .returning();

      // Satu semester cuti disetujui, sebelum periode berjalan 20231
      await db.insert(pengajuanCuti).values({
        mahasiswaId: mhsBatch.id,
        periodeId: '20231',
        alasan: 'Cuti semester test batch',
        status: 'disetujui_prodi',
        semesterMulaiCuti: '20221',
        semesterBerakhirCuti: '20221',
      });

      const angkatanById = new Map<number, string | null>([[mhsBatch.id, '2020']]);
      const single = await KhsService.hitungSemester(mhsBatch.id, '20231', '2020');
      const batch = await KhsService.hitungSemesterBatch([mhsBatch.id], '20231', angkatanById);

      // Kalender tanpa cuti: (2023-2020)*2 + 1 = 7; satu semester cuti → 6
      expect(single).toBe(6);
      expect(batch.get(mhsBatch.id)).toBe(single);

      // Tanpa cuti (angkatan 2023): kalender = 1, batch & single tetap sama
      const batchNoCuti = await KhsService.hitungSemesterBatch(
        [mhsBatch.id],
        '20231',
        new Map([[mhsBatch.id, '2023']]),
      );
      const singleNoCuti = await KhsService.hitungSemester(mhsBatch.id, '20231', '2023');
      expect(singleNoCuti).toBe(1);
      expect(batchNoCuti.get(mhsBatch.id)).toBe(singleNoCuti);
    });

    it('scoping prodi: prodi user dibatasi; programStudiId di luar scope → 403', async () => {
      // Prodi B + mahasiswa berpelanggaran di prodi B (di luar scope prodi user)
      const [prodiB] = await db
        .insert(programStudi)
        .values({ kode: `TI_B_${Date.now()}`, nama: 'Prodi B', jenjang: 'D4' })
        .returning();
      const [mhsB] = await db
        .insert(mahasiswa)
        .values({
          nim: '20200088',
          nama: 'Mhs Prodi B',
          email: 'mhsb@test.com',
          programStudiId: prodiB.id,
          status: 'aktif',
          namaIbuKandung: 'Ibu Test',
          nik: '1234567890123888',
          jenisKelamin: 'L',
          tanggalLahir: '2000-01-01',
        })
        .returning();
      // Pelanggaran di prodi A (mhsId) dan prodi B (mhsB)
      await db.insert(pelanggaran).values([
        { mahasiswaId: mhsId, tanggal: '2023-03-01', jenisPelanggaran: 'PA', keterangan: 'k', jenisSanksi: 2 },
        { mahasiswaId: mhsB.id, tanggal: '2023-03-01', jenisPelanggaran: 'PB', keterangan: 'k', jenisSanksi: 4 },
      ]);

      // Prodi user yang di-scope hanya ke prodi A
      const prodiToken = await getAuthToken('prodi_scoping@test.com', 'prodi');
      const [prodiUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, 'prodi_scoping@test.com'));
      await db.insert(userProdiScopes).values({ userId: prodiUser.id, programStudiId: prodiId });

      // 1. programStudiId di luar scope (prodi B) → 403
      const resForbidden = await app.handle(
        new Request(`http://localhost/pelanggaran/mahasiswa-predikat?programStudiId=${prodiB.id}`, {
          headers: { Authorization: `Bearer ${prodiToken}` },
        }),
      );
      expect(resForbidden.status).toBe(403);

      // 2. Tanpa programStudiId → hanya melihat mahasiswa prodi A (bukan prodi B)
      const resScoped = await app.handle(
        new Request('http://localhost/pelanggaran/mahasiswa-predikat', {
          headers: { Authorization: `Bearer ${prodiToken}` },
        }),
      );
      expect(resScoped.status).toBe(200);
      const scopedItems = await resScoped.json();
      expect(scopedItems.length).toBeGreaterThanOrEqual(1);
      expect(scopedItems.every((m: { programStudiId: number }) => m.programStudiId === prodiId)).toBe(true);
      expect(scopedItems.some((m: { mahasiswaId: number }) => m.mahasiswaId === mhsB.id)).toBe(false);

      // 3. Admin tetap global: melihat kedua prodi
      const resAdmin = await app.handle(
        new Request('http://localhost/pelanggaran/mahasiswa-predikat', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resAdmin.status).toBe(200);
      const adminItems = await resAdmin.json();
      expect(adminItems.some((m: { mahasiswaId: number }) => m.mahasiswaId === mhsB.id)).toBe(true);
    });

    it('rekap: programStudiId benar-benar memfilter summary, perProdi & topPelanggar', async () => {
      // Mahasiswa kedua di prodi berbeda + pelanggaran di kedua prodi
      const [prodiB] = await db
        .insert(programStudi)
        .values({ kode: `TI_RB_${Date.now()}`, nama: 'Prodi Rekap B', jenjang: 'D4' })
        .returning();
      const [mhsB] = await db
        .insert(mahasiswa)
        .values({
          nim: '20200077',
          nama: 'Mhs Rekap B',
          email: 'mhsrb@test.com',
          programStudiId: prodiB.id,
          status: 'aktif',
          namaIbuKandung: 'Ibu Test',
          nik: '1234567890123777',
          jenisKelamin: 'L',
          tanggalLahir: '2000-01-01',
        })
        .returning();
      await db.insert(pelanggaran).values([
        { mahasiswaId: mhsId, tanggal: '2023-03-01', jenisPelanggaran: 'RKA', keterangan: 'k', jenisSanksi: 4 },
        { mahasiswaId: mhsB.id, tanggal: '2023-03-02', jenisPelanggaran: 'RKB', keterangan: 'k', jenisSanksi: 1 },
      ]);

      // 1. Tanpa param → kedua prodi muncul di perProdi
      const resGlobal = await app.handle(
        new Request('http://localhost/pelanggaran/rekap', {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resGlobal.status).toBe(200);
      const global = await resGlobal.json();
      expect(global.totalPelanggaran).toBe(2);
      expect(global.perProdi.length).toBe(2);

      // 2. Dengan programStudiId=prodi A → hanya prodi A
      const resFiltered = await app.handle(
        new Request(`http://localhost/pelanggaran/rekap?programStudiId=${prodiId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resFiltered.status).toBe(200);
      const filtered = await resFiltered.json();
      expect(filtered.totalPelanggaran).toBe(1);
      expect(filtered.totalMahasiswa).toBe(1);
      expect(filtered.perProdi.length).toBe(1);
      expect(filtered.perProdi[0].prodiId).toBe(prodiId);
      expect(filtered.topPelanggar.length).toBe(1);
      expect(filtered.topPelanggar[0].mahasiswaId).toBe(mhsId);
      expect(filtered.topPelanggar[0].prodiNama).toBe('Teknik Informatika');
    });

    it('harus dapat memfilter daftar pelanggaran dan rekap pasal berdasarkan programStudiId / prodiId', async () => {
      await db.insert(periodeAkademik).values({
        id: '20241',
        nama: 'Ganjil 2024/2025',
        aktif: false,
      });

      const [prodiB] = await db
        .insert(programStudi)
        .values({ kode: `TI_PB_${Date.now()}`, nama: 'Teknik Mesin Filter', jenjang: 'D3' })
        .returning();
      const [mhsB] = await db
        .insert(mahasiswa)
        .values({
          nim: '20200066',
          nama: 'Mhs Filter Prodi B',
          email: 'mhspb@test.com',
          programStudiId: prodiB.id,
          status: 'aktif',
          namaIbuKandung: 'Ibu Test',
          nik: '1234567890123666',
          jenisKelamin: 'L',
          tanggalLahir: '2000-01-01',
        })
        .returning();

      await db.insert(pelanggaran).values([
        {
          mahasiswaId: mhsId,
          tanggal: '2023-09-01',
          jenisPelanggaran: 'Pelanggaran Prodi A 20231',
          keterangan: 'k1',
          jenisSanksi: 1,
          periodeId: '20231',
        },
        {
          mahasiswaId: mhsId,
          tanggal: '2024-09-01',
          jenisPelanggaran: 'Pelanggaran Prodi A 20241',
          keterangan: 'k2',
          jenisSanksi: 4,
          periodeId: '20241',
        },
        {
          mahasiswaId: mhsB.id,
          tanggal: '2023-09-02',
          jenisPelanggaran: 'Pelanggaran Prodi B 20231',
          keterangan: 'k3',
          jenisSanksi: 4,
          periodeId: '20231',
        },
      ]);

      // 1. GET /pelanggaran dengan prodiId + periodeId
      const listProdiBRes = await app.handle(
        new Request(`http://localhost/pelanggaran?prodiId=${prodiB.id}&periodeId=20231`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(listProdiBRes.status).toBe(200);
      const listProdiB = await listProdiBRes.json();
      const rowsB = Array.isArray(listProdiB) ? listProdiB : listProdiB.data;
      expect(rowsB.length).toBe(1);
      expect(rowsB[0].mahasiswaId).toBe(mhsB.id);
      expect(rowsB[0].prodiNama).toBe('Teknik Mesin Filter');

      // 2. GET /pelanggaran dengan alias programStudiId
      const listAliasRes = await app.handle(
        new Request(`http://localhost/pelanggaran?programStudiId=${prodiId}&periodeId=20241`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(listAliasRes.status).toBe(200);
      const listAlias = await listAliasRes.json();
      const rowsAlias = Array.isArray(listAlias) ? listAlias : listAlias.data;
      expect(rowsAlias.length).toBe(1);
      expect(rowsAlias[0].jenisPelanggaran).toBe('Pelanggaran Prodi A 20241');

      // 3. GET /pelanggaran/rekap-pasal dengan programStudiId + periodeId
      const rekapProdiARes = await app.handle(
        new Request(`http://localhost/pelanggaran/rekap-pasal?programStudiId=${prodiId}&periodeId=20231`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(rekapProdiARes.status).toBe(200);
      const rekapProdiA = (await rekapProdiARes.json()) as { total: number; totalPoin: number; perPasal: unknown[] };
      expect(rekapProdiA.total).toBe(1);
      expect(rekapProdiA.totalPoin).toBe(1);
      expect(rekapProdiA.perPasal.length).toBe(1);

      // 4. GET /pelanggaran/rekap-pasal dengan alias prodiId
      const rekapAliasRes = await app.handle(
        new Request(`http://localhost/pelanggaran/rekap-pasal?prodiId=${prodiB.id}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(rekapAliasRes.status).toBe(200);
      const rekapAlias = (await rekapAliasRes.json()) as { total: number; totalPoin: number };
      expect(rekapAlias.total).toBe(1);
      expect(rekapAlias.totalPoin).toBe(4);

      // 5. Role kaprodi diizinkan mengakses kedua endpoint
      const kaprodiToken = await getAuthToken('kaprodi_filter@test.com', 'kaprodi');
      const kaprodiListRes = await app.handle(
        new Request(`http://localhost/pelanggaran?prodiId=${prodiB.id}`, {
          headers: { Authorization: `Bearer ${kaprodiToken}` },
        }),
      );
      expect(kaprodiListRes.status).toBe(200);
      const kaprodiRekapRes = await app.handle(
        new Request(`http://localhost/pelanggaran/rekap-pasal?programStudiId=${prodiB.id}`, {
          headers: { Authorization: `Bearer ${kaprodiToken}` },
        }),
      );
      expect(kaprodiRekapRes.status).toBe(200);

      // 6. Paginasi negatif diabaikan secara aman (tidak memicu error DB)
      const negativePagingRes = await app.handle(
        new Request(`http://localhost/pelanggaran?prodiId=${prodiB.id}&page=-1&limit=-10`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(negativePagingRes.status).toBe(200);
      const negativePagingData = await negativePagingRes.json();
      expect(Array.isArray(negativePagingData) ? negativePagingData.length : negativePagingData.data.length).toBe(1);
    });

    it('harus dapat memfilter GET /pelanggaran berdasarkan pasalId, pelanggaran manual tanpa pasal (tanpaPasal), dan segmen Lainnya (excludeTop10)', async () => {
      // Seed 11 pasal berbeda + 1 pelanggaran manual tanpa pasal
      const insertedPasals = await db
        .insert(pasalPelanggaran)
        .values(
          Array.from({ length: 11 }, (_, idx) => ({
            nomorPasal: `Pasal 90.${String(idx + 1).padStart(2, '0')}`,
            bunyiPasal: `Aturan uji chart ${idx + 1}`,
            jenisSanksi: idx === 0 ? 4 : 1,
          })),
        )
        .returning();

      const rowsToInsert: Array<typeof pelanggaran.$inferInsert> = [];
      // Pasal 0..9 mendapat count menurun (11..2 -> masuk Top 10)
      for (let i = 0; i < 10; i++) {
        const countForPasal = 11 - i;
        for (let c = 0; c < countForPasal; c++) {
          rowsToInsert.push({
            mahasiswaId: mhsId,
            tanggal: '2023-10-01',
            jenisPelanggaran: `Aturan uji chart ${i + 1}`,
            keterangan: `ket ${i}-${c}`,
            pasalId: insertedPasals[i].id,
            jenisSanksi: i === 0 ? 4 : 1,
            periodeId,
          });
        }
      }
      // Pasal ke-11 (index 10): 1 kasus -> masuk 'Lainnya'
      rowsToInsert.push({
        mahasiswaId: mhsId,
        tanggal: '2023-10-02',
        jenisPelanggaran: 'Aturan uji chart 11',
        keterangan: 'ket lainnya pasal',
        pasalId: insertedPasals[10].id,
        jenisSanksi: 1,
        periodeId,
      });
      // Pelanggaran manual tanpa pasal: 1 kasus -> juga masuk 'Lainnya' (total Lainnya = 2)
      rowsToInsert.push({
        mahasiswaId: mhsId,
        tanggal: '2023-10-03',
        jenisPelanggaran: 'Pelanggaran Manual Uji',
        keterangan: 'tanpa pasal',
        pasalId: null,
        jenisSanksi: 1,
        periodeId,
      });

      await db.insert(pelanggaran).values(rowsToInsert);

      const rekapRes = await app.handle(
        new Request(`http://localhost/pelanggaran/rekap-pasal?programStudiId=${prodiId}&periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(rekapRes.status).toBe(200);
      const rekap = (await rekapRes.json()) as {
        total: number;
        perPasal: Array<{
          pasalId: number | null;
          nomorPasal: string;
          jenisPelanggaran: string;
          jumlah: number;
          totalPoin: number;
        }>;
      };
      expect(rekap.perPasal.length).toBe(11);
      const lainnyaSlice = rekap.perPasal[10];
      expect(lainnyaSlice.nomorPasal).toBe('Lainnya');
      expect(lainnyaSlice.jumlah).toBe(2);

      // 1. Filter berdasarkan pasalId + jenisPelanggaran
      const targetSlice = rekap.perPasal[0];
      const byPasalRes = await app.handle(
        new Request(
          `http://localhost/pelanggaran?prodiId=${prodiId}&periodeId=${periodeId}&pasalId=${targetSlice.pasalId}&jenisPelanggaran=${encodeURIComponent(targetSlice.jenisPelanggaran)}`,
          { headers: { Authorization: `Bearer ${adminToken}` } },
        ),
      );
      expect(byPasalRes.status).toBe(200);
      const byPasalData = (await byPasalRes.json()) as Array<{ pasalId: number }>;
      expect(byPasalData.length).toBe(targetSlice.jumlah);
      expect(byPasalData.every((r) => r.pasalId === targetSlice.pasalId)).toBe(true);

      // 2. Filter pelanggaran manual tanpa pasal (tanpaPasal=true + jenisPelanggaran)
      const manualRes = await app.handle(
        new Request(
          `http://localhost/pelanggaran?prodiId=${prodiId}&periodeId=${periodeId}&tanpaPasal=true&jenisPelanggaran=${encodeURIComponent('Pelanggaran Manual Uji')}`,
          { headers: { Authorization: `Bearer ${adminToken}` } },
        ),
      );
      expect(manualRes.status).toBe(200);
      const manualData = (await manualRes.json()) as Array<{ pasalId: number | null; jenisPelanggaran: string }>;
      expect(manualData.length).toBe(1);
      expect(manualData[0].pasalId).toBeNull();
      expect(manualData[0].jenisPelanggaran).toBe('Pelanggaran Manual Uji');

      // 3. Filter segmen Lainnya (excludeTop10=true) — cocok 1:1 dengan rekap.perPasal[10].jumlah & totalPoin
      const lainnyaRes = await app.handle(
        new Request(
          `http://localhost/pelanggaran?prodiId=${prodiId}&periodeId=${periodeId}&excludeTop10=true&page=1&limit=50`,
          { headers: { Authorization: `Bearer ${adminToken}` } },
        ),
      );
      expect(lainnyaRes.status).toBe(200);
      const lainnyaData = (await lainnyaRes.json()) as {
        data: Array<{ pasalId: number | null; jenisPelanggaran: string }>;
        pagination: { total: number; totalPoin: number };
      };
      expect(lainnyaData.pagination.total).toBe(lainnyaSlice.jumlah);
      expect(lainnyaData.pagination.totalPoin).toBe(lainnyaSlice.totalPoin);
      expect(lainnyaData.data.length).toBe(lainnyaSlice.jumlah);
      const lainnyaJenis = new Set(lainnyaData.data.map((r) => r.jenisPelanggaran));
      expect(lainnyaJenis.has('Aturan uji chart 11')).toBe(true);
      expect(lainnyaJenis.has('Pelanggaran Manual Uji')).toBe(true);
    });
  });
});
