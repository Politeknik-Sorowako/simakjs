import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { admissionSessionProdis, admissionSessions, programStudi, users } from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Admisi Tahapan Dinamis, Approval Berjenjang & eCampuz Biodata API', () => {
  let adminToken: string;
  let calonToken: string;
  let wadirToken: string;
  let direkturToken: string;
  let prodiId1: number;
  let prodiId2: number;
  let calonUserId: number;

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin@test.com', 'admin');
    wadirToken = await getAuthToken('wadir1@test.com', 'wadir1');
    direkturToken = await getAuthToken('direktur@test.com', 'direktur');
    calonToken = await getAuthToken('calon@test.com', 'calon_mahasiswa');

    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'calon@test.com')).limit(1);
    calonUserId = u.id;

    const [p1] = await db
      .insert(programStudi)
      .values({ kode: 'PPM', nama: 'Perawatan dan Perbaikan Mesin', jenjang: 'D3' })
      .returning();
    prodiId1 = p1.id;

    const [p2] = await db
      .insert(programStudi)
      .values({ kode: 'TRPF', nama: 'Teknologi Rekayasa Pengelasan dan Fabrikasi', jenjang: 'D4' })
      .returning();
    prodiId2 = p2.id;
  });

  it('harus membuat sesi dengan multi-prodi pilihan dan auto-generate 6 tahapan seleksi dinamis', async () => {
    // 1. Buat Sesi Admisi
    const today = new Date().toISOString().split('T')[0];
    const nextYear = `${new Date().getFullYear() + 1}-12-31`;

    const createSesiRes = await app.handle(
      new Request('http://localhost/admisi/admin/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          kode: 'PMB-2026-REG',
          nama: 'PMB 2026 Jalur Reguler',
          tanggalMulai: today,
          tanggalTutup: nextYear,
          maxPilihanProdi: 3,
        }),
      }),
    );
    expect(createSesiRes.status).toBe(201);
    const sesi = await createSesiRes.json();
    const sessionId = sesi.sessionId;

    // Alokasikan prodi ke sesi
    await db.insert(admissionSessionProdis).values([
      { sessionId, prodiId: prodiId1, biayaDaftar: 250000 },
      { sessionId, prodiId: prodiId2, biayaDaftar: 250000 },
    ]);

    // 2. Ambil tahapan seleksi sesi
    const stagesRes = await app.handle(
      new Request(`http://localhost/admisi/admin/sessions/${sessionId}/stages`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(stagesRes.status).toBe(200);
    const stagesData = await stagesRes.json();
    expect(stagesData.data.length).toBe(6);
    expect(stagesData.data[0].kode).toBe('BIAYA_DAFTAR');
    expect(stagesData.data[1].kode).toBe('VERIFIKASI_BERKAS');
    expect(stagesData.data[2].kode).toBe('TES_TEORI');
    expect(stagesData.data[3].kode).toBe('TES_FISIK_WAWANCARA');
    expect(stagesData.data[4].kode).toBe('TES_KESEHATAN');
    expect(stagesData.data[5].kode).toBe('DAFTAR_ULANG_UKT');

    // Pastikan setiap tahap memiliki 3 tingkat approval
    expect(stagesData.data[0].approvals.length).toBe(3);
    expect(stagesData.data[0].approvals[0].approverRole).toBe('komite_pmb');
    expect(stagesData.data[0].approvals[1].approverRole).toBe('wadir1');
    expect(stagesData.data[0].approvals[2].approverRole).toBe('direktur');

    // 3. Calon Mahasiswa Apply dengan Multi-Prodi Pilihan (Pilihan 1 dan Pilihan 2)
    const applyRes = await app.handle(
      new Request('http://localhost/admisi/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calonToken}` },
        body: JSON.stringify({
          sessionId,
          prodiIds: [prodiId1, prodiId2],
        }),
      }),
    );
    expect(applyRes.status).toBe(201);
    const applyData = await applyRes.json();
    const applicationId = applyData.applicationId;
    expect(applicationId).toBeDefined();

    // 4. Update Biodata Lengkap Format eCampuz
    const updateBioRes = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calonToken}` },
        body: JSON.stringify({
          namaLengkap: 'REZKI NUR FADILAH',
          nik: '7324034107070018',
          jenisKelamin: 'P',
          tempatLahir: 'Beau',
          tanggalLahir: '2007-07-01',
          noHp: '0895800489481',
          telepon: '0895800489481',
          alamat1: 'Dsn. Beau, Desa Tokalimbo',
          kelurahan: 'Tokalimbo',
          kecamatan: 'Kec. Towuti',
          kota: 'Kab. Luwu Timur',
          asalSekolah: 'MAS DARUL ARQAM GOMBARA',
          jenisSmta: 'MA',
          tahunLulus: '2025',
          nisn: '0072332114',
          nilaiRaporMtk: 92,
          nilaiRaporBing: 94,
          nilaiRaporBind: 92,
          namaAyah: 'HAMKA',
          pekerjaanAyah: 'Petani',
          penghasilanAyah: 'Lebih dari Rp. 20,000,000',
          namaIbu: 'MAHASIA',
          pekerjaanIbu: 'Tidak bekerja',
          namaIbuKandung: 'MAHASIA',
          ukuranJas: 'L',
          sumberDana: 'ORANG TUA/WALI',
          sumberInformasi: 'Alumni',
        }),
      }),
    );
    expect(updateBioRes.status).toBe(200);

    // 5. Cek Detail Aplikasi Memuat Multi-Prodi Choices dan Data Lengkap
    const detailRes = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calonToken}` },
      }),
    );
    expect(detailRes.status).toBe(200);
    const detailData = (await detailRes.json()).data;
    expect(detailData.nisn).toBe('0072332114');
    expect(detailData.namaAyah).toBe('HAMKA');
    expect(detailData.prodiChoices.length).toBe(2);
    expect(detailData.prodiChoices[0].urutanPilihan).toBe(1);
    expect(detailData.prodiChoices[1].urutanPilihan).toBe(2);

    // 6. Admin Verifikasi Administrasi & Penetapan UKT
    const verifyUktRes = await app.handle(
      new Request(`http://localhost/admisi/admin/applications/${applicationId}/verifikasi-ukt`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          status: 'documents_verified',
          uktKategori: 'UKT 12',
          uktNominal: 5870000,
          catatanUkt: 'UKT 12 Rp. 5.870.000 (04 Juni 2026)',
          catatanAdmin: 'LULUS SELEKSI BERKAS. Berkas terverifikasi lengkap.',
        }),
      }),
    );
    expect(verifyUktRes.status).toBe(200);

    // 7. Input Nilai Seleksi di Tahap 4 (Tes Fisik & Wawancara)
    const stageFisik = stagesData.data[3];
    const evaluateRes = await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          applicationId,
          status: 'LULUS',
          score: 87.5,
          catatan: 'Kebugaran fisik prima, wawancara motivasi tinggi',
        }),
      }),
    );
    expect(evaluateRes.status).toBe(200);

    // 8. Workflow Approval Berjenjang: Wadir tidak boleh approve sebelum Komite PMB
    const prematureWadirApprove = await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wadirToken}` },
        body: JSON.stringify({
          approverRole: 'wadir1',
          action: 'SETUJU',
          notes: 'Setuju hasil tes fisik',
        }),
      }),
    );
    expect(prematureWadirApprove.status).toBe(400);

    // Komite PMB Approve (Tier 1)
    const komiteApprove = await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          approverRole: 'komite_pmb',
          action: 'SETUJU',
          notes: 'Hasil pleno komite PMB disetujui',
        }),
      }),
    );
    expect(komiteApprove.status).toBe(200);

    // Wadir 1 Approve (Tier 2)
    const wadirApprove = await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wadirToken}` },
        body: JSON.stringify({
          approverRole: 'wadir1',
          action: 'SETUJU',
          notes: 'Diverifikasi oleh Wadir 1',
        }),
      }),
    );
    expect(wadirApprove.status).toBe(200);

    // Cek Timeline Peserta Sebelum Direktur Approve: Hasil belum resmi (MENUNGGU_PENGUMUMAN)
    const timelinePreDir = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}/stages`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calonToken}` },
      }),
    );
    expect(timelinePreDir.status).toBe(200);
    const tlDataPre = await timelinePreDir.json();
    const tlFisikPre = tlDataPre.data.find((t: { kode: string }) => t.kode === 'TES_FISIK_WAWANCARA');
    expect(tlFisikPre.status).toBe('MENUNGGU_PENGUMUMAN');
    expect(tlFisikPre.score).toBeNull();

    // Direktur Sahkan Pleno (Tier 3)
    const direkturApprove = await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${direkturToken}` },
        body: JSON.stringify({
          approverRole: 'direktur',
          action: 'SETUJU',
          notes: 'SK Pleno Tahap Tes Fisik disahkan oleh Direktur',
        }),
      }),
    );
    expect(direkturApprove.status).toBe(200);

    // Cek Timeline Peserta Setelah Direktur Approve (Score tidak di-publish secara default)
    const timelinePostDir = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}/stages`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calonToken}` },
      }),
    );
    expect(timelinePostDir.status).toBe(200);
    const tlDataPost = await timelinePostDir.json();
    const tlFisikPost = tlDataPost.data.find((t: { kode: string }) => t.kode === 'TES_FISIK_WAWANCARA');
    expect(tlFisikPost.status).toBe('LULUS');
    expect(tlFisikPost.score).toBeNull(); // Tersembunyi karena isScorePublished = false

    // Publish Score
    await app.handle(
      new Request(`http://localhost/admisi/admin/stages/${stageFisik.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ isScorePublished: true }),
      }),
    );

    const timelineWithScore = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}/stages`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calonToken}` },
      }),
    );
    const tlFisikScore = (await timelineWithScore.json()).data.find(
      (t: { kode: string }) => t.kode === 'TES_FISIK_WAWANCARA',
    );
    expect(tlFisikScore.score).toBe(87.5);

    // 9. Calon Mahasiswa Mengajukan Pindah Prodi
    const transferReq = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}/transfer-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calonToken}` },
        body: JSON.stringify({
          jenisTransfer: 'PINDAH_PRODI',
          toProdiId: prodiId2,
          alasan: 'Ingin fokus ke konsentrasi Pengelasan dan Fabrikasi',
        }),
      }),
    );
    expect(transferReq.status).toBe(201);
    const transferData = await transferReq.json();

    // Admin Menyetujui Pindah Prodi
    const adminApproveTransfer = await app.handle(
      new Request(`http://localhost/admisi/admin/transfer-requests/${transferData.requestId}/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          action: 'SETUJU',
          catatanAdmin: 'Disetujui berdasarkan rekomendasi minat bakat',
        }),
      }),
    );
    expect(adminApproveTransfer.status).toBe(200);

    // Verifikasi Pilihan Prodi Utama Menjadi Prodi 2
    const checkAppRes = await app.handle(
      new Request(`http://localhost/admisi/applications/${applicationId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calonToken}` },
      }),
    );
    const checkAppData = (await checkAppRes.json()).data;
    expect(checkAppData.prodiPilihan1).toBe(prodiId2);

    // 10. Pengujian Kuota Sesi (Batas Maksimal Pendaftar)
    // Update sesi agar kuota = 1 (sudah ada 1 pendaftar sebelumnya)
    await db.update(admissionSessions).set({ kuota: 1 }).where(eq(admissionSessions.id, sessionId));

    // Pendaftar ke-2 mendaftar pada sesi yang sama -> Harus ditolak karena kuota penuh
    const calon2Token = await getAuthToken('calon2_kuota@example.com', 'calon_mahasiswa', 'Calon Mahasiswa 2');
    const applyQuotaExceededRes = await app.handle(
      new Request('http://localhost/admisi/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calon2Token}` },
        body: JSON.stringify({
          sessionId,
          prodiIds: [prodiId1],
        }),
      }),
    );
    expect(applyQuotaExceededRes.status).toBe(400);
    const quotaErrData = await applyQuotaExceededRes.json();
    expect(quotaErrData.error).toContain('Kuota pendaftaran untuk sesi');
    expect(quotaErrData.error).toContain('telah penuh');

    // 11. Pengujian Biodata Terpusat (Reusable & Pre-Session)
    // Calon Mahasiswa 2 mengisi biodata sebelum mendaftar sesi apa pun
    const updateProfRes = await app.handle(
      new Request('http://localhost/admisi/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calon2Token}` },
        body: JSON.stringify({
          namaLengkap: 'Calon Mahasiswa 2',
          nik: '7324041122330009',
          nisn: '0089988776',
          jenisKelamin: 'P',
          tempatLahir: 'SOROWAKO',
          tanggalLahir: '2008-05-12',
          agama: 'ISLAM',
          noHp: '081234567890',
          asalSekolah: 'SMAN 1 NUHA',
          namaAyah: 'SULAIMAN',
          namaIbu: 'AMINAH',
        }),
      }),
    );
    expect(updateProfRes.status).toBe(200);

    const getProfRes = await app.handle(
      new Request('http://localhost/admisi/profile', {
        method: 'GET',
        headers: { Authorization: `Bearer ${calon2Token}` },
      }),
    );
    expect(getProfRes.status).toBe(200);
    const profData = (await getProfRes.json()).data;
    expect(profData.nik).toBe('7324041122330009');
    expect(profData.asalSekolah).toBe('SMAN 1 NUHA');

    // Buka kembali kuota sesi menjadi 5 lalu Calon Mahasiswa 2 mendaftar
    await db.update(admissionSessions).set({ kuota: 5 }).where(eq(admissionSessions.id, sessionId));

    const applyCalon2Res = await app.handle(
      new Request('http://localhost/admisi/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${calon2Token}` },
        body: JSON.stringify({
          sessionId,
          prodiIds: [prodiId1],
        }),
      }),
    );
    expect(applyCalon2Res.status).toBe(201);
    const applyCalon2Data = await applyCalon2Res.json();

    // Verifikasi aplikasi baru otomatis terisi biodata dari applicant_profiles
    const calon2AppRes = await app.handle(
      new Request(`http://localhost/admisi/applications/${applyCalon2Data.applicationId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${calon2Token}` },
      }),
    );
    expect(calon2AppRes.status).toBe(200);
    const calon2AppData = (await calon2AppRes.json()).data;
    expect(calon2AppData.nik).toBe('7324041122330009');
    expect(calon2AppData.nisn).toBe('0089988776');
    expect(calon2AppData.asalSekolah).toBe('SMAN 1 NUHA');
    expect(calon2AppData.namaAyah).toBe('SULAIMAN');
  });
});
