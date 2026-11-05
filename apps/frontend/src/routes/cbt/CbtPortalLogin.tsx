import { useNavigate } from '@solidjs/router';
import { createSignal, onMount, Show } from 'solid-js';
import { Button } from '../../components/ui/Button';

export default function CbtPortalLogin() {
  const navigate = useNavigate();
  const [nomorPeserta, setNomorPeserta] = createSignal('');
  const [accessPin, setAccessPin] = createSignal('');
  const [tokenRuang, setTokenRuang] = createSignal('');
  const [isLoading, setIsLoading] = createSignal(false);
  const [errorMessage, setErrorMessage] = createSignal('');

  onMount(() => {
    // Jika sudah ada sesi aktif, bersihkan agar peserta login segar
    sessionStorage.removeItem('cbt_session_token');
    sessionStorage.removeItem('cbt_attempt_id');
  });

  const handleLogin = async (e: Event) => {
    e.preventDefault();
    setErrorMessage('');

    if (!nomorPeserta().trim() || !accessPin().trim() || !tokenRuang().trim()) {
      setErrorMessage('Nomor peserta, PIN akses, dan token ruang wajib diisi.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/cbt/portal/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nomorPeserta: nomorPeserta().trim(),
          accessPin: accessPin().trim(),
          tokenRuang: tokenRuang().trim().toUpperCase(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal masuk ke ruang ujian.');
      }

      // Simpan data login ke sessionStorage
      sessionStorage.setItem('cbt_session_data', JSON.stringify(data));
      sessionStorage.setItem('cbt_session_token', data.sessionToken);

      // Arahkan ke halaman pengerjaan ujian
      navigate('/cbt/exam');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div class="min-h-screen flex items-center justify-center bg-parchment dark:bg-secondary-950 px-4 py-12 transition-colors">
      <div class="w-full max-w-md bg-pearl dark:bg-secondary-900 rounded-3xl shadow-xl border border-secondary-200/80 dark:border-secondary-800 p-8">
        {/* Header Logo & Title */}
        <div class="text-center mb-8">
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
        </div>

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

        {/* Form Login */}
        <form onSubmit={handleLogin} class="flex flex-col gap-4">
          <div>
            <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
              Nomor Peserta (NIM / No. PMB / ID Peserta)
            </label>
            <input
              type="text"
              required
              autofocus
              value={nomorPeserta()}
              onInput={(e) => setNomorPeserta(e.currentTarget.value)}
              placeholder="Contoh: 2101001 atau REG-2025-001"
              class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
            />
          </div>

          <div>
            <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
              PIN Akses / Password
            </label>
            <input
              type="password"
              required
              value={accessPin()}
              onInput={(e) => setAccessPin(e.currentTarget.value)}
              placeholder="Masukkan PIN peserta"
              class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
            />
          </div>

          <div>
            <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
              Token Ruang Ujian
            </label>
            <input
              type="text"
              required
              maxLength={10}
              value={tokenRuang()}
              onInput={(e) => setTokenRuang(e.currentTarget.value.toUpperCase())}
              placeholder="Diberikan oleh Pengawas Ruang"
              class="w-full px-4 py-3 rounded-xl border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-900 dark:text-secondary-100 placeholder-secondary-400 text-body font-mono uppercase tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-action/30 focus:border-action transition"
            />
          </div>

          <div class="mt-4">
            <Button
              type="submit"
              variant="primary"
              disabled={isLoading()}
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
      </div>
    </div>
  );
}
