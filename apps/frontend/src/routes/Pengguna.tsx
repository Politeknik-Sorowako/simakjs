import { createResource, createSignal, For, Show, Suspense } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { ExportButtonGroup } from '../components/reports/ExportButton';
import { Button } from '../components/ui/Button';
import { DropdownMenu } from '../components/ui/DropdownMenu';
import { ImportCsvModal } from '../components/ui/ImportCsvModal';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { TableLoadingFallback } from '../components/ui/TableLoadingFallback';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { authController } from '../controllers/authController';
import { prodiController } from '../controllers/prodiController';
import { rbacController, UserRoleType } from '../controllers/rbacController';
import { UserItem, userController } from '../controllers/userController';
import { usePagination } from '../hooks/usePagination';
import { ExportColumn } from '../utils/export';
import { getTodayString } from '../utils/format';

const SINGLE_ROLE_ONLY = ['super_admin', 'mahasiswa', 'guest', 'calon_mahasiswa'];

const fallbackRoleOptions: { value: string; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'kaprodi', label: 'Kaprodi' },
  { value: 'wadir1', label: 'Wadir 1' },
  { value: 'wadir2', label: 'Wadir 2' },
  { value: 'wadir3', label: 'Wadir 3' },
  { value: 'direktur', label: 'Direktur' },
  { value: 'prodi', label: 'Admin Prodi' },
  { value: 'dosen', label: 'Dosen' },
  { value: 'plp', label: 'PLP / Teknisi Lab' },
  { value: 'instruktur', label: 'Instruktur' },
  { value: 'kemahasiswaan', label: 'Kemahasiswaan' },
  { value: 'lppm', label: 'LPPM' },
  { value: 'keuangan', label: 'Keuangan' },
  { value: 'mahasiswa', label: 'Mahasiswa' },
  { value: 'calon_mahasiswa', label: 'Calon Mahasiswa' },
  { value: 'guest', label: 'Guest' },
];

export default function Pengguna() {
  const toast = useToast();
  const auth = useAuth();
  const currentUser = () => auth.user();

  const hasScopeRoles = (role: string, roles?: string[]) => {
    const list = roles && roles.length > 0 ? roles : [role];
    return list.some((r) => r === 'admin' || r === 'prodi' || r === 'super_admin');
  };

  const { page, limit, setPage, setLimit, resetPage, search, setSearch } = usePagination();
  const [actionLoading, setActionLoading] = createSignal<number | null>(null);
  const [clearingEmail, setClearingEmail] = createSignal<string | null>(null);
  const [showImportModal, setShowImportModal] = createSignal(false);

  // New User Form Modal State
  const [showAddModal, setShowAddModal] = createSignal(false);
  const [newEmail, setNewEmail] = createSignal('');
  const [newNama, setNewNama] = createSignal('');
  const [newPassword, setNewPassword] = createSignal('');
  const [newRole, setNewRole] = createSignal('mahasiswa');
  const [newProdiIds, setNewProdiIds] = createSignal<number[]>([]);

  // Roles Modal State
  const [showRolesModal, setShowRolesModal] = createSignal(false);
  const [targetRolesUser, setTargetRolesUser] = createSignal<UserItem | null>(null);
  const [selectedRoles, setSelectedRoles] = createSignal<string[]>([]);

  // Scope Prodi Modal State
  const [showScopeModal, setShowScopeModal] = createSignal(false);
  const [targetScopeUser, setTargetScopeUser] = createSignal<UserItem | null>(null);
  const [selectedProdiIds, setSelectedProdiIds] = createSignal<number[]>([]);

  // Fetch Program Studi list
  const [prodis] = createResource(async () => {
    try {
      const res = await prodiController.getAll(undefined, 1, 100);
      return res.data;
    } catch {
      return [];
    }
  });

  // Fetch configurable role types (SuperAdmin excluded from config)
  const [roleTypes] = createResource(async () => {
    try {
      const res = await rbacController.getRoleTypes();
      return res.data;
    } catch {
      return null;
    }
  });

  const roleOptions = (): { value: string; label: string }[] => {
    const configured = roleTypes();
    if (configured && configured.length > 0) {
      return configured
        .filter((r: UserRoleType) => r.isActive && r.roleValue !== 'super_admin')
        .map((r: UserRoleType) => ({ value: r.roleValue, label: r.name }));
    }
    return fallbackRoleOptions;
  };

  const exportColumns: ExportColumn[] = [
    { header: 'ID', accessor: 'id' },
    { header: 'Nama', accessor: 'nama' },
    { header: 'Email', accessor: 'email' },
    { header: 'Role', accessor: 'role' },
  ];

  // Server-side sorting & filtering state
  const [sortBy, setSortBy] = createSignal('nama');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('asc');
  const [filterRole, setFilterRole] = createSignal('');
  const [filterStatus, setFilterStatus] = createSignal('');
  const [filterInvitationStatus, setFilterInvitationStatus] = createSignal('');

  // Multi-selection state
  const [selectedUserIds, setSelectedUserIds] = createSignal<number[]>([]);

  // Bulk Invitation Queue Modal State
  const [showBulkInviteModal, setShowBulkInviteModal] = createSignal(false);
  const [bulkInviteFilterRole, setBulkInviteFilterRole] = createSignal('');
  const [activeJobId, setActiveJobId] = createSignal<string | null>(null);
  const [jobProgress, setJobProgress] = createSignal<{
    total: number;
    processed: number;
    success: number;
    failed: number;
    status: string;
    errors: string[];
  } | null>(null);
  const [isSendingInvitations, setIsSendingInvitations] = createSignal(false);

  const toggleSort = (field: string) => {
    if (sortBy() === field) setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
    resetPage();
  };

  const handleFilterRole = (value: string) => {
    setFilterRole(value);
    resetPage();
  };

  const handleFilterStatus = (value: string) => {
    setFilterStatus(value);
    resetPage();
  };

  const handleFilterInvitationStatus = (value: string) => {
    setFilterInvitationStatus(value);
    resetPage();
  };

  const [usersRes, { refetch }] = createResource(
    () => ({
      page: page(),
      limit: limit(),
      search: search(),
      filterRole: filterRole(),
      filterStatus: filterStatus(),
      filterInvitationStatus: filterInvitationStatus(),
      sortBy: sortBy(),
      sortOrder: sortOrder(),
    }),
    ({ page, limit, search, filterRole, filterStatus, filterInvitationStatus, sortBy, sortOrder }) =>
      userController.getAll(page, limit, search, filterRole, filterStatus, filterInvitationStatus, sortBy, sortOrder),
  );

  const handleCreateUser = async (e: Event) => {
    e.preventDefault();
    try {
      await userController.createUser({
        email: newEmail(),
        nama: newNama(),
        password: newPassword(),
        role: newRole(),
        roles: [newRole()],
        prodiIds: newProdiIds(),
      });
      toast.showToast('Pengguna baru berhasil ditambahkan', 'success');
      setShowAddModal(false);
      setNewEmail('');
      setNewNama('');
      setNewPassword('');
      setNewRole('mahasiswa');
      setNewProdiIds([]);
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal menambahkan pengguna', 'error');
    }
  };

  const handleSaveScope = async () => {
    const user = targetScopeUser();
    if (!user) return;
    try {
      await userController.updateProdiScope(user.id, selectedProdiIds());
      toast.showToast('Cakupan program studi berhasil diperbarui', 'success');
      setShowScopeModal(false);
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal memperbarui cakupan prodi', 'error');
    }
  };

  const isRoleSelectionDisabled = (value: string) => {
    if (value === 'super_admin') return !auth.hasRole(['super_admin']);
    const selected = selectedRoles();
    if (selected.includes(value)) return false;
    // A single-role option cannot be added alongside other roles.
    if (selected.some((r) => SINGLE_ROLE_ONLY.includes(r))) return true;
    if (SINGLE_ROLE_ONLY.includes(value)) return selected.length > 0;
    return false;
  };

  const toggleRoleSelection = (value: string) => {
    const selected = selectedRoles();
    if (selected.includes(value)) {
      setSelectedRoles(selected.filter((x) => x !== value));
      return;
    }
    const next = [...selected, value];
    // Reject combinations that mix single-role with any other role.
    if (next.length > 1 && next.some((r) => SINGLE_ROLE_ONLY.includes(r))) return;
    setSelectedRoles(next);
  };

  const handleSaveRoles = async () => {
    const user = targetRolesUser();
    if (!user) return;
    setActionLoading(user.id);
    try {
      const res = await userController.updateRoles(user.id, selectedRoles());
      toast.showToast(res.message, 'success');
      setShowRolesModal(false);
      refetch();
    } catch (err: unknown) {
      toast.showToast((err as Error).message || 'Gagal memperbarui peran', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleActive = async (user: UserItem) => {
    if (user.id === currentUser()?.id) {
      toast.showToast('Anda tidak dapat menonaktifkan akun sendiri', 'error');
      return;
    }

    setActionLoading(user.id);
    try {
      const res = await userController.toggleActive(user.id);
      toast.showToast(res.message, 'success');
      refetch();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengubah status aktif', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleForcePasswordChange = async (user: UserItem) => {
    const targetState = !user.mustChangePassword;
    setActionLoading(user.id);
    try {
      const res = await userController.forcePasswordChange(user.id, targetState);
      toast.showToast(res.message, 'success');
      refetch();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengubah status wajib ganti password', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleClearRateLimit = async (email: string) => {
    if (!window.confirm(`Bersihkan rate limit login untuk ${email}?`)) return;
    setClearingEmail(email);
    try {
      const res = await authController.clearRateLimit(email);
      toast.showToast(res.message, 'success');
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membersihkan rate limit', 'error');
    } finally {
      setClearingEmail(null);
    }
  };

  const handleSendSingleInvite = async (user: UserItem) => {
    if (!user.email || !user.email.includes('@')) {
      toast.showToast('Pengguna tidak memiliki email valid', 'error');
      return;
    }
    setActionLoading(user.id);
    try {
      const res = await userController.sendSingleInvitation(user.id);
      toast.showToast(res.message, 'success');
      refetch();
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal mengirim undangan', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const pollJobProgress = (jobId: string) => {
    const timer = setInterval(async () => {
      try {
        const job = await userController.getInvitationJobStatus(jobId);
        setJobProgress({
          total: job.total,
          processed: job.processed,
          success: job.success,
          failed: job.failed,
          status: job.status,
          errors: job.errors,
        });

        if (job.status === 'completed' || job.status === 'failed') {
          clearInterval(timer);
          setIsSendingInvitations(false);
          refetch();
          toast.showToast(
            `Pengiriman undangan selesai: ${job.success} berhasil, ${job.failed} gagal.`,
            job.failed > 0 ? 'error' : 'success',
          );
        }
      } catch {
        clearInterval(timer);
        setIsSendingInvitations(false);
      }
    }, 1000);
  };

  const handleStartBatchInvite = async (useSelectedOnly = false) => {
    setIsSendingInvitations(true);
    setJobProgress(null);
    try {
      const payload: {
        userIds?: number[];
        filterRole?: string;
        filterInvitationStatus?: string;
        search?: string;
      } = {};
      if (useSelectedOnly && selectedUserIds().length > 0) {
        payload.userIds = selectedUserIds();
      } else {
        if (bulkInviteFilterRole()) payload.filterRole = bulkInviteFilterRole();
        if (search()) payload.search = search();
        payload.filterInvitationStatus = 'belum_dikirim';
      }

      const res = await userController.sendBatchInvitations(payload);
      setActiveJobId(res.jobId);
      setShowBulkInviteModal(true);
      toast.showToast(res.message, 'info');
      setSelectedUserIds([]);
      pollJobProgress(res.jobId);
    } catch (err: unknown) {
      setIsSendingInvitations(false);
      toast.showToast(err instanceof Error ? err.message : 'Gagal memulai pengiriman massal', 'error');
    }
  };

  const isAllCurrentPageSelected = () => {
    const list = usersRes()?.data || [];
    if (list.length === 0) return false;
    return list.every((u) => selectedUserIds().includes(u.id));
  };

  const toggleSelectAllCurrentPage = () => {
    const list = usersRes()?.data || [];
    if (isAllCurrentPageSelected()) {
      const pageIds = new Set(list.map((u) => u.id));
      setSelectedUserIds(selectedUserIds().filter((id) => !pageIds.has(id)));
    } else {
      const combined = new Set([...selectedUserIds(), ...list.map((u) => u.id)]);
      setSelectedUserIds(Array.from(combined));
    }
  };

  const toggleSelectUser = (userId: number) => {
    if (selectedUserIds().includes(userId)) {
      setSelectedUserIds(selectedUserIds().filter((id) => id !== userId));
    } else {
      setSelectedUserIds([...selectedUserIds(), userId]);
    }
  };

  const [impersonatingUser, setImpersonatingUser] = createSignal<UserItem | null>(null);
  const [showImpersonateModal, setShowImpersonateModal] = createSignal(false);
  const [isSubmittingImpersonate, setIsSubmittingImpersonate] = createSignal(false);

  const handleStartImpersonate = async () => {
    const target = impersonatingUser();
    if (!target) return;
    setIsSubmittingImpersonate(true);
    try {
      const res = await userController.impersonate(target.id);
      toast.showToast(res.message, 'success');
      setShowImpersonateModal(false);
      if (res.user) {
        auth.login(res.user as unknown as import('../contexts/AuthContext').User);
      }
      window.location.href = '/dashboard';
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal melakukan penyamaran', 'error');
    } finally {
      setIsSubmittingImpersonate(false);
    }
  };

  let debounceTimer: ReturnType<typeof setTimeout>;
  const handleSearchInput = (e: Event) => {
    clearTimeout(debounceTimer);
    const val = (e.currentTarget as HTMLInputElement).value;
    debounceTimer = setTimeout(() => {
      resetPage();
      setSearch(val);
    }, 400);
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="flex flex-col gap-1">
            <h1 class="text-2xl font-extrabold text-secondary-800 tracking-tight dark:text-white">
              Manajemen Pengguna
            </h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-200">
              Aktivasi akun, pencarian, manajemen cakupan prodi, dan otorisasi peran (role) pengguna SIMAK.
            </p>
          </div>

          <div class="flex items-center gap-3 w-full md:w-auto flex-wrap">
            <div class="w-full md:w-64">
              <input
                type="text"
                placeholder="Cari nama, email, atau role..."
                onInput={handleSearchInput}
                class="w-full rounded-lg border border-secondary-300 bg-white px-4 py-2 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              />
            </div>
            <div class="w-full md:w-44">
              <select
                value={filterRole()}
                onChange={(e) => handleFilterRole(e.currentTarget.value)}
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              >
                <option value="">Role: Semua</option>
                <Show when={auth.hasRole(['super_admin'])}>
                  <option value="super_admin">Super Admin</option>
                </Show>
                <For each={roleOptions()}>{(opt) => <option value={opt.value}>{opt.label}</option>}</For>
              </select>
            </div>
            <div class="w-full md:w-44">
              <select
                value={filterStatus()}
                onChange={(e) => handleFilterStatus(e.currentTarget.value)}
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              >
                <option value="">Status: Semua</option>
                <option value="active">Aktif</option>
                <option value="inactive">Belum Aktif</option>
              </select>
            </div>
            <div class="w-full md:w-48">
              <select
                value={filterInvitationStatus()}
                onChange={(e) => handleFilterInvitationStatus(e.currentTarget.value)}
                class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              >
                <option value="">Undangan: Semua</option>
                <option value="belum_dikirim">Belum Dikirim</option>
                <option value="terkirim">Terkirim (Menunggu)</option>
                <option value="teraktivasi">Teraktivasi</option>
                <option value="kedaluwarsa">Kedaluwarsa</option>
              </select>
            </div>
            <Button variant="primary" onClick={() => setShowAddModal(true)}>
              + Tambah Pengguna
            </Button>
            <Button
              variant="secondary"
              class="!border-action/30 !text-action hover:!bg-action-50 dark:hover:!bg-brand-900/20"
              onClick={() => {
                setBulkInviteFilterRole('');
                setShowBulkInviteModal(true);
              }}
            >
              ✉️ Undangan Massal
            </Button>
            <ExportButtonGroup
              onFetchAll={async () => {
                const res = await userController.getAll(
                  1,
                  10000,
                  search(),
                  filterRole(),
                  filterStatus(),
                  filterInvitationStatus(),
                  sortBy(),
                  sortOrder(),
                );
                return res.data;
              }}
              columns={exportColumns}
              filename={`Pengguna_${getTodayString()}`}
              title="Daftar Pengguna"
              subtitle="Data Pengguna SIMAK Vokasi"
            />
            <Button variant="secondary" onClick={() => setShowImportModal(true)}>
              📥 Impor Pengguna
            </Button>
          </div>
        </div>

        {/* Floating Batch Selection Bar */}
        <Show when={selectedUserIds().length > 0}>
          <div class="sticky top-20 z-20 flex items-center justify-between gap-4 p-4 bg-white/95 dark:bg-secondary-900/95 backdrop-blur-md rounded-2xl border border-action/30 shadow-lg shadow-action/5 animate-in fade-in slide-in-from-top-2">
            <div class="flex items-center gap-3">
              <span class="inline-flex items-center justify-center w-7 h-7 rounded-full bg-action text-white text-xs font-bold">
                {selectedUserIds().length}
              </span>
              <span class="text-sm font-semibold text-secondary-800 dark:text-secondary-100">pengguna dipilih</span>
            </div>
            <div class="flex items-center gap-2">
              <Button variant="secondary" class="!py-1.5 !px-3 text-xs" onClick={() => setSelectedUserIds([])}>
                Batal
              </Button>
              <Button
                variant="primary"
                class="!py-1.5 !px-4 text-xs font-semibold !rounded-full shadow-sm"
                disabled={isSendingInvitations()}
                onClick={() => handleStartBatchInvite(true)}
              >
                {isSendingInvitations() ? 'Mengirim...' : `✉️ Kirim Undangan (${selectedUserIds().length})`}
              </Button>
            </div>
          </div>
        </Show>

        <ImportCsvModal
          show={showImportModal()}
          onClose={() => setShowImportModal(false)}
          importUrl="/users/import"
          templateHeaders={['email', 'nama', 'role']}
          title="Pengguna"
          onSuccess={() => refetch()}
        />

        <Suspense fallback={<TableLoadingFallback />}>
          <Show when={usersRes()}>
            <div class="bg-white rounded-xl border border-secondary-100 overflow-hidden dark:bg-secondary-900 dark:border-secondary-800">
              <Table
                headers={[
                  <div class="flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected()}
                      onChange={toggleSelectAllCurrentPage}
                      class="rounded border-secondary-300 text-action focus:ring-action h-4 w-4"
                      aria-label="Pilih semua pengguna di halaman ini"
                    />
                  </div>,
                  <SortableHeader field="nama" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                    Nama
                  </SortableHeader>,
                  <SortableHeader field="email" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                    Email
                  </SortableHeader>,
                  <SortableHeader field="role" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                    Role / Peran
                  </SortableHeader>,
                  'Scope Prodi',
                  'Status Akun',
                  <SortableHeader
                    field="invitationStatus"
                    sortBy={sortBy()}
                    sortOrder={sortOrder()}
                    onSort={toggleSort}
                  >
                    Status Undangan
                  </SortableHeader>,
                  'Aksi',
                ]}
              >
                <For each={usersRes()?.data || []}>
                  {(user) => (
                    <tr class="hover:bg-secondary-50/50 transition-colors dark:hover:bg-secondary-800/50">
                      <td class="whitespace-nowrap px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={selectedUserIds().includes(user.id)}
                          onChange={() => toggleSelectUser(user.id)}
                          class="rounded border-secondary-300 text-action focus:ring-action h-4 w-4"
                          aria-label={`Pilih ${user.nama}`}
                        />
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 font-semibold text-secondary-800 dark:text-white">
                        {user.nama}
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 text-secondary-500 dark:text-secondary-200">
                        {user.email}
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 text-secondary-600 dark:text-secondary-200">
                        <div class="flex items-center gap-1.5 flex-wrap max-w-[240px]">
                          <For each={user.roles || [user.role]}>
                            {(r) => (
                              <span class="inline-flex items-center rounded-md bg-action-50 px-2 py-0.5 text-[11px] font-semibold text-action ring-1 ring-inset ring-brand-700/10 dark:bg-brand-900/30 dark:text-brand-300">
                                {r === 'super_admin'
                                  ? 'Super Admin'
                                  : r === 'prodi'
                                    ? 'Admin Prodi'
                                    : r.charAt(0).toUpperCase() + r.slice(1).replace('_', ' ')}
                              </span>
                            )}
                          </For>
                          <Button
                            variant="secondary"
                            class="!py-0.5 !px-1.5 !text-[10px]"
                            disabled={user.id === currentUser()?.id}
                            onClick={() => {
                              setTargetRolesUser(user);
                              setSelectedRoles(user.roles || [user.role]);
                              setShowRolesModal(true);
                            }}
                          >
                            ✎ Edit
                          </Button>
                        </div>
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 text-xs">
                        <Show
                          when={hasScopeRoles(user.role, user.roles)}
                          fallback={<span class="text-secondary-400 font-mono">-</span>}
                        >
                          <div class="flex items-center gap-1 flex-wrap max-w-xs">
                            <Show
                              when={(user.prodiIds || []).length > 0}
                              fallback={<span class="text-secondary-400 italic">Semua / Belum diatur</span>}
                            >
                              <For each={user.prodiIds || []}>
                                {(pId) => {
                                  const pr = (prodis() || []).find((p) => p.id === pId);
                                  return (
                                    <span class="inline-flex items-center rounded-md bg-action-50 px-2 py-0.5 text-xs font-semibold text-action ring-1 ring-inset ring-brand-700/10 dark:bg-brand-900/30 dark:text-brand-300">
                                      {pr?.kode || pId}
                                    </span>
                                  );
                                }}
                              </For>
                            </Show>
                            <Button
                              variant="secondary"
                              class="!py-0.5 !px-1.5 !text-[10px]"
                              onClick={() => {
                                setTargetScopeUser(user);
                                setSelectedProdiIds(user.prodiIds || []);
                                setShowScopeModal(true);
                              }}
                            >
                              ⚙️ Edit Scope
                            </Button>
                          </div>
                        </Show>
                      </td>
                      <td class="whitespace-nowrap px-6 py-4">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <Show
                            when={user.isActive}
                            fallback={
                              <span class="inline-flex items-center rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/10 dark:bg-red-900/30 dark:text-red-400">
                                Belum Aktif
                              </span>
                            }
                          >
                            <span class="inline-flex items-center rounded-md bg-action-50 px-2 py-1 text-xs font-medium text-action ring-1 ring-inset ring-emerald-600/10 dark:bg-action-ondark/30 dark:text-action dark:text-action-ondark">
                              Aktif
                            </span>
                          </Show>
                          <Show when={user.mustChangePassword}>
                            <span class="inline-flex items-center rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-900/30 dark:text-amber-400">
                              Wajib Ganti PW
                            </span>
                          </Show>
                        </div>
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 text-xs">
                        <Show
                          when={user.invitationStatus === 'teraktivasi'}
                          fallback={
                            <Show
                              when={user.invitationStatus === 'terkirim'}
                              fallback={
                                <Show
                                  when={user.invitationStatus === 'kedaluwarsa'}
                                  fallback={
                                    <Show
                                      when={user.invitationStatus === 'gagal'}
                                      fallback={
                                        <span class="inline-flex items-center rounded-md bg-secondary-100 px-2 py-1 text-xs font-medium text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                                          Belum Dikirim
                                        </span>
                                      }
                                    >
                                      <span
                                        class="inline-flex items-center rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20 dark:bg-rose-900/30 dark:text-rose-400"
                                        title="Pengiriman email gagal"
                                      >
                                        Gagal Dikirim
                                      </span>
                                    </Show>
                                  }
                                >
                                  <span class="inline-flex items-center rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-900/30 dark:text-amber-400">
                                    Kedaluwarsa
                                  </span>
                                </Show>
                              }
                            >
                              <span
                                class="inline-flex items-center rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-900/30 dark:text-blue-300"
                                title={user.invitationSentAt ? `Dikirim: ${user.invitationSentAt}` : undefined}
                              >
                                Terkirim (Menunggu)
                              </span>
                            </Show>
                          }
                        >
                          <span class="inline-flex items-center rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-900/30 dark:text-emerald-400">
                            Teraktivasi
                          </span>
                        </Show>
                      </td>
                      <td class="whitespace-nowrap px-6 py-4 text-sm font-medium">
                        <DropdownMenu
                          triggerAriaLabel={`Aksi untuk ${user.nama}`}
                          trigger={
                            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-width="2"
                                d="M12 6.75a.75.75 0 110-1.5.75.75 0 010 1.5zM12 12.75a.75.75 0 110-1.5.75.75 0 010 1.5zM12 18.75a.75.75 0 110-1.5.75.75 0 010 1.5z"
                              />
                            </svg>
                          }
                          position="right"
                          items={[
                            {
                              label: user.isActive ? 'Nonaktifkan' : 'Aktifkan',
                              icon: '⏻',
                              danger: user.isActive,
                              disabled: actionLoading() === user.id || user.id === currentUser()?.id,
                              loading: actionLoading() === user.id,
                              onClick: () => handleToggleActive(user),
                            },
                            {
                              label: user.mustChangePassword ? 'Batalkan Wajib PW' : 'Wajibkan Ganti PW',
                              icon: '🔑',
                              disabled: actionLoading() === user.id || user.id === currentUser()?.id,
                              loading: actionLoading() === user.id,
                              onClick: () => handleForcePasswordChange(user),
                            },
                            {
                              label:
                                user.invitationStatus === 'belum_dikirim' ? 'Kirim Undangan' : 'Kirim Ulang Undangan',
                              icon: '✉️',
                              disabled: actionLoading() === user.id || !user.email,
                              loading: actionLoading() === user.id,
                              onClick: () => handleSendSingleInvite(user),
                            },
                            {
                              separator: true,
                            },
                            {
                              label: 'Reset Password',
                              icon: '🔄',
                              disabled: user.id === currentUser()?.id,
                              onClick: async () => {
                                const newPw = prompt('Masukkan password baru (min 6 karakter):');
                                if (!newPw || newPw.length < 6) return;
                                try {
                                  const res = await userController.resetPassword(user.id, newPw);
                                  toast.showToast(res.message, 'success');
                                  refetch();
                                } catch (err: unknown) {
                                  toast.showToast((err as Error).message, 'error');
                                }
                              },
                            },
                            {
                              label: 'Bersihkan Rate Limit',
                              icon: '🧹',
                              disabled: clearingEmail() === user.email,
                              loading: clearingEmail() === user.email,
                              onClick: () => handleClearRateLimit(user.email),
                            },
                            ...(auth.hasRole(['super_admin', 'admin'])
                              ? ([
                                  {
                                    separator: true,
                                  },
                                  {
                                    label: 'Masuk Sebagai Pengguna',
                                    icon: '🎭',
                                    disabled:
                                      user.id === currentUser()?.id ||
                                      !user.isActive ||
                                      user.role === 'super_admin' ||
                                      (user.roles || []).includes('super_admin') ||
                                      (!auth.hasRole(['super_admin']) &&
                                        (user.role === 'admin' || (user.roles || []).includes('admin'))),
                                    onClick: () => {
                                      setImpersonatingUser(user);
                                      setShowImpersonateModal(true);
                                    },
                                  },
                                ] as import('../components/ui/DropdownMenu').DropdownMenuItem[])
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  )}
                </For>
                <Show when={(usersRes()?.data.length ?? 0) === 0}>
                  <tr>
                    <td colspan="6" class="px-6 py-10 text-center text-secondary-400 dark:text-secondary-200">
                      Tidak ada pengguna ditemukan.
                    </td>
                  </tr>
                </Show>
              </Table>

              <Pagination
                currentPage={page()}
                totalPages={usersRes()?.meta?.totalPages || 1}
                total={usersRes()?.meta?.total || 0}
                limit={limit()}
                onPageChange={setPage}
                onLimitChange={setLimit}
              />
            </div>
          </Show>
        </Suspense>
      </div>

      {/* Modal Tambah Pengguna Baru */}
      <Modal title="Tambah Pengguna Baru" show={showAddModal()} onClose={() => setShowAddModal(false)}>
        <form onSubmit={handleCreateUser} class="flex flex-col gap-4">
          <Input
            label="Nama Lengkap"
            placeholder="Masukkan nama pengguna"
            value={newNama()}
            onInput={(e) => setNewNama(e.currentTarget.value)}
            required
          />
          <Input
            label="Email"
            type="email"
            placeholder="nama@domain.ac.id"
            value={newEmail()}
            onInput={(e) => setNewEmail(e.currentTarget.value)}
            required
          />
          <Input
            label="Password awal"
            type="password"
            placeholder="Min 6 karakter"
            value={newPassword()}
            onInput={(e) => setNewPassword(e.currentTarget.value)}
            required
          />
          <div>
            <label class="block text-xs font-semibold text-secondary-600 mb-1 dark:text-secondary-200">
              Role / Peran
            </label>
            <select
              class="w-full rounded-lg border border-secondary-300 bg-white px-3 py-2 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              value={newRole()}
              onChange={(e) => setNewRole(e.currentTarget.value)}
            >
              <Show when={auth.hasRole(['super_admin'])}>
                <option value="super_admin">Super Admin</option>
              </Show>
              <For each={roleOptions()}>{(opt) => <option value={opt.value}>{opt.label}</option>}</For>
            </select>
          </div>

          <Show when={newRole() === 'admin' || newRole() === 'prodi'}>
            <div>
              <label class="block text-xs font-semibold text-secondary-600 mb-1 dark:text-secondary-200">
                Cakupan Multi-Prodi
              </label>
              <div class="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto border p-2 rounded-lg dark:border-secondary-700">
                <For each={prodis() || []}>
                  {(pr) => (
                    <label class="flex items-center gap-2 text-xs text-secondary-700 dark:text-secondary-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProdiIds().includes(pr.id)}
                        onChange={(e) => {
                          if (e.currentTarget.checked) {
                            setNewProdiIds([...newProdiIds(), pr.id]);
                          } else {
                            setNewProdiIds(newProdiIds().filter((id) => id !== pr.id));
                          }
                        }}
                      />
                      <span>
                        [{pr.kode}] {pr.nama}
                      </span>
                    </label>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div class="flex justify-end gap-3 mt-4">
            <Button variant="secondary" onClick={() => setShowAddModal(false)} type="button">
              Batal
            </Button>
            <Button variant="primary" type="submit">
              Simpan Pengguna
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Scope Prodi */}
      <Modal
        title={`Atur Scope Multi-Prodi — ${targetScopeUser()?.nama || ''}`}
        show={showScopeModal()}
        onClose={() => setShowScopeModal(false)}
      >
        <div class="flex flex-col gap-4">
          <p class="text-xs text-secondary-500 dark:text-secondary-200">
            Pilih satu atau beberapa program studi yang masuk ke dalam cakupan akses pengguna ini:
          </p>
          <div class="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto border p-3 rounded-lg dark:border-secondary-700">
            <For each={prodis() || []}>
              {(pr) => (
                <label class="flex items-center gap-3 text-sm text-secondary-800 dark:text-secondary-200 cursor-pointer p-1.5 hover:bg-secondary-50 rounded dark:hover:bg-secondary-800">
                  <input
                    type="checkbox"
                    checked={selectedProdiIds().includes(pr.id)}
                    onChange={(e) => {
                      if (e.currentTarget.checked) {
                        setSelectedProdiIds([...selectedProdiIds(), pr.id]);
                      } else {
                        setSelectedProdiIds(selectedProdiIds().filter((id) => id !== pr.id));
                      }
                    }}
                    class="rounded text-action focus:ring-action-focus h-4 w-4"
                  />
                  <div>
                    <span class="font-bold">[{pr.kode}]</span> {pr.nama} ({pr.jenjang})
                  </div>
                </label>
              )}
            </For>
          </div>
          <div class="flex justify-end gap-3 mt-2">
            <Button variant="secondary" onClick={() => setShowScopeModal(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleSaveScope}>
              Simpan Scope
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Atur Multi Peran */}
      <Modal
        title={`Atur Peran — ${targetRolesUser()?.nama || ''}`}
        show={showRolesModal()}
        onClose={() => setShowRolesModal(false)}
      >
        <div class="flex flex-col gap-3">
          <p class="text-xs text-secondary-500 dark:text-secondary-200">
            Pilih satu atau beberapa peran. Role Mahasiswa/Guest/Calon Mahasiswa tidak dapat dikombinasikan dengan role
            lain.
          </p>
          <div class="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto border p-3 rounded-lg dark:border-secondary-700">
            <For each={roleOptions()}>
              {(r) => (
                <label class="flex items-center gap-2.5 text-sm text-secondary-800 dark:text-secondary-200 cursor-pointer p-1.5 hover:bg-secondary-50 rounded dark:hover:bg-secondary-800">
                  <input
                    type="checkbox"
                    checked={selectedRoles().includes(r.value)}
                    disabled={isRoleSelectionDisabled(r.value)}
                    onChange={() => toggleRoleSelection(r.value)}
                    class="rounded text-action focus:ring-action-focus h-4 w-4 disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                  <span class={isRoleSelectionDisabled(r.value) ? 'opacity-50' : ''}>{r.label}</span>
                </label>
              )}
            </For>
          </div>
          <div class="flex justify-end gap-3 mt-2">
            <Button variant="secondary" onClick={() => setShowRolesModal(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleSaveRoles} disabled={selectedRoles().length === 0}>
              Simpan Peran
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Konfirmasi Masuk Sebagai Pengguna (Impersonation) */}
      <Modal
        title="Konfirmasi Masuk Sebagai Pengguna"
        show={showImpersonateModal()}
        onClose={() => {
          if (!isSubmittingImpersonate()) setShowImpersonateModal(false);
        }}
      >
        <div class="flex flex-col gap-4">
          <div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex items-start gap-3 text-amber-850 dark:text-amber-200 text-xs leading-relaxed">
            <span class="text-lg shrink-0 mt-0.5">⚠️</span>
            <div>
              <p class="font-semibold text-amber-900 dark:text-amber-100 mb-1">Perhatian Keamanan & Audit</p>
              <p>
                Anda akan masuk ke dalam sesi pengguna ini untuk keperluan pengujian atau investigasi masalah. Semua
                aksi yang Anda lakukan akan tercatat di log audit sistem. Anda dapat kembali ke akun Super Admin kapan
                saja melalui tombol di bagian atas layar.
              </p>
            </div>
          </div>

          <div class="border rounded-xl p-3.5 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/20 text-xs space-y-1.5">
            <div class="flex justify-between">
              <span class="text-secondary-500 dark:text-secondary-400">Nama Pengguna:</span>
              <span class="font-semibold text-secondary-900 dark:text-white">{impersonatingUser()?.nama}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-secondary-500 dark:text-secondary-400">Email:</span>
              <span class="font-mono text-secondary-900 dark:text-white">{impersonatingUser()?.email}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-secondary-500 dark:text-secondary-400">Peran Sistem:</span>
              <span class="capitalize font-medium text-action dark:text-action-ondark">
                {impersonatingUser()?.role?.replace('_', ' ')}
              </span>
            </div>
          </div>

          <div class="flex justify-end gap-3 mt-1">
            <Button
              variant="secondary"
              disabled={isSubmittingImpersonate()}
              onClick={() => setShowImpersonateModal(false)}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              loading={isSubmittingImpersonate()}
              disabled={isSubmittingImpersonate()}
              onClick={handleStartImpersonate}
            >
              Masuk Sebagai Pengguna
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Kirim Undangan Massal & Monitoring Antrean (Queue) */}
      <Modal
        title="Kirim Undangan Aktivasi Massal"
        show={showBulkInviteModal()}
        onClose={() => {
          if (!isSendingInvitations()) {
            setShowBulkInviteModal(false);
            setJobProgress(null);
            setActiveJobId(null);
          }
        }}
      >
        <div class="flex flex-col gap-4">
          <Show when={!activeJobId()}>
            <div class="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50 flex items-start gap-3 text-xs leading-relaxed text-blue-900 dark:text-blue-200">
              <span class="text-lg shrink-0 mt-0.5">ℹ️</span>
              <div>
                <p class="font-semibold mb-1">Pengiriman Undangan Melalui Antrean Latar Belakang</p>
                <p>
                  Sistem akan mengirimkan link aktivasi akun & penetapan password ke email masing-masing pengguna.
                  Proses berjalan bertahap di antrean server untuk memastikan seluruh email terkirim dengan andal.
                </p>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-secondary-700 dark:text-secondary-300 mb-1.5">
                Target Role Pengguna (Opsional)
              </label>
              <select
                value={bulkInviteFilterRole()}
                onChange={(e) => setBulkInviteFilterRole(e.currentTarget.value)}
                class="w-full rounded-xl border border-secondary-300 bg-white px-3.5 py-2.5 text-sm text-secondary-900 focus:border-action focus:outline-none dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
              >
                <option value="">Semua Role (yang belum dikirim)</option>
                <For each={roleOptions()}>{(opt) => <option value={opt.value}>{opt.label}</option>}</For>
              </select>
              <p class="mt-1 text-[11px] text-secondary-500">
                Secara default, undangan dikirim ke akun berstatus <strong>Belum Dikirim</strong> atau{' '}
                <strong>Gagal Dikirim</strong>.
              </p>
              <Show when={search()}>
                <div class="mt-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300">
                  🔍 Menyaring berdasarkan pencarian aktif: <strong>"{search()}"</strong>
                </div>
              </Show>
            </div>

            <div class="flex justify-end gap-3 mt-3">
              <Button
                variant="secondary"
                disabled={isSendingInvitations()}
                onClick={() => setShowBulkInviteModal(false)}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                loading={isSendingInvitations()}
                disabled={isSendingInvitations()}
                onClick={() => handleStartBatchInvite(false)}
              >
                Mulai Kirim Undangan
              </Button>
            </div>
          </Show>

          {/* Real-time Progress Bar State */}
          <Show when={activeJobId()}>
            <div class="py-2 space-y-4">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-secondary-700 dark:text-secondary-200">
                  {jobProgress()?.status === 'completed'
                    ? 'Pengiriman Selesai'
                    : jobProgress()?.status === 'failed'
                      ? 'Pengiriman Terhenti'
                      : 'Sedang Mengirim Email...'}
                </span>
                <span class="font-mono text-secondary-500">
                  {jobProgress()?.processed || 0} / {jobProgress()?.total || 0}
                </span>
              </div>

              {/* Progress bar container */}
              <div class="w-full h-3 bg-secondary-100 dark:bg-secondary-800 rounded-full overflow-hidden">
                <div
                  class="h-full bg-action transition-all duration-300 rounded-full"
                  style={{
                    width: `${
                      jobProgress()?.total
                        ? Math.round(((jobProgress()?.processed || 0) / (jobProgress()?.total || 1)) * 100)
                        : 5
                    }%`,
                  }}
                />
              </div>

              {/* Stats badges */}
              <div class="grid grid-cols-2 gap-2 text-center text-xs pt-1">
                <div class="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/50">
                  <p class="text-emerald-600 dark:text-emerald-400 font-bold text-lg">{jobProgress()?.success || 0}</p>
                  <p class="text-secondary-600 dark:text-secondary-400 text-[11px]">Berhasil Terkirim</p>
                </div>
                <div class="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200/50">
                  <p class="text-red-600 dark:text-red-400 font-bold text-lg">{jobProgress()?.failed || 0}</p>
                  <p class="text-secondary-600 dark:text-secondary-400 text-[11px]">Gagal / Error</p>
                </div>
              </div>

              {/* Error list display if any */}
              <Show when={(jobProgress()?.errors || []).length > 0}>
                <div class="p-3 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 text-[11px] max-h-32 overflow-y-auto space-y-1 text-red-600 dark:text-red-400">
                  <For each={jobProgress()?.errors}>{(err) => <div>• {err}</div>}</For>
                </div>
              </Show>

              <Show when={jobProgress()?.status === 'completed' || jobProgress()?.status === 'failed'}>
                <div class="flex justify-end pt-2">
                  <Button
                    variant="primary"
                    class="!rounded-full px-6"
                    onClick={() => {
                      setShowBulkInviteModal(false);
                      setActiveJobId(null);
                      setJobProgress(null);
                    }}
                  >
                    Tutup
                  </Button>
                </div>
              </Show>
            </div>
          </Show>
        </div>
      </Modal>
    </MainLayout>
  );
}
