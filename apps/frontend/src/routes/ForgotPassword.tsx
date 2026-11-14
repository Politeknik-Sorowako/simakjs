import { A, useSearchParams } from '@solidjs/router';
import { createEffect, createSignal, Show } from 'solid-js';
import { z } from 'zod';
import logoImg from '../assets/logo.png';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { authController } from '../controllers/authController';
import { DEFAULT_EMAIL_DOMAIN, isValidEmailOrUsername, normalizeEmailInput } from '../utils/email';

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

type RecoveryMode = 'reset' | 'aktivasi';

const recoveryIdentifierSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { message: 'Email atau username wajib diisi' })
    .refine((val) => isValidEmailOrUsername(val), {
      message: 'Format email atau username tidak valid',
    }),
});

export default function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const auth = useAuth();

  const [mode, setMode] = createSignal<RecoveryMode>(searchParams.mode === 'aktivasi' ? 'aktivasi' : 'reset');
  const [email, setEmail] = createSignal(typeof searchParams.email === 'string' ? searchParams.email : '');
  const [submittedEmail, setSubmittedEmail] = createSignal('');
  const [errorMsg, setErrorMsg] = createSignal('');
  const [successMsg, setSuccessMsg] = createSignal('');
  const [loading, setLoading] = createSignal(false);
  const [turnstileToken, setTurnstileToken] = createSignal('');
  const [turnstileReset, setTurnstileReset] = createSignal(0);

  createEffect(() => {
    if (searchParams.mode === 'aktivasi') {
      setMode('aktivasi');
    } else if (searchParams.mode === 'reset') {
      setMode('reset');
    }
  });

  const switchMode = (next: RecoveryMode) => {
    if (mode() === next) return;
    setMode(next);
    setErrorMsg('');
    setSuccessMsg('');
    setSubmittedEmail('');
    setTurnstileToken('');
    setTurnstileReset((c) => c + 1);
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const result = recoveryIdentifierSchema.safeParse({ email: email() });
    if (!result.success) {
      const firstError = result.error.issues?.[0]?.message || 'Input tidak valid';
      setErrorMsg(firstError);
      toast.showToast(firstError, 'error');
      return;
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken()) {
      setErrorMsg('Selesaikan verifikasi keamanan terlebih dahulu.');
      toast.showToast('Selesaikan verifikasi keamanan terlebih dahulu.', 'error');
      return;
    }

    const targetEmail = normalizeEmailInput(email());
    setLoading(true);

    try {
      if (mode() === 'aktivasi') {
        const res = await authController.resendActivation(targetEmail, turnstileToken());
        const msg =
          res.message ||
          'Jika akun terdaftar dan belum aktif, link aktivasi dan kode OTP 6-digit telah dikirim ke email Anda.';
        setSubmittedEmail(targetEmail);
        setSuccessMsg(msg);
        toast.showToast('Permintaan link aktivasi berhasil diproses.', 'success');
      } else {
        const res = await authController.forgotPassword(targetEmail, turnstileToken());
        const msg =
          res.message || 'Jika email terdaftar, tautan dan token reset kata sandi telah dikirim ke email Anda.';
        setSubmittedEmail(targetEmail);
        setSuccessMsg(msg);
        toast.showToast('Permintaan reset kata sandi berhasil diproses.', 'success');
      }
    } catch (e: unknown) {
      const errText =
        e instanceof Error
          ? e.message
          : mode() === 'aktivasi'
            ? 'Gagal mengirim link aktivasi'
            : 'Gagal membuat token reset';
      setErrorMsg(errText);
      toast.showToast(errText, 'error');
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileReset((c) => c + 1);
    }
  };

  return (
    <div class="relative min-h-screen flex items-center justify-center bg-gradient-to-tr from-secondary-100 via-secondary-50 to-brand-50 dark:from-secondary-950 dark:via-primary-950 dark:to-secondary-950 overflow-hidden px-4 transition-colors duration-200">
      {/* Floating Theme Toggle in Top Right */}
      <div class="absolute top-4 right-4 z-50">
        <button
          onClick={() => {
            const nextTheme = auth.theme() === 'light' ? 'dark' : 'light';
            auth.setTheme(nextTheme);
          }}
          class="p-2.5 rounded-xl bg-secondary-100/80 dark:bg-white/10 backdrop-blur-md border border-secondary-200/50 dark:border-white/20 text-secondary-700 dark:text-white hover:bg-secondary-200/80 dark:hover:bg-white/20 transition-all focus:outline-none dark:shadow-lg"
          title="Beralih Mode Gelap/Terang"
        >
          {auth.theme() === 'light' ? (
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
              />
            </svg>
          ) : (
            <svg
              class="w-5 h-5 text-action dark:text-action-ondark"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m12.728 12.728l.707.707M12 8a4 4 0 100 8 4 4 0 000-8z"
              />
            </svg>
          )}
        </button>
      </div>

      <div class="absolute -top-40 -left-40 w-96 h-96 bg-action/10 dark:bg-action/20 rounded-full blur-[128px] pointer-events-none" />
      <div class="absolute -bottom-40 -right-40 w-96 h-96 bg-action/10 dark:bg-action/20 rounded-full blur-[128px] pointer-events-none" />

      <div class="w-full max-w-md bg-white dark:bg-secondary-900/60 dark:backdrop-blur-xl border border-secondary-200/80 dark:border-white/10 p-8 rounded-2xl dark:shadow-2xl flex flex-col gap-6 relative z-10 text-secondary-800 dark:text-white transition-all duration-200">
        <div class="text-center flex flex-col items-center gap-2">
          <img src={logoImg} alt="Logo" class="w-16 h-16 object-contain mb-2" />
          <h2 class="text-2xl font-bold tracking-tight text-secondary-800 dark:text-white">
            {mode() === 'aktivasi' ? 'Kirim Link Aktivasi' : 'Lupa Kata Sandi'}
          </h2>
          <p class="text-sm text-secondary-500 dark:text-secondary-200">
            {mode() === 'aktivasi'
              ? 'Untuk pengguna baru yang belum pernah login atau belum mengaktifkan akun.'
              : 'Masukkan username atau email Anda untuk menerima tautan & kode OTP reset kata sandi.'}
          </p>
        </div>

        {/* Toggle Mode: Lupa Kata Sandi vs Aktivasi Akun Baru */}
        <div
          class="grid grid-cols-2 p-1 rounded-full bg-secondary-100 dark:bg-secondary-950/60 border border-secondary-200/70 dark:border-white/10"
          role="tablist"
          aria-label="Pilih jenis bantuan akun"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode() === 'reset'}
            onClick={() => switchMode('reset')}
            class={`py-2 px-3 rounded-full text-xs font-semibold transition-all ${
              mode() === 'reset'
                ? 'bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white shadow-sm'
                : 'text-secondary-500 dark:text-secondary-300 hover:text-secondary-800 dark:hover:text-white'
            }`}
          >
            Lupa Kata Sandi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode() === 'aktivasi'}
            onClick={() => switchMode('aktivasi')}
            class={`py-2 px-3 rounded-full text-xs font-semibold transition-all ${
              mode() === 'aktivasi'
                ? 'bg-white dark:bg-secondary-800 text-secondary-900 dark:text-white shadow-sm'
                : 'text-secondary-500 dark:text-secondary-300 hover:text-secondary-800 dark:hover:text-white'
            }`}
          >
            Aktivasi Akun Baru
          </button>
        </div>

        <Show when={errorMsg()}>
          <div class="p-3 rounded-lg text-xs font-semibold text-center bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            {errorMsg()}
          </div>
        </Show>

        <Show when={successMsg()}>
          <div class="p-4 rounded-xl text-sm text-center bg-action/10 text-action dark:text-action-ondark border border-action/20 flex flex-col gap-2.5">
            <span class="font-bold">Permintaan Diproses!</span>
            <p class="text-xs text-secondary-600 dark:text-secondary-200">{successMsg()}</p>
            <div class="flex flex-col gap-1.5 pt-1">
              <Show
                when={mode() === 'aktivasi'}
                fallback={
                  <A
                    href={`/reset-password?email=${encodeURIComponent(submittedEmail() || normalizeEmailInput(email()))}`}
                    class="inline-flex items-center justify-center rounded-full px-4 py-2 text-xs font-semibold bg-action text-white hover:opacity-95 active:scale-95 transition-all"
                  >
                    Masukkan Kode OTP Reset Password →
                  </A>
                }
              >
                <A
                  href={`/aktivasi-akun?email=${encodeURIComponent(submittedEmail() || normalizeEmailInput(email()))}`}
                  class="inline-flex items-center justify-center rounded-full px-4 py-2 text-xs font-semibold bg-action text-white hover:opacity-95 active:scale-95 transition-all"
                >
                  Masukkan Kode OTP Aktivasi →
                </A>
              </Show>
              <button
                type="button"
                onClick={() => {
                  setSuccessMsg('');
                  setErrorMsg('');
                }}
                class="text-[11px] text-secondary-500 dark:text-secondary-300 hover:underline mt-1"
              >
                Kirim ulang atau gunakan email lain
              </button>
            </div>
          </div>
        </Show>

        <form onSubmit={handleSubmit} class="flex flex-col gap-4">
          <div class="flex flex-col gap-1">
            <Input
              type="text"
              inputmode="email"
              autocomplete="username"
              label="Email / Username"
              placeholder={`username atau nama@${DEFAULT_EMAIL_DOMAIN}`}
              required
              value={email()}
              onInput={(e) => setEmail(e.currentTarget.value)}
              disabled={loading() || successMsg().length > 0}
              class="!bg-secondary-50 dark:!bg-secondary-950/40 !border-secondary-200 dark:!border-white/10 !text-secondary-800 dark:!text-white focus:!ring-action-focus/30"
            />
            <p class="text-[11px] text-secondary-400 dark:text-secondary-400 px-1">
              <Show
                when={email().trim().length > 0 && !email().includes('@')}
                fallback={<span>Cukup ketik username jika menggunakan domain @{DEFAULT_EMAIL_DOMAIN}</span>}
              >
                <span>
                  Akan dikirim ke <strong class="font-semibold">{normalizeEmailInput(email())}</strong>
                </span>
              </Show>
            </p>
          </div>

          <Show when={TURNSTILE_SITE_KEY}>
            <div class="flex flex-col items-start gap-1">
              <TurnstileWidget
                siteKey={TURNSTILE_SITE_KEY}
                theme={auth.theme() === 'dark' ? 'dark' : 'light'}
                onVerify={setTurnstileToken}
                onExpire={() => setTurnstileToken('')}
                onError={() => setTurnstileToken('')}
                resetCounter={turnstileReset()}
              />
              <Show when={!turnstileToken()}>
                <span class="text-xs text-secondary-400 dark:text-secondary-500">
                  Verifikasi keamanan wajib diselesaikan untuk mencegah permintaan otomatis (robot).
                </span>
              </Show>
            </div>
          </Show>

          <Button type="submit" disabled={loading() || successMsg().length > 0} class="w-full mt-2 py-3 rounded-full">
            {loading()
              ? 'Memproses...'
              : mode() === 'aktivasi'
                ? 'Kirim Link & Kode Aktivasi'
                : 'Kirim Link & Token Reset'}
          </Button>
        </form>

        <div class="text-center">
          <A
            href="/login"
            class="text-xs text-action dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 font-semibold transition-colors focus:outline-none"
          >
            Kembali ke Halaman Masuk
          </A>
        </div>
      </div>
    </div>
  );
}
