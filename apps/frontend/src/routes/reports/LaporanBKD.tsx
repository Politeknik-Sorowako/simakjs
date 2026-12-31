import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from 'solid-js';
import { StatCard } from '../../components/charts';
import { MainLayout } from '../../components/MainLayout';
import { Modal } from '../../components/ui/Modal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  type BkdDistribusiItem,
  type BkdRekap,
  type BkdRekapMahasiswaPraktikumRow,
  type BkdRiwayatPraktikumRow,
  type BkdSignatureDetail,
  bkdController,
} from '../../controllers/bkdController';
import { dosenController } from '../../controllers/dosenController';
import { periodeAkademikController } from '../../controllers/periodeAkademikController';
import { systemController } from '../../controllers/systemController';
import {
  exportBapBulkPDF,
  exportBapPraktikumBulkPDF,
  exportPresensiBulkPDF,
  exportPresensiPraktikumBulkPDF,
  filterKelasBerBap,
  filterKelasBerpresensi,
  filterRombelBerBap,
  filterRombelBerpresensi,
} from '../../utils/bkd-bulk-print';
import { exportBkdRekapCSV, exportBkdRekapExcel } from '../../utils/bkd-export';
import { hitungRekapPerTanggal, hitungRincianSesi } from '../../utils/bkd-helpers';
import {
  type BkdPerkuliahanRow,
  type BkdPresensiKelasRow,
  type BkdPresensiMhsRow,
  type BkdRiwayatPertemuanRow,
  groupByMk,
} from '../../utils/bkd-view';
import { type ExportColumn, exportToCSV, exportToExcel, exportToPDF } from '../../utils/export';
import { kopLogoDataUrl, kopToPdfOptions, loadPrintKop } from '../../utils/print-kop';

const PRESENSI_STATUS: {
  key: keyof { hadir: number; sakit: number; izin: number; alpa: number };
  label: string;
}[] = [
  { key: 'hadir', label: 'H' },
  { key: 'sakit', label: 'S' },
  { key: 'izin', label: 'I' },
  { key: 'alpa', label: 'A' },
];

const MENU_ITEM_CLASS =
  'w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-secondary-700 transition-colors hover:bg-secondary-100 hover:text-secondary-900 dark:text-secondary-200 dark:hover:bg-secondary-800';

const HIDE_ZERO_STORAGE_KEY = 'bkd_hide_zero';

function readHideZeroPref(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HIDE_ZERO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const SIGNATURE_STATUS_LABEL: Record<string, string> = {
  BELUM_DITANDATANGANI: 'Belum ditandatangani',
  DITANDATANGANI: 'Menunggu persetujuan Prodi',
  DISETUJUI: 'Disetujui & TTE terbit',
  DICABUT: 'Dicabut / perlu ditandatangani ulang',
};

function SummaryCard(props: {
  title: string;
  value: string | number;
  subtitle?: string;
  color?: 'brand' | 'accent' | 'green' | 'rose' | 'yellow';
  icon?: JSX.Element;
  tooltip: string;
  targetId?: string;
}) {
  const goToTarget = () => {
    if (!props.targetId || typeof document === 'undefined') return;
    document.getElementById(props.targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div class="group relative">
      <button
        type="button"
        onClick={goToTarget}
        class="w-full rounded-2xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
        aria-label={`${props.title}. ${props.tooltip}`}
      >
        <StatCard
          title={props.title}
          value={props.value}
          subtitle={props.subtitle}
          color={props.color}
          icon={props.icon}
        />
      </button>
      <div
        role="tooltip"
        class="pointer-events-none absolute left-1/2 top-full z-30 mt-2 w-64 -translate-x-1/2 rounded-xl bg-secondary-900 px-3 py-2 text-xs leading-relaxed text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 dark:bg-secondary-100 dark:text-secondary-900"
      >
        {props.tooltip}
      </div>
    </div>
  );
}

export default function LaporanBKD() {
  const auth = useAuth();
  const toast = useToast();
  const isDosenRole = () =>
    auth.hasRole(['dosen', 'instruktur']) && !auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);

  const [selectedPeriode, setSelectedPeriode] = createSignal('');
  const [selectedDosen, setSelectedDosen] = createSignal('');
  const [hideZero, setHideZero] = createSignal(readHideZeroPref());
  const [sigVersion, setSigVersion] = createSignal(0);
  const [sigBusy, setSigBusy] = createSignal(false);
  const [cancelOpen, setCancelOpen] = createSignal(false);
  const [cancelReason, setCancelReason] = createSignal('');
  const [cancelBusy, setCancelBusy] = createSignal(false);
  const [distribusiOpen, setDistribusiOpen] = createSignal(false);
  const [distribusiVersion, setDistribusiVersion] = createSignal(0);
  const [distribusiBusyId, setDistribusiBusyId] = createSignal<number | null>(null);
  const [pengampuPilih, setPengampuPilih] = createSignal<Record<number, number>>({});

  const toggleHideZero = () => {
    const next = !hideZero();
    setHideZero(next);
    try {
      localStorage.setItem(HIDE_ZERO_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Abaikan bila localStorage tidak tersedia.
    }
  };

  const canManageDistribusi = () => auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  const canApproveBkd = () => auth.hasRole(['kaprodi', 'prodi', 'admin', 'super_admin']);
  const canSignBkd = () => auth.hasRole(['dosen', 'instruktur', 'admin', 'super_admin']);

  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));
  const [dosens] = createResource(() => dosenController.getAll('', 1, 1000));
  // Kop surat global — diteruskan ke ekspor PDF bulk BKD.
  const [kop] = createResource(() => systemController.getKop().catch(() => null));
  const kopArg = () => kop() ?? undefined;

  const [rekap, { refetch: refetchRekap }] = createResource(
    () => ({ dosenId: selectedDosen(), periodeId: selectedPeriode() }),
    async ({ dosenId, periodeId }) => {
      if (!periodeId) return null;
      // Dosen dipaksa self di backend; kirim placeholder bila role dosen tanpa pilihan.
      const targetDosen = isDosenRole() ? Number(dosenId) || 0 : Number(dosenId);
      if (!targetDosen && !isDosenRole()) return null;
      try {
        return await bkdController.getRekap(targetDosen, periodeId);
      } catch {
        return null;
      }
    },
  );

  // Status TTE BKD untuk dosen & periode terpilih.
  const [signature] = createResource(
    () => {
      const periodeId = selectedPeriode();
      const targetDosen = Number(selectedDosen()) || 0;
      if (!periodeId) return null;
      if (!targetDosen && !isDosenRole()) return null;
      return { dosenId: targetDosen, periodeId, version: sigVersion() };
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

  // Daftar distribusi kredit BAP praktikum (khusus Prodi/Admin).
  const [distribusiList] = createResource(
    () => {
      if (!distribusiOpen() || !canManageDistribusi()) return null;
      const periodeId = selectedPeriode();
      if (!periodeId) return null;
      return { periodeId, version: distribusiVersion() };
    },
    async (target) => {
      if (!target) return [];
      try {
        return (await bkdController.listDistribusi(target.periodeId)).data;
      } catch {
        return [] as BkdDistribusiItem[];
      }
    },
  );

  // Auto-resolve dosen pertama untuk role dosen agar langsung terisi.
  createEffect(() => {
    if (isDosenRole() && !selectedDosen() && dosens()?.data?.length) {
      const d = dosens()?.data[0];
      if (d) setSelectedDosen(String(d.id));
    }
  });

  // Periode diurutkan dari terbaru -> terlama (id berbentuk YYYYT, mis. 20251 > 20241).
  const periodeOptions = createMemo(() =>
    [...(periodes()?.data || [])].sort((a, b) => b.id.localeCompare(a.id)).map((p) => ({ label: p.nama, value: p.id })),
  );

  // Default: pilih periode aktif; bila tidak ada, gunakan periode terbaru.
  createEffect(() => {
    if (selectedPeriode() || !periodes()?.data?.length) return;
    const active = periodes()?.data?.find((p) => p.aktif);
    const target = active ?? [...(periodes()?.data || [])].sort((a, b) => b.id.localeCompare(a.id))[0];
    if (target) setSelectedPeriode(target.id);
  });

  const rows = (): BkdRekap['mengajar'] => rekap()?.data.mengajar || [];
  const bimbingan = () => rekap()?.data.bimbingan || [];
  const ringkasan = () => rekap()?.data.ringkasan;

  const handleBapPdf = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    if (filterKelasBerBap(data.mengajar).length === 0) {
      toast.showToast('Tidak ada sesi BAP untuk dicetak', 'info');
      return;
    }
    try {
      exportBapBulkPDF(data, kopArg());
      toast.showToast('PDF BAP berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat PDF BAP', 'error');
    }
  };

  const handlePresensiPdf = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    if (filterKelasBerpresensi(data.rekapPresensi || []).length === 0) {
      toast.showToast('Tidak ada data presensi untuk dicetak', 'info');
      return;
    }
    try {
      exportPresensiBulkPDF(data, kopArg());
      toast.showToast('PDF rekap presensi berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat PDF rekap presensi', 'error');
    }
  };

  const handleBapPraktikumPdf = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    if (filterRombelBerBap(data.mengajarPraktikum || []).length === 0) {
      toast.showToast('Tidak ada sesi BAP praktikum untuk dicetak', 'info');
      return;
    }
    try {
      exportBapPraktikumBulkPDF(data, kopArg());
      toast.showToast('PDF BAP praktikum berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat PDF BAP praktikum', 'error');
    }
  };

  const handlePresensiPraktikumPdf = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    if (filterRombelBerpresensi(data.rekapPresensiPraktikum || []).length === 0) {
      toast.showToast('Tidak ada data presensi praktikum untuk dicetak', 'info');
      return;
    }
    try {
      exportPresensiPraktikumBulkPDF(data, kopArg());
      toast.showToast('PDF rekap presensi praktikum berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat PDF rekap presensi praktikum', 'error');
    }
  };

  const handleRekapCsv = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    try {
      exportBkdRekapCSV(data);
      toast.showToast('CSV rekap BKD berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat CSV rekap BKD', 'error');
    }
  };

  const handleRekapExcel = () => {
    const data = rekap()?.data;
    if (!data) {
      toast.showToast('Pilih periode (dan dosen) terlebih dahulu', 'info');
      return;
    }
    try {
      exportBkdRekapExcel(data);
      toast.showToast('Excel rekap BKD berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal membuat Excel rekap BKD', 'error');
    }
  };

  // Tabel A: rekap bimbingan per tanggal.
  const rekapBimbingan = createMemo(() => hitungRekapPerTanggal(bimbingan()));

  // Tabel B: rincian per sesi bimbingan.
  const rincianBimbingan = createMemo(() => hitungRincianSesi(bimbingan()));
  const rowsPraktikum = (): NonNullable<BkdRekap['mengajarPraktikum']> => rekap()?.data.mengajarPraktikum || [];
  const rekapPresensiPraktikum = (): NonNullable<BkdRekap['rekapPresensiPraktikum']> =>
    rekap()?.data.rekapPresensiPraktikum || [];

  // Filter "Sembunyikan nilai 0": hanya menyembunyikan baris tabel A/C1/C3.
  const visibleRows = (): BkdRekap['mengajar'] =>
    hideZero() ? rows().filter((r) => !(r.jumlahPertemuan === 0 && r.totalMenit === 0)) : rows();
  const visibleRowsPraktikum = (): NonNullable<BkdRekap['mengajarPraktikum']> =>
    hideZero() ? rowsPraktikum().filter((r) => !(r.jumlahPertemuan === 0 && r.totalMenit === 0)) : rowsPraktikum();

  // Riwayat pertemuan praktikum: satu baris per sesi BAP praktikum.
  const riwayatPraktikum = createMemo(() => {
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
  });

  // Rekap presensi praktikum per mahasiswa: satu baris per mahasiswa per rombel.
  const rekapMhsPraktikumAll = createMemo(() => {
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
  });

  const rekapMhsPraktikum = () =>
    hideZero()
      ? rekapMhsPraktikumAll().filter((m) => m.hadir + m.sakit + m.izin + m.alpa + m.telat > 0)
      : rekapMhsPraktikumAll();

  // A1. Rekap perkuliahan per mata kuliah (Teori + Praktikum).
  const a1Rows = createMemo<BkdPerkuliahanRow[]>(() => [
    ...visibleRows().map((r) => ({
      jenis: 'Teori' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: '-',
      sksTeori: r.mataKuliah.sks,
      sksPrak: r.mataKuliah.sksPraktek ?? '-',
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
      kredit: '-',
    })),
    ...visibleRowsPraktikum().map((r) => ({
      jenis: 'Praktikum' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: r.namaGroup,
      sksTeori: '-',
      sksPrak: r.mataKuliah.sksPraktek ?? r.mataKuliah.sks,
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
      kredit: r.distribusi ? 'Dosen Pengampu' : 'Instruktur / Pengisi BAP',
    })),
  ]);
  const a1Groups = createMemo(() => groupByMk(a1Rows()));

  // A2. Rekap presensi per kelas/rombel (Teori + Praktikum).
  const a2Rows = createMemo<BkdPresensiKelasRow[]>(() => [
    ...visibleRows().map((r) => ({
      jenis: 'Teori' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: '-',
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
    })),
    ...visibleRowsPraktikum().map((r) => ({
      jenis: 'Praktikum' as const,
      kode: r.mataKuliah.kode,
      namaMk: r.mataKuliah.nama,
      namaKelas: r.namaKelas,
      group: r.namaGroup,
      jumlahPertemuan: r.jumlahPertemuan,
      totalMenit: r.totalMenit,
      presensi: {
        hadir: r.presensi.hadir,
        sakit: r.presensi.sakit,
        izin: r.presensi.izin,
        alpa: r.presensi.alpa,
        persen: r.presensi.persen,
      },
    })),
  ]);
  const a2Groups = createMemo(() => groupByMk(a2Rows()));

  // A3. Rekap presensi mahasiswa per kelas/rombel (Teori + Praktikum).
  const a3Rows = createMemo<BkdPresensiMhsRow[]>(() => {
    const list: BkdPresensiMhsRow[] = [];
    for (const r of rekap()?.data.rekapPresensi || []) {
      for (const m of r.mahasiswa) {
        if (hideZero() && m.hadir + m.sakit + m.izin + m.alpa + m.telat === 0) continue;
        list.push({
          jenis: 'Teori',
          kode: r.mataKuliah.kode,
          namaMk: r.mataKuliah.nama,
          namaKelas: r.namaKelas,
          group: '-',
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
    for (const m of rekapMhsPraktikum()) {
      list.push({
        jenis: 'Praktikum',
        kode: m.kode,
        namaMk: m.namaMk,
        namaKelas: m.namaKelas,
        group: m.namaGroup,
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
    return list;
  });
  const a3Groups = createMemo(() => groupByMk(a3Rows()));

  // A4. Riwayat pertemuan / materi BAP (Teori + Praktikum).
  const a4Rows = createMemo<BkdRiwayatPertemuanRow[]>(() => {
    const list: BkdRiwayatPertemuanRow[] = [];
    for (const m of rows()) {
      for (const p of m.pertemuan) {
        list.push({
          jenis: 'Teori',
          kode: m.mataKuliah.kode,
          namaMk: m.mataKuliah.nama,
          namaKelas: m.namaKelas,
          group: '-',
          ke: p.pertemuanKe,
          tanggal: p.tanggal,
          materi: p.materi || p.tema || '-',
          durasiMenit: p.durasiMenit,
          presensiRingkasan: p.presensiRingkasan,
        });
      }
    }
    for (const p of riwayatPraktikum()) {
      list.push({
        jenis: 'Praktikum',
        kode: p.kode,
        namaMk: p.namaMk,
        namaKelas: p.namaKelas,
        group: p.namaGroup,
        ke: p.sesiKe,
        tanggal: p.tanggal,
        materi: p.materi,
        durasiMenit: p.durasiMenit,
        presensiRingkasan: p.presensiRingkasan,
      });
    }
    return list;
  });
  const a4Groups = createMemo(() => {
    const groups = groupByMk(a4Rows());
    for (const g of groups) {
      g.rows.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.ke - b.ke);
    }
    return groups;
  });

  const columns: ExportColumn[] = [
    { header: 'Jenis', accessor: 'jenis' },
    {
      header: 'Kode MK',
      accessor: (row: Record<string, unknown>) => (row.mataKuliah as { kode?: string })?.kode || '-',
    },
    {
      header: 'Mata Kuliah',
      accessor: (row: Record<string, unknown>) => (row.mataKuliah as { nama?: string })?.nama || '-',
    },
    { header: 'Kelas', accessor: 'namaKelas' },
    { header: 'Group', accessor: 'group' },
    { header: 'SKS', accessor: (row: Record<string, unknown>) => (row.mataKuliah as { sks?: number })?.sks ?? '-' },
    { header: 'Pertemuan', accessor: 'jumlahPertemuan' },
    { header: 'Total Menit', accessor: 'totalMenit' },
    {
      header: 'Hadir',
      accessor: (row: Record<string, unknown>) => (row.presensi as { hadir?: number })?.hadir ?? 0,
    },
    {
      header: 'Alpa',
      accessor: (row: Record<string, unknown>) => (row.presensi as { alpa?: number })?.alpa ?? 0,
    },
    {
      header: '% Hadir',
      accessor: (row: Record<string, unknown>) => (row.presensi as { persen?: number })?.persen ?? 0,
    },
  ];

  // Data ekspor mencakup teori + praktikum; kolom 'Jenis'/'Group' membedakan keduanya.
  const exportRows = (): Record<string, unknown>[] => [
    ...rows().map((r) => ({ ...r, jenis: 'Teori', group: '-' })),
    ...rowsPraktikum().map((r) => ({ ...r, jenis: 'Praktikum', group: r.namaGroup })),
  ];

  // Dropdown"Cetak & Ekspor" — satu pintu akses untuk seluruh aksi cetak/ekspor BKD.
  const [actionsOpen, setActionsOpen] = createSignal(false);
  let actionsRef: HTMLDivElement | undefined;

  const closeActions = () => setActionsOpen(false);
  const runAction = (fn: () => void) => () => {
    closeActions();
    fn();
  };

  const handleClickOutsideActions = (e: MouseEvent) => {
    if (actionsRef && !actionsRef.contains(e.target as Node)) closeActions();
  };

  onMount(() => {
    document.addEventListener('click', handleClickOutsideActions);
    onCleanup(() => document.removeEventListener('click', handleClickOutsideActions));
  });

  const handleCetakMandiri = () => {
    if (!selectedPeriode()) {
      toast.showToast('Pilih periode terlebih dahulu', 'info');
      return;
    }
    const url = `/bkd/cetak?dosenId=${selectedDosen() || (isDosenRole() ? 0 : '')}&periodeId=${selectedPeriode()}${
      hideZero() ? '&hideZero=1' : ''
    }`;
    window.open(url, '_blank');
  };

  const handleTableExcel = () => {
    const data = exportRows();
    if (data.length === 0) {
      toast.showToast('Tidak ada data untuk diekspor', 'info');
      return;
    }
    try {
      exportToExcel(data, columns, 'BKD');
      toast.showToast('Ekspor berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal mengunduh data ekspor', 'error');
    }
  };

  const handleTablePdf = async () => {
    const data = exportRows();
    if (data.length === 0) {
      toast.showToast('Tidak ada data untuk diekspor', 'info');
      return;
    }
    try {
      const { kop } = await loadPrintKop();
      exportToPDF(
        data,
        columns,
        'BKD',
        'Laporan BKD / Beban Dosen',
        undefined,
        kopToPdfOptions(kop, await kopLogoDataUrl(kop), { judulDokumen: 'Laporan BKD / Beban Dosen' }),
      );
      toast.showToast('Ekspor berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal mengunduh data ekspor', 'error');
    }
  };

  const handleTableCsv = () => {
    const data = exportRows();
    if (data.length === 0) {
      toast.showToast('Tidak ada data untuk diekspor', 'info');
      return;
    }
    try {
      exportToCSV(data, columns, 'BKD');
      toast.showToast('Ekspor berhasil diunduh', 'success');
    } catch {
      toast.showToast('Gagal mengunduh data ekspor', 'error');
    }
  };

  const handleSignDosen = async () => {
    if (!selectedPeriode()) return;
    setSigBusy(true);
    try {
      await bkdController.signDosen(Number(selectedDosen()) || 0, selectedPeriode());
      toast.showToast('BKD berhasil ditandatangani. Menunggu persetujuan Prodi.', 'success');
      setSigVersion((v) => v + 1);
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menandatangani BKD', 'error');
    } finally {
      setSigBusy(false);
    }
  };

  const handleApproveKaprodi = async () => {
    if (!selectedPeriode() || !Number(selectedDosen())) return;
    setSigBusy(true);
    try {
      await bkdController.approveKaprodi(Number(selectedDosen()), selectedPeriode());
      toast.showToast('BKD disetujui. Tanda tangan digital (TTE) berhasil diterbitkan.', 'success');
      setSigVersion((v) => v + 1);
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menyetujui BKD', 'error');
    } finally {
      setSigBusy(false);
    }
  };

  const canCancelSignature = (sig: BkdSignatureDetail): boolean => {
    if (sig.status !== 'DITANDATANGANI' && sig.status !== 'DISETUJUI') return false;
    if (auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi'])) return true;
    if (auth.hasRole(['dosen', 'instruktur'])) return sig.status === 'DITANDATANGANI';
    return false;
  };

  const handleCancelSignature = async () => {
    const reason = cancelReason().trim();
    if (reason.length < 3) {
      toast.showToast('Alasan pembatalan minimal 3 karakter', 'info');
      return;
    }
    if (!selectedPeriode()) return;
    setCancelBusy(true);
    try {
      await bkdController.cancelSignature(Number(selectedDosen()) || 0, selectedPeriode(), reason);
      toast.showToast('Tanda tangan digital BKD dibatalkan.', 'success');
      setCancelOpen(false);
      setCancelReason('');
      setSigVersion((v) => v + 1);
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal membatalkan tanda tangan BKD', 'error');
    } finally {
      setCancelBusy(false);
    }
  };

  const pengampuValueFor = (item: BkdDistribusiItem): number => {
    const picked = pengampuPilih()[item.rombelId];
    if (picked) return picked;
    if (item.distribusi?.dosenPengampuId) return item.distribusi.dosenPengampuId;
    return item.pengampu[0]?.dosenId ?? 0;
  };

  const reloadAfterDistribusi = async () => {
    setDistribusiVersion((v) => v + 1);
    setSigVersion((v) => v + 1);
    await refetchRekap();
  };

  const handleSetDistribusi = async (item: BkdDistribusiItem) => {
    const dosenPengampuId = pengampuValueFor(item);
    if (!dosenPengampuId) {
      toast.showToast('Pilih dosen pengampu terlebih dahulu', 'info');
      return;
    }
    if (!selectedPeriode()) return;
    setDistribusiBusyId(item.rombelId);
    try {
      await bkdController.setDistribusi({
        rombelPraktikumId: item.rombelId,
        periodeId: selectedPeriode(),
        dosenPengampuId,
      });
      toast.showToast('Kredit BAP praktikum dialihkan ke dosen pengampu.', 'success');
      await reloadAfterDistribusi();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal menetapkan distribusi BAP', 'error');
    } finally {
      setDistribusiBusyId(null);
    }
  };

  const handleCabutDistribusi = async (item: BkdDistribusiItem) => {
    if (!item.distribusi) return;
    setDistribusiBusyId(item.rombelId);
    try {
      await bkdController.revokeDistribusi(item.distribusi.id);
      toast.showToast('Distribusi BAP dicabut. Kredit kembali ke instruktur/pengisi BAP.', 'success');
      await reloadAfterDistribusi();
    } catch (e: unknown) {
      toast.showToast(e instanceof Error ? e.message : 'Gagal mencabut distribusi BAP', 'error');
    } finally {
      setDistribusiBusyId(null);
    }
  };

  const sigBadgeClass = (status?: string) => {
    if (status === 'DISETUJUI') return 'bg-success-50 text-success-700 dark:bg-success-900/30 dark:text-success-400';
    if (status === 'DITANDATANGANI') return 'bg-action-50 text-action dark:bg-action-950/40 dark:text-action-ondark';
    if (status === 'DICABUT') return 'bg-danger-50 text-danger-700 dark:bg-danger-900/30 dark:text-danger-400';
    return 'bg-secondary-100 text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300';
  };

  return (
    <MainLayout>
      <div class="flex flex-col gap-6">
        <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 class="page-title">Laporan BKD / Beban Dosen</h1>
            <p class="text-base text-secondary-500 dark:text-secondary-200">
              Rekapitulasi beban kerja dosen: mengajar, praktikum, presensi, dan bimbingan akademik per periode
            </p>
          </div>
          <div class="relative" ref={actionsRef}>
            <button
              type="button"
              onClick={() => setActionsOpen(!actionsOpen())}
              disabled={rekap.loading}
              class="inline-flex items-center gap-2 rounded-full bg-action px-5 py-2.5 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50 print:hidden"
            >
              <span class="text-base">🖨️</span>
              <span>Cetak &amp; Ekspor</span>
              <svg
                class={`h-4 w-4 transition-transform ${actionsOpen() ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <Show when={actionsOpen()}>
              <div class="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-secondary-200 bg-white p-2 dark:border-secondary-700 dark:bg-secondary-900">
                <p class="px-3 pb-1 pt-2 text-caption font-semibold uppercase tracking-wider text-secondary-400">
                  Cetak Dokumen
                </p>
                <button type="button" onClick={runAction(handleCetakMandiri)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">🖨️</span>
                  <span>Cetak Mandiri (Halaman)</span>
                </button>
                <button type="button" onClick={runAction(handleBapPdf)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📄</span>
                  <span>BAP Perkuliahan (PDF)</span>
                </button>
                <button type="button" onClick={runAction(handlePresensiPdf)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📊</span>
                  <span>Rekap Presensi Teori (PDF)</span>
                </button>
                <button type="button" onClick={runAction(handleBapPraktikumPdf)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">🧪</span>
                  <span>BAP Praktikum (PDF)</span>
                </button>
                <button type="button" onClick={runAction(handlePresensiPraktikumPdf)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📊</span>
                  <span>Rekap Presensi Praktikum (PDF)</span>
                </button>

                <div class="my-1 border-t border-secondary-100 dark:border-secondary-700" />
                <p class="px-3 pb-1 pt-2 text-caption font-semibold uppercase tracking-wider text-secondary-400">
                  Ekspor Rekap
                </p>
                <button type="button" onClick={runAction(handleRekapCsv)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📄</span>
                  <span>Rekap Lengkap (CSV)</span>
                </button>
                <button type="button" onClick={runAction(handleRekapExcel)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📊</span>
                  <span>Rekap Lengkap (Excel)</span>
                </button>

                <div class="my-1 border-t border-secondary-100 dark:border-secondary-700" />
                <p class="px-3 pb-1 pt-2 text-caption font-semibold uppercase tracking-wider text-secondary-400">
                  Ekspor Tabel
                </p>
                <button type="button" onClick={runAction(handleTableExcel)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📊</span>
                  <span>Tabel Mengajar (Excel)</span>
                </button>
                <button type="button" onClick={runAction(handleTablePdf)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📄</span>
                  <span>Tabel Mengajar (PDF)</span>
                </button>
                <button type="button" onClick={runAction(handleTableCsv)} class={MENU_ITEM_CLASS}>
                  <span class="text-base">📋</span>
                  <span>Tabel Mengajar (CSV)</span>
                </button>
              </div>
            </Show>
          </div>
        </div>

        <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-5 rounded-2xl flex flex-col sm:flex-row gap-4">
          <div class="flex-1">
            <SearchableSelect
              label="Periode"
              placeholder="Pilih Periode"
              isLoading={periodes.loading}
              value={selectedPeriode()}
              onChange={(v) => setSelectedPeriode(String(v))}
              options={[{ label: 'Pilih Periode', value: '' }, ...periodeOptions()]}
            />
          </div>
          <div class="flex-1">
            <Show
              when={!isDosenRole()}
              fallback={
                <div class="flex flex-col gap-1.5">
                  <label class="block text-caption font-semibold uppercase tracking-wider text-secondary-600 dark:text-secondary-200">
                    Dosen
                  </label>
                  <div class="px-3 py-2 text-base bg-secondary-50 border border-secondary-200 rounded-lg dark:bg-secondary-800 dark:border-secondary-700 dark:text-white">
                    Diri sendiri (sesuai login)
                  </div>
                </div>
              }
            >
              <SearchableSelect
                label="Dosen"
                placeholder="Pilih Dosen"
                isLoading={dosens.loading}
                value={selectedDosen()}
                onChange={(v) => setSelectedDosen(String(v))}
                options={[
                  { label: 'Pilih Dosen', value: '' },
                  ...(dosens()?.data || []).map((d) => ({
                    label: `${d.nama} (${d.nip})`,
                    value: d.id,
                  })),
                ]}
              />
            </Show>
          </div>
          <div class="flex flex-col justify-end gap-2 sm:w-64">
            <button
              type="button"
              role="switch"
              aria-checked={hideZero()}
              onClick={toggleHideZero}
              class="inline-flex items-center justify-between gap-3 rounded-full border border-secondary-200 bg-white px-4 py-2.5 text-sm font-semibold text-secondary-700 transition-all hover:border-action hover:text-action active:scale-95 dark:border-secondary-700 dark:bg-secondary-900 dark:text-secondary-200"
            >
              <span>Sembunyikan nilai 0</span>
              <span
                class={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  hideZero() ? 'bg-action' : 'bg-secondary-300 dark:bg-secondary-700'
                }`}
                aria-hidden="true"
              >
                <span
                  class={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    hideZero() ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
            <Show when={canManageDistribusi()}>
              <button
                type="button"
                onClick={() => setDistribusiOpen(true)}
                disabled={!selectedPeriode()}
                class="rounded-full border border-brand-300 bg-white px-4 py-2 text-xs font-bold text-action transition-all hover:bg-action-50 active:scale-95 disabled:opacity-50 dark:border-secondary-700 dark:bg-secondary-900 dark:text-action-ondark"
              >
                Atur Distribusi BAP
              </button>
            </Show>
          </div>
        </div>

        <Show when={selectedPeriode() ? signature() : null}>
          {(sig) => (
            <div class="bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-caption font-semibold uppercase tracking-wider text-secondary-400 dark:text-secondary-300">
                    Tanda Tangan Digital BKD
                  </span>
                  <span class={`px-2 py-0.5 rounded-full text-caption font-bold ${sigBadgeClass(sig().status)}`}>
                    {SIGNATURE_STATUS_LABEL[sig().status] ?? sig().status}
                  </span>
                </div>
                <p class="text-sm text-secondary-600 dark:text-secondary-300">
                  Dosen: <span class="font-semibold">{sig().dosenNama || '-'}</span>
                  <Show when={sig().dosenSignedAtWITA}> · ditandatangani {sig().dosenSignedAtWITA}</Show>
                </p>
                <p class="text-sm text-secondary-600 dark:text-secondary-300">
                  Prodi: <span class="font-semibold">{sig().kaprodiNama || '-'}</span>
                  <Show when={sig().kaprodiApprovedAtWITA}> · disetujui {sig().kaprodiApprovedAtWITA}</Show>
                </p>
                <Show when={sig().isStale}>
                  <p class="text-caption font-semibold text-yellow-600 dark:text-yellow-400">
                    Data BKD berubah setelah ditandatangani. Perlu tanda tangan ulang.
                  </p>
                </Show>
                <Show when={sig().status === 'DICABUT' && sig().revokeReason}>
                  <p class="text-caption text-danger-600 dark:text-danger-400">{sig().revokeReason}</p>
                </Show>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <Show
                  when={
                    canSignBkd() &&
                    (sig().status === 'BELUM_DITANDATANGANI' || sig().status === 'DICABUT' || sig().isStale)
                  }
                >
                  <button
                    type="button"
                    onClick={handleSignDosen}
                    disabled={sigBusy()}
                    class="rounded-full bg-action px-4 py-2 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50"
                  >
                    Tandatangani BKD
                  </button>
                </Show>
                <Show when={canApproveBkd() && sig().status === 'DITANDATANGANI' && !sig().isStale}>
                  <button
                    type="button"
                    onClick={handleApproveKaprodi}
                    disabled={sigBusy()}
                    class="rounded-full bg-success-600 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-success-700 active:scale-95 disabled:opacity-50"
                  >
                    Setujui &amp; Terbitkan TTE
                  </button>
                </Show>
                <Show when={canCancelSignature(sig())}>
                  <button
                    type="button"
                    onClick={() => {
                      setCancelReason('');
                      setCancelOpen(true);
                    }}
                    disabled={sigBusy() || cancelBusy()}
                    class="rounded-full border border-danger-300 px-4 py-2 text-sm font-semibold text-danger-600 transition-all hover:bg-danger-50 active:scale-95 disabled:opacity-50 dark:border-danger-700 dark:text-danger-400"
                  >
                    {sig().status === 'DISETUJUI' ? 'Cabut TTE BKD' : 'Batalkan Tanda Tangan'}
                  </button>
                </Show>
                <Show when={sig().status === 'DISETUJUI' && sig().verifyUrl}>
                  <a
                    href={sig().verifyUrl ?? '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rounded-full border border-action-200 px-4 py-2 text-sm font-bold text-action transition-all hover:bg-action-50 active:scale-95 dark:border-secondary-700 dark:text-action-ondark"
                  >
                    Halaman Verifikasi
                  </a>
                </Show>
                <Show when={sig().qrDataUrl}>
                  <img
                    src={sig().qrDataUrl}
                    alt="QR verifikasi TTE BKD"
                    class="h-14 w-14 rounded-lg border border-secondary-200 bg-white p-1 dark:border-secondary-700"
                  />
                </Show>
              </div>
            </div>
          )}
        </Show>

        <Show when={!rekap()}>
          <div class="rounded-2xl border border-secondary-100 bg-white p-10 text-center text-secondary-400 dark:bg-secondary-900 dark:border-secondary-800">
            {rekap.loading ? 'Memuat laporan...' : 'Pilih periode (dan dosen) untuk menampilkan laporan.'}
          </div>
        </Show>

        <Show when={rekap()}>
          <div class="flex flex-col gap-4">
            <div>
              <p class="mb-2 text-xs font-bold uppercase tracking-widest text-secondary-400 dark:text-secondary-300">
                Perkuliahan Teori
              </p>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <SummaryCard
                  title="Total SKS Teori"
                  value={ringkasan()?.totalSksTeori ?? ringkasan()?.totalSks ?? 0}
                  color="brand"
                  icon={<span class="text-2xl">📚</span>}
                  tooltip="Jumlah SKS komponen teori (sks tatap muka; fallback total SKS dikurangi SKS praktek) dari kelas teori yang diampu pada periode ini."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Pertemuan Teori"
                  value={ringkasan()?.totalPertemuan || 0}
                  color="green"
                  icon={<span class="text-2xl">🗓️</span>}
                  tooltip="Jumlah pertemuan/BAP teori yang telah diisi pada periode ini."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Menit Teori"
                  value={ringkasan()?.totalMenit || 0}
                  color="accent"
                  icon={<span class="text-2xl">⏱️</span>}
                  tooltip="Total durasi (menit) seluruh pertemuan teori pada periode ini."
                  targetId="bkd-a4"
                />
                <SummaryCard
                  title="Total Kelas"
                  value={ringkasan()?.totalMengajar || 0}
                  color="brand"
                  icon={<span class="text-2xl">🏫</span>}
                  tooltip="Jumlah kelas teori yang diampu pada periode ini."
                  targetId="bkd-a1"
                />
              </div>
            </div>

            <div>
              <p class="mb-2 text-xs font-bold uppercase tracking-widest text-secondary-400 dark:text-secondary-300">
                Praktikum Lab / Bengkel
              </p>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <SummaryCard
                  title="SKS Praktikum"
                  value={ringkasan()?.totalSksPraktikum || 0}
                  color="brand"
                  icon={<span class="text-2xl">🧪</span>}
                  tooltip="Total SKS praktikum (sks praktek) dari rombel praktikum yang menjadi tanggung jawab Anda: instruktur, pengisi BAP, atau hasil distribusi kredit BAP oleh Prodi/Admin."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Rombel Praktikum"
                  value={ringkasan()?.totalRombelPraktikum || 0}
                  color="green"
                  icon={<span class="text-2xl">🔬</span>}
                  tooltip="Jumlah kelompok/rombel praktikum yang diampu pada periode ini."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Pertemuan Praktikum"
                  value={ringkasan()?.totalPertemuanPraktikum || 0}
                  color="accent"
                  icon={<span class="text-2xl">🧫</span>}
                  tooltip="Jumlah sesi BAP praktikum yang dikreditkan kepada Anda pada periode ini."
                  targetId="bkd-a2"
                />
                <SummaryCard
                  title="Menit Praktikum"
                  value={ringkasan()?.totalMenitPraktikum || 0}
                  color="brand"
                  icon={<span class="text-2xl">⏲️</span>}
                  tooltip="Total durasi (menit) seluruh pertemuan praktikum yang dikreditkan kepada Anda."
                  targetId="bkd-a4"
                />
              </div>
            </div>

            <div>
              <p class="mb-2 text-xs font-bold uppercase tracking-widest text-secondary-400 dark:text-secondary-300">
                Bimbingan &amp; Total Beban
              </p>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <SummaryCard
                  title="Bimbingan"
                  value={ringkasan()?.totalBimbingan || 0}
                  color="green"
                  icon={<span class="text-2xl">🤝</span>}
                  tooltip="Jumlah mahasiswa dengan catatan bimbingan akademik pada periode ini."
                  targetId="bkd-b1"
                />
                <SummaryCard
                  title="SKS Diampu"
                  value={ringkasan()?.sksDiampu?.total ?? ringkasan()?.grandSks ?? ringkasan()?.totalSks ?? 0}
                  subtitle={`${ringkasan()?.sksDiampu?.jumlahMkUnik ?? 0} MK · Teori ${
                    ringkasan()?.sksDiampu?.teori ?? 0
                  } · Prak ${ringkasan()?.sksDiampu?.praktikum ?? 0}`}
                  color="accent"
                  icon={
                    <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="1.8"
                        d="M4 5.5A2.5 2.5 0 016.5 3H20v16.5H6.5A2.5 2.5 0 004 22V5.5zM4 19.5A2.5 2.5 0 016.5 17H20"
                      />
                    </svg>
                  }
                  tooltip="Jumlah SKS unik mata kuliah yang diampu (teori + praktikum), dihitung sekali per mata kuliah meskipun mengampu beberapa kelas/rombel."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Grand Total SKS"
                  value={ringkasan()?.grandSks ?? ringkasan()?.totalSks ?? 0}
                  color="brand"
                  icon={<span class="text-2xl">🎓</span>}
                  tooltip="Total SKS beban mengajar teori + praktikum pada periode ini."
                  targetId="bkd-a1"
                />
                <SummaryCard
                  title="Grand Total"
                  value={`${ringkasan()?.grandPertemuan ?? ringkasan()?.totalPertemuan ?? 0} ptm / ${
                    ringkasan()?.grandMenit ?? ringkasan()?.totalMenit ?? 0
                  } mnt`}
                  color="accent"
                  icon={<span class="text-2xl">🎯</span>}
                  tooltip="Total pertemuan dan total menit teori + praktikum pada periode ini."
                  targetId="bkd-a1"
                />
              </div>
            </div>
          </div>

          <h2 class="text-lg font-bold text-secondary-900 dark:text-white">A. Berita Acara Perkuliahan</h2>

          <div
            id="bkd-a1"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">
                A1. Rekap Perkuliahan per Mata Kuliah
              </h3>
              <p class="text-caption text-secondary-400 dark:text-secondary-300">
                Teori dan Praktikum, dikelompokkan per mata kuliah.
              </p>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Jenis</th>
                    <th class="py-3 px-5">Kelas / Group</th>
                    <th class="py-3 px-5 text-center">SKS Teori</th>
                    <th class="py-3 px-5 text-center">SKS Prak</th>
                    <th class="py-3 px-5 text-center">Pertemuan</th>
                    <th class="py-3 px-5 text-center">Menit</th>
                    <th class="py-3 px-5 text-center">Presensi (H/S/I/A)</th>
                    <th class="py-3 px-5 text-center">% Hadir</th>
                    <th class="py-3 px-5">Kredit BAP</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={a1Groups()}
                    fallback={
                      <tr>
                        <td colspan="9" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada data perkuliahan
                        </td>
                      </tr>
                    }
                  >
                    {(g) => (
                      <>
                        <tr class="border-b border-secondary-100 bg-secondary-50/70 dark:bg-secondary-800/60">
                          <td colspan="9" class="px-5 py-2 text-sm font-bold text-secondary-800 dark:text-white">
                            {g.namaMk}{' '}
                            <span class="font-normal text-secondary-500 dark:text-secondary-300">({g.kode})</span>
                          </td>
                        </tr>
                        <For each={g.rows}>
                          {(r) => (
                            <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                              <td class="py-3 px-5">
                                <span
                                  class={`rounded-full px-2 py-0.5 text-caption font-bold ${
                                    r.jenis === 'Teori'
                                      ? 'bg-action-50 text-action dark:bg-action-950/40 dark:text-action-ondark'
                                      : 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400'
                                  }`}
                                >
                                  {r.jenis}
                                </span>
                              </td>
                              <td class="py-3 px-5 text-secondary-600 dark:text-secondary-300">
                                {r.namaKelas}
                                {r.group !== '-' ? ` · ${r.group}` : ''}
                              </td>
                              <td class="py-3 px-5 text-center">{r.sksTeori}</td>
                              <td class="py-3 px-5 text-center">{r.sksPrak}</td>
                              <td class="py-3 px-5 text-center">{r.jumlahPertemuan}</td>
                              <td class="py-3 px-5 text-center">{r.totalMenit}</td>
                              <td class="py-3 px-5 text-center whitespace-nowrap">
                                <For each={PRESENSI_STATUS}>
                                  {(st) => (
                                    <span class="mx-1 inline-block">
                                      <span class="font-bold text-secondary-800 dark:text-white">{st.label}</span>:{' '}
                                      {r.presensi[st.key]}
                                    </span>
                                  )}
                                </For>
                              </td>
                              <td class="py-3 px-5 text-center">
                                <Show
                                  when={r.jumlahPertemuan > 0}
                                  fallback={
                                    <span class="px-2 py-0.5 rounded-full text-caption font-bold bg-secondary-100 text-secondary-500 dark:bg-secondary-800 dark:text-secondary-300">
                                      —
                                    </span>
                                  }
                                >
                                  <span
                                    class={
                                      'px-2 py-0.5 rounded-full text-caption font-bold ' +
                                      (r.presensi.persen >= 80
                                        ? 'bg-green-50 text-green-700'
                                        : 'bg-yellow-50 text-yellow-700')
                                    }
                                  >
                                    {r.presensi.persen}%
                                  </span>
                                </Show>
                              </td>
                              <td class="py-3 px-5 text-caption text-secondary-500 dark:text-secondary-300">
                                {r.kredit}
                              </td>
                            </tr>
                          )}
                        </For>
                      </>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <div
            id="bkd-a2"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">
                A2. Rekap Presensi per Kelas / Rombel
              </h3>
              <p class="text-caption text-secondary-400 dark:text-secondary-300">
                Agregat kehadiran Teori dan Praktikum.
              </p>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Jenis</th>
                    <th class="py-3 px-5">Kelas / Group</th>
                    <th class="py-3 px-5 text-center">Pertemuan</th>
                    <th class="py-3 px-5 text-center">Menit</th>
                    <th class="py-3 px-5 text-center">Presensi (H/S/I/A)</th>
                    <th class="py-3 px-5 text-center">% Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={a2Groups()}
                    fallback={
                      <tr>
                        <td colspan="6" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada data presensi perkuliahan
                        </td>
                      </tr>
                    }
                  >
                    {(g) => (
                      <>
                        <tr class="border-b border-secondary-100 bg-secondary-50/70 dark:bg-secondary-800/60">
                          <td colspan="6" class="px-5 py-2 text-sm font-bold text-secondary-800 dark:text-white">
                            {g.namaMk}{' '}
                            <span class="font-normal text-secondary-500 dark:text-secondary-300">({g.kode})</span>
                          </td>
                        </tr>
                        <For each={g.rows}>
                          {(r) => (
                            <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                              <td class="py-3 px-5">
                                <span
                                  class={`rounded-full px-2 py-0.5 text-caption font-bold ${
                                    r.jenis === 'Teori'
                                      ? 'bg-action-50 text-action dark:bg-action-950/40 dark:text-action-ondark'
                                      : 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400'
                                  }`}
                                >
                                  {r.jenis}
                                </span>
                              </td>
                              <td class="py-3 px-5 text-secondary-600 dark:text-secondary-300">
                                {r.namaKelas}
                                {r.group !== '-' ? ` · ${r.group}` : ''}
                              </td>
                              <td class="py-3 px-5 text-center">{r.jumlahPertemuan}</td>
                              <td class="py-3 px-5 text-center">{r.totalMenit}</td>
                              <td class="py-3 px-5 text-center whitespace-nowrap">
                                <For each={PRESENSI_STATUS}>
                                  {(st) => (
                                    <span class="mx-1 inline-block">
                                      <span class="font-bold text-secondary-800 dark:text-white">{st.label}</span>:{' '}
                                      {r.presensi[st.key]}
                                    </span>
                                  )}
                                </For>
                              </td>
                              <td class="py-3 px-5 text-center">
                                <Show
                                  when={r.jumlahPertemuan > 0}
                                  fallback={
                                    <span class="px-2 py-0.5 rounded-full text-caption font-bold bg-secondary-100 text-secondary-500 dark:bg-secondary-800 dark:text-secondary-300">
                                      —
                                    </span>
                                  }
                                >
                                  <span
                                    class={
                                      'px-2 py-0.5 rounded-full text-caption font-bold ' +
                                      (r.presensi.persen >= 80
                                        ? 'bg-green-50 text-green-700'
                                        : 'bg-yellow-50 text-yellow-700')
                                    }
                                  >
                                    {r.presensi.persen}%
                                  </span>
                                </Show>
                              </td>
                            </tr>
                          )}
                        </For>
                      </>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <div
            id="bkd-a3"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">
                A3. Rekap Presensi Mahasiswa per Kelas / Rombel
              </h3>
              <p class="text-caption text-secondary-400 dark:text-secondary-300">
                Rincian kehadiran per mahasiswa untuk Teori dan Praktikum.
              </p>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Jenis</th>
                    <th class="py-3 px-5">Kelas / Group</th>
                    <th class="py-3 px-5">NIM</th>
                    <th class="py-3 px-5">Nama</th>
                    <th class="py-3 px-5 text-center">H</th>
                    <th class="py-3 px-5 text-center">S</th>
                    <th class="py-3 px-5 text-center">I</th>
                    <th class="py-3 px-5 text-center">A</th>
                    <th class="py-3 px-5 text-center">Total Hadir</th>
                    <th class="py-3 px-5 text-center">% Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={a3Groups()}
                    fallback={
                      <tr>
                        <td colspan="10" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada data presensi mahasiswa
                        </td>
                      </tr>
                    }
                  >
                    {(g) => (
                      <>
                        <tr class="border-b border-secondary-100 bg-secondary-50/70 dark:bg-secondary-800/60">
                          <td colspan="10" class="px-5 py-2 text-sm font-bold text-secondary-800 dark:text-white">
                            {g.namaMk}{' '}
                            <span class="font-normal text-secondary-500 dark:text-secondary-300">({g.kode})</span>
                          </td>
                        </tr>
                        <For each={g.rows}>
                          {(m) => (
                            <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                              <td class="py-3 px-5">
                                <span
                                  class={`rounded-full px-2 py-0.5 text-caption font-bold ${
                                    m.jenis === 'Teori'
                                      ? 'bg-action-50 text-action dark:bg-action-950/40 dark:text-action-ondark'
                                      : 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400'
                                  }`}
                                >
                                  {m.jenis}
                                </span>
                              </td>
                              <td class="py-3 px-5 text-secondary-600 dark:text-secondary-300">
                                {m.namaKelas}
                                {m.group !== '-' ? ` · ${m.group}` : ''}
                              </td>
                              <td class="py-3 px-5">{m.nim}</td>
                              <td class="py-3 px-5 font-semibold text-secondary-800 dark:text-white">{m.nama}</td>
                              <td class="py-3 px-5 text-center">{m.hadir}</td>
                              <td class="py-3 px-5 text-center">{m.sakit}</td>
                              <td class="py-3 px-5 text-center">{m.izin}</td>
                              <td class="py-3 px-5 text-center">{m.alpa}</td>
                              <td class="py-3 px-5 text-center">{m.totalKehadiran}</td>
                              <td class="py-3 px-5 text-center">{m.persentaseHadir}%</td>
                            </tr>
                          )}
                        </For>
                      </>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <div
            id="bkd-a4"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">A4. Riwayat Pertemuan (Materi BAP)</h3>
              <p class="text-caption text-secondary-400 dark:text-secondary-300">
                Seluruh pertemuan Teori dan Praktikum, dikelompokkan per mata kuliah.
              </p>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Jenis</th>
                    <th class="py-3 px-5">Kelas / Group</th>
                    <th class="py-3 px-5 text-center">Ke</th>
                    <th class="py-3 px-5">Tanggal</th>
                    <th class="py-3 px-5">Materi</th>
                    <th class="py-3 px-5 text-center">Durasi</th>
                    <th class="py-3 px-5 text-center">H/S/I/A</th>
                    <th class="py-3 px-5 text-center">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={a4Groups()}
                    fallback={
                      <tr>
                        <td colspan="8" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada riwayat pertemuan
                        </td>
                      </tr>
                    }
                  >
                    {(g) => (
                      <>
                        <tr class="border-b border-secondary-100 bg-secondary-50/70 dark:bg-secondary-800/60">
                          <td colspan="8" class="px-5 py-2 text-sm font-bold text-secondary-800 dark:text-white">
                            {g.namaMk}{' '}
                            <span class="font-normal text-secondary-500 dark:text-secondary-300">({g.kode})</span>
                          </td>
                        </tr>
                        <For each={g.rows}>
                          {(p) => (
                            <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                              <td class="py-3 px-5">
                                <span
                                  class={`rounded-full px-2 py-0.5 text-caption font-bold ${
                                    p.jenis === 'Teori'
                                      ? 'bg-action-50 text-action dark:bg-action-950/40 dark:text-action-ondark'
                                      : 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400'
                                  }`}
                                >
                                  {p.jenis}
                                </span>
                              </td>
                              <td class="py-3 px-5 text-secondary-600 dark:text-secondary-300">
                                {p.namaKelas}
                                {p.group !== '-' ? ` · ${p.group}` : ''}
                              </td>
                              <td class="py-3 px-5 text-center">{p.ke}</td>
                              <td class="py-3 px-5">{p.tanggal}</td>
                              <td class="py-3 px-5 text-secondary-500 dark:text-secondary-300">{p.materi}</td>
                              <td class="py-3 px-5 text-center">{p.durasiMenit}</td>
                              <td class="py-3 px-5 text-center whitespace-nowrap">
                                <span class="font-bold text-secondary-800 dark:text-white">H</span>:
                                {p.presensiRingkasan.hadir}{' '}
                                <span class="font-bold text-secondary-800 dark:text-white">S</span>:
                                {p.presensiRingkasan.sakit}{' '}
                                <span class="font-bold text-secondary-800 dark:text-white">I</span>:
                                {p.presensiRingkasan.izin}{' '}
                                <span class="font-bold text-secondary-800 dark:text-white">A</span>:
                                {p.presensiRingkasan.alpa}
                              </td>
                              <td class="py-3 px-5 text-center">{p.presensiRingkasan.total}</td>
                            </tr>
                          )}
                        </For>
                      </>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <h2 class="mt-2 text-lg font-bold text-secondary-900 dark:text-white">B. Bimbingan Akademik</h2>

          <div
            id="bkd-b1"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">B1. Rekap Bimbingan</h3>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Tanggal Bimbingan</th>
                    <th class="py-3 px-5 text-center">Jumlah Sesi</th>
                    <th class="py-3 px-5">Daftar Mahasiswa</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={rekapBimbingan()}
                    fallback={
                      <tr>
                        <td colspan="3" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada data bimbingan
                        </td>
                      </tr>
                    }
                  >
                    {(r) => (
                      <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                        <td class="py-3 px-5 font-semibold text-secondary-800 dark:text-white">{r.tanggal}</td>
                        <td class="py-3 px-5 text-center">
                          <span class="px-2 py-0.5 rounded-full text-caption font-bold bg-blue-50 text-blue-700">
                            {r.jumlahSesi}
                          </span>
                        </td>
                        <td class="py-3 px-5 text-secondary-500 dark:text-secondary-300">{r.daftarMahasiswa}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>

          <div
            id="bkd-b2"
            class="scroll-mt-24 bg-white dark:bg-secondary-900 border border-secondary-100 dark:border-secondary-800 rounded-2xl overflow-hidden"
          >
            <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800">
              <h3 class="text-base font-bold text-secondary-800 dark:text-white">B2. Riwayat Bimbingan</h3>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-table border-collapse">
                <thead>
                  <tr class="border-b border-secondary-100 text-secondary-400 dark:text-secondary-200 uppercase text-fine font-semibold bg-secondary-50/50 dark:bg-secondary-800">
                    <th class="py-3 px-5">Tanggal Bimbingan</th>
                    <th class="py-3 px-5">NIM</th>
                    <th class="py-3 px-5">Nama Mahasiswa</th>
                    <th class="py-3 px-5">Topik Bimbingan</th>
                  </tr>
                </thead>
                <tbody>
                  <For
                    each={rincianBimbingan()}
                    fallback={
                      <tr>
                        <td colspan="4" class="text-center py-8 text-secondary-400 dark:text-secondary-300">
                          Tidak ada data bimbingan
                        </td>
                      </tr>
                    }
                  >
                    {(r) => (
                      <tr class="border-b border-secondary-50 hover:bg-secondary-50/30 dark:hover:bg-secondary-800/30">
                        <td class="py-3 px-5 font-semibold text-secondary-800 dark:text-white">{r.tanggal}</td>
                        <td class="py-3 px-5">{r.nim}</td>
                        <td class="py-3 px-5 font-semibold text-secondary-800 dark:text-white">{r.nama}</td>
                        <td class="py-3 px-5 text-secondary-500 dark:text-secondary-300">{r.topik}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </div>
        </Show>

        <Modal
          isOpen={distribusiOpen()}
          title="Distribusi Kredit BAP Praktikum"
          onClose={() => setDistribusiOpen(false)}
          maxWidth="xl"
        >
          <p class="mb-4 text-sm text-secondary-600 dark:text-secondary-300">
            Tetapkan kredit penuh (mode PENUH) BAP praktikum sebuah rombel kepada dosen pengampu kelas induk. Perubahan
            akan mencabut TTE BKD yang sudah terbit agar ditandatangani ulang.
          </p>
          <Show
            when={!distribusiList.loading}
            fallback={<p class="py-8 text-center text-sm text-secondary-400">Memuat daftar rombel...</p>}
          >
            <div class="flex flex-col gap-3">
              <For
                each={distribusiList() || []}
                fallback={
                  <p class="py-8 text-center text-sm text-secondary-400">
                    Tidak ada rombel praktikum pada periode ini.
                  </p>
                }
              >
                {(item) => (
                  <div class="rounded-2xl border border-secondary-200 p-4 dark:border-secondary-700">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <p class="text-sm font-bold text-secondary-900 dark:text-white">
                          {item.namaMk}{' '}
                          <span class="font-normal text-secondary-500 dark:text-secondary-300">({item.kode})</span>
                        </p>
                        <p class="text-caption text-secondary-500 dark:text-secondary-300">
                          Kelas {item.namaKelas} · Group {item.namaGroup} · Instruktur: {item.instrukturNama || '-'}
                        </p>
                        <p class="mt-1 text-caption">
                          <Show
                            when={item.distribusi}
                            fallback={
                              <span class="rounded-full bg-secondary-100 px-2 py-0.5 font-semibold text-secondary-600 dark:bg-secondary-800 dark:text-secondary-300">
                                Kredit default: Instruktur / Pengisi BAP
                              </span>
                            }
                          >
                            <span class="rounded-full bg-action-50 px-2 py-0.5 font-semibold text-action dark:bg-action-950/40 dark:text-action-ondark">
                              Kredit penuh ke: {item.distribusi?.dosenPengampuNama || '-'}
                            </span>
                          </Show>
                        </p>
                      </div>
                      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <select
                          aria-label={`Pilih dosen pengampu untuk ${item.namaMk} ${item.namaGroup}`}
                          value={String(pengampuValueFor(item))}
                          onChange={(e) => {
                            const val = Number(e.currentTarget.value);
                            setPengampuPilih((prev) => ({ ...prev, [item.rombelId]: val }));
                          }}
                          class="rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
                        >
                          <For each={item.pengampu} fallback={<option value="">Belum ada dosen pengampu</option>}>
                            {(d) => <option value={String(d.dosenId)}>{d.nama}</option>}
                          </For>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleSetDistribusi(item)}
                          disabled={distribusiBusyId() === item.rombelId || item.pengampu.length === 0}
                          class="rounded-full bg-action px-4 py-2 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50"
                        >
                          {distribusiBusyId() === item.rombelId ? 'Memproses...' : 'Kredit ke Pengampu'}
                        </button>
                        <Show when={item.distribusi}>
                          <button
                            type="button"
                            onClick={() => handleCabutDistribusi(item)}
                            disabled={distribusiBusyId() === item.rombelId}
                            class="rounded-full border border-secondary-300 px-4 py-2 text-sm font-semibold text-secondary-700 transition-all hover:border-danger-400 hover:text-danger-600 active:scale-95 disabled:opacity-50 dark:border-secondary-600 dark:text-secondary-200"
                          >
                            Cabut
                          </button>
                        </Show>
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </Modal>

        <Modal isOpen={cancelOpen()} title="Batalkan Tanda Tangan Digital BKD" onClose={() => setCancelOpen(false)}>
          <p id="bkd-cancel-reason-help" class="mb-3 text-sm text-secondary-600 dark:text-secondary-300">
            Tanda tangan digital akan dibatalkan dan BKD perlu ditandatangani ulang. Tuliskan alasan pembatalan (minimal
            3 karakter) untuk jejak audit.
          </p>
          <label
            for="bkd-cancel-reason"
            class="mb-1 block text-sm font-semibold text-secondary-700 dark:text-secondary-200"
          >
            Alasan Pembatalan
          </label>
          <textarea
            id="bkd-cancel-reason"
            aria-describedby="bkd-cancel-reason-help"
            value={cancelReason()}
            onInput={(e) => setCancelReason(e.currentTarget.value)}
            rows={3}
            maxLength={500}
            placeholder="Contoh: data BAP perlu diperbaiki sebelum diajukan"
            class="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-800 dark:border-secondary-700 dark:bg-secondary-900 dark:text-white"
          />
          <div class="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelOpen(false)}
              disabled={cancelBusy()}
              class="rounded-full border border-secondary-300 px-4 py-2 text-sm font-semibold text-secondary-700 transition-all hover:bg-secondary-50 active:scale-95 disabled:opacity-50 dark:border-secondary-600 dark:text-secondary-200"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleCancelSignature}
              disabled={cancelBusy() || cancelReason().trim().length < 3}
              class="rounded-full bg-danger-600 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-danger-700 active:scale-95 disabled:opacity-50"
            >
              {cancelBusy() ? 'Memproses...' : 'Batalkan Tanda Tangan'}
            </button>
          </div>
        </Modal>
      </div>
    </MainLayout>
  );
}
