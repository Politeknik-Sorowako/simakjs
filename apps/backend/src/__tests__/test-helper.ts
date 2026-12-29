import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  admissionSessionProdis,
  admissionSessions,
  admissionStageApprovals,
  admissionStages,
  aktivitasMbkm,
  aktivitasMbkmStatusLog,
  anggotaAktivitasMbkm,
  angkatanKurikulum,
  angsuranTagihan,
  announcements,
  applicantProfiles,
  applicantStageProgress,
  applicationProdiChoices,
  applications,
  applicationTransferRequests,
  auditLogs,
  bahanKajian,
  bahanKajianCpl,
  bap,
  bapPraktikum,
  bapTopik,
  bimbingan,
  bimbinganAktivitasMbkm,
  bimbinganAttachments,
  bimbinganThread,
  cpl,
  cplProfilLulusan,
  cpmk,
  cpmkCpl,
  documentRequirements,
  documentSignatures,
  dosen,
  dosenPengajarKelas,
  emailVerificationCodes,
  feedbackComments,
  feedbackLikes,
  jenisAktivitasMbkm,
  jenisTransaksi,
  kategoriBimbingan,
  kategoriKegiatanSkpi,
  kegiatanMahasiswaSkpi,
  kelasKuliah,
  kelasMahasiswa,
  kelasMahasiswaAnggota,
  kelompokApel,
  kelompokApelAnggota,
  ketidakhadiranMahasiswa,
  khsApprovals,
  kompensasiBayar,
  komponenNilai,
  konversiAktivitasMbkm,
  konversiNilai,
  krs,
  kurikulum,
  kurikulumMataKuliah,
  lampiranKegiatanSkpi,
  mahasiswa,
  mahasiswaKeluar,
  mataKuliah,
  mataKuliahBahanKajian,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  notifications,
  pasalPelanggaran,
  passwordResets,
  paymentCallbacks,
  paymentOrders,
  paymentProviderConfig,
  paymentReconciliations,
  paymentStatementImports,
  paymentStatementRows,
  paymentVaAllocations,
  pelanggaran,
  pelanggaranTindakLanjut,
  pelanggaranTindakLanjutPersetujuan,
  pembimbingMahasiswa,
  pengajuanCuti,
  pengajuanYudisium,
  pengumuman,
  pengumumanDibaca,
  pengumumanLampiran,
  pengumumanTargetKelas,
  pengumumanTargetProdi,
  pengumumanTargetRombel,
  periodeAkademik,
  presensi,
  presensiApel,
  presensiPraktikum,
  profilLulusan,
  programStudi,
  rekeningPembayaran,
  rencanaEvaluasi,
  rencanaEvaluasiSubCpmk,
  rombelEnrollmentLog,
  rombelPraktikum,
  rombelPraktikumMahasiswa,
  rps,
  rpsTopik,
  sesiApel,
  sesiBimbingan,
  sesiBimbinganBalasan,
  skalaPredikatKelulusan,
  skemaTarif,
  subCpmk,
  subKomponenNilai,
  systemFeedback,
  systemSettings,
  tagihan,
  transaksiPembayaran,
  tugasAkhir,
  tugasAkhirAnggota,
  tugasAkhirLogbook,
  tugasAkhirNilaiDetail,
  tugasAkhirPembimbing,
  tugasAkhirPenguji,
  tugasAkhirRubrikKriteria,
  tugasAkhirSidang,
  tugasAkhirStatusLog,
  userProdiScopes,
  userRoles,
  users,
  visiMisiProdi,
} from '../models/schema';
import { db } from '../utils/db';

const ELEVATED_ROLES = [
  'admin',
  'prodi',
  'keuangan',
  'kaprodi',
  'super_admin',
  'kemahasiswaan',
  'lppm',
  'wadir1',
  'wadir2',
  'wadir3',
  'direktur',
  'calon_mahasiswa',
  'instruktur',
];

const tokenCache = new Map<string, string>();

export interface UserResponse {
  id: number;
  email: string;
  role: 'admin' | 'dosen' | 'mahasiswa' | 'keuangan';
}

export interface RegisterSuccessResponse {
  message: string;
  user: UserResponse;
}

export interface ErrorResponse {
  error: string;
}

export interface LoginSuccessResponse {
  message: string;
  token: string;
  user: {
    email: string;
  };
}

export interface ProdiSuccessResponse {
  id: number;
  kode: string;
  nama: string;
  jenjang: string;
}

export interface MahasiswaSuccessResponse {
  id: number;
  nim: string;
  nama: string;
  email: string;
  programStudiId: number;
}

// Helper function to clear all database tables to ensure test independence
export async function clearDatabase() {
  tokenCache.clear();
  await db.delete(auditLogs);
  await db.delete(kelasMahasiswaAnggota);
  await db.delete(kelasMahasiswa);
  await db.delete(aktivitasMbkmStatusLog);
  await db.delete(konversiAktivitasMbkm);
  await db.delete(bimbinganAktivitasMbkm);
  await db.delete(anggotaAktivitasMbkm);
  await db.delete(aktivitasMbkm);
  await db.delete(jenisAktivitasMbkm);
  await db.delete(paymentStatementRows);
  await db.delete(paymentStatementImports);
  await db.delete(paymentReconciliations);
  await db.delete(paymentCallbacks);
  await db.delete(paymentVaAllocations);
  await db.delete(paymentOrders);
  await db.delete(rekeningPembayaran);
  await db.delete(paymentProviderConfig);
  await db.delete(jenisTransaksi);
  await db.delete(announcements);
  await db.delete(applicationTransferRequests);
  await db.delete(applicantStageProgress);
  await db.delete(applicationProdiChoices);
  await db.delete(applications);
  await db.delete(applicantProfiles);
  await db.delete(documentRequirements);
  await db.delete(admissionStageApprovals);
  await db.delete(admissionStages);
  await db.delete(admissionSessionProdis);
  await db.delete(admissionSessions);
  await db.delete(pengajuanCuti);
  await db.delete(lampiranKegiatanSkpi);
  await db.delete(kegiatanMahasiswaSkpi);
  await db.delete(kategoriKegiatanSkpi);
  await db.delete(pembimbingMahasiswa);
  await db.delete(mahasiswaKeluar);
  await db.delete(angsuranTagihan);
  await db.delete(tagihan);
  await db.delete(transaksiPembayaran);
  await db.delete(skemaTarif);
  await db.delete(konversiNilai);
  await db.delete(skalaPredikatKelulusan);
  await db.delete(notifications);
  await db.delete(pengajuanYudisium);
  await db.delete(nilaiSubKomponenMahasiswa);
  await db.delete(nilaiKomponenMahasiswa);
  await db.delete(subKomponenNilai);
  await db.delete(komponenNilai);
  await db.delete(rencanaEvaluasiSubCpmk);
  await db.delete(rencanaEvaluasi);
  await db.delete(bapTopik);
  await db.delete(rpsTopik);
  await db.delete(rps);
  await db.delete(sesiBimbinganBalasan);
  await db.delete(sesiBimbingan);
  await db.delete(bimbinganAttachments);
  await db.delete(bimbinganThread);
  await db.delete(bimbingan);
  await db.delete(kategoriBimbingan);
  await db.delete(pelanggaranTindakLanjutPersetujuan);
  await db.delete(pelanggaranTindakLanjut);
  await db.delete(pelanggaran);
  await db.delete(pasalPelanggaran);
  await db.delete(presensiApel);
  await db.delete(sesiApel);
  await db.delete(kelompokApelAnggota);
  await db.delete(kelompokApel);
  await db.delete(ketidakhadiranMahasiswa);
  await db.delete(kompensasiBayar);
  await db.delete(presensi);
  await db.delete(bap);
  await db.delete(feedbackLikes);
  await db.delete(feedbackComments);
  await db.delete(systemFeedback);
  await db.delete(subCpmk);
  await db.delete(cpmkCpl);
  await db.delete(cpmk);
  await db.delete(mataKuliahBahanKajian);
  await db.delete(bahanKajianCpl);
  await db.delete(bahanKajian);
  await db.delete(cplProfilLulusan);
  await db.delete(cpl);
  await db.delete(profilLulusan);
  await db.delete(visiMisiProdi);
  await db.delete(krs);
  await db.delete(angkatanKurikulum);
  await db.delete(kurikulumMataKuliah);
  await db.delete(kurikulum);
  await db.delete(dosenPengajarKelas);
  await db.delete(presensiPraktikum);
  await db.delete(bapPraktikum);
  await db.delete(rombelPraktikumMahasiswa);
  await db.delete(rombelEnrollmentLog);
  await db.delete(rombelPraktikum);
  await db.delete(kelasKuliah);
  await db.delete(mataKuliah);
  await db.delete(mahasiswa);
  await db.delete(dosen);
  await db.delete(tugasAkhirNilaiDetail);
  await db.delete(tugasAkhirPenguji);
  await db.delete(tugasAkhirRubrikKriteria);
  await db.delete(tugasAkhirSidang);
  await db.delete(tugasAkhirLogbook);
  await db.delete(tugasAkhirStatusLog);
  await db.delete(tugasAkhirPembimbing);
  await db.delete(tugasAkhirAnggota);
  await db.delete(tugasAkhir);
  await db.delete(periodeAkademik);
  await db.delete(programStudi);
  await db.delete(userProdiScopes);
  await db.delete(userRoles);
  await db.delete(passwordResets);
  await db.delete(pengumumanDibaca);
  await db.delete(pengumumanLampiran);
  await db.delete(pengumumanTargetKelas);
  await db.delete(pengumumanTargetRombel);
  await db.delete(pengumumanTargetProdi);
  await db.delete(pengumuman);
  await db.delete(systemSettings);
  await db.delete(khsApprovals);
  await db.delete(documentSignatures);
  await db.delete(emailVerificationCodes);
  await db.delete(users);
}

// Helper function to register and login a user, returning their JWT authorization token
export async function getAuthToken(
  email: string,
  role:
    | 'admin'
    | 'dosen'
    | 'mahasiswa'
    | 'keuangan'
    | 'prodi'
    | 'kaprodi'
    | 'super_admin'
    | 'kemahasiswaan'
    | 'lppm'
    | 'wadir1'
    | 'wadir2'
    | 'wadir3'
    | 'direktur'
    | 'calon_mahasiswa'
    | 'instruktur'
    | 'guest',
) {
  const cacheKey = `${email}:${role}`;
  if (tokenCache.has(cacheKey)) {
    return tokenCache.get(cacheKey)!;
  }

  // Elevated roles (admin, prodi, keuangan) must be created directly in DB
  if (ELEVATED_ROLES.includes(role)) {
    const hashedPassword = await Bun.password.hash('password123', { algorithm: 'bcrypt', cost: 10 });
    await db
      .insert(users)
      .values({ email, password: hashedPassword, nama: 'Test User', role, isActive: true })
      .onConflictDoNothing();

    // Admin also needs a dosen record for KRS approval flow
    if (role === 'admin') {
      const ts = Date.now();
      await db
        .insert(dosen)
        .values({
          nip: `ADM${String(ts).slice(0, 13)}`,
          nama: 'Test User',
          email,
          nik: `NIK${String(ts).slice(0, 12)}`,
          jenisKelamin: 'L',
          tanggalLahir: '1980-01-01',
        })
        .onConflictDoNothing();
    }

    const response = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'password123' }),
      }),
    );

    if (response.status !== 200) {
      const errorText = await response.text();
      throw new Error(`getAuthToken login failed with status ${response.status}: ${errorText}`);
    }

    const data = (await response.json()) as LoginSuccessResponse;
    tokenCache.set(cacheKey, data.token);
    return data.token;
  }

  const registerResponse = await app.handle(
    new Request('http://localhost/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123', nama: 'Test User', role }),
    }),
  );

  if (registerResponse.status !== 201 && registerResponse.status !== 400) {
    const errorText = await registerResponse.text();
    throw new Error(`getAuthToken registration failed with status ${registerResponse.status}: ${errorText}`);
  }

  // Activate user directly in DB for test authorization
  await db.update(users).set({ isActive: true }).where(eq(users.email, email));

  const response = await app.handle(
    new Request('http://localhost/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123' }),
    }),
  );

  if (response.status !== 200) {
    const errorText = await response.text();
    throw new Error(`getAuthToken login failed with status ${response.status}: ${errorText}`);
  }

  const data = (await response.json()) as LoginSuccessResponse;
  tokenCache.set(cacheKey, data.token);
  return data.token;
}
