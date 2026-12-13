import { useNavigate } from '@solidjs/router';
import { createResource, createSignal, onMount, Show } from 'solid-js';
import { Button } from '../../components/ui/Button';
import { TurnstileWidget } from '../../components/ui/TurnstileWidget';
import { useAuth } from '../../contexts/AuthContext';
import { API_URL } from '../../utils/api';
import { collectCbtClientInfo } from '../../utils/cbt-client-info';
import { nudgeCbtClientUpdate } from '../../utils/cbt-client-update';
import { getOrCreateCbtDeviceId } from '../../utils/cbt-device';
import { isStandaloneDisplayMode } from '../../utils/cbt-fullscreen';
import {
  formatCbtKioskSummary,
  meetsCbtKioskMinVersion,
  readCbtKioskSnapshot,
  requestCbtKioskStart,
} from '../../utils/cbt-kiosk';
import { DEFAULT_EMAIL_DOMAIN } from '../../utils/email';

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

export default function CbtPortalLogin() {
  const navigate = useNavigate();
  const auth = useAuth();

  // Mode Login: 'simak' (Civitas Kampus) atau 'guest' (Tamu / Seleksi / PMB / Rekrutmen)
  const [loginMode, setLoginMode] = createSignal<'simak' | 'guest'>('simak');

  // Input States
  const [simakIdentifier, setSimakIdentifier] = createSignal('');
  const [simakPassword, setSimakPassword] = createSignal('');
  const [nomorPeserta, setNomorPeserta] = createSignal('');
  const [accessPin, setAccessPin] = createSignal('');
  const [tokenRuang, setTokenRuang] = createSignal('');

  const [isLoading, setIsLoading] = createSignal(false);
  const [isGoogleLoading, setIsGoogleLoading] = createSignal(false);
  const [errorMessage, setErrorMessage] = createSignal('');

  // Turnstile portal CBT (opsional, diaktifkan admin lewat Pengaturan Global).
  const [turnstileStatus] = createResource(async () => {
    try {
      const res = await fetch(`${API_URL}/cbt/portal/turnstile-status`);
      if (!res.ok) return { enabled: false, configured: false };
      return (await res.json()) as { enabled: boolean; configured: boolean };
    } catch {
      return { enabled: false, configured: false };
    }
  });
  const [turnstileToken, setTurnstileToken] = createSignal('');
  const [turnstileReset, setTurnstileReset] = createSignal(0);
  const turnstileRequired = () => turnstileStatus()?.enabled === true;
  const turnstileMisconfigured = () =>
    turnstileRequired() && (!TURNSTILE_SITE_KEY || turnstileStatus()?.configured === false);
  const resetTurnstile = () => {
    setTurnstileToken('');
    setTurnstileReset((c) => c + 1);
  };

  // Konfigurasi aplikasi kiosk (publik). Di browser biasa resource ini tidak
  // mengubah apa pun; web /cbt tetap berjalan seperti sebelumnya.
  const [mobileConfig] = createResource(async () => {
    try {
      const res = await fetch(`${API_URL}/cbt/portal/mobile-config`);
      if (!res.ok) return null;
      return (await res.json()) as {
        kiosk: { enabled: boolean; minAppVersion: string; forceUpdate: boolean };
        webAccess: boolean;
      };
    } catch {
      return null;
    }
  });

  const kioskSnapshot = readCbtKioskSnapshot();
  const kioskSummary = formatCbtKioskSummary(kioskSnapshot);
  const forceUpdateRequired = () => {
    const cfg = mobileConfig();
    if (!cfg || !kioskSnapshot.isKiosk || !cfg.kiosk.enabled || !cfg.kiosk.forceUpdate) return false;
    return !meetsCbtKioskMinVersion(kioskSnapshot.appVersion, cfg.kiosk.minAppVersion);
  };

  onMount(() => {
    nudgeCbtClientUpdate();
    if (kioskSnapshot.isKiosk) {
      void requestCbtKioskStart();
    }
    // Bersihkan sesi ujian lama di sessionStorage saat masuk ke halaman login
    sessionStorage.removeItem('cbt_session_token');
    sessionStorage.removeItem('cbt_attempt_id');
  });

  // Handler Login SSO Google Workspace Politeknik Sorowako
  const handleGoogleSso = async () => {
    setIsGoogleLoading(true);
    setErrorMessage('');

    try {
      const res = await fetch(`${API_URL}/auth/google/url?state=cbt`);
      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-JSON response
      }

      if (!res.ok || !data?.url) {
        throw new Error(
          (data?.error as string) || `Gagal memulai otorisasi Google SSO (${res.status} ${res.statusText}).`,
        );
      }
      // Redirect ke Google Accounts OAuth2
      window.location.href = data.url as string;
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kendala saat menghubungi Google SSO.');
      setIsGoogleLoading(false);
    }
  };

  // Handler Submit Form Login
  const handleLogin = async (e: Event) => {
    e.preventDefault();
    setErrorMessage('');

    const token = tokenRuang().trim().toUpperCase();
    if (!token) {
      setErrorMessage('Token ruang ujian wajib diisi.');
      return;
    }

    if (turnstileMisconfigured()) {
      setErrorMessage('Verifikasi keamanan belum dikonfigurasi oleh admin. Hubungi pengawas ruang.');
      return;
    }
    if (turnstileRequired() && !turnstileToken()) {
      setErrorMessage('Selesaikan verifikasi keamanan terlebih dahulu.');
      return;
    }

    setIsLoading(true);

    try {
      const deviceId = getOrCreateCbtDeviceId();
      const payload: Record<string, unknown> = {
        tokenRuang: token,
        deviceFingerprint: deviceId,
        clientInfo: collectCbtClientInfo(),
      };
      if (turnstileRequired()) {
        payload.turnstileToken = turnstileToken();
      }

      const currentUser = auth.user();
      if (currentUser) {
        // Pengguna sudah login ke SIMAK (via Google SSO atau login SIMAK reguler)
        payload.simakUserId = currentUser.id;
        payload.identifier = currentUser.email;
      } else if (loginMode() === 'simak') {
        if (!simakIdentifier().trim() || !simakPassword().trim()) {
          setErrorMessage('Username/NIM dan Password SIMAK wajib diisi.');
          setIsLoading(false);
          return;
        }
        payload.identifier = simakIdentifier().trim();
        payload.passwordOrPin = simakPassword().trim();
      } else {
        if (!nomorPeserta().trim() || !accessPin().trim()) {
          setErrorMessage('Nomor Peserta dan PIN Akses wajib diisi.');
          setIsLoading(false);
          return;
        }
        payload.nomorPeserta = nomorPeserta().trim();
        payload.accessPin = accessPin().trim();
      }

      const res = await fetch(`${API_URL}/cbt/portal/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-device-id': deviceId,
        },
        body: JSON.stringify(payload),
      });

      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // non-JSON response
      }

      if (!res.ok) {
        throw new Error(
          (data?.error as string) ||
            (data?.message as string) ||
            `Gagal masuk ke ruang ujian (${res.status} ${res.statusText}).`,
        );
      }

      // Simpan data sesi ke sessionStorage
      sessionStorage.setItem('cbt_session_data', JSON.stringify(data));
      sessionStorage.setItem('cbt_session_token', data?.sessionToken as string);

      // Arahkan ke ruang ujian
      navigate('/cbt/exam');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
      // Token Turnstile sekali pakai: minta verifikasi ulang setelah gagal login.
      resetTurnstile();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div class="min-h-dvh flex items-center justify-center bg-parchment dark:bg-secondary-950 px-4 py-12 transition-colors">
      <div class="w-full max-w-md bg-pearl dark:bg-secondary-900 rounded-3xl shadow-xl border border-secondary-200/80 dark:border-secondary-800 p-8">
        <Show when={forceUpdateRequired()}>
          <div class="text-center">
            <div class="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 mb-4">
              <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                />
              </svg>
            </div>
            <h1 class="text-title-2 font-bold text-secondary-900 dark:text-secondary-100 tracking-tight">
              Perbarui Aplikasi Kiosk
            </h1>
            <p class="text-body text-secondary-600 dark:text-secondary-400 mt-2">
              Ujian ini memerlukan versi aplikasi kiosk minimal{' '}
              <span class="font-semibold">{mobileConfig()?.kiosk.minAppVersion}</span>. Versi perangkat Anda:{' '}
              <span class="font-semibold">{kioskSnapshot.appVersion ?? 'tidak diketahui'}</span>.
            </p>
            <p class="text-caption text-secondary-500 dark:text-secondary-400 mt-4">
              Silakan perbarui melalui Play Store / App Store, lalu buka kembali aplikasi. Jika terkendala, hubungi
              pengawas ruang.
            </p>
          </div>
        </Show>
        <Show when={!forceUpdateRequired()}>
          {/* Header Logo & Title */}
          <div class="text-center mb-6">
            <div class="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-action/10 text-action mb-4">
              <svg class="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                />
              </svg>
            </div>
            <h1 class="text-title-2 font-bold text-secondary-900 dark:text-secondary-100 tracking-tight">SIMAK CBT</h1>
            <p class="text-caption text-secondary-500 dark:text-secondary-400 mt-1">
              Portal Ujian Online Terpadu Politeknik Sorowako
            </p>
            <Show when={kioskSummary}>
              <div class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-action/10 px-3 py-1 text-[11px] font-semibold text-action">
                <span class="w-1.5 h-1.5 rounded-full bg-action" />
                {kioskSummary}
              </div>
            </Show>
          </div>

          {/* Tab Switcher: Akun SIMAK vs Peserta Tamu */}
          <Show when={!auth.user()}>
            <div class="flex p-1 rounded-2xl bg-secondary-100 dark:bg-secondary-800 mb-6">
              <button
                type="button"
                onClick={() => setLoginMode('simak')}
                class={`flex-1 py-2 text-caption font-semibold rounded-xl transition-all ${
                  loginMode() === 'simak'
                    ? 'bg-white dark:bg-secondary-700 text-action dark:text-white shadow-sm'
                    : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                }`}
              >
                Akun SIMAK / Mahasiswa
              </button>
              <button
                type="button"
                onClick={() => setLoginMode('guest')}
                class={`flex-1 py-2 text-caption font-semibold rounded-xl transition-all ${
                  loginMode() === 'guest'
                    ? 'bg-white dark:bg-secondary-700 text-action dark:text-white shadow-sm'
                    : 'text-secondary-600 dark:text-secondary-400 hover:text-secondary-900'
                }`}
              >
                Peserta Seleksi / Tamu
              </button>
            </div>
          </Show>

          {/* Error Alert */}
          <Show when={errorMessage()}>
            <div class="mb-6 p-4 rounded-2xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-caption font-medium flex items-start gap-3">
              <svg class="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>{errorMessage()}</span>
            </div>
          </Show>

          {/* Kartu Status Jika Pengguna Sudah Login di SIMAK */}
          <Show when={auth.user()}>
            {(user) => (
              <div class="mb-6 p-4 rounded-2xl bg-action/5 border border-action/20 flex items-center gap-3">
                <div class="w-10 h-10 rounded-full bg-action/20 text-action flex items-center justify-center font-bold">
                  {user().nama.charAt(0)}
                </div>
                <div class="flex-1 min-w-0">
                  <p class="text-caption font-semibold text-secondary-900 dark:text-secondary-100 truncate">
                    {user().nama}
                  </p>
                  <p class="text-caption text-secondary-500 truncate">{user().email}</p>
                </div>
                <span class="px-2 py-0.5 rounded-md bg-action/10 text-action text-caption font-medium uppercase">
                  {user().role}
                </span>
              </div>
            )}
          </Show>

          {/* Opsi SSO Google Workspace (Hanya untuk Mode Akun SIMAK & belum login) */}
          <Show when={!auth.user() && loginMode() === 'simak'}>
            <div class="mb-6">
              <button
                type="button"
                disabled={isGoogleLoading()}
                onClick={handleGoogleSso}
                class="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-2xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 hover:bg-secondary-50 dark:hover:bg-secondary-750 transition text-body font-semibold text-secondary-800 dark:text-secondary-100 active:scale-98 shadow-sm"
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>{isGoogleLoading() ? 'Menghubungi Google...' : 'Masuk dengan Google Workspace'}</span>
              </button>
              <p class="text-caption text-secondary-400 dark:text-secondary-500 text-center mt-1.5">
                Khusus akun @politekniksorowako.ac.id
              </p>
              <Show when={isStandaloneDisplayMode()}>
                <p class="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                  Mode aplikasi terdeteksi. Jika tombol Google tidak menyelesaikan login, gunakan NIM/Username + kata
                  sandi SIMAK atau PIN peserta di bawah ini.
                </p>
              </Show>

              <div class="relative my-6 text-center">
                <div class="absolute inset-0 flex items-center">
                  <div class="w-full border-t border-secondary-200 dark:border-secondary-800" />
                </div>
                <span class="relative bg-pearl dark:bg-secondary-900 px-3 text-caption text-secondary-500">
                  atau gunakan Username & Password SIMAK
                </span>
              </div>
            </div>
          </Show>

          {/* Form Input Sesuai Mode */}
          <form onSubmit={handleLogin} class="flex flex-col gap-4">
            <Show when={!auth.user()}>
              {/* Field untuk Akun SIMAK */}
              <Show when={loginMode() === 'simak'}>
                <div>
                  <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    NIM / Email / Username SIMAK
                  </label>
                  <input
                    type="text"
                    required
                    autofocus
                    autocomplete="username"
                    autocapitalize="none"
                    autocorrect="off"
                    spellcheck={false}
                    value={simakIdentifier()}
                    onInput={(e) => setSimakIdentifier(e.currentTarget.value)}
                    placeholder={`Contoh: 2101001, username, atau nama@${DEFAULT_EMAIL_DOMAIN}`}
                    class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
                  />
                  <p class="text-[11px] text-secondary-400 dark:text-secondary-400 mt-1 px-1">
                    Cukup ketik username jika menggunakan email @{DEFAULT_EMAIL_DOMAIN}, atau gunakan NIM / email
                    lengkap.
                  </p>
                </div>

                <div>
                  <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    Password Akun SIMAK
                  </label>
                  <input
                    type="password"
                    required
                    autocomplete="current-password"
                    value={simakPassword()}
                    onInput={(e) => setSimakPassword(e.currentTarget.value)}
                    placeholder="Masukkan kata sandi SIMAK Anda"
                    class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
                  />
                </div>
              </Show>

              {/* Field untuk Peserta Tamu / Seleksi / PMB */}
              <Show when={loginMode() === 'guest'}>
                <div>
                  <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    Nomor Peserta (No. PMB / ID Rekrutmen / Pelatihan)
                  </label>
                  <input
                    type="text"
                    required
                    autofocus
                    autocomplete="off"
                    autocapitalize="characters"
                    autocorrect="off"
                    spellcheck={false}
                    value={nomorPeserta()}
                    onInput={(e) => setNomorPeserta(e.currentTarget.value)}
                    placeholder="Contoh: REG-2025-001 atau CAND-8812"
                    class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
                  />
                </div>

                <div>
                  <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    PIN Akses Ujian
                  </label>
                  <input
                    type="password"
                    required
                    autocomplete="off"
                    autocapitalize="characters"
                    autocorrect="off"
                    spellcheck={false}
                    inputmode="text"
                    value={accessPin()}
                    onInput={(e) => setAccessPin(e.currentTarget.value)}
                    placeholder="PIN akses yang diberikan panitia"
                    class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
                  />
                </div>
              </Show>
            </Show>

            {/* Token Ruang Ujian (Selalu Wajib untuk Semua Skenario) */}
            <div>
              <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                Token Ruang Ujian
              </label>
              <input
                type="text"
                required
                maxLength={10}
                autocomplete="off"
                autocapitalize="characters"
                autocorrect="off"
                spellcheck={false}
                autofocus
                enterkeyhint="go"
                value={tokenRuang()}
                onInput={(e) => setTokenRuang(e.currentTarget.value.toUpperCase())}
                placeholder="Diberikan oleh Pengawas Ruang"
                class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body font-mono uppercase tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
              />
            </div>

            <Show when={turnstileRequired()}>
              <div class="mt-4">
                <Show
                  when={!turnstileMisconfigured()}
                  fallback={
                    <p class="text-caption text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                      Turnstile aktif, tetapi kunci situs/rahasia belum dikonfigurasi. Hubungi admin sebelum mencoba
                      masuk.
                    </p>
                  }
                >
                  <div class="flex justify-center">
                    <TurnstileWidget
                      siteKey={TURNSTILE_SITE_KEY}
                      theme="auto"
                      onVerify={setTurnstileToken}
                      onExpire={() => setTurnstileToken('')}
                      onError={() => setTurnstileToken('')}
                      resetCounter={turnstileReset()}
                    />
                  </div>
                </Show>
              </div>
            </Show>

            <div class="mt-4">
              <Button
                type="submit"
                variant="primary"
                disabled={isLoading() || turnstileMisconfigured()}
                class="w-full py-3.5 rounded-full font-semibold text-body"
              >
                {isLoading() ? 'Memvalidasi Peserta...' : 'Masuk ke Ruang Ujian'}
              </Button>
            </div>
          </form>

          {/* Petunjuk Ringkas */}
          <div class="mt-8 pt-6 border-t border-secondary-200 dark:border-secondary-800 text-caption text-secondary-500 dark:text-secondary-400 flex flex-col gap-1.5 text-center">
            <p>Pastikan peramban mengizinkan mode Fullscreen.</p>
            <p>Dilarang beralih tab atau membuka aplikasi lain selama ujian berlangsung.</p>
          </div>
        </Show>
      </div>
    </div>
  );
}
