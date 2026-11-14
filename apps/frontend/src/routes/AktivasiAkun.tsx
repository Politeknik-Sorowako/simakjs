import { useNavigate, useSearchParams } from '@solidjs/router';
import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import logoImg from '../assets/logo.png';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { TurnstileWidget } from '../components/ui/TurnstileWidget';
import { useToast } from '../contexts/ToastContext';
import { authController } from '../controllers/authController';
import { DEFAULT_EMAIL_DOMAIN, isValidEmailOrUsername, normalizeEmailInput } from '../utils/email';

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

function validateNewPasswordInput(password: string, confirmPassword: string): string | null {
  if (password.length < 8) {
    return 'Kata sandi baru minimal harus 8 karakter.';
  }
  if (!/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Kata sandi baru harus mengandung minimal 1 huruf kapital dan 1 angka.';
  }
  if (password !== confirmPassword) {
    return 'Konfirmasi kata sandi tidak cocok.';
  }
  return null;
}

export default function AktivasiAkun() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [mode, setMode] = createSignal<'otp' | 'token'>('otp');
  const [urlToken, setUrlToken] = createSignal('');
  const [success, setSuccess] = createSignal(false);
  const [message, setMessage] = createSignal('');
  const [errorMsg, setErrorMsg] = createSignal('');

  // Form signals
  const [email, setEmail] = createSignal('');
  const [otp, setOtp] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [confirmPassword, setConfirmPassword] = createSignal('');
  const [showPassword, setShowPassword] = createSignal(false);
  const [showConfirmPassword, setShowConfirmPassword] = createSignal(false);
  const [verifying, setVerifying] = createSignal(false);

  // Resend signals
  const [showResend, setShowResend] = createSignal(false);
  const [resending, setResending] = createSignal(false);
  const [turnstileToken, setTurnstileToken] = createSignal('');
  const [turnstileReset, setTurnstileReset] = createSignal(0);
  const [cooldown, setCooldown] = createSignal(0);

  let cooldownTimer: ReturnType<typeof setInterval> | undefined;

  onCleanup(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });

  const startCooldown = (seconds = 60) => {
    setCooldown(seconds);
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      setCooldown((c) => {
        if (c <= 1) {
          clearInterval(cooldownTimer);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  };

  createEffect(() => {
    const token = typeof searchParams.token === 'string' ? searchParams.token : '';
    const prefillEmail = typeof searchParams.email === 'string' ? searchParams.email : '';
    if (prefillEmail) {
      setEmail((prev) => prev || prefillEmail);
    }
    if (token) {
      setUrlToken(token);
      setMode('token');
    } else {
      setUrlToken('');
      setMode('otp');
    }
  });

  const handleActivateViaToken = async (e: Event, skipPassword = false) => {
    e.preventDefault();
    setErrorMsg('');

    const token = urlToken();
    if (!token) {
      const msg = 'Token aktivasi tidak ditemukan. Gunakan kode OTP 6-digit dari email Anda.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
      return;
    }

    if (!skipPassword) {
      const pwdErr = validateNewPasswordInput(password(), confirmPassword());
      if (pwdErr) {
        setErrorMsg(pwdErr);
        toast.showToast(pwdErr, 'error');
        return;
      }
    }

    setVerifying(true);
    try {
      const res = await authController.activateAccount(token, skipPassword ? undefined : password());
      setSuccess(true);
      setMessage(res.message || 'Akun Anda berhasil diaktifkan!');
      toast.showToast('Akun berhasil diaktifkan.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan akun.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyOtp = async (e: Event, skipPassword = false) => {
    e.preventDefault();
    setErrorMsg('');

    if (!isValidEmailOrUsername(email())) {
      const msg = 'Masukkan alamat email atau username yang valid.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
      return;
    }
    if (!otp() || otp().trim().length !== 6) {
      const msg = 'Kode OTP harus berupa 6 digit angka.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
      return;
    }
    if (!skipPassword) {
      const pwdErr = validateNewPasswordInput(password(), confirmPassword());
      if (pwdErr) {
        setErrorMsg(pwdErr);
        toast.showToast(pwdErr, 'error');
        return;
      }
    }

    const normalizedEmail = normalizeEmailInput(email());
    setVerifying(true);
    try {
      const res = await authController.activateAccountWithOtp(
        normalizedEmail,
        otp().trim(),
        skipPassword ? undefined : password(),
      );
      setSuccess(true);
      setMessage(res.message || 'Akun Anda berhasil diaktifkan!');
      toast.showToast('Akun berhasil diaktifkan.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan akun.';
      setErrorMsg(msg);
      toast.showToast(msg, 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleResendOtp = async (e: Event) => {
    e.preventDefault();
    const rawTarget = email();
    if (!isValidEmailOrUsername(rawTarget)) {
      toast.showToast('Masukkan alamat email atau username yang valid untuk mengirim kode OTP.', 'error');
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken()) {
      toast.showToast('Selesaikan verifikasi keamanan terlebih dahulu.', 'error');
      return;
    }

    const normalizedTarget = normalizeEmailInput(rawTarget);
    setResending(true);
    try {
      const res = await authController.resendActivation(normalizedTarget, turnstileToken());
      toast.showToast(res.message, 'success');
      setEmail(normalizedTarget);
      setShowResend(false);
      startCooldown(60);
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengirim ulang tautan & kode OTP.', 'error');
    } finally {
      setResending(false);
      setTurnstileToken('');
      setTurnstileReset((c) => c + 1);
    }
  };

  const passwordChecklist = () => (
    <div class="py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-[11px] space-y-1 text-slate-500 dark:text-slate-400">
      <div class="flex items-center gap-1.5">
        <span class={password().length >= 8 ? 'text-emerald-600 font-bold' : ''}>
          {password().length >= 8 ? '✓' : '○'}
        </span>
        <span>Minimal 8 karakter</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class={/[A-Z]/.test(password()) && /[0-9]/.test(password()) ? 'text-emerald-600 font-bold' : ''}>
          {/[A-Z]/.test(password()) && /[0-9]/.test(password()) ? '✓' : '○'}
        </span>
        <span>Mengandung huruf kapital dan angka (mis. Simak2026)</span>
      </div>
      <div class="flex items-center gap-1.5">
        <span class={password() && password() === confirmPassword() ? 'text-emerald-600 font-bold' : ''}>
          {password() && password() === confirmPassword() ? '✓' : '○'}
        </span>
        <span>Konfirmasi kata sandi sesuai</span>
      </div>
    </div>
  );

  return (
    <div class="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center py-8 px-4">
      <div class="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-7 sm:p-8 shadow-sm">
        <div class="flex flex-col items-center mb-6">
          <img src={logoImg} alt="SIMAK Vokasi Logo" class="h-14 w-auto mb-3" />
          <h1 class="text-xl font-bold text-slate-800 dark:text-slate-100 text-center">Aktivasi Akun SIMAK Vokasi</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400 text-center mt-1">
            {mode() === 'token'
              ? 'Tetapkan kata sandi baru Anda untuk mengaktifkan akun melalui tautan email'
              : 'Masukkan kode OTP 6-digit dari email dan buat kata sandi baru Anda'}
          </p>
        </div>

        <Show when={errorMsg() && !success()}>
          <div class="mb-4 p-3 rounded-xl text-xs font-semibold text-center bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            {errorMsg()}
          </div>
        </Show>

        <Show when={success()}>
          <div class="flex flex-col items-center text-center gap-4 py-4">
            <div class="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center font-bold text-2xl">
              ✓
            </div>
            <h2 class="text-lg font-bold text-slate-800 dark:text-slate-100">Aktivasi Berhasil!</h2>
            <p class="text-sm text-slate-600 dark:text-slate-300">{message()}</p>
            <Button onClick={() => navigate('/login', { replace: true })} class="w-full mt-4 rounded-full">
              Masuk ke SIMAK Sekarang
            </Button>
          </div>
        </Show>

        <Show when={!success() && mode() === 'token'}>
          <div class="flex flex-col gap-4">
            <div class="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-300">
              <p class="font-semibold">Aktivasi via Tautan Email</p>
              <Show when={email()}>
                <p class="mt-0.5 text-[11px] opacity-90">
                  Akun: <strong>{email()}</strong>
                </p>
              </Show>
            </div>

            <form onSubmit={(e) => handleActivateViaToken(e, false)} class="flex flex-col gap-3.5">
              <div class="relative">
                <Input
                  type={showPassword() ? 'text' : 'password'}
                  label="Kata Sandi Baru"
                  placeholder="Minimal 8 karakter"
                  value={password()}
                  onInput={(e) => setPassword(e.currentTarget.value)}
                  disabled={verifying()}
                  required
                  class="!pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword())}
                  class="absolute right-3 top-[36px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  tabindex={-1}
                >
                  {showPassword() ? '🙈' : '👁️'}
                </button>
              </div>

              <div class="relative">
                <Input
                  type={showConfirmPassword() ? 'text' : 'password'}
                  label="Konfirmasi Kata Sandi Baru"
                  placeholder="Ulangi kata sandi baru"
                  value={confirmPassword()}
                  onInput={(e) => setConfirmPassword(e.currentTarget.value)}
                  disabled={verifying()}
                  required
                  class="!pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword())}
                  class="absolute right-3 top-[36px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  tabindex={-1}
                >
                  {showConfirmPassword() ? '🙈' : '👁️'}
                </button>
              </div>

              {passwordChecklist()}

              <Button type="submit" loading={verifying()} class="w-full mt-1 rounded-full">
                Aktifkan Akun &amp; Simpan Kata Sandi
              </Button>
            </form>

            <div class="flex flex-col gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
              <button
                type="button"
                disabled={verifying()}
                onClick={(e) => handleActivateViaToken(e, true)}
                class="text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 underline"
              >
                Sudah membuat kata sandi saat mendaftar? Aktifkan tanpa ubah sandi
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setMode('otp');
                }}
                class="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                Gunakan Kode OTP 6-Digit Sebagai Gantinya
              </button>
            </div>
          </div>
        </Show>

        <Show when={!success() && mode() === 'otp'}>
          <div class="flex flex-col gap-4">
            <form onSubmit={(e) => handleVerifyOtp(e, false)} class="flex flex-col gap-3.5">
              <div class="flex flex-col gap-1">
                <Input
                  type="text"
                  inputmode="email"
                  autocomplete="username"
                  label="Email / Username"
                  placeholder={`username atau nama@${DEFAULT_EMAIL_DOMAIN}`}
                  value={email()}
                  onInput={(e) => setEmail(e.currentTarget.value)}
                  disabled={verifying()}
                  required
                />
                <Show when={email().trim().length > 0 && !email().includes('@')}>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                    Email target: <strong class="font-semibold">{normalizeEmailInput(email())}</strong>
                  </p>
                </Show>
              </div>

              <Input
                type="text"
                label="Kode OTP 6-Digit Email"
                placeholder="misal: 123456"
                maxlength={6}
                value={otp()}
                onInput={(e) => setOtp(e.currentTarget.value.replace(/\D/g, ''))}
                disabled={verifying()}
                required
                class="tracking-widest font-mono text-center text-lg font-bold"
              />

              <div class="relative">
                <Input
                  type={showPassword() ? 'text' : 'password'}
                  label="Kata Sandi Baru"
                  placeholder="Minimal 8 karakter"
                  value={password()}
                  onInput={(e) => setPassword(e.currentTarget.value)}
                  disabled={verifying()}
                  required
                  class="!pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword())}
                  class="absolute right-3 top-[36px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  tabindex={-1}
                >
                  {showPassword() ? '🙈' : '👁️'}
                </button>
              </div>

              <div class="relative">
                <Input
                  type={showConfirmPassword() ? 'text' : 'password'}
                  label="Konfirmasi Kata Sandi Baru"
                  placeholder="Ulangi kata sandi baru"
                  value={confirmPassword()}
                  onInput={(e) => setConfirmPassword(e.currentTarget.value)}
                  disabled={verifying()}
                  required
                  class="!pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword())}
                  class="absolute right-3 top-[36px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  tabindex={-1}
                >
                  {showConfirmPassword() ? '🙈' : '👁️'}
                </button>
              </div>

              {passwordChecklist()}

              <Button type="submit" loading={verifying()} class="w-full mt-1 rounded-full">
                Aktifkan Akun &amp; Simpan Kata Sandi
              </Button>
            </form>

            <div class="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowResend(!showResend())}
                class="text-blue-600 dark:text-blue-400 hover:underline font-medium text-left"
              >
                {cooldown() > 0
                  ? `Tunggu ${cooldown()}d untuk kirim ulang`
                  : showResend()
                    ? 'Tutup kirim ulang OTP'
                    : 'Belum menerima OTP? Kirim ulang'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                class="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline shrink-0"
              >
                Kembali ke Login
              </button>
            </div>

            <Show when={showResend()}>
              <form
                onSubmit={handleResendOtp}
                class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-col gap-3"
              >
                <div class="text-xs text-slate-600 dark:text-slate-300">
                  <Show
                    when={email().trim().length > 0 && isValidEmailOrUsername(email())}
                    fallback={<span>Masukkan email/username Anda di kolom atas terlebih dahulu.</span>}
                  >
                    <span>
                      Kirim ulang tautan &amp; kode OTP ke{' '}
                      <strong class="font-semibold text-slate-800 dark:text-slate-100">
                        {normalizeEmailInput(email())}
                      </strong>
                    </span>
                  </Show>
                </div>

                <Show when={TURNSTILE_SITE_KEY}>
                  <TurnstileWidget
                    siteKey={TURNSTILE_SITE_KEY}
                    theme="auto"
                    onVerify={setTurnstileToken}
                    onExpire={() => setTurnstileToken('')}
                    onError={() => setTurnstileToken('')}
                    resetCounter={turnstileReset()}
                  />
                </Show>

                <Button
                  type="submit"
                  variant="secondary"
                  loading={resending()}
                  disabled={cooldown() > 0 || !email().trim()}
                  class="w-full rounded-full"
                >
                  {cooldown() > 0 ? `Tunggu ${cooldown()}d untuk Kirim Ulang` : 'Kirim Ulang Tautan & Kode OTP'}
                </Button>
              </form>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
