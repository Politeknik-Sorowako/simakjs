import { A, useNavigate, useSearchParams } from '@solidjs/router';
import { createEffect, createSignal, onMount, Show } from 'solid-js';
import { z } from 'zod';
import logoImg from '../assets/logo.png';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useToast } from '../contexts/ToastContext';
import { authController } from '../controllers/authController';

const passwordSchema = z
  .object({
    password: z.string().min(8, { message: 'Password minimal harus 8 karakter' }),
    confirmPassword: z.string().min(8, { message: 'Konfirmasi password minimal harus 8 karakter' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi password tidak cocok',
    path: ['confirmPassword'],
  });

export default function SetPassword() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [token, setToken] = createSignal('');
  const [verifyingToken, setVerifyingToken] = createSignal(true);
  const [tokenValid, setTokenValid] = createSignal(false);
  const [errorMessage, setErrorMessage] = createSignal('');
  const [userData, setUserData] = createSignal<{
    userId: number;
    email: string;
    nama: string;
    role: string;
  } | null>(null);

  // Form signals
  const [password, setPassword] = createSignal('');
  const [confirmPassword, setConfirmPassword] = createSignal('');
  const [showPassword, setShowPassword] = createSignal(false);
  const [showConfirmPassword, setShowConfirmPassword] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [success, setSuccess] = createSignal(false);

  onMount(() => {
    const t = searchParams.token;
    if (t) {
      setToken(t);
      verifyToken(t);
    } else {
      setVerifyingToken(false);
      setTokenValid(false);
      setErrorMessage('Tautan undangan tidak memiliki token yang valid.');
    }
  });

  const verifyToken = async (rawToken: string) => {
    setVerifyingToken(true);
    setErrorMessage('');
    try {
      const res = await authController.verifyInvitation(rawToken);
      if (res.valid && res.user) {
        setTokenValid(true);
        setUserData(res.user);
      } else {
        setTokenValid(false);
        setErrorMessage('Tautan undangan tidak valid atau kedaluwarsa.');
      }
    } catch (err: unknown) {
      setTokenValid(false);
      setErrorMessage(err instanceof Error ? err.message : 'Tautan undangan tidak valid atau telah kedaluwarsa.');
    } finally {
      setVerifyingToken(false);
    }
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMessage('');

    const parsed = passwordSchema.safeParse({
      password: password(),
      confirmPassword: confirmPassword(),
    });

    if (!parsed.success) {
      const msg = parsed.error.issues?.[0]?.message || 'Input password tidak valid.';
      setErrorMessage(msg);
      toast.showToast(msg, 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authController.acceptInvitation(token(), password());
      setSuccess(true);
      toast.showToast(res.message || 'Akun berhasil diaktifkan!', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menetapkan password dan mengaktifkan akun.';
      setErrorMessage(msg);
      toast.showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div class="min-h-screen bg-[#f5f5f7] dark:bg-[#000000] flex flex-col justify-center py-12 sm:px-6 lg:px-8 selection:bg-action/20">
      <div class="sm:mx-auto sm:w-full sm:max-w-md">
        <div class="flex justify-center">
          <div class="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-white dark:bg-secondary-900 shadow-sm border border-secondary-200/60 dark:border-secondary-800 p-2">
            <img src={logoImg} alt="SIMAK Logo" class="w-12 h-12 object-contain" />
          </div>
        </div>
        <h1 class="mt-5 text-center text-2xl font-bold tracking-tight text-[#1d1d1f] dark:text-white">
          Aktivasi Akun & Password
        </h1>
        <p class="mt-1.5 text-center text-sm text-secondary-500 dark:text-secondary-400">
          Sistem Informasi Akademik Politeknik Sorowako
        </p>
      </div>

      <div class="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div class="bg-white/80 dark:bg-secondary-900/80 backdrop-blur-xl py-8 px-6 shadow-xl shadow-secondary-200/40 dark:shadow-none sm:rounded-3xl sm:px-10 border border-secondary-200/60 dark:border-secondary-800 transition-all">
          {/* State 1: Verifying Token */}
          <Show when={verifyingToken()}>
            <div class="py-12 flex flex-col items-center justify-center text-center">
              <div class="w-10 h-10 border-3 border-action border-t-transparent rounded-full animate-spin mb-4" />
              <p class="text-sm font-medium text-secondary-600 dark:text-secondary-300">
                Memverifikasi tautan undangan Anda...
              </p>
            </div>
          </Show>

          {/* State 2: Invalid or Expired Token */}
          <Show when={!verifyingToken() && !tokenValid() && !success()}>
            <div class="text-center py-4">
              <div class="w-14 h-14 mx-auto mb-4 rounded-full bg-red-50 dark:bg-red-950/40 flex items-center justify-center text-2xl text-red-600 dark:text-red-400">
                ⚠️
              </div>
              <h2 class="text-lg font-semibold text-secondary-900 dark:text-white mb-2">
                Tautan Tidak Dapat Digunakan
              </h2>
              <p class="text-sm text-secondary-600 dark:text-secondary-400 mb-6 leading-relaxed">
                {errorMessage() || 'Tautan undangan ini telah kedaluwarsa atau tidak valid.'}
              </p>
              <div class="flex flex-col gap-2.5">
                <Button variant="primary" class="w-full !rounded-full" onClick={() => navigate('/login')}>
                  Kembali ke Halaman Masuk
                </Button>
              </div>
            </div>
          </Show>

          {/* State 3: Success Screen */}
          <Show when={success()}>
            <div class="text-center py-4">
              <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-3xl text-emerald-600 dark:text-emerald-400">
                ✓
              </div>
              <h2 class="text-xl font-bold text-secondary-900 dark:text-white mb-2">Akun Berhasil Diaktifkan!</h2>
              <p class="text-sm text-secondary-600 dark:text-secondary-400 mb-6 leading-relaxed">
                Password masuk Anda telah berhasil ditetapkan. Anda sekarang dapat masuk ke portal SIMAK Vokasi.
              </p>
              <Button
                variant="primary"
                class="w-full !rounded-full py-3 text-base font-semibold shadow-lg shadow-action/25"
                onClick={() => navigate('/login')}
              >
                Masuk ke SIMAK
              </Button>
            </div>
          </Show>

          {/* State 4: Valid Token, Set Password Form */}
          <Show when={!verifyingToken() && tokenValid() && !success()}>
            <div>
              {/* User Identity Banner */}
              <div class="mb-6 p-4 rounded-2xl bg-action-50/60 dark:bg-brand-900/20 border border-action/20">
                <p class="text-xs font-semibold uppercase tracking-wider text-action dark:text-brand-300 mb-1">
                  Penerima Undangan
                </p>
                <p class="text-base font-bold text-secondary-900 dark:text-white">{userData()?.nama}</p>
                <div class="mt-1 flex items-center gap-2 text-xs text-secondary-600 dark:text-secondary-300">
                  <span>{userData()?.email}</span>
                  <span>•</span>
                  <span class="capitalize font-medium">{userData()?.role}</span>
                </div>
              </div>

              <Show when={errorMessage()}>
                <div class="mb-5 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-600 dark:text-red-400">
                  {errorMessage()}
                </div>
              </Show>

              <form onSubmit={handleSubmit} class="space-y-4">
                <div>
                  <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    Password Baru
                  </label>
                  <div class="relative">
                    <Input
                      type={showPassword() ? 'text' : 'password'}
                      value={password()}
                      onInput={(e) => setPassword(e.currentTarget.value)}
                      placeholder="Minimal 8 karakter"
                      required
                      class="pr-10 !rounded-xl"
                    />
                    <button
                      type="button"
                      class="absolute inset-y-0 right-0 pr-3 flex items-center text-secondary-400 hover:text-secondary-600 dark:hover:text-secondary-200"
                      onClick={() => setShowPassword(!showPassword())}
                    >
                      {showPassword() ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                    Konfirmasi Password Baru
                  </label>
                  <div class="relative">
                    <Input
                      type={showConfirmPassword() ? 'text' : 'password'}
                      value={confirmPassword()}
                      onInput={(e) => setConfirmPassword(e.currentTarget.value)}
                      placeholder="Ulangi password baru"
                      required
                      class="pr-10 !rounded-xl"
                    />
                    <button
                      type="button"
                      class="absolute inset-y-0 right-0 pr-3 flex items-center text-secondary-400 hover:text-secondary-600 dark:hover:text-secondary-200"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword())}
                    >
                      {showConfirmPassword() ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                {/* Password Requirements Checklist */}
                <div class="py-2 px-3 rounded-xl bg-secondary-50 dark:bg-secondary-800/40 text-[11px] space-y-1 text-secondary-500 dark:text-secondary-400">
                  <div class="flex items-center gap-1.5">
                    <span class={password().length >= 8 ? 'text-emerald-500 font-bold' : 'text-secondary-400'}>
                      {password().length >= 8 ? '✓' : '○'}
                    </span>
                    <span>Minimal 8 karakter</span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <span
                      class={
                        password() && password() === confirmPassword()
                          ? 'text-emerald-500 font-bold'
                          : 'text-secondary-400'
                      }
                    >
                      {password() && password() === confirmPassword() ? '✓' : '○'}
                    </span>
                    <span>Konfirmasi password sesuai</span>
                  </div>
                </div>

                <div class="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    class="w-full !rounded-full py-3 font-semibold shadow-lg shadow-action/25 active:scale-[0.98] transition-all"
                    disabled={submitting() || password().length < 8 || password() !== confirmPassword()}
                  >
                    {submitting() ? 'Menyimpan...' : 'Aktifkan Akun & Simpan Password'}
                  </Button>
                </div>
              </form>
            </div>
          </Show>
        </div>

        <div class="mt-6 text-center">
          <A
            href="/login"
            class="text-xs font-medium text-secondary-500 hover:text-action dark:text-secondary-400 dark:hover:text-action-ondark transition-colors"
          >
            Sudah memiliki password aktif? Masuk di sini
          </A>
        </div>
      </div>
    </div>
  );
}
