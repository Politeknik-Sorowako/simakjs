import { useParams } from '@solidjs/router';
import { createEffect, createMemo, createResource, createSignal, For, Show } from 'solid-js';
import logoPoliteknik from '../../assets/logo.png';
import { CbtDialogModal, createCbtDialog } from '../../components/cbt/CbtDialogModal';
import { Button } from '../../components/ui/Button';
import { API_URL } from '../../utils/api';

export interface ParticipantCardItem {
  id: number;
  nomorPeserta: string;
  namaLengkap: string;
  participantType: string;
  instansiAtauProdi: string | null;
  email: string | null;
  accessPin: string | null;
  isSimak: boolean;
}

export interface CardsData {
  schedule: {
    id: number;
    namaSesi: string;
    ruangan: string | null;
    waktuMulai: string;
    waktuSelesai: string;
    tokenRuang: string;
    durasiMenit: number;
    contextType: string;
  };
  exam: {
    id: number;
    kode: string;
    judul: string;
    passingGrade: number;
  };
  participants: ParticipantCardItem[];
}

export default function CbtParticipantCardsCetak() {
  const params = useParams();
  const scheduleId = () => Number(params.scheduleId);
  const cbtDialog = createCbtDialog();

  const [searchQuery, setSearchQuery] = createSignal('');
  const [filterMode, setFilterMode] = createSignal<'ALL' | 'NON_SIMAK' | 'WITH_PIN'>('ALL');
  const [isGenerating, setIsGenerating] = createSignal(false);
  const [copiedPinId, setCopiedPinId] = createSignal<number | null>(null);

  const [cardsResource, { refetch }] = createResource(scheduleId, async (id): Promise<CardsData | null> => {
    if (!id) return null;
    const token = localStorage.getItem('token');
    const res = await fetch(`${API_URL}/cbt/schedules/${id}/participants/cards`, {
      credentials: 'include',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) {
      throw new Error('Gagal memuat kartu peserta ujian CBT.');
    }
    const resJson = await res.json();
    return resJson.data || null;
  });

  const data = () => cardsResource();

  const handleGeneratePins = () => {
    const id = scheduleId();
    if (!id) return;

    cbtDialog.confirm({
      title: 'Generate PIN Peserta',
      message:
        'Generate PIN acak otomatis untuk semua peserta Non-SIMAK yang belum memiliki PIN? PIN dibuat 6 karakter acak.',
      variant: 'primary',
      confirmText: 'Generate PIN',
      onConfirm: async () => {
        setIsGenerating(true);
        try {
          const token = localStorage.getItem('token');
          const res = await fetch(`${API_URL}/cbt/schedules/${id}/participants/generate-pins`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ target: 'NON_SIMAK', overwriteExisting: false }),
          });
          const resJson = await res.json();
          if (!res.ok) throw new Error(resJson.error || 'Gagal men-generate PIN.');

          cbtDialog.alert({
            title: 'PIN Berhasil Digenerate',
            message: resJson.message || 'PIN berhasil digenerate.',
            variant: 'success',
          });
          await refetch();
        } catch (err: unknown) {
          cbtDialog.alert({
            title: 'Gagal Men-generate PIN',
            message: err instanceof Error ? err.message : 'Gagal men-generate PIN',
            variant: 'danger',
          });
        } finally {
          setIsGenerating(false);
        }
      },
    });
  };

  const handleDownloadCsv = async () => {
    const id = scheduleId();
    if (!id) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${id}/participants/export-pins`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (!res.ok) throw new Error('Gagal mengunduh CSV PIN.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daftar-pin-cbt-sesi-${id}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      cbtDialog.alert({
        title: 'Gagal Mengunduh File',
        message: err instanceof Error ? err.message : 'Gagal mengunduh CSV PIN',
        variant: 'danger',
      });
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleClose = () => {
    if (window.opener) {
      window.close();
    } else {
      window.history.back();
    }
  };

  const handleCopyPin = (pin: string, id: number) => {
    navigator.clipboard.writeText(pin);
    setCopiedPinId(id);
    setTimeout(() => setCopiedPinId(null), 2000);
  };

  const filteredParticipants = createMemo(() => {
    const list = data()?.participants || [];
    const q = searchQuery().trim().toLowerCase();
    const mode = filterMode();

    return list.filter((p) => {
      if (mode === 'NON_SIMAK' && p.isSimak) return false;
      if (mode === 'WITH_PIN' && (!p.accessPin || p.accessPin.trim().length === 0)) return false;

      if (q) {
        const match =
          p.namaLengkap.toLowerCase().includes(q) ||
          p.nomorPeserta.toLowerCase().includes(q) ||
          (p.instansiAtauProdi && p.instansiAtauProdi.toLowerCase().includes(q)) ||
          (p.accessPin && p.accessPin.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });
  });

  const formatDateWita = (isoStr: string) => {
    if (!isoStr) return '-';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Makassar',
      });
    } catch {
      return isoStr;
    }
  };

  const totalCount = () => data()?.participants.length || 0;
  const nonSimakCount = () => (data()?.participants || []).filter((p) => !p.isSimak).length;
  const missingPinCount = () =>
    (data()?.participants || []).filter((p) => !p.isSimak && (!p.accessPin || p.accessPin.trim().length === 0)).length;

  return (
    <div class="min-h-screen bg-parchment dark:bg-secondary-950 text-secondary-800 dark:text-secondary-100 antialiased p-3 sm:p-6 print:min-h-0 print:bg-white print:p-0 print:text-black">
      {/* Print Page Setup CSS */}
      <style>{`
        @page {
          size: A4 portrait;
          margin: 8mm 8mm 8mm 8mm;
        }
        @media print {
          body {
            background-color: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-card-item {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Floating Control Toolbar (Hidden in Print) */}
      <div class="max-w-5xl mx-auto mb-6 bg-white/95 dark:bg-secondary-900/95 backdrop-blur-md rounded-2xl p-4 shadow-sm border border-secondary-200 dark:border-secondary-800 flex flex-col md:flex-row md:items-center justify-between gap-4 sticky top-3 z-40 print:hidden">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-action/10 text-action flex items-center justify-center font-bold text-xl border border-action/20">
            🖨️
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-sm sm:text-base font-bold text-secondary-900 dark:text-white">
                Cetak Kartu Peserta Ujian CBT
              </h1>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-action/10 text-action">
                Halaman Cetak Mandiri
              </span>
            </div>
            <p class="text-xs text-secondary-500 mt-0.5 truncate max-w-xl">
              {data()?.schedule.namaSesi || 'Memuat sesi...'} • [{data()?.exam.kode || 'EXAM'}] {data()?.exam.judul} •
              Ruang: {data()?.schedule.ruangan || 'Online / Lab CBT'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div class="flex items-center gap-2 flex-wrap justify-end">
          <Show when={missingPinCount() > 0}>
            <Button
              size="sm"
              onClick={handleGeneratePins}
              disabled={isGenerating()}
              class="rounded-full text-xs font-semibold bg-purple-600 text-white hover:bg-purple-700 active:scale-95 shadow-xs flex items-center gap-1.5"
            >
              <span>🔑</span>
              <span>{isGenerating() ? 'Meng-generate...' : `Generate PIN (${missingPinCount()})`}</span>
            </Button>
          </Show>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownloadCsv}
            class="rounded-full text-xs font-semibold flex items-center gap-1.5 active:scale-95"
            title="Unduh daftar nomor peserta, nama, dan PIN dalam berkas CSV"
          >
            <span>📥</span>
            <span>Unduh CSV PIN</span>
          </Button>

          <Button
            size="sm"
            onClick={handlePrint}
            class="rounded-full text-xs font-semibold bg-action text-white hover:bg-action-focus active:scale-95 shadow-xs flex items-center gap-1.5 px-4"
          >
            <span>🖨️</span>
            <span>Cetak Sekarang</span>
          </Button>

          <button
            type="button"
            onClick={handleClose}
            class="p-2 rounded-full text-secondary-400 hover:text-secondary-600 hover:bg-secondary-100 dark:hover:bg-secondary-800 transition text-sm font-bold"
            title="Tutup Halaman Cetak"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Filter and Search Bar (Hidden in Print) */}
      <div class="max-w-5xl mx-auto mb-6 bg-white dark:bg-secondary-900 rounded-2xl p-3 shadow-xs border border-secondary-200 dark:border-secondary-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs print:hidden">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="font-semibold text-secondary-500 mr-1">Filter Peserta:</span>
          <button
            type="button"
            onClick={() => setFilterMode('ALL')}
            class={`px-3 py-1.5 rounded-full font-semibold transition ${
              filterMode() === 'ALL'
                ? 'bg-action text-white shadow-xs'
                : 'bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 border border-secondary-200 dark:border-secondary-700'
            }`}
          >
            Semua ({totalCount()})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('NON_SIMAK')}
            class={`px-3 py-1.5 rounded-full font-semibold transition ${
              filterMode() === 'NON_SIMAK'
                ? 'bg-action text-white shadow-xs'
                : 'bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 border border-secondary-200 dark:border-secondary-700'
            }`}
          >
            Non-SIMAK ({nonSimakCount()})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('WITH_PIN')}
            class={`px-3 py-1.5 rounded-full font-semibold transition ${
              filterMode() === 'WITH_PIN'
                ? 'bg-action text-white shadow-xs'
                : 'bg-secondary-50 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 border border-secondary-200 dark:border-secondary-700'
            }`}
          >
            Memiliki PIN ({data()?.participants.filter((p) => !!p.accessPin).length || 0})
          </button>
        </div>

        <div class="relative w-full sm:w-64">
          <input
            type="text"
            value={searchQuery()}
            onInput={(e) => setSearchQuery(e.currentTarget.value)}
            placeholder="Cari nama, NIM, PIN..."
            class="w-full pl-8 pr-7 py-1.5 text-xs rounded-full border border-secondary-200 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-800 text-secondary-800 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-action"
          />
          <span class="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-secondary-400">
            🔍
          </span>
          <Show when={searchQuery()}>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              class="absolute inset-y-0 right-0 pr-2.5 flex items-center text-secondary-400 hover:text-secondary-600"
            >
              ✕
            </button>
          </Show>
        </div>
      </div>

      {/* Main Document Body (Printable Area) */}
      <div class="max-w-5xl mx-auto bg-white dark:bg-secondary-900 rounded-3xl p-6 sm:p-8 shadow-sm border border-secondary-200 dark:border-secondary-800 print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none print:bg-white">
        <Show
          when={!cardsResource.loading}
          fallback={
            <div class="py-20 text-center text-secondary-400 text-caption flex flex-col items-center justify-center gap-2">
              <span class="animate-spin text-2xl">⏳</span>
              <span>Memuat data kartu peserta ujian CBT...</span>
            </div>
          }
        >
          <Show when={cardsResource.error}>
            <div class="py-12 text-center text-red-600 dark:text-red-400 text-sm">
              <p class="font-bold">Gagal memuat kartu ujian:</p>
              <p class="mt-1">
                {cardsResource.error instanceof Error ? cardsResource.error.message : 'Kesalahan jaringan.'}
              </p>
              <Button size="sm" variant="secondary" onClick={() => refetch()} class="mt-4 rounded-full">
                Coba Muat Ulang
              </Button>
            </div>
          </Show>

          <Show when={!cardsResource.error && filteredParticipants().length === 0}>
            <div class="py-16 text-center text-secondary-400 text-caption space-y-2">
              <p>Tidak ada kartu peserta yang sesuai dengan kriteria filter atau pencarian.</p>
              <button
                type="button"
                onClick={() => {
                  setFilterMode('ALL');
                  setSearchQuery('');
                }}
                class="text-action hover:underline font-semibold"
              >
                Tampilkan Seluruh Peserta
              </button>
            </div>
          </Show>

          <Show when={!cardsResource.error && filteredParticipants().length > 0}>
            {/* Grid Kartu: 2 Kolom per Lembar A4 */}
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3.5">
              <For each={filteredParticipants()}>
                {(p) => (
                  <div class="print-card-item relative p-4 rounded-2xl bg-white dark:bg-secondary-800/80 border-2 border-dashed border-secondary-300 dark:border-secondary-700 print:border-slate-800 flex flex-col justify-between shadow-xs print:shadow-none print:p-3.5 print:bg-white print:text-black">
                    {/* Header Kartu */}
                    <div>
                      <div class="flex items-center justify-between border-b border-secondary-200 dark:border-secondary-700 print:border-slate-800 pb-2 gap-2">
                        <div class="flex items-center gap-2">
                          <img src={logoPoliteknik} alt="Logo" class="w-8 h-8 object-contain print:invert-0" />
                          <div>
                            <div class="text-[9px] font-bold tracking-wider uppercase text-secondary-500 print:text-slate-600 leading-tight">
                              Politeknik Sorowako • SIMAK CBT
                            </div>
                            <div class="text-xs font-bold text-secondary-900 dark:text-white print:text-black leading-tight">
                              KARTU PESERTA UJIAN CBT
                            </div>
                          </div>
                        </div>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-action/10 text-action print:border print:border-slate-400 print:text-black">
                          {p.participantType}
                        </span>
                      </div>

                      {/* Informasi Sesi & Ujian */}
                      <div class="mt-2 text-[11px] text-secondary-600 dark:text-secondary-300 print:text-slate-700 leading-relaxed space-y-0.5">
                        <div class="truncate">
                          <span class="font-semibold text-secondary-800 dark:text-secondary-100 print:text-black">
                            Sesi:
                          </span>{' '}
                          {data()?.schedule.namaSesi}
                        </div>
                        <div class="truncate">
                          <span class="font-semibold text-secondary-800 dark:text-secondary-100 print:text-black">
                            Paket:
                          </span>{' '}
                          [{data()?.exam.kode}] {data()?.exam.judul}
                        </div>
                        <div class="flex items-center justify-between text-[10px] text-secondary-500 print:text-slate-600 pt-0.5">
                          <span>📍 {data()?.schedule.ruangan || 'Online / Lab CBT'}</span>
                          <span>⏳ Durasi: {data()?.schedule.durasiMenit || data()?.exam.passingGrade || 60}m</span>
                        </div>
                        <div class="text-[10px] text-secondary-500 print:text-slate-600">
                          📅 {formatDateWita(data()?.schedule.waktuMulai || '')} WITA
                        </div>
                      </div>

                      {/* Identitas Peserta (NIM / No Peserta & Nama) */}
                      <div class="mt-2.5 p-2.5 rounded-xl bg-secondary-50 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 print:bg-slate-50 print:border-slate-400">
                        <div class="text-[9px] uppercase font-bold text-secondary-400 print:text-slate-500 tracking-wider">
                          Nomor Peserta (NIM / No. Ujian):
                        </div>
                        <div class="text-sm font-bold font-mono text-secondary-900 dark:text-white print:text-black tracking-wide">
                          {p.nomorPeserta}
                        </div>
                        <div class="text-xs font-semibold text-secondary-800 dark:text-secondary-100 print:text-black mt-0.5">
                          {p.namaLengkap}
                        </div>
                        <Show when={p.instansiAtauProdi}>
                          <div class="text-[10px] text-secondary-500 print:text-slate-600 truncate mt-0.5">
                            {p.instansiAtauProdi}
                          </div>
                        </Show>
                      </div>
                    </div>

                    {/* Box PIN & Kredensial */}
                    <div class="mt-2.5 space-y-2">
                      <div class="p-2.5 rounded-xl border-2 border-action/40 bg-action/5 dark:bg-action/10 print:bg-slate-100 print:border-slate-800 flex items-center justify-between">
                        <div>
                          <div class="text-[9px] uppercase font-bold text-action dark:text-action-light print:text-slate-800 tracking-wider">
                            PIN Akses Masuk Portal:
                          </div>
                          <div class="text-base sm:text-lg font-mono font-bold text-secondary-900 dark:text-white print:text-black tracking-widest mt-0.5">
                            {p.accessPin ? (
                              p.accessPin
                            ) : p.isSimak ? (
                              <span class="text-xs font-sans font-medium text-secondary-600 print:text-slate-700 tracking-normal">
                                Gunakan Akun SIMAK
                              </span>
                            ) : (
                              <span class="text-xs font-sans text-amber-600 italic tracking-normal">
                                Belum di-generate
                              </span>
                            )}
                          </div>
                        </div>

                        <Show when={p.accessPin}>
                          <button
                            type="button"
                            onClick={() => handleCopyPin(p.accessPin!, p.id)}
                            class="px-2 py-1 rounded-md text-[10px] font-semibold bg-white dark:bg-secondary-700 text-secondary-700 dark:text-secondary-200 border border-secondary-200 dark:border-secondary-600 hover:bg-secondary-50 active:scale-95 transition print:hidden"
                            title="Salin PIN"
                          >
                            {copiedPinId() === p.id ? '✓ Disalin' : 'Salin PIN'}
                          </button>
                        </Show>
                      </div>

                      {/* Pemberitahuan Keamanan: Token Ruangan */}
                      <div class="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 print:bg-white print:border-slate-400 text-[10px] text-amber-900 dark:text-amber-200 print:text-black leading-tight space-y-0.5">
                        <div class="font-bold flex items-center gap-1">
                          <span>🔒</span>
                          <span>TOKEN RUANG: DIBAGIKAN DI RUANG UJIAN</span>
                        </div>
                        <p class="text-[9px] text-amber-800 dark:text-amber-300 print:text-slate-700">
                          Token akan dibagikan langsung oleh Pengawas di ruang ujian saat ujian siap dimulai.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>

      {/* Modal Dialog In-App */}
      <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
    </div>
  );
}
