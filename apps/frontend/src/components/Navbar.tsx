import { useNavigate } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';
import { fetchApi } from '../utils/api';
import { ThemeToggle } from './ThemeToggle';

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
}

export function Navbar(props: { onToggleSidebar: () => void; collapsed?: boolean; onToggleCollapse?: () => void }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const workspace = useWorkspace();
  const role = () => auth.user()?.role;

  // Notifications state
  const [notifications, setNotifications] = createSignal<NotificationItem[]>([]);
  const [showNotifPopover, setShowNotifPopover] = createSignal(false);
  const [isMarkingAll, setIsMarkingAll] = createSignal(false);

  const fetchNotifs = async () => {
    if (!auth.user()) return;
    try {
      const data = await fetchApi<NotificationItem[]>('/notifications', {
        headers: { 'X-Background': '1' },
      });
      setNotifications(data || []);
    } catch {
      // ignore
    }
  };

  createEffect(() => {
    if (auth.user()) {
      fetchNotifs();
      const timer = setInterval(fetchNotifs, 60000);
      onCleanup(() => clearInterval(timer));
    }
  });

  const unreadCount = () => notifications().filter((n) => !n.isRead).length;

  const handleMarkRead = async (id: number) => {
    try {
      await fetchApi(`/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications(notifications().map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount() === 0 || isMarkingAll()) return;
    setIsMarkingAll(true);
    try {
      await fetchApi('/notifications/read-all', { method: 'PATCH' });
      setNotifications(notifications().map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    } finally {
      setIsMarkingAll(false);
    }
  };

  // Smart action link and label resolver
  const resolveNotificationAction = (item: NotificationItem) => {
    const userRole = role();
    const titleLower = item.title.toLowerCase();
    const msgLower = item.message.toLowerCase();

    // 1. Tentukan Link Tujuan
    let destination = item.link || '';
    if (!destination) {
      if (titleLower.includes('bimbingan') || msgLower.includes('bimbingan')) {
        destination = userRole === 'mahasiswa' ? '/bimbingan' : '/bimbingan';
      } else if (titleLower.includes('tindak lanjut') || msgLower.includes('tindak lanjut')) {
        destination = '/pelanggaran/tindak-lanjut';
      } else if (
        titleLower.includes('pelanggaran') ||
        titleLower.includes('peringatan') ||
        titleLower.includes('sp') ||
        msgLower.includes('pelanggaran')
      ) {
        destination = userRole === 'mahasiswa' ? '/poin-pelanggaran' : '/pelanggaran';
      } else if (titleLower.includes('pengumuman') || msgLower.includes('pengumuman')) {
        destination = '/pengumuman';
      } else if (titleLower.includes('krs') || msgLower.includes('krs')) {
        destination = '/krs';
      } else if (titleLower.includes('khs') || titleLower.includes('nilai') || msgLower.includes('nilai')) {
        destination = '/khs';
      } else if (titleLower.includes('akun') || msgLower.includes('akun')) {
        destination = '/kelola-pengguna';
      } else if (titleLower.includes('kompensasi') || msgLower.includes('kompensasi')) {
        destination = userRole === 'mahasiswa' ? '/kompensasi-saya' : '/kompensasi';
      } else if (titleLower.includes('presensi') || msgLower.includes('presensi')) {
        destination = userRole === 'mahasiswa' ? '/presensi-saya' : '/presensi';
      } else {
        destination = '/dashboard';
      }
    }

    // 2. Tentukan Label Tombol Aksi
    let label = 'Buka Sumber →';
    let category = 'sistem';
    let icon = '🔔';
    let iconBg = 'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300';

    if (destination.includes('/bimbingan') || titleLower.includes('bimbingan') || msgLower.includes('bimbingan')) {
      category = 'bimbingan';
      icon = '🎓';
      iconBg =
        'bg-blue-50 text-action dark:bg-action/20 dark:text-brand-300 border border-brand-200/50 dark:border-brand-800/50';
      label = titleLower.includes('dibaca') ? 'Lihat Bimbingan →' : 'Buka Sesi Bimbingan →';
    } else if (destination.includes('/pelanggaran/tindak-lanjut') || titleLower.includes('tindak lanjut')) {
      category = 'tindak-lanjut';
      icon = '⚖️';
      iconBg =
        'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200/50 dark:border-amber-800/50';
      label = 'Lihat Kasus Tindak Lanjut →';
    } else if (
      destination.includes('/pelanggaran') ||
      destination.includes('/poin-pelanggaran') ||
      titleLower.includes('pelanggaran') ||
      titleLower.includes('peringatan') ||
      titleLower.includes('sp')
    ) {
      category = 'pelanggaran';
      icon = '⚠️';
      iconBg =
        'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200/50 dark:border-rose-800/50';
      label = 'Lihat Pelanggaran →';
    } else if (destination.includes('/pengumuman') || titleLower.includes('pengumuman')) {
      category = 'pengumuman';
      icon = '📢';
      iconBg =
        'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400 border border-purple-200/50 dark:border-purple-800/50';
      label = 'Baca Pengumuman →';
    } else if (destination.includes('/krs') || destination.includes('/khs')) {
      category = 'akademik';
      icon = '📋';
      iconBg =
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-800/50';
      label = destination.includes('/krs') ? 'Buka KRS →' : 'Buka KHS & Nilai →';
    } else if (destination.includes('/kelola-pengguna') || titleLower.includes('akun')) {
      category = 'pengguna';
      icon = '👥';
      iconBg =
        'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50';
      label = 'Kelola Pengguna →';
    }

    return { destination, label, category, icon, iconBg };
  };

  const handleOpenSource = async (item: NotificationItem, destination: string) => {
    if (!item.isRead) {
      handleMarkRead(item.id);
    }
    setShowNotifPopover(false);
    navigate(destination);
  };

  const formatRelativeTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMin = Math.floor(diffMs / 60000);
      const diffHour = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHour / 24);

      if (diffMin < 1) return 'Baru saja';
      if (diffMin < 60) return `${diffMin} mnt lalu`;
      if (diffHour < 24) {
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      if (diffDay === 1) return 'Kemarin';
      if (diffDay < 7) return `${diffDay} hr lalu`;
      return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
    } catch {
      return '';
    }
  };

  // Load Prodis for admin global filter
  const [prodis] = createResource(
    () => role() === 'admin',
    async (isAdmin) => {
      if (!isAdmin) return null;
      return await prodiController.getAll(undefined, 1, 100);
    },
  );

  // Load Periodes for admin global filter
  const [periodes] = createResource(
    () => role() === 'admin',
    async (isAdmin) => {
      if (!isAdmin) return null;
      return await periodeAkademikController.getAll('', 1, 100);
    },
  );

  return (
    <header class="sticky top-0 z-40 h-16 backdrop-blur-md bg-white/80 dark:bg-secondary-900/80 border-b border-secondary-200/80 dark:border-secondary-800/80 flex items-center justify-between px-6 transition-colors duration-200">
      <div class="flex items-center gap-3">
        {/* Mobile Hamburger Toggle Button */}
        <button
          onClick={() => props.onToggleSidebar()}
          aria-label="Buka menu navigasi"
          class="p-2 rounded-xl text-secondary-500 hover:bg-secondary-100 dark:hover:bg-secondary-800 focus:outline-none md:hidden transition-colors"
        >
          <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        {/* Desktop Sidebar Collapse Toggle */}
        <button
          onClick={() => props.onToggleCollapse?.()}
          aria-label={props.collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          title={props.collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          class="hidden md:inline-flex p-2 rounded-xl text-secondary-500 hover:bg-secondary-100 dark:hover:bg-secondary-800 focus:outline-none transition-colors"
        >
          <Show when={props.collapsed}>
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.5 4l7.5 8-7.5 8" />
            </svg>
          </Show>
          <Show when={!props.collapsed}>
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.5 4l-7.5 8 7.5 8" />
            </svg>
          </Show>
        </button>

        <h2 class="text-section font-bold text-secondary-900 dark:text-white hidden sm:block">
          Sistem Informasi Akademik
        </h2>
      </div>

      {/* Global Filter for Admin */}
      <Show when={role() === 'admin'}>
        <div class="hidden md:flex items-center gap-3 bg-secondary-100/60 dark:bg-secondary-800/40 px-3 py-1.5 rounded-xl border border-secondary-200/80 dark:border-secondary-700/80">
          <div class="flex items-center gap-1.5 text-caption">
            <span class="text-secondary-500 font-semibold dark:text-secondary-400">Prodi:</span>
            <select
              onChange={(e) => {
                const val = e.currentTarget.value;
                workspace.setSelectedProdiId(val ? parseInt(val) : null);
              }}
              class="bg-transparent border-0 font-bold text-secondary-800 dark:text-secondary-200 focus:outline-none focus:ring-0 max-w-[150px] truncate cursor-pointer"
            >
              <option value="" selected={workspace.selectedProdiId() === null}>
                Semua Prodi
              </option>
              <For each={prodis()?.data ?? []}>
                {(p) => (
                  <option value={p.id} selected={workspace.selectedProdiId() === p.id}>
                    {p.nama}
                  </option>
                )}
              </For>
            </select>
          </div>
          <div class="h-4 w-px bg-secondary-300 dark:bg-secondary-700"></div>
          <div class="flex items-center gap-1.5 text-caption">
            <span class="text-secondary-500 font-semibold dark:text-secondary-400">Periode:</span>
            <select
              onChange={(e) => {
                const val = e.currentTarget.value;
                workspace.setSelectedPeriodeId(val || null);
              }}
              class="bg-transparent border-0 font-bold text-secondary-800 dark:text-secondary-200 focus:outline-none focus:ring-0 max-w-[150px] truncate cursor-pointer"
            >
              <option value="" selected={workspace.selectedPeriodeId() === null}>
                Semua Periode
              </option>
              <For each={periodes()?.data ?? []}>
                {(p) => (
                  <option value={p.id} selected={workspace.selectedPeriodeId() === p.id}>
                    {p.nama}
                  </option>
                )}
              </For>
            </select>
          </div>
        </div>
      </Show>

      <div class="flex items-center gap-4">
        {/* Notification Bell Dropdown */}
        <div class="relative">
          <button
            onClick={() => setShowNotifPopover(!showNotifPopover())}
            class="p-2 rounded-xl text-secondary-500 hover:bg-secondary-100 dark:hover:bg-secondary-800 focus:outline-none relative transition-colors"
            title="Notifikasi"
          >
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
            <Show when={unreadCount() > 0}>
              <span class="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
              </span>
            </Show>
          </button>

          {/* Notif Popover */}
          <Show when={showNotifPopover()}>
            <div class="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] bg-white/95 dark:bg-secondary-900/95 backdrop-blur-xl border border-secondary-200/80 dark:border-secondary-800/80 rounded-2xl z-50 p-4 flex flex-col gap-3 shadow-2xl shadow-secondary-900/10 dark:shadow-black/40 animate-fadeIn">
              <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-2.5">
                <div class="flex items-center gap-2">
                  <h4 class="text-base font-bold text-secondary-900 dark:text-white">Notifikasi</h4>
                  <Show when={unreadCount() > 0}>
                    <span class="px-2 py-0.5 rounded-full text-micro font-bold bg-action-50 text-action dark:bg-brand-900/40 dark:text-brand-300 border border-brand-200 dark:border-brand-800">
                      {unreadCount()} baru
                    </span>
                  </Show>
                </div>
                <Show when={unreadCount() > 0}>
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={isMarkingAll()}
                    class="text-xs font-semibold text-action hover:text-action-hover dark:text-brand-300 dark:hover:text-brand-200 transition-colors disabled:opacity-50"
                  >
                    {isMarkingAll() ? 'Menandai...' : 'Tandai Semua Dibaca'}
                  </button>
                </Show>
              </div>

              <div class="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1 divide-y divide-secondary-100 dark:divide-secondary-800/60">
                <For
                  each={notifications()}
                  fallback={
                    <div class="flex flex-col items-center justify-center py-8 text-center">
                      <span class="text-3xl mb-1.5 opacity-60">🔔</span>
                      <p class="text-caption font-semibold text-secondary-500 dark:text-secondary-400">
                        Belum ada notifikasi
                      </p>
                      <span class="text-micro text-secondary-400 dark:text-secondary-300">
                        Semua pemberitahuan aktivitas akan muncul di sini.
                      </span>
                    </div>
                  }
                >
                  {(item) => {
                    const action = resolveNotificationAction(item);
                    return (
                      <div
                        class={`pt-2.5 first:pt-0 pb-1 flex flex-col gap-2 rounded-xl transition-all ${
                          item.isRead
                            ? 'opacity-85'
                            : 'bg-action-50/20 dark:bg-brand-950/20 p-2.5 border border-brand-100 dark:border-brand-900/50'
                        }`}
                      >
                        <div class="flex items-start gap-2.5">
                          {/* Category Icon Badge */}
                          <div
                            class={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-sm shadow-xs ${action.iconBg}`}
                          >
                            {action.icon}
                          </div>

                          {/* Content */}
                          <div class="flex-1 min-w-0 flex flex-col">
                            <div class="flex items-start justify-between gap-1">
                              <span
                                class={`text-caption font-bold truncate leading-tight ${
                                  item.isRead
                                    ? 'text-secondary-800 dark:text-secondary-200'
                                    : 'text-secondary-950 dark:text-white'
                                }`}
                                title={item.title}
                              >
                                {item.title}
                              </span>
                              <span class="text-micro text-secondary-400 dark:text-secondary-300 shrink-0">
                                {formatRelativeTime(item.createdAt)}
                              </span>
                            </div>
                            <p class="mt-1 text-xs text-secondary-600 dark:text-secondary-300 leading-relaxed break-words">
                              {item.message}
                            </p>
                          </div>
                        </div>

                        {/* Action Buttons Row */}
                        <div class="flex items-center justify-between gap-2 mt-0.5 pt-1 border-t border-secondary-100/60 dark:border-secondary-800/40 pl-9">
                          <button
                            type="button"
                            onClick={() => handleOpenSource(item, action.destination)}
                            class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-action text-white hover:bg-action-hover active:scale-95 transition-all shadow-xs"
                          >
                            <span>{action.label}</span>
                          </button>

                          <Show when={!item.isRead}>
                            <button
                              type="button"
                              onClick={() => handleMarkRead(item.id)}
                              title="Tandai sudah dibaca"
                              class="text-xs text-secondary-400 hover:text-secondary-600 dark:text-secondary-300 dark:hover:text-secondary-200 transition-colors"
                            >
                              Tandai Dibaca
                            </button>
                          </Show>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>
          </Show>
        </div>

        {/* Global Theme Mode Selector */}
        <ThemeToggle />
      </div>
    </header>
  );
}
