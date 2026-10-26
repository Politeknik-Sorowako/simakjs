import { createResource, createSignal, For, onMount, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../../components/cetak/KopSurat';
import { BarChart, PieChart, StatCard } from '../../components/charts';
import { MainLayout } from '../../components/MainLayout';
import { ExportButtonGroup } from '../../components/reports/ExportButton';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../contexts/ToastContext';
import { type PaymentOrder, paymentController } from '../../controllers/paymentController';
import { type KopSurat as KopData, systemController } from '../../controllers/systemController';
import { ExportColumn } from '../../utils/export';

export default function LaporanAliranKas() {
  const toast = useToast();

  // Filter States
  const [presetRange, setPresetRange] = createSignal<'today' | '7days' | '30days' | 'month' | 'year' | 'custom'>(
    'month',
  );
  const [startDate, setStartDate] = createSignal('');
  const [endDate, setEndDate] = createSignal('');
  const [kategori, setKategori] = createSignal<string>('');
  const [metode, setMetode] = createSignal<string>('');
  const [search, setSearch] = createSignal<string>('');
  const [page, setPage] = createSignal(1);
  const [isPrintMode, setIsPrintMode] = createSignal(false);

  // Institution Kop Surat
  const [kop] = createResource<KopData>(() => systemController.getKop().catch(() => KOPI_FALLBACK));

  // Helper date formatting YYYY-MM-DD
  const formatYmd = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const applyPreset = (preset: 'today' | '7days' | '30days' | 'month' | 'year' | 'custom') => {
    setPresetRange(preset);
    const now = new Date();
    if (preset === 'today') {
      const todayStr = formatYmd(now);
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === '7days') {
      const past = new Date();
      past.setDate(past.getDate() - 7);
      setStartDate(formatYmd(past));
      setEndDate(formatYmd(now));
    } else if (preset === '30days') {
      const past = new Date();
      past.setDate(past.getDate() - 30);
      setStartDate(formatYmd(past));
      setEndDate(formatYmd(now));
    } else if (preset === 'month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setStartDate(formatYmd(firstDay));
      setEndDate(formatYmd(lastDay));
    } else if (preset === 'year') {
      const firstDay = new Date(now.getFullYear(), 0, 1);
      const lastDay = new Date(now.getFullYear(), 11, 31);
      setStartDate(formatYmd(firstDay));
      setEndDate(formatYmd(lastDay));
    }
    setPage(1);
  };

  onMount(() => {
    applyPreset('month');
  });

  // Resources
  const [summary, { refetch: refetchSummary }] = createResource(
    () => ({
      startDate: startDate(),
      endDate: endDate(),
      kategori: kategori(),
      metode: metode(),
    }),
    async (params) => {
      try {
        return await paymentController.getCashFlowSummary(params);
      } catch (e) {
        console.error('Failed to fetch cash flow summary:', e);
        return null;
      }
    },
  );

  const [trend] = createResource(
    () => ({
      startDate: startDate(),
      endDate: endDate(),
      kategori: kategori(),
    }),
    async (params) => {
      try {
        return await paymentController.getCashFlowTrend(params);
      } catch (e) {
        console.error('Failed to fetch cash flow trend:', e);
        return [];
      }
    },
  );

  const [ledger, { refetch: refetchLedger }] = createResource(
    () => ({
      startDate: startDate(),
      endDate: endDate(),
      kategori: kategori(),
      metode: metode(),
      search: search(),
      page: page(),
      limit: 20,
    }),
    async (params) => {
      try {
        return await paymentController.getCashFlowLedger(params);
      } catch (e) {
        console.error('Failed to fetch cash flow ledger:', e);
        return null;
      }
    },
  );

  const formatRupiah = (val?: number | null) => {
    return `Rp ${(val ?? 0).toLocaleString('id-ID')}`;
  };

  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  // Export Columns
  const exportColumns: ExportColumn[] = [
    { header: 'Order ID', accessor: 'orderId' },
    {
      header: 'Waktu Bayar',
      accessor: (row: Record<string, unknown>) => formatDateTime((row.paidAt || row.createdAt) as string),
    },
    {
      header: 'Kategori',
      accessor: (row: Record<string, unknown>) => {
        const k = row.kategori as string;
        if (k === 'ukt') return 'SPP / UKT Kuliah';
        if (k === 'pmb_pendaftaran') return 'PMB Form Pendaftaran';
        if (k === 'pmb_daftar_ulang') return 'PMB Daftar Ulang';
        return k;
      },
    },
    {
      header: 'Penyetor / Mahasiswa',
      accessor: (row: Record<string, unknown>) => {
        const m = row.mahasiswa as { nim?: string; nama?: string } | undefined;
        const a = row.application as { noPendaftar?: string; namaLengkap?: string } | undefined;
        if (m) return `${m.nim} - ${m.nama}`;
        if (a) return `${a.noPendaftar} - ${a.namaLengkap}`;
        return '-';
      },
    },
    {
      header: 'Metode',
      accessor: (row: Record<string, unknown>) => {
        const m = row.metodePembayaran as string;
        const ch = (row.channelKode as string) || '';
        return `${m.toUpperCase()} ${ch ? `(${ch.toUpperCase()})` : ''}`.trim();
      },
    },
    {
      header: 'Arus Kas (Debit)',
      accessor: (row: Record<string, unknown>) => (row.nominal as number) || 0,
    },
    { header: 'Status', accessor: 'status' },
  ];

  const handleFetchAllForExport = async (): Promise<unknown[]> => {
    try {
      const res = await paymentController.getCashFlowLedger({
        startDate: startDate(),
        endDate: endDate(),
        kategori: kategori(),
        metode: metode(),
        search: search(),
        page: 1,
        limit: 10000,
      });
      return res.data || [];
    } catch {
      toast.showToast('Gagal memuat seluruh data kas untuk diekspor', 'error');
      return [];
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        {/* TOP BAR / HEADER */}
        <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div class="flex items-center gap-3">
              <span class="p-2.5 bg-action/10 text-action rounded-2xl dark:bg-action/20">
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </span>
              <div>
                <h1 class="page-title text-2xl font-bold tracking-tight">Laporan Aliran Kas (Cash Flow)</h1>
                <p class="text-sm text-secondary-500 dark:text-secondary-400">
                  Monitoring kas masuk realtime, rekapitulasi pembayaran UKT & PMB, serta mutasi buku kas
                </p>
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <Button variant="secondary" onClick={handlePrint} class="flex items-center gap-2 rounded-full px-4 py-2">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
                />
              </svg>
              Cetak Dokumen
            </Button>
            <ExportButtonGroup
              onFetchAll={handleFetchAllForExport}
              columns={exportColumns}
              filename={`Aliran_Kas_${startDate() || 'all'}_sd_${endDate() || 'now'}`}
              title="Laporan Aliran Kas"
              subtitle={`Periode: ${startDate() || 'Awal'} s.d. ${endDate() || 'Sekarang'}`}
            />
          </div>
        </div>

        {/* PRINT VIEW CONTAINER (Visible during window.print) */}
        <div class="hidden print:block print:w-full print:bg-white print:text-black">
          <KopSurat kop={kop() ?? KOPI_FALLBACK} />
          <div class="text-center my-4">
            <h2 class="text-xl font-bold uppercase tracking-wider">LAPORAN MUTASI ARUS KAS (CASH FLOW)</h2>
            <p class="text-xs text-gray-600">
              Periode Pembukuan: {startDate() || 'Awal'} s.d. {endDate() || 'Sekarang'}
            </p>
          </div>

          {/* Print Summary Strip */}
          <div class="grid grid-cols-3 gap-4 border border-gray-300 p-4 mb-4 text-sm">
            <div>
              <span class="block text-xs text-gray-500 font-semibold uppercase">Total Kas Masuk (Inflow)</span>
              <span class="text-base font-bold text-green-700">{formatRupiah(summary()?.totalInflow)}</span>
            </div>
            <div>
              <span class="block text-xs text-gray-500 font-semibold uppercase">Kas Keluar / Batal (Outflow)</span>
              <span class="text-base font-bold text-red-600">{formatRupiah(summary()?.totalOutflow)}</span>
            </div>
            <div>
              <span class="block text-xs text-gray-500 font-semibold uppercase">Net Cash Flow</span>
              <span class="text-base font-bold text-blue-700">{formatRupiah(summary()?.netCashFlow)}</span>
            </div>
          </div>

          <table class="w-full text-xs border-collapse border border-gray-300">
            <thead>
              <tr class="bg-gray-100 border-b border-gray-300">
                <th class="border border-gray-300 p-2 text-left">No</th>
                <th class="border border-gray-300 p-2 text-left">Order ID</th>
                <th class="border border-gray-300 p-2 text-left">Waktu Bayar</th>
                <th class="border border-gray-300 p-2 text-left">Kategori</th>
                <th class="border border-gray-300 p-2 text-left">Penyetor</th>
                <th class="border border-gray-300 p-2 text-left">Metode</th>
                <th class="border border-gray-300 p-2 text-right">Debit (Masuk)</th>
              </tr>
            </thead>
            <tbody>
              <For each={ledger()?.data || []}>
                {(row, idx) => (
                  <tr class="border-b border-gray-200">
                    <td class="border border-gray-300 p-2 text-center">{idx() + 1}</td>
                    <td class="border border-gray-300 p-2 font-mono font-medium">{row.orderId}</td>
                    <td class="border border-gray-300 p-2">{formatDateTime(row.paidAt || row.createdAt)}</td>
                    <td class="border border-gray-300 p-2 uppercase text-[10px]">{row.kategori}</td>
                    <td class="border border-gray-300 p-2">
                      {row.mahasiswa?.nama || row.application?.namaLengkap || '-'}
                    </td>
                    <td class="border border-gray-300 p-2 uppercase">
                      {row.metodePembayaran} {row.channelKode ? `(${row.channelKode})` : ''}
                    </td>
                    <td class="border border-gray-300 p-2 text-right font-semibold">{formatRupiah(row.nominal)}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>

          <div class="mt-8 flex justify-end text-xs">
            <div class="text-center w-56">
              <p>
                Sorowako, {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <p class="font-semibold mt-1">Bagian Keuangan & Kasir</p>
              <div class="h-16" />
              <p class="font-bold underline">( Petugas Keuangan )</p>
              <p class="text-gray-500 text-[10px]">Politeknik Sorowako</p>
            </div>
          </div>
        </div>

        {/* SCREEN VIEW (Hidden during print) */}
        <div class="print:hidden flex flex-col gap-6">
          {/* FILTER CARD */}
          <div class="bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 rounded-3xl p-5 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-4 mb-4 pb-3 border-b border-secondary-100 dark:border-secondary-800">
              <div class="flex items-center gap-2">
                <span class="text-xs font-semibold text-secondary-500 uppercase tracking-wider">Preset Rentang:</span>
                <div class="inline-flex rounded-full bg-secondary-100 dark:bg-secondary-800 p-1">
                  <button
                    type="button"
                    onClick={() => applyPreset('today')}
                    class={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      presetRange() === 'today'
                        ? 'bg-action text-white shadow-sm'
                        : 'text-secondary-600 dark:text-secondary-300 hover:text-action'
                    }`}
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('7days')}
                    class={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      presetRange() === '7days'
                        ? 'bg-action text-white shadow-sm'
                        : 'text-secondary-600 dark:text-secondary-300 hover:text-action'
                    }`}
                  >
                    7 Hari
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('month')}
                    class={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      presetRange() === 'month'
                        ? 'bg-action text-white shadow-sm'
                        : 'text-secondary-600 dark:text-secondary-300 hover:text-action'
                    }`}
                  >
                    Bulan Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('year')}
                    class={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      presetRange() === 'year'
                        ? 'bg-action text-white shadow-sm'
                        : 'text-secondary-600 dark:text-secondary-300 hover:text-action'
                    }`}
                  >
                    Tahun Ini
                  </button>
                </div>
              </div>

              <div class="text-xs text-secondary-400">
                Menampilkan data:{' '}
                <span class="font-medium text-secondary-700 dark:text-secondary-200">{startDate() || 'Awal'}</span> s.d.{' '}
                <span class="font-medium text-secondary-700 dark:text-secondary-200">{endDate() || 'Hari ini'}</span>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label class="block text-xs font-semibold text-secondary-500 uppercase tracking-wider mb-1.5">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  value={startDate()}
                  onInput={(e) => {
                    setStartDate(e.currentTarget.value);
                    setPresetRange('custom');
                    setPage(1);
                  }}
                  class="w-full px-3 py-2 text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-secondary-500 uppercase tracking-wider mb-1.5">
                  Tanggal Selesai
                </label>
                <input
                  type="date"
                  value={endDate()}
                  onInput={(e) => {
                    setEndDate(e.currentTarget.value);
                    setPresetRange('custom');
                    setPage(1);
                  }}
                  class="w-full px-3 py-2 text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-secondary-500 uppercase tracking-wider mb-1.5">
                  Kategori Arus Kas
                </label>
                <select
                  value={kategori()}
                  onChange={(e) => {
                    setKategori(e.currentTarget.value);
                    setPage(1);
                  }}
                  class="w-full px-3 py-2 text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <option value="">Semua Kategori</option>
                  <option value="ukt">SPP / UKT Mahasiswa</option>
                  <option value="pmb_pendaftaran">PMB Pendaftaran</option>
                  <option value="pmb_daftar_ulang">PMB Daftar Ulang</option>
                </select>
              </div>

              <div>
                <label class="block text-xs font-semibold text-secondary-500 uppercase tracking-wider mb-1.5">
                  Metode Pembayaran
                </label>
                <select
                  value={metode()}
                  onChange={(e) => {
                    setMetode(e.currentTarget.value);
                    setPage(1);
                  }}
                  class="w-full px-3 py-2 text-sm rounded-xl border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
                >
                  <option value="">Semua Metode</option>
                  <option value="qris">QRIS Realtime</option>
                  <option value="va">Virtual Account</option>
                  <option value="transfer_manual">Transfer Manual Bank</option>
                  <option value="kasir">Loket Kasir</option>
                </select>
              </div>
            </div>
          </div>

          {/* KPI STAT CARDS */}
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Total Kas Masuk (Inflow)"
              value={formatRupiah(summary()?.totalInflow)}
              color="green"
              icon={
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 11l5-5m0 0l5 5m-5-5v12" />
                </svg>
              }
            />
            <StatCard
              title="Kas Keluar / Void (Outflow)"
              value={formatRupiah(summary()?.totalOutflow)}
              color="rose"
              icon={
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M17 13l-5 5m0 0l-5-5m5 5V6"
                  />
                </svg>
              }
            />
            <StatCard
              title="Net Cash Flow"
              value={formatRupiah(summary()?.netCashFlow)}
              color="brand"
              icon={
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              }
            />
            <StatCard
              title="Volume Transaksi Lunas"
              value={`${summary()?.totalTransaksi ?? 0} Transaksi`}
              color="accent"
              icon={
                <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                  />
                </svg>
              }
            />
          </div>

          {/* VISUAL CHARTS SECTION */}
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Daily Trend Chart (2 Cols) */}
            <div class="lg:col-span-2 bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 rounded-3xl p-6 shadow-sm">
              <div class="flex items-center justify-between mb-4">
                <div>
                  <h3 class="font-bold text-lg text-secondary-900 dark:text-white">Tren Penerimaan Kas Harian</h3>
                  <p class="text-xs text-secondary-500">Akumulasi penerimaan kas masuk per tanggal</p>
                </div>
                <span class="text-xs font-semibold px-2.5 py-1 bg-action/10 text-action rounded-full">
                  {(trend() || []).length} Periode Hari
                </span>
              </div>

              <Show
                when={(trend() || []).length > 0}
                fallback={
                  <div class="h-64 flex flex-col items-center justify-center text-secondary-400">
                    <svg class="w-12 h-12 mb-2 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.5"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                      />
                    </svg>
                    <p class="text-sm">Belum ada transaksi pada rentang tanggal ini</p>
                  </div>
                }
              >
                <div class="h-72">
                  <BarChart
                    labels={(trend() || []).map((t) => t.tanggal)}
                    datasets={[
                      {
                        label: 'Penerimaan Kas (Rp)',
                        data: (trend() || []).map((t) => t.nominal),
                        backgroundColor: '#0066cc',
                      },
                    ]}
                    height={280}
                  />
                </div>
              </Show>
            </div>

            {/* Distribution by Payment Method (1 Col) */}
            <div class="bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div class="flex items-center justify-between mb-4">
                  <div>
                    <h3 class="font-bold text-lg text-secondary-900 dark:text-white">Metode Pembayaran</h3>
                    <p class="text-xs text-secondary-500">Komposisi kanal pembayaran</p>
                  </div>
                </div>

                <Show
                  when={(summary()?.breakdownMetode || []).length > 0}
                  fallback={
                    <div class="h-64 flex flex-col items-center justify-center text-secondary-400">
                      <p class="text-sm">Tidak ada data kanal pembayaran</p>
                    </div>
                  }
                >
                  <div class="h-56">
                    <PieChart
                      labels={(summary()?.breakdownMetode || []).map((b) =>
                        `${b.metode.toUpperCase()} ${b.channel ? `(${b.channel})` : ''}`.trim(),
                      )}
                      data={(summary()?.breakdownMetode || []).map((b) => b.nominal)}
                      donut={true}
                      height={220}
                    />
                  </div>

                  <div class="mt-4 space-y-2 text-xs">
                    <For each={summary()?.breakdownMetode || []}>
                      {(m) => (
                        <div class="flex items-center justify-between py-1 border-b border-secondary-100 dark:border-secondary-800">
                          <span class="font-medium text-secondary-700 dark:text-secondary-300">
                            {m.metode.toUpperCase()} {m.channel ? `(${m.channel})` : ''}
                          </span>
                          <span class="font-semibold text-secondary-900 dark:text-white">
                            {formatRupiah(m.nominal)} ({m.count}x)
                          </span>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </div>
          </div>

          {/* CASH LEDGER TABLE (Buku Kas Masuk) */}
          <div class="bg-white dark:bg-secondary-900 border border-secondary-200 dark:border-secondary-800 rounded-3xl p-6 shadow-sm">
            <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
              <div>
                <h3 class="font-bold text-lg text-secondary-900 dark:text-white">Buku Mutasi Kas (Cash Ledger)</h3>
                <p class="text-xs text-secondary-500">
                  Daftar transaksi kas masuk detail yang terverifikasi dan settled
                </p>
              </div>

              <div class="w-full md:w-72">
                <input
                  type="text"
                  placeholder="Cari Order ID, NIM, atau Nama..."
                  value={search()}
                  onInput={(e) => {
                    setSearch(e.currentTarget.value);
                    setPage(1);
                  }}
                  class="w-full px-3.5 py-2 text-sm rounded-full border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
                />
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 dark:border-secondary-800 text-caption font-semibold text-secondary-400 uppercase tracking-wider">
                    <th class="py-3 px-4">Order ID & Waktu</th>
                    <th class="py-3 px-4">Kategori & Pendaftar</th>
                    <th class="py-3 px-4">Metode Bayar</th>
                    <th class="py-3 px-4 text-right">Debit (Kas Masuk)</th>
                    <th class="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800 text-sm">
                  <Show
                    when={(ledger()?.data || []).length > 0}
                    fallback={
                      <tr>
                        <td colspan={5} class="py-12 text-center text-secondary-400">
                          Tidak ada mutasi kas yang cocok dengan kriteria pencarian.
                        </td>
                      </tr>
                    }
                  >
                    <For each={ledger()?.data || []}>
                      {(item) => (
                        <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition-colors">
                          <td class="py-3.5 px-4">
                            <span class="font-mono font-semibold text-action block text-xs">{item.orderId}</span>
                            <span class="text-xs text-secondary-400">
                              {formatDateTime(item.paidAt || item.createdAt)}
                            </span>
                          </td>
                          <td class="py-3.5 px-4">
                            <div class="font-medium text-secondary-900 dark:text-white">
                              {item.mahasiswa
                                ? `${item.mahasiswa.nim} - ${item.mahasiswa.nama}`
                                : item.application
                                  ? `${item.application.noPendaftar} - ${item.application.namaLengkap}`
                                  : '-'}
                            </div>
                            <span class="inline-block mt-0.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300">
                              {item.kategori === 'ukt'
                                ? 'UKT Kuliah'
                                : item.kategori === 'pmb_pendaftaran'
                                  ? 'PMB Pendaftaran'
                                  : 'PMB Daftar Ulang'}
                            </span>
                          </td>
                          <td class="py-3.5 px-4">
                            <div class="font-medium text-secondary-800 dark:text-secondary-200 uppercase text-xs">
                              {item.metodePembayaran}
                            </div>
                            <Show when={item.channelKode}>
                              <span class="text-[11px] text-secondary-400 font-mono">
                                {item.channelKode?.toUpperCase()}
                              </span>
                            </Show>
                          </td>
                          <td class="py-3.5 px-4 text-right">
                            <span class="font-bold text-green-600 dark:text-green-400 font-mono">
                              +{formatRupiah(item.nominal)}
                            </span>
                          </td>
                          <td class="py-3.5 px-4 text-center">
                            <span class="px-2.5 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                              Lunas / Settled
                            </span>
                          </td>
                        </tr>
                      )}
                    </For>
                  </Show>
                </tbody>
              </table>
            </div>

            {/* PAGINATION */}
            <Show when={ledger() && (ledger()?.meta?.totalPages || 1) > 1}>
              <div class="flex items-center justify-between pt-4 mt-2 border-t border-secondary-100 dark:border-secondary-800 text-xs text-secondary-500">
                <div>
                  Halaman <span class="font-semibold text-secondary-900 dark:text-white">{page()}</span> dari{' '}
                  <span class="font-semibold text-secondary-900 dark:text-white">{ledger()?.meta?.totalPages}</span>{' '}
                  (Total {ledger()?.meta?.total} transaksi)
                </div>
                <div class="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page() <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page() >= (ledger()?.meta?.totalPages || 1)}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Selanjutnya
                  </Button>
                </div>
              </div>
            </Show>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
