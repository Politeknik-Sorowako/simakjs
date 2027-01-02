import { Navigate, Route, Routes, useLocation } from '@solidjs/router';
import { QueryClientProvider } from '@tanstack/solid-query';
import { ErrorBoundary, lazy, Suspense } from 'solid-js';
import { ProtectedRoute } from './components/ProtectedRoute';
import OfflineBanner from './components/pwa/OfflineBanner';
import PwaInstallPrompt from './components/pwa/PwaInstallPrompt';
import ReloadPrompt from './components/pwa/ReloadPrompt';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';

import AktivasiAkun from './routes/AktivasiAkun';
import ForceChangePassword from './routes/ForceChangePassword';
import ForgotPassword from './routes/ForgotPassword';
import GoogleCallback from './routes/GoogleCallback';
// Critical Shell Routes (Synchronous load for instant paint)
import Login from './routes/Login';
import ResetPassword from './routes/ResetPassword';
import SetPassword from './routes/SetPassword';
import { isCbtDomain, isPmbDomain, isVerifyDomain } from './utils/host';

// Lazy Loaded Protected Routes for Performance Optimization
const AdminPasalBpa = lazy(() => import('./routes/AdminPasalBpa'));
const AdmisiBiodata = lazy(() => import('./routes/AdmisiBiodata'));
const AdmisiDaftar = lazy(() => import('./routes/AdmisiDaftar'));
const AdmisiDaftarUlang = lazy(() => import('./routes/AdmisiDaftarUlang'));
const AdmisiDashboard = lazy(() => import('./routes/AdmisiDashboard'));
const AdmisiDetail = lazy(() => import('./routes/AdmisiDetail'));
const AdmisiDokumen = lazy(() => import('./routes/AdmisiDokumen'));
const AdmisiEditPendaftaran = lazy(() => import('./routes/AdmisiEditPendaftaran'));
const AdmisiPembayaran = lazy(() => import('./routes/AdmisiPembayaran'));
const AdmisiPendaftaranBaru = lazy(() => import('./routes/AdmisiPendaftaranBaru'));
const AdmisiSesi = lazy(() => import('./routes/AdmisiSesi'));
const AngkatanKurikulum = lazy(() => import('./routes/AngkatanKurikulum'));
const ApelKelola = lazy(() => import('./routes/ApelKelola'));
const ApelMonitor = lazy(() => import('./routes/ApelMonitor'));
const AuditLog = lazy(() => import('./routes/AuditLog'));
const AdmisiDaftarUlangNIM = lazy(() => import('./routes/admisi/AdmisiDaftarUlangNIM'));
const AdmisiImportUjian = lazy(() => import('./routes/admisi/AdmisiImportUjian'));
const AdmisiJadwal = lazy(() => import('./routes/admisi/AdmisiJadwal'));
const AdmisiLaporan = lazy(() => import('./routes/admisi/AdmisiLaporan'));
const AdmisiManajemenDashboard = lazy(() => import('./routes/admisi/AdmisiManajemenDashboard'));
const AdmisiMutasiPendaftar = lazy(() => import('./routes/admisi/AdmisiMutasiPendaftar'));
const AdmisiPengumuman = lazy(() => import('./routes/admisi/AdmisiPengumuman'));
const AdmisiPenilaian = lazy(() => import('./routes/admisi/AdmisiPenilaian'));
const AdmisiSeleksiMassal = lazy(() => import('./routes/admisi/AdmisiSeleksiMassal'));
const AdmisiSesiDetail = lazy(() => import('./routes/admisi/AdmisiSesiDetail'));
const AdmisiSesiList = lazy(() => import('./routes/admisi/AdmisiSesiList'));
const AdmisiTahapanKelola = lazy(() => import('./routes/admisi/AdmisiTahapanKelola'));
const AdmisiVABanks = lazy(() => import('./routes/admisi/AdmisiVABanks'));
const AdmisiVerifikasi = lazy(() => import('./routes/admisi/AdmisiVerifikasi'));
const AdmisiVerifikasiAdministrasi = lazy(() => import('./routes/admisi/AdmisiVerifikasiAdministrasi'));
const BahanKajian = lazy(() => import('./routes/BahanKajian'));
const BapPresensi = lazy(() => import('./routes/BapPresensi'));
const AktivitasMbkm = lazy(() => import('./routes/AktivitasMbkm'));
const Bimbingan = lazy(() => import('./routes/Bimbingan'));
const BobotPenilaianObe = lazy(() => import('./routes/BobotPenilaianObe'));
const Cpl = lazy(() => import('./routes/Cpl'));
const Cpmk = lazy(() => import('./routes/Cpmk'));
const CutiMahasiswa = lazy(() => import('./routes/CutiMahasiswa'));
const Dashboard = lazy(() => import('./routes/Dashboard'));
const Dosen = lazy(() => import('./routes/Dosen'));
const EvaluasiKurikulum = lazy(() => import('./routes/EvaluasiKurikulum'));
const EvaluasiSistem = lazy(() => import('./routes/EvaluasiSistem'));
const InputNilai = lazy(() => import('./routes/InputNilai'));
const KelasKuliah = lazy(() => import('./routes/KelasKuliah'));
const KelasMahasiswa = lazy(() => import('./routes/KelasMahasiswa'));
const KeuanganDashboard = lazy(() => import('./routes/KeuanganDashboard'));
const RekeningPembayaran = lazy(() => import('./routes/RekeningPembayaran'));
const VaDanRekonsiliasi = lazy(() => import('./routes/VaDanRekonsiliasi'));
const Khs = lazy(() => import('./routes/Khs'));
const KhsCetak = lazy(() => import('./routes/KhsCetak'));
const KartuUjianCetak = lazy(() => import('./routes/KartuUjianCetak'));
const TranskripCetak = lazy(() => import('./routes/TranskripCetak'));
const KetidakhadiranKompensasi = lazy(() => import('./routes/KetidakhadiranKompensasi'));
const KompensasiMahasiswa = lazy(() => import('./routes/KompensasiMahasiswa'));
const KompensasiManual = lazy(() => import('./routes/KompensasiManual'));
const KonfigurasiAbout = lazy(() => import('./routes/KonfigurasiAbout'));
const KonfigurasiAksesRole = lazy(() => import('./routes/KonfigurasiAksesRole'));
const KonfigurasiParameter = lazy(() => import('./routes/KonfigurasiParameter'));
const KonfigurasiScopeProdi = lazy(() => import('./routes/KonfigurasiScopeProdi'));
const Krs = lazy(() => import('./routes/Krs'));
const KrsCetak = lazy(() => import('./routes/KrsCetak'));
const Kurikulum = lazy(() => import('./routes/Kurikulum'));
const LaporanObe = lazy(() => import('./routes/LaporanObe'));
const Mahasiswa = lazy(() => import('./routes/Mahasiswa'));
const MahasiswaKeluar = lazy(() => import('./routes/MahasiswaKeluar'));
const ManajemenCuti = lazy(() => import('./routes/ManajemenCuti'));
const MataKuliah = lazy(() => import('./routes/MataKuliah'));
const MataKuliahDiampu = lazy(() => import('./routes/MataKuliahDiampu'));
const MonitoringBimbingan = lazy(() => import('./routes/MonitoringBimbingan'));
const PenetapanPembimbing = lazy(() => import('./routes/PenetapanPembimbing'));
const PddiktiSync = lazy(() => import('./routes/PddiktiSync').then((m) => ({ default: m.PddiktiSync })));
const Pelanggaran = lazy(() => import('./routes/Pelanggaran'));
const PelanggaranTindakLanjut = lazy(() => import('./routes/PelanggaranTindakLanjut'));
const PelanggaranTindakLanjutCetak = lazy(() => import('./routes/PelanggaranTindakLanjutCetak'));
const Pengguna = lazy(() => import('./routes/Pengguna'));
const Pengumuman = lazy(() => import('./routes/Pengumuman'));
const PengumumanDetail = lazy(() => import('./routes/PengumumanDetail'));
const PeriodeAkademik = lazy(() => import('./routes/PeriodeAkademik'));
const PetaObe = lazy(() => import('./routes/PetaObe'));
const PenyusunanKurikulum = lazy(() => import('./routes/PenyusunanKurikulum'));
const PresensiMahasiswa = lazy(() => import('./routes/PresensiMahasiswa'));
const Profil = lazy(() => import('./routes/Profil'));
const ProfilLulusan = lazy(() => import('./routes/ProfilLulusan'));
const ProgramStudi = lazy(() => import('./routes/ProgramStudi'));
const ProtocolHandler = lazy(() => import('./routes/ProtocolHandler'));
const RombelEnroll = lazy(() => import('./routes/RombelEnroll'));
const VerifikasiDokumen = lazy(() => import('./routes/VerifikasiDokumen'));
const Rps = lazy(() => import('./routes/Rps'));
const Skpi = lazy(() => import('./routes/Skpi'));
const SkpiCetak = lazy(() => import('./routes/SkpiCetak'));
const LaporanAkademik = lazy(() => import('./routes/reports/LaporanAkademik'));
const LaporanBKD = lazy(() => import('./routes/reports/LaporanBKD'));
const BkdCetak = lazy(() => import('./routes/BkdCetak'));
const LaporanKeuangan = lazy(() => import('./routes/reports/LaporanKeuangan'));
const LaporanAliranKas = lazy(() => import('./routes/reports/LaporanAliranKas'));
const LaporanKRS = lazy(() => import('./routes/reports/LaporanKRS'));
const LaporanMahasiswaBaru = lazy(() => import('./routes/reports/LaporanMahasiswaBaru'));
const LaporanMahasiswaKeluar = lazy(() => import('./routes/reports/LaporanMahasiswaKeluar'));
const LaporanPeringatan = lazy(() => import('./routes/reports/LaporanPeringatan'));
const LaporanPresensiKelas = lazy(() => import('./routes/reports/LaporanPresensiKelas'));
const LaporanRekapNilai = lazy(() => import('./routes/reports/LaporanRekapNilai'));
const LaporanIpSemesterIpk = lazy(() => import('./routes/reports/LaporanIpSemesterIpk'));
const LaporanNilaiSemester = lazy(() => import('./routes/reports/LaporanNilaiSemester'));
const LaporanYudisium = lazy(() => import('./routes/reports/LaporanYudisium'));
const VisiMisiProdi = lazy(() => import('./routes/VisiMisiProdi'));
const Yudisium = lazy(() => import('./routes/Yudisium'));
const TugasAkhir = lazy(() => import('./routes/TugasAkhir'));
const TugasAkhirKartuKendaliCetak = lazy(() => import('./routes/TugasAkhirKartuKendaliCetak'));
const TugasAkhirBeritaAcaraCetak = lazy(() => import('./routes/TugasAkhirBeritaAcaraCetak'));
const TugasAkhirPengesahanCetak = lazy(() => import('./routes/TugasAkhirPengesahanCetak'));
const CbtPortalLogin = lazy(() => import('./routes/cbt/CbtPortalLogin'));
const CbtPortalExam = lazy(() => import('./routes/cbt/CbtPortalExam'));
const CbtLiveProctor = lazy(() => import('./routes/cbt/CbtLiveProctor'));
const CbtGradingView = lazy(() => import('./routes/cbt/CbtGradingView'));
const CbtManagement = lazy(() => import('./routes/cbt/CbtManagement'));
const CbtStudentDashboard = lazy(() => import('./routes/cbt/CbtStudentDashboard'));
const CbtParticipantCardsCetak = lazy(() => import('./routes/cbt/CbtParticipantCardsCetak'));
const CbtExamNaskahCetak = lazy(() => import('./routes/cbt/CbtExamNaskahCetak'));
const CbtAttemptReviewCetak = lazy(() => import('./routes/cbt/CbtAttemptReviewCetak'));
const BapCetak = lazy(() => import('./routes/BapCetak'));
const BapPraktikumCetak = lazy(() => import('./routes/BapPraktikumCetak'));
const LaporanPresensiKelasCetak = lazy(() => import('./routes/LaporanPresensiKelasCetak'));
const LaporanRekapNilaiCetak = lazy(() => import('./routes/LaporanRekapNilaiCetak'));
const LaporanIpSemesterIpkCetak = lazy(() => import('./routes/LaporanIpSemesterIpkCetak'));
const SlipKompensasiCetak = lazy(() => import('./routes/SlipKompensasiCetak'));
const PelanggaranSpCetak = lazy(() => import('./routes/PelanggaranSpCetak'));
const BkdBulkCetak = lazy(() => import('./routes/BkdBulkCetak'));
const TagihanCetak = lazy(() => import('./routes/TagihanCetak'));

import { queryClient } from './utils/queryClient';

export function RouteLoadingFallback() {
  return (
    <div class="min-h-screen flex flex-col items-center justify-center bg-parchment dark:bg-secondary-950 text-secondary-700 dark:text-secondary-200">
      <div class="w-10 h-10 border-4 border-action border-t-transparent rounded-full animate-spin"></div>
      <p class="mt-4 text-sm font-medium">Memuat Halaman...</p>
    </div>
  );
}

function RouteErrorFallback(props: { error: unknown; reset: () => void }) {
  const errMessage = props.error instanceof Error ? props.error.message : 'Gagal memuat komponen halaman';
  return (
    <div class="min-h-screen flex flex-col items-center justify-center bg-parchment dark:bg-secondary-950 text-secondary-800 dark:text-secondary-100 p-6 text-center">
      <div class="w-14 h-14 mb-4 rounded-2xl bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shadow-inner">
        <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      </div>
      <h2 class="text-lg font-bold mb-2">Terjadi Kendala Memuat Halaman</h2>
      <p class="text-sm text-secondary-500 dark:text-secondary-400 max-w-md mb-6">{errMessage}</p>
      <div class="flex gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          class="px-4 py-2 text-sm font-semibold rounded-xl bg-action hover:bg-action-dark text-white transition-all active:scale-95"
        >
          Muat Ulang Halaman
        </button>
        <button
          type="button"
          onClick={() => props.reset()}
          class="px-4 py-2 text-sm font-semibold rounded-xl border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-700 dark:text-secondary-200 transition-all active:scale-95"
        >
          Coba Lagi
        </button>
      </div>
    </div>
  );
}

function VerificationRouteFallback() {
  return (
    <div class="min-h-screen flex flex-col items-center justify-center bg-parchment dark:bg-secondary-950 text-secondary-800 dark:text-secondary-100 p-6 text-center">
      <div class="w-14 h-14 mb-4 rounded-2xl bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-action-ondark flex items-center justify-center">
        <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
          />
        </svg>
      </div>
      <h2 class="text-lg font-bold mb-2">Tautan Verifikasi Tidak Dikenali</h2>
      <p class="text-sm text-secondary-500 dark:text-secondary-400 max-w-md mb-6">
        Tautan verifikasi dokumen ini tidak dapat dimuat. Muat ulang halaman, atau salin kode verifikasi dari dokumen
        Anda lalu tempel pada halaman verifikasi.
      </p>
      <div class="flex gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          class="px-4 py-2 text-sm font-semibold rounded-xl bg-action hover:bg-action-dark text-white transition-all active:scale-95"
        >
          Muat Ulang Halaman
        </button>
        <a
          href="/verifikasi"
          class="px-4 py-2 text-sm font-semibold rounded-xl border border-secondary-300 dark:border-secondary-700 hover:bg-secondary-100 dark:hover:bg-secondary-800 text-secondary-700 dark:text-secondary-200 transition-all active:scale-95"
        >
          Buka Halaman Verifikasi
        </a>
      </div>
    </div>
  );
}

function AppContent() {
  const auth = useAuth();
  const location = useLocation();
  // Tautan verifikasi (QR/dokumen) tidak boleh diarahkan ke /login/dashboard
  // walau tidak cocok dengan route — tampilkan pemberitahuan agar pengguna
  // tetap mengetahui status verifikasinya (halaman verifikasi bersifat publik).
  const isVerifyPath = () => {
    const path = location.pathname;
    return path === '/v' || path.startsWith('/v/') || path === '/verifikasi' || path.startsWith('/verifikasi/');
  };

  return (
    <ErrorBoundary fallback={(err, reset) => <RouteErrorFallback error={err} reset={reset} />}>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          {/* Public Route */}
          <Route path="/login" component={Login} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/set-password" component={SetPassword} />
          <Route path="/ganti-password" component={ForceChangePassword} />
          <Route path="/aktivasi-akun" component={AktivasiAkun} />
          <Route path="/auth/google/callback" component={GoogleCallback} />
          <Route path="/protocol" component={ProtocolHandler} />
          <Route path="/rombel/enroll/:token" component={RombelEnroll} />
          <Route path="/verifikasi" component={VerifikasiDokumen} />
          <Route path="/verifikasi/:uuid" component={VerifikasiDokumen} />
          <Route path="/v" component={VerifikasiDokumen} />
          <Route path="/v/:uuid" component={VerifikasiDokumen} />

          {/* CBT Online Exam Portal (cbt.politekniksorowako.ac.id) */}
          <Route path="/cbt" component={CbtPortalLogin} />
          <Route path="/cbt/login" component={CbtPortalLogin} />
          <Route path="/cbt/exam" component={CbtPortalExam} />
          <Route
            path="/cbt/manage"
            element={
              <ProtectedRoute>
                <CbtManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/cards/:scheduleId"
            element={
              <ProtectedRoute>
                <CbtParticipantCardsCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/proctor/:scheduleId"
            element={
              <ProtectedRoute>
                <CbtLiveProctor />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/grading/:scheduleId"
            element={
              <ProtectedRoute>
                <CbtGradingView />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/mahasiswa"
            element={
              <ProtectedRoute>
                <CbtStudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/exams/:examId/cetak"
            element={
              <ProtectedRoute>
                <CbtExamNaskahCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cbt/grading/:scheduleId/review/:attemptId/cetak"
            element={
              <ProtectedRoute>
                <CbtAttemptReviewCetak />
              </ProtectedRoute>
            }
          />

          {/* Halaman cetak mandiri (kop global) */}
          <Route
            path="/bap/cetak/:kelasId"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi', 'instruktur']}>
                <BapCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bap/praktikum/cetak/:rombelId"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi', 'instruktur']}>
                <BapPraktikumCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/presensi-kelas/cetak/:kelasId"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi']}>
                <LaporanPresensiKelasCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/rekap-nilai/cetak/:mkId"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <LaporanRekapNilaiCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/ipk/cetak"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir2',
                  'wadir3',
                  'direktur',
                ]}
              >
                <LaporanIpSemesterIpkCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kompensasi/cetak/:mahasiswaId"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir3',
                  'wadir1',
                  'direktur',
                ]}
              >
                <SlipKompensasiCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pelanggaran/cetak/:mhsId/:id"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'dosen',
                  'mahasiswa',
                  'instruktur',
                  'prodi',
                  'kemahasiswaan',
                  'wadir3',
                  'wadir1',
                  'direktur',
                ]}
              >
                <PelanggaranSpCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keuangan/tagihan/:tagihanId/cetak"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'mahasiswa', 'keuangan']}>
                <TagihanCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bkd/bulk/cetak"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur']}>
                <BkdBulkCetak />
              </ProtectedRoute>
            }
          />

          {/* Protected Routes */}
          <Route
            path="/"
            element={
              isVerifyDomain() ? (
                <Navigate href="/verifikasi" />
              ) : isCbtDomain() ? (
                <Navigate href="/cbt" />
              ) : isPmbDomain() ? (
                auth.isAuthenticated() ? (
                  <Navigate href="/admisi/dashboard" />
                ) : (
                  <Navigate href="/daftar" />
                )
              ) : (
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              )
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengumuman"
            element={
              <ProtectedRoute>
                <Pengumuman />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengumuman/:id"
            element={
              <ProtectedRoute>
                <PengumumanDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/program-studi"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <ProgramStudi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/mahasiswa"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Mahasiswa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dosen"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Dosen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/periode-akademik"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <PeriodeAkademik />
              </ProtectedRoute>
            }
          />
          <Route
            path="/mata-kuliah"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <MataKuliah />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kelas-kuliah"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <KelasKuliah />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kelas-mahasiswa"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi']}>
                <KelasMahasiswa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/krs"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'mahasiswa']}>
                <Krs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/krs/cetak"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'mahasiswa']}>
                <KrsCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keuangan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'mahasiswa']}>
                <KeuanganDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keuangan/rekening"
            element={
              <ProtectedRoute allowedRoles={['admin', 'keuangan']}>
                <RekeningPembayaran />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keuangan/va-rekonsiliasi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'keuangan']}>
                <VaDanRekonsiliasi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/jurnal-presensi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi', 'instruktur']}>
                <BapPresensi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan-kompensasi"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Navigate href="/ketidakhadiran-kompensasi?tab=rekap" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ketidakhadiran-kompensasi"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir3',
                  'wadir1',
                  'direktur',
                ]}
              >
                <KetidakhadiranKompensasi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kompensasi-manual"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'instruktur', 'dosen', 'kemahasiswaan', 'wadir3']}>
                <KompensasiManual />
              </ProtectedRoute>
            }
          />
          <Route path="/input-kompensasi-manual" element={<Navigate href="/kompensasi-manual" />} />
          <Route
            path="/duplicate-risk-kompensasi"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Navigate href="/ketidakhadiran-kompensasi?tab=rekaman" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/presensi-apel"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi', 'instruktur']}>
                <ApelKelola />
              </ProtectedRoute>
            }
          />
          <Route
            path="/apel/verifikasi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'kaprodi']}>
                <Navigate href="/ketidakhadiran-kompensasi?tab=ketidakhadiran" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/apel/monitor"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi']}>
                <ApelMonitor />
              </ProtectedRoute>
            }
          />
          <Route
            path="/presensi-unknown"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi']}>
                <Navigate href="/ketidakhadiran-kompensasi?tab=ketidakhadiran" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/presensi-saya"
            element={
              <ProtectedRoute allowedRoles={['mahasiswa']}>
                <PresensiMahasiswa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kompensasi-saya"
            element={
              <ProtectedRoute allowedRoles={['mahasiswa', 'admin', 'dosen', 'prodi', 'kemahasiswaan', 'wadir3']}>
                <KompensasiMahasiswa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bimbingan"
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'super_admin', 'dosen', 'mahasiswa', 'prodi', 'kemahasiswaan', 'wadir3']}
              >
                <Bimbingan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/monitoring-bimbingan"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'dosen',
                  'prodi',
                  'kemahasiswaan',
                  'wadir3',
                  'wadir1',
                  'direktur',
                ]}
              >
                <MonitoringBimbingan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/aktivitas-mbkm"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir3',
                  'dosen',
                  'mahasiswa',
                ]}
              >
                <AktivitasMbkm />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tugas-akhir"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'lppm', 'dosen', 'mahasiswa']}>
                <TugasAkhir />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tugas-akhir/:id/kartu-kendali"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'lppm', 'dosen', 'mahasiswa']}>
                <TugasAkhirKartuKendaliCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tugas-akhir/:id/sidang/:sidangId/berita-acara"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'lppm', 'dosen', 'mahasiswa']}>
                <TugasAkhirBeritaAcaraCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tugas-akhir/:id/pengesahan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'lppm', 'dosen', 'mahasiswa']}>
                <TugasAkhirPengesahanCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/penetapan-pembimbing"
            element={
              // Penetapan pembimbing ditutup untuk role dosen murni: verifikasi
              // pembimbing PKL/TA cukup dari menu Bimbingan. Dosen yang juga
              // memegang role admin/kaprodi/prodi tetap punya akses lewat role
              // tersebut karena `hasRole` mengevaluasi seluruh daftar roles.
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'mahasiswa']}>
                <PenetapanPembimbing />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pelanggaran"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'dosen',
                  'mahasiswa',
                  'instruktur',
                  'prodi',
                  'kemahasiswaan',
                  'wadir3',
                  'wadir1',
                  'direktur',
                ]}
              >
                <Pelanggaran />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pelanggaran/tindak-lanjut"
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'super_admin', 'kemahasiswaan', 'kaprodi', 'wadir1', 'wadir3', 'direktur']}
              >
                <PelanggaranTindakLanjut />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pelanggaran/tindak-lanjut/cetak/:id"
            element={
              <ProtectedRoute
                allowedRoles={['admin', 'super_admin', 'kemahasiswaan', 'kaprodi', 'wadir1', 'wadir3', 'direktur']}
              >
                <PelanggaranTindakLanjutCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pelanggaran/pasal-bpa"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'super_admin', 'kemahasiswaan', 'wadir3']}>
                <AdminPasalBpa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/evaluasi-sistem"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'mahasiswa', 'prodi', 'keuangan']}>
                <EvaluasiSistem />
              </ProtectedRoute>
            }
          />
          <Route
            path="/khs"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'mahasiswa',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir3',
                  'direktur',
                ]}
              >
                <Khs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/khs/kartu-ujian/cetak/:mhsId/:periodeId"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'mahasiswa',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir3',
                  'direktur',
                ]}
              >
                <KartuUjianCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/khs/transkrip/cetak/:mhsId"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'mahasiswa',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir3',
                  'direktur',
                ]}
              >
                <TranskripCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/khs/cetak/:mhsId/:periodeId"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'mahasiswa',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir3',
                  'direktur',
                ]}
              >
                <KhsCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/skpi"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'super_admin',
                  'admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir3',
                  'dosen',
                  'mahasiswa',
                ]}
              >
                <Skpi />
              </ProtectedRoute>
            }
          />
          {/* Halaman verifikasi kini menjadi tab di /skpi — redirect permanen
 agar bookmark / tautan lama tidak 404. */}
          <Route path="/skpi/verifikasi" element={<Navigate href="/skpi" />} />
          <Route
            path="/skpi/cetak/:mhsId"
            element={
              <ProtectedRoute
                allowedRoles={['super_admin', 'admin', 'prodi', 'kaprodi', 'kemahasiswaan', 'wadir3', 'mahasiswa']}
              >
                <SkpiCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/input-nilai"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi', 'instruktur']}>
                <InputNilai />
              </ProtectedRoute>
            }
          />
          <Route
            path="/yudisium"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'mahasiswa', 'prodi']}>
                <Yudisium />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pddikti"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen']}>
                <PddiktiSync />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengguna"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Pengguna />
              </ProtectedRoute>
            }
          />
          <Route
            path="/audit-log"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin']}>
                <AuditLog />
              </ProtectedRoute>
            }
          />
          <Route
            path="/konfigurasi/akses-role"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin']}>
                <KonfigurasiAksesRole />
              </ProtectedRoute>
            }
          />
          <Route
            path="/konfigurasi/scope-prodi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin']}>
                <KonfigurasiScopeProdi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/konfigurasi/parameter"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin']}>
                <KonfigurasiParameter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/konfigurasi/about"
            element={
              <ProtectedRoute>
                <KonfigurasiAbout />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profil"
            element={
              <ProtectedRoute>
                <Profil />
              </ProtectedRoute>
            }
          />
          <Route
            path="/kurikulum"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Kurikulum />
              </ProtectedRoute>
            }
          />
          <Route
            path="/angkatan-kurikulum"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AngkatanKurikulum />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profil-lulusan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <ProfilLulusan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/visi-misi-prodi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <VisiMisiProdi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bahan-kajian"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <BahanKajian />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cpl"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <Cpl />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cpmk"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <Cpmk />
              </ProtectedRoute>
            }
          />
          <Route
            path="/peta-obe"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <PetaObe />
              </ProtectedRoute>
            }
          />
          <Route
            path="/penyusunan-kurikulum"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur']}>
                <PenyusunanKurikulum />
              </ProtectedRoute>
            }
          />
          <Route
            path="/rps"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'dosen', 'instruktur', 'prodi', 'kaprodi']}>
                <Rps />
              </ProtectedRoute>
            }
          />
          <Route
            path="/mata-kuliah-diampu"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'dosen', 'instruktur', 'prodi', 'kaprodi']}>
                <MataKuliahDiampu />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengajuan-cuti"
            element={
              <ProtectedRoute allowedRoles={['mahasiswa']}>
                <CutiMahasiswa />
              </ProtectedRoute>
            }
          />
          <Route
            path="/manajemen-cuti"
            element={
              <ProtectedRoute allowedRoles={['super_admin', 'admin', 'kaprodi', 'dosen', 'prodi', 'keuangan']}>
                <ManajemenCuti />
              </ProtectedRoute>
            }
          />
          <Route
            path="/penonaktifan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <MahasiswaKeluar />
              </ProtectedRoute>
            }
          />

          {/* Report Pages */}
          <Route
            path="/laporan/ipk"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'dosen',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir2',
                  'wadir3',
                  'direktur',
                ]}
              >
                <LaporanIpSemesterIpk />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/nilai-semester"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir2',
                  'wadir3',
                  'direktur',
                ]}
              >
                <LaporanNilaiSemester />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/rekap-nilai"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <LaporanRekapNilai />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/peringatan"
            element={
              <ProtectedRoute
                allowedRoles={[
                  'admin',
                  'super_admin',
                  'prodi',
                  'kaprodi',
                  'kemahasiswaan',
                  'wadir1',
                  'wadir2',
                  'wadir3',
                  'direktur',
                  'dosen',
                  'instruktur',
                ]}
              >
                <LaporanPeringatan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/obe"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <LaporanObe />
              </ProtectedRoute>
            }
          />
          <Route
            path="/obe/bobot-penilaian"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <BobotPenilaianObe />
              </ProtectedRoute>
            }
          />
          <Route
            path="/obe/evaluasi-kurikulum"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <EvaluasiKurikulum />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/mahasiswa-baru"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <LaporanMahasiswaBaru />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/presensi-kelas"
            element={
              <ProtectedRoute allowedRoles={['admin', 'dosen', 'prodi']}>
                <LaporanPresensiKelas />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/akademik"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <LaporanAkademik />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/bkd"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur']}>
                <LaporanBKD />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bkd/cetak"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'prodi', 'kaprodi', 'dosen', 'instruktur']}>
                <BkdCetak />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/krs"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <LaporanKRS />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/keuangan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'keuangan']}>
                <LaporanKeuangan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/aliran-kas"
            element={
              <ProtectedRoute allowedRoles={['admin', 'keuangan']}>
                <LaporanAliranKas />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/yudisium"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi', 'dosen']}>
                <LaporanYudisium />
              </ProtectedRoute>
            }
          />
          <Route
            path="/laporan/mahasiswa-keluar"
            element={
              <ProtectedRoute allowedRoles={['admin', 'prodi']}>
                <LaporanMahasiswaKeluar />
              </ProtectedRoute>
            }
          />

          {/* Admisi Routes */}
          <Route path="/daftar" component={AdmisiDaftar} />
          <Route
            path="/admisi/dashboard"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/biodata"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiBiodata />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/sesi"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiSesi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pendaftaran/baru"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiPendaftaranBaru />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pendaftaran/:id"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa', 'admin']}>
                <AdmisiDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pendaftaran/:id/edit"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiEditPendaftaran />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pendaftaran/:id/dokumen"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiDokumen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pendaftaran/:id/daftar-ulang"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa', 'admin']}>
                <AdmisiDaftarUlang />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/pembayaran/:id"
            element={
              <ProtectedRoute allowedRoles={['calon_mahasiswa']}>
                <AdmisiPembayaran />
              </ProtectedRoute>
            }
          />

          {/* Admin PMB Routes */}
          <Route
            path="/admisi/manajemen"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiManajemenDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/sesi"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiSesiList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/sesi/:id"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiSesiDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/verifikasi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'kemahasiswaan', 'wadir1']}>
                <AdmisiVerifikasiAdministrasi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/tahapan"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'kemahasiswaan', 'wadir1', 'direktur']}>
                <AdmisiTahapanKelola />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/mutasi"
            element={
              <ProtectedRoute allowedRoles={['admin', 'super_admin', 'kemahasiswaan', 'wadir1']}>
                <AdmisiMutasiPendaftar />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/penilaian"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiPenilaian />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/jadwal"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiJadwal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/daftar-ulang"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiDaftarUlangNIM />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/import-ujian"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiImportUjian />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/seleksi-massal"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiSeleksiMassal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/laporan"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiLaporan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/pengumuman"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiPengumuman />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admisi/manajemen/va-banks"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdmisiVABanks />
              </ProtectedRoute>
            }
          />

          {/* Catch-all redirect — path verifikasi TIDAK boleh diarahkan ke login */}
          <Route
            path="*"
            element={
              !auth.bootstrapped() ? (
                <RouteLoadingFallback />
              ) : isVerifyPath() ? (
                <VerificationRouteFallback />
              ) : isVerifyDomain() ? (
                <Navigate href="/verifikasi" />
              ) : auth.isAuthenticated() ? (
                <Navigate href="/dashboard" />
              ) : (
                <Navigate href="/login" />
              )
            }
          />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceProvider>
              <OfflineBanner />
              <AppContent />
              <ReloadPrompt />
              <PwaInstallPrompt />
            </WorkspaceProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
