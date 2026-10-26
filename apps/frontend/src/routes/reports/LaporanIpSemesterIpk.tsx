import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show, Suspense } from 'solid-js';
import { MainLayout } from '../../components/MainLayout';
import { ExportButtonGroup } from '../../components/reports/ExportButton';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { khsController, type LaporanIpkItem } from '../../controllers/khsController';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';
import { prodiController } from '../../controllers/prodiController';
import type { ExportColumn } from '../../utils/export';

function TableLoadingFallback() {
  return (
    <div class="w-full overflow-hidden rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 transition-colors duration-200">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-secondary-200/80 dark:divide-secondary-800 text-left text-sm">
          <tbody class="divide-y divide-secondary-200/50 dark:divide-secondary-800/60">
            <For each={Array.from({ length: 6 })}>
              {() => (
                <tr>
                  <td class="px-6 py-4">
                    <div class="h-4 w-3/4 rounded bg-secondary-100 dark:bg-secondary-800 animate-pulse" />
                  </td>
                  <td class="px-6 py-4">
                    <div class="h-4 w-1/2 rounded bg-secondary-100 dark:bg-secondary-800 animate-pulse" />
                  </td>
                  <td class="px-6 py-4">
                    <div class="h-4 w-2/3 rounded bg-secondary-100 dark:bg-secondary-800 animate-pulse" />
                  </td>
                  <td class="px-6 py-4">
                    <div class="h-4 w-1/3 rounded bg-secondary-100 dark:bg-secondary-800 animate-pulse" />
                  </td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function LaporanIpSemesterIpk() {
  const auth = useAuth();
  const toast = useToast();

  const [page, setPage] = createSignal(1);
  const [limit, setLimit] = createSignal(20);
  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  const [selectedProdi, setSelectedProdi] = createSignal('');
  const [selectedAngkatan, setSelectedAngkatan] = createSignal('');
  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  const [sortBy, setSortBy] = createSignal<'ips' | 'ipk' | 'nim' | 'nama' | 'sksSemester' | 'sksKumulatif'>('ips');
  const [sortOrder, setSortOrder] = createSignal<'asc' | 'desc'>('desc');

  let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(searchDebounceTimer);
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      setDebouncedSearch(value);
      setPage(1);
    }, 350);
  };

  const handleSortToggle = (col: 'ips' | 'ipk' | 'nim' | 'nama' | 'sksSemester' | 'sksKumulatif') => {
    if (sortBy() === col) {
      setSortOrder(sortOrder() === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  // Resources
  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));
  const [prodis] = createResource(() => prodiController.getAll('', 1, 100));

  // Default periode aktif
  createEffect(() => {
    const list = periodes()?.data;
    if (list && list.length > 0 && !selectedPeriode()) {
      const active = list.find((p) => p.aktif);
      if (active) setSelectedPeriode(active.id);
      else setSelectedPeriode(list[0].id);
    }
  });

  // Query Laporan
  const [laporanData, { refetch }] = createResource(
    () => ({
      periodeId: selectedPeriode(),
      programStudiId: selectedProdi(),
      angkatan: selectedAngkatan(),
      search: debouncedSearch(),
      sortBy: sortBy(),
      sortOrder: sortOrder(),
      page: page(),
      limit: limit(),
    }),
    async (params) => {
      if (!params.periodeId) return null;
      try {
        return await khsController.getLaporanIpk({
          periodeId: params.periodeId,
          programStudiId: params.programStudiId || undefined,
          angkatan: params.angkatan || undefined,
          search: params.search || undefined,
          sortBy: params.sortBy,
          sortOrder: params.sortOrder,
          page: params.page,
          limit: params.limit,
        });
      } catch (err: unknown) {
        console.error('Failed to load laporan IP & IPK:', err);
        toast.showToast('Gagal memuat laporan IP semester & IPK', 'error');
        return null;
      }
    },
  );

  // Export Columns definition
  const exportColumns: ExportColumn<LaporanIpkItem>[] = [
    { header: 'No', accessor: (_r, idx) => (idx !== undefined ? idx + 1 : 1) },
    { header: 'NIM', accessor: (r) => r.nim },
    { header: 'Nama Mahasiswa', accessor: (r) => r.nama },
    { header: 'Program Studi', accessor: (r) => r.programStudiNama },
    { header: 'Angkatan', accessor: (r) => r.angkatan || '-' },
    { header: 'Semester', accessor: (r) => r.semester },
    { header: 'SKS Semester', accessor: (r) => r.sksSemester },
    { header: 'IP Semester', accessor: (r) => r.ips.toFixed(2) },
    { header: 'SKS Kumulatif', accessor: (r) => r.sksKumulatif },
    { header: 'IP Kumulatif (IPK)', accessor: (r) => r.ipk.toFixed(2) },
    { header: 'Predikat', accessor: (r) => r.predikat || '-' },
  ];

  const fetchAllForExport = async (): Promise<LaporanIpkItem[]> => {
    if (!selectedPeriode()) return [];
    const res = await khsController.getLaporanIpk({
      periodeId: selectedPeriode(),
      programStudiId: selectedProdi() || undefined,
      angkatan: selectedAngkatan() || undefined,
      search: debouncedSearch() || undefined,
      sortBy: sortBy(),
      sortOrder: sortOrder(),
      exportAll: true,
    });
    return res.data;
  };

  const handlePrint = async () => {
    try {
      toast.showToast('Menyiapkan dokumen cetak...', 'info');
      const allData = await fetchAllForExport();
      if (!allData || allData.length === 0) {
        toast.showToast('Tidak ada data untuk dicetak', 'info');
        return;
      }

      const selectedPeriodeObj = periodes()?.data?.find((p) => p.id === selectedPeriode());
      const selectedProdiObj = prodis()?.data?.find((p) => String(p.id) === selectedProdi());
      const periodeLabel = selectedPeriodeObj ? selectedPeriodeObj.nama : selectedPeriode();
      const prodiLabel = selectedProdiObj ? selectedProdiObj.nama : 'Semua Program Studi';

      const printWin = window.open('', '_blank');
      if (!printWin) {
        toast.showToast('Pop-up terblokir. Izinkan pop-up untuk mencetak.', 'error');
        return;
      }

      const rowsHtml = allData
        .map(
          (item, idx) => `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td style="text-align: center; font-family: monospace;">${item.nim}</td>
          <td>${item.nama}</td>
          <td>${item.programStudiNama}</td>
          <td style="text-align: center;">${item.semester}</td>
          <td style="text-align: center;">${item.sksSemester}</td>
          <td style="text-align: center; font-weight: bold;">${item.ips.toFixed(2)}</td>
          <td style="text-align: center;">${item.sksKumulatif}</td>
          <td style="text-align: center; font-weight: bold;">${item.ipk.toFixed(2)}</td>
          <td style="text-align: center;">${item.predikat || '-'}</td>
        </tr>`,
        )
        .join('');

      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Laporan Perolehan IP Semester & IPK - ${periodeLabel}</title>
  <style>
    @page { size: landscape; margin: 15mm 15mm 15mm 15mm; }
    body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1d1d1f; margin: 0; padding: 15px; font-size: 11px; }
    .kop { text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 15px; }
    .kop h1 { font-size: 15px; margin: 0; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop h2 { font-size: 13px; margin: 3px 0; color: #333; }
    .kop p { font-size: 9px; margin: 0; color: #555; }
    .meta { margin-bottom: 12px; display: flex; justify-content: space-between; font-size: 11px; }
    .meta table { border: none; width: auto; font-size: 11px; }
    .meta td { padding: 2px 8px 2px 0; border: none; }
    table.data { width: 100%; border-collapse: collapse; font-size: 10px; margin-top: 5px; }
    table.data th, table.data td { border: 1px solid #777; padding: 4px 6px; }
    table.data th { background-color: #f2f2f7; text-align: center; font-weight: bold; }
    .ttd-container { margin-top: 30px; display: flex; justify-content: space-between; page-break-inside: avoid; }
    .ttd-box { width: 220px; text-align: center; font-size: 11px; }
    .ttd-space { height: 55px; }
  </style>
</head>
<body>
  <div class="kop">
    <h1>POLITEKNIK SOROWAKO</h1>
    <h2>LAPORAN PEROLEHAN INDEKS PRESTASI (IP) SEMESTER & IPK MAHASISWA</h2>
    <p>Jl. Sumantri Brojonegoro No. 1 Sorowako, Luwu Timur, Sulawesi Selatan 92984</p>
  </div>
  <div class="meta">
    <table>
      <tr><td><strong>Periode Semester</strong></td><td>: ${periodeLabel}</td></tr>
      <tr><td><strong>Program Studi</strong></td><td>: ${prodiLabel}</td></tr>
      <tr><td><strong>Total Mahasiswa</strong></td><td>: ${allData.length} orang</td></tr>
    </table>
    <table>
      <tr><td><strong>Tanggal Cetak</strong></td><td>: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</td></tr>
      <tr><td><strong>Waktu</strong></td><td>: ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA</td></tr>
    </table>
  </div>
  <table class="data">
    <thead>
      <tr>
        <th width="3%">No</th>
        <th width="10%">NIM</th>
        <th width="24%">Nama Mahasiswa</th>
        <th width="18%">Program Studi</th>
        <th width="5%">Smt</th>
        <th width="6%">SKS Smt</th>
        <th width="7%">IP Smt</th>
        <th width="6%">SKS Kum</th>
        <th width="7%">IPK</th>
        <th width="14%">Predikat</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="ttd-container">
    <div class="ttd-box">
      <p>Mengetahui,<br>Wakil Direktur I Bid. Akademik</p>
      <div class="ttd-space"></div>
      <p><strong>( .................................................. )</strong><br>NIP/NIDN. ..................................</p>
    </div>
    <div class="ttd-box">
      <p>Sorowako, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br>Ketua Program Studi</p>
      <div class="ttd-space"></div>
      <p><strong>( .................................................. )</strong><br>NIP/NIDN. ..................................</p>
    </div>
  </div>
  <script>
    window.onload = function() {
      window.print();
    };
  </script>
</body>
</html>
`;
      printWin.document.write(html);
      printWin.document.close();
    } catch (err) {
      console.error('Print failed:', err);
      toast.showToast('Gagal menyiapkan dokumen cetak', 'error');
    }
  };

  // Grade badge helper
  const getBadgeClass = (score: number) => {
    if (score >= 3.5) {
      return 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    }
    if (score >= 3.0) {
      return 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    }
    if (score >= 2.5) {
      return 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    }
    return 'bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  };

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        {/* Title and Top Action Bar */}
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="text-2xl font-bold tracking-tight text-secondary-900 dark:text-white">
              Laporan Perolehan IP Semester & IPK
            </h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-400 mt-1">
              Rekapitulasi perolehan indeks prestasi semester (IPS) dan kumulatif (IPK) tiap mahasiswa per periode
              semester.
            </p>
          </div>

          <div class="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={handlePrint}
              class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-all focus:outline-none active:scale-95 shadow-sm"
              title="Cetak langsung dokumen laporan"
            >
              <span>🖨️</span>
              <span>Cetak Laporan</span>
            </button>

            <ExportButtonGroup
              onFetchAll={fetchAllForExport}
              columns={exportColumns}
              filename={`laporan_ips_ipk_${selectedPeriode() || 'all'}`}
              title="LAPORAN PEROLEHAN IP SEMESTER & IPK MAHASISWA"
              subtitle={`Periode: ${selectedPeriode() || '-'} | Prodi: ${selectedProdi() || 'Semua'}`}
            />
          </div>
        </div>

        {/* Filter Toolbar */}
        <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm transition-colors duration-200">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* Periode Semester */}
            <div>
              <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5">
                Periode Semester
              </label>
              <select
                value={selectedPeriode()}
                onChange={(e) => {
                  setSelectedPeriode(e.currentTarget.value);
                  setPage(1);
                }}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action transition-all"
              >
                <For each={periodes()?.data}>
                  {(p) => (
                    <option value={p.id}>
                      {p.nama} {p.aktif ? '(Aktif)' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>

            {/* Filter Program Studi */}
            <div>
              <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5">
                Program Studi
              </label>
              <select
                value={selectedProdi()}
                onChange={(e) => {
                  setSelectedProdi(e.currentTarget.value);
                  setPage(1);
                }}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action transition-all"
              >
                <option value="">Semua Program Studi</option>
                <For each={prodis()?.data}>{(pr) => <option value={pr.id}>{pr.nama}</option>}</For>
              </select>
            </div>

            {/* Filter Angkatan */}
            <div>
              <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5">
                Angkatan
              </label>
              <input
                type="text"
                placeholder="Semua Angkatan (misal: 2024)"
                value={selectedAngkatan()}
                onInput={(e) => {
                  setSelectedAngkatan(e.currentTarget.value.trim());
                  setPage(1);
                }}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action transition-all"
              />
            </div>

            {/* Search Input */}
            <div>
              <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5">
                Cari NIM / Nama
              </label>
              <div class="relative">
                <input
                  type="text"
                  placeholder="Ketik NIM atau nama..."
                  value={search()}
                  onInput={(e) => handleSearchChange(e.currentTarget.value)}
                  class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 pl-8 pr-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action transition-all"
                />
                <svg
                  class="w-3.5 h-3.5 text-secondary-400 absolute left-2.5 top-2.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Summary Metric Cards */}
        <Show when={laporanData()?.summary}>
          {(summary) => (
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {/* Card 1: Total Mahasiswa */}
              <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 transition-all shadow-sm">
                <p class="text-xs font-medium text-secondary-500 dark:text-secondary-400">Total Mahasiswa Terdaftar</p>
                <div class="mt-2 flex items-baseline gap-2">
                  <span class="text-2xl font-bold text-secondary-900 dark:text-white">
                    {summary().totalMahasiswa.toLocaleString('id-ID')}
                  </span>
                  <span class="text-xs text-secondary-500">orang</span>
                </div>
              </div>

              {/* Card 2: Rata-Rata IPS */}
              <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 transition-all shadow-sm">
                <p class="text-xs font-medium text-secondary-500 dark:text-secondary-400">Rata-Rata IP Semester</p>
                <div class="mt-2 flex items-baseline gap-2">
                  <span class="text-2xl font-bold text-action dark:text-blue-400">
                    {summary().rataRataIps.toFixed(2)}
                  </span>
                  <span class="text-xs text-secondary-500">skala 4.00</span>
                </div>
              </div>

              {/* Card 3: Rata-Rata IPK */}
              <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 transition-all shadow-sm">
                <p class="text-xs font-medium text-secondary-500 dark:text-secondary-400">Rata-Rata IPK Kumulatif</p>
                <div class="mt-2 flex items-baseline gap-2">
                  <span class="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {summary().rataRataIpk.toFixed(2)}
                  </span>
                  <span class="text-xs text-secondary-500">(Max: {summary().ipkTertinggi.toFixed(2)})</span>
                </div>
              </div>

              {/* Card 4: Mahasiswa IPK >= 3.50 */}
              <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 transition-all shadow-sm">
                <p class="text-xs font-medium text-secondary-500 dark:text-secondary-400">IPK ≥ 3.50 (Cum Laude)</p>
                <div class="mt-2 flex items-baseline gap-2">
                  <span class="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                    {summary().distribusiIpk.sangatMemuaskan}
                  </span>
                  <span class="text-xs text-secondary-500">
                    (
                    {summary().totalMahasiswa > 0
                      ? ((summary().distribusiIpk.sangatMemuaskan / summary().totalMahasiswa) * 100).toFixed(1)
                      : 0}
                    %)
                  </span>
                </div>
              </div>
            </div>
          )}
        </Show>

        {/* Data Table Container */}
        <div class="overflow-hidden rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 shadow-sm transition-colors duration-200">
          <Suspense fallback={<TableLoadingFallback />}>
            <div class="overflow-x-auto">
              <table class="min-w-full divide-y divide-secondary-200/80 dark:divide-secondary-800 text-left text-sm">
                <thead>
                  <tr class="bg-secondary-50/75 dark:bg-secondary-800/40 text-xs font-semibold text-secondary-600 dark:text-secondary-400">
                    <th scope="col" class="py-3.5 pl-4 pr-2 text-center w-12">
                      No
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('nim')}
                      class="px-3 py-3.5 cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center gap-1.5">
                        <span>NIM</span>
                        <Show when={sortBy() === 'nim'}>
                          <span>{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('nama')}
                      class="px-3 py-3.5 cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center gap-1.5">
                        <span>Nama Mahasiswa</span>
                        <Show when={sortBy() === 'nama'}>
                          <span>{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th scope="col" class="px-3 py-3.5">
                      Program Studi
                    </th>
                    <th scope="col" class="px-2 py-3.5 text-center w-16">
                      Smt
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('sksSemester')}
                      class="px-2 py-3.5 text-center cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center justify-center gap-1">
                        <span>SKS Smt</span>
                        <Show when={sortBy() === 'sksSemester'}>
                          <span>{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('ips')}
                      class="px-3 py-3.5 text-center cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center justify-center gap-1">
                        <span>IP Semester (IPS)</span>
                        <Show when={sortBy() === 'ips'}>
                          <span class="text-action font-bold">{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('sksKumulatif')}
                      class="px-2 py-3.5 text-center cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center justify-center gap-1">
                        <span>SKS Kum</span>
                        <Show when={sortBy() === 'sksKumulatif'}>
                          <span>{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th
                      scope="col"
                      onClick={() => handleSortToggle('ipk')}
                      class="px-3 py-3.5 text-center cursor-pointer hover:text-action transition-colors select-none"
                    >
                      <div class="flex items-center justify-center gap-1">
                        <span>IP Kumulatif (IPK)</span>
                        <Show when={sortBy() === 'ipk'}>
                          <span class="text-action font-bold">{sortOrder() === 'asc' ? '↑' : '↓'}</span>
                        </Show>
                      </div>
                    </th>
                    <th scope="col" class="py-3.5 pl-3 pr-4 text-center">
                      Predikat
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-secondary-200/50 dark:divide-secondary-800/60">
                  <Show
                    when={laporanData()?.data && laporanData()!.data.length > 0}
                    fallback={
                      <tr>
                        <td colspan={10} class="py-12 text-center text-secondary-500 dark:text-secondary-400">
                          <span class="text-3xl block mb-2">📋</span>
                          Tidak ada data mahasiswa untuk kriteria pencarian dan periode ini.
                        </td>
                      </tr>
                    }
                  >
                    <For each={laporanData()?.data}>
                      {(item, idx) => {
                        const rowNumber = () => (page() - 1) * limit() + idx() + 1;
                        return (
                          <tr class="hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30 transition-colors">
                            <td class="py-3 pl-4 pr-2 text-center text-xs text-secondary-400 font-mono">
                              {rowNumber()}
                            </td>
                            <td class="px-3 py-3 text-xs font-mono font-medium text-secondary-900 dark:text-secondary-100">
                              {item.nim}
                            </td>
                            <td class="px-3 py-3 text-xs font-semibold text-secondary-900 dark:text-white">
                              {item.nama}
                            </td>
                            <td class="px-3 py-3 text-xs text-secondary-600 dark:text-secondary-300">
                              {item.programStudiNama}
                            </td>
                            <td class="px-2 py-3 text-center text-xs font-medium text-secondary-600 dark:text-secondary-400">
                              {item.semester}
                            </td>
                            <td class="px-2 py-3 text-center text-xs font-medium text-secondary-700 dark:text-secondary-300">
                              {item.sksSemester}
                            </td>
                            <td class="px-3 py-3 text-center">
                              <span
                                class={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getBadgeClass(item.ips)}`}
                              >
                                {item.ips.toFixed(2)}
                              </span>
                            </td>
                            <td class="px-2 py-3 text-center text-xs font-medium text-secondary-700 dark:text-secondary-300">
                              {item.sksKumulatif}
                            </td>
                            <td class="px-3 py-3 text-center">
                              <span
                                class={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${getBadgeClass(item.ipk)}`}
                              >
                                {item.ipk.toFixed(2)}
                              </span>
                            </td>
                            <td class="py-3 pl-3 pr-4 text-center text-xs text-secondary-600 dark:text-secondary-400">
                              {item.predikat || '-'}
                            </td>
                          </tr>
                        );
                      }}
                    </For>
                  </Show>
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <Show when={laporanData()?.pagination}>
              {(pag) => (
                <div class="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3.5 border-t border-secondary-200/80 dark:border-secondary-800 text-xs text-secondary-500">
                  <div class="flex items-center gap-2">
                    <span>Baris per halaman:</span>
                    <select
                      value={limit()}
                      onChange={(e) => {
                        setLimit(Number(e.currentTarget.value));
                        setPage(1);
                      }}
                      class="rounded-lg border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 px-2 py-1 text-xs text-secondary-800 dark:text-secondary-200"
                    >
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                    <span>
                      Menampilkan {pag().total === 0 ? 0 : (pag().page - 1) * pag().limit + 1} -{' '}
                      {Math.min(pag().page * pag().limit, pag().total)} dari {pag().total} mahasiswa
                    </span>
                  </div>

                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pag().page <= 1}
                      onClick={() => setPage(page() - 1)}
                      class="px-2.5 py-1 rounded-lg border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-colors"
                    >
                      ← Sebelumnya
                    </button>
                    <span class="px-2 font-medium">
                      Halaman {pag().page} dari {Math.max(1, pag().totalPages)}
                    </span>
                    <button
                      type="button"
                      disabled={pag().page >= pag().totalPages}
                      onClick={() => setPage(page() + 1)}
                      class="px-2.5 py-1 rounded-lg border border-secondary-200 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-colors"
                    >
                      Berikutnya →
                    </button>
                  </div>
                </div>
              )}
            </Show>
          </Suspense>
        </div>
      </div>
    </MainLayout>
  );
}
