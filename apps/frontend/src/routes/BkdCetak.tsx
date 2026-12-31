import { useSearchParams } from '@solidjs/router';
import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { useAuth } from '../contexts/AuthContext';
import {
  type BkdRekap,
  type BkdRekapMahasiswaPraktikumRow,
  type BkdRiwayatPraktikumRow,
  bkdController,
} from '../controllers/bkdController';
import { systemController } from '../controllers/systemController';
import {
  filterKelasBerBap,
  filterKelasBerpresensi,
  filterRombelBerBap,
  filterRombelBerpresensi,
} from '../utils/bkd-bulk-print';
import { hitungRekapPerTanggal, hitungRincianSesi } from '../utils/bkd-helpers';

const PRESENSI_LABEL: {
  key: keyof { hadir: number; sakit: number; izin: number; alpa: number };
  label: string;
}[] = [
  { key: 'hadir', label: 'H' },
  { key: 'sakit', label: 'S' },
  { key: 'izin', label: 'I' },
  { key: 'alpa', label: 'A' },
];

export default function BkdCetak() {
  const auth = useAuth();
  const isDosenRole = () =>
    auth.hasRole(['dosen', 'instruktur']) && !auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  const [searchParams] = useSearchParams();
  const [hasPrinted, setHasPrinted] = createSignal(false);
  // Kop surat global — untuk popup print string & print-area JSX.
  const [kop] = createResource(() => systemController.getKop().catch(() => null));

  const [rekap] = createResource(
    () => {
      const dosenId = Number(searchParams.dosenId);
      const periodeId = searchParams.periodeId || '';
      // Dosen memakai dosenId=0 (placeholder); backend memaksa self via email.
      if ((!dosenId && !isDosenRole()) || !periodeId) return null;
      return { dosenId, periodeId };
    },
    async (target): Promise<BkdRekap | null> => {
      if (!target) return null;
      try {
        const res = await bkdController.getRekap(target.dosenId, target.periodeId);
        return res.data;
      } catch {
        return null;
      }
    },
  );

  const hideZero = () => searchParams.hideZero === '1';

  // Status TTE BKD (dosen pengampu -> kaprodi/prodi).
  const [signature] = createResource(
    () => {
      const dosenId = Number(searchParams.dosenId);
      const periodeId = searchParams.periodeId || '';
      if ((!dosenId && !isDosenRole()) || !periodeId) return null;
      return { dosenId, periodeId };
    },
    async (target) => {
      if (!target) return null;
      try {
        return (await bkdController.getSignature(target.dosenId, target.periodeId)).data;
      } catch {
        return null;
      }
    },
  );

  createEffect(() => {
    if (rekap() && !hasPrinted()) {
      setHasPrinted(true);
      setTimeout(() => window.print(), 300);
    }
  });

  const bimbingan = () => rekap()?.bimbingan || [];

  const rekapBimbingan = () => hitungRekapPerTanggal(bimbingan());

  const rincianBimbingan = () => hitungRincianSesi(bimbingan());

  const rowsPraktikum = () => rekap()?.mengajarPraktikum || [];
  const rekapPresensiPraktikum = () => rekap()?.rekapPresensiPraktikum || [];

  const visibleMengajar = () => {
    const list = rekap()?.mengajar || [];
    return hideZero() ? list.filter((r) => !(r.jumlahPertemuan === 0 && r.totalMenit === 0)) : list;
  };
  const visibleRowsPraktikum = () => {
    const list = rowsPraktikum();
    return hideZero() ? list.filter((r) => !(r.jumlahPertemuan === 0 && r.totalMenit === 0)) : list;
  };
  const visibleRekapMhsPraktikum = () => {
    const list = rekapMhsPraktikum();
    return hideZero() ? list.filter((m) => m.hadir + m.sakit + m.izin + m.alpa + m.telat > 0) : list;
  };

  const riwayatPraktikum = () => {
    const list: BkdRiwayatPraktikumRow[] = [];
    for (const m of rowsPraktikum()) {
      for (const p of m.pertemuan) {
        list.push({
          namaGroup: m.namaGroup,
          namaKelas: m.namaKelas,
          kode: m.mataKuliah.kode,
          namaMk: m.mataKuliah.nama,
          sesiKe: p.sesiKe,
          tanggal: p.tanggal,
          materi: p.materi,
          durasiMenit: p.durasiMenit,
          presensiRingkasan: p.presensiRingkasan,
        });
      }
    }
    return list.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  };

  const rekapMhsPraktikum = () => {
    const list: BkdRekapMahasiswaPraktikumRow[] = [];
    for (const r of rekapPresensiPraktikum()) {
      for (const m of r.mahasiswa) {
        list.push({
          namaGroup: r.namaGroup,
          namaKelas: r.namaKelas,
          kode: r.mataKuliah.kode,
          namaMk: r.mataKuliah.nama,
          nim: m.nim,
          nama: m.nama,
          hadir: m.hadir,
          sakit: m.sakit,
          izin: m.izin,
          alpa: m.alpa,
          telat: m.telat,
          totalKehadiran: m.totalKehadiran,
          persentaseHadir: m.persentaseHadir,
        });
      }
    }
    return list;
  };

  const openBulkPrint = (jenis: 'bap' | 'presensi' | 'bap-praktikum' | 'presensi-praktikum') => {
    const params = new URLSearchParams({
      dosenId: searchParams.dosenId || '',
      periodeId: searchParams.periodeId || '',
      jenis,
    });
    window.open(`/bkd/bulk/cetak?${params.toString()}`, '_blank');
  };

  const openBapBulkPrintWindow = () => {
    if (!rekap()) {
      window.alert('Data BKD belum termuat.');
      return;
    }
    if (filterKelasBerBap(rekap()!.mengajar).length === 0) {
      window.alert('Tidak ada sesi BAP untuk dicetak.');
      return;
    }
    openBulkPrint('bap');
  };

  const openPresensiBulkPrintWindow = () => {
    if (!rekap()) return;
    if (filterKelasBerpresensi(rekap()!.rekapPresensi || []).length === 0) {
      window.alert('Tidak ada data presensi untuk dicetak.');
      return;
    }
    openBulkPrint('presensi');
  };

  const openBapPraktikumBulkPrintWindow = () => {
    if (!rekap()) {
      window.alert('Data BKD belum termuat.');
      return;
    }
    if (filterRombelBerBap(rekap()!.mengajarPraktikum || []).length === 0) {
      window.alert('Tidak ada sesi BAP praktikum untuk dicetak.');
      return;
    }
    openBulkPrint('bap-praktikum');
  };

  const openPresensiPraktikumBulkPrintWindow = () => {
    if (!rekap()) return;
    if (filterRombelBerpresensi(rekap()!.rekapPresensiPraktikum || []).length === 0) {
      window.alert('Tidak ada data presensi praktikum untuk dicetak.');
      return;
    }
    openBulkPrint('presensi-praktikum');
  };

  return (
    <div class="min-h-screen bg-white p-8 text-secondary-800">
      <div class="mb-4 flex justify-end gap-2 print:hidden">
        <button
          type="button"
          onClick={openBapBulkPrintWindow}
          class="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-action border border-brand-300 transition-all hover:bg-action-50 active:scale-95"
        >
          🗂️ Cetak BAP (Semua Sesi)
        </button>
        <button
          type="button"
          onClick={openPresensiBulkPrintWindow}
          class="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-action border border-brand-300 transition-all hover:bg-action-50 active:scale-95"
        >
          📊 Cetak Rekap Presensi
        </button>
        <button
          type="button"
          onClick={openBapPraktikumBulkPrintWindow}
          class="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-action border border-brand-300 transition-all hover:bg-action-50 active:scale-95"
        >
          🧪 Cetak BAP Praktikum (Semua Rombel)
        </button>
        <button
          type="button"
          onClick={openPresensiPraktikumBulkPrintWindow}
          class="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-action border border-brand-300 transition-all hover:bg-action-50 active:scale-95"
        >
          📊 Cetak Rekap Presensi Praktikum
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          class="rounded-full bg-action px-5 py-2.5 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95"
        >
          🖨️ Cetak Sekarang
        </button>
      </div>

      <Show
        when={!rekap.loading}
        fallback={
          <div class="flex items-center justify-center py-24 text-secondary-400">
            <div class="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-action border-t-transparent" />
            <span class="text-sm">Menyiapkan data cetak...</span>
          </div>
        }
      >
        <Show
          when={rekap()}
          fallback={
            <div class="rounded-2xl border border-secondary-100 p-10 text-center text-secondary-500">
              Data BKD tidak dapat dimuat. Pastikan parameter dosen &amp; periode valid dan Anda memiliki akses.
            </div>
          }
        >
          {(data) => (
            <div id="print-area-bkd" class="text-secondary-800">
              {/* Kop surat global — judul BKD & periode di bawah garis kop */}
              <KopSurat kop={kop() ?? KOPI_FALLBACK} />
              <div class="mt-3 text-center">
                <h3 class="text-base font-bold uppercase tracking-widest text-secondary-600">
                  Laporan Beban Kerja Dosen (BKD)
                </h3>
                <p class="text-xs text-secondary-500">Periode Akademik: {data().periode.nama || '-'}</p>
              </div>

              <div class="mt-4 grid grid-cols-2 gap-4 text-xs text-secondary-700">
                <div>
                  <p>
                    Nama Dosen: <span class="font-bold text-secondary-900">{data().dosen.nama || '-'}</span>
                  </p>
                  <p>
                    NIP: <span class="font-bold">{data().dosen.nip || '-'}</span>
                  </p>
                </div>
                <div class="text-right">
                  <p>
                    NUPTK: <span class="font-bold">{data().dosen.nuptk || data().dosen.nidn || '-'}</span>
                  </p>
                  <p>
                    Program Studi: <span class="font-bold">{data().dosen.prodi || '-'}</span>
                  </p>
                </div>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  A. Rekapitulasi Mengajar
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Kode MK</th>
                      <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                      <th class="border-r border-secondary-200 p-2">Kelas</th>
                      <th class="border-r border-secondary-200 p-2 text-center">SKS Teori</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Pertemuan</th>
                      <th class="p-2 text-center">Total Menit</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={visibleMengajar()}>
                      {(r) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2">{r.mataKuliah.kode}</td>
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">
                            {r.mataKuliah.nama}
                          </td>
                          <td class="border-r border-secondary-200 p-2">{r.namaKelas}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{r.mataKuliah.sks}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{r.jumlahPertemuan}</td>
                          <td class="p-2 text-center">{r.totalMenit}</td>
                        </tr>
                      )}
                    </For>
                    <Show when={visibleMengajar().length === 0}>
                      <tr>
                        <td colspan="6" class="p-4 text-center text-secondary-400">
                          Tidak ada kelas yang diampu pada periode ini.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                  <tfoot>
                    <tr class="font-bold text-secondary-800">
                      <td colspan="3" class="border-r border-secondary-200 p-2 text-right">
                        Total
                      </td>
                      <td class="border-r border-secondary-200 p-2 text-center">{data().ringkasan.totalSks}</td>
                      <td class="border-r border-secondary-200 p-2 text-center">{data().ringkasan.totalPertemuan}</td>
                      <td class="p-2 text-center">{data().ringkasan.totalMenit}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  B. Rekap Presensi per Kelas
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                      <th class="border-r border-secondary-200 p-2">Kelas</th>
                      <th class="border-r border-secondary-200 p-2 text-center">H</th>
                      <th class="border-r border-secondary-200 p-2 text-center">S</th>
                      <th class="border-r border-secondary-200 p-2 text-center">I</th>
                      <th class="border-r border-secondary-200 p-2 text-center">A</th>
                      <th class="p-2 text-center">% Hadir</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={visibleMengajar()}>
                      {(r) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">
                            {r.mataKuliah.nama}
                          </td>
                          <td class="border-r border-secondary-200 p-2">{r.namaKelas}</td>
                          <For each={PRESENSI_LABEL}>
                            {(st) => (
                              <td class="border-r border-secondary-200 p-2 text-center">{r.presensi[st.key]}</td>
                            )}
                          </For>
                          <td class="p-2 text-center">{r.presensi.persen}%</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              <p class="mt-3 text-xs font-semibold text-secondary-700">
                SKS Diampu:{' '}
                {data().ringkasan.sksDiampu?.total ?? data().ringkasan.grandSks ?? data().ringkasan.totalSks} SKS (
                {data().ringkasan.sksDiampu?.jumlahMkUnik ?? 0} MK · Teori{' '}
                {data().ringkasan.sksDiampu?.teori ?? data().ringkasan.totalSksTeori ?? data().ringkasan.totalSks} ·
                Prak {data().ringkasan.sksDiampu?.praktikum ?? data().ringkasan.totalSksPraktikum ?? 0})
              </p>
              <p class="mt-1 text-xs font-semibold text-secondary-700">
                Grand Total (Teori + Praktikum): {data().ringkasan.grandPertemuan ?? data().ringkasan.totalPertemuan}{' '}
                pertemuan / {data().ringkasan.grandMenit ?? data().ringkasan.totalMenit} menit
              </p>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  C1. Rekap Mengajar Praktikum &amp; Presensi
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                      <th class="border-r border-secondary-200 p-2">Kelas</th>
                      <th class="border-r border-secondary-200 p-2">Group</th>
                      <th class="border-r border-secondary-200 p-2 text-center">SKS Prak</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Pertemuan</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Menit</th>
                      <th class="border-r border-secondary-200 p-2 text-center">H</th>
                      <th class="border-r border-secondary-200 p-2 text-center">S</th>
                      <th class="border-r border-secondary-200 p-2 text-center">I</th>
                      <th class="border-r border-secondary-200 p-2 text-center">A</th>
                      <th class="p-2 text-center">% Hadir</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={visibleRowsPraktikum()}>
                      {(r) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">
                            {r.mataKuliah.nama}
                          </td>
                          <td class="border-r border-secondary-200 p-2">{r.namaKelas}</td>
                          <td class="border-r border-secondary-200 p-2">
                            {r.namaGroup}
                            <Show when={r.distribusi}>
                              <span class="block text-[10px] text-secondary-500">Kredit: Dosen Pengampu</span>
                            </Show>
                          </td>
                          <td class="border-r border-secondary-200 p-2 text-center">
                            {r.mataKuliah.sksPraktek ?? '-'}
                          </td>
                          <td class="border-r border-secondary-200 p-2 text-center">{r.jumlahPertemuan}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{r.totalMenit}</td>
                          <For each={PRESENSI_LABEL}>
                            {(st) => (
                              <td class="border-r border-secondary-200 p-2 text-center">{r.presensi[st.key]}</td>
                            )}
                          </For>
                          <td class="p-2 text-center">{r.presensi.persen}%</td>
                        </tr>
                      )}
                    </For>
                    <Show when={visibleRowsPraktikum().length === 0}>
                      <tr>
                        <td colspan="11" class="p-4 text-center text-secondary-400">
                          Tidak ada data praktikum pada periode ini.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
                <p class="mt-2 text-xs text-secondary-500">
                  Catatan: Sesi praktikum yang dihitung adalah sesi yang diampu dosen ini, baik sebagai instruktur
                  rombel maupun pengisi BAP praktikum.
                </p>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  C2. Riwayat Pertemuan Praktikum
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                      <th class="border-r border-secondary-200 p-2">Group</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Sesi</th>
                      <th class="border-r border-secondary-200 p-2">Tanggal</th>
                      <th class="border-r border-secondary-200 p-2">Materi</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Durasi</th>
                      <th class="border-r border-secondary-200 p-2 text-center">H</th>
                      <th class="border-r border-secondary-200 p-2 text-center">S</th>
                      <th class="border-r border-secondary-200 p-2 text-center">I</th>
                      <th class="border-r border-secondary-200 p-2 text-center">A</th>
                      <th class="p-2 text-center">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={riwayatPraktikum()}>
                      {(p) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{p.namaMk}</td>
                          <td class="border-r border-secondary-200 p-2">{p.namaGroup}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.sesiKe}</td>
                          <td class="border-r border-secondary-200 p-2">{p.tanggal}</td>
                          <td class="border-r border-secondary-200 p-2">{p.materi}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.durasiMenit}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.presensiRingkasan.hadir}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.presensiRingkasan.sakit}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.presensiRingkasan.izin}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{p.presensiRingkasan.alpa}</td>
                          <td class="p-2 text-center">{p.presensiRingkasan.total}</td>
                        </tr>
                      )}
                    </For>
                    <Show when={riwayatPraktikum().length === 0}>
                      <tr>
                        <td colspan="11" class="p-4 text-center text-secondary-400">
                          Tidak ada riwayat pertemuan praktikum.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  C3. Rekap Presensi Praktikum per Mahasiswa
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                      <th class="border-r border-secondary-200 p-2">Group</th>
                      <th class="border-r border-secondary-200 p-2">NIM</th>
                      <th class="border-r border-secondary-200 p-2">Nama</th>
                      <th class="border-r border-secondary-200 p-2 text-center">H</th>
                      <th class="border-r border-secondary-200 p-2 text-center">S</th>
                      <th class="border-r border-secondary-200 p-2 text-center">I</th>
                      <th class="border-r border-secondary-200 p-2 text-center">A</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Total Hadir</th>
                      <th class="p-2 text-center">% Hadir</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={visibleRekapMhsPraktikum()}>
                      {(m) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{m.namaMk}</td>
                          <td class="border-r border-secondary-200 p-2">{m.namaGroup}</td>
                          <td class="border-r border-secondary-200 p-2">{m.nim}</td>
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{m.nama}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{m.hadir}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{m.sakit}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{m.izin}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{m.alpa}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{m.totalKehadiran}</td>
                          <td class="p-2 text-center">{m.persentaseHadir}%</td>
                        </tr>
                      )}
                    </For>
                    <Show when={visibleRekapMhsPraktikum().length === 0}>
                      <tr>
                        <td colspan="10" class="p-4 text-center text-secondary-400">
                          Tidak ada data presensi praktikum.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  D. Rekap Bimbingan per Tanggal
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Tanggal Bimbingan</th>
                      <th class="border-r border-secondary-200 p-2 text-center">Jumlah Sesi</th>
                      <th class="p-2">Daftar Mahasiswa</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={rekapBimbingan()}>
                      {(r) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{r.tanggal}</td>
                          <td class="border-r border-secondary-200 p-2 text-center">{r.jumlahSesi}</td>
                          <td class="p-2">{r.daftarMahasiswa}</td>
                        </tr>
                      )}
                    </For>
                    <Show when={rekapBimbingan().length === 0}>
                      <tr>
                        <td colspan="3" class="p-4 text-center text-secondary-400">
                          Tidak ada data bimbingan.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="mt-6">
                <h4 class="mb-2 text-sm font-bold uppercase tracking-widest text-secondary-600">
                  E. Rincian Sesi Bimbingan
                </h4>
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                      <th class="border-r border-secondary-200 p-2">Tanggal Bimbingan</th>
                      <th class="border-r border-secondary-200 p-2">NIM</th>
                      <th class="border-r border-secondary-200 p-2">Nama Mahasiswa</th>
                      <th class="p-2">Topik Bimbingan</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={rincianBimbingan()}>
                      {(r) => (
                        <tr class="border-b border-secondary-200">
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{r.tanggal}</td>
                          <td class="border-r border-secondary-200 p-2">{r.nim}</td>
                          <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">{r.nama}</td>
                          <td class="p-2">{r.topik}</td>
                        </tr>
                      )}
                    </For>
                    <Show when={rincianBimbingan().length === 0}>
                      <tr>
                        <td colspan="4" class="p-4 text-center text-secondary-400">
                          Tidak ada data bimbingan.
                        </td>
                      </tr>
                    </Show>
                  </tbody>
                </table>
              </div>

              <div class="mt-12 grid grid-cols-2 gap-4 text-xs text-secondary-700">
                <div class="text-center">
                  <p>Mengetahui,</p>
                  <p>{signature()?.kaprodiJabatan || 'Kaprodi / Pimpinan'}</p>
                  <Show
                    when={signature()?.status === 'DISETUJUI' && signature()?.qrDataUrl}
                    fallback={<div class="h-16" />}
                  >
                    <img src={signature()?.qrDataUrl} alt="QR verifikasi TTE BKD" class="mx-auto my-1 h-24 w-24" />
                  </Show>
                  <p class="font-bold underline">
                    {signature()?.kaprodiNama || '.........................................................'}
                  </p>
                  <Show when={signature()?.kaprodiNip}>
                    <p>NIP/NUPTK: {signature()?.kaprodiNip}</p>
                  </Show>
                  <Show when={signature()?.kaprodiApprovedAtWITA}>
                    <p>Disetujui {signature()?.kaprodiApprovedAtWITA} (WITA)</p>
                  </Show>
                </div>
                <div class="text-center">
                  <p>Dosen Yang Bersangkutan</p>
                  <div class="h-16" />
                  <p class="font-bold underline">
                    {signature()?.dosenNama || data().dosen.nama || '...........................'}
                  </p>
                  <Show when={signature()?.dosenNip}>
                    <p>NIP/NUPTK: {signature()?.dosenNip}</p>
                  </Show>
                  <Show when={signature()?.dosenSignedAtWITA}>
                    <p>Ditandatangani {signature()?.dosenSignedAtWITA} (WITA)</p>
                  </Show>
                </div>
              </div>
              <Show when={signature()?.status === 'DISETUJUI'}>
                <p class="mt-4 text-center text-[10px] text-secondary-500">
                  Dokumen ditandatangani secara elektronik (TTE). Verifikasi keaslian: {signature()?.verifyUrl || '-'} ·
                  Fingerprint: {signature()?.docHash ? signature()?.docHash?.slice(0, 24) : '-'}
                </p>
              </Show>
              <Show when={signature() && signature()?.status !== 'DISETUJUI'}>
                <p class="mt-4 text-center text-[10px] text-secondary-500">
                  Status TTE:{' '}
                  {signature()?.status === 'DITANDATANGANI'
                    ? 'Menunggu persetujuan Prodi'
                    : 'Belum ditandatangani secara digital'}
                </p>
              </Show>
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}
