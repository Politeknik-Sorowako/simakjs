import { A, useLocation } from '@solidjs/router';
import { createEffect, createResource, createSignal, onCleanup, Show } from 'solid-js';
import logoImg from '../assets/logo.png';
import { useAuth } from '../contexts/AuthContext';
import { settingsController } from '../controllers/settingsController';
import { eden } from '../utils/eden';

export function Sidebar(props: { isOpen: boolean; onClose: () => void; collapsed?: boolean; onExpand?: () => void }) {
  const auth = useAuth();
  const location = useLocation();
  const path = () => location.pathname;

  const [publicSettings] = createResource(() => settingsController.getPublicSettings());
  const [versionInfo] = createResource(async () => {
    try {
      const res = await eden.system.version.get();
      return (res.data as { version?: string; environment?: string } | undefined) || null;
    } catch {
      return null;
    }
  });

  const [isMasterOpen, setIsMasterOpen] = createSignal(false);
  const [isPerencanaanOpen, setIsPerencanaanOpen] = createSignal(false);
  const [isRegistrasiOpen, setIsRegistrasiOpen] = createSignal(false);
  const [isPelaksanaanOpen, setIsPelaksanaanOpen] = createSignal(false);
  const [isEvaluasiOpen, setIsEvaluasiOpen] = createSignal(false);
  const [isLaporanOpen, setIsLaporanOpen] = createSignal(false);
  const [isLayananOpen, setIsLayananOpen] = createSignal(false);
  const [isKonfigurasiOpen, setIsKonfigurasiOpen] = createSignal(false);
  const [isAdmisiOpen, setIsAdmisiOpen] = createSignal(false);
  const [isCbtOpen, setIsCbtOpen] = createSignal(false);
  const [pwaInstalled, setPwaInstalled] = createSignal(false);
  const [pwaInstallable, setPwaInstallable] = createSignal(false);

  const isIosDevice = (): boolean => {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent.toLowerCase();
    const isIosUa = /iphone|ipad|ipod/.test(ua);
    const isIpadOs =
      ua.includes('macintosh') && Boolean(window.navigator.maxTouchPoints && window.navigator.maxTouchPoints > 1);
    return (isIosUa || isIpadOs) && !('MSStream' in window);
  };

  const supportsManualGuide = (): boolean => {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent.toLowerCase();
    return /edg/.test(ua) || /chrome/.test(ua) || /crios/.test(ua) || /samsung/.test(ua) || /firefox/.test(ua);
  };

  createEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(display-mode: standalone)');
    setPwaInstalled(mql.matches || Boolean(navigator.standalone));

    const updateInstallable = () => setPwaInstallable(Boolean(window.deferredPwaPrompt));
    const handleBeforeInstall = () => setPwaInstallable(true);
    const handleAppInstalled = () => {
      setPwaInstalled(true);
      setPwaInstallable(false);
    };
    const handleStandaloneChange = (e: MediaQueryListEvent) =>
      setPwaInstalled(e.matches || Boolean(navigator.standalone));

    updateInstallable();
    mql.addEventListener('change', handleStandaloneChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('pwa-prompt-ready', updateInstallable);
    window.addEventListener('appinstalled', handleAppInstalled);

    onCleanup(() => {
      mql.removeEventListener('change', handleStandaloneChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('pwa-prompt-ready', updateInstallable);
      window.removeEventListener('appinstalled', handleAppInstalled);
    });
  });

  createEffect(() => {
    const currentPath = path();
    const isMatch = (routes: string[]) => routes.some((r) => currentPath === r || currentPath.startsWith(`${r}/`));

    // Reset all menus first, then open only the matching one
    setIsMasterOpen(false);
    setIsPerencanaanOpen(false);
    setIsRegistrasiOpen(false);
    setIsPelaksanaanOpen(false);
    setIsEvaluasiOpen(false);
    setIsLaporanOpen(false);
    setIsLayananOpen(false);
    setIsKonfigurasiOpen(false);
    setIsAdmisiOpen(false);
    setIsCbtOpen(false);

    if (isMatch(['/cbt', '/cbt/manage', '/cbt/mahasiswa'])) {
      setIsCbtOpen(true);
    }

    if (isMatch(['/program-studi', '/mahasiswa', '/dosen', '/pengguna', '/periode-akademik'])) {
      setIsMasterOpen(true);
    }
    if (
      isMatch([
        '/kurikulum',
        '/angkatan-kurikulum',
        '/rps',
        '/mata-kuliah-diampu',
        '/mata-kuliah',
        '/kelas-kuliah',
        '/kelas-mahasiswa',
        '/profil-lulusan',
        '/visi-misi-prodi',
        '/bahan-kajian',
        '/cpl',
        '/cpmk',
        '/peta-obe',
      ])
    ) {
      setIsPerencanaanOpen(true);
    }
    if (isMatch(['/krs', '/keuangan'])) {
      setIsRegistrasiOpen(true);
    }
    if (
      isMatch([
        '/jurnal-presensi',
        '/presensi-apel',
        '/input-nilai',
        '/bimbingan',
        '/monitoring-bimbingan',
        '/penetapan-pembimbing',
        '/aktivitas-mbkm',
        '/tugas-akhir',
      ])
    ) {
      setIsPelaksanaanOpen(true);
    }
    if (isMatch(['/khs', '/yudisium'])) {
      setIsEvaluasiOpen(true);
    }
    if (
      isMatch([
        '/laporan-kompensasi',
        '/ketidakhadiran-kompensasi',
        '/laporan',
        '/obe/bobot-penilaian',
        '/obe/evaluasi-kurikulum',
        '/apel/verifikasi',
        '/apel/monitor',
        '/kompensasi-manual',
        '/duplicate-risk-kompensasi',
        '/presensi-unknown',
      ])
    ) {
      setIsLaporanOpen(true);
    }
    if (
      isMatch([
        '/pengajuan-cuti',
        '/manajemen-cuti',
        '/penonaktifan',
        '/pelanggaran',
        '/rekap-pelanggaran',
        '/presensi-saya',
      ]) ||
      // `/skpi` dicocokkan persis (bukan prefix) agar grup Layanan terbuka
      // tepat di halaman SKPI.
      currentPath === '/skpi'
    ) {
      setIsLayananOpen(true);
    }
    if (
      isMatch([
        '/pengguna',
        '/evaluasi-sistem',
        '/pddikti',
        '/audit-log',
        '/konfigurasi',
        '/konfigurasi/akses-role',
        '/konfigurasi/scope-prodi',
        '/konfigurasi/parameter',
        '/konfigurasi/about',
      ])
    ) {
      setIsKonfigurasiOpen(true);
    }
    if (currentPath.startsWith('/admisi')) {
      setIsAdmisiOpen(true);
    }
  });

  const isAdmin = () => auth.hasRole(['admin']);
  const isDosen = () => auth.hasRole(['dosen']);
  const isMahasiswa = () => auth.hasRole(['mahasiswa']);
  const isProdi = () => auth.hasRole(['prodi']);
  const isKeuangan = () => auth.hasRole(['keuangan']);
  const isKemahasiswaan = () => auth.hasRole(['kemahasiswaan']);
  const isWadir3 = () => auth.hasRole(['wadir3']);
  const isWadir1 = () => auth.hasRole(['wadir1']);
  const isInstruktur = () => auth.hasRole(['instruktur']);
  const isCalonMhs = () => auth.hasRole(['calon_mahasiswa']);
  const isSuperAdmin = () => auth.hasRole(['super_admin']);
  const isAdminMgmt = () => auth.hasRole(['admin', 'super_admin']);
  // Audiens laporan nilai semester: admin, managerial akademik (kaprodi/prodi/
  // kemahasiswaan), dan jajaran direksi (wadir 1-3, direktur).
  const isPimpinanAkademik = () =>
    auth.hasRole([
      'admin',
      'super_admin',
      'kaprodi',
      'prodi',
      'kemahasiswaan',
      'wadir1',
      'wadir2',
      'wadir3',
      'direktur',
    ]);
  /**
   * Penetapan Pembimbing hanya untuk pengelola akademik:
   * - Role dosen murni tidak dibuka — verifikasi pembimbing PKL/TA dilakukan
   *   dari menu Bimbingan.
   * - Role mahasiswa tidak dibuka — halaman ini adalah alat penetapan (set/bulk/
   *   impor) yang di backend dibatasi `MANAGER_ROLES`; mahasiswa cukup melihat
   *   pembimbingnya lewat menu Bimbingan.
   * Dosen/mahasiswa yang sekaligus memegang role admin/kaprodi/prodi tetap
   * melihat menu ini lewat role tersebut, karena `hasRole` mengevaluasi seluruh
   * daftar roles.
   */
  const canSetPembimbing = () => auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  const canTindakLanjutSp = () =>
    auth.hasRole(['admin', 'super_admin', 'kemahasiswaan', 'kaprodi', 'wadir1', 'wadir3', 'direktur']);
  const notGuest = () => !auth.hasRole(['guest']);
  const isMahasiswaOrMore = () => !isCalonMhs() && notGuest();

  return (
    <aside
      class={`fixed inset-y-0 left-0 z-40 w-64 bg-brand-800 border-r border-brand-900/60 text-secondary-100 min-h-screen flex flex-col shadow-2xl transition-all duration-300 ease-in-out md:relative md:translate-x-0 ${
        props.collapsed ? 'sidebar-collapsed' : ''
      } ${props.isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      onClick={() => {
        if (props.collapsed) props.onExpand?.();
      }}
    >
      {/* Brand Header */}
      <div class="h-16 flex items-center justify-between border-b border-brand-900/60 bg-brand-900 px-6 sidebar-brand-header">
        <div class="flex items-center gap-3">
          <img src={logoImg} alt="Logo" class="h-8 w-8 object-contain rounded-md" />
          <span class="text-caption font-bold text-white tracking-wider uppercase sidebar-brand-text">
            Politeknik Sorowako
          </span>
        </div>

        {/* Mobile Close Button */}
        <button
          onClick={() => props.onClose()}
          class="p-1 rounded-lg text-secondary-300 hover:bg-action-dark hover:text-white md:hidden focus:outline-none"
        >
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Nav Menu */}
      <nav class="flex-1 p-4 space-y-2 overflow-y-auto">
        <div class="px-3 mb-2 text-fine font-semibold text-secondary-300 uppercase tracking-widest sidebar-section-title">
          Menu Utama
        </div>

        {/* Dashboard Link */}
        <A
          href="/dashboard"
          onClick={() => props.onClose()}
          activeClass="text-action-ondark font-semibold border-l-2 border-action-ondark pl-2 bg-brand-800/40"
          inactiveClass="hover:bg-brand-800/60 hover:text-white"
          class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-all duration-150"
        >
          <svg
            class="w-5 h-5 text-accent-200/70 group-hover:text-white transition-colors"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
            />
          </svg>
          Dashboard
        </A>

        {/* Pengumuman Link */}
        <A
          href="/pengumuman"
          onClick={() => props.onClose()}
          activeClass="text-action-ondark font-semibold border-l-2 border-action-ondark pl-2 bg-brand-800/40"
          inactiveClass="hover:bg-brand-800/60 hover:text-white"
          class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-all duration-150"
        >
          <svg
            class="w-5 h-5 text-accent-200/70 group-hover:text-white transition-colors"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
            />
          </svg>
          Pengumuman
        </A>

        {/* PMB - Calon Mahasiswa Only */}
        <Show when={isCalonMhs()}>
          <div class="pt-2">
            <div class="px-3 mb-2 text-fine font-semibold text-secondary-300 uppercase tracking-widest sidebar-section-title">
              Admisi
            </div>
            <A
              href="/admisi/dashboard"
              onClick={() => props.onClose()}
              activeClass="text-action-ondark font-semibold border-l-2 border-action-ondark pl-2 bg-brand-800/40"
              inactiveClass="hover:bg-brand-800/60 hover:text-white"
              class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-all duration-150"
            >
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              Dashboard PMB
            </A>

            <button
              onClick={() => setIsAdmisiOpen(!isAdmisiOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Pendaftaran"
              aria-label="Pendaftaran"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9 12h6m-6 4h3m-3 3h.009M9 3.75H6.75a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 006.75 21.75h10.5a2.25 2.25 0 002.25-2.25V6a2.25 2.25 0 00-2.25-2.25H15M12.75 2.25H10.5a2.25 2.25 0 00-2.25 2.25v.75a.75.75 0 002.25.75h2.25a.75.75 0 002.25-.75V4.5A2.25 2.25 0 0010.5 2.25z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Pendaftaran</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isAdmisiOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isAdmisiOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <A
                  href="/admisi/biodata"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                  Biodata Saya
                </A>
                <A
                  href="/admisi/sesi"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  Sesi Admisi
                </A>
                <A
                  href="/admisi/pendaftaran/baru"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                    />
                  </svg>
                  Pendaftaran Baru
                </A>
              </div>
            </Show>
          </div>
        </Show>

        {/* Data Master - Admin Only */}
        <Show when={isAdmin()}>
          <div class="pt-2">
            <button
              onClick={() => setIsMasterOpen(!isMasterOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Data Master"
              aria-label="Data Master"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Data Master</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isMasterOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isMasterOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <A
                  href="/program-studi"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                    />
                  </svg>
                  Prodi
                </A>
                <A
                  href="/mahasiswa"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14zm-4 6v-7.5l4-2.222"
                    />
                  </svg>
                  Mahasiswa
                </A>
                <A
                  href="/dosen"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  Dosen
                </A>
                <A
                  href="/pengguna"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                  Pengguna
                </A>
                <A
                  href="/periode-akademik"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  Periode Akademik
                </A>
              </div>
            </Show>
          </div>
        </Show>

        {/* Persiapan Semester */}
        <Show when={isAdminMgmt() || isDosen() || isInstruktur() || isProdi() || auth.hasRole(['kaprodi'])}>
          <div class="pt-2">
            <button
              onClick={() => setIsPerencanaanOpen(!isPerencanaanOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Persiapan Semester"
              aria-label="Persiapan Semester"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Persiapan Semester</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isPerencanaanOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isPerencanaanOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <div class="px-3 pt-2 pb-1 text-fine font-bold text-action-ondark uppercase tracking-wider">
                    1. Kurikulum OBE
                  </div>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/visi-misi-prodi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                    Visi Misi Prodi
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/profil-lulusan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    Profil Lulusan
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/cpl"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    CPL
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/bahan-kajian"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.168.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.168.477-4.5 1.253"
                      />
                    </svg>
                    Bahan Kajian
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/cpmk"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    CPMK
                  </A>
                </Show>
                <Show when={isAdmin() || isDosen()}>
                  <A
                    href="/peta-obe"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    Peta OBE
                  </A>
                </Show>
                <Show when={isAdminMgmt() || isProdi() || isDosen() || auth.hasRole(['kaprodi', 'instruktur'])}>
                  <A
                    href="/penyusunan-kurikulum"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                      />
                    </svg>
                    Penyusunan Kurikulum
                  </A>
                </Show>

                <div class="px-3 pt-3 pb-1 text-fine font-bold text-action-ondark uppercase tracking-wider">
                  2. Mata Kuliah & Kurikulum
                </div>
                <Show when={isAdminMgmt() || isDosen() || isInstruktur() || isProdi() || auth.hasRole(['kaprodi'])}>
                  <A
                    href="/mata-kuliah-diampu"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                      />
                    </svg>
                    Mata Kuliah Diampu
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/mata-kuliah"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.168.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.168.477-4.5 1.253"
                      />
                    </svg>
                    Mata Kuliah
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/kurikulum"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                    Kurikulum
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/angkatan-kurikulum"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M13 10V3L4 14h7v7l9-11h-7z"
                      />
                    </svg>
                    Binding Angkatan
                  </A>
                </Show>

                <div class="px-3 pt-3 pb-1 text-fine font-bold text-action-ondark uppercase tracking-wider">3. RPS</div>
                <Show when={isAdminMgmt() || isDosen() || isInstruktur() || isProdi() || auth.hasRole(['kaprodi'])}>
                  <A
                    href="/rps"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.168.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.168.477-4.5 1.253"
                      />
                    </svg>
                    RPS & Evaluasi
                  </A>
                </Show>

                <Show when={isAdminMgmt() || isProdi() || auth.hasRole(['kaprodi'])}>
                  <div class="px-3 pt-3 pb-1 text-fine font-bold text-action-ondark uppercase tracking-wider">
                    4. Kelas
                  </div>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/kelas-kuliah"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
                      />
                    </svg>
                    Kelas Kuliah
                  </A>
                </Show>
                <Show when={isAdminMgmt() || isProdi() || auth.hasRole(['kaprodi'])}>
                  <A
                    href="/kelas-mahasiswa"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    Kelas Mahasiswa
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Registrasi Akademik */}
        <Show when={isMahasiswaOrMore()}>
          <div class="pt-2">
            <button
              onClick={() => setIsRegistrasiOpen(!isRegistrasiOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Registrasi Akademik"
              aria-label="Registrasi Akademik"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M11.35 3.836c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m-9.75 0h9.75"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Registrasi Akademik</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isRegistrasiOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isRegistrasiOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdmin() || isDosen() || isMahasiswa()}>
                  <A
                    href="/krs"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                    Kartu Rencana Studi
                  </A>
                </Show>
                <Show when={isAdmin() || isMahasiswa()}>
                  <A
                    href="/keuangan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Keuangan & SPP
                  </A>
                </Show>
                <Show when={isAdmin() || isKeuangan()}>
                  <A
                    href="/keuangan/rekening"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M3 10h18M5 6h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zm4 8h4"
                      />
                    </svg>
                    Rekening & Pembayaran
                  </A>
                </Show>
                <Show when={isAdmin() || isKeuangan()}>
                  <A
                    href="/keuangan/va-rekonsiliasi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 17v-6m3 6V7m3 10v-4M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z"
                      />
                    </svg>
                    VA & Rekonsiliasi
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Pelaksanaan Akademik */}
        <Show when={isMahasiswaOrMore()}>
          <div class="pt-2">
            <button
              onClick={() => setIsPelaksanaanOpen(!isPelaksanaanOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Pelaksanaan Akademik"
              aria-label="Pelaksanaan Akademik"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M4.26 10.147a60.438 60.438 0 00-.491 6.347A48.62 48.62 0 0112 20.904a48.62 48.62 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.636 50.636 0 00-2.658-.813A59.906 59.906 0 0112 3.493a59.903 59.903 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Pelaksanaan Akademik</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isPelaksanaanOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isPelaksanaanOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdmin() || isDosen() || isProdi() || isInstruktur()}>
                  <A
                    href="/jurnal-presensi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.168.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.168.477-4.5 1.253"
                      />
                    </svg>
                    Jurnal & Presensi
                  </A>
                </Show>
                <Show when={isAdmin() || isDosen() || isProdi() || isInstruktur()}>
                  <A
                    href="/presensi-apel"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.478 4.482 9.957 9 10.886V21h-2v2h6v-2h-2v-1.114a11.005 11.005 0 006-3.136"
                      />
                    </svg>
                    Presensi Apel
                  </A>
                </Show>

                <Show when={isAdmin() || isDosen() || isProdi() || isInstruktur()}>
                  <A
                    href="/input-nilai"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                    Input Nilai Kelas
                  </A>
                </Show>
                <Show when={isAdmin() || isDosen() || isMahasiswa() || isProdi() || isKemahasiswaan() || isWadir3()}>
                  <A
                    href="/bimbingan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
                      />
                    </svg>
                    Bimbingan Akademik
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isKemahasiswaan() || isWadir3()}>
                  <A
                    href="/monitoring-bimbingan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 002 2h2a2 2 0 002-2z"
                      />
                    </svg>
                    Monitoring Bimbingan
                  </A>
                </Show>
                <Show when={canSetPembimbing()}>
                  <A
                    href="/penetapan-pembimbing"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                      />
                    </svg>
                    Penetapan Pembimbing
                  </A>
                </Show>
                <Show when={isMahasiswaOrMore()}>
                  <A
                    href="/aktivitas-mbkm"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                      />
                    </svg>
                    Aktivitas MBKM
                  </A>
                </Show>
                <Show when={isMahasiswaOrMore()}>
                  <A
                    href="/tugas-akhir"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                      />
                    </svg>
                    Tugas Akhir
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Evaluasi & Kelulusan */}
        <Show when={isMahasiswaOrMore()}>
          <div class="pt-2">
            <button
              onClick={() => setIsEvaluasiOpen(!isEvaluasiOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Evaluasi & Kelulusan"
              aria-label="Evaluasi & Kelulusan"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.746 3.746 0 01-1.043-3.296A3.746 3.746 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.746 3.746 0 0121 12z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Evaluasi & Kelulusan</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isEvaluasiOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isEvaluasiOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show
                  when={
                    isAdmin() ||
                    isDosen() ||
                    isMahasiswa() ||
                    isProdi() ||
                    isSuperAdmin() ||
                    auth.hasRole(['kaprodi']) ||
                    isKemahasiswaan() ||
                    isWadir3()
                  }
                >
                  <A
                    href="/khs"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 002 2h2a2 2 0 002-2z"
                      />
                    </svg>
                    Hasil Studi & KHS
                  </A>
                </Show>
                <Show when={isAdmin() || isDosen() || isMahasiswa() || isProdi()}>
                  <A
                    href="/yudisium"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
                      />
                    </svg>
                    Evaluasi Yudisium
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Ujian Online CBT */}
        <Show
          when={isAdmin() || isDosen() || isProdi() || isSuperAdmin() || auth.hasRole(['kaprodi']) || isMahasiswa()}
        >
          <div class="pt-2">
            <button
              type="button"
              onClick={() => setIsCbtOpen(!isCbtOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Ujian Online CBT"
              aria-label="Ujian Online CBT"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Ujian Online CBT</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isCbtOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isCbtOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show
                  when={
                    isAdmin() ||
                    isDosen() ||
                    isProdi() ||
                    isSuperAdmin() ||
                    auth.hasRole(['kaprodi']) ||
                    auth.hasRole(['instruktur', 'plp'])
                  }
                >
                  <A
                    href="/cbt/manage"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    Pengelolaan & Pengawas
                  </A>
                </Show>

                <A
                  href="/cbt/mahasiswa"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  Jadwal & Riwayat Ujian
                </A>

                <A
                  href="/cbt"
                  target="_blank"
                  end={true}
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                    />
                  </svg>
                  Portal Ujian Peserta
                </A>
              </div>
            </Show>
          </div>
        </Show>

        {/* Laporan */}
        <Show when={isAdmin() || isDosen() || isProdi() || isInstruktur()}>
          <div class="pt-2">
            <button
              onClick={() => setIsLaporanOpen(!isLaporanOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Laporan"
              aria-label="Laporan"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Laporan</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isLaporanOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isLaporanOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdminMgmt() || isProdi() || auth.hasRole(['kaprodi']) || isKemahasiswaan() || isWadir3()}>
                  <A
                    href="/ketidakhadiran-kompensasi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                      />
                    </svg>
                    Ketidakhadiran & Kompensasi
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen() || isKemahasiswaan() || isWadir3() || isWadir1()}>
                  <A
                    href="/laporan/ipk"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                      />
                    </svg>
                    Laporan IP & IPK
                  </A>
                </Show>
                <Show when={isPimpinanAkademik()}>
                  <A
                    href="/laporan/nilai-semester"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M3 10h18M3 14h18M6 18h12M6 6h12"
                      />
                    </svg>
                    Rekap Nilai Semester
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/laporan/rekap-nilai"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                    Rekap Nilai
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/laporan/presensi-kelas"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Presensi Kelas
                  </A>
                </Show>
                <Show when={isPimpinanAkademik() || isDosen() || isInstruktur()}>
                  <A
                    href="/laporan/peringatan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                    Peringatan
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/laporan/obe"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                      />
                    </svg>
                    Laporan OBE
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/obe/bobot-penilaian"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"
                      />
                    </svg>
                    Bobot Penilaian OBE
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/obe/evaluasi-kurikulum"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                      />
                    </svg>
                    Evaluasi Kurikulum
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/laporan/mahasiswa-baru"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    ADMISI
                  </A>
                </Show>
                <Show when={isAdmin() || isInstruktur() || isDosen()}>
                  <A
                    href="/kompensasi-manual"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                    Kompensasi Manual
                  </A>
                </Show>
                <Show when={isAdmin() || isDosen() || isProdi()}>
                  <A
                    href="/apel/monitor"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                      />
                    </svg>
                    Monitor Apel
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/laporan/akademik"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                      />
                    </svg>
                    Akademik
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen() || isInstruktur()}>
                  <A
                    href="/laporan/bkd"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                      />
                    </svg>
                    BKD / Beban Dosen
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/laporan/krs"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    KRS
                  </A>
                </Show>
                <Show when={isAdmin() || isKeuangan()}>
                  <A
                    href="/laporan/keuangan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Keuangan
                  </A>
                  <A
                    href="/laporan/aliran-kas"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z"
                      />
                    </svg>
                    Aliran Kas
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi() || isDosen()}>
                  <A
                    href="/laporan/yudisium"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
                      />
                    </svg>
                    Yudisium
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/laporan/mahasiswa-keluar"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                      />
                    </svg>
                    Mahasiswa Keluar
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
        {/* Layanan Mahasiswa */}
        <Show when={isMahasiswaOrMore()}>
          <div class="pt-2">
            <button
              onClick={() => setIsLayananOpen(!isLayananOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Layanan Mahasiswa"
              aria-label="Layanan Mahasiswa"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M12 21a9 9 0 100-18 9 9 0 000 18zm0-6a3 3 0 100-6 3 3 0 000 6z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Layanan Mahasiswa</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isLayananOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isLayananOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show
                  when={isAdmin() || isDosen() || isMahasiswa() || isInstruktur() || isKemahasiswaan() || isWadir3()}
                >
                  <A
                    href="/pelanggaran"
                    end={true}
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                    Kedisiplinan
                  </A>
                </Show>
                <Show when={canTindakLanjutSp()}>
                  <A
                    href="/pelanggaran/tindak-lanjut"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    Tindak Lanjut SP
                  </A>
                </Show>
                <Show when={isMahasiswa()}>
                  <A
                    href="/skpi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    SKPI Mahasiswa
                  </A>
                </Show>
                <Show
                  when={
                    isSuperAdmin() ||
                    isAdmin() ||
                    isProdi() ||
                    isDosen() ||
                    auth.hasRole(['kaprodi']) ||
                    isKemahasiswaan() ||
                    isWadir3()
                  }
                >
                  <A
                    href="/skpi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                      />
                    </svg>
                    SKPI
                  </A>
                </Show>
                <Show when={isMahasiswa()}>
                  <A
                    href="/pengajuan-cuti"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                    Pengajuan Cuti
                  </A>
                </Show>
                <Show when={isMahasiswa()}>
                  <A
                    href="/presensi-saya"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Presensi & Pengajuan Izin/Sakit
                  </A>
                </Show>
                <Show when={isMahasiswa()}>
                  <A
                    href="/kompensasi-saya"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Detail Kompensasi
                  </A>
                </Show>
                <Show when={!auth.hasRole(['mahasiswa', 'guest'])}>
                  <A
                    href="/manajemen-cuti"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Manajemen Cuti
                  </A>
                </Show>
                <Show when={isAdmin() || isProdi()}>
                  <A
                    href="/penonaktifan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
                      />
                    </svg>
                    Penonaktifan Mahasiswa
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* PMB Admin - Admin Only */}
        <Show when={isAdmin()}>
          <div class="pt-2">
            <button
              onClick={() => setIsAdmisiOpen(!isAdmisiOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Admisi"
              aria-label="Admisi"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M19 13.5v-1.5a3.75 3.75 0 00-3.75-3.75h-1.5a1.5 1.5 0 01-1.5-1.5v-1.5a3.75 3.75 0 00-7.5 0v1.5c0 .552.448 1 1 1H6.75a3.75 3.75 0 00-3.75 3.75v1.5A11.25 11.25 0 006 19.5m12-6v6m3-3h-6"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Admisi</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isAdmisiOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isAdmisiOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen"
                    end={true}
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2z"
                      />
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
                      />
                    </svg>
                    Dashboard PMB
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/sesi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                      />
                    </svg>
                    Manajemen Sesi
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/verifikasi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Verifikasi Dokumen
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/penilaian"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                    Penilaian
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/jadwal"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                      />
                    </svg>
                    Jadwal Ujian
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/import-ujian"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                      />
                    </svg>
                    Import Peserta Ujian
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/seleksi-massal"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    Seleksi Massal
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/daftar-ulang"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                      />
                    </svg>
                    Daftar Ulang & NIM
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/va-banks"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                      />
                    </svg>
                    Bank VA
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/pengumuman"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                      />
                    </svg>
                    Pengumuman
                  </A>
                </Show>
                <Show when={isAdmin()}>
                  <A
                    href="/admisi/manajemen/laporan"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                      />
                    </svg>
                    Laporan PMB
                  </A>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        {/* Konfigurasi */}
        <Show when={notGuest()}>
          <div class="pt-2">
            <button
              onClick={() => setIsKonfigurasiOpen(!isKonfigurasiOpen())}
              class="w-full flex items-center justify-between px-3 py-2 text-fine font-semibold text-secondary-300 hover:text-action-ondark uppercase tracking-widest focus:outline-none"
              title="Konfigurasi"
              aria-label="Konfigurasi"
            >
              <span class="flex min-w-0 items-center gap-2">
                <svg
                  class="sidebar-section-icon hidden w-5 h-5 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 010.255.963c-.008.378.137.75.43.992l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.397-1.11-.94l-.213-1.28c-.062-.375-.312-.687-.644-.87a6.52 6.52 0 01-.22-.128c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.281zM15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
                <span class="sidebar-section-label truncate">Konfigurasi</span>
              </span>
              <svg
                class={`sidebar-section-chevron w-3.5 h-3.5 transition-transform duration-200 ${isKonfigurasiOpen() ? 'transform rotate-90' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>

            <Show when={isKonfigurasiOpen()}>
              <div class="mt-1 space-y-1 pl-2 border-l border-brand-950/60 ml-3 sidebar-submenu">
                <Show when={isAdminMgmt()}>
                  <A
                    href="/pengguna"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857m0 0a5.002 5.002 0 00-9.288 0M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                      />
                    </svg>
                    Manajemen User
                  </A>
                </Show>
                <Show when={isAdminMgmt()}>
                  <A
                    href="/konfigurasi/akses-role"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                      />
                    </svg>
                    Akses Role Group
                  </A>
                </Show>
                <Show when={isAdminMgmt()}>
                  <A
                    href="/konfigurasi/scope-prodi"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                      />
                    </svg>
                    Scope Program Studi
                  </A>
                </Show>
                <Show when={isAdminMgmt()}>
                  <A
                    href="/konfigurasi/parameter"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                    </svg>
                    Parameter Sistem
                  </A>
                </Show>
                <Show when={isAdminMgmt() || isDosen()}>
                  <A
                    href="/pddikti"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M13 10V3L4 14h7v7l9-11h-7z"
                      />
                    </svg>
                    Sinkronisasi PDDIKTI
                  </A>
                </Show>
                <Show when={isAdminMgmt()}>
                  <A
                    href="/audit-log"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.478 4.482 9.957 9 10.886V21h-2v2h6v-2h-2v-1.114a11.005 11.005 0 006-3.136"
                      />
                    </svg>
                    Audit Log Aktivitas
                  </A>
                </Show>
                <Show when={publicSettings.loading ? true : (publicSettings()?.featureFeedbackEnabled ?? true)}>
                  <A
                    href="/evaluasi-sistem"
                    onClick={() => props.onClose()}
                    activeClass="text-action-ondark font-semibold"
                    inactiveClass="hover:text-white text-secondary-200"
                    class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                  >
                    <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z"
                      />
                    </svg>
                    Usulan & Evaluasi Sistem
                  </A>
                </Show>
                <A
                  href="/konfigurasi/about"
                  onClick={() => props.onClose()}
                  activeClass="text-action-ondark font-semibold"
                  inactiveClass="hover:text-white text-secondary-200"
                  class="flex items-center gap-3 px-3 py-2 rounded-lg text-table transition-colors duration-150"
                >
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  About & Versioning
                </A>
              </div>
            </Show>
          </div>
        </Show>
      </nav>

      {/* Footer / User Profile Summary & Action Links */}
      <div class="p-4 border-t border-brand-950/60 bg-brand-950 flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <Show
            when={auth.user()?.avatar}
            fallback={
              <div class="h-9 w-9 rounded-full bg-action border border-action flex items-center justify-center font-bold text-white uppercase text-sm">
                {auth.user()?.nama?.[0] || auth.user()?.email?.[0] || 'U'}
              </div>
            }
          >
            <img
              src={auth.user()?.avatar}
              alt="Foto Profil"
              class="h-9 w-9 rounded-full object-cover border border-brand-800"
            />
          </Show>
          <div class="flex-1 overflow-hidden sidebar-footer-text">
            <div class="text-table font-semibold text-white truncate">{auth.user()?.nama || auth.user()?.email}</div>
            <div class="text-xs text-accent-200/50 capitalize">{auth.user()?.role}</div>
          </div>
        </div>

        <div class="text-center text-fine text-brand-300 pt-1 sidebar-footer-text">
          SIMAK v{versionInfo()?.version || '1.0.0'}
          <Show when={import.meta.env.VITE_APP_MODE === 'development' || versionInfo()?.environment === 'development'}>
            <span class="ml-1 text-amber-400/70 font-semibold">• DEV</span>
          </Show>
        </div>

        <Show
          when={
            typeof window !== 'undefined' &&
            !pwaInstalled() &&
            (pwaInstallable() || isIosDevice() || supportsManualGuide())
          }
        >
          <div class="pt-2 sidebar-footer-actions">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('trigger-pwa-install'))}
              class="w-full flex items-center justify-center gap-1.5 py-1.5 bg-sky-950/40 hover:bg-sky-900/60 text-sky-300 hover:text-sky-200 rounded border border-sky-800/40 transition-all text-xs font-medium"
              title={props.collapsed ? 'Pasang Aplikasi' : undefined}
            >
              <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              <span class="sidebar-footer-text">Pasang Aplikasi</span>
            </button>
          </div>
        </Show>

        <div class="flex gap-2 text-xs border-t border-brand-950/60 pt-2.5 sidebar-footer-actions">
          <A
            href="/profil"
            onClick={() => props.onClose()}
            activeClass="bg-brand-800 text-white font-medium"
            class="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-brand-900 hover:bg-brand-800/80 text-accent-100 rounded border border-brand-950/60 transition-colors"
            title={props.collapsed ? 'Profil' : undefined}
          >
            <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
              />
            </svg>
            <span class="sidebar-footer-text">Profil</span>
          </A>
          <button
            onClick={auth.logout}
            class="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-rose-950/20 hover:bg-rose-950/40 text-rose-400 hover:text-rose-300 rounded border border-rose-950/40 transition-colors"
            title={props.collapsed ? 'Logout' : undefined}
          >
            <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
              />
            </svg>
            <span class="sidebar-footer-text">Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
