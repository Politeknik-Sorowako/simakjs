import { useRegisterSW } from 'virtual:pwa-register/solid';
import { useLocation } from '@solidjs/router';
import { onCleanup, onMount, Show } from 'solid-js';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

export default function ReloadPrompt() {
  const location = useLocation();
  // Jangan tampilkan banner pembaruan di tengah ujian CBT: menekan "Perbarui"
  // akan memuat ulang halaman dan mengganggu pengerjaan.
  const isCbtExamPage = () => location.pathname.startsWith('/cbt/exam');
  let lastUpdateCheckAt = 0;

  const checkForUpdate = (registration?: ServiceWorkerRegistration) => {
    if (!registration) return;
    // `registerType: 'autoUpdate'` memuat ulang halaman saat service worker
    // baru aktif. Jangan menarik versi baru selama peserta mengerjakan ujian.
    if (isCbtExamPage()) return;
    const now = Date.now();
    if (now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS) return;
    lastUpdateCheckAt = now;
    registration.update().catch(() => {
      // Abaikan kegagalan jaringan; percobaan berikutnya akan mengulang.
    });
  };

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r) {
      if (r) {
        setInterval(() => {
          checkForUpdate(r);
        }, UPDATE_CHECK_INTERVAL_MS);
      }
    },
    onRegisterError(error) {
      console.error('SW registration error', error);
    },
  });

  onMount(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.serviceWorker
        ?.getRegistration()
        .then((registration) => checkForUpdate(registration))
        .catch(() => {
          // Abaikan
        });
    };
    document.addEventListener('visibilitychange', handleVisibility);
    onCleanup(() => document.removeEventListener('visibilitychange', handleVisibility));
  });

  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <Show when={!isCbtExamPage() && (needRefresh() || offlineReady())}>
      <div
        role="alert"
        aria-live="polite"
        class="fixed bottom-4 right-4 z-50 flex max-w-md items-center gap-3 rounded-lg border border-sky-200 bg-white p-4 dark:border-sky-800 dark:bg-slate-800"
      >
        <div class="flex-1 text-sm text-slate-700 dark:text-slate-200">
          <Show when={needRefresh()} fallback={<span>Aplikasi SIMAK Vokasi siap digunakan dalam mode offline.</span>}>
            <span>Versi baru SIMAK Vokasi telah tersedia. Muat ulang untuk memperbarui.</span>
          </Show>
        </div>
        <div class="flex items-center gap-2">
          <Show when={needRefresh()}>
            <button
              type="button"
              onClick={() => updateServiceWorker(true)}
              class="rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              Perbarui
            </button>
          </Show>
          <button
            type="button"
            onClick={close}
            class="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            Tutup
          </button>
        </div>
      </div>
    </Show>
  );
}
