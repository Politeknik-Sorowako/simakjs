import { createEffect, createResource, createSignal, For, onCleanup, Show, Suspense } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { PieChart, StatCard } from '../components/charts';
import { PaymentModal } from '../components/keuangan/PaymentModal';
import { MainLayout } from '../components/MainLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { SortableHeader } from '../components/ui/SortableHeader';
import { Table } from '../components/ui/Table';
import { TableLoadingFallback } from '../components/ui/TableLoadingFallback';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { PaymentOrder, paymentController } from '../controllers/paymentController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';
import { systemController } from '../controllers/systemController';
import { SkemaTarif, Tagihan, TransaksiPembayaran, tagihanController } from '../controllers/tagihanController';
import { usePagination } from '../hooks/usePagination';

export default function KeuanganDashboard() {
  const toast = useToast();
  const auth = useAuth();
  const role = () => auth.user()?.role;
  // Kop surat global — modal cetak Invoice & Receipt.
  const [kop] = createResource(() => systemController.getKop().catch(() => null));

  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(searchDebounceTimer));

  const [statusFilter, setStatusFilter] = createSignal('');
  const [prodiFilter, setProdiFilter] = createSignal('');
  const { page, limit, setPage, setLimit, resetPage } = usePagination();
  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  const [isGenerating, setIsGenerating] = createSignal(false);
  const [isCleaningDuplicates, setIsCleaningDuplicates] = createSignal(false);
  const [selectedTagihanIds, setSelectedTagihanIds] = createSignal<number[]>([]);
  const [isBatchDeleting, setIsBatchDeleting] = createSignal(false);

  // Modal & Printing Signals
  const [showGenerateModal, setShowGenerateModal] = createSignal(false);
  const [generateNominal, setGenerateNominal] = createSignal(5000000);

  const [showPayModal, setShowPayModal] = createSignal(false);
  const [selectedTagihan, setSelectedTagihan] = createSignal<Tagihan | null>(null);
  const [payNominal, setPayNominal] = createSignal(0);
  const [payNotes, setPayNotes] = createSignal('');

  const [showPrintInvoice, setShowPrintInvoice] = createSignal(false);
  const [showPrintReceipt, setShowPrintReceipt] = createSignal(false);
  const [selectedPrintItem, setSelectedPrintItem] = createSignal<Tagihan | null>(null);

  const [showEditModal, setShowEditModal] = createSignal(false);
  const [editNominal, setEditNominal] = createSignal(0);

  // Modal Skema Tarif Signals
  const [showTarifModal, setShowTarifModal] = createSignal(false);
  const [tarifList, { refetch: refetchTarif }] = createResource(
    () => showTarifModal(),
    async (isOpen) => {
      if (!isOpen) return { data: [] };
      return await tagihanController.getAllTarif();
    },
  );
  const [prodis] = createResource(() => prodiController.getAll('', 1, 100));
  const [newTarifAngkatan, setNewTarifAngkatan] = createSignal('');
  const [newTarifProdi, setNewTarifProdi] = createSignal<number | null>(null);
  const [newTarifPeriode, setNewTarifPeriode] = createSignal('');
  const [newTarifNominal, setNewTarifNominal] = createSignal(5000000);
  const [tarifT1Nominal, setTarifT1Nominal] = createSignal('');
  const [tarifT1Tanggal, setTarifT1Tanggal] = createSignal('');
  const [tarifT2Nominal, setTarifT2Nominal] = createSignal('');
  const [tarifT2Tanggal, setTarifT2Tanggal] = createSignal('');
  const [editingTarifId, setEditingTarifId] = createSignal<number | null>(null);
  const [tarifFormError, setTarifFormError] = createSignal('');

  // Modal Riwayat Transaksi & Void Signals
  const [showRiwayatModal, setShowRiwayatModal] = createSignal(false);
  const [riwayatTagihanId, setRiwayatTagihanId] = createSignal<number | null>(null);
  const [riwayatTransactions, { refetch: refetchRiwayat }] = createResource(
    () => riwayatTagihanId(),
    async (tagId) => {
      if (!tagId) return { data: [] };
      return await tagihanController.getRiwayatTransaksi(tagId);
    },
  );
  const [riwayatAngsuran, { refetch: refetchAngsuran }] = createResource(
    () => riwayatTagihanId(),
    async (tagId) => {
      if (!tagId) return { data: [] };
      return await tagihanController.getAngsuran(tagId);
    },
  );
  const [voidNotes, setVoidNotes] = createSignal('');

  // Tab & Online Payment Signals
  const [activeTab, setActiveTab] = createSignal<'tagihan' | 'verifikasi'>('tagihan');
  const [showOnlinePayModal, setShowOnlinePayModal] = createSignal(false);
  const [onlinePayItem, setOnlinePayItem] = createSignal<Tagihan | null>(null);

  // Verification Queue Signals (Admin Keuangan)
  const [verifPage, setVerifPage] = createSignal(1);
  const [verifStatus, setVerifStatus] = createSignal('pending');
  const [verifKategori, setVerifKategori] = createSignal('all');
  const [verifSearch, setVerifSearch] = createSignal('');
  const [previewProofOrder, setPreviewProofOrder] = createSignal<PaymentOrder | null>(null);
  const [rejectModalOrder, setRejectModalOrder] = createSignal<PaymentOrder | null>(null);
  const [rejectReason, setRejectReason] = createSignal('');
  const [isVerifying, setIsVerifying] = createSignal(false);

  const [verificationQueue, { refetch: refetchQueue }] = createResource(
    () => ({
      page: verifPage(),
      status: verifStatus(),
      kategori: verifKategori(),
      search: verifSearch(),
      tab: activeTab(),
    }),
    async ({ page, status, kategori, search, tab }) => {
      if (tab !== 'verifikasi') return { data: [], meta: { total: 0, page: 1, limit: 15, totalPages: 0 } };
      return await paymentController.getVerificationQueue({ page, limit: 15, status, kategori, search });
    },
  );

  // Fetch Periodes for Select Options
  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));

  createEffect(() => {
    const list = periodes()?.data;
    if (list && list.length > 0 && !selectedPeriode()) {
      const aktif = list.find((p) => p.aktif);
      setSelectedPeriode(aktif ? aktif.id : list[0].id);
    }
  });

  // Fetch Tagihan
  const [tagihanData, { refetch }] = createResource(
    () => ({
      search: debouncedSearch(),
      status: statusFilter(),
      page: page(),
      limit: limit(),
      periodeId: selectedPeriode(),
      prodiId: prodiFilter(),
    }),
    async ({ search, status, page, limit, periodeId, prodiId }) => {
      try {
        return await tagihanController.getAll(search, status || undefined, page, limit, {
          periodeId: periodeId || undefined,
          programStudiId: prodiId ? Number(prodiId) : undefined,
        });
      } catch (e: unknown) {
        toast.showToast((e as Error).message || 'Gagal memuat data tagihan', 'error');
        throw e;
      }
    },
  );

  // Summary agregat per periode & prodi (dari endpoint stats)
  const [stats, { refetch: refetchStats }] = createResource(
    () => ({
      periodeId: selectedPeriode(),
      prodiId: prodiFilter(),
    }),
    async ({ periodeId, prodiId }) => {
      if (!periodeId) return null;
      try {
        return await tagihanController.getStats(periodeId, prodiId ? Number(prodiId) : undefined);
      } catch {
        return null;
      }
    },
  );

  // Reset halaman saat filter periode/prodi berubah
  createEffect(() => {
    selectedPeriode();
    prodiFilter();
    resetPage();
  });

  const [sortBy, setSortBy] = createSignal('mahasiswa');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('asc');
  const toggleSort = (field: string) => {
    if (sortBy() === field) setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };
  const sortedData = () => {
    const data = tagihanData()?.data || [];
    return [...data].sort((a, b) => {
      const aVal = (a as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const bVal = (b as unknown as Record<string, unknown>)[sortBy()] ?? '';
      const cmp = String(aVal).localeCompare(String(bVal), 'id');
      return sortOrder() === 'asc' ? cmp : -cmp;
    });
  };

  const handleGenerate = async () => {
    if (!selectedPeriode()) {
      toast.showToast('Silakan pilih periode akademik terlebih dahulu', 'error');
      return;
    }
    setShowGenerateModal(true);
  };

  const submitGenerate = async (e: Event) => {
    e.preventDefault();
    const nominal = generateNominal();
    if (isNaN(nominal) || nominal <= 0) {
      toast.showToast('Nominal tagihan tidak valid', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await tagihanController.generate(selectedPeriode(), nominal);
      const skippedCount = res.skipped?.length || 0;
      toast.showToast(
        `${res.message} (${res.count} mahasiswa)${skippedCount ? `, ${skippedCount} di-skip` : ''}`,
        'success',
      );
      setShowGenerateModal(false);
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal melakukan generate tagihan massal', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCleanupDuplicates = async () => {
    if (!selectedPeriode()) {
      toast.showToast('Silakan pilih periode akademik terlebih dahulu', 'error');
      return;
    }
    const confirmed = window.confirm(
      `Apakah Anda yakin ingin membersihkan tagihan ganda (double-billing) untuk periode ${selectedPeriode()}?\n\nHanya tagihan duplikat yang BELUM DIBAYAR (Rp 0) yang akan dibersihkan. Tagihan utama dan tagihan yang sudah ada pembayaran tetap aman.`,
    );
    if (!confirmed) return;

    setIsCleaningDuplicates(true);
    try {
      const res = await tagihanController.cleanupDuplicates(selectedPeriode());
      if (res.cleanedCount === 0) {
        toast.showToast('Tidak ditemukan tagihan ganda pada periode ini.', 'info');
      } else {
        toast.showToast(res.message, 'success');
      }
      setSelectedTagihanIds([]);
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membersihkan tagihan ganda', 'error');
    } finally {
      setIsCleaningDuplicates(false);
    }
  };

  const handleBatchDelete = async () => {
    const ids = selectedTagihanIds();
    if (ids.length === 0) {
      toast.showToast('Pilih setidaknya satu tagihan untuk dibatalkan', 'error');
      return;
    }
    const confirmed = window.confirm(
      `Batalkan ${ids.length} tagihan terpilih secara massal?\n\nPerhatian: Tagihan yang sudah memiliki riwayat cicilan/pembayaran tidak akan dihapus.`,
    );
    if (!confirmed) return;

    setIsBatchDeleting(true);
    try {
      const res = await tagihanController.batchDelete(ids);
      toast.showToast(res.message, 'success');
      setSelectedTagihanIds([]);
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membatalkan tagihan terpilih', 'error');
    } finally {
      setIsBatchDeleting(false);
    }
  };

  const handleBayar = (item: Tagihan) => {
    setSelectedTagihan(item);
    const sisa = item.nominal - (item.nominalTerbayar || 0);
    setPayNominal(sisa);
    setPayNotes('');
    setShowPayModal(true);
  };

  const submitBayar = async (e: Event) => {
    e.preventDefault();
    const item = selectedTagihan();
    if (!item) return;

    const nominalBayar = payNominal();
    const sisa = item.nominal - (item.nominalTerbayar || 0);
    if (isNaN(nominalBayar) || nominalBayar <= 0 || nominalBayar > sisa) {
      toast.showToast('Nominal pembayaran tidak valid', 'error');
      return;
    }

    try {
      const res = await tagihanController.bayar(item.id, nominalBayar, payNotes());
      toast.showToast(res.message, 'success');
      setShowPayModal(false);
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal memproses pembayaran', 'error');
    }
  };

  const resetTarifForm = () => {
    setEditingTarifId(null);
    setNewTarifAngkatan('');
    setNewTarifProdi(null);
    setNewTarifPeriode(selectedPeriode());
    setNewTarifNominal(5000000);
    setTarifT1Nominal('');
    setTarifT1Tanggal('');
    setTarifT2Nominal('');
    setTarifT2Tanggal('');
    setTarifFormError('');
  };

  const openEditTarif = (item: SkemaTarif) => {
    setEditingTarifId(item.id);
    setNewTarifAngkatan(item.angkatan);
    setNewTarifProdi(item.programStudiId);
    setNewTarifPeriode(item.periodeId);
    setNewTarifNominal(item.nominal);
    setTarifT1Nominal(item.termin1Nominal != null ? String(item.termin1Nominal) : '');
    setTarifT1Tanggal(item.termin1JatuhTempo || '');
    setTarifT2Nominal(item.termin2Nominal != null ? String(item.termin2Nominal) : '');
    setTarifT2Tanggal(item.termin2JatuhTempo || '');
    setTarifFormError('');
  };

  const submitTarif = async (e: Event) => {
    e.preventDefault();
    const angkatan = newTarifAngkatan();
    const prodiId = newTarifProdi();
    const periodeId = newTarifPeriode();
    const nominal = newTarifNominal();
    const editingId = editingTarifId();

    if (!angkatan || !/^\d{4}$/.test(angkatan)) {
      toast.showToast('Tahun angkatan harus berupa 4 digit angka', 'error');
      return;
    }
    if (!prodiId) {
      toast.showToast('Silakan pilih program studi', 'error');
      return;
    }
    if (!periodeId) {
      toast.showToast('Silakan pilih periode akademik', 'error');
      return;
    }
    if (isNaN(nominal) || nominal <= 0) {
      toast.showToast('Nominal tarif harus lebih besar dari 0', 'error');
      return;
    }
    if (!tarifT1Tanggal() || !tarifT2Tanggal()) {
      setTarifFormError('Tanggal jatuh tempo Termin I dan Termin II wajib diisi.');
      return;
    }
    if (tarifT2Tanggal() < tarifT1Tanggal()) {
      setTarifFormError('Tanggal jatuh tempo Termin II harus sama atau setelah Termin I.');
      return;
    }
    const t1Nom = tarifT1Nominal() ? Number(tarifT1Nominal()) : null;
    const t2Nom = tarifT2Nominal() ? Number(tarifT2Nominal()) : null;
    if ((t1Nom !== null && t1Nom <= 0) || (t2Nom !== null && t2Nom <= 0)) {
      setTarifFormError('Nominal angsuran termin harus lebih besar dari 0.');
      return;
    }
    if (t1Nom !== null && t2Nom !== null && t1Nom + t2Nom !== nominal) {
      setTarifFormError(`Total nominal angsuran (${t1Nom + t2Nom}) harus sama dengan nominal SPP (${nominal}).`);
      return;
    }
    setTarifFormError('');

    const input = {
      angkatan,
      programStudiId: prodiId,
      periodeId,
      nominal,
      termin1Nominal: t1Nom,
      termin1JatuhTempo: tarifT1Tanggal(),
      termin2Nominal: t2Nom,
      termin2JatuhTempo: tarifT2Tanggal(),
    };

    try {
      const res = editingId
        ? await tagihanController.updateTarif(editingId, input)
        : await tagihanController.createTarif(input);
      toast.showToast(res.message, 'success');
      resetTarifForm();
      refetchTarif();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menyimpan skema tarif', 'error');
    }
  };

  const handleDeleteTarif = async (id: number) => {
    if (!confirm('Apakah Anda yakin ingin menghapus skema tarif ini?')) return;
    try {
      const res = await tagihanController.deleteTarif(id);
      toast.showToast(res.message, 'success');
      refetchTarif();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal menghapus skema tarif', 'error');
    }
  };

  const handleOpenRiwayat = (item: Tagihan) => {
    setRiwayatTagihanId(item.id);
    setSelectedTagihan(item);
    setVoidNotes('');
    setShowRiwayatModal(true);
  };

  const handleVoid = async (transaksiId: number) => {
    const notes = prompt('Masukkan alasan pembatalan (void) transaksi ini:');
    if (notes === null) return; // Cancelled by user
    if (!notes.trim()) {
      toast.showToast('Alasan pembatalan harus diisi', 'error');
      return;
    }

    try {
      const res = await tagihanController.voidTransaksi(transaksiId, notes);
      toast.showToast(res.message, 'success');
      refetchRiwayat();
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal membatalkan transaksi', 'error');
    }
  };

  const handleEdit = (item: Tagihan) => {
    setSelectedTagihan(item);
    setEditNominal(item.nominal);
    setShowEditModal(true);
  };

  const submitEdit = async (e: Event) => {
    e.preventDefault();
    const item = selectedTagihan();
    if (!item) return;

    const nominal = editNominal();
    if (isNaN(nominal) || nominal <= 0) {
      toast.showToast('Nominal tagihan tidak valid', 'error');
      return;
    }

    try {
      const res = await tagihanController.updateNominal(item.id, nominal);
      toast.showToast(res.message, 'success');
      setShowEditModal(false);
      refetch();
      refetchStats();
    } catch (e: unknown) {
      toast.showToast((e as Error).message || 'Gagal mengubah nominal tagihan', 'error');
    }
  };

  const handlePrintInvoice = (item: Tagihan) => {
    setSelectedPrintItem(item);
    setShowPrintInvoice(true);
  };

  const handlePrintReceipt = (item: Tagihan) => {
    setSelectedPrintItem(item);
    setShowPrintReceipt(true);
  };

  const formatRupiah = (num: number) => {
    return `Rp ${num.toLocaleString('id-ID')}`;
  };

  // Summary stats computed from all tagihan data
  const summaryStats = () => {
    const s = stats();
    if (s) {
      const breakdown = s.statusBreakdown || {};
      return {
        totalNominal: Number(s.totalTagihan || 0),
        totalTerbayar: Number(s.totalTerbayar || 0),
        totalTunggakan: Number(s.totalTunggakan || 0),
        lunas: Number(breakdown.lunas || 0),
        cicilan: Number(breakdown.cicilan || 0),
        belumBayar: Number(breakdown.belum_bayar || 0),
        total: Number(s.totalMahasiswa || 0),
      };
    }
    // Fallback saat stats belum siap: agregat dari data halaman aktif
    const items = tagihanData()?.data || [];
    const totalNominal = items.reduce((s, t) => s + t.nominal, 0);
    const totalTerbayar = items.reduce((s, t) => s + (t.nominalTerbayar || 0), 0);
    const lunas = items.filter((t) => t.status === 'lunas').length;
    const cicilan = items.filter((t) => t.status === 'cicilan').length;
    const belumBayar = items.filter((t) => t.status === 'belum_bayar').length;
    return {
      totalNominal,
      totalTerbayar,
      totalTunggakan: totalNominal - totalTerbayar,
      lunas,
      cicilan,
      belumBayar,
      total: items.length,
    };
  };

  const summaryScopeLabel = () => {
    const periode = periodes()?.data?.find((p) => p.id === selectedPeriode());
    const prodi = prodiFilter() ? prodis()?.data?.find((p) => p.id === Number(prodiFilter())) : null;
    return `Rekap: ${periode?.nama || selectedPeriode() || '-'} — ${prodi?.nama || 'Semua Prodi'}`;
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white/60 backdrop-blur-md p-6 rounded-2xl border border-secondary-100 dark:bg-secondary-900/60 dark:border-secondary-800">
          <div>
            <h1 class="page-title">
              {role() === 'mahasiswa' ? 'Informasi Tagihan & SPP' : 'Manajemen Keuangan & SPP'}
            </h1>
            <p class="text-base text-secondary-500 dark:text-secondary-300">
              {role() === 'mahasiswa'
                ? 'Daftar riwayat dan status pembayaran SPP/UKT perkuliahan Anda.'
                : 'Generate tagihan massal periode akademik baru dan verifikasi pembayaran mahasiswa.'}
            </p>
          </div>

          <Show when={role() !== 'mahasiswa'}>
            <div class="flex items-end gap-3 w-full md:w-auto">
              <div class="w-full md:w-48">
                <label class="block text-caption font-semibold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider mb-1.5">
                  Periode Akademik
                </label>
                <select
                  class="w-full px-3 py-2 text-base bg-secondary-50 border border-secondary-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-action-focus/25 focus:border-action transition-colors font-medium text-secondary-700 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  value={selectedPeriode()}
                  onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
                >
                  <For each={periodes()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                </select>
              </div>

              <Button
                variant="secondary"
                onClick={() => {
                  setNewTarifPeriode(selectedPeriode());
                  setShowTarifModal(true);
                }}
                class="w-full md:w-auto py-2 h-[38px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span class="text-caption font-bold">Skema Tarif Angkatan</span>
              </Button>

              <Button
                variant="secondary"
                onClick={handleCleanupDuplicates}
                disabled={isCleaningDuplicates()}
                class="w-full md:w-auto py-2 h-[38px] flex items-center justify-center gap-2 whitespace-nowrap text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800"
              >
                <span class="text-caption font-bold">
                  {isCleaningDuplicates() ? 'Membersihkan...' : '🧹 Bersihkan Tagihan Ganda'}
                </span>
              </Button>

              <Button
                variant="primary"
                onClick={handleGenerate}
                disabled={isGenerating()}
                class="w-full md:w-auto py-2 h-[38px] flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span class="text-caption font-bold">Generate Tagihan</span>
              </Button>
            </div>
          </Show>
        </div>

        {/* Tab Navigation for Admin / Keuangan */}
        <Show when={role() !== 'mahasiswa'}>
          <div class="flex items-center gap-2 border-b border-secondary-200 dark:border-secondary-800">
            <button
              onClick={() => setActiveTab('tagihan')}
              class={`px-4 py-2.5 font-bold text-caption border-b-2 transition-all flex items-center gap-2 ${
                activeTab() === 'tagihan'
                  ? 'border-action text-action'
                  : 'border-transparent text-secondary-500 hover:text-secondary-800 dark:text-secondary-400 dark:hover:text-white'
              }`}
            >
              📑 Data Tagihan & SPP
            </button>
            <button
              onClick={() => setActiveTab('verifikasi')}
              class={`px-4 py-2.5 font-bold text-caption border-b-2 transition-all flex items-center gap-2 ${
                activeTab() === 'verifikasi'
                  ? 'border-action text-action'
                  : 'border-transparent text-secondary-500 hover:text-secondary-800 dark:text-secondary-400 dark:hover:text-white'
              }`}
            >
              🔍 Verifikasi Pembayaran Manual
            </button>
          </div>
        </Show>

        <Show when={activeTab() === 'tagihan'}>
          {/* Summary Stats */}
          <Suspense fallback={null}>
            <Show when={role() !== 'mahasiswa' && (tagihanData()?.data?.length || 0) > 0}>
              <div class="flex flex-col gap-2">
                <p class="text-caption font-semibold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                  {summaryScopeLabel()}
                </p>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <StatCard
                    title="Total Tagihan"
                    value={formatRupiah(summaryStats().totalNominal)}
                    color="brand"
                    icon={
                      <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                        />
                      </svg>
                    }
                  />
                  <StatCard
                    title="Telah Terbayar"
                    value={formatRupiah(summaryStats().totalTerbayar)}
                    color="green"
                    icon={
                      <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    }
                  />
                  <StatCard
                    title="Sisa Tunggakan"
                    value={formatRupiah(summaryStats().totalTunggakan)}
                    color="rose"
                    icon={
                      <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    }
                  />
                  <StatCard
                    title="Status Pembayaran"
                    value={`${summaryStats().lunas}/${summaryStats().total}`}
                    subtitle={`${summaryStats().cicilan} cicilan, ${summaryStats().belumBayar} belum`}
                    color="yellow"
                    icon={
                      <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                        />
                      </svg>
                    }
                  />
                </div>
              </div>
            </Show>
          </Suspense>

          {/* Search & Filter */}
          <div class="bg-white p-4 rounded-2xl border border-secondary-100 flex flex-col md:flex-row gap-4 items-center justify-between dark:bg-secondary-900 dark:border-secondary-800">
            <div class="w-full md:w-80">
              <Show when={role() !== 'mahasiswa'}>
                <Input
                  type="text"
                  placeholder="Cari mahasiswa atau NIM..."
                  value={search()}
                  onInput={(e) => {
                    const value = e.currentTarget.value;
                    setSearch(value);
                    clearTimeout(searchDebounceTimer);
                    searchDebounceTimer = setTimeout(() => {
                      setDebouncedSearch(value);
                      resetPage();
                    }, 400);
                  }}
                  class="w-full"
                />
              </Show>
            </div>
            <div class="flex items-center gap-2 w-full md:w-auto justify-end">
              <Show when={role() !== 'mahasiswa'}>
                <span class="text-caption font-semibold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider">
                  Prodi:
                </span>
                <select
                  class="px-3 py-1.5 text-caption bg-secondary-50 border border-secondary-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-action-focus/25 focus:border-action transition-colors text-secondary-900 font-semibold dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  value={prodiFilter()}
                  onChange={(e) => setProdiFilter(e.currentTarget.value)}
                >
                  <option value="">Semua Prodi</option>
                  <For each={prodis()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                </select>
              </Show>
              <span class="text-caption font-semibold text-secondary-400 dark:text-secondary-300 uppercase tracking-wider">
                Filter Status:
              </span>
              <select
                class="px-3 py-1.5 text-caption bg-secondary-50 border border-secondary-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-action-focus/25 focus:border-action transition-colors text-secondary-900 font-semibold dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                value={statusFilter()}
                onChange={(e) => setStatusFilter(e.currentTarget.value)}
              >
                <option value="">Semua</option>
                <option value="belum_bayar">Belum Bayar</option>
                <option value="cicilan">Cicilan</option>
                <option value="lunas">Lunas</option>
              </select>
            </div>
          </div>

          {/* Batch Action Toolbar for Admin */}
          <Show when={role() !== 'mahasiswa' && selectedTagihanIds().length > 0}>
            <div class="flex items-center justify-between bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900 px-4 py-2.5 rounded-xl animate-in fade-in duration-150">
              <span class="text-xs font-semibold text-rose-700 dark:text-rose-300">
                {selectedTagihanIds().length} tagihan dipilih
              </span>
              <div class="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setSelectedTagihanIds([])} class="text-xs">
                  Batal Pilih
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleBatchDelete}
                  disabled={isBatchDeleting()}
                  class="text-xs"
                >
                  {isBatchDeleting() ? 'Membatalkan...' : '🗑️ Batalkan Tagihan Terpilih'}
                </Button>
              </div>
            </div>
          </Show>

          {/* Table */}
          <Suspense fallback={<TableLoadingFallback />}>
            <Table
              headers={[
                ...(role() !== 'mahasiswa'
                  ? [
                      <input
                        type="checkbox"
                        aria-label="Pilih semua tagihan"
                        checked={
                          sortedData().length > 0 &&
                          sortedData().every((item) => selectedTagihanIds().includes(item.id))
                        }
                        onChange={(e) => {
                          if (e.currentTarget.checked) {
                            setSelectedTagihanIds(sortedData().map((item) => item.id));
                          } else {
                            setSelectedTagihanIds([]);
                          }
                        }}
                        class="rounded border-secondary-300 text-action focus:ring-action cursor-pointer"
                      />,
                    ]
                  : []),
                <SortableHeader field="mahasiswa" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                  Mahasiswa
                </SortableHeader>,
                <SortableHeader field="periodeId" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                  Periode
                </SortableHeader>,
                <SortableHeader field="nominal" sortBy={sortBy()} sortOrder={sortOrder()} onSort={toggleSort}>
                  Tagihan
                </SortableHeader>,
                'Terbayar',
                'Sisa',
                'Status',
                'Tanggal Bayar',
                'Aksi',
              ]}
            >
              <For each={sortedData()}>
                {(item) => (
                  <tr class="hover:bg-secondary-50/50 transition-colors dark:hover:bg-secondary-800/50">
                    <Show when={role() !== 'mahasiswa'}>
                      <td class="px-4 py-4 w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih tagihan ${item.mahasiswa?.nama || item.id}`}
                          checked={selectedTagihanIds().includes(item.id)}
                          onChange={(e) => {
                            if (e.currentTarget.checked) {
                              setSelectedTagihanIds([...selectedTagihanIds(), item.id]);
                            } else {
                              setSelectedTagihanIds(selectedTagihanIds().filter((id) => id !== item.id));
                            }
                          }}
                          class="rounded border-secondary-300 text-action focus:ring-action cursor-pointer"
                        />
                      </td>
                    </Show>
                    <td class="px-6 py-4">
                      <div class="font-semibold text-secondary-800 dark:text-white">{item.mahasiswa?.nama || '-'}</div>
                      <div class="text-caption text-secondary-400 dark:text-secondary-300 font-mono">
                        {item.mahasiswa?.nim || '-'}
                      </div>
                    </td>
                    <td class="px-6 py-4 font-mono text-caption text-secondary-600">{item.periodeId}</td>
                    <td class="px-6 py-4 font-semibold text-secondary-700">{formatRupiah(item.nominal)}</td>
                    <td class="px-6 py-4 font-semibold text-action">{formatRupiah(item.nominalTerbayar || 0)}</td>
                    <td class="px-6 py-4 font-semibold text-rose-500">
                      {formatRupiah(item.nominal - (item.nominalTerbayar || 0))}
                    </td>
                    <td class="px-6 py-4">
                      <span
                        class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-caption font-semibold ${
                          item.status === 'lunas'
                            ? 'bg-green-50 text-green-700 border border-green-200'
                            : item.status === 'cicilan'
                              ? 'bg-action-50 text-action border border-brand-200'
                              : 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                        }`}
                      >
                        {item.status === 'lunas' ? 'Lunas' : item.status === 'cicilan' ? 'Cicilan' : 'Belum Bayar'}
                      </span>
                    </td>
                    <td class="px-6 py-4 text-caption font-mono text-secondary-500 dark:text-secondary-300">
                      {item.tanggalBayar ? new Date(item.tanggalBayar).toLocaleString('id-ID') : '-'}
                    </td>
                    <td class="px-6 py-4 flex gap-2 items-center">
                      <Show when={role() === 'mahasiswa' && item.status !== 'lunas'}>
                        <button
                          onClick={() => {
                            setOnlinePayItem(item);
                            setShowOnlinePayModal(true);
                          }}
                          class="px-3 py-1 bg-action hover:bg-action-focus text-white font-bold rounded-lg text-caption shadow-sm transition-all flex items-center gap-1 active:scale-95"
                        >
                          💳 Bayar Online
                        </button>
                      </Show>

                      <Show when={role() !== 'mahasiswa'}>
                        <Show
                          when={item.status !== 'lunas'}
                          fallback={<span class="text-caption font-semibold italic text-action">Lunas</span>}
                        >
                          <Button variant="primary" onClick={() => handleBayar(item)} class="!py-1 !px-3 text-caption">
                            Input Bayar
                          </Button>
                        </Show>
                      </Show>

                      <Show when={role() !== 'mahasiswa'}>
                        <button
                          onClick={() => handleEdit(item)}
                          class="px-2.5 py-1 bg-action-50 hover:bg-action-100 text-action font-bold rounded-lg text-caption transition-colors flex items-center gap-1 dark:bg-action-ondark/30 dark:text-action dark:text-action-ondark"
                        >
                          ⚙️ Edit Nominal
                        </button>
                      </Show>

                      <button
                        onClick={() => handleOpenRiwayat(item)}
                        class="px-2.5 py-1 bg-action-50 hover:bg-action-100 text-action font-bold rounded-lg text-caption transition-colors flex items-center gap-1 dark:bg-brand-900/30 dark:text-brand-400"
                      >
                        🔎 Riwayat
                      </button>

                      {/* Print buttons accessible to both admin & student */}
                      <button
                        onClick={() => handlePrintInvoice(item)}
                        class="px-2.5 py-1 bg-secondary-100 hover:bg-secondary-200 text-secondary-700 font-bold rounded-lg text-caption transition-colors flex items-center gap-1"
                      >
                        📄 Cetak Tagihan
                      </button>
                      <Show when={item.status === 'lunas' || item.status === 'cicilan'}>
                        <button
                          onClick={() => handlePrintReceipt(item)}
                          class="px-2.5 py-1 bg-action-50 hover:bg-action-100 text-action font-bold rounded-lg text-caption transition-colors flex items-center gap-1 dark:bg-action-ondark/30 dark:text-action dark:text-action-ondark"
                        >
                          🧾 Struk Bayar
                        </button>
                      </Show>
                    </td>
                  </tr>
                )}
              </For>
              <Show when={tagihanData()?.data.length === 0}>
                <tr>
                  <td colspan="8" class="px-6 py-10 text-center text-secondary-400 dark:text-secondary-300">
                    Tidak ada data tagihan ditemukan.
                  </td>
                </tr>
              </Show>
            </Table>

            {/* Pagination */}
            <Show when={tagihanData() && tagihanData()!.meta.totalPages > 1}>
              <Pagination
                currentPage={page()}
                totalPages={tagihanData()!.meta.totalPages}
                total={tagihanData()!.meta.total}
                limit={limit()}
                onPageChange={setPage}
                onLimitChange={setLimit}
              />
            </Show>
          </Suspense>
        </Show>

        {/* ─── TAB 2: VERIFIKASI PEMBAYARAN MANUAL ─── */}
        <Show when={activeTab() === 'verifikasi'}>
          <div class="flex flex-col gap-4">
            {/* Filter Bar */}
            <div class="bg-white p-4 rounded-2xl border border-secondary-100 flex flex-wrap gap-3 items-center justify-between dark:bg-secondary-900 dark:border-secondary-800">
              <div class="w-full sm:w-72">
                <Input
                  type="text"
                  placeholder="Cari Order ID, Nama, atau NIM..."
                  value={verifSearch()}
                  onInput={(e) => {
                    setVerifSearch(e.currentTarget.value);
                    setVerifPage(1);
                  }}
                  class="w-full"
                />
              </div>

              <div class="flex items-center gap-2">
                <span class="text-caption font-semibold text-secondary-500 uppercase">Kategori:</span>
                <select
                  class="px-3 py-1.5 text-caption bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  value={verifKategori()}
                  onChange={(e) => {
                    setVerifKategori(e.currentTarget.value);
                    setVerifPage(1);
                  }}
                >
                  <option value="all">Semua Kategori</option>
                  <option value="ukt">UKT Mahasiswa</option>
                  <option value="pmb_pendaftaran">PMB Pendaftaran</option>
                  <option value="pmb_daftar_ulang">PMB Daftar Ulang</option>
                </select>

                <span class="text-caption font-semibold text-secondary-500 uppercase ml-2">Status:</span>
                <select
                  class="px-3 py-1.5 text-caption bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                  value={verifStatus()}
                  onChange={(e) => {
                    setVerifStatus(e.currentTarget.value);
                    setVerifPage(1);
                  }}
                >
                  <option value="pending">Menunggu Verifikasi</option>
                  <option value="paid">Telah Disetujui</option>
                  <option value="rejected">Ditolak</option>
                  <option value="all">Semua Status</option>
                </select>
              </div>
            </div>

            {/* Queue Table */}
            <Table
              headers={[
                'Order ID & Waktu',
                'Kategori',
                'Pembayar / Mahasiswa',
                'Metode',
                'Nominal',
                'Status',
                'Bukti Transfer',
                'Aksi',
              ]}
            >
              <For each={verificationQueue()?.data || []}>
                {(order) => (
                  <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/50 transition-colors">
                    <td class="px-6 py-4">
                      <div class="font-mono font-bold text-caption text-secondary-900 dark:text-white">
                        {order.orderId}
                      </div>
                      <div class="text-xs text-secondary-500">{new Date(order.createdAt).toLocaleString('id-ID')}</div>
                    </td>
                    <td class="px-6 py-4">
                      <span class="px-2 py-0.5 rounded-full text-caption font-bold bg-action-50 text-action dark:bg-action/20">
                        {order.kategori === 'ukt'
                          ? 'UKT Mahasiswa'
                          : order.kategori === 'pmb_pendaftaran'
                            ? 'PMB Pendaftaran'
                            : 'PMB Daftar Ulang'}
                      </span>
                    </td>
                    <td class="px-6 py-4">
                      <div class="font-bold text-caption text-secondary-900 dark:text-white">
                        {order.mahasiswa?.nama || order.application?.namaLengkap || '-'}
                      </div>
                      <div class="text-xs text-secondary-500 font-mono">
                        {order.mahasiswa?.nim || order.application?.noPendaftar || '-'}
                      </div>
                    </td>
                    <td class="px-6 py-4 text-caption font-bold uppercase text-secondary-700 dark:text-secondary-300">
                      {order.metodePembayaran} {order.channelKode ? `(${order.channelKode})` : ''}
                    </td>
                    <td class="px-6 py-4 font-mono font-bold text-caption text-action">
                      Rp {order.nominal.toLocaleString('id-ID')}
                    </td>
                    <td class="px-6 py-4">
                      <span
                        class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-caption font-bold ${
                          order.status === 'paid'
                            ? 'bg-green-50 text-green-700 border border-green-200'
                            : order.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                        }`}
                      >
                        {order.status === 'paid' ? 'Lunas' : order.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                      </span>
                    </td>
                    <td class="px-6 py-4">
                      <Show
                        when={order.buktiBayarUrl}
                        fallback={<span class="text-xs text-secondary-400 italic">Tidak ada berkas</span>}
                      >
                        <button
                          onClick={() => setPreviewProofOrder(order)}
                          class="px-2.5 py-1 bg-secondary-100 hover:bg-secondary-200 text-secondary-700 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                        >
                          👁️ Lihat Bukti
                        </button>
                      </Show>
                    </td>
                    <td class="px-6 py-4 flex gap-2 items-center">
                      <Show when={order.status === 'pending'}>
                        <button
                          onClick={async () => {
                            if (confirm(`Setujui pembayaran order #${order.orderId}?`)) {
                              setIsVerifying(true);
                              try {
                                await paymentController.approveVerification(order.orderId);
                                toast.showToast('Pembayaran berhasil disetujui', 'success');
                                refetchQueue();
                                refetch();
                              } catch (err: unknown) {
                                toast.showToast((err as Error).message || 'Gagal menyetujui', 'error');
                              } finally {
                                setIsVerifying(false);
                              }
                            }
                          }}
                          disabled={isVerifying()}
                          class="px-3 py-1 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg text-caption transition-all shadow-sm active:scale-95"
                        >
                          ✓ Setujui
                        </button>

                        <button
                          onClick={() => {
                            setRejectModalOrder(order);
                            setRejectReason('');
                          }}
                          disabled={isVerifying()}
                          class="px-3 py-1 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-lg text-caption transition-all shadow-sm active:scale-95"
                        >
                          ✕ Tolak
                        </button>
                      </Show>
                      <Show when={order.status !== 'pending'}>
                        <div class="text-xs text-secondary-400">
                          {order.verifier?.nama ? `Oleh: ${order.verifier.nama}` : 'Otomatis Gateway'}
                        </div>
                      </Show>
                    </td>
                  </tr>
                )}
              </For>
              <Show when={verificationQueue()?.data.length === 0}>
                <tr>
                  <td colspan="8" class="px-6 py-10 text-center text-secondary-400">
                    Tidak ada antrean verifikasi pembayaran ditemukan.
                  </td>
                </tr>
              </Show>
            </Table>

            {/* Pagination for Queue */}
            <Show when={verificationQueue() && verificationQueue()!.meta.totalPages > 1}>
              <Pagination
                currentPage={verifPage()}
                totalPages={verificationQueue()!.meta.totalPages}
                total={verificationQueue()!.meta.total}
                limit={15}
                onPageChange={setVerifPage}
                onLimitChange={() => {}}
              />
            </Show>
          </div>
        </Show>

        {/* --- CUSTOM GENERATE TAGIHAN MODAL --- */}
        <Show when={showGenerateModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">Generate Tagihan Massal</h3>
                <button
                  onClick={() => setShowGenerateModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>
              <form onSubmit={submitGenerate} class="flex flex-col gap-4">
                <p class="text-caption text-secondary-500 dark:text-secondary-300">
                  Anda akan membuat tagihan massal untuk semua mahasiswa terdaftar pada periode akademik{' '}
                  <span class="font-bold text-secondary-700">{selectedPeriode()}</span>. Nominal tagihan default adalah
                  nominal di bawah, namun mahasiswa yang memiliki{' '}
                  <span class="font-bold text-action">Skema Tarif Angkatan</span> akan disesuaikan secara otomatis.
                </p>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nominal Tagihan Default (Rp)</label>
                  <input
                    type="number"
                    value={generateNominal()}
                    onInput={(e) => setGenerateNominal(parseInt(e.currentTarget.value))}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <Show when={isGenerating()}>
                  <div class="p-3 bg-action-50 dark:bg-action-950/30 border border-action-200 dark:border-action-800 rounded-xl flex items-center gap-3">
                    <span class="w-4 h-4 border-2 border-action border-t-transparent rounded-full animate-spin" />
                    <span class="text-xs font-semibold text-action dark:text-action-ondark">
                      Sedang memproses generate tagihan massal... Mohon tunggu.
                    </span>
                  </div>
                </Show>

                <div class="flex justify-end gap-2 mt-2">
                  <button
                    type="button"
                    disabled={isGenerating()}
                    onClick={() => setShowGenerateModal(false)}
                    class="px-3 py-2 text-caption font-bold text-secondary-500 hover:bg-secondary-50 rounded-xl border border-secondary-200 transition-colors dark:border-secondary-700 disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isGenerating()}
                    class="px-4 py-2 text-caption font-bold bg-action text-white hover:bg-action-dark rounded-xl transition-all dark:bg-action-dark dark:hover:bg-action disabled:opacity-50 flex items-center gap-2"
                  >
                    <Show when={isGenerating()}>
                      <span class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    </Show>
                    <span>{isGenerating() ? 'Memproses...' : 'Generate Sekarang'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* --- CUSTOM INPUT BAYAR MODAL --- */}
        <Show when={showPayModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">Input Pembayaran SPP</h3>
                <button
                  onClick={() => setShowPayModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>
              <form onSubmit={submitBayar} class="flex flex-col gap-4">
                <div class="text-caption text-secondary-600 flex flex-col gap-1 font-medium bg-secondary-50 p-3 rounded-xl border border-secondary-100 dark:bg-secondary-800 dark:border-secondary-800">
                  <p>
                    Mahasiswa:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {selectedTagihan()?.mahasiswa?.nama}
                    </span>
                  </p>
                  <p>
                    NIM:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {selectedTagihan()?.mahasiswa?.nim}
                    </span>
                  </p>
                  <p>
                    Total Tagihan:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {formatRupiah(selectedTagihan()?.nominal || 0)}
                    </span>
                  </p>
                  <p>
                    Telah Dibayar:{' '}
                    <span class="font-bold text-action">{formatRupiah(selectedTagihan()?.nominalTerbayar || 0)}</span>
                  </p>
                  <p>
                    Sisa Pembayaran:{' '}
                    <span class="font-bold text-rose-500">
                      {formatRupiah((selectedTagihan()?.nominal || 0) - (selectedTagihan()?.nominalTerbayar || 0))}
                    </span>
                  </p>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nominal Bayar (Rp)</label>
                  <input
                    type="number"
                    value={payNominal()}
                    onInput={(e) => setPayNominal(parseInt(e.currentTarget.value))}
                    max={(selectedTagihan()?.nominal || 0) - (selectedTagihan()?.nominalTerbayar || 0)}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Catatan Koreksi / Keterangan</label>
                  <textarea
                    value={payNotes()}
                    onInput={(e) => setPayNotes(e.currentTarget.value)}
                    placeholder="Contoh: Pembayaran cicilan pertama ke-1"
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 h-16 resize-none dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <div class="flex justify-end gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setShowPayModal(false)}
                    class="px-3 py-2 text-caption font-bold text-secondary-500 hover:bg-secondary-50 rounded-xl border border-secondary-200 transition-colors dark:border-secondary-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    class="px-4 py-2 text-caption font-bold bg-action text-white hover:bg-action-dark rounded-xl transition-all dark:bg-action-dark dark:hover:bg-action"
                  >
                    Simpan Pembayaran
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* --- CUSTOM PRINT INVOICE MODAL --- */}
        <Show when={showPrintInvoice()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:z-0">
            <div class="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-4 print:shadow-none print:p-0 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2 print:hidden">
                <h3 class="font-bold text-secondary-800 dark:text-white">Cetak Tagihan Kuliah</h3>
                <button
                  onClick={() => setShowPrintInvoice(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>
              <div class="flex flex-col gap-4 text-secondary-900 dark:text-white" id="print-area-invoice">
                <div class="flex flex-col gap-1">
                  <KopSurat kop={kop() ?? KOPI_FALLBACK} />
                  <h3 class="mt-3 text-center text-caption font-bold text-secondary-550 uppercase tracking-widest">
                    INVOICE / TAGIHAN BIAYA PENDIDIKAN
                  </h3>
                </div>
                <div class="grid grid-cols-2 gap-4 text-caption font-medium text-secondary-600 mb-2">
                  <div>
                    <p>
                      Nama:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.mahasiswa?.nama}
                      </span>
                    </p>
                    <p>
                      NIM:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.mahasiswa?.nim}
                      </span>
                    </p>
                    <p>
                      Prodi:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.mahasiswa?.programStudiId || '-'}
                      </span>
                    </p>
                  </div>
                  <div class="text-right">
                    <p>
                      Periode:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{selectedPrintItem()?.periodeId}</span>
                    </p>
                    <p>
                      Status:{' '}
                      <span class="text-secondary-900 font-bold uppercase dark:text-white">
                        {selectedPrintItem()?.status}
                      </span>
                    </p>
                  </div>
                </div>
                <table class="w-full text-left text-caption border border-secondary-200 border-collapse dark:border-secondary-700">
                  <thead>
                    <tr class="bg-secondary-50 border-b border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700">
                      <th class="p-2 border-r">Deskripsi Komponen</th>
                      <th class="p-2 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr class="border-b">
                      <td class="p-2 border-r">Uang Kuliah Tunggal (UKT) / SPP Semester</td>
                      <td class="p-2 text-right font-semibold">{formatRupiah(selectedPrintItem()?.nominal || 0)}</td>
                    </tr>
                    <tr class="bg-secondary-50 font-bold dark:bg-secondary-800">
                      <td class="p-2 border-r text-right">Total Tagihan:</td>
                      <td class="p-2 text-right text-rose-600">{formatRupiah(selectedPrintItem()?.nominal || 0)}</td>
                    </tr>
                    <tr class="font-bold border-t">
                      <td class="p-2 border-r text-right">Telah Terbayar:</td>
                      <td class="p-2 text-right text-action">
                        {formatRupiah(selectedPrintItem()?.nominalTerbayar || 0)}
                      </td>
                    </tr>
                    <tr class="bg-secondary-50 font-bold dark:bg-secondary-800">
                      <td class="p-2 border-r text-right">Sisa Kewajiban:</td>
                      <td class="p-2 text-right text-rose-500">
                        {formatRupiah(
                          (selectedPrintItem()?.nominal || 0) - (selectedPrintItem()?.nominalTerbayar || 0),
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="flex justify-end gap-2 mt-4 border-t pt-4 print:hidden">
                <button
                  type="button"
                  onClick={() => setShowPrintInvoice(false)}
                  class="px-3 py-2 text-caption font-bold text-secondary-500 hover:bg-secondary-50 rounded-xl border border-secondary-200 transition-colors dark:border-secondary-700"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  class="px-4 py-2 text-caption font-bold bg-action text-white hover:bg-action-dark rounded-xl transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  🖨️ Cetak Sekarang
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- CUSTOM PRINT RECEIPT MODAL --- */}
        <Show when={showPrintReceipt()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 print:p-0 print:bg-white print:static print:z-0">
            <div class="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-4 print:shadow-none print:p-0 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2 print:hidden">
                <h3 class="font-bold text-secondary-800 dark:text-white">Cetak Bukti Pembayaran</h3>
                <button
                  onClick={() => setShowPrintReceipt(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>
              <div class="flex flex-col gap-4 text-secondary-900 dark:text-white" id="print-area-receipt">
                <div class="flex flex-col gap-1">
                  <KopSurat kop={kop() ?? KOPI_FALLBACK} />
                  <h3 class="mt-3 text-center text-caption font-bold text-secondary-550 uppercase tracking-widest">
                    BUKTI RESMI PEMBAYARAN SPP (RECEIPT)
                  </h3>
                </div>
                <div class="grid grid-cols-2 gap-4 text-caption font-medium text-secondary-600 mb-2">
                  <div>
                    <p>
                      Nama Mahasiswa:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.mahasiswa?.nama}
                      </span>
                    </p>
                    <p>
                      NIM:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.mahasiswa?.nim}
                      </span>
                    </p>
                  </div>
                  <div class="text-right">
                    <p>
                      Periode:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">{selectedPrintItem()?.periodeId}</span>
                    </p>
                    <p>
                      Tanggal Bayar:{' '}
                      <span class="text-secondary-900 font-bold dark:text-white">
                        {selectedPrintItem()?.tanggalBayar
                          ? new Date(selectedPrintItem()?.tanggalBayar!).toLocaleDateString('id-ID')
                          : '-'}
                      </span>
                    </p>
                  </div>
                </div>
                <table class="w-full text-left text-caption border border-secondary-200 border-collapse dark:border-secondary-700">
                  <thead>
                    <tr class="bg-secondary-50 border-b border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700">
                      <th class="p-2 border-r">Rincian Pembayaran</th>
                      <th class="p-2 text-right">Jumlah Terbayar</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr class="border-b">
                      <td class="p-2 border-r">Pembayaran Biaya Pendidikan Semester</td>
                      <td class="p-2 text-right font-semibold text-action">
                        {formatRupiah(selectedPrintItem()?.nominalTerbayar || 0)}
                      </td>
                    </tr>
                    <tr class="font-bold border-t">
                      <td class="p-2 border-r text-right">Total Kewajiban Tagihan:</td>
                      <td class="p-2 text-right">{formatRupiah(selectedPrintItem()?.nominal || 0)}</td>
                    </tr>
                    <tr class="bg-secondary-50 font-bold dark:bg-secondary-800">
                      <td class="p-2 border-r text-right">Status Pembayaran:</td>
                      <td class="p-2 text-right uppercase text-action">
                        {selectedPrintItem()?.status === 'lunas' ? 'LUNAS' : 'CICILAN / SEBAGIAN'}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div class="mt-6 text-center text-fine text-secondary-400 dark:text-secondary-300 font-medium">
                  <p>
                    Bukti pembayaran ini sah dan dikeluarkan secara otomatis oleh sistem akademik Politeknik Sorowako.
                  </p>
                </div>
              </div>
              <div class="flex justify-end gap-2 mt-4 border-t pt-4 print:hidden">
                <button
                  type="button"
                  onClick={() => setShowPrintReceipt(false)}
                  class="px-3 py-2 text-caption font-bold text-secondary-500 hover:bg-secondary-50 rounded-xl border border-secondary-200 transition-colors dark:border-secondary-700"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  class="px-4 py-2 text-caption font-bold bg-action text-white hover:bg-action-dark rounded-xl transition-all dark:bg-action-dark dark:hover:bg-action"
                >
                  🖨️ Cetak Bukti
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- MODAL SKEMA TARIF ANGKATAN (NEW) --- */}
        <Show when={showTarifModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-2xl p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">
                  Konfigurasi Tarif SPP per Angkatan
                </h3>
                <button
                  onClick={() => setShowTarifModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>

              {/* Form Tambah Tarif */}
              <form
                onSubmit={submitTarif}
                class="flex flex-col gap-3 bg-secondary-55/40 p-4 rounded-xl border border-secondary-100 dark:border-secondary-800"
              >
                <div class="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
                  <div class="flex flex-col gap-1">
                    <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                      Angkatan (Tahun)
                    </label>
                    <input
                      type="text"
                      placeholder="Misal: 2024"
                      value={newTarifAngkatan()}
                      onInput={(e) => setNewTarifAngkatan(e.currentTarget.value)}
                      disabled={!!editingTarifId()}
                      class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white disabled:opacity-60 disabled:bg-secondary-100 dark:disabled:bg-secondary-800"
                    />
                  </div>
                  <div class="flex flex-col gap-1">
                    <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                      Program Studi
                    </label>
                    <select
                      value={newTarifProdi() != null ? String(newTarifProdi()) : ''}
                      onChange={(e) => setNewTarifProdi(e.currentTarget.value ? parseInt(e.currentTarget.value) : null)}
                      disabled={!!editingTarifId()}
                      class="border border-secondary-200 rounded-lg px-2 py-1.5 text-caption text-secondary-900 focus:outline-none dark:bg-secondary-900 dark:border-secondary-700 dark:text-white disabled:opacity-60 disabled:bg-secondary-100 dark:disabled:bg-secondary-800"
                    >
                      <option value="">Pilih Prodi</option>
                      <For each={prodis()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                    </select>
                  </div>
                  <div class="flex flex-col gap-1">
                    <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                      Periode Semester
                    </label>
                    <select
                      value={newTarifPeriode()}
                      onChange={(e) => setNewTarifPeriode(e.currentTarget.value)}
                      disabled={!!editingTarifId()}
                      class="border border-secondary-200 rounded-lg px-2 py-1.5 text-caption text-secondary-900 focus:outline-none dark:bg-secondary-900 dark:border-secondary-700 dark:text-white disabled:opacity-60 disabled:bg-secondary-100 dark:disabled:bg-secondary-800"
                    >
                      <option value="">Pilih Periode</option>
                      <For each={periodes()?.data}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
                    </select>
                  </div>
                  <div class="flex flex-col gap-1">
                    <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                      Nominal SPP (Rp)
                    </label>
                    <input
                      type="number"
                      value={newTarifNominal()}
                      onInput={(e) => setNewTarifNominal(parseInt(e.currentTarget.value))}
                      class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white"
                    />
                  </div>
                  <Button variant="primary" type="submit" class="!py-1.5 text-caption">
                    {editingTarifId() ? 'Simpan Perubahan' : 'Simpan Tarif'}
                  </Button>
                </div>
                <div class="border-t border-secondary-200 dark:border-secondary-700 pt-3">
                  <div class="flex items-center justify-between mb-2">
                    <p class="text-fine font-bold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider">
                      Angsuran Termin (nominal kosong = dibagi proporsional; tanggal wajib diisi)
                    </p>
                    <Show when={editingTarifId()}>
                      <Button
                        variant="secondary"
                        type="button"
                        size="sm"
                        onClick={resetTarifForm}
                        class="!py-1 text-caption"
                      >
                        Batal Edit
                      </Button>
                    </Show>
                  </div>
                  <Show when={tarifFormError()}>
                    <div class="mb-2 p-2 bg-red-50 text-red-700 rounded-lg text-caption">{tarifFormError()}</div>
                  </Show>
                  <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div class="flex flex-col gap-1">
                      <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300">
                        Termin I Nominal (Rp)
                      </label>
                      <input
                        type="number"
                        placeholder="Kosong = otomatis"
                        value={tarifT1Nominal()}
                        onInput={(e) => setTarifT1Nominal(e.currentTarget.value)}
                        class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white"
                      />
                    </div>
                    <div class="flex flex-col gap-1">
                      <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300">
                        Termin I Jatuh Tempo (wajib)
                      </label>
                      <input
                        type="date"
                        value={tarifT1Tanggal()}
                        onInput={(e) => setTarifT1Tanggal(e.currentTarget.value)}
                        class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white"
                      />
                    </div>
                    <div class="flex flex-col gap-1">
                      <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300">
                        Termin II Nominal (Rp)
                      </label>
                      <input
                        type="number"
                        placeholder="Kosong = otomatis"
                        value={tarifT2Nominal()}
                        onInput={(e) => setTarifT2Nominal(e.currentTarget.value)}
                        class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white"
                      />
                    </div>
                    <div class="flex flex-col gap-1">
                      <label class="text-fine font-bold text-secondary-500 dark:text-secondary-300">
                        Termin II Jatuh Tempo (wajib)
                      </label>
                      <input
                        type="date"
                        value={tarifT2Tanggal()}
                        onInput={(e) => setTarifT2Tanggal(e.currentTarget.value)}
                        class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-caption text-secondary-900 focus:outline-none dark:border-secondary-700 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              </form>

              {/* Tabel Daftar Tarif */}
              <div class="max-h-72 overflow-y-auto border rounded-xl">
                <table class="w-full text-left text-caption">
                  <thead class="bg-secondary-50 sticky top-0 border-b dark:bg-secondary-800">
                    <tr>
                      <th class="p-3">Angkatan</th>
                      <th class="p-3">Program Studi</th>
                      <th class="p-3">Periode</th>
                      <th class="p-3">Nominal Tarif</th>
                      <th class="p-3">Termin I</th>
                      <th class="p-3">Termin II</th>
                      <th class="p-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={tarifList()?.data}>
                      {(t) => (
                        <tr class="border-b hover:bg-secondary-50/50 dark:hover:bg-secondary-800/50">
                          <td class="p-3 font-semibold text-secondary-800 dark:text-white">{t.angkatan}</td>
                          <td class="p-3 text-secondary-600">{t.programStudi?.nama || '-'}</td>
                          <td class="p-3 text-secondary-600">{t.periode?.nama || t.periodeId || '-'}</td>
                          <td class="p-3 font-semibold text-secondary-800 dark:text-white">
                            {formatRupiah(t.nominal)}
                          </td>
                          <td class="p-3 text-secondary-600">
                            <div>{t.termin1Nominal != null ? formatRupiah(t.termin1Nominal) : '(otomatis)'}</div>
                            <div class="text-fine text-secondary-400">{t.termin1JatuhTempo || '-'}</div>
                          </td>
                          <td class="p-3 text-secondary-600">
                            <div>{t.termin2Nominal != null ? formatRupiah(t.termin2Nominal) : '(otomatis)'}</div>
                            <div class="text-fine text-secondary-400">{t.termin2JatuhTempo || '-'}</div>
                          </td>
                          <td class="p-3 text-center">
                            <button
                              onClick={() => openEditTarif(t)}
                              class="text-caption font-bold text-action hover:text-action px-2 py-1 rounded-lg hover:bg-action-50"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteTarif(t.id)}
                              class="text-caption font-bold text-rose-500 hover:text-rose-700 px-2 py-1 rounded-lg hover:bg-rose-50"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      )}
                    </For>
                    <Show when={!tarifList() || tarifList()!.data.length === 0}>
                      <tr>
                        <td colspan="7" class="p-6 text-center text-secondary-400 dark:text-secondary-300 italic">
                          Belum ada skema tarif angkatan terdaftar.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end border-t pt-3">
                <Button variant="secondary" onClick={() => setShowTarifModal(false)} class="text-caption">
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- MODAL RIWAYAT TRANSAKSI & VOID (NEW) --- */}
        <Show when={showRiwayatModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-3xl p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <div>
                  <h3 class="font-bold text-secondary-800 text-base dark:text-white">Riwayat Pembayaran & Koreksi</h3>
                  <p class="text-fine text-secondary-400 dark:text-secondary-300">
                    Mahasiswa: {selectedTagihan()?.mahasiswa?.nama} ({selectedTagihan()?.mahasiswa?.nim})
                  </p>
                </div>
                <button
                  onClick={() => setShowRiwayatModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>

              {/* Angsuran Termin I/II */}
              <div class="overflow-x-auto border rounded-xl">
                <div class="px-3 py-2 bg-secondary-50 border-b font-bold text-caption text-secondary-600 dark:bg-secondary-800 dark:text-secondary-200">
                  Angsuran UKT (Termin I / II)
                </div>
                <table class="w-full text-left text-caption">
                  <thead class="bg-secondary-50 border-b dark:bg-secondary-800">
                    <tr>
                      <th class="p-3">Termin</th>
                      <th class="p-3">Nominal</th>
                      <th class="p-3">Terbayar</th>
                      <th class="p-3">Jatuh Tempo</th>
                      <th class="p-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={riwayatAngsuran()?.data}>
                      {(ang) => (
                        <tr class="border-b hover:bg-secondary-50/50 dark:hover:bg-secondary-800/50">
                          <td class="p-3 font-bold text-secondary-800 dark:text-white">Termin {ang.terminKe}</td>
                          <td class="p-3 font-semibold text-secondary-700">{formatRupiah(ang.nominal)}</td>
                          <td class="p-3 font-semibold text-action">{formatRupiah(ang.nominalTerbayar)}</td>
                          <td class="p-3 font-mono text-fine text-secondary-500 dark:text-secondary-300">
                            {ang.jatuhTempo}
                          </td>
                          <td class="p-3 text-center">
                            <span
                              class={`inline-flex px-2 py-0.5 rounded-full text-fine font-bold ${
                                ang.status === 'lunas'
                                  ? 'bg-green-50 text-green-700 border border-green-200'
                                  : ang.status === 'cicilan'
                                    ? 'bg-action-50 text-action border border-brand-200'
                                    : 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                              }`}
                            >
                              {ang.status === 'lunas' ? 'Lunas' : ang.status === 'cicilan' ? 'Cicilan' : 'Belum Bayar'}
                            </span>
                          </td>
                        </tr>
                      )}
                    </For>
                    <Show when={!riwayatAngsuran() || riwayatAngsuran()!.data.length === 0}>
                      <tr>
                        <td colspan="5" class="p-4 text-center text-secondary-400 italic">
                          Belum ada data angsuran.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="overflow-x-auto border rounded-xl">
                <table class="w-full text-left text-caption">
                  <thead class="bg-secondary-50 border-b dark:bg-secondary-800">
                    <tr>
                      <th class="p-3">Waktu Transaksi</th>
                      <th class="p-3">Nominal Bayar</th>
                      <th class="p-3">Keterangan/Koreksi</th>
                      <th class="p-3">Petugas</th>
                      <th class="p-3 text-center">Status</th>
                      <th class="p-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={riwayatTransactions()?.data}>
                      {(tr) => (
                        <tr
                          class={`border-b ${tr.isVoid ? 'bg-secondary-50/70 opacity-60 line-through' : 'hover:bg-secondary-50/50'}`}
                        >
                          <td class="p-3 font-mono text-fine">
                            {new Date(tr.tanggalTransaksi).toLocaleString('id-ID')}
                          </td>
                          <td class="p-3 font-semibold text-secondary-800 dark:text-white">
                            {formatRupiah(tr.nominalBayar)}
                          </td>
                          <td class="p-3 text-secondary-600 text-fine">{tr.catatanKoreksi || '-'}</td>
                          <td class="p-3 text-secondary-500 dark:text-secondary-300">{tr.petugas?.nama || 'System'}</td>
                          <td class="p-3 text-center">
                            <span
                              class={`inline-flex px-2 py-0.5 rounded-full text-fine font-bold ${
                                tr.isVoid
                                  ? 'bg-rose-50 text-rose-600 border border-rose-100'
                                  : 'bg-action-50 text-action border border-action-100'
                              }`}
                            >
                              {tr.isVoid ? 'Void (Batal)' : 'Sukses'}
                            </span>
                          </td>
                          <td class="p-3 text-center">
                            <Show when={!tr.isVoid && role() !== 'mahasiswa'}>
                              <button
                                onClick={() => handleVoid(tr.id)}
                                class="text-fine font-bold text-rose-500 hover:text-rose-700 px-2 py-1 rounded-lg hover:bg-rose-50 border border-rose-100 transition-colors dark:border-rose-800"
                              >
                                Void / Batalkan
                              </button>
                            </Show>
                          </td>
                        </tr>
                      )}
                    </For>
                    <Show when={!riwayatTransactions() || riwayatTransactions()!.data.length === 0}>
                      <tr>
                        <td colspan="6" class="p-6 text-center text-secondary-400 dark:text-secondary-300 italic">
                          Belum ada transaksi pembayaran yang tercatat.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="flex justify-end border-t pt-3">
                <Button variant="secondary" onClick={() => setShowRiwayatModal(false)} class="text-caption">
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        </Show>

        {/* --- MODAL EDIT NOMINAL TAGIHAN (NEW) --- */}
        <Show when={showEditModal()}>
          <div class="fixed inset-0 bg-secondary-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4 dark:bg-secondary-900">
              <div class="flex justify-between items-center border-b pb-2">
                <h3 class="font-bold text-secondary-800 text-base dark:text-white">Edit Nominal Tagihan</h3>
                <button
                  onClick={() => setShowEditModal(false)}
                  class="text-secondary-400 dark:text-secondary-300 hover:text-secondary-600"
                >
                  ❌
                </button>
              </div>
              <form onSubmit={submitEdit} class="flex flex-col gap-4">
                <div class="text-caption text-secondary-600 flex flex-col gap-1 font-medium bg-secondary-50 p-3 rounded-xl border border-secondary-100 dark:bg-secondary-800 dark:border-secondary-800">
                  <p>
                    Mahasiswa:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {selectedTagihan()?.mahasiswa?.nama}
                    </span>
                  </p>
                  <p>
                    NIM:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {selectedTagihan()?.mahasiswa?.nim}
                    </span>
                  </p>
                  <p>
                    Nominal Lama:{' '}
                    <span class="font-bold text-secondary-800 dark:text-white">
                      {formatRupiah(selectedTagihan()?.nominal || 0)}
                    </span>
                  </p>
                  <p>
                    Sudah Terbayar:{' '}
                    <span class="font-bold text-action">{formatRupiah(selectedTagihan()?.nominalTerbayar || 0)}</span>
                  </p>
                </div>
                <div class="flex flex-col gap-1.5">
                  <label class="text-caption font-bold text-secondary-700">Nominal Tagihan Baru (Rp)</label>
                  <input
                    type="number"
                    value={editNominal()}
                    onInput={(e) => setEditNominal(parseInt(e.currentTarget.value))}
                    class="border border-secondary-200 rounded-xl px-3 py-2 text-caption focus:outline-none focus:border-action text-secondary-900 dark:border-secondary-700 dark:text-white"
                  />
                </div>
                <div class="flex justify-end gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    class="px-3 py-2 text-caption font-bold text-secondary-500 hover:bg-secondary-50 rounded-xl border border-secondary-200 transition-colors dark:border-secondary-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    class="px-4 py-2 text-caption font-bold bg-action text-white hover:bg-action-dark rounded-xl transition-all dark:bg-action-dark dark:hover:bg-action"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* --- ONLINE PAYMENT MODAL (MAHASISWA) --- */}
        <Show when={showOnlinePayModal() && onlinePayItem()}>
          <PaymentModal
            isOpen={showOnlinePayModal()}
            onClose={() => {
              setShowOnlinePayModal(false);
              setOnlinePayItem(null);
            }}
            kategori="ukt"
            nominal={onlinePayItem()!.nominal - (onlinePayItem()!.nominalTerbayar || 0)}
            judulTagihan={`UKT / SPP Semester ${onlinePayItem()!.periodeId} - ${onlinePayItem()!.mahasiswa?.nama || ''}`}
            tagihanId={onlinePayItem()!.id}
            onSuccess={() => {
              refetch();
              refetchStats();
            }}
          />
        </Show>

        {/* --- PROOF PREVIEW MODAL (ADMIN KEUANGAN) --- */}
        <Show when={previewProofOrder()}>
          <Modal
            isOpen={Boolean(previewProofOrder())}
            onClose={() => setPreviewProofOrder(null)}
            title="Pratinjau Bukti Pembayaran"
            maxWidth="lg"
          >
            <div class="p-6 flex flex-col gap-4">
              <div class="bg-secondary-50 dark:bg-secondary-800 p-4 rounded-xl flex justify-between items-center text-xs">
                <div>
                  <div class="font-bold text-secondary-900 dark:text-white">Order #{previewProofOrder()?.orderId}</div>
                  <div class="text-secondary-500">
                    {previewProofOrder()?.mahasiswa?.nama || previewProofOrder()?.application?.namaLengkap}
                  </div>
                </div>
                <div class="font-mono font-bold text-action text-sm">
                  Rp {previewProofOrder()?.nominal.toLocaleString('id-ID')}
                </div>
              </div>

              <div class="border border-secondary-200 dark:border-secondary-700 rounded-xl p-2 bg-secondary-100 dark:bg-secondary-950 flex items-center justify-center min-h-[300px] overflow-hidden">
                <Show
                  when={
                    previewProofOrder()?.buktiBayarUrl?.startsWith('http') ||
                    previewProofOrder()?.buktiBayarUrl?.endsWith('.jpg') ||
                    previewProofOrder()?.buktiBayarUrl?.endsWith('.png') ||
                    previewProofOrder()?.buktiBayarUrl?.endsWith('.jpeg')
                  }
                  fallback={
                    <div class="text-center p-6 text-secondary-500">
                      <div class="text-3xl mb-2">📄</div>
                      <div class="text-sm font-semibold">{previewProofOrder()?.buktiBayarUrl}</div>
                      <div class="text-xs mt-1">Berkas transfer manual terlampir.</div>
                    </div>
                  }
                >
                  <img
                    src={previewProofOrder()?.buktiBayarUrl || ''}
                    alt="Bukti Transfer"
                    class="max-h-[450px] object-contain rounded-lg shadow-md"
                  />
                </Show>
              </div>

              <Show when={previewProofOrder()?.catatanPembayar}>
                <div class="text-xs bg-secondary-50 dark:bg-secondary-800 p-3 rounded-lg text-secondary-600 dark:text-secondary-300">
                  <span class="font-bold">Catatan Pembayar:</span> {previewProofOrder()?.catatanPembayar}
                </div>
              </Show>

              <div class="flex justify-end gap-2 mt-2">
                <Button variant="secondary" onClick={() => setPreviewProofOrder(null)}>
                  Tutup
                </Button>
                <Show when={previewProofOrder()?.status === 'pending'}>
                  <Button
                    variant="primary"
                    onClick={async () => {
                      const order = previewProofOrder()!;
                      setIsVerifying(true);
                      try {
                        await paymentController.approveVerification(order.orderId);
                        toast.showToast('Pembayaran berhasil disetujui', 'success');
                        setPreviewProofOrder(null);
                        refetchQueue();
                        refetch();
                      } catch (err: unknown) {
                        toast.showToast((err as Error).message || 'Gagal', 'error');
                      } finally {
                        setIsVerifying(false);
                      }
                    }}
                  >
                    ✓ Setujui Pembayaran
                  </Button>
                </Show>
              </div>
            </div>
          </Modal>
        </Show>

        {/* --- REJECT MODAL (ADMIN KEUANGAN) --- */}
        <Show when={rejectModalOrder()}>
          <Modal
            isOpen={Boolean(rejectModalOrder())}
            onClose={() => setRejectModalOrder(null)}
            title="Tolak Pembayaran"
            maxWidth="md"
          >
            <div class="p-6 flex flex-col gap-4">
              <p class="text-sm text-secondary-600 dark:text-secondary-300">
                Berikan alasan penolakan pembayaran untuk Order{' '}
                <span class="font-mono font-bold text-secondary-900 dark:text-white">
                  #{rejectModalOrder()?.orderId}
                </span>
                :
              </p>

              <div>
                <label class="block text-caption font-semibold text-secondary-700 dark:text-secondary-300 mb-1">
                  Alasan Penolakan <span class="text-rose-500">*</span>
                </label>
                <textarea
                  rows="3"
                  placeholder="Contoh: Bukti transfer buram / nominal tidak sesuai / nama pengirim tidak cocok"
                  value={rejectReason()}
                  onInput={(e) => setRejectReason(e.currentTarget.value)}
                  class="w-full px-3 py-2 text-sm bg-secondary-50 border border-secondary-200 rounded-xl focus:outline-none focus:border-rose-500 dark:bg-secondary-800 dark:border-secondary-700 dark:text-white"
                />
              </div>

              <div class="flex justify-end gap-2 mt-2">
                <Button variant="secondary" onClick={() => setRejectModalOrder(null)}>
                  Batal
                </Button>
                <button
                  onClick={async () => {
                    if (!rejectReason().trim()) {
                      toast.showToast('Alasan penolakan wajib diisi', 'error');
                      return;
                    }
                    setIsVerifying(true);
                    try {
                      await paymentController.rejectVerification(rejectModalOrder()!.orderId, rejectReason());
                      toast.showToast('Pembayaran telah ditolak', 'success');
                      setRejectModalOrder(null);
                      refetchQueue();
                    } catch (err: unknown) {
                      toast.showToast((err as Error).message || 'Gagal', 'error');
                    } finally {
                      setIsVerifying(false);
                    }
                  }}
                  disabled={isVerifying()}
                  class="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-caption transition-all"
                >
                  {isVerifying() ? 'Memproses...' : 'Tolak Pembayaran'}
                </button>
              </div>
            </div>
          </Modal>
        </Show>
      </div>
    </MainLayout>
  );
}
