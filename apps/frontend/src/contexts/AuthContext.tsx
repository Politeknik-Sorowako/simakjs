import { createContext, createEffect, createSignal, JSX, onCleanup, onMount, useContext } from 'solid-js';
import { API_URL } from '../utils/api';
import { useToast } from './ToastContext';

interface MeResponse {
  user: User | null;
  exp: number | null;
}

async function fetchMe(): Promise<MeResponse | null> {
  try {
    const res = await fetch(`${API_URL}/auth/me`, { method: 'GET', credentials: 'include' });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: User | null; exp?: number | null };
    return { user: data.user ?? null, exp: typeof data.exp === 'number' ? data.exp : null };
  } catch {
    return null;
  }
}

export interface ImpersonatorInfo {
  id: number;
  email: string;
  nama: string;
  role: UserRole;
}

export interface User {
  id: number;
  email: string;
  nama: string;
  role:
    | 'super_admin'
    | 'admin'
    | 'kaprodi'
    | 'dosen'
    | 'mahasiswa'
    | 'prodi'
    | 'keuangan'
    | 'guest'
    | 'calon_mahasiswa'
    | 'plp'
    | 'instruktur'
    | 'kemahasiswaan'
    | 'lppm'
    | 'wadir1'
    | 'wadir2'
    | 'wadir3'
    | 'direktur';
  roles?: User['role'][];
  mustChangePassword?: boolean;
  theme?: string;
  avatar?: string;
  twoFactorEnabled?: boolean;
  impersonator?: ImpersonatorInfo;
  /** Scope prodi efektif: null/undefined = akses global, array = prodi yang boleh diakses. */
  prodiIds?: number[] | null;
}

export type UserRole = User['role'];

interface AuthContextType {
  user: () => User | null;
  bootstrapped: () => boolean;
  isAuthenticated: () => boolean;
  login: (user: User) => void;
  logout: () => void;
  updateUser: (updatedFields: Partial<User>) => void;
  theme: () => string;
  setTheme: (newTheme: string) => void;
  hasRole: (allowedRoles: UserRole[]) => boolean;
  isImpersonating: () => boolean;
  impersonator: () => ImpersonatorInfo | undefined;
  stopImpersonating: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>();

export const SINGLE_ROLE_ONLY: UserRole[] = ['super_admin', 'mahasiswa', 'guest', 'calon_mahasiswa'];
export const MULTI_ROLE_ALLOWED: UserRole[] = [
  'admin',
  'kaprodi',
  'prodi',
  'dosen',
  'keuangan',
  'plp',
  'instruktur',
  'kemahasiswaan',
  'lppm',
];
export const ALL_ROLES: UserRole[] = [...SINGLE_ROLE_ONLY, ...MULTI_ROLE_ALLOWED];

const PUBLIC_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/activate',
  '/protocol',
  // Halaman verifikasi dokumen (TTE) bersifat publik — setara
  // PUBLIC_NO_SESSION_PATHS di backend; tanpa probe /auth/me.
  '/verifikasi',
  '/v',
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function AuthProvider(props: { children: JSX.Element }) {
  const [user, setUser] = createSignal<User | null>(null);
  const [sessionExp, setSessionExp] = createSignal<number | null>(null);
  const [bootstrapped, setBootstrapped] = createSignal(false);
  const [localTheme, setLocalTheme] = createSignal(localStorage.getItem('theme') || 'light');
  const toast = useToast();

  const login = async (newUser: User) => {
    setUser(newUser);
    if (newUser.theme) {
      setLocalTheme(newUser.theme);
      localStorage.setItem('theme', newUser.theme);
    }
    // Bersihkan riwayat dismiss pop-up sesi sebelumnya agar pop-up aktif muncul kembali pada login baru
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith('simak_popup_dismissed_')) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        sessionStorage.removeItem(k);
      }
    } catch {
      // Best-effort
    }
    // Ambil exp sesi via /auth/me agar idle timer aktif segera
    // (terutama untuk SSO & 2FA di mana bootstrap belum punya cookie).
    try {
      const me = await fetchMe();
      if (me?.exp) setSessionExp(me.exp);
    } catch {
      // Biarkan tanpa exp — timer idle tidak aktif, sesi tetap aman server-side.
    }
  };

  const updateUser = (updatedFields: Partial<User>) => {
    const current = user();
    if (current) {
      setUser({ ...current, ...updatedFields });
    }
  };

  const logout = () => {
    setUser(null);
    setSessionExp(null);
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith('simak_popup_dismissed_')) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        sessionStorage.removeItem(k);
      }
    } catch {
      // Best-effort
    }
    void fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {
      // Logout audit recording is best-effort; ignore failures.
    });
  };

  // --- Sesi idle timeout (sliding): logout otomatis saat token kedaluwarsa. ---
  const IDLE_WARN_MS = 5 * 60 * 1000;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let warnTimer: ReturnType<typeof setTimeout> | undefined;

  const clearSessionTimers = () => {
    if (idleTimer) clearTimeout(idleTimer);
    if (warnTimer) clearTimeout(warnTimer);
    idleTimer = undefined;
    warnTimer = undefined;
  };

  const scheduleSessionTimeout = () => {
    clearSessionTimers();
    const exp = sessionExp();
    if (exp === null) return;
    const remainingMs = exp * 1000 - Date.now();
    if (remainingMs <= 0) {
      logout();
      window.location.href = '/login';
      return;
    }
    const warnMs = remainingMs - IDLE_WARN_MS;
    if (warnMs > 0) {
      warnTimer = setTimeout(() => {
        toast.showToast('Sesi Anda akan berakhir dalam 5 menit. Lanjutkan aktivitas untuk tetap masuk.', 'info');
      }, warnMs);
    }
    idleTimer = setTimeout(() => {
      logout();
      window.location.href = '/login';
    }, remainingMs);
  };

  const onTokenRefresh = (e: Event) => {
    const detail = (e as CustomEvent<{ exp?: number }>).detail;
    if (typeof detail?.exp === 'number' && Number.isFinite(detail.exp)) {
      setSessionExp(detail.exp);
    }
  };

  const resetIdle = () => scheduleSessionTimeout();

  onMount(async () => {
    // Di halaman publik, jangan probe /auth/me (selalu 401 tanpa sesi) —
    // hindari noise console. Login/enroll akan set sesi lalu bootstrap di
    // rute berikutnya.
    if (typeof window !== 'undefined' && isPublicPath(window.location.pathname)) {
      setBootstrapped(true);
    } else {
      const me = await fetchMe();
      if (me && me.user) {
        setUser(me.user);
        setSessionExp(me.exp);
        if (me.user.theme) setLocalTheme(me.user.theme);
      }
      setBootstrapped(true);
    }

    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    for (const ev of events) window.addEventListener(ev, resetIdle);
    window.addEventListener('simak:token-refresh', onTokenRefresh);
    if (sessionExp() !== null) scheduleSessionTimeout();
  });

  onCleanup(() => {
    clearSessionTimers();
    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    for (const ev of events) window.removeEventListener(ev, resetIdle);
    window.removeEventListener('simak:token-refresh', onTokenRefresh);
  });

  createEffect(() => {
    void sessionExp();
    void bootstrapped();
    scheduleSessionTimeout();
  });

  const setTheme = (newTheme: string) => {
    setLocalTheme(newTheme);
    localStorage.setItem('theme', newTheme);
  };

  const theme = () => user()?.theme || localTheme();
  const isAuthenticated = () => bootstrapped() && !!user();
  const hasRole = (allowedRoles: UserRole[]) => {
    const current = user();
    if (!current) return false;
    const roles = current.roles && current.roles.length > 0 ? current.roles : [current.role];
    return roles.some((r) => allowedRoles.includes(r));
  };
  const isImpersonating = () => !!user()?.impersonator;
  const impersonator = () => user()?.impersonator;

  const stopImpersonating = async () => {
    try {
      const res = await fetch(`${API_URL}/auth/impersonate/stop`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Gagal mengakhiri sesi penyamaran');
      }
      const data = (await res.json()) as { message?: string; user?: User };
      if (data.user) {
        login(data.user);
      } else {
        const me = await fetchMe();
        if (me?.user) login(me.user);
      }
      toast.showToast(data.message || 'Berhasil kembali ke akun Administrator', 'success');
      window.location.href = '/pengguna';
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mengakhiri penyamaran', 'error');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        bootstrapped,
        isAuthenticated,
        login,
        logout,
        updateUser,
        theme,
        setTheme,
        hasRole,
        isImpersonating,
        impersonator,
        stopImpersonating,
      }}
    >
      {props.children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
