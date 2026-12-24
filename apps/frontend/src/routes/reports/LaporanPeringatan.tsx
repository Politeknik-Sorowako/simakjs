import { createEffect, createResource, createSignal, For, on, onCleanup, Show, Suspense } from 'solid-js';
import { PIE_CHART_COLORS, PieChart, StatCard } from '../../components/charts';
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

interface RekapPasalItem {
  pasalId: number | null;
  nomorPasal: string;
  bunyiPasal: string;
  jenisPelanggaran: string;
  jumlah: number;
  totalPoin: number;
}

interface SelectedPasalFilter {
  key: string;
  label: string;
  bunyiPasal: string;
  pasalId: number | null;
  jenisPelanggaran: string;
  isLainnya: boolean;
  isManual: boolean;
}

function formatChartSliceLabel(p: RekapPasalItem): string {
  if (p.nomorPasal === 'N/A') {
    const text = p.bunyiPasal?.trim() || 'Tanpa Pasal';
    return text.length > 28 ? `${text.slice(0, 28)}…` : text;
  }
  return formatNomorPasal(p.nomorPasal);
}

function buildPasalFilterFromSlice(p: RekapPasalItem): SelectedPasalFilter {
  if (p.nomorPasal === 'Lainnya') {
    return {
      key: 'lainnya',
      label: 'Lainnya',
      bunyiPasal: p.bunyiPasal,
      pasalId: null,
      jenisPelanggaran: p.jenisPelanggaran,
      isLainnya: true,
      isManual: false,
    };
  }
  if (p.pasalId === null) {
    return {
      key: `manual:${p.jenisPelanggaran}`,
      label: p.bunyiPasal || 'Tanpa Pasal',
      bunyiPasal: p.bunyiPasal,
      pasalId: null,
      jenisPelanggaran: p.jenisPelanggaran,
      isLainnya: false,
      isManual: true,
    };
  }
  return {
    key: `pasal:${p.pasalId}:${p.jenisPelanggaran}`,
    label: formatNomorPasal(p.nomorPasal),
    bunyiPasal: p.bunyiPasal,
    pasalId: p.pasalId,
    jenisPelanggaran: p.jenisPelanggaran,
    isLainnya: false,
    isManual: false,
  };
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
  const [selectedPasal, setSelectedPasal] = createSignal<SelectedPasalFilter | null>(null);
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

  const hasActiveResettableFilter = () => Boolean(selectedProdi() || search().trim() || selectedPasal());

  const handleResetFilter = () => {
    clearTimeout(searchDebounceTimer);
    setSelectedProdi('');
    setSelectedPasal(null);
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  const pasalFilterParams = () => {
    const active = selectedPasal();
    if (!active) return {};
    if (active.isLainnya) return { excludeTop10: true };
    if (active.isManual) return { tanpaPasal: true, jenisPelanggaran: active.jenisPelanggaran };
    return {
      pasalId: active.pasalId ?? undefined,
      jenisPelanggaran: active.jenisPelanggaran,
    };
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

  const selectedSliceIndex = () => {
    const active = selectedPasal();
    if (!active) return null;
    const list = rekapPasal()?.perPasal || [];
    const idx = list.findIndex((p) => buildPasalFilterFromSlice(p).key === active.key);
    return idx >= 0 ? idx : null;
  };

  createEffect(() => {
    const active = selectedPasal();
    if (!active?.isLainnya || rekapPasal.loading) return;
    const hasLainnya = (rekapPasal()?.perPasal || []).some((p) => p.nomorPasal === 'Lainnya');
    if (!hasLainnya) setSelectedPasal(null);
  });

  const handleToggleSlice = (index: number) => {
    const item = rekapPasal()?.perPasal?.[index];
    if (!item) return;
    const next = buildPasalFilterFromSlice(item);
    if (selectedPasal()?.key === next.key) {
      setSelectedPasal(null);
    } else {
      setSelectedPasal(next);
    }
    setPage(1);
  };

  const [riwayatData] = createResource(
    () => ({
      page: page(),
      limit: limit(),
      search: debouncedSearch(),
      prodiId: selectedProdi(),
      periode: selectedPeriode(),
      pasalKey: selectedPasal()?.key ?? '',
    }),
    async (params) => {
      try {
        const res = await bimbinganController.getAllPelanggaran({
          page: params.page,
          limit: params.limit,
          search: params.search,
          prodiId: params.prodiId ? Number(params.prodiId) : undefined,
          periodeId: params.periode || undefined,
          ...pasalFilterParams(),
        });
        if (Array.isArray(res)) {
          const totalPoin = res.reduce((acc, r) => acc + (r.jenisSanksi ?? r.bobotPoin ?? 0), 0);
          return { data: res, pagination: { total: res.length, totalPoin, page: 1, totalPages: 1 } };
        }
        return res;
      } catch {
        return { data: [], pagination: { total: 0, totalPoin: 0, page: 1, totalPages: 1 } };
      }
    },
  );

  const displayedStats = () => {
    const active = selectedPasal();
    if (!active) {
      return {
        total: rekapPasal()?.total,
        totalPoin: rekapPasal()?.totalPoin,
        subtitle: undefined as string | undefined,
      };
    }
    const idx = selectedSliceIndex();
    if (idx !== null) {
      const slice = rekapPasal()?.perPasal?.[idx];
      if (slice) {
        return {
          total: slice.jumlah,
          totalPoin: slice.totalPoin,
          subtitle: `Filter: ${active.label}`,
        };
      }
    }
    return {
      total: riwayatData()?.pagination.total ?? 0,
      totalPoin: riwayatData()?.pagination.totalPoin ?? 0,
      subtitle: `Filter: ${active.label}`,
    };
  };

  const fetchAllForExport = async (): Promise<Pelanggaran[]> => {
    const res = await bimbinganController.getAllPelanggaran({
      search: debouncedSearch() || undefined,
      prodiId: selectedProdi() ? Number(selectedProdi()) : undefined,
      periodeId: selectedPeriode() || undefined,
      ...pasalFilterParams(),
    });
    return Array.isArray(res) ? res : res.data || [];
  };

  const columns: ExportColumn<Pelanggaran>[] = [
    { header: 'Tanggal', accessor: (r) => formatTanggalIndo(r.tanggal || '') },
    { header: 'NIM', accessor: (r) => r.nim || '-' },
    { header: 'Mahasiswa', accessor: (r) => r.namaMahasiswa || '-' },
    { header: 'Program Studi', accessor: (r) => r.prodiNama || '-' },
    { header: 'Jenis Pelanggaran', accessor: (r) => r.jenisPelanggaran },
    { header: 'Pasal', accessor: (r) => formatNomorPasal(r.nomorPasal) || '-' },
    { header: 'Bobot Poin', accessor: (r) => r.jenisSanksi ?? r.bobotPoin ?? 0 },
    { header: 'Pelapor', accessor: (r) => r.pelapor || '-' },
    { header: 'Keterangan', accessor: (r) => r.keterangan },
  ];

  const exportFilename = () => {
    const prodiSlug = selectedProdi() ? `prodi_${selectedProdi()}` : 'semua_prodi';
    const periodeSlug = selectedPeriode() || 'semua_periode';
    const pasal = selectedPasal();
    const pasalSlug = pasal
      ? `_${pasal.label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')}`
      : '';
    return `Laporan_Peringatan_${prodiSlug}_${periodeSlug}${pasalSlug}`;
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
            subtitle={`Periode: ${activePeriodeLabel()} | Prodi: ${activeProdiLabel()}${selectedPasal() ? ` | Pasal: ${selectedPasal()!.label}` : ''} | Total: ${displayedStats().total ?? 0} pelanggaran`}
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
                <option value="" selected={selectedProdi() === ''}>
                  Semua Program Studi
                </option>
                <For each={prodis()?.data || []}>
                  {(pr) => (
                    <option value={String(pr.id)} selected={selectedProdi() === String(pr.id)}>
                      {pr.jenjang ? `${pr.nama} (${pr.jenjang})` : pr.nama}
                    </option>
                  )}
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
                <option value="" selected={selectedPeriode() === ''}>
                  Semua Periode
                </option>
                <For each={periodes()?.data || []}>
                  {(p) => (
                    <option value={p.id} selected={selectedPeriode() === p.id}>
                      {p.nama} {p.aktif ? '(Aktif)' : ''}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-secondary-100 dark:border-secondary-800">
            <div class="flex flex-wrap items-center gap-2 text-caption text-secondary-500 dark:text-secondary-400">
              <span>
                Menampilkan data: <strong class="text-action dark:text-brand-400">{activeProdiLabel()}</strong>
                <span class="mx-1.5 text-secondary-300 dark:text-secondary-600">•</span>
                <Show when={selectedPeriode()} fallback={<span>Akumulasi seluruh periode</span>}>
                  <span>
                    Periode <strong class="text-action dark:text-brand-400">{activePeriodeLabel()}</strong>
                  </span>
                </Show>
              </span>
              <Show when={selectedPasal()}>
                {(pasal) => (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPasal(null);
                      setPage(1);
                    }}
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-action text-white hover:bg-action-hover active:scale-95 transition-all"
                    title="Hapus filter pasal dari grafik"
                  >
                    <span>Filter Grafik: {pasal().label}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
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
            value={displayedStats().total ?? '...'}
            subtitle={displayedStats().subtitle}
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
            value={displayedStats().totalPoin ?? '...'}
            subtitle={displayedStats().subtitle}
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
            value={
              displayedStats().total
                ? ((displayedStats().totalPoin ?? 0) / (displayedStats().total || 1)).toFixed(1)
                : '0'
            }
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
                labels={rekapPasal()?.perPasal.map((p) => formatChartSliceLabel(p)) || []}
                data={rekapPasal()?.perPasal.map((p) => p.jumlah) || []}
                backgroundColors={PIE_CHART_COLORS}
                height={260}
                donut
                onSliceClick={handleToggleSlice}
                selectedIndex={selectedSliceIndex()}
              />
              <p class="mt-2 text-xs text-center text-secondary-500 dark:text-secondary-400">
                Klik potongan grafik, legenda, atau baris tabel untuk memfilter riwayat pelanggaran.
              </p>
            </div>
            <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl flex flex-col justify-between">
              <div>
                <h3 class="text-section font-bold text-secondary-800 dark:text-white mb-3">Detail Agregasi Pasal</h3>
                <div class="overflow-x-auto max-h-[260px] overflow-y-auto">
                  <table class="w-full text-left text-table">
                    <thead class="sticky top-0 bg-white dark:bg-secondary-900 z-10">
                      <tr class="border-b border-secondary-100 dark:border-secondary-800">
                        <th class="py-2 px-2 font-semibold text-secondary-400 dark:text-secondary-300">
                          Pasal / Jenis
                        </th>
                        <th class="py-2 px-2 text-center font-semibold text-secondary-400 dark:text-secondary-300">
                          Jumlah
                        </th>
                        <th class="py-2 px-2 text-center font-semibold text-secondary-400 dark:text-secondary-300">
                          Total Poin
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={rekapPasal()?.perPasal || []}>
                        {(p, idx) => {
                          const isSelected = () => selectedSliceIndex() === idx();
                          const isDimmed = () => selectedSliceIndex() !== null && !isSelected();
                          return (
                            <tr
                              onClick={() => handleToggleSlice(idx())}
                              class={`border-b border-secondary-50 dark:border-secondary-800/60 cursor-pointer transition-all ${
                                isSelected()
                                  ? 'bg-action/10 dark:bg-action/20 ring-1 ring-inset ring-action/40'
                                  : 'hover:bg-secondary-50/70 dark:hover:bg-secondary-800/50'
                              } ${isDimmed() ? 'opacity-60 hover:opacity-100' : ''}`}
                            >
                              <td class="py-2 px-2 font-semibold text-secondary-800 dark:text-white">
                                <button
                                  type="button"
                                  aria-pressed={isSelected()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleSlice(idx());
                                  }}
                                  class="flex items-start gap-2 text-left w-full rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
                                >
                                  <span
                                    class="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0"
                                    style={{ background: PIE_CHART_COLORS[idx() % PIE_CHART_COLORS.length] }}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {p.nomorPasal !== 'Lainnya' && p.nomorPasal !== 'N/A'
                                      ? `${formatNomorPasal(p.nomorPasal)}: `
                                      : ''}
                                    {p.bunyiPasal}
                                  </span>
                                </button>
                              </td>
                              <td class="py-2 px-2 text-center font-bold">{p.jumlah}</td>
                              <td class="py-2 px-2 text-center font-bold text-rose-600">{p.totalPoin}</td>
                            </tr>
                          );
                        }}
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
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-section font-bold text-secondary-800 dark:text-white">Riwayat Pelanggaran Detail</h3>
              <Show when={selectedPasal()}>
                {(pasal) => (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPasal(null);
                      setPage(1);
                    }}
                    class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-action/10 text-action dark:bg-action/20 dark:text-brand-300 border border-action/30 hover:bg-action/20 active:scale-95 transition-all"
                  >
                    <span>{pasal().label}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </Show>
            </div>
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
                    {(item: Pelanggaran) => (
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
