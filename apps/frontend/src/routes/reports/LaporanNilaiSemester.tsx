import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import { BarChart, LineChart, StatCard } from '../../components/charts';
import { MainLayout } from '../../components/MainLayout';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  khsController,
  type LaporanNilaiSemesterDetailMahasiswa,
  type LaporanNilaiSemesterDetailMkResponse,
  type LaporanNilaiSemesterKelompok,
  type LaporanNilaiSemesterMahasiswa,
  type LaporanNilaiSemesterMk,
  type LaporanNilaiSemesterResponse,
} from '../../controllers/khsController';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';
import { prodiController } from '../../controllers/prodiController';
import { exportNilaiSemesterExcel, exportNilaiSemesterPdf } from '../../utils/export-nilai-semester';
import { isPeriodeStarted } from '../../utils/periode-akademik';
import { kopLogoDataUrl, kopToPdfOptions, loadPrintKop } from '../../utils/print-kop';

type TabKey = 'nilai' | 'resume' | 'rekap' | 'status' | 'grafik';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'nilai', label: 'Nilai Semester' },
  { key: 'resume', label: 'Resume' },
  { key: 'rekap', label: 'Rekap IPS' },
  { key: 'status', label: 'Status Kelulusan' },
  { key: 'grafik', label: 'Grafik' },
];

const STATUS_BADGE: Record<string, string> = {
  LULUS:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800',
  TUNDA: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800',
  BELUM_LENGKAP:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800',
  TANPA_KRS:
    'bg-secondary-100 text-secondary-600 border-secondary-200 dark:bg-secondary-800 dark:text-secondary-300 dark:border-secondary-700',
  CUTI: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-800',
};

function statusLabel(status: string): string {
  switch (status) {
    case 'LULUS':
      return 'Lulus';
    case 'TUNDA':
      return 'Tunda';
    case 'BELUM_LENGKAP':
      return 'Belum Lengkap';
    case 'TANPA_KRS':
      return 'Tanpa KRS';
    case 'CUTI':
      return 'Cuti';
    default:
      return status;
  }
}

function nilaiWarna(huruf: string | null, indeks: number | null): string {
  if (!huruf) return 'text-secondary-300 dark:text-secondary-600';
  const bobot = indeks ?? 0;
  if (bobot >= 3.5) return 'text-emerald-600 dark:text-emerald-400';
  if (bobot >= 2.5) return 'text-action dark:text-action-ondark';
  if (bobot >= 2) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

function formatAngka(value: number | null): string {
  if (value === null || value === undefined) return '–';
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function TabelNilai(props: {
  kelompok: LaporanNilaiSemesterKelompok;
  daftarHuruf: string[];
  onOpenMk: (mk: LaporanNilaiSemesterMk) => void;
}) {
  const mkList = () => props.kelompok.mataKuliah;
  const hurufList = () => props.daftarHuruf;
  const colCount = () => 4 + mkList().length * 3 + 1 + Math.max(hurufList().length, 1);

  const nilaiMap = (mhs: LaporanNilaiSemesterMahasiswa) => new Map(mhs.nilai.map((n) => [n.mkKey, n]));

  // ---------- Pengurutan tabel per kolom ----------
  const [sortKey, setSortKey] = createSignal<string | null>(null);
  const [sortDir, setSortDir] = createSignal<'asc' | 'desc'>('asc');

  const toggleSort = (key: string) => {
    if (sortKey() !== key) {
      setSortKey(key);
      setSortDir('asc');
      return;
    }
    if (sortDir() === 'asc') {
      setSortDir('desc');
      return;
    }
    setSortKey(null);
    setSortDir('asc');
  };

  const sortAria = (key: string): 'ascending' | 'descending' | 'none' =>
    sortKey() === key ? (sortDir() === 'asc' ? 'ascending' : 'descending') : 'none';

  const sortIndicator = (key: string) => (sortKey() === key ? (sortDir() === 'asc' ? '▲' : '▼') : '');

  const headerSortProps = (key: string) => ({
    tabindex: 0,
    'aria-sort': sortAria(key),
    onClick: () => toggleSort(key),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleSort(key);
      }
    },
  });

  const sortValue = (mhs: LaporanNilaiSemesterMahasiswa, key: string): string | number | null => {
    if (key === 'kelas') return mhs.kelas;
    if (key === 'nim') return mhs.nim;
    if (key === 'nama') return mhs.nama;
    if (key === 'ips') return mhs.ips;
    if (key.startsWith('h:')) {
      const huruf = key.slice(2);
      return mhs.sebaran.find((item) => item.huruf === huruf)?.jumlah ?? 0;
    }
    if (key.startsWith('mk:')) {
      const [, mkKey, field] = key.split(':');
      const nilai = nilaiMap(mhs).get(mkKey);
      if (!nilai) return null;
      if (field === 'angka') return nilai.angka;
      if (field === 'huruf') return nilai.huruf;
      return nilai.indeks;
    }
    return null;
  };

  const sortedMahasiswa = () => {
    const key = sortKey();
    const list = [...props.kelompok.mahasiswa];
    if (!key) return list;
    const dir = sortDir() === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      const av = sortValue(a, key);
      const bv = sortValue(b, key);
      if (av === null || av === undefined) return bv === null || bv === undefined ? 0 : 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), 'id', { numeric: true }) * dir;
    });
  };

  // Tooltip nama MK: posisi `fixed` + Portal agar tidak terpotong container
  // `overflow-x-auto` dan tidak menambah layout shift pada tabel.
  const [tip, setTip] = createSignal<{
    x: number;
    y: number;
    placement: 'top' | 'bottom';
    kode: string;
    nama: string;
    sks: number;
    jenis: string;
    dosen: string[];
  } | null>(null);

  const showTip = (element: HTMLElement, mk: LaporanNilaiSemesterKelompok['mataKuliah'][number]) => {
    const rect = element.getBoundingClientRect();
    const margin = 96;
    const x = Math.min(Math.max(rect.left + rect.width / 2, margin), window.innerWidth - margin);
    const placement: 'top' | 'bottom' = rect.top < 72 ? 'bottom' : 'top';
    setTip({
      x,
      y: placement === 'top' ? rect.top - 8 : rect.bottom + 8,
      placement,
      kode: mk.kode,
      nama: mk.nama,
      sks: mk.sks,
      jenis: mk.jenis,
      dosen: mk.dosen ?? [],
    });
  };

  // Sembunyikan tooltip saat halaman/tabel digulir agar posisi `fixed` tidak basi.
  onMount(() => {
    const hide = () => setTip(null);
    window.addEventListener('scroll', hide, true);
    onCleanup(() => window.removeEventListener('scroll', hide, true));
  });

  return (
    <div class="overflow-x-auto">
      <table class="min-w-full border-collapse text-xs tabular-nums">
        <caption class="sr-only">
          Matriks nilai {props.kelompok.label}: angka, huruf, dan mutu tiap mata kuliah, IPS, serta sebaran huruf.
        </caption>
        <thead>
          <tr class="bg-secondary-100/70 dark:bg-secondary-800/70 text-secondary-700 dark:text-secondary-200">
            <th
              scope="col"
              rowspan={2}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold"
            >
              No
            </th>
            <th
              scope="col"
              rowspan={2}
              {...headerSortProps('kelas')}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
            >
              Kelas {sortIndicator('kelas')}
            </th>
            <th
              scope="col"
              rowspan={2}
              {...headerSortProps('nim')}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
            >
              NIM {sortIndicator('nim')}
            </th>
            <th
              scope="col"
              rowspan={2}
              {...headerSortProps('nama')}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 text-left font-semibold min-w-[200px] cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
            >
              Nama {sortIndicator('nama')}
            </th>
            <For each={mkList()}>
              {(mk) => (
                <th
                  scope="colgroup"
                  colspan={3}
                  tabindex="0"
                  aria-label={`${mk.kode} — ${mk.nama}, ${mk.sks} SKS, ${mk.jenis}`}
                  onMouseEnter={(e) => showTip(e.currentTarget, mk)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={(e) => showTip(e.currentTarget, mk)}
                  onBlur={() => setTip(null)}
                  onClick={() => props.onOpenMk(mk)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      props.onOpenMk(mk);
                    }
                  }}
                  title="Klik untuk melihat detail perolehan nilai"
                  class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold whitespace-nowrap cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action"
                >
                  {mk.kode}
                  <span class="block text-[10px] font-normal text-secondary-500 dark:text-secondary-400">
                    {mk.sks} SKS · {mk.jenis}
                  </span>
                </th>
              )}
            </For>
            <th
              scope="col"
              rowspan={2}
              {...headerSortProps('ips')}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold bg-secondary-200/60 dark:bg-secondary-700/60 cursor-pointer select-none hover:bg-brand-100/60 dark:hover:bg-brand-950/40"
            >
              IPS {sortIndicator('ips')}
            </th>
            <th
              scope="colgroup"
              colspan={Math.max(hurufList().length, 1)}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1.5 font-semibold"
            >
              Sebaran Nilai
            </th>
          </tr>
          <tr class="bg-secondary-50 dark:bg-secondary-800/40 text-secondary-600 dark:text-secondary-300">
            <For each={mkList()}>
              {(mk) => (
                <>
                  <th
                    scope="col"
                    {...headerSortProps(`mk:${mk.key}:angka`)}
                    class="border border-secondary-200/70 dark:border-secondary-700 px-1.5 py-1 w-8 font-medium cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
                    title="Urutkan berdasarkan nilai angka"
                  >
                    A
                  </th>
                  <th
                    scope="col"
                    {...headerSortProps(`mk:${mk.key}:huruf`)}
                    class="border border-secondary-200/70 dark:border-secondary-700 px-1.5 py-1 w-8 font-medium cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
                    title="Urutkan berdasarkan nilai huruf"
                  >
                    H
                  </th>
                  <th
                    scope="col"
                    {...headerSortProps(`mk:${mk.key}:indeks`)}
                    class="border border-secondary-200/70 dark:border-secondary-700 px-1.5 py-1 w-10 font-medium cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
                    title="Urutkan berdasarkan nilai mutu"
                  >
                    M
                  </th>
                </>
              )}
            </For>
            <For each={hurufList()}>
              {(huruf) => (
                <th
                  scope="col"
                  {...headerSortProps(`h:${huruf}`)}
                  class="border border-secondary-200/70 dark:border-secondary-700 px-1.5 py-1 w-7 font-medium cursor-pointer select-none hover:bg-brand-50 dark:hover:bg-brand-950/40"
                >
                  {huruf}
                  {sortIndicator(`h:${huruf}`)}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <For each={sortedMahasiswa()}>
            {(mhs, index) => {
              const byKey = createMemo(() => nilaiMap(mhs));
              return (
                <tr class="odd:bg-white even:bg-secondary-50/60 dark:odd:bg-secondary-900 dark:even:bg-secondary-800/40 hover:bg-brand-50/50 dark:hover:bg-brand-950/20">
                  <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-2 py-1 text-center text-secondary-500">
                    {index() + 1}
                  </td>
                  <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-2 py-1 text-center text-secondary-600 dark:text-secondary-300">
                    {mhs.kelas}
                  </td>
                  <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-2 py-1 font-mono text-[11px] text-secondary-700 dark:text-secondary-200">
                    {mhs.nim}
                  </td>
                  <th
                    scope="row"
                    class="border border-secondary-200/60 dark:border-secondary-700/70 px-2 py-1 text-left font-normal text-secondary-800 dark:text-secondary-100"
                  >
                    {mhs.nama}
                  </th>
                  <For each={mkList()}>
                    {(mk) => {
                      const nilai = () => byKey().get(mk.key);
                      return (
                        <>
                          <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-1.5 py-1 text-center text-secondary-600 dark:text-secondary-300">
                            {formatAngka(nilai()?.angka ?? null)}
                          </td>
                          <td
                            class={`border border-secondary-200/60 dark:border-secondary-700/70 px-1.5 py-1 text-center font-semibold ${nilaiWarna(nilai()?.huruf ?? null, nilai()?.indeks ?? null)}`}
                          >
                            {nilai()?.huruf ?? '–'}
                          </td>
                          <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-1.5 py-1 text-center text-secondary-500 dark:text-secondary-400">
                            {nilai()?.indeks !== null && nilai()?.indeks !== undefined
                              ? (nilai()?.indeks ?? 0).toFixed(2)
                              : '–'}
                          </td>
                        </>
                      );
                    }}
                  </For>
                  <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-2 py-1 text-center font-bold bg-secondary-50 dark:bg-secondary-800/50 text-secondary-900 dark:text-white">
                    {mhs.ips.toFixed(2)}
                  </td>
                  <For each={hurufList()}>
                    {(huruf) => (
                      <td class="border border-secondary-200/60 dark:border-secondary-700/70 px-1 py-1 text-center text-secondary-500 dark:text-secondary-400">
                        {mhs.sebaran.find((s) => s.huruf === huruf)?.jumlah ?? 0}
                      </td>
                    )}
                  </For>
                </tr>
              );
            }}
          </For>
        </tbody>
        <tfoot>
          <tr class="bg-secondary-100/80 dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 font-semibold">
            <td colspan={4} class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1 text-right">
              Rata-rata IPS
            </td>
            <td
              colspan={colCount() - 5}
              class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1 text-right"
            >
              {props.kelompok.rekapIps.rataIps.toFixed(2)}
            </td>
            <td class="border border-secondary-200/70 dark:border-secondary-700 px-2 py-1 text-center">
              {props.kelompok.rekapIps.jumlahMahasiswa} mhs
            </td>
          </tr>
        </tfoot>
      </table>

      <Show when={tip()}>
        {(t) => (
          <Portal>
            <div
              role="tooltip"
              class={`pointer-events-none fixed z-[120] max-w-xs -translate-x-1/2 rounded-xl border border-secondary-700/60 bg-secondary-900/95 px-3 py-2 text-[11px] text-white shadow-xl backdrop-blur-sm dark:bg-secondary-800/95 ${
                t().placement === 'top' ? '-translate-y-full' : ''
              }`}
              style={{ left: `${t().x}px`, top: `${t().y}px` }}
            >
              <span class="block font-mono text-[10px] text-secondary-300">{t().kode}</span>
              <span class="block font-semibold leading-snug">{t().nama}</span>
              <span class="mt-0.5 block text-[10px] text-secondary-300">
                {t().sks} SKS · {t().jenis}
              </span>
              <span class="mt-0.5 block text-[10px] text-secondary-300">
                Dosen: {t().dosen.length > 0 ? t().dosen.join(', ') : '–'}
              </span>
              <span class="mt-1 block text-[10px] font-semibold text-action-ondark">
                Klik kode untuk detail perolehan nilai
              </span>
            </div>
          </Portal>
        )}
      </Show>
    </div>
  );
}

export default function LaporanNilaiSemester() {
  const auth = useAuth();
  const toast = useToast();

  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  const [selectedProdi, setSelectedProdi] = createSignal('');
  const [semesterMk, setSemesterMk] = createSignal('');
  const [tanpaSemester, setTanpaSemester] = createSignal(false);
  const [search, setSearch] = createSignal('');
  const [debouncedSearch, setDebouncedSearch] = createSignal('');
  const [includeTanpaKrs, setIncludeTanpaKrs] = createSignal(false);
  const [hanyaDirilis, setHanyaDirilis] = createSignal(true);
  const [detailMk, setDetailMk] = createSignal<LaporanNilaiSemesterMk | null>(null);
  const [tab, setTab] = createSignal<TabKey>('nilai');
  const [showWarnings, setShowWarnings] = createSignal(false);
  const [exporting, setExporting] = createSignal<'excel' | 'pdf' | null>(null);

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(searchTimer));

  const handleSearch = (value: string) => {
    setSearch(value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setDebouncedSearch(value), 350);
  };

  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));
  const [prodis] = createResource(() => prodiController.getAll('', 1, 100));

  // Hanya tampilkan prodi yang boleh diakses user. `prodiIds` null/undefined
  // berarti akses global (atau data scope belum termuat).
  const prodiOptions = createMemo(() => {
    const list = prodis()?.data ?? [];
    const scope = auth.user()?.prodiIds;
    if (scope === null || scope === undefined) return list;
    return list.filter((prodi) => scope.includes(prodi.id));
  });

  createEffect(() => {
    const list = periodes()?.data;
    if (list && list.length > 0 && !selectedPeriode()) {
      const active = list.find((p) => p.aktif && isPeriodeStarted(p.id));
      // Jangan default ke periode yang belum dimulai: pilih periode terakhir
      // yang sudah berjalan agar tidak membuka laporan periode masa depan.
      const started = list.filter((p) => isPeriodeStarted(p.id));
      setSelectedPeriode(active ? active.id : (started[0]?.id ?? list[0].id));
    }
  });

  // Program studi wajib dipilih: default ke prodi pertama yang dapat diakses.
  createEffect(() => {
    const list = prodiOptions();
    if (list.length === 0) {
      if (selectedProdi()) setSelectedProdi('');
      return;
    }
    const current = selectedProdi();
    if (!current || !list.some((p) => String(p.id) === current)) {
      setSelectedProdi(String(list[0].id));
    }
  });

  const [laporan] = createResource(
    () => ({
      periodeId: selectedPeriode(),
      programStudiId: selectedProdi(),
      semesterMk: semesterMk(),
      tanpaSemester: tanpaSemester(),
      search: debouncedSearch(),
      includeTanpaKrs: includeTanpaKrs(),
      hanyaDirilis: hanyaDirilis(),
    }),
    async (params) => {
      if (!params.periodeId || !params.programStudiId) return null;
      try {
        return await khsController.getLaporanNilaiSemester({
          periodeId: params.periodeId,
          programStudiId: params.programStudiId,
          semesterMk: params.semesterMk ? Number(params.semesterMk) : undefined,
          tanpaSemester: params.tanpaSemester,
          search: params.search || undefined,
          includeTanpaKrs: params.includeTanpaKrs,
          hanyaDirilis: params.hanyaDirilis,
        });
      } catch (err: unknown) {
        toast.showToast(err instanceof Error ? err.message : 'Gagal memuat laporan nilai semester', 'error');
        return null;
      }
    },
  );

  const [detailData] = createResource(detailMk, async (mk) => {
    if (!mk) return null;
    try {
      return await khsController.getLaporanNilaiSemesterDetailMk({
        periodeId: selectedPeriode(),
        programStudiId: selectedProdi(),
        mataKuliahId: mk.mataKuliahId,
        search: debouncedSearch() || undefined,
        hanyaDirilis: hanyaDirilis(),
      });
    } catch (err: unknown) {
      toast.showToast(err instanceof Error ? err.message : 'Gagal memuat detail nilai mata kuliah', 'error');
      return null;
    }
  });

  // Union komponen dari seluruh mahasiswa (kolom dinamis per komponen).
  const detailKomponenDefs = createMemo(() => {
    const data = detailData();
    if (!data) return [] as Array<{ key: string; nama: string; bobot: number }>;
    const map = new Map<string, { key: string; nama: string; bobot: number }>();
    for (const mhs of data.mahasiswa) {
      for (const komponen of mhs.komponen) {
        const key = komponen.nama.trim().toLowerCase();
        if (!map.has(key)) map.set(key, { key, nama: komponen.nama.trim(), bobot: komponen.bobot });
      }
    }
    return [...map.values()];
  });

  const komponenNilai = (mhs: LaporanNilaiSemesterDetailMahasiswa, key: string) =>
    mhs.komponen.find((komponen) => komponen.nama.trim().toLowerCase() === key);

  const prodiLabel = createMemo(() => {
    const prodi = prodis()?.data?.find((p) => String(p.id) === selectedProdi());
    return prodi ? prodi.nama : '—';
  });

  const allStudents = createMemo<LaporanNilaiSemesterMahasiswa[]>(() => {
    const data = laporan();
    if (!data) return [];
    // Satu mahasiswa bisa muncul di beberapa kelompok semester; dedupe agar
    // tab Resume/Status tidak menggandakan baris.
    const byId = new Map<number, LaporanNilaiSemesterMahasiswa>();
    for (const kelompok of data.kelompok) {
      for (const mahasiswa of kelompok.mahasiswa) {
        if (!byId.has(mahasiswa.mahasiswaId)) byId.set(mahasiswa.mahasiswaId, mahasiswa);
      }
    }
    return [...byId.values()].sort((a, b) => a.nim.localeCompare(b.nim));
  });

  const hurufList = createMemo(() => laporan()?.meta.daftarHuruf.map((h) => h.huruf) ?? []);

  const activeSemesterLabel = createMemo(() => {
    if (tanpaSemester()) return 'Tanpa Semester';
    if (semesterMk()) return `Semester ${semesterMk()}`;
    return 'Semua Semester';
  });

  const grafikBucketLabels = createMemo(() => {
    const first = laporan()?.kelompok[0];
    return first ? first.rekapIps.buckets.map((b) => b.label) : [];
  });

  // Palet batang sebaran huruf mutu (10 huruf standar).
  const HURUF_COLORS = [
    '#6366f1',
    '#06b6d4',
    '#22c55e',
    '#f43f5e',
    '#eab308',
    '#f97316',
    '#a855f7',
    '#ec4899',
    '#0ea5e9',
    '#64748b',
  ];
  const hurufChart = createMemo(() => {
    const list = laporan()?.summary.sebaranHuruf ?? [];
    return {
      labels: list.map((s) => s.huruf),
      counts: list.map((s) => s.jumlah),
      colors: list.map((_, i) => HURUF_COLORS[i % HURUF_COLORS.length]),
    };
  });

  // Drill-down grafik: huruf mutu → daftar MK + mahasiswa penerima nilai tersebut.
  const [hurufDrill, setHurufDrill] = createSignal<string | null>(null);
  const hurufDrillData = createMemo(() => {
    const huruf = hurufDrill();
    const dataVal = laporan();
    if (!huruf || !dataVal) return null;
    const groups = new Map<
      string,
      {
        mk: LaporanNilaiSemesterMk;
        students: Array<{ mahasiswaId: number; nim: string; nama: string; kelas: string }>;
      }
    >();
    const seen = new Set<string>();
    for (const kelompok of dataVal.kelompok) {
      const mkMap = new Map(kelompok.mataKuliah.map((mk) => [mk.key, mk]));
      for (const mhs of kelompok.mahasiswa) {
        for (const nilai of mhs.nilai) {
          if (nilai.huruf !== huruf) continue;
          const mk = mkMap.get(nilai.mkKey);
          if (!mk) continue;
          const dedupeKey = `${mk.key}:${mhs.mahasiswaId}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          const entry = groups.get(mk.key) ?? { mk, students: [] };
          entry.students.push({
            mahasiswaId: mhs.mahasiswaId,
            nim: mhs.nim,
            nama: mhs.nama,
            kelas: mhs.kelas,
          });
          groups.set(mk.key, entry);
        }
      }
    }
    const list = [...groups.values()]
      .map((g) => ({ ...g, students: g.students.sort((a, b) => a.nim.localeCompare(b.nim)) }))
      .sort((a, b) => a.mk.kode.localeCompare(b.mk.kode));
    const totalEntries = list.reduce((sum, g) => sum + g.students.length, 0);
    const totalStudents = new Set(list.flatMap((g) => g.students.map((s) => s.mahasiswaId))).size;
    return { huruf, groups: list, totalEntries, totalStudents };
  });

  // Drill-down grafik: distribusi IPS → daftar mahasiswa pada rentang IPS tersebut.
  const [ipsDrill, setIpsDrill] = createSignal<{ kelompokIndex: number; bucketIndex: number } | null>(null);
  const ipsDrillData = createMemo(() => {
    const sel = ipsDrill();
    const dataVal = laporan();
    if (!sel || !dataVal) return null;
    const kelompok = dataVal.kelompok[sel.kelompokIndex];
    if (!kelompok) return null;
    const bucket = kelompok.rekapIps.buckets[sel.bucketIndex];
    if (!bucket) return null;
    const students = kelompok.mahasiswa
      .filter((mhs) => mhs.jumlahMkNilai > 0 && mhs.ips >= bucket.min && mhs.ips <= bucket.max)
      .sort((a, b) => b.ips - a.ips || a.nim.localeCompare(b.nim));
    const rata = students.length > 0 ? students.reduce((sum, s) => sum + s.ips, 0) / students.length : 0;
    return {
      kelompokLabel: kelompok.label,
      bucket,
      students,
      rataIps: Math.round(rata * 100) / 100,
    };
  });

  // Tutup drill-down saat data laporan berubah (filter periode/prodi/search).
  createEffect(() => {
    laporan();
    setHurufDrill(null);
    setIpsDrill(null);
  });

  // Reset filter semester MK bila periode/prodi baru tidak lagi memuat opsi semester tersebut.
  createEffect(() => {
    const data = laporan();
    if (!data || laporan.loading) return;
    if (tanpaSemester() && !data.meta.adaSemesterTidakDiketahui) {
      setTanpaSemester(false);
      return;
    }
    const currentSem = semesterMk();
    if (currentSem && !data.meta.daftarSemesterMk.includes(Number(currentSem))) {
      setSemesterMk('');
    }
  });

  const handleExport = async (format: 'excel' | 'pdf') => {
    const data = laporan();
    if (!data) {
      toast.showToast('Belum ada data untuk diekspor', 'info');
      return;
    }
    setExporting(format);
    try {
      const { kop } = await loadPrintKop();
      const options = {
        prodiLabel: data.meta.programStudi?.[0]?.nama || prodiLabel(),
        filenameBase: `Rekap_Nilai_${data.meta.programStudi?.[0]?.kode || 'PRODI'}_${data.meta.semesterNama}_${data.meta.tahunAkademik.replace('/', '-')}`,
        kop: kopToPdfOptions(kop, await kopLogoDataUrl(kop)),
      };
      if (format === 'excel') exportNilaiSemesterExcel(data, options);
      else exportNilaiSemesterPdf(data, options);
      toast.showToast(`Ekspor ${format === 'excel' ? 'Excel' : 'PDF'} berhasil diunduh`, 'success');
    } catch (err: unknown) {
      console.error(err);
      toast.showToast('Gagal membuat berkas ekspor', 'error');
    } finally {
      setExporting(null);
    }
  };

  const warningSummary = createMemo(() => {
    const data: LaporanNilaiSemesterResponse | null = laporan() ?? null;
    if (!data) return [] as Array<{ tipe: string; jumlah: number }>;
    return Object.entries(data.warningCounts ?? {}).map(([tipe, jumlah]) => ({ tipe, jumlah }));
  });

  const warningTotal = createMemo(() => warningSummary().reduce((sum, item) => sum + item.jumlah, 0));

  return (
    <MainLayout>
      <div class="space-y-6 pb-12">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="page-title">Laporan Perolehan Nilai Semester</h1>
            <p class="text-sm text-secondary-500 dark:text-secondary-400 mt-1">
              Rekapitulasi nilai Teori &amp; Praktik, IPS/IPK, sebaran huruf, dan status kelulusan untuk rapat
              kelulusan.
            </p>
          </div>
          <div class="flex items-center gap-2.5 self-start sm:self-auto">
            <button
              type="button"
              disabled={!laporan() || exporting() !== null}
              onClick={() => handleExport('excel')}
              class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-full border border-secondary-300 dark:border-secondary-700 bg-white dark:bg-secondary-800 text-secondary-700 dark:text-secondary-200 hover:bg-secondary-50 dark:hover:bg-secondary-700 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
            >
              {exporting() === 'excel' ? 'Menyiapkan…' : 'Ekspor Excel'}
            </button>
            <button
              type="button"
              disabled={!laporan() || exporting() !== null}
              onClick={() => handleExport('pdf')}
              class="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-full bg-action text-white hover:bg-action-600 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
            >
              {exporting() === 'pdf' ? 'Menyiapkan…' : 'Ekspor PDF (A3)'}
            </button>
          </div>
        </div>

        {/* Filter */}
        <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 shadow-sm">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="filter-periode"
              >
                Periode Semester
              </label>
              <select
                id="filter-periode"
                value={selectedPeriode()}
                onChange={(e) => setSelectedPeriode(e.currentTarget.value)}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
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
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="filter-prodi"
              >
                Program Studi
              </label>
              <select
                id="filter-prodi"
                value={selectedProdi()}
                disabled={prodiOptions().length === 0}
                onChange={(e) => setSelectedProdi(e.currentTarget.value)}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action disabled:opacity-60"
                required
              >
                <For each={prodiOptions()}>{(p) => <option value={p.id}>{p.nama}</option>}</For>
              </select>
            </div>
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="filter-semester-mk"
              >
                Semester Mata Kuliah
              </label>
              <select
                id="filter-semester-mk"
                value={tanpaSemester() ? 'tanpa' : semesterMk()}
                onChange={(e) => {
                  const value = e.currentTarget.value;
                  if (value === 'tanpa') {
                    setTanpaSemester(true);
                    setSemesterMk('');
                    return;
                  }
                  setTanpaSemester(false);
                  setSemesterMk(value);
                }}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
              >
                <option value="">Semua Semester</option>
                <Show when={laporan()?.meta.adaSemesterTidakDiketahui}>
                  <option value="tanpa">Tanpa semester (tidak terpetakan)</option>
                </Show>
                <For each={laporan()?.meta.daftarSemesterMk ?? []}>
                  {(sem) => <option value={sem}>Semester {sem}</option>}
                </For>
              </select>
            </div>
            <div>
              <label
                class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 mb-1.5"
                for="filter-search"
              >
                Cari NIM / Nama
              </label>
              <input
                id="filter-search"
                type="search"
                placeholder="Cari mahasiswa…"
                value={search()}
                onInput={(e) => handleSearch(e.currentTarget.value)}
                class="w-full text-xs rounded-xl border border-secondary-200/80 dark:border-secondary-700 bg-secondary-50/50 dark:bg-secondary-800/60 px-3 py-2 text-secondary-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-action"
              />
            </div>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <label class="inline-flex items-center gap-2 text-xs text-secondary-600 dark:text-secondary-300">
              <input
                type="checkbox"
                checked={includeTanpaKrs()}
                onChange={(e) => setIncludeTanpaKrs(e.currentTarget.checked)}
                class="rounded border-secondary-300 text-action focus:ring-action"
              />
              Tampilkan mahasiswa tanpa KRS / cuti
            </label>
            <label class="inline-flex items-center gap-2 text-xs text-secondary-600 dark:text-secondary-300">
              <input
                type="checkbox"
                checked={hanyaDirilis()}
                onChange={(e) => setHanyaDirilis(e.currentTarget.checked)}
                class="rounded border-secondary-300 text-action focus:ring-action"
              />
              Hanya nilai yang sudah dirilis/dikunci dosen
            </label>
          </div>
        </div>

        <Suspense
          fallback={
            <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-10 text-center text-sm text-secondary-500">
              Memuat laporan…
            </div>
          }
        >
          <Show
            when={laporan()}
            fallback={
              <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-10 text-center text-sm text-secondary-500">
                Pilih periode semester dan program studi untuk menampilkan laporan.
              </div>
            }
          >
            {(data) => (
              <>
                {/* Ringkasan */}
                <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <StatCard
                    title="Total Mahasiswa"
                    value={data().summary.totalMahasiswa}
                    subtitle={`${data().kelompok.length} kelompok semester`}
                    color="brand"
                  />
                  <StatCard
                    title="Rata-rata IPS"
                    value={data().summary.rataRataIps.toFixed(2)}
                    subtitle={`IPK ${data().summary.rataRataIpk.toFixed(2)}`}
                    color="accent"
                  />
                  <StatCard
                    title="Lulus"
                    value={data().summary.jumlahLulus}
                    subtitle={`Belum lengkap ${data().summary.jumlahBelumLengkap}`}
                    color="green"
                  />
                  <StatCard
                    title="Tunda"
                    value={data().summary.jumlahTunda}
                    subtitle={`Cuti ${data().summary.jumlahCuti} · Tanpa KRS ${data().summary.jumlahTanpaKrs}`}
                    color="rose"
                  />
                </div>

                {/* Peringatan periode belum dimulai */}
                <Show when={data().meta.periodeBelumDimulai}>
                  <div class="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 px-4 py-3 text-xs text-rose-800 dark:text-rose-300">
                    <span class="font-semibold">Periode belum dimulai.</span> Nilai pada {data().meta.periodeNama}{' '}
                    berasal dari data yang sudah tercatat sebelum tanggal mulai periode. Tinjau kembali periode nilai
                    tersebut sebelum dipakai dalam rapat kelulusan.
                  </div>
                </Show>

                {/* Warnings */}
                <Show when={data().warnings.length > 0}>
                  <div class="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4">
                    <button
                      type="button"
                      onClick={() => setShowWarnings(!showWarnings())}
                      class="flex w-full items-center justify-between text-left"
                      aria-expanded={showWarnings()}
                    >
                      <span class="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        Catatan data: {warningTotal()} hal perlu ditinjau
                        {data().warnings.length < warningTotal() ? ` (${data().warnings.length} ditampilkan)` : ''}
                      </span>
                      <span class="text-[11px] text-amber-700 dark:text-amber-400">
                        {showWarnings() ? 'Sembunyikan' : 'Lihat detail'}
                      </span>
                    </button>
                    <div class="mt-2 flex flex-wrap gap-2">
                      <For each={warningSummary()}>
                        {(item) => (
                          <span class="inline-flex items-center gap-1 rounded-full border border-amber-300/70 dark:border-amber-800 bg-white/70 dark:bg-amber-950/40 px-2.5 py-1 text-[11px] text-amber-800 dark:text-amber-300">
                            {item.tipe.replaceAll('_', ' ')}: {item.jumlah}
                          </span>
                        )}
                      </For>
                    </div>
                    <Show when={showWarnings()}>
                      <ul class="mt-3 max-h-56 space-y-1 overflow-y-auto text-[11px] text-amber-800 dark:text-amber-300">
                        <For each={data().warnings.slice(0, 80)}>
                          {(w) => (
                            <li class="flex gap-2">
                              <span class="font-mono">{w.nim ?? '-'}</span>
                              <span class="truncate">
                                {w.nama ?? ''} {w.mataKuliah ? `· ${w.mataKuliah}` : ''} — {w.pesan}
                              </span>
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                  </div>
                </Show>

                {/* Tabs */}
                <div
                  role="tablist"
                  aria-label="Bagian laporan nilai semester"
                  class="flex flex-wrap gap-1.5 rounded-full border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-1.5 w-fit"
                >
                  <For each={TABS}>
                    {(item) => (
                      <button
                        type="button"
                        role="tab"
                        id={`tab-${item.key}`}
                        aria-selected={tab() === item.key}
                        aria-controls={`panel-${item.key}`}
                        onClick={() => setTab(item.key)}
                        class={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                          tab() === item.key
                            ? 'bg-action text-white'
                            : 'text-secondary-600 dark:text-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    )}
                  </For>
                </div>

                {/* Panel: Nilai */}
                <Show when={tab() === 'nilai'}>
                  <div role="tabpanel" id="panel-nilai" aria-labelledby="tab-nilai" class="space-y-5">
                    <p class="text-[11px] leading-relaxed text-secondary-500 dark:text-secondary-400">
                      Status: <span class="font-semibold">Lulus</span> = semua MK bernilai dan tidak ada nilai di bawah
                      2,00 · <span class="font-semibold">Tunda</span> = ada nilai di bawah 2,00 (D/E) ·{' '}
                      <span class="font-semibold">Belum Lengkap</span> = ada MK tanpa nilai. Mahasiswa dapat muncul di
                      lebih dari satu kelompok bila mengambil MK lintas semester.
                    </p>
                    <Show
                      when={data().kelompok.length > 0}
                      fallback={
                        <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-10 text-center text-sm text-secondary-500">
                          Tidak ada mahasiswa dengan KRS pada periode/semester ini.
                        </div>
                      }
                    >
                      <For each={data().kelompok}>
                        {(kelompok) => (
                          <section class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 overflow-hidden">
                            <header class="flex flex-wrap items-center justify-between gap-2 border-b border-secondary-200/70 dark:border-secondary-800 px-4 py-3">
                              <div>
                                <h2 class="text-sm font-semibold text-secondary-900 dark:text-white">
                                  {kelompok.label}
                                </h2>
                                <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
                                  {kelompok.mahasiswa.length} mahasiswa · rata-rata IPS{' '}
                                  {kelompok.rekapIps.rataIps.toFixed(2)} · {kelompok.mataKuliah.length} mata kuliah
                                </p>
                              </div>
                              <span class="rounded-full bg-secondary-100 dark:bg-secondary-800 px-2.5 py-1 text-[11px] text-secondary-600 dark:text-secondary-300">
                                Smt {kelompok.semesterMk ?? '–'}
                              </span>
                            </header>
                            <TabelNilai
                              kelompok={kelompok}
                              daftarHuruf={hurufList()}
                              onOpenMk={(mk) => setDetailMk(mk)}
                            />
                          </section>
                        )}
                      </For>
                    </Show>
                  </div>
                </Show>

                {/* Panel: Resume */}
                <Show when={tab() === 'resume'}>
                  <div
                    role="tabpanel"
                    id="panel-resume"
                    aria-labelledby="tab-resume"
                    class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 overflow-x-auto"
                  >
                    <table class="min-w-full text-xs tabular-nums">
                      <caption class="sr-only">Resume IPS, IPK, dan status tiap mahasiswa.</caption>
                      <thead class="bg-secondary-100/70 dark:bg-secondary-800/70 text-secondary-700 dark:text-secondary-200">
                        <tr>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Tingkat
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Kelas
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            NIM
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold min-w-[200px]">
                            Nama
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            SKS Smt
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            IPS
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            SKS Kum
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            IPK
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Predikat
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-secondary-200/60 dark:divide-secondary-800">
                        <For each={allStudents()}>
                          {(mhs) => (
                            <tr class="hover:bg-secondary-50 dark:hover:bg-secondary-800/40">
                              <td class="px-3 py-2 text-secondary-600 dark:text-secondary-300">TK {mhs.tingkat}</td>
                              <td class="px-3 py-2 text-secondary-600 dark:text-secondary-300">{mhs.kelas}</td>
                              <td class="px-3 py-2 font-mono text-[11px]">{mhs.nim}</td>
                              <td class="px-3 py-2 text-secondary-800 dark:text-secondary-100">{mhs.nama}</td>
                              <td class="px-3 py-2 text-right">{mhs.sksSemester}</td>
                              <td class="px-3 py-2 text-right font-semibold">{mhs.ips.toFixed(2)}</td>
                              <td class="px-3 py-2 text-right">{mhs.sksKumulatif}</td>
                              <td class="px-3 py-2 text-right font-semibold">{mhs.ipk.toFixed(2)}</td>
                              <td class="px-3 py-2 text-secondary-600 dark:text-secondary-300">{mhs.predikat}</td>
                              <td class="px-3 py-2">
                                <span
                                  class={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[mhs.statusSemester] ?? STATUS_BADGE.TANPA_KRS}`}
                                >
                                  {statusLabel(mhs.statusSemester)}
                                </span>
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>

                {/* Panel: Rekap IPS */}
                <Show when={tab() === 'rekap'}>
                  <div
                    role="tabpanel"
                    id="panel-rekap"
                    aria-labelledby="tab-rekap"
                    class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 overflow-x-auto"
                  >
                    <table class="min-w-full text-xs tabular-nums">
                      <caption class="sr-only">Rekap distribusi IPS per semester mata kuliah.</caption>
                      <thead class="bg-secondary-100/70 dark:bg-secondary-800/70 text-secondary-700 dark:text-secondary-200">
                        <tr>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Semester MK
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            Jumlah Mhs
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            Rata-rata IPS
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            Belum Ada Nilai
                          </th>
                          <For each={grafikBucketLabels()}>
                            {(label) => (
                              <th scope="col" class="px-3 py-2 text-right font-semibold">
                                {label}
                              </th>
                            )}
                          </For>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-secondary-200/60 dark:divide-secondary-800">
                        <For each={data().kelompok}>
                          {(kelompok) => (
                            <tr class="hover:bg-secondary-50 dark:hover:bg-secondary-800/40">
                              <td class="px-3 py-2 font-medium text-secondary-800 dark:text-secondary-100">
                                {kelompok.label}
                              </td>
                              <td class="px-3 py-2 text-right">{kelompok.rekapIps.jumlahMahasiswa}</td>
                              <td class="px-3 py-2 text-right font-semibold">{kelompok.rekapIps.rataIps.toFixed(2)}</td>
                              <td class="px-3 py-2 text-right">{kelompok.rekapIps.belumAdaNilai}</td>
                              <For each={kelompok.rekapIps.buckets}>
                                {(bucket) => (
                                  <td class="px-3 py-2 text-right">
                                    {bucket.jumlah}
                                    <span class="ml-1 text-[10px] text-secondary-400">({bucket.persentase}%)</span>
                                  </td>
                                )}
                              </For>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>

                {/* Panel: Status Kelulusan */}
                <Show when={tab() === 'status'}>
                  <div
                    role="tabpanel"
                    id="panel-status"
                    aria-labelledby="tab-status"
                    class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 overflow-x-auto"
                  >
                    <table class="min-w-full text-xs tabular-nums">
                      <caption class="sr-only">Status kelulusan semester tiap mahasiswa.</caption>
                      <thead class="bg-secondary-100/70 dark:bg-secondary-800/70 text-secondary-700 dark:text-secondary-200">
                        <tr>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            No
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            NIM
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold min-w-[200px]">
                            Nama
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            IPS
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            IPK
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            SKS Kum
                          </th>
                          <th scope="col" class="px-3 py-2 text-right font-semibold">
                            MK Gagal
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Status Semester
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Status Yudisium
                          </th>
                          <th scope="col" class="px-3 py-2 text-left font-semibold">
                            Predikat
                          </th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-secondary-200/60 dark:divide-secondary-800">
                        <For each={allStudents()}>
                          {(mhs, index) => (
                            <tr class="hover:bg-secondary-50 dark:hover:bg-secondary-800/40">
                              <td class="px-3 py-2 text-secondary-500">{index() + 1}</td>
                              <td class="px-3 py-2 font-mono text-[11px]">{mhs.nim}</td>
                              <td class="px-3 py-2 text-secondary-800 dark:text-secondary-100">{mhs.nama}</td>
                              <td class="px-3 py-2 text-right font-semibold">{mhs.ips.toFixed(2)}</td>
                              <td class="px-3 py-2 text-right">{mhs.ipk.toFixed(2)}</td>
                              <td class="px-3 py-2 text-right">{mhs.sksKumulatif}</td>
                              <td class="px-3 py-2 text-right">{mhs.jumlahMkGagal}</td>
                              <td class="px-3 py-2">
                                <span
                                  class={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[mhs.statusSemester] ?? STATUS_BADGE.TANPA_KRS}`}
                                >
                                  {statusLabel(mhs.statusSemester)}
                                </span>
                              </td>
                              <td class="px-3 py-2 text-secondary-600 dark:text-secondary-300">
                                {mhs.statusYudisium ?? '–'}
                              </td>
                              <td class="px-3 py-2 text-secondary-600 dark:text-secondary-300">{mhs.predikat}</td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>

                {/* Panel: Grafik */}
                <Show when={tab() === 'grafik'}>
                  <div role="tabpanel" id="panel-grafik" aria-labelledby="tab-grafik" class="grid gap-4 lg:grid-cols-2">
                    <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4">
                      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-sm font-semibold text-secondary-900 dark:text-white">
                          Distribusi IPS per Semester MK
                        </h3>
                        <span class="rounded-full bg-secondary-100 px-2.5 py-0.5 text-[11px] font-medium text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                          {activeSemesterLabel()}
                        </span>
                      </div>
                      <Show
                        when={grafikBucketLabels().length > 0}
                        fallback={<p class="text-xs text-secondary-500">Belum ada data IPS.</p>}
                      >
                        <BarChart
                          labels={grafikBucketLabels()}
                          height={280}
                          datasets={data().kelompok.map((t) => ({
                            label: t.label,
                            data: t.rekapIps.buckets.map((b) => b.jumlah),
                          }))}
                          onBarClick={(bucketIndex, datasetIndex) =>
                            setIpsDrill({ kelompokIndex: datasetIndex, bucketIndex })
                          }
                        />
                        <p class="mt-2 text-[11px] text-secondary-500 dark:text-secondary-400">
                          Klik batang untuk melihat daftar mahasiswa pada rentang IPS tersebut.
                        </p>
                        <details class="mt-1 text-[11px]">
                          <summary class="cursor-pointer select-none font-medium text-secondary-500 hover:text-action dark:text-secondary-400 dark:hover:text-brand-300">
                            Pilih lewat daftar (aksesibel keyboard)
                          </summary>
                          <div class="mt-2 space-y-2">
                            <For each={data().kelompok}>
                              {(kelompok, kIdx) => (
                                <div>
                                  <div class="font-semibold text-secondary-700 dark:text-secondary-200">
                                    {kelompok.label}
                                  </div>
                                  <div class="mt-1 flex flex-wrap gap-1.5">
                                    <For each={kelompok.rekapIps.buckets}>
                                      {(bucket, bIdx) => (
                                        <button
                                          type="button"
                                          disabled={bucket.jumlah === 0}
                                          onClick={() => setIpsDrill({ kelompokIndex: kIdx(), bucketIndex: bIdx() })}
                                          aria-label={`Lihat ${bucket.jumlah} mahasiswa dengan IPS ${bucket.label} pada ${kelompok.label}`}
                                          class="rounded-full border border-secondary-200 px-2 py-0.5 font-medium text-secondary-600 hover:border-action hover:text-action active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed dark:border-secondary-700 dark:text-secondary-300 dark:hover:border-brand-400 dark:hover:text-brand-300"
                                        >
                                          {bucket.label} ({bucket.jumlah})
                                        </button>
                                      )}
                                    </For>
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </details>
                      </Show>
                    </div>
                    <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4">
                      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-sm font-semibold text-secondary-900 dark:text-white">Tren Rata-rata IPS</h3>
                        <span class="rounded-full bg-secondary-100 px-2.5 py-0.5 text-[11px] font-medium text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                          {activeSemesterLabel()}
                        </span>
                      </div>
                      <Show
                        when={data().grafik.trenIps.length > 0}
                        fallback={
                          <p class="text-xs text-secondary-500">
                            Belum ada riwayat IPS untuk {activeSemesterLabel().toLowerCase()}.
                          </p>
                        }
                      >
                        <LineChart
                          labels={data().grafik.trenIps.map((t) => t.periodeNama)}
                          height={280}
                          minY={0}
                          maxY={4}
                          stepSizeY={0.5}
                          datasets={[
                            {
                              label: semesterMk() || tanpaSemester() ? `IPS (${activeSemesterLabel()})` : 'IPS',
                              data: data().grafik.trenIps.map((t) => t.ips),
                              borderColor: '#0066cc',
                              backgroundColor: 'rgba(0, 102, 204, 0.12)',
                              fill: true,
                              tension: 0.35,
                            },
                          ]}
                        />
                      </Show>
                    </div>
                    <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-white dark:bg-secondary-900 p-4 lg:col-span-2">
                      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-sm font-semibold text-secondary-900 dark:text-white">Sebaran Huruf Mutu</h3>
                        <span class="rounded-full bg-secondary-100 px-2.5 py-0.5 text-[11px] font-medium text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                          {activeSemesterLabel()}
                        </span>
                      </div>
                      <Show
                        when={data().summary.sebaranHuruf.some((s) => s.jumlah > 0)}
                        fallback={
                          <p class="text-xs text-secondary-500">
                            Belum ada nilai huruf untuk {activeSemesterLabel().toLowerCase()}.
                          </p>
                        }
                      >
                        <BarChart
                          labels={hurufChart().labels}
                          height={280}
                          datasets={[
                            {
                              label: 'Jumlah Nilai',
                              data: hurufChart().counts,
                              backgroundColor: hurufChart().colors,
                              borderColor: hurufChart().colors,
                            },
                          ]}
                          onBarClick={(index) => {
                            const huruf = hurufChart().labels[index];
                            if (huruf) setHurufDrill(huruf);
                          }}
                        />
                        <p class="mt-2 text-[11px] text-secondary-500 dark:text-secondary-400">
                          Klik batang atau tombol huruf untuk melihat mata kuliah dan mahasiswa yang memperoleh nilai
                          tersebut.
                        </p>
                        <div class="mt-2 flex flex-wrap gap-1.5">
                          <For each={data().summary.sebaranHuruf}>
                            {(s, idx) => (
                              <button
                                type="button"
                                disabled={s.jumlah === 0}
                                onClick={() => setHurufDrill(s.huruf)}
                                aria-label={`Lihat rincian nilai ${s.huruf}: ${s.jumlah} nilai`}
                                class="inline-flex items-center gap-1.5 rounded-full border border-secondary-200 px-2.5 py-1 text-[11px] font-semibold text-secondary-700 hover:border-action hover:text-action active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed dark:border-secondary-700 dark:text-secondary-200 dark:hover:border-brand-400 dark:hover:text-brand-300"
                              >
                                <span
                                  class="inline-block h-2 w-2 rounded-full"
                                  style={{
                                    background: HURUF_COLORS[idx() % HURUF_COLORS.length],
                                  }}
                                  aria-hidden="true"
                                />
                                {s.huruf} ({s.jumlah})
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </div>
                </Show>
              </>
            )}
          </Show>
        </Suspense>
      </div>

      <Modal
        show={Boolean(detailMk())}
        onClose={() => setDetailMk(null)}
        title={detailMk() ? `Detail Nilai ${detailMk()!.kode}` : 'Detail Nilai Mata Kuliah'}
        maxWidth="2xl"
      >
        <div class="space-y-4">
          <Show
            when={!detailData.loading}
            fallback={<div class="p-8 text-center text-sm text-secondary-500">Memuat detail nilai…</div>}
          >
            <Show
              when={detailData()}
              fallback={<div class="p-8 text-center text-sm text-secondary-500">Detail nilai tidak tersedia.</div>}
            >
              {(detail) => (
                <>
                  <div class="rounded-2xl border border-secondary-200/80 dark:border-secondary-800 bg-secondary-50/60 dark:bg-secondary-800/40 p-4">
                    <p class="text-sm font-bold text-secondary-900 dark:text-white">
                      [{detail().meta.kode}] {detail().meta.nama}
                    </p>
                    <p class="text-xs text-secondary-500 dark:text-secondary-400 mt-0.5">
                      {detail().meta.sks} SKS · Dosen:{' '}
                      {detail().meta.dosen.length > 0 ? detail().meta.dosen.join(', ') : '–'}
                    </p>
                    <p class="text-[11px] text-secondary-500 dark:text-secondary-400 mt-1">
                      {hanyaDirilis()
                        ? 'Hanya nilai dari kelas yang sudah dirilis/dikunci yang ditampilkan.'
                        : 'Menampilkan seluruh nilai (termasuk kelas yang belum dirilis).'}
                    </p>
                    <p class="text-[11px] text-secondary-500 dark:text-secondary-400 mt-0.5">
                      Nilai komponen dihitung otomatis dari sub-komponen bila nilai langsung belum diisi (total bobot
                      sub harus 100%). Arahkan kursor ke tanda “–” untuk melihat alasannya.
                    </p>
                  </div>

                  <div class="max-h-[60vh] overflow-auto rounded-xl border border-secondary-200/80 dark:border-secondary-800">
                    <table class="min-w-full border-collapse text-xs">
                      <caption class="sr-only">
                        Detail perolehan nilai {detail().meta.kode}: nama, NIM, komponen penilaian, nilai angka, huruf,
                        dan mutu tiap mahasiswa.
                      </caption>
                      <thead class="sticky top-0 z-10 bg-secondary-100/95 dark:bg-secondary-800/95 backdrop-blur-sm">
                        <tr class="text-secondary-700 dark:text-secondary-200">
                          <th
                            scope="col"
                            class="border-b border-secondary-200 dark:border-secondary-700 px-3 py-2 text-left font-semibold min-w-[180px]"
                          >
                            NAMA
                          </th>
                          <th
                            scope="col"
                            class="border-b border-secondary-200 dark:border-secondary-700 px-3 py-2 text-left font-semibold min-w-[110px]"
                          >
                            NIM
                          </th>
                          <For each={detailKomponenDefs()}>
                            {(komponen) => (
                              <th
                                scope="col"
                                class="border-b border-secondary-200 dark:border-secondary-700 px-2 py-2 text-center font-semibold whitespace-nowrap min-w-[92px]"
                                title={`${komponen.nama} (${komponen.bobot}%)`}
                              >
                                <span class="block">{komponen.nama.toUpperCase()}</span>
                                <span class="block text-[10px] font-normal text-secondary-500 dark:text-secondary-400">
                                  {komponen.bobot}%
                                </span>
                              </th>
                            )}
                          </For>
                          <Show when={detailKomponenDefs().length === 0}>
                            <th
                              scope="col"
                              class="border-b border-secondary-200 dark:border-secondary-700 px-3 py-2 text-left font-semibold"
                            >
                              KOMPONEN (%)
                            </th>
                          </Show>
                          <th
                            scope="col"
                            class="border-b border-secondary-200 dark:border-secondary-700 px-2 py-2 text-center font-semibold w-14"
                            title="Nilai Angka"
                          >
                            A
                          </th>
                          <th
                            scope="col"
                            class="border-b border-secondary-200 dark:border-secondary-700 px-2 py-2 text-center font-semibold w-14"
                            title="Nilai Huruf"
                          >
                            H
                          </th>
                          <th
                            scope="col"
                            class="border-b border-secondary-200 dark:border-secondary-700 px-2 py-2 text-center font-semibold w-14"
                            title="Nilai Mutu"
                          >
                            M
                          </th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                        <For
                          each={detail().mahasiswa}
                          fallback={
                            <tr>
                              <td
                                colspan={6 + detailKomponenDefs().length}
                                class="px-3 py-6 text-center text-xs text-secondary-500"
                              >
                                Tidak ada mahasiswa dengan nilai pada mata kuliah ini.
                              </td>
                            </tr>
                          }
                        >
                          {(mhs) => (
                            <tr class="odd:bg-white even:bg-secondary-50/60 dark:odd:bg-secondary-900 dark:even:bg-secondary-800/40 align-top">
                              <td class="px-3 py-2.5">
                                <div class="flex flex-wrap items-center gap-1.5">
                                  <span class="font-bold text-secondary-900 dark:text-white">{mhs.nama}</span>
                                  <Show
                                    when={mhs.isReleased}
                                    fallback={
                                      <span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                                        Belum dirilis
                                      </span>
                                    }
                                  >
                                    <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                      Dirilis
                                    </span>
                                  </Show>
                                </div>
                                <span class="mt-0.5 block text-[10px] text-secondary-500 dark:text-secondary-400">
                                  Kelas {mhs.kelas}
                                  {mhs.kelasKuliah ? ` · MK ${mhs.kelasKuliah}` : ''}
                                </span>
                              </td>
                              <td class="px-3 py-2.5 font-mono text-[11px] text-secondary-700 dark:text-secondary-200">
                                {mhs.nim}
                              </td>
                              <For each={detailKomponenDefs()}>
                                {(komponenDef) => {
                                  const komponen = () => komponenNilai(mhs, komponenDef.key);
                                  const judul = () => {
                                    const dasar = `${komponenDef.nama} (${komponenDef.bobot}%)`;
                                    const data = komponen();
                                    if (!data) return dasar;
                                    if (data.nilai !== null) {
                                      return data.isAggregated
                                        ? `${dasar}: dihitung otomatis dari sub-komponen.`
                                        : dasar;
                                    }
                                    return data.subKomponen.length > 0
                                      ? `${dasar}: sub-komponen belum lengkap atau total bobot belum 100%.`
                                      : `${dasar}: belum ada nilai.`;
                                  };
                                  return (
                                    <td class="px-2 py-2.5 text-center align-top">
                                      <span class="block font-bold text-secondary-900 dark:text-white" title={judul()}>
                                        {komponen()?.nilai ?? '–'}
                                        <Show
                                          when={komponen()?.nilai === null && (komponen()?.subKomponen.length ?? 0) > 0}
                                        >
                                          <span class="sr-only"> (sub-komponen belum lengkap)</span>
                                        </Show>
                                      </span>
                                      <Show when={(komponen()?.subKomponen.length ?? 0) > 0}>
                                        <div class="mt-1 space-y-0.5 border-t border-secondary-100 dark:border-secondary-800 pt-1">
                                          <For each={komponen()!.subKomponen}>
                                            {(sub) => (
                                              <div class="text-[9px] leading-tight text-secondary-500 dark:text-secondary-400">
                                                <span>{sub.nama}</span>
                                                <span class="ml-1 font-semibold text-secondary-700 dark:text-secondary-200">
                                                  {sub.nilai ?? '–'}
                                                </span>
                                              </div>
                                            )}
                                          </For>
                                        </div>
                                      </Show>
                                    </td>
                                  );
                                }}
                              </For>
                              <Show when={detailKomponenDefs().length === 0}>
                                <td class="px-3 py-2.5">
                                  <Show when={mhs.komponen.length === 0}>
                                    <span class="text-[10px] text-secondary-400 italic">Belum ada komponen nilai.</span>
                                  </Show>
                                </td>
                              </Show>
                              <td class="px-2 py-2.5 text-center font-semibold text-secondary-700 dark:text-secondary-200">
                                {formatAngka(mhs.nilaiAngka)}
                              </td>
                              <td class="px-2 py-2.5 text-center font-bold text-secondary-900 dark:text-white">
                                {mhs.nilaiHuruf ?? '–'}
                              </td>
                              <td class="px-2 py-2.5 text-center text-secondary-600 dark:text-secondary-300">
                                {mhs.nilaiIndeks !== null && mhs.nilaiIndeks !== undefined
                                  ? mhs.nilaiIndeks.toFixed(2)
                                  : '–'}
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Show>
          </Show>
        </div>
      </Modal>

      {/* Drill-down: Sebaran Huruf Mutu → mata kuliah & mahasiswa */}
      <Modal
        show={Boolean(hurufDrillData())}
        onClose={() => setHurufDrill(null)}
        title={hurufDrillData() ? `Rincian Huruf Mutu ${hurufDrillData()!.huruf}` : 'Rincian Huruf Mutu'}
        maxWidth="2xl"
      >
        <Show when={hurufDrillData()}>
          {(drill) => (
            <div class="space-y-4">
              <div class="flex flex-wrap items-center gap-2 rounded-xl border border-secondary-200/80 bg-secondary-50/60 p-3 text-xs text-secondary-600 dark:border-secondary-800 dark:bg-secondary-800/40 dark:text-secondary-300">
                <span class="rounded-full bg-secondary-100 px-2.5 py-1 font-semibold dark:bg-secondary-800">
                  {drill().totalEntries} nilai
                </span>
                <span class="rounded-full bg-secondary-100 px-2.5 py-1 font-semibold dark:bg-secondary-800">
                  {drill().totalStudents} mahasiswa
                </span>
                <span class="rounded-full bg-secondary-100 px-2.5 py-1 font-semibold dark:bg-secondary-800">
                  {drill().groups.length} mata kuliah
                </span>
              </div>
              <div class="max-h-[60vh] space-y-3 overflow-auto pr-1">
                <For each={drill().groups}>
                  {(group) => (
                    <div class="overflow-hidden rounded-xl border border-secondary-200/80 dark:border-secondary-800">
                      <div class="flex flex-wrap items-center justify-between gap-2 bg-secondary-50 px-3 py-2.5 dark:bg-secondary-800/60">
                        <div>
                          <p class="text-xs font-bold text-secondary-900 dark:text-white">
                            [{group.mk.kode}] {group.mk.nama}
                          </p>
                          <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
                            {group.mk.sks} SKS · {group.students.length} mahasiswa
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const mk = group.mk;
                            setHurufDrill(null);
                            setDetailMk(mk);
                          }}
                          class="rounded-full border border-action px-3 py-1 text-[11px] font-semibold text-action hover:bg-action-50 active:scale-95 transition-all dark:border-brand-600 dark:text-brand-300 dark:hover:bg-brand-900/30"
                        >
                          Detail MK
                        </button>
                      </div>
                      <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
                        <For each={group.students}>
                          {(mhs) => (
                            <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                              <span class="text-secondary-800 dark:text-secondary-100">
                                <span class="font-semibold">{mhs.nama}</span>
                                <span class="ml-1.5 text-secondary-500 dark:text-secondary-400">· {mhs.nim}</span>
                              </span>
                              <span class="text-[11px] text-secondary-500 dark:text-secondary-400">
                                Kelas {mhs.kelas}
                              </span>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
          )}
        </Show>
      </Modal>

      {/* Drill-down: Distribusi IPS → daftar mahasiswa */}
      <Modal
        show={Boolean(ipsDrillData())}
        onClose={() => setIpsDrill(null)}
        title={
          ipsDrillData()
            ? `Mahasiswa IPS ${ipsDrillData()!.bucket.label} — ${ipsDrillData()!.kelompokLabel}`
            : 'Rincian Distribusi IPS'
        }
        maxWidth="lg"
      >
        <Show when={ipsDrillData()}>
          {(drill) => (
            <div class="space-y-3">
              <div class="flex flex-wrap items-center gap-2 rounded-xl border border-secondary-200/80 bg-secondary-50/60 p-3 text-xs text-secondary-600 dark:border-secondary-800 dark:bg-secondary-800/40 dark:text-secondary-300">
                <span class="rounded-full bg-secondary-100 px-2.5 py-1 font-semibold dark:bg-secondary-800">
                  {drill().students.length} mahasiswa
                </span>
                <span class="rounded-full bg-secondary-100 px-2.5 py-1 font-semibold dark:bg-secondary-800">
                  Rata-rata IPS {drill().rataIps.toFixed(2)}
                </span>
              </div>
              <div class="max-h-[60vh] overflow-auto rounded-xl border border-secondary-200/80 dark:border-secondary-800">
                <table class="min-w-full border-collapse text-xs">
                  <caption class="sr-only">
                    Daftar mahasiswa dengan IPS {drill().bucket.label} pada {drill().kelompokLabel}
                  </caption>
                  <thead class="sticky top-0 z-10 bg-secondary-100/95 backdrop-blur-sm dark:bg-secondary-800/95">
                    <tr class="text-left text-secondary-700 dark:text-secondary-200">
                      <th
                        scope="col"
                        class="border-b border-secondary-200 px-3 py-2 font-semibold dark:border-secondary-700"
                      >
                        NIM
                      </th>
                      <th
                        scope="col"
                        class="border-b border-secondary-200 px-3 py-2 font-semibold dark:border-secondary-700"
                      >
                        Nama
                      </th>
                      <th
                        scope="col"
                        class="border-b border-secondary-200 px-3 py-2 font-semibold dark:border-secondary-700"
                      >
                        Kelas
                      </th>
                      <th
                        scope="col"
                        class="border-b border-secondary-200 px-3 py-2 text-right font-semibold dark:border-secondary-700"
                      >
                        IPS
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-secondary-100 dark:divide-secondary-800">
                    <For
                      each={drill().students}
                      fallback={
                        <tr>
                          <td colspan="4" class="p-4 text-center text-secondary-400 italic">
                            Tidak ada mahasiswa pada rentang IPS ini.
                          </td>
                        </tr>
                      }
                    >
                      {(mhs) => (
                        <tr class="text-secondary-700 dark:text-secondary-200">
                          <td class="px-3 py-2 font-mono text-[11px]">{mhs.nim}</td>
                          <td class="px-3 py-2 font-semibold text-secondary-900 dark:text-white">{mhs.nama}</td>
                          <td class="px-3 py-2">{mhs.kelas}</td>
                          <td class="px-3 py-2 text-right font-bold">{mhs.ips.toFixed(2)}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Show>
      </Modal>
    </MainLayout>
  );
}
