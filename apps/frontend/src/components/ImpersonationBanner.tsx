import { createSignal, Show } from 'solid-js';
import { useAuth } from '../contexts/AuthContext';

export function ImpersonationBanner() {
  const auth = useAuth();
  const [loading, setLoading] = createSignal(false);

  const handleExit = async () => {
    if (loading()) return;
    setLoading(true);
    try {
      await auth.stopImpersonating();
    } finally {
      setLoading(false);
    }
  };

  const formatRole = (role?: string) => {
    if (!role) return '';
    if (role === 'super_admin') return 'Super Admin';
    if (role === 'prodi') return 'Admin Prodi';
    return role.charAt(0).toUpperCase() + role.slice(1).replace('_', ' ');
  };

  return (
    <Show when={auth.isImpersonating()}>
      <aside
        aria-label="Mode Penyamaran Sesi Aktif"
        class="w-full bg-amber-500/15 dark:bg-amber-500/20 border-b border-amber-500/30 text-amber-950 dark:text-amber-100 backdrop-blur-md px-4 py-2.5 z-50 transition-all duration-300 shadow-sm"
      >
        <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs md:text-sm">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="inline-flex items-center justify-center p-1.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </span>
            <div class="truncate">
              <span class="font-bold uppercase tracking-wider text-[11px] bg-amber-500/30 text-amber-900 dark:text-amber-200 px-2 py-0.5 rounded-full mr-2">
                Mode Penyamaran
              </span>
              <span>
                Sedang masuk sebagai{' '}
                <strong class="font-semibold text-secondary-900 dark:text-white">{auth.user()?.nama}</strong> (
                {formatRole(auth.user()?.role)})
              </span>
              <span class="hidden md:inline text-secondary-500 dark:text-secondary-400 mx-1.5">•</span>
              <span class="hidden md:inline text-secondary-600 dark:text-secondary-300 text-xs">
                Akun asli: <span class="font-medium">{auth.impersonator()?.nama}</span> ({auth.impersonator()?.email})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExit}
            disabled={loading()}
            class="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-medium text-xs shadow-sm transition-all duration-150 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          >
            <Show
              when={loading()}
              fallback={
                <>
                  <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                  <span>Kembali ke Akun Admin</span>
                </>
              }
            >
              <svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              <span>Memulihkan Sesi...</span>
            </Show>
          </button>
        </div>
      </aside>
    </Show>
  );
}
