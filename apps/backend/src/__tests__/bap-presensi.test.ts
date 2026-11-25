import { beforeEach, describe, expect, it } from 'bun:test';
import { app } from '../app';
import {
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
  rps,
  rpsTopik,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('BAP, Presensi & Kompensasi API', () => {
  let adminToken: string;
  let dosenToken: string;
  let mhsToken: string;

  let prodiId: number;
  let dosenId: number;
  let mhsId: number;
  let matkulId: number;
  let kelasId: number;
  const periodeId = '20231';

  beforeEach(async () => {
    await clearDatabase();

    adminToken = await getAuthToken('admin@test.com', 'admin');
    dosenToken = await getAuthToken('dosen@test.com', 'dosen');
    mhsToken = await getAuthToken('mhs@test.com', 'mahasiswa');

    // Seed master data
    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: 'TI',
        nama: 'Teknik Informatika',
        jenjang: 'D4',
      })
      .returning();
    prodiId = prodi.id;

    const [dsn] = await db
      .insert(dosen)
      .values({
        nip: '199001012020011001',
        nama: 'Dosen Test',
        email: 'dosen@test.com',
        programStudiId: prodiId,
      })
      .returning();
    dosenId = dsn.id;

    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20200001',
        nama: 'Mahasiswa Test',
        email: 'mhs@test.com',
        programStudiId: prodiId,
        status: 'aktif',
        namaIbuKandung: 'Ibu Test',
        nik: '1234567890123456',
        jenisKelamin: 'L',
        tanggalLahir: '2000-01-01',
      })
      .returning();
    mhsId = mhs.id;

    await db.insert(periodeAkademik).values({
      id: periodeId,
      nama: 'Ganjil 2023/2024',
      aktif: true,
    });

    const [matkul] = await db
      .insert(mataKuliah)
      .values({
        kode: 'MK001',
        nama: 'Pemrograman Web',
        sksTotal: 3,
        programStudiId: prodiId,
      })
      .returning();
    matkulId = matkul.id;

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({
        mataKuliahId: matkulId,
        periodeId: periodeId,
        namaKelas: 'A',
      })
      .returning();
    kelasId = kelas.id;

    await db.insert(dosenPengajarKelas).values({
      dosenId,
      kelasKuliahId: kelasId,
      rencanaTatapMuka: 16,
      realisasiTatapMuka: 0,
      jenisEvaluasi: 'UTS',
    });
  });

  describe('CPMK API', () => {
    it('harus sukses menambah CPMK dan mengambil CPMK per mata kuliah', async () => {
      const response = await app.handle(
        new Request('http://localhost/cpmk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mataKuliahId: matkulId,
            kode: 'CPMK-1',
            deskripsi: 'Mampu membangun web interaktif',
          }),
        }),
      );
      expect(response.status).toBe(201);
      const cpmkObj = await response.json();
      expect(cpmkObj.id).toBeDefined();

      const getRes = await app.handle(
        new Request(`http://localhost/cpmk/mata-kuliah/${matkulId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dosenToken}`,
          },
        }),
      );
      expect(getRes.status).toBe(200);
      const list = await getRes.json();
      expect(list.length).toBe(1);
      expect(list[0].kode).toBe('CPMK-1');
    });
  });

  describe('BAP & Presensi & Kompensasi Flow', () => {
    let cpmkId: number;

    beforeEach(async () => {
      // Setup a CPMK first
      const response = await app.handle(
        new Request('http://localhost/cpmk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mataKuliahId: matkulId,
            kode: 'CPMK-1',
            deskripsi: 'Mampu membangun web interaktif',
          }),
        }),
      );
      const cpmkObj = await response.json();
      cpmkId = cpmkObj.id;
    });

    it('harus sukses mencatat BAP, presensi, dan menghitung kompensasi dengan multiplier yang benar', async () => {
      // 1. Dosen membuat BAP (durasi kelas 100 menit)
      const bapRes = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            kelasKuliahId: kelasId,
            tanggal: '2023-09-01',
            pertemuanKe: 1,
            materi: 'Dasar HTML & CSS',
            durasiMenit: 100,
            cpmkId: cpmkId,
            dosenId: dosenId,
          }),
        }),
      );
      expect(bapRes.status).toBe(201);
      const bapObj = await bapRes.json();
      const bapId = bapObj.id;

      // 2. Dosen menyimpan presensi mahasiswa: status 'telat' (durasiMangkir = 20 menit)
      const presRes1 = await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            bapId: bapId,
            presensiList: [
              {
                mahasiswaId: mhsId,
                status: 'telat',
                durasiMangkir: 20,
              },
            ],
          }),
        }),
      );
      expect(presRes1.status).toBe(200);

      // Verifikasi kompensasi detail mahasiswa (telat 20 menit * 5 = 100 menit)
      let mhsCompRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      expect(mhsCompRes.status).toBe(200);
      let compDetail = await mhsCompRes.json();
      expect(compDetail.summary.totalKompensasi).toBe(100); // 20 * 5
      expect(compDetail.summary.sisaKompensasi).toBe(100);

      // 3. Admin mengubah presensi mahasiswa: status 'alpa' (durasiMangkir = class duration = 100 menit)
      const presRes2 = await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            bapId: bapId,
            presensiList: [
              {
                mahasiswaId: mhsId,
                status: 'alpa',
              },
            ],
          }),
        }),
      );
      expect(presRes2.status).toBe(200);

      // Verifikasi kompensasi detail mahasiswa (alpa 100 menit * 5 = 500 menit)
      mhsCompRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      compDetail = await mhsCompRes.json();
      expect(compDetail.summary.totalKompensasi).toBe(500); // 100 * 5
      expect(compDetail.summary.sisaKompensasi).toBe(500);

      // 4. Admin mengubah presensi mahasiswa: status 'sakit' (durasiMangkir = class duration = 100 menit, multiplier = 1x)
      const presRes3 = await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            bapId: bapId,
            presensiList: [
              {
                mahasiswaId: mhsId,
                status: 'sakit',
              },
            ],
          }),
        }),
      );
      expect(presRes3.status).toBe(200);

      // Verifikasi kompensasi detail mahasiswa (sakit 100 menit * 1 = 100 menit)
      mhsCompRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      compDetail = await mhsCompRes.json();
      expect(compDetail.summary.totalKompensasi).toBe(100); // 100 * 1
      expect(compDetail.summary.sisaKompensasi).toBe(100);

      // 5. Admin menginput pembayaran kompensasi sebesar 60 menit
      const payRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/bayar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            mahasiswaId: mhsId,
            jumlahMenit: 60,
            tanggal: '2023-09-02',
            keterangan: 'Menyapu lab jaringan',
          }),
        }),
      );
      expect(payRes.status).toBe(201);

      // Verifikasi sisa kompensasi (100 - 60 = 40 menit)
      mhsCompRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      compDetail = await mhsCompRes.json();
      expect(compDetail.summary.totalKompensasi).toBe(100);
      expect(compDetail.summary.totalDibayar).toBe(60);
      expect(compDetail.summary.sisaKompensasi).toBe(40);

      // Verifikasi laporan kompensasi di sisi admin
      const reportRes = await app.handle(
        new Request('http://localhost/presensi/kompensasi/laporan', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        }),
      );
      expect(reportRes.status).toBe(200);
      const reportResponse = await reportRes.json();
      const reportList = (reportResponse as Record<string, unknown>).data as Record<string, unknown>[];
      const mhsReport = reportList.find((r: Record<string, unknown>) => r.id === mhsId);
      expect(mhsReport).toBeDefined();
      expect(mhsReport.sisaKompensasi).toBe(40);

      // 6. Admin mengedit pembayaran kompensasi dari 60 menit menjadi 80 menit
      const payData = await payRes.json();
      const payId = payData.id;
      const editPayRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/bayar/${payId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            jumlahMenit: 80,
            keterangan: 'Revisi kerja bakti perpustakaan',
          }),
        }),
      );
      expect(editPayRes.status).toBe(200);

      // Verifikasi sisa kompensasi terupdate (100 - 80 = 20 menit)
      const updatedMhsCompRes = await app.handle(
        new Request(`http://localhost/presensi/kompensasi/mahasiswa/${mhsId}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${mhsToken}`,
          },
        }),
      );
      const updatedCompDetail = await updatedMhsCompRes.json();
      expect(updatedCompDetail.summary.totalDibayar).toBe(80);
      expect(updatedCompDetail.summary.sisaKompensasi).toBe(20);
    });

    it('harus sukses menyimpan dan mengambil catatan BAP serta keterangan presensi mahasiswa', async () => {
      // 1. Buat BAP dengan catatan
      const bapRes = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            kelasKuliahId: kelasId,
            tanggal: '2023-09-02',
            pertemuanKe: 2,
            materi: 'Lanjutan CSS Grid & Flexbox',
            catatan: 'Kuis singkat diadakan di 15 menit pertama',
            durasiMenit: 100,
            cpmkId: cpmkId,
            dosenId: dosenId,
          }),
        }),
      );
      expect(bapRes.status).toBe(201);
      const bapObj = await bapRes.json();
      expect(bapObj.catatan).toBe('Kuis singkat diadakan di 15 menit pertama');

      // 2. Simpan presensi dengan keterangan per mahasiswa
      const presRes = await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            bapId: bapObj.id,
            presensiList: [
              {
                mahasiswaId: mhsId,
                status: 'izin',
                keterangan: 'Izin dispensasi mengikuti kejuaraan sains',
              },
            ],
          }),
        }),
      );
      expect(presRes.status).toBe(200);

      // 3. Ambil presensi berdasarkan ID BAP dan verifikasi keterangan
      const getPresRes = await app.handle(
        new Request(`http://localhost/presensi/bap/${bapObj.id}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dosenToken}`,
          },
        }),
      );
      expect(getPresRes.status).toBe(200);
      const presList = await getPresRes.json();
      expect(presList.length).toBe(1);
      expect(presList[0].keterangan).toBe('Izin dispensasi mengikuti kejuaraan sains');
    });

    it('harus sukses menambah BAP dengan multi-topik RPS dari form tanpa CPMK khusus (seperti di screenshot)', async () => {
      // 1. Buat RPS dan Topik RPS
      const [rpsEntry] = await db
        .insert(rps)
        .values({
          mataKuliahId: matkulId,
          periodeId: periodeId,
          revisiKe: 1,
          pengembang: 'Dosen Test',
        })
        .returning();

      const [topik1] = await db
        .insert(rpsTopik)
        .values({
          rpsId: rpsEntry.id,
          pertemuanKe: 1,
          topik: 'topik 1',
        })
        .returning();

      const [topik2] = await db
        .insert(rpsTopik)
        .values({
          rpsId: rpsEntry.id,
          pertemuanKe: 2,
          topik: 'topik 1',
          subTopik: 'sub topik 2',
        })
        .returning();

      const [topik3] = await db
        .insert(rpsTopik)
        .values({
          rpsId: rpsEntry.id,
          pertemuanKe: 3,
          topik: 'topik 2',
        })
        .returning();

      // 2. Submit BAP dengan topik1 dan topik3 tercentang
      const bapRes = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            kelasKuliahId: kelasId,
            tanggal: '2026-04-08',
            pertemuanKe: 1,
            materi: 'P1: topik 1, P3: topik 2',
            durasiMenit: 100,
            topikIds: [topik1.id, topik3.id],
            dosenId: dosenId,
          }),
        }),
      );

      const resJson = await bapRes.json();
      expect(bapRes.status).toBe(201);
      expect(resJson.id).toBeDefined();
      expect(resJson.topikIds).toEqual([topik1.id, topik3.id]);

      // 3. Test menyimpan presensi mahasiswa dengan status 'unknown'
      const presUnknownRes = await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dosenToken}`,
          },
          body: JSON.stringify({
            bapId: resJson.id,
            presensiList: [
              {
                mahasiswaId: mhsId,
                status: 'unknown',
                keterangan: 'Mahasiswa tidak hadir tanpa keterangan',
              },
            ],
          }),
        }),
      );
      expect(presUnknownRes.status).toBe(200);

      // Verifikasi data presensi 'unknown' tersimpan di DB
      const getUnknownRes = await app.handle(
        new Request(`http://localhost/presensi/bap/${resJson.id}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${dosenToken}`,
          },
        }),
      );
      expect(getUnknownRes.status).toBe(200);
      const listUnknown = await getUnknownRes.json();
      expect(listUnknown.length).toBe(1);
      expect(listUnknown[0].status).toBe('unknown');
    });

    it('getPresensiByBap mengembalikan daftar presensi terurut berdasarkan NIM (asc)', async () => {
      const { PresensiService } = await import('../services/presensi.service');
      const { krs } = await import('../models/schema');

      // Seed 2 mahasiswa tambahan dengan NIM acak
      const [mhsB] = await db
        .insert(mahasiswa)
        .values({
          nim: '202309002',
          nama: 'Budi Santoso',
          email: 'budi@test.com',
          programStudiId: prodiId,
          jenisKelamin: 'L',
        })
        .returning();

      const [mhsA] = await db
        .insert(mahasiswa)
        .values({
          nim: '202309001',
          nama: 'Andi Wijaya',
          email: 'andi@test.com',
          programStudiId: prodiId,
          jenisKelamin: 'L',
        })
        .returning();

      // Seed BAP
      const bapRes = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
          body: JSON.stringify({ kelasKuliahId: kelasId, pertemuanKe: 2, tanggal: '2026-09-01', materi: 'Materi 2' }),
        }),
      );
      const bapData = await bapRes.json();

      // Save presensi untuk mhsB lalu mhsA (sengaja urutan insert dibalik)
      await app.handle(
        new Request('http://localhost/presensi/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
          body: JSON.stringify({
            bapId: bapData.id,
            presensiList: [
              { mahasiswaId: mhsB.id, status: 'hadir', durasiMangkir: 0 },
              { mahasiswaId: mhsA.id, status: 'hadir', durasiMangkir: 0 },
            ],
          }),
        }),
      );

      const rows = await PresensiService.getPresensiByBap(bapData.id);
      expect(rows.length).toBe(2);
      expect(rows[0].mahasiswaNim).toBe('202309001');
      expect(rows[1].mahasiswaNim).toBe('202309002');
    });

    it('harus mengembalikan daftar rekap presensi kelas dan mahasiswa', async () => {
      const resKelasList = await app.handle(
        new Request(`http://localhost/presensi/rekap-kelas-list?periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resKelasList.status).toBe(200);
      const kelasList = await resKelasList.json();
      expect(Array.isArray(kelasList)).toBe(true);

      const resMhsList = await app.handle(
        new Request(`http://localhost/presensi/rekap-mahasiswa-list?periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resMhsList.status).toBe(200);
      const mhsList = await resMhsList.json();
      expect(Array.isArray(mhsList)).toBe(true);
    });

    it('status telat/terlambat=hadir & unknown belum diverifikasi=alpa pada seluruh laporan rekap presensi', async () => {
      const { krs } = await import('../models/schema');

      // 5 sesi BAP: hadir, telat, terlambat (hasil verifikasi admin), alpa, unknown (belum diverifikasi).
      // Bulk diposting admin karena dosen/instruktur hanya boleh set hadir/telat/unknown.
      const statuses = ['hadir', 'telat', 'terlambat', 'alpa', 'unknown'];
      let unknownBapId: number | undefined;
      for (let i = 0; i < statuses.length; i++) {
        const bapRes = await app.handle(
          new Request('http://localhost/bap', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
            body: JSON.stringify({
              kelasKuliahId: kelasId,
              pertemuanKe: i + 1,
              tanggal: `2026-09-0${i + 1}`,
              materi: `Materi ${i + 1}`,
            }),
          }),
        );
        expect(bapRes.status).toBe(201);
        const bapData = (await bapRes.json()) as { id: number };
        if (statuses[i] === 'unknown') unknownBapId = bapData.id;

        const presRes = await app.handle(
          new Request('http://localhost/presensi/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
            body: JSON.stringify({
              bapId: bapData.id,
              presensiList: [
                { mahasiswaId: mhsId, status: statuses[i], durasiMangkir: statuses[i] === 'telat' ? 15 : 0 },
              ],
            }),
          }),
        );
        expect(presRes.status).toBe(200);
      }

      // Rekap per kelas: Telat digabung ke hadir & masuk pembilang %; unknown dikategorikan Alpa.
      const resKelas = await app.handle(
        new Request(`http://localhost/presensi/rekap-kehadiran?kelasKuliahId=${kelasId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resKelas.status).toBe(200);
      const kelasBody = (await resKelas.json()) as {
        totalPertemuan: number;
        mahasiswa: {
          hadir: number;
          sakit: number;
          izin: number;
          telat: number;
          alpa: number;
          totalKehadiran: number;
          persentaseHadir: number;
        }[];
      };
      expect(kelasBody.totalPertemuan).toBe(5);
      expect(kelasBody.mahasiswa).toHaveLength(1);
      const m = kelasBody.mahasiswa[0];
      expect(m.hadir).toBe(3);
      expect(m.telat).toBe(0);
      expect(m.alpa).toBe(2);
      expect(m.totalKehadiran).toBe(3);
      expect(m.persentaseHadir).toBe(60);

      // KRS wajib agar kelas ikut terpilih oleh rekap-kehadiran-mahasiswa & filter periode.
      await db.insert(krs).values({ mahasiswaId: mhsId, kelasKuliahId: kelasId });

      const assertSemuaRekap = async (ekspektasi: { alpa: number; sakit: number; persentase: number }) => {
        // Rekap per mahasiswa per kelas.
        const resMhs = await app.handle(
          new Request(
            `http://localhost/presensi/rekap-kehadiran-mahasiswa?mahasiswaId=${mhsId}&periodeId=${periodeId}`,
            {
              headers: { Authorization: `Bearer ${adminToken}` },
            },
          ),
        );
        expect(resMhs.status).toBe(200);
        const mhsDetail = (await resMhs.json()) as {
          detail: { persentaseHadir: number }[];
          summary: { rataPersentaseHadir: number };
        };
        expect(mhsDetail.detail[0].persentaseHadir).toBe(ekspektasi.persentase);
        expect(mhsDetail.summary.rataPersentaseHadir).toBe(ekspektasi.persentase);

        // Daftar kelas (CTE hadirOk).
        const resList = await app.handle(
          new Request(`http://localhost/presensi/rekap-kelas-list?periodeId=${periodeId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        );
        expect(resList.status).toBe(200);
        const kelasList = (await resList.json()) as { rataPersentaseHadir: number }[];
        expect(kelasList).toHaveLength(1);
        expect(kelasList[0].rataPersentaseHadir).toBe(ekspektasi.persentase);

        // Daftar mahasiswa (CTE hadirOk).
        const resMhsList = await app.handle(
          new Request(`http://localhost/presensi/rekap-mahasiswa-list?periodeId=${periodeId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        );
        expect(resMhsList.status).toBe(200);
        const mhsList = (await resMhsList.json()) as { rataPersentaseHadir: number }[];
        expect(mhsList).toHaveLength(1);
        expect(mhsList[0].rataPersentaseHadir).toBe(ekspektasi.persentase);

        // Kolom Alpa & Sakit rekap per kelas mencerminkan kategori terbaru.
        const resKelasAkhir = await app.handle(
          new Request(`http://localhost/presensi/rekap-kehadiran?kelasKuliahId=${kelasId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        );
        const kelasAkhir = (await resKelasAkhir.json()) as {
          mahasiswa: { alpa: number; sakit: number }[];
        };
        expect(kelasAkhir.mahasiswa[0].alpa).toBe(ekspektasi.alpa);
        expect(kelasAkhir.mahasiswa[0].sakit).toBe(ekspektasi.sakit);
      };

      await assertSemuaRekap({ alpa: 2, sakit: 0, persentase: 60 });

      // Konfirmasi admin mengubah status sebenarnya: unknown -> SAKIT.
      // Setelah konfirmasi, unknown berpindah ke sakit, tetapi % kehadiran tetap 60 (sakit mengurangi %).
      expect(unknownBapId).toBeDefined();
      const listBap = (await (
        await app.handle(
          new Request(`http://localhost/presensi/bap/${unknownBapId}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        )
      ).json()) as { id: number; status: string }[];
      const unknownRow = listBap.find((r) => r.status === 'unknown');
      expect(unknownRow).toBeDefined();

      const verifRes = await app.handle(
        new Request('http://localhost/ketidakhadiran/verifikasi-unknown', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            sumber: 'BAP',
            sumberId: unknownRow!.id,
            statusKonfirmasi: 'SAKIT',
            durasiMenit: 100,
            keterangan: 'Konfirmasi test: unknown menjadi sakit',
          }),
        }),
      );
      expect(verifRes.status).toBe(200);

      // Setelah konfirmasi: alpa turun (1), sakit naik (1), % kehadiran tetap 60 (sakit tidak dihitung hadir).
      await assertSemuaRekap({ alpa: 1, sakit: 1, persentase: 60 });

      // Durasi keterlambatan tetap tercatat dalam kompensasi mahasiswa.
      const { PresensiService } = await import('../services/presensi.service');
      const kompen = await PresensiService.getKompensasiDetail(mhsId);
      const telatItem = kompen.historyKompensasi.find((k) => k.status === 'terlambat');
      expect(telatItem).toBeDefined();
      expect(telatItem!.durasiMangkir).toBe(15);
      expect(telatItem!.poinKompensasi).toBeGreaterThan(0);
    });

    it('BAP baru otomatis menginisialisasi presensi hadir untuk mahasiswa KRS aktif dan rekap presensi sinkron', async () => {
      const { krs } = await import('../models/schema');
      const { PresensiService } = await import('../services/presensi.service');

      // Daftarkan mahasiswa ke KRS kelas
      await db.insert(krs).values({ mahasiswaId: mhsId, kelasKuliahId: kelasId });

      // 1. Buat BAP 1 via API
      const bapRes1 = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
          body: JSON.stringify({
            kelasKuliahId: kelasId,
            pertemuanKe: 10,
            tanggal: '2026-09-10',
            materi: 'Materi Auto Init 1',
          }),
        }),
      );
      expect(bapRes1.status).toBe(201);
      const bap1 = await bapRes1.json();

      // Cek presensi untuk bap1 otomatis terbuat 'hadir'
      const rowsBap1 = await PresensiService.getPresensiByBap(bap1.id);
      expect(rowsBap1.length).toBe(1);
      expect(rowsBap1[0].mahasiswaId).toBe(mhsId);
      expect(rowsBap1[0].status).toBe('hadir');

      // 2. Buat BAP 2 via API
      const bapRes2 = await app.handle(
        new Request('http://localhost/bap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
          body: JSON.stringify({
            kelasKuliahId: kelasId,
            pertemuanKe: 11,
            tanggal: '2026-09-11',
            materi: 'Materi Auto Init 2',
          }),
        }),
      );
      expect(bapRes2.status).toBe(201);

      // Verifikasi rekap-kehadiran (detail kelas)
      const resKelas = await app.handle(
        new Request(`http://localhost/presensi/rekap-kehadiran?kelasKuliahId=${kelasId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resKelas.status).toBe(200);
      const detailKelas = await resKelas.json();
      expect(detailKelas.totalPertemuan).toBe(2);
      expect(detailKelas.mahasiswa[0].hadir).toBe(2);
      expect(detailKelas.mahasiswa[0].alpa).toBe(0);
      expect(detailKelas.mahasiswa[0].persentaseHadir).toBe(100);

      // Verifikasi rekap-kelas-list
      const resKelasList = await app.handle(
        new Request(`http://localhost/presensi/rekap-kelas-list?periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resKelasList.status).toBe(200);
      const kelasList = await resKelasList.json();
      expect(kelasList[0].totalPertemuan).toBe(2);
      expect(kelasList[0].rataPersentaseHadir).toBe(100);

      // Verifikasi rekap-mahasiswa-list
      const resMhsList = await app.handle(
        new Request(`http://localhost/presensi/rekap-mahasiswa-list?periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resMhsList.status).toBe(200);
      const mhsList = await resMhsList.json();
      expect(mhsList[0].rataPersentaseHadir).toBe(100);

      // Verifikasi rekap-kehadiran-mahasiswa (detail mahasiswa)
      const resMhsDetail = await app.handle(
        new Request(`http://localhost/presensi/rekap-kehadiran-mahasiswa?mahasiswaId=${mhsId}&periodeId=${periodeId}`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      );
      expect(resMhsDetail.status).toBe(200);
      const mhsDetail = await resMhsDetail.json();
      expect(mhsDetail.detail[0].totalPertemuan).toBe(2);
      expect(mhsDetail.detail[0].hadir).toBe(2);
      expect(mhsDetail.detail[0].persentaseHadir).toBe(100);
      expect(mhsDetail.summary.rataPersentaseHadir).toBe(100);
    });
  });
});
