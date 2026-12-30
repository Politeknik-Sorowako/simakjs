import { A, useNavigate } from '@solidjs/router';
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { MainLayout } from '../components/MainLayout';
import { MarkdownViewer } from '../components/ui/MarkdownViewer';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { useAuth } from '../contexts/AuthContext';
import { dosenController } from '../controllers/dosenController';
import {
  dosenPengajarController,
  type TeachingCourseCatalogItem,
  type TeachingCoursePeran,
} from '../controllers/dosenPengajarController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { type BAP, presensiController } from '../controllers/presensiController';
import { prodiController } from '../controllers/prodiController';
import { type RencanaEvaluasi, type RpsTopik, rpsController } from '../controllers/rpsController';

const PERAN_LABEL: Record<TeachingCoursePeran, string> = {
  pengajar: 'Dosen Pengajar',
  instruktur_praktikum: 'Instruktur Praktikum',
  pengajar_dan_instruktur: 'Pengajar & Instruktur',
  referensi: 'Referensi Kampus',
};

export default function MataKuliahDiampu() {
  const auth = useAuth();
  const navigate = useNavigate();

  const isPrivilegedViewer = () => auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  const isPureManagerWithoutDosen = () => isPrivilegedViewer() && !auth.hasRole(['dosen', 'instruktur']);

  // Scope & filter signals
  const [scope, setScope] = createSignal<'mine' | 'catalog'>('mine');
  const [selectedDosenId, setSelectedDosenId] = createSignal<number | undefined>(undefined);
  const [selectedPeriodeId, setSelectedPeriodeId] = createSignal<string>('');
  const [selectedProdiId, setSelectedProdiId] = createSignal<number | undefined>(undefined);
  const [rpsFilter, setRpsFilter] = createSignal<'all' | 'ready' | 'empty'>('all');
  const [searchText, setSearchText] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => clearTimeout(searchTimer));

  // Default to catalog when logged in as pure admin/prodi without teaching role
  createEffect(() => {
    if (isPureManagerWithoutDosen() && !selectedDosenId()) {
      setScope('catalog');
    }
  });

  // Master options for privileged filters & complete dropdowns
  const [allPeriodes] = createResource(async () => {
    try {
      const res = await periodeAkademikController.getAll(undefined, 1, 100);
      return res.data;
    } catch {
      return [];
    }
  });

  const [allProdis] = createResource(async () => {
    try {
      const res = await prodiController.getAll(undefined, 1, 100);
      return res.data;
    } catch {
      return [];
    }
  });

  const [allDosens] = createResource(
    () => (isPrivilegedViewer() ? 'load' : null),
    async () => {
      try {
        const res = await dosenController.getAll(undefined, 1, 500);
        return res.data;
      } catch {
        return [];
      }
    },
  );

  // Main catalog resource
  const [catalogRes] = createResource(
    () =>
      `${scope()}|${selectedDosenId() ?? ''}|${selectedPeriodeId()}|${selectedProdiId() ?? ''}|${rpsFilter()}|${debouncedSearch()}`,
    async () => {
      return await dosenPengajarController.getMyCourses({
        scope: scope(),
        dosenId: selectedDosenId(),
        periodeId: selectedPeriodeId() || undefined,
        programStudiId: selectedProdiId(),
        rpsFilter: rpsFilter(),
        search: debouncedSearch() || undefined,
      });
    },
  );

  const items = () => catalogRes()?.items ?? [];
  const summary = () =>
    catalogRes()?.summary ?? {
      totalMyCourses: 0,
      uniqueProdiCount: 0,
      uniquePeriodeCount: 0,
      myRpsReadyCount: 0,
    };

  const periodeOptions = createMemo(() => {
    const facetList = catalogRes()?.facets.periodes ?? [];
    const masterList = allPeriodes() ?? [];
    const merged = new Map<string, { id: string; nama: string; aktif: boolean }>();
    for (const p of facetList) merged.set(p.id, p);
    if (scope() === 'catalog' || facetList.length === 0) {
      for (const p of masterList) {
        if (!merged.has(p.id)) merged.set(p.id, { id: p.id, nama: p.nama, aktif: p.aktif });
      }
    }
    const sorted = Array.from(merged.values()).sort((a, b) => b.id.localeCompare(a.id));
    return [
      { label: 'Semua Periode (Lintas Semester)', value: '' },
      ...sorted.map((p) => ({
        label: `${p.nama}${p.aktif ? ' (Semester Aktif)' : ''}`,
        value: p.id,
      })),
    ];
  });

  const prodiOptions = createMemo(() => {
    const facetList = catalogRes()?.facets.prodis ?? [];
    const masterList = allProdis() ?? [];
    const merged = new Map<number, { id: number; kode: string; nama: string; jenjang: string }>();
    for (const p of facetList) merged.set(p.id, p);
    if (scope() === 'catalog' || facetList.length === 0) {
      for (const p of masterList) {
        if (!merged.has(p.id)) merged.set(p.id, { id: p.id, kode: p.kode, nama: p.nama, jenjang: p.jenjang });
      }
    }
    const sorted = Array.from(merged.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    return [
      { label: 'Semua Program Studi (Lintas Prodi)', value: '' },
      ...sorted.map((p) => ({
        label: `${p.jenjang} · ${p.nama}`,
        value: String(p.id),
      })),
    ];
  });

  // Selected item & inspector sub-tabs
  const [selectedKey, setSelectedKey] = createSignal<string>('');
  const [detailTab, setDetailTab] = createSignal<'rps' | 'bap'>('rps');
  const [selectedKelasForBap, setSelectedKelasForBap] = createSignal<number>(0);

  createEffect(() => {
    const list = items();
    if (list.length === 0) {
      setSelectedKey('');
      return;
    }
    const cur = selectedKey();
    if (!cur || !list.some((it) => it.key === cur)) {
      setSelectedKey(list[0].key);
    }
  });

  const selectedCourse = createMemo<TeachingCourseCatalogItem | null>(() => {
    const key = selectedKey();
    if (!key) return null;
    return items().find((it) => it.key === key) ?? null;
  });

  // Sync selectedKelasForBap whenever selectedCourse changes
  createEffect(() => {
    const course = selectedCourse();
    if (!course) {
      setSelectedKelasForBap(0);
      return;
    }
    const accessibleKelas = course.kelasList.filter(
      (kl) => kl.peran !== 'referensi' || auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']),
    );
    setSelectedKelasForBap(accessibleKelas[0]?.kelasKuliahId ?? 0);
    if (accessibleKelas.length === 0 && detailTab() === 'bap') {
      setDetailTab('rps');
    }
  });

  // Inspector RPS detail & Rencana Evaluasi
  const [inspectorRps] = createResource(
    () => {
      const c = selectedCourse();
      return c ? `${c.mataKuliahId}:${c.periodeId}` : null;
    },
    async (compositeKey) => {
      if (!compositeKey) return null;
      const [mkRaw, periodeId] = compositeKey.split(':');
      const mkId = Number(mkRaw);
      const [rpsData, evals] = await Promise.all([
        rpsController.getRps(mkId, periodeId),
        rpsController.getRencanaEvaluasi(mkId),
      ]);
      return {
        rps: rpsData.rps,
        canEdit: rpsData.canEdit,
        evaluasi: evals,
      };
    },
  );

  // Inspector BAP realization list (only fetched when BAP tab active and user teaches or is privileged)
  const canInspectBap = createMemo(() => {
    const c = selectedCourse();
    if (!c) return false;
    return c.isTeaching || auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  });

  const [inspectorBap] = createResource(
    () => {
      if (detailTab() !== 'bap' || !canInspectBap()) return null;
      const kId = selectedKelasForBap();
      return kId > 0 ? kId : null;
    },
    async (kelasId) => {
      if (!kelasId) return [] as BAP[];
      try {
        const list = await presensiController.getBapByKelas(kelasId);
        return [...list].sort((a, b) => a.pertemuanKe - b.pertemuanKe);
      } catch {
        return [] as BAP[];
      }
    },
  );

  const sortedTopikList = createMemo<RpsTopik[]>(() => {
    const topiks = inspectorRps()?.rps?.topik ?? [];
    return [...topiks].sort((a, b) => a.pertemuanKe - b.pertemuanKe);
  });

  const hasActiveFilters = () =>
    Boolean(selectedPeriodeId() || selectedProdiId() || rpsFilter() !== 'all' || searchText().trim());

  const resetFilters = () => {
    setSelectedPeriodeId('');
    setSelectedProdiId(undefined);
    setRpsFilter('all');
    setSearchText('');
    setDebouncedSearch('');
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        {/* Header & Mode Toggle */}
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-2xl font-bold tracking-tight text-[#1d1d1f] dark:text-white">
                Mata Kuliah Diampu &amp; Eksplorasi RPS
              </h1>
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0066cc]/10 text-[#0066cc] dark:bg-[#2997ff]/20 dark:text-[#2997ff]">
                Lintas Prodi &amp; Lintas Semester
              </span>
            </div>
            <p class="text-sm text-secondary-500 dark:text-secondary-300 mt-1">
              Telusuri seluruh mata kuliah yang Anda ampu lintas program studi dan periode akademik, pratinjau materi
              RPS &amp; realisasi Jurnal BAP, atau jelajahi katalog RPS kampus sebagai referensi.
            </p>
          </div>

          {/* Scope Pill Switcher */}
          <div class="inline-flex items-center p-1 rounded-full bg-[#f5f5f7] dark:bg-secondary-800 border border-[#e0e0e0] dark:border-secondary-700 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setScope('mine')}
              class={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                scope() === 'mine'
                  ? 'bg-[#0066cc] text-white'
                  : 'text-secondary-600 dark:text-secondary-300 hover:text-[#1d1d1f] dark:hover:text-white'
              }`}
            >
              MK Diampu Saya ({summary().totalMyCourses})
            </button>
            <button
              type="button"
              onClick={() => setScope('catalog')}
              class={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                scope() === 'catalog'
                  ? 'bg-[#0066cc] text-white'
                  : 'text-secondary-600 dark:text-secondary-300 hover:text-[#1d1d1f] dark:hover:text-white'
              }`}
            >
              + Katalog Semua RPS Kampus
            </button>
          </div>
        </div>

        {/* KPI Portfolio Strip */}
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-4">
            <div class="text-xs font-semibold text-secondary-500 dark:text-secondary-400">Portofolio Ampuan</div>
            <div class="text-2xl font-bold text-[#1d1d1f] dark:text-white mt-1 tabular-nums">
              {catalogRes.loading ? '...' : `${summary().totalMyCourses} MK`}
            </div>
            <div class="text-xs text-secondary-400 dark:text-secondary-500 mt-0.5">Kelas Teori &amp; Praktikum</div>
          </div>
          <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-4">
            <div class="text-xs font-semibold text-secondary-500 dark:text-secondary-400">Cakupan Lintas Prodi</div>
            <div class="text-2xl font-bold text-[#1d1d1f] dark:text-white mt-1 tabular-nums">
              {catalogRes.loading ? '...' : `${summary().uniqueProdiCount} Prodi`}
            </div>
            <div class="text-xs text-secondary-400 dark:text-secondary-500 mt-0.5">Homebase &amp; lintas jurusan</div>
          </div>
          <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-4">
            <div class="text-xs font-semibold text-secondary-500 dark:text-secondary-400">Rentang Riwayat</div>
            <div class="text-2xl font-bold text-[#1d1d1f] dark:text-white mt-1 tabular-nums">
              {catalogRes.loading ? '...' : `${summary().uniquePeriodeCount} Semester`}
            </div>
            <div class="text-xs text-secondary-400 dark:text-secondary-500 mt-0.5">Aktif maupun historis</div>
          </div>
          <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-4">
            <div class="text-xs font-semibold text-secondary-500 dark:text-secondary-400">Kelengkapan RPS Saya</div>
            <div class="text-2xl font-bold text-[#1d1d1f] dark:text-white mt-1 tabular-nums">
              {catalogRes.loading ? '...' : `${summary().myRpsReadyCount}/${summary().totalMyCourses}`}
            </div>
            <div class="text-xs text-secondary-400 dark:text-secondary-500 mt-0.5">Dokumen RPS siap digunakan</div>
          </div>
        </div>

        {/* Filter Bar */}
        <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-4 flex flex-col gap-3.5">
          <div class={`grid grid-cols-1 gap-3 ${isPrivilegedViewer() ? 'lg:grid-cols-12' : 'lg:grid-cols-12'}`}>
            <div class={isPrivilegedViewer() ? 'lg:col-span-4' : 'lg:col-span-5'}>
              <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-300 mb-1">
                Cari Mata Kuliah / Topik Materi
              </label>
              <input
                type="text"
                value={searchText()}
                placeholder="Cari kode MK, nama matkul, pengampu, atau topik materi RPS..."
                onInput={(e) => {
                  const val = e.currentTarget.value;
                  setSearchText(val);
                  clearTimeout(searchTimer);
                  searchTimer = setTimeout(() => setDebouncedSearch(val), 300);
                }}
                class="w-full h-10 px-4 rounded-full text-sm bg-[#fafafc] dark:bg-secondary-950 text-[#1d1d1f] dark:text-white border border-[#e0e0e0] dark:border-secondary-700 focus:outline-none focus:ring-2 focus:ring-[#0071e3]"
              />
            </div>

            <div class={isPrivilegedViewer() ? 'lg:col-span-3' : 'lg:col-span-3'}>
              <SearchableSelect
                label="Periode Semester"
                value={selectedPeriodeId()}
                placeholder="Semua Periode"
                options={periodeOptions()}
                onChange={(val) => setSelectedPeriodeId(val ? String(val) : '')}
              />
            </div>

            <div class={isPrivilegedViewer() ? 'lg:col-span-3' : 'lg:col-span-4'}>
              <SearchableSelect
                label="Program Studi"
                value={selectedProdiId() ? String(selectedProdiId()) : ''}
                placeholder="Semua Program Studi"
                options={prodiOptions()}
                onChange={(val) => setSelectedProdiId(val ? Number(val) : undefined)}
              />
            </div>

            <Show when={isPrivilegedViewer()}>
              <div class="lg:col-span-2">
                <SearchableSelect
                  label="Inspeksi Dosen"
                  value={selectedDosenId() ? String(selectedDosenId()) : ''}
                  placeholder="Dosen Sesi Ini"
                  options={[
                    { label: '-- Dosen Sesi Login --', value: '' },
                    ...(allDosens() || []).map((d) => ({
                      label: `${d.nama}${d.nip ? ` (${d.nip})` : ''}`,
                      value: String(d.id),
                    })),
                  ]}
                  onChange={(val) => {
                    const nextId = val ? Number(val) : undefined;
                    setSelectedDosenId(nextId);
                    if (nextId) setScope('mine');
                  }}
                />
              </div>
            </Show>
          </div>

          {/* Status RPS Pills */}
          <div class="flex items-center justify-between flex-wrap gap-2 pt-0.5">
            <div class="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
              <For
                each={[
                  { id: 'all' as const, label: 'Semua Status RPS' },
                  { id: 'ready' as const, label: 'RPS Tersedia' },
                  { id: 'empty' as const, label: 'Belum Ada RPS' },
                ]}
              >
                {(opt) => (
                  <button
                    type="button"
                    onClick={() => setRpsFilter(opt.id)}
                    class={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                      rpsFilter() === opt.id
                        ? 'bg-[#0066cc] text-white'
                        : 'bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 border border-[#e0e0e0] dark:border-secondary-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                )}
              </For>
            </div>

            <div class="flex items-center gap-3 text-xs">
              <span class="text-secondary-500 dark:text-secondary-400 font-semibold tabular-nums">
                Menampilkan {items().length} mata kuliah
              </span>
              <Show when={hasActiveFilters()}>
                <button
                  type="button"
                  onClick={resetFilters}
                  class="font-semibold text-[#0066cc] dark:text-[#2997ff] hover:underline"
                >
                  Reset Filter
                </button>
              </Show>
            </div>
          </div>
        </div>

        {/* Master-Detail Explorer */}
        <Show
          when={!catalogRes.loading}
          fallback={
            <div class="bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] py-16 flex flex-col items-center justify-center text-secondary-400">
              <div class="w-7 h-7 border-2 border-[#0066cc] border-t-transparent rounded-full animate-spin mb-3" />
              <span class="text-sm font-semibold">Memuat daftar mata kuliah &amp; ringkasan RPS...</span>
            </div>
          }
        >
          <Show
            when={items().length > 0}
            fallback={
              <div class="bg-white dark:bg-secondary-900 border border-dashed border-[#e0e0e0] dark:border-secondary-700 rounded-[18px] py-14 px-6 text-center flex flex-col items-center gap-3">
                <div class="text-base font-bold text-[#1d1d1f] dark:text-white">
                  {scope() === 'mine'
                    ? 'Tidak ada mata kuliah diampu yang cocok dengan filter'
                    : 'Tidak ada mata kuliah di katalog kampus yang cocok'}
                </div>
                <p class="text-xs text-secondary-500 dark:text-secondary-400 max-w-md">
                  {scope() === 'mine'
                    ? 'Ubah filter Periode/Prodi, atau beralih ke mode "+ Katalog Semua RPS Kampus" untuk menjelajahi referensi mata kuliah dosen/prodi lain.'
                    : 'Coba longgarkan kata kunci pencarian atau pilih Semua Periode & Semua Program Studi.'}
                </p>
                <div class="flex items-center gap-2 flex-wrap justify-center mt-1">
                  <Show when={hasActiveFilters()}>
                    <button
                      type="button"
                      onClick={resetFilters}
                      class="px-4 py-2 rounded-full text-xs font-semibold bg-[#fafafc] dark:bg-secondary-800 border border-[#e0e0e0] dark:border-secondary-700 text-[#1d1d1f] dark:text-white active:scale-95 transition-transform"
                    >
                      Reset Semua Filter
                    </button>
                  </Show>
                  <Show when={scope() === 'mine'}>
                    <button
                      type="button"
                      onClick={() => setScope('catalog')}
                      class="px-4 py-2 rounded-full text-xs font-semibold bg-[#0066cc] text-white active:scale-95 transition-transform"
                    >
                      Jelajahi Katalog RPS Kampus →
                    </button>
                  </Show>
                </div>
              </div>
            }
          >
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Course List */}
              <div class="lg:col-span-5 flex flex-col gap-3">
                <For each={items()}>
                  {(item) => {
                    const isSelected = () => selectedKey() === item.key;
                    const hasRps = () => item.rpsSummary.rpsId !== null;
                    return (
                      <button
                        type="button"
                        onClick={() => setSelectedKey(item.key)}
                        class={`w-full text-left bg-white dark:bg-secondary-900 rounded-[18px] p-4 border transition-all active:scale-[0.99] ${
                          isSelected()
                            ? 'border-[#0066cc] ring-2 ring-[#0071e3]/20 dark:border-[#2997ff]'
                            : 'border-[#e0e0e0] dark:border-secondary-800 hover:border-secondary-300 dark:hover:border-secondary-700'
                        }`}
                      >
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#f5f5f7] dark:bg-secondary-800 text-[#1d1d1f] dark:text-secondary-100">
                              {item.mataKuliah.kode}
                            </span>
                            <span
                              class={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                item.periode?.aktif
                                  ? 'bg-[#0066cc]/10 text-[#0066cc] border-[#0066cc]/20 dark:bg-[#2997ff]/20 dark:text-[#2997ff] dark:border-[#2997ff]/30'
                                  : 'bg-[#fafafc] dark:bg-secondary-800/70 text-secondary-600 dark:text-secondary-300 border-[#e0e0e0] dark:border-secondary-700'
                              }`}
                            >
                              {item.periode?.nama || item.periodeId}
                              {item.periode?.aktif ? ' · Aktif' : ''}
                            </span>
                            <Show when={item.isCrossProdi && item.isTeaching}>
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800">
                                Lintas Prodi
                              </span>
                            </Show>
                            <Show when={!item.isTeaching}>
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                                Baca-Saja
                              </span>
                            </Show>
                          </div>

                          <Show
                            when={hasRps()}
                            fallback={
                              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800">
                                Belum Ada RPS
                              </span>
                            }
                          >
                            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800">
                              {item.rpsSummary.topikCount} Topik RPS
                            </span>
                          </Show>
                        </div>

                        <div class="text-base font-bold text-[#1d1d1f] dark:text-white mt-2 leading-snug">
                          {item.mataKuliah.nama}
                        </div>

                        <div class="text-xs text-secondary-500 dark:text-secondary-300 mt-1 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {item.programStudi
                              ? `${item.programStudi.jenjang} · ${item.programStudi.nama}`
                              : 'Program Studi -'}
                          </span>
                          <span>·</span>
                          <span class="font-semibold text-secondary-700 dark:text-secondary-200">
                            {item.mataKuliah.sksTotal} SKS
                          </span>
                          <Show when={item.mataKuliah.sksTatapMuka !== null || item.mataKuliah.sksPraktek !== null}>
                            <span>
                              ({item.mataKuliah.sksTatapMuka ?? 0}T / {item.mataKuliah.sksPraktek ?? 0}P)
                            </span>
                          </Show>
                        </div>

                        <Show when={!item.isTeaching && item.pengampuNames.length > 0}>
                          <div class="text-xs text-secondary-500 dark:text-secondary-400 mt-1.5 truncate">
                            Pengampu: <span class="font-semibold">{item.pengampuNames.join(', ')}</span>
                          </div>
                        </Show>

                        <Show when={item.kelasList.length > 0}>
                          <div class="flex flex-wrap gap-1.5 mt-3">
                            <For each={item.kelasList}>
                              {(kl) => (
                                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200">
                                  <span class="font-bold">Kelas {kl.namaKelas}</span>
                                  <Show when={kl.peran !== 'referensi'}>
                                    <span>· {PERAN_LABEL[kl.peran]}</span>
                                  </Show>
                                  <span>· {kl.bapCount} BAP</span>
                                </span>
                              )}
                            </For>
                          </div>
                        </Show>

                        <Show when={item.rpsSummary.previewTopik.length > 0}>
                          <div class="mt-2.5 pt-2 border-t border-[#f0f0f0] dark:border-secondary-800 text-[11px] text-secondary-500 dark:text-secondary-400 line-clamp-1">
                            Materi: {item.rpsSummary.previewTopik.join(' · ')}
                          </div>
                        </Show>
                      </button>
                    );
                  }}
                </For>
              </div>

              {/* Right Column: Inspector Materi & RPS */}
              <div class="lg:col-span-7 bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-800 rounded-[18px] p-5 lg:sticky lg:top-4 flex flex-col gap-4">
                <Show
                  when={selectedCourse()}
                  fallback={
                    <div class="py-12 text-center text-sm text-secondary-400">
                      Pilih salah satu mata kuliah di sebelah kiri untuk mengeksplor materi &amp; RPS.
                    </div>
                  }
                >
                  {(course) => (
                    <>
                      {/* Inspector Header */}
                      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#f0f0f0] dark:border-secondary-800">
                        <div>
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#f5f5f7] dark:bg-secondary-800 text-[#1d1d1f] dark:text-white">
                              {course().mataKuliah.kode}
                            </span>
                            <span class="text-xs text-secondary-500 dark:text-secondary-300">
                              {course().programStudi
                                ? `${course().programStudi?.jenjang} · ${course().programStudi?.nama}`
                                : '-'}
                            </span>
                            <Show
                              when={course().canEditRps}
                              fallback={
                                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                                  Mode Baca-Saja
                                  {course().pengampuNames.length > 0
                                    ? ` · ${course().pengampuNames.slice(0, 2).join(', ')}`
                                    : ''}
                                </span>
                              }
                            >
                              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800">
                                Hak Edit Penuh (Pengampu)
                              </span>
                            </Show>
                          </div>

                          <h2 class="text-lg sm:text-xl font-bold text-[#1d1d1f] dark:text-white mt-1.5 leading-snug">
                            {course().mataKuliah.nama}
                          </h2>
                          <p class="text-xs text-secondary-500 dark:text-secondary-400 mt-0.5">
                            Periode{' '}
                            <strong class="text-secondary-700 dark:text-secondary-200">
                              {course().periode?.nama || course().periodeId}
                            </strong>{' '}
                            ({course().periodeId}) · {course().mataKuliah.sksTotal} SKS
                          </p>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap shrink-0">
                          <A
                            href={`/rps?mataKuliahId=${course().mataKuliahId}&periodeId=${course().periodeId}`}
                            class="px-4 py-2 rounded-full text-xs font-semibold bg-[#0066cc] text-white hover:bg-[#0071e3] transition-all active:scale-95"
                          >
                            {course().canEditRps ? 'Kelola RPS →' : 'Buka Halaman RPS →'}
                          </A>
                          <Show when={canInspectBap() && course().kelasList.length > 0}>
                            <A
                              href={`/jurnal-presensi?kelas=${selectedKelasForBap() || course().kelasList[0].kelasKuliahId}&periode=${course().periodeId}`}
                              class="px-4 py-2 rounded-full text-xs font-semibold bg-[#fafafc] dark:bg-secondary-800 text-[#1d1d1f] dark:text-white border border-[#e0e0e0] dark:border-secondary-700 transition-all active:scale-95"
                            >
                              Jurnal BAP →
                            </A>
                          </Show>
                        </div>
                      </div>

                      {/* Inspector Sub-Tabs */}
                      <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailTab('rps')}
                            class={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                              detailTab() === 'rps'
                                ? 'bg-[#0066cc] text-white'
                                : 'bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200'
                            }`}
                          >
                            Rencana Materi &amp; RPS ({course().rpsSummary.topikCount} Topik)
                          </button>
                          <Show when={canInspectBap() && course().kelasList.length > 0}>
                            <button
                              type="button"
                              onClick={() => setDetailTab('bap')}
                              class={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                                detailTab() === 'bap'
                                  ? 'bg-[#0066cc] text-white'
                                  : 'bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200'
                              }`}
                            >
                              Realisasi Materi BAP
                            </button>
                          </Show>
                        </div>
                      </div>

                      {/* Tab 1: Rencana Materi & RPS */}
                      <Show when={detailTab() === 'rps'}>
                        <Show
                          when={!inspectorRps.loading}
                          fallback={
                            <div class="py-10 flex items-center justify-center text-secondary-400 gap-2">
                              <div class="w-5 h-5 border-2 border-[#0066cc] border-t-transparent rounded-full animate-spin" />
                              <span class="text-xs font-semibold">Memuat detail materi RPS...</span>
                            </div>
                          }
                        >
                          <Show
                            when={inspectorRps()?.rps}
                            fallback={
                              <div class="border border-dashed border-[#e0e0e0] dark:border-secondary-700 rounded-2xl p-7 text-center flex flex-col items-center gap-3">
                                <div class="text-sm font-bold text-[#1d1d1f] dark:text-white">
                                  RPS Belum Disusun pada Periode {course().periode?.nama || course().periodeId}
                                </div>
                                <p class="text-xs text-secondary-500 dark:text-secondary-400 max-w-md">
                                  {course().canEditRps
                                    ? 'Anda dapat langsung menyalin RPS dari periode sebelumnya atau dari mata kuliah serumpun lintas prodi lengkap dengan CPMK & rencana evaluasi.'
                                    : 'Pengampu mata kuliah ini belum menyusun dokumen RPS pada periode yang dipilih.'}
                                </p>
                                <Show when={course().canEditRps}>
                                  <div class="flex items-center gap-2 flex-wrap justify-center pt-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          `/rps?mataKuliahId=${course().mataKuliahId}&periodeId=${course().periodeId}&openCopy=1`,
                                        )
                                      }
                                      class="px-4 py-2 rounded-full text-xs font-semibold bg-[#0066cc] text-white transition-transform active:scale-95"
                                    >
                                      Salin RPS Lintas Prodi / Semester Lalu →
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          `/rps?mataKuliahId=${course().mataKuliahId}&periodeId=${course().periodeId}`,
                                        )
                                      }
                                      class="px-4 py-2 rounded-full text-xs font-semibold bg-[#fafafc] dark:bg-secondary-800 border border-[#e0e0e0] dark:border-secondary-700 text-[#1d1d1f] dark:text-white transition-transform active:scale-95"
                                    >
                                      Buat RPS Baru
                                    </button>
                                  </div>
                                </Show>
                              </div>
                            }
                          >
                            {(rpsDoc) => (
                              <div class="flex flex-col gap-4">
                                {/* Deskripsi, CPL, & Evaluasi */}
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div class="p-3.5 rounded-2xl bg-[#fafafc] dark:bg-secondary-800/40 border border-[#e0e0e0] dark:border-secondary-800">
                                    <div class="text-xs font-bold text-secondary-500 dark:text-secondary-400">
                                      Deskripsi Mata Kuliah
                                    </div>
                                    <p class="text-xs text-[#1d1d1f] dark:text-secondary-200 mt-1 whitespace-pre-line leading-relaxed">
                                      {rpsDoc().deskripsi || 'Belum diisi.'}
                                    </p>
                                  </div>
                                  <div class="p-3.5 rounded-2xl bg-[#fafafc] dark:bg-secondary-800/40 border border-[#e0e0e0] dark:border-secondary-800">
                                    <div class="text-xs font-bold text-secondary-500 dark:text-secondary-400">
                                      CPL &amp; Komponen Evaluasi
                                    </div>
                                    <p class="text-xs text-[#1d1d1f] dark:text-secondary-200 mt-1 whitespace-pre-line leading-relaxed">
                                      {rpsDoc().cplProdi || 'CPL belum diisi.'}
                                    </p>
                                    <Show when={(inspectorRps()?.evaluasi?.length || 0) > 0}>
                                      <div class="flex flex-wrap gap-1.5 mt-2.5">
                                        <For each={inspectorRps()?.evaluasi as RencanaEvaluasi[]}>
                                          {(ev) => (
                                            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-secondary-900 border border-[#e0e0e0] dark:border-secondary-700 text-secondary-700 dark:text-secondary-200">
                                              {ev.namaEvaluasi}: {ev.bobotEvaluasi}%
                                            </span>
                                          )}
                                        </For>
                                      </div>
                                    </Show>
                                  </div>
                                </div>

                                {/* Daftar Pertemuan Mingguan */}
                                <div>
                                  <div class="flex items-center justify-between mb-2">
                                    <h3 class="text-xs font-bold uppercase tracking-wider text-secondary-500 dark:text-secondary-400">
                                      Rencana Materi Mingguan ({sortedTopikList().length} Pertemuan)
                                    </h3>
                                  </div>
                                  <Show
                                    when={sortedTopikList().length > 0}
                                    fallback={
                                      <div class="p-6 text-center text-xs text-secondary-400 border border-dashed border-[#e0e0e0] dark:border-secondary-800 rounded-2xl">
                                        Header RPS sudah dibuat, namun belum ada topik pertemuan yang ditambahkan.
                                      </div>
                                    }
                                  >
                                    <div class="divide-y divide-[#f0f0f0] dark:divide-secondary-800 border border-[#e0e0e0] dark:border-secondary-800 rounded-2xl overflow-hidden">
                                      <For each={sortedTopikList()}>
                                        {(topik) => (
                                          <div class="p-3.5 bg-white dark:bg-secondary-900/60 flex flex-col gap-1">
                                            <div class="flex items-start justify-between gap-2">
                                              <div class="text-xs sm:text-sm font-bold text-[#1d1d1f] dark:text-white">
                                                Minggu #{topik.pertemuanKe} — {topik.topik}
                                              </div>
                                              <Show when={topik.metode}>
                                                <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 shrink-0">
                                                  {topik.metode}
                                                </span>
                                              </Show>
                                            </div>
                                            <Show when={topik.subTopik}>
                                              <div class="mt-0.5 text-secondary-600 dark:text-secondary-300">
                                                <MarkdownViewer content={topik.subTopik || ''} class="text-xs" />
                                              </div>
                                            </Show>
                                          </div>
                                        )}
                                      </For>
                                    </div>
                                  </Show>
                                </div>
                              </div>
                            )}
                          </Show>
                        </Show>
                      </Show>

                      {/* Tab 2: Realisasi Materi BAP */}
                      <Show when={detailTab() === 'bap' && canInspectBap()}>
                        <div class="flex flex-col gap-3">
                          <Show when={course().kelasList.length > 1}>
                            <div class="flex items-center gap-2 flex-wrap">
                              <span class="text-xs font-semibold text-secondary-500">Pilih Kelas Paralel:</span>
                              <For
                                each={course().kelasList.filter(
                                  (kl) =>
                                    kl.peran !== 'referensi' ||
                                    auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']),
                                )}
                              >
                                {(kl) => (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedKelasForBap(kl.kelasKuliahId)}
                                    class={`px-3 py-1 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                                      selectedKelasForBap() === kl.kelasKuliahId
                                        ? 'bg-[#0066cc] text-white'
                                        : 'bg-[#f5f5f7] dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200'
                                    }`}
                                  >
                                    Kelas {kl.namaKelas} ({kl.bapCount} BAP)
                                  </button>
                                )}
                              </For>
                            </div>
                          </Show>

                          <Show
                            when={!inspectorBap.loading}
                            fallback={
                              <div class="py-10 flex items-center justify-center text-secondary-400 gap-2">
                                <div class="w-5 h-5 border-2 border-[#0066cc] border-t-transparent rounded-full animate-spin" />
                                <span class="text-xs font-semibold">Memuat realisasi materi Jurnal BAP...</span>
                              </div>
                            }
                          >
                            <Show
                              when={(inspectorBap()?.length || 0) > 0}
                              fallback={
                                <div class="border border-dashed border-[#e0e0e0] dark:border-secondary-700 rounded-2xl p-7 text-center text-xs text-secondary-500 dark:text-secondary-400">
                                  Belum ada catatan materi Jurnal Perkuliahan (BAP) yang terekam pada kelas ini.
                                </div>
                              }
                            >
                              <div class="divide-y divide-[#f0f0f0] dark:divide-secondary-800 border border-[#e0e0e0] dark:border-secondary-800 rounded-2xl overflow-hidden">
                                <For each={inspectorBap()}>
                                  {(b) => (
                                    <div class="p-3.5 bg-white dark:bg-secondary-900/60 flex flex-col gap-1">
                                      <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <span class="text-xs sm:text-sm font-bold text-[#1d1d1f] dark:text-white">
                                          Pertemuan #{b.pertemuanKe}
                                          {b.tema ? ` — ${b.tema}` : ''}
                                        </span>
                                        <span class="font-mono text-xs text-secondary-500 dark:text-secondary-400">
                                          {b.tanggal} · {b.durasiMenit} mnt
                                        </span>
                                      </div>
                                      <p class="text-xs text-secondary-600 dark:text-secondary-300 whitespace-pre-line leading-relaxed">
                                        {b.materi}
                                      </p>
                                      <Show when={b.catatan}>
                                        <p class="text-[11px] text-secondary-400 dark:text-secondary-500 italic mt-0.5">
                                          Catatan: {b.catatan}
                                        </p>
                                      </Show>
                                    </div>
                                  )}
                                </For>
                              </div>
                            </Show>
                          </Show>
                        </div>
                      </Show>
                    </>
                  )}
                </Show>
              </div>
            </div>
          </Show>
        </Show>
      </div>
    </MainLayout>
  );
}
