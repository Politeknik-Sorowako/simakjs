import { createEffect, createResource, createSignal, For, on, onCleanup, Show, Suspense } from 'solid-js';
import { PieChart, StatCard } from '../../components/charts';
import { MainLayout } from '../../components/MainLayout';
import { ExportButtonGroup } from '../../components/reports/ExportButton';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { bimbinganController, type Pelanggaran } from '../../controllers/bimbinganController';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';
import { prodiController } from '../../controllers/prodiController';
import { ExportColumn } from '../../utils/export';

function formatNomorPasal(nomorPasal?: string | null): string {
  const trimmed = nomorPasal?.trim();
  if (!trimmed) return '';
  if (trimmed === 'Lainnya' || trimmed === 'N/A' || /^pasal\b/i.test(trimmed)) {
    return trimmed;
  }
  return `Pasal ${trimmed}`;
}

function formatTanggalIndo(tanggal: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggal);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return new Date(year, month - 1, day).toLocaleDateString('id-ID');
  }
  const parsed = new Date(tanggal);
  return Number.isNaN(parsed.getTime()) ? tanggal : parsed.toLocaleDateString('id-ID');
}

function TableLoadingFallback() {
  return (
    <div class="w-full overflow-hidden rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 transition-colors duration-200">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-secondary-200/80 dark:divide-secondary-800 text-left text-base">
          <tbody class="divide-y divide-secondary-200/50 dark:divide-secondary-800/60">
            <For each={Array.from({ length: 5 })}>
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
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function LaporanPeringatan() {
  const workspace = useWorkspace();
  const [page, setPage] = createSignal(1);
  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  const [limit, setLimit] = createSignal(20);
  const [selectedProdi, setSelectedProdi] = createSignal<string>(
    workspace.activeProdiId() ? String(workspace.activeProdiId()) : '',
  );
  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(searchDebounceTimer));

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => setDebouncedSearch(value), 350);
  };

  createEffect(
    on(
      () => workspace.activeProdiId(),
      (wsId) => {
        setSelectedProdi(wsId ? String(wsId) : '');
        setPage(1);
      },
      { defer: true },
    ),
  );

  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));
  const [prodis] = createResource(() => prodiController.getAll('', 1, 100));

  createEffect(() => {
    const list = periodes()?.data;
    if (list && list.length > 0 && !selectedPeriode()) {
      const active = list.find((p) => p.aktif);
      if (active) setSelectedPeriode(active.id);
    }
  });

  const activeProdiLabel = () => {
    const id = selectedProdi();
    if (!id) return 'Semua Program Studi';
    const matched = prodis()?.data?.find((p) => String(p.id) === id);
    if (!matched) return `Prodi #${id}`;
    return matched.jenjang ? `${matched.nama} (${matched.jenjang})` : matched.nama;
  };

  const activePeriodeLabel = () => {
    const id = selectedPeriode();
    if (!id) return 'Semua Periode';
    return periodes()?.data?.find((p) => p.id === id)?.nama || id;
  };

  const hasActiveResettableFilter = () => Boolean(selectedProdi() || search().trim());

  const handleResetFilter = () => {
    clearTimeout(searchDebounceTimer);
    setSelectedProdi('');
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  const [rekapPasal] = createResource(
    () => ({ prodiId: selectedProdi(), periodeId: selectedPeriode() }),
    async (params) => {
      try {
        return await bimbinganController.getRekapPasal(
          params.prodiId ? Number(params.prodiId) : undefined,
          params.periodeId || undefined,
        );
      } catch {
        return { total: 0, totalPoin: 0, perPasal: [] };
      }
    },
  );

  const [riwayatData] = createResource(
    () => ({
      page: page(),
      limit: limit(),
      search: debouncedSearch(),
      prodiId: selectedProdi(),
      periode: selectedPeriode(),
    }),
    async (params) => {
      try {
        const res = await bimbinganController.getAllPelanggaran({
          page: params.page,
          limit: params.limit,
          search: params.search,
          prodiId: params.prodiId ? Number(params.prodiId) : undefined,
          periodeId: params.periode || undefined,
        });
        if (Array.isArray(res)) {
          return { data: res, pagination: { total: res.length, page: 1, totalPages: 1 } };
        }
        return res;
      } catch {
        return { data: [], pagination: { total: 0, page: 1, totalPages: 1 } };
      }
    },
  );

  const fetchAllForExport = async (): Promise<Pelanggaran[]> => {
    const res = await bimbinganController.getAllPelanggaran({
      search: debouncedSearch() || undefined,
      prodiId: selectedProdi() ? Number(selectedProdi()) : undefined,
      periodeId: selectedPeriode() || undefined,
    });
    return Array.isArray(res) ? res : res.data || [];
  };

  const columns: ExportColumn[] = [
    { header: 'Tanggal', accessor: (r: Record<string, unknown>) => formatTanggalIndo(String(r.tanggal || '')) },
    { header: 'NIM', accessor: 'nim' },
    { header: 'Mahasiswa', accessor: 'namaMahasiswa' },
    { header: 'Program Studi', accessor: (r: Record<string, unknown>) => String(r.prodiNama || '-') },
    { header: 'Jenis Pelanggaran', accessor: 'jenisPelanggaran' },
    {
      header: 'Pasal',
      accessor: (r: Record<string, unknown>) => formatNomorPasal(r.nomorPasal ? String(r.nomorPasal) : null) || '-',
    },
    { header: 'Bobot Poin', accessor: 'bobotPoin' },
    { header: 'Pelapor', accessor: 'pelapor' },
    { header: 'Keterangan', accessor: 'keterangan' },
  ];

  const exportFilename = () => {
    const prodiSlug = selectedProdi() ? `prodi_${selectedProdi()}` : 'semua_prodi';
    const periodeSlug = selectedPeriode() || 'semua_periode';
    return `Laporan_Peringatan_${prodiSlug}_${periodeSlug}`;
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 class="page-title">Laporan Status & Riwayat Peringatan</h1>
            <p class="text-base text-secondary-500 dark:text-secondary-200">
              Rekapitulasi pelanggaran dan kedisiplinan mahasiswa berdasarkan pasal
            </p>
          </div>
          <ExportButtonGroup
            onFetchAll={fetchAllForExport}
            columns={columns}
            filename={exportFilename()}
            title="Laporan Peringatan & Kedisiplinan Mahasiswa"
            subtitle={`Periode: ${activePeriodeLabel()} | Prodi: ${activeProdiLabel()} | Total: ${rekapPasal()?.total || 0} pelanggaran`}
          />
        </div>

        {/* Filter Program Studi & Periode */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl flex flex-col gap-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-caption font-semibold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider mb-1">
                Program Studi
              </label>
              <select
                class="w-full px-3 py-2 text-base bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-action"
                value={selectedProdi()}
                onChange={(e) => {
                  setSelectedProdi(e.currentTarget.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Program Studi</option>
                <For each={prodis()?.data || []}>
                  {(pr) => <option value={String(pr.id)}>{pr.jenjang ? `${pr.nama} (${pr.jenjang})` : pr.nama}</option>}
                </For>
              </select>
            </div>
            <div>
              <label class="block text-caption font-semibold text-secondary-500 dark:text-secondary-300 uppercase tracking-wider mb-1">
                Periode Semester
              </label>
              <select
                class="w-full px-3 py-2 text-base bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-action"
                value={selectedPeriode()}
                onChange={(e) => {
                  setSelectedPeriode(e.currentTarget.value);
                  setPage(1);
                }}
              >
                <option value="">Semua Periode</option>
                <For each={periodes()?.data || []}>
                  {(p) => (
                    <option value={p.id}>
                      {p.nama} {p.aktif ? '(Aktif)' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-secondary-100 dark:border-secondary-800">
            <div class="text-caption text-secondary-500 dark:text-secondary-400">
              Menampilkan data: <strong class="text-action dark:text-brand-400">{activeProdiLabel()}</strong>
              <span class="mx-1.5 text-secondary-300 dark:text-secondary-600">•</span>
              <Show when={selectedPeriode()} fallback={<span>Akumulasi seluruh periode</span>}>
                <span>
                  Periode <strong class="text-action dark:text-brand-400">{activePeriodeLabel()}</strong>
                </span>
              </Show>
            </div>
            <Show when={hasActiveResettableFilter()}>
              <button
                type="button"
                onClick={handleResetFilter}
                class="px-3.5 py-1.5 rounded-full text-caption font-semibold border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 hover:bg-secondary-100 dark:hover:bg-secondary-700 active:scale-95 transition-all"
              >
                Reset Filter
              </button>
            </Show>
          </div>
        </div>

        {/* Summary Cards */}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            title="Total Pelanggaran"
            value={rekapPasal()?.total ?? '...'}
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
            title="Total Poin"
            value={rekapPasal()?.totalPoin ?? '...'}
            color="yellow"
            icon={
              <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6"
                />
              </svg>
            }
          />
          <StatCard
            title="Rata-rata Poin"
            value={rekapPasal()?.total ? (rekapPasal()!.totalPoin / rekapPasal()!.total).toFixed(1) : '0'}
            subtitle="per pelanggaran"
            color="brand"
            icon={
              <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
            }
          />
        </div>

        {/* Distribution Chart (Top 10 Pasal + Lainnya) */}
        <Show when={(rekapPasal()?.perPasal?.length || 0) > 0}>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl">
              <h3 class="text-section font-bold text-secondary-800 dark:text-white mb-3">
                Agregasi Top 10 Pasal Pelanggaran (Terbanyak)
              </h3>
              <PieChart
                labels={rekapPasal()?.perPasal.map((p) => formatNomorPasal(p.nomorPasal)) || []}
                data={rekapPasal()?.perPasal.map((p) => p.jumlah) || []}
                height={260}
                donut
              />
            </div>
            <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl flex flex-col justify-between">
              <div>
                <h3 class="text-section font-bold text-secondary-800 dark:text-white mb-3">Detail Agregasi Pasal</h3>
                <div class="overflow-x-auto max-h-[260px] overflow-y-auto">
                  <table class="w-full text-left text-table">
                    <thead class="sticky top-0 bg-white dark:bg-secondary-900">
                      <tr class="border-b border-secondary-100 dark:border-secondary-800">
                        <th class="py-2 font-semibold text-secondary-400 dark:text-secondary-300">Pasal / Jenis</th>
                        <th class="py-2 text-center font-semibold text-secondary-400 dark:text-secondary-300">
                          Jumlah
                        </th>
                        <th class="py-2 text-center font-semibold text-secondary-400 dark:text-secondary-300">
                          Total Poin
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={rekapPasal()?.perPasal || []}>
                        {(p) => (
                          <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                            <td class="py-2 font-semibold text-secondary-800 dark:text-white">
                              {p.nomorPasal !== 'Lainnya' && p.nomorPasal !== 'N/A'
                                ? `${formatNomorPasal(p.nomorPasal)}: `
                                : ''}
                              {p.bunyiPasal}
                            </td>
                            <td class="py-2 text-center font-bold">{p.jumlah}</td>
                            <td class="py-2 text-center font-bold text-rose-600">{p.totalPoin}</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </Show>

        {/* Table Riwayat with Search & Pagination */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden">
          <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <h3 class="text-section font-bold text-secondary-800 dark:text-white">Riwayat Pelanggaran Detail</h3>
            <div class="flex items-center gap-2 w-full sm:w-auto">
              <select
                class="px-3 py-1.5 text-caption border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white font-medium"
                value={limit()}
                onChange={(e) => {
                  setLimit(Number(e.currentTarget.value));
                  setPage(1);
                }}
              >
                <option value={10}>10 Data / Hal</option>
                <option value={20}>20 Data / Hal</option>
                <option value={50}>50 Data / Hal</option>
                <option value={100}>100 Data / Hal</option>
              </select>
              <input
                type="text"
                placeholder="Cari NIM, Nama, atau Pelanggaran..."
                class="px-3 py-1.5 text-caption border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white w-full sm:w-64"
                value={search()}
                onInput={(e) => handleSearchChange(e.currentTarget.value)}
              />
            </div>
          </div>
          <Suspense fallback={<TableLoadingFallback />}>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Tanggal</th>
                    <th class="py-3 px-5">Mahasiswa</th>
                    <th class="py-3 px-5">Jenis Pelanggaran & Pasal</th>
                    <th class="py-3 px-5 text-center">Bobot Poin</th>
                    <th class="py-3 px-5">Pelapor</th>
                    <th class="py-3 px-5">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={riwayatData()?.data || []}
                    fallback={
                      <tr>
                        <td colspan="6" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Belum ada data pelanggaran
                        </td>
                      </tr>
                    }
                  >
                    {(item: {
                      tanggal: string;
                      nim?: string;
                      namaMahasiswa?: string;
                      prodiNama?: string | null;
                      jenisPelanggaran: string;
                      nomorPasal?: string | null;
                      bobotPoin?: number;
                      jenisSanksi?: number;
                      pelapor?: string | null;
                      keterangan: string;
                    }) => (
                      <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                        <td class="py-3 px-5 whitespace-nowrap">{formatTanggalIndo(item.tanggal)}</td>
                        <td class="py-3 px-5">
                          <div class="font-bold text-secondary-800 dark:text-white">{item.namaMahasiswa || '-'}</div>
                          <div class="text-caption text-secondary-500 dark:text-secondary-300">
                            {item.nim || '-'}
                            <Show when={item.prodiNama}>
                              <span> • {item.prodiNama}</span>
                            </Show>
                          </div>
                        </td>
                        <td class="py-3 px-5 font-semibold text-secondary-800 dark:text-white">
                          <div>{item.jenisPelanggaran}</div>
                          <Show when={item.nomorPasal}>
                            <span class="inline-block text-caption text-action dark:text-brand-400 font-normal">
                              {formatNomorPasal(item.nomorPasal)}
                            </span>
                          </Show>
                        </td>
                        <td class="py-3 px-5 text-center font-bold text-rose-600">
                          {item.jenisSanksi ?? item.bobotPoin}
                        </td>
                        <td class="py-3 px-5 text-secondary-600 dark:text-secondary-300 font-medium">
                          {item.pelapor || '-'}
                        </td>
                        <td class="py-3 px-5 text-secondary-500 dark:text-secondary-300">{item.keterangan}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
            <Show when={riwayatData()?.pagination && riwayatData()!.pagination.totalPages > 1}>
              <div class="px-5 py-3 border-t border-secondary-100 dark:border-secondary-800 flex justify-between items-center text-caption">
                <span class="text-secondary-500 dark:text-secondary-300">
                  Halaman {riwayatData()?.pagination.page} dari {riwayatData()?.pagination.totalPages}
                </span>
                <div class="flex gap-2">
                  <button
                    disabled={page() <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    class="px-3 py-1 bg-secondary-100 dark:bg-secondary-800 rounded disabled:opacity-50"
                  >
                    Sebelumnya
                  </button>
                  <button
                    disabled={page() >= (riwayatData()?.pagination.totalPages || 1)}
                    onClick={() => setPage((p) => p + 1)}
                    class="px-3 py-1 bg-secondary-100 dark:bg-secondary-800 rounded disabled:opacity-50"
                  >
                    Selanjutnya
                  </button>
                </div>
              </div>
            </Show>
          </Suspense>
        </div>
      </div>
    </MainLayout>
  );
}
