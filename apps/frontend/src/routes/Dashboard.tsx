import { createResource, createSignal, For, Show } from 'solid-js';
import { BarChart, LineChart, PieChart, StatCard } from '../components/charts';
import { QuickMenuWidget } from '../components/dashboard/QuickMenuWidget';
import { MainLayout } from '../components/MainLayout';
import { DashboardPengumumanWidget } from '../components/pengumuman/DashboardPengumumanWidget';
import { LoginPengumumanModal } from '../components/pengumuman/LoginPengumumanModal';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { bimbinganController } from '../controllers/bimbinganController';
import { dosenController } from '../controllers/dosenController';
import { dosenPengajarController } from '../controllers/dosenPengajarController';
import { khsController, type TranskripSemesterSummary } from '../controllers/khsController';
import { krsController } from '../controllers/krsController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { presensiController } from '../controllers/presensiController';
import { prodiController } from '../controllers/prodiController';
import { tagihanController } from '../controllers/tagihanController';
import { computeWeightedAverage, isValidNumericValue, type WeightedEntry } from '../utils/grade-math';

// ─── Helpers ────────────────────────────────────────────────────────
function formatRupiah(num: number) {
  return `Rp ${num.toLocaleString('id-ID')}`;
}

// ─── Admin Dashboard Widgets ────────────────────────────────────────
function AdminWidgets() {
  const workspace = useWorkspace();

  const [prodis] = createResource(() => prodiController.getAll(undefined, 1, 1));
  const [dosens] = createResource(() => dosenController.getAll(undefined, 1, 1));
  const [mahasiswas] = createResource(() => mahasiswaController.getAll(undefined, 1, 1));
  const [pddiktiStats] = createResource(() => khsController.getPddiktiStats());

  const [tagihanData] = createResource(
    async () => {
      const res = await tagihanController.getAll('', undefined, 1, 1000);
      return res.data;
    },
    { initialValue: [] },
  );

  const [periodeAktif] = createResource(async () => {
    const res = await periodeAkademikController.getAll('', 1, 50);
    return res.data.find((p: { aktif: boolean }) => p.aktif);
  });

  const [pendingKrs] = createResource(
    () => periodeAktif()?.id,
    async (periodeId) => {
      if (!periodeId) return [];
      try {
        return await krsController.getPendingStudents(periodeId);
      } catch {
        return [];
      }
    },
  );

  const tagihanStats = () => {
    const items = tagihanData();
    const total = items.length;
    const lunas = items.filter((t) => t.status === 'lunas').length;
    const cicilan = items.filter((t) => t.status === 'cicilan').length;
    const belumBayar = items.filter((t) => t.status === 'belum_bayar').length;
    const totalNominal = items.reduce((s, t) => s + t.nominal, 0);
    const totalTerbayar = items.reduce((s, t) => s + (t.nominalTerbayar || 0), 0);
    return { total, lunas, cicilan, belumBayar, totalNominal, totalTerbayar };
  };

  return (
    <div class="flex flex-col gap-6">
      {/* Baris 1: Stat Cards */}
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          title="Program Studi"
          value={prodis.loading ? '...' : prodis()?.meta.total || 0}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
          }
          color="brand"
          href="/program-studi"
        />
        <StatCard
          title="Dosen Pengajar"
          value={dosens.loading ? '...' : dosens()?.meta.total || 0}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          }
          color="accent"
          href="/dosen"
        />
        <StatCard
          title="Mahasiswa"
          value={mahasiswas.loading ? '...' : mahasiswas()?.meta.total || 0}
          subtitle={`${tagihanStats().total > 0 ? `${tagihanStats().lunas} lunas` : ''}`}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14zm-4 6v-7.5l4-2.222"
              />
            </svg>
          }
          color="green"
          href="/mahasiswa"
        />
        <StatCard
          title="KRS Pending"
          value={pendingKrs.loading ? '...' : pendingKrs()?.length || 0}
          subtitle={periodeAktif() ? `Periode ${periodeAktif()?.nama}` : ''}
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
          color={(pendingKrs()?.length || 0) > 0 ? 'yellow' : 'green'}
          href="/krs"
        />
      </div>

      {/* Baris 2: Pengumuman, Tagihan, PDDIKTI Sync */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Kolom 1: Pengumuman Terbaru */}
        <DashboardPengumumanWidget />

        {/* Kolom 2: Tagihan Status */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl">
          <h3 class="text-base font-bold text-secondary-800 dark:text-white mb-3">Status Pembayaran Mahasiswa</h3>
          <Show
            when={tagihanStats().total > 0}
            fallback={
              <p class="text-caption text-secondary-400 dark:text-secondary-300 text-center py-8">
                Belum ada data tagihan
              </p>
            }
          >
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <PieChart
                labels={['Lunas', 'Cicilan', 'Belum Bayar']}
                data={[tagihanStats().lunas, tagihanStats().cicilan, tagihanStats().belumBayar]}
                height={200}
                donut
              />
              <div class="flex flex-col justify-center gap-3">
                <div class="flex justify-between text-caption">
                  <span class="text-secondary-500 dark:text-secondary-300">Total Tagihan</span>
                  <span class="font-bold text-secondary-800 dark:text-white">
                    {formatRupiah(tagihanStats().totalNominal)}
                  </span>
                </div>
                <div class="flex justify-between text-caption">
                  <span class="text-secondary-500 dark:text-secondary-300">Telah Terbayar</span>
                  <span class="font-bold text-green-600">{formatRupiah(tagihanStats().totalTerbayar)}</span>
                </div>
                <div class="flex justify-between text-caption">
                  <span class="text-secondary-500 dark:text-secondary-300">Sisa Tunggakan</span>
                  <span class="font-bold text-rose-600">
                    {formatRupiah(tagihanStats().totalNominal - tagihanStats().totalTerbayar)}
                  </span>
                </div>
                <div class="mt-2 text-center">
                  <a href="/keuangan" class="text-caption font-bold text-action hover:text-action underline">
                    Kelola Keuangan →
                  </a>
                </div>
              </div>
            </div>
          </Show>
        </div>

        {/* PDDIKTI Sync Status */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl">
          <h3 class="text-base font-bold text-secondary-800 dark:text-white mb-3">Sinkronisasi PDDIKTI</h3>
          <Show
            when={!pddiktiStats.loading && pddiktiStats()}
            fallback={<p class="text-caption text-secondary-400 dark:text-secondary-300 text-center py-8">Memuat...</p>}
          >
            <div class="space-y-3">
              <For each={Object.entries(pddiktiStats() || {})}>
                {([key, val]: [string, { total: number; unsynced: number }]) => (
                  <div class="flex items-center justify-between border-b border-secondary-100 dark:border-secondary-800 pb-2 last:border-0">
                    <span class="text-caption font-semibold text-secondary-600 dark:text-secondary-300 capitalize">
                      {key}
                    </span>
                    <div class="flex items-center gap-2">
                      <span class="text-caption text-secondary-400 dark:text-secondary-300">{val.total} total</span>
                      <span
                        class={`inline-flex items-center px-2 py-0.5 rounded-full text-fine font-bold ${
                          val.unsynced > 0
                            ? 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                            : 'bg-green-50 text-green-700 border border-green-200'
                        }`}
                      >
                        {val.unsynced > 0 ? `${val.unsynced} pending` : 'Tersync'}
                      </span>
                    </div>
                  </div>
                )}
              </For>
              <div class="pt-2 text-center">
                <a href="/pddikti" class="text-caption font-bold text-action hover:text-action underline">
                  Sinkronisasi Data →
                </a>
              </div>
            </div>
          </Show>
        </div>
      </div>

      {/* Periode Aktif Info */}
      <div class="bg-gradient-to-r from-brand-600 to-accent-700 text-white rounded-2xl p-5">
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <h3 class="text-base font-bold opacity-90">Periode Akademik Aktif</h3>
            <p class="text-2xl font-bold">{periodeAktif()?.nama || '-'}</p>
          </div>
          <a
            href="/periode-akademik"
            class="px-4 py-2 text-caption font-bold bg-white/20 hover:bg-white/30 rounded-xl transition-colors"
          >
            Kelola Periode
          </a>
        </div>
      </div>
    </div>
  );
}

// ─── Dosen Dashboard Widgets ────────────────────────────────────────
function DosenWidgets() {
  const auth = useAuth();
  const user = () => auth.user();
  const dosenEmail = () => user()?.email;

  const [dosenProfile] = createResource(dosenEmail, async (email) => {
    if (!email) return null;
    const res = await dosenController.getAll(email, 1, 1);
    return res.data[0] || null;
  });

  const [periodeAktif] = createResource(async () => {
    const res = await periodeAkademikController.getAll('', 1, 50);
    return res.data.find((p: { aktif: boolean }) => p.aktif);
  });

  const [kelasDiampu] = createResource(
    () => {
      const dosenId = dosenProfile()?.id;
      const periodeId = periodeAktif()?.id;
      // Source primitif stabil: objek literal baru setiap render akan memicu
      // refetch loop di Solid. Gabung jadi string bernilai unik per kombinasi.
      return dosenId || periodeId ? `${dosenId ?? ''}:${periodeId ?? ''}` : null;
    },
    async (key) => {
      if (!key) return { data: [], meta: { total: 0, page: 1, limit: 50, totalPages: 1 } };
      const [dosenIdRaw, periodeId] = key.split(':');
      const dosenId = dosenIdRaw ? Number(dosenIdRaw) : undefined;
      return await dosenPengajarController.getAll(undefined, dosenId, 1, 50, periodeId || undefined, false);
    },
  );

  const [bimbingans] = createResource(
    async () => {
      try {
        return await bimbinganController.getMonitoring();
      } catch {
        return [];
      }
    },
    { initialValue: [] },
  );

  const dosenBimbingan = () => {
    const data = bimbingans();
    if (!dosenProfile()) return [];
    return data.filter((b) => b.dosenPaId === dosenProfile()?.id);
  };

  return (
    <div class="flex flex-col gap-6">
      {/* Stat Cards */}
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Kelas Diampu"
          value={kelasDiampu.loading ? '...' : (kelasDiampu() as { meta?: { total: number } })?.meta?.total || 0}
          subtitle={periodeAktif()?.nama ? `Periode ${periodeAktif()?.nama}` : 'Semester ini'}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
              />
            </svg>
          }
          color="brand"
          href="/mata-kuliah-diampu"
        />
        <StatCard
          title="Mahasiswa Bimbingan"
          value={dosenBimbingan().length}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
              />
            </svg>
          }
          color="accent"
          href="/bimbingan"
        />
        <StatCard
          title="Total SKS Mengajar"
          value={
            kelasDiampu.loading
              ? '...'
              : (kelasDiampu()?.data?.reduce((s, k) => s + (Number(k.sksBebanMengajar) || 0), 0) ?? 0)
          }
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
              />
            </svg>
          }
          color="green"
        />
      </div>

      {/* Daftar Kelas Diampu */}
      <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl p-5">
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-4">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="text-base font-bold text-secondary-800 dark:text-white">Kelas Aktif Semester Ini</h3>
            <Show when={periodeAktif()}>
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-fine font-semibold bg-action-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800">
                {periodeAktif()?.nama}
              </span>
            </Show>
          </div>
          <div class="flex items-center gap-4 flex-wrap">
            <a
              href="/mata-kuliah-diampu"
              class="text-caption font-bold text-action dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 underline"
            >
              Eksplor MK &amp; RPS Lintas Periode →
            </a>
            <a
              href="/jurnal-presensi"
              class="text-caption font-bold text-action dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 underline"
            >
              Isi BAP &amp; Presensi →
            </a>
          </div>
        </div>
        <Show
          when={!kelasDiampu.loading}
          fallback={
            <div class="flex flex-col items-center justify-center py-10 text-secondary-400 dark:text-secondary-300">
              <svg
                class="animate-spin h-6 w-6 text-action mb-2"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              <p class="text-caption font-medium">Memuat data kelas aktif...</p>
            </div>
          }
        >
          <Show
            when={(kelasDiampu()?.data?.length || 0) > 0}
            fallback={
              <div class="flex flex-col items-center justify-center py-12 px-4 text-center bg-secondary-50/50 dark:bg-secondary-800/30 rounded-xl border border-dashed border-secondary-200 dark:border-secondary-700">
                <div class="w-14 h-14 rounded-2xl bg-action-50 dark:bg-brand-900/30 border border-brand-100 dark:border-brand-800 flex items-center justify-center mb-3 text-action dark:text-brand-400">
                  <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="1.75"
                      d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                    />
                  </svg>
                </div>
                <h4 class="text-base font-bold text-secondary-800 dark:text-white">Belum Ada Kelas yang Diampu</h4>
                <p class="text-caption text-secondary-500 dark:text-secondary-400 max-w-sm mt-1">
                  Belum ada kelas atau mata kuliah yang Anda ampu pada semester aktif ini (
                  {periodeAktif()?.nama || 'Semester Berjalan'}).
                </p>
              </div>
            }
          >
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <For each={kelasDiampu()?.data}>
                {(item) => (
                  <a
                    href={`/jurnal-presensi?kelas=${item.kelasKuliahId}`}
                    class="group relative border border-secondary-100 dark:border-secondary-800 rounded-xl p-4 hover:shadow-md hover:border-brand-300 dark:hover:border-brand-700 transition-all bg-secondary-50/40 dark:bg-secondary-800/40 hover:bg-white dark:hover:bg-secondary-800"
                  >
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center px-2 py-0.5 rounded text-fine font-bold bg-action-100/70 dark:bg-brand-900/50 text-brand-700 dark:text-brand-300 uppercase tracking-wider">
                        {item.kelasKuliah?.namaKelas}
                      </span>
                      <span class="text-fine font-medium text-secondary-400 dark:text-secondary-500">
                        {item.sksBebanMengajar || item.kelasKuliah?.mataKuliah?.sksTotal || 0} SKS
                      </span>
                    </div>
                    <div class="text-base font-bold text-secondary-800 dark:text-white mt-2 group-hover:text-action dark:group-hover:text-brand-400 transition-colors line-clamp-1">
                      {item.kelasKuliah?.mataKuliah?.nama || 'Mata Kuliah'}
                    </div>
                    <div class="text-fine text-secondary-500 dark:text-secondary-400 mt-1 flex items-center gap-2">
                      <span class="font-mono">{item.kelasKuliah?.mataKuliah?.kode}</span>
                    </div>
                    <span class="mt-2.5 inline-flex items-center gap-1 text-fine font-bold text-action dark:text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      Buka BAP →
                    </span>
                  </a>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>

      {/* Mahasiswa Bimbingan */}
      <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl p-5">
        <div class="flex justify-between items-center mb-4">
          <h3 class="text-base font-bold text-secondary-800 dark:text-white">
            Mahasiswa Bimbingan Akademik
            <span class="ml-2 text-fine font-normal text-secondary-400 dark:text-secondary-300">
              ({dosenBimbingan().length} mahasiswa)
            </span>
          </h3>
        </div>
        <Show
          when={dosenBimbingan().length > 0}
          fallback={
            <p class="text-caption text-secondary-400 dark:text-secondary-300 text-center py-6">
              Belum ada mahasiswa bimbingan
            </p>
          }
        >
          <div class="overflow-x-auto">
            <table class="w-full text-left text-caption">
              <thead>
                <tr class="border-b border-secondary-100 dark:border-secondary-800">
                  <th class="pb-2 font-semibold text-secondary-400 dark:text-secondary-300">NIM</th>
                  <th class="pb-2 font-semibold text-secondary-400 dark:text-secondary-300">Nama</th>
                  <th class="pb-2 font-semibold text-secondary-400 dark:text-secondary-300">Status</th>
                  <th class="pb-2 font-semibold text-secondary-400 dark:text-secondary-300">Bimbingan</th>
                  <th class="pb-2 font-semibold text-secondary-400 dark:text-secondary-300">Aksi</th>
                </tr>
              </thead>
              <tbody>
                <For each={dosenBimbingan()}>
                  {(m) => (
                    <tr class="border-b border-secondary-50 dark:border-secondary-800/50 hover:bg-secondary-50/50 dark:hover:bg-secondary-800/30">
                      <td class="py-3 font-mono text-secondary-600">{m.nim}</td>
                      <td class="py-3 font-semibold text-secondary-800 dark:text-white">{m.nama}</td>
                      <td class="py-3">
                        <span class="inline-flex px-2 py-0.5 rounded-full text-fine font-bold bg-green-50 text-green-700 border border-green-200">
                          Aktif
                        </span>
                      </td>
                      <td class="py-3 text-secondary-500 dark:text-secondary-300">
                        {m.bimbinganId ? `${m.totalSesi || 0} sesi` : 'Belum ada'}
                      </td>
                      <td class="py-3">
                        <a href={`/bimbingan?mhs=${m.id}`} class="text-action hover:text-action font-bold text-fine">
                          Detail →
                        </a>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </div>
    </div>
  );
}

// ─── Mahasiswa Dashboard Widgets ────────────────────────────────────
function MahasiswaWidgets() {
  const auth = useAuth();
  const user = () => auth.user();
  const userEmail = () => user()?.email;

  const [mhsProfile] = createResource(userEmail, async (email) => {
    if (!email) return null;
    const res = await mahasiswaController.getAll(email, 1, 1);
    return res.data[0] || null;
  });

  const mhsId = () => mhsProfile()?.id;
  const nim = () => mhsProfile()?.nim;

  const [akademikSummary] = createResource(mhsId, async (id) => {
    if (!id) return null;
    try {
      return await bimbinganController.getAkademikSummary(id);
    } catch {
      return null;
    }
  });

  const sisaKompensasiMhs = () => Math.max(0, akademikSummary()?.sisaKompensasi || 0);

  const [transkrip] = createResource(mhsId, async (id) => {
    if (!id) return null;
    try {
      return await khsController.getTranskrip(id);
    } catch {
      return null;
    }
  });

  const [tagihanMhs] = createResource(nim, async (n) => {
    if (!n) return { data: [] };
    const res = await tagihanController.getAll(n, undefined, 1, 10);
    return res;
  });

  const [presensiSaya] = createResource(mhsId, async (id) => {
    if (!id) return [];
    try {
      return await presensiController.getMahasiswaPresensi();
    } catch {
      return [];
    }
  });

  const unknownCount = () => (presensiSaya() || []).filter((p) => p.status === 'unknown').length;

  const riwayatSemester = (): TranskripSemesterSummary[] => {
    const t = transkrip();
    if (!t) return [];
    if (t.riwayatSemester && t.riwayatSemester.length > 0) {
      return t.riwayatSemester;
    }
    // Fallback: agregasi dari transkripList bila properti riwayatSemester belum tersedia
    if (!t.transkripList || t.transkripList.length === 0) return [];
    const grouped = new Map<string, typeof t.transkripList>();
    for (const item of t.transkripList) {
      if (!grouped.has(item.periodeId)) {
        grouped.set(item.periodeId, []);
      }
      grouped.get(item.periodeId)!.push(item);
    }
    const sortedPIds = Array.from(grouped.keys()).sort();
    let cumSks = 0;
    const cumEntries: WeightedEntry[] = [];
    const result: TranskripSemesterSummary[] = [];

    for (const pId of sortedPIds) {
      const items = grouped.get(pId) || [];
      let semSks = 0;
      const semEntries: WeightedEntry[] = [];
      let semNum: number | null = null;
      for (const item of items) {
        if (item.semester && !semNum) semNum = item.semester;
        if (item.useInGpa === false) continue;
        const sks = item.mataKuliah?.sksTotal || 0;
        if (isValidNumericValue(item.nilaiIndeks)) {
          semSks += sks;
          semEntries.push({ value: item.nilaiIndeks, weight: sks });
          cumSks += sks;
          cumEntries.push({ value: item.nilaiIndeks, weight: sks });
        }
      }
      const ips = semSks > 0 ? computeWeightedAverage(semEntries, semSks, 2) : 0;
      const ipk = cumSks > 0 ? computeWeightedAverage(cumEntries, cumSks, 2) : 0;
      result.push({
        periodeId: pId,
        namaPeriode: pId,
        semester: semNum,
        sksSemester: semSks,
        ips,
        sksKumulatif: cumSks,
        ipk,
      });
    }
    return result;
  };

  const ipTrendData = () => {
    const list = riwayatSemester();
    if (!list || list.length === 0) {
      return {
        labels: [],
        ips: [],
        ipk: [],
        trendline: [],
        trendDirection: 'none' as const,
        slope: 0,
      };
    }

    const labels = list.map((item) => (item.semester ? `Smt ${item.semester}` : item.namaPeriode || item.periodeId));
    const ips = list.map((item) => item.ips);
    const ipk = list.map((item) => item.ipk);

    // Regresi linier untuk tren IP Semester
    const n = ips.length;
    let trendline: number[] = [];
    let slope = 0;

    if (n === 1) {
      trendline = [ips[0]];
    } else {
      let sumX = 0;
      let sumY = 0;
      let sumXY = 0;
      let sumX2 = 0;
      for (let i = 0; i < n; i++) {
        const x = i + 1;
        const y = ips[i];
        sumX += x;
        sumY += y;
        sumXY += x * y;
        sumX2 += x * x;
      }
      const denom = n * sumX2 - sumX * sumX;
      slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
      const intercept = (sumY - slope * sumX) / n;

      trendline = ips.map((_, i) => {
        const val = slope * (i + 1) + intercept;
        return Math.max(0, Math.min(4, parseFloat(val.toFixed(2))));
      });
    }

    const trendDirection = slope > 0.02 ? ('up' as const) : slope < -0.02 ? ('down' as const) : ('stable' as const);

    return {
      labels,
      ips,
      ipk,
      trendline,
      trendDirection,
      slope: parseFloat(slope.toFixed(2)),
    };
  };

  const currentTagihan = () => tagihanMhs()?.data?.[0] || null;

  return (
    <div class="flex flex-col gap-6">
      {/* Row 1: Stat Cards */}
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          title="IPK"
          value={
            akademikSummary.loading
              ? '...'
              : akademikSummary()?.ipk != null
                ? Number(akademikSummary()?.ipk).toFixed(2)
                : '...'
          }
          subtitle="Kumulatif"
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
              />
            </svg>
          }
          color="brand"
          href="/khs"
        />
        <StatCard
          title="IP Semester Lalu"
          value={
            akademikSummary.loading
              ? '...'
              : akademikSummary()?.ipsSemesterLalu != null
                ? Number(akademikSummary()?.ipsSemesterLalu).toFixed(2)
                : '...'
          }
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
          color="accent"
        />
        <StatCard
          title="Total SKS"
          value={transkrip()?.totalSksLulus ?? transkrip()?.summary?.totalSks ?? (transkrip.loading ? '...' : 0)}
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
              />
            </svg>
          }
          color="green"
        />
        <StatCard
          title="Kompensasi"
          value={akademikSummary.loading ? '...' : `${sisaKompensasiMhs()} Menit`}
          color={sisaKompensasiMhs() > 0 ? 'rose' : 'green'}
          href="/kompensasi-saya"
          icon={
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          }
        />
      </div>

      {/* Row 2: Pengumuman + IP Trend + Tagihan (3 Kolom) */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Kolom 1: Pengumuman Terbaru */}
        <DashboardPengumumanWidget />

        {/* Kolom 2: IP Trend Chart */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl flex flex-col justify-between">
          <div class="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <div>
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">Tren IP Semester & IPK</h3>
              <p class="text-xs text-secondary-500 dark:text-secondary-400">
                Perkembangan performa akademik per semester
              </p>
            </div>
            <Show when={ipTrendData().labels.length > 1}>
              <span
                class={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                  ipTrendData().trendDirection === 'up'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    : ipTrendData().trendDirection === 'down'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800'
                }`}
              >
                {ipTrendData().trendDirection === 'up' && '↗ Tren Meningkat'}
                {ipTrendData().trendDirection === 'down' && '↘ Tren Menurun'}
                {ipTrendData().trendDirection === 'stable' && '→ Tren Stabil'}
                <span class="text-[10px] opacity-75">
                  ({ipTrendData().slope >= 0 ? `+${ipTrendData().slope}` : ipTrendData().slope}/smt)
                </span>
              </span>
            </Show>
          </div>
          <Show
            when={ipTrendData().labels.length > 0}
            fallback={
              <div class="text-center py-10">
                <div class="inline-flex p-3 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-400 mb-2">
                  <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                    />
                  </svg>
                </div>
                <p class="text-sm font-medium text-secondary-600 dark:text-secondary-300">
                  Belum ada data nilai semester
                </p>
                <p class="text-xs text-secondary-400 dark:text-secondary-400 mt-0.5">
                  Nilai akan tampil setelah kelas kuliah difinalisasi dosen dan disetujui.
                </p>
              </div>
            }
          >
            <LineChart
              labels={ipTrendData().labels}
              datasets={[
                {
                  label: 'IP Semester (IPS)',
                  data: ipTrendData().ips,
                  borderColor: '#0066cc',
                  backgroundColor: 'rgba(0, 102, 204, 0.08)',
                  fill: true,
                  tension: 0.3,
                  pointRadius: 4,
                  pointHoverRadius: 6,
                },
                {
                  label: 'IPK Kumulatif',
                  data: ipTrendData().ipk,
                  borderColor: '#10b981',
                  backgroundColor: 'transparent',
                  fill: false,
                  tension: 0.3,
                  pointRadius: 4,
                  pointHoverRadius: 6,
                },
                {
                  label: 'Garis Tren',
                  data: ipTrendData().trendline,
                  borderColor: '#f59e0b',
                  backgroundColor: 'transparent',
                  fill: false,
                  borderDash: [5, 5],
                  tension: 0,
                  pointRadius: 0,
                  pointHoverRadius: 4,
                },
              ]}
              height={220}
              minY={0}
              maxY={4.0}
              stepSizeY={0.5}
              yLabel="Indeks Prestasi"
            />
          </Show>
        </div>

        {/* Tagihan Info */}
        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl">
          <h3 class="text-base font-bold text-secondary-800 dark:text-white mb-3">Status Tagihan</h3>
          <Show
            when={currentTagihan()}
            fallback={
              <div class="text-center py-8">
                <p class="text-caption text-secondary-400 dark:text-secondary-300">Tidak ada tagihan aktif</p>
                <a
                  href="/keuangan"
                  class="text-caption font-bold text-action hover:text-action underline mt-2 inline-block"
                >
                  Lihat Riwayat →
                </a>
              </div>
            }
          >
            <div class="space-y-4">
              <div class="flex items-center justify-between text-caption">
                <span class="text-secondary-500 dark:text-secondary-300">Nominal Tagihan</span>
                <span class="font-bold text-secondary-800 dark:text-white">
                  {formatRupiah(currentTagihan()?.nominal || 0)}
                </span>
              </div>
              <div class="flex items-center justify-between text-caption">
                <span class="text-secondary-500 dark:text-secondary-300">Terbayar</span>
                <span class="font-bold text-green-600">{formatRupiah(currentTagihan()?.nominalTerbayar || 0)}</span>
              </div>
              <div class="flex items-center justify-between text-caption">
                <span class="text-secondary-500 dark:text-secondary-300">Sisa</span>
                <span class="font-bold text-rose-600">
                  {formatRupiah((currentTagihan()?.nominal || 0) - (currentTagihan()?.nominalTerbayar || 0))}
                </span>
              </div>
              <div class="bg-secondary-50 dark:bg-secondary-800 rounded-xl h-2 overflow-hidden">
                <div
                  class="h-full rounded-xl transition-all duration-500"
                  classList={{
                    'bg-green-500': currentTagihan()?.status === 'lunas',
                    'bg-yellow-500': currentTagihan()?.status === 'cicilan',
                    'bg-rose-500': currentTagihan()?.status === 'belum_bayar',
                  }}
                  style={{
                    width: `${Math.min(100, ((currentTagihan()?.nominalTerbayar || 0) / (currentTagihan()?.nominal || 1)) * 100)}%`,
                  }}
                />
              </div>
              <div class="text-center">
                <span
                  class={`inline-flex items-center px-2.5 py-0.5 rounded-full text-caption font-semibold ${
                    currentTagihan()?.status === 'lunas'
                      ? 'bg-green-50 text-green-700 border border-green-200'
                      : currentTagihan()?.status === 'cicilan'
                        ? 'bg-action-50 text-action border border-brand-200'
                        : 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                  }`}
                >
                  {currentTagihan()?.status === 'lunas'
                    ? 'Lunas'
                    : currentTagihan()?.status === 'cicilan'
                      ? 'Cicilan'
                      : 'Belum Bayar'}
                </span>
              </div>
            </div>
          </Show>
        </div>
      </div>

      {/* Poin Pelanggaran Info */}
      <div class="bg-gradient-to-r from-rose-500 to-rose-600 text-white rounded-2xl p-5">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold opacity-90">Poin Pelanggaran</h3>
            <p class="text-2xl font-bold">{akademikSummary()?.poinPelanggaran || 0}</p>
          </div>
          <a
            href="/pelanggaran"
            class="px-4 py-2 text-caption font-bold bg-white/20 hover:bg-white/30 rounded-xl transition-colors"
          >
            Lihat Detail
          </a>
        </div>
      </div>

      {/* Perlu Bukti Surat - Shortcut ke Presensi Saya */}
      <Show when={unknownCount() > 0}>
        <a
          href="/presensi-saya"
          class="flex items-center justify-between gap-4 bg-gradient-to-r from-orange-500 to-amber-600 text-white rounded-2xl p-5 hover:opacity-90 transition-opacity"
        >
          <div class="flex items-center gap-4">
            <div class="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
              <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <div>
              <h3 class="text-base font-bold opacity-90">Presensi Butuh Bukti / Surat</h3>
              <p class="text-2xl font-bold">{unknownCount()} pertemuan</p>
              <p class="text-caption opacity-80">Unggah surat sakit/izin agar diverifikasi Admin</p>
            </div>
          </div>
          <span class="px-4 py-2 text-caption font-bold bg-white/20 hover:bg-white/30 rounded-xl shrink-0">
            Kelola →
          </span>
        </a>
      </Show>
    </div>
  );
}

// ─── Main Dashboard ─────────────────────────────────────────────────
export default function Dashboard() {
  const auth = useAuth();
  const user = () => auth.user();
  const role = () => user()?.role;

  return (
    <MainLayout>
      <LoginPengumumanModal />
      <div class="flex flex-col gap-8 text-secondary-800 dark:text-white transition-colors duration-200">
        {/* Welcome Section */}
        <div class="bg-gradient-to-r from-brand-600 to-accent-700 text-white rounded-2xl p-8 shadow-lg relative overflow-hidden">
          <div class="absolute -right-16 -top-16 w-48 h-48 bg-white/10 rounded-full blur-2xl" />
          <div class="relative z-10 flex flex-col gap-2">
            <h1 class="page-title">Selamat Datang, {user()?.nama || user()?.email}!</h1>
            <p class="text-brand-100 max-w-xl">
              Anda masuk sebagai <strong class="uppercase text-white">{role()}</strong> di SIMAK Vokasi Politeknik
              Sorowako.
            </p>
          </div>
        </div>

        {/* Panel Akses Cepat */}
        <QuickMenuWidget />

        {/* Pengumuman Terbaru Widget untuk role non-admin & non-mahasiswa (admin dan mahasiswa sudah memiliki penempatan di dalam widget masing-masing) */}
        <Show when={!auth.hasRole(['admin', 'super_admin', 'mahasiswa'])}>
          <DashboardPengumumanWidget />
        </Show>

        {/* Role-based Dashboard Content */}
        <Show when={auth.hasRole(['admin', 'super_admin'])}>
          <AdminWidgets />
        </Show>
        <Show when={!auth.hasRole(['admin', 'super_admin']) && auth.hasRole(['dosen', 'instruktur', 'kaprodi'])}>
          <DosenWidgets />
        </Show>
        <Show when={auth.hasRole(['mahasiswa'])}>
          <MahasiswaWidgets />
        </Show>

        {/* Other roles */}
        <Show when={auth.hasRole(['prodi', 'keuangan', 'plp'])}>
          <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl p-6">
            <p class="text-base text-secondary-500 dark:text-secondary-300">
              Dashboard khusus untuk role <strong>{role()}</strong> sedang dalam pengembangan. Silakan gunakan menu
              navigasi di sebelah kiri.
            </p>
          </div>
        </Show>
      </div>
    </MainLayout>
  );
}
