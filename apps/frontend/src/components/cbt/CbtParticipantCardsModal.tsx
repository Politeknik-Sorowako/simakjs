import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import logoPoliteknik from '../../assets/logo.png';
import { API_URL } from '../../utils/api';
import { Button } from '../ui/Button';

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

interface CbtParticipantCardsModalProps {
  show: boolean;
  scheduleId: number | null;
  onClose: () => void;
  onPinsUpdated?: () => void;
}

export function CbtParticipantCardsModal(props: CbtParticipantCardsModalProps) {
  const [data, setData] = createSignal<CardsData | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [searchQuery, setSearchQuery] = createSignal('');
  const [filterMode, setFilterMode] = createSignal<'ALL' | 'NON_SIMAK' | 'WITH_PIN'>('ALL');
  const [isGenerating, setIsGenerating] = createSignal(false);
  const [copiedPinId, setCopiedPinId] = createSignal<number | null>(null);

  const fetchCards = async () => {
    if (!props.scheduleId) return;
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${props.scheduleId}/participants/cards`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const resJson = await res.json();
      if (res.ok && resJson.data) {
        setData(resJson.data);
      }
    } catch (err: unknown) {
      console.error('Gagal memuat kartu peserta:', err);
    } finally {
      setLoading(false);
    }
  };

  createEffect(() => {
    if (props.show && props.scheduleId) {
      setSearchQuery('');
      setFilterMode('ALL');
      fetchCards();
    }
  });

  const handleGeneratePins = async () => {
    if (!props.scheduleId) return;
    if (
      !confirm(
        'Generate PIN acak otomatis untuk semua peserta Non-SIMAK yang belum memiliki PIN? PIN akan dibuat dengan format acak 6 karakter.',
      )
    ) {
      return;
    }

    setIsGenerating(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${props.scheduleId}/participants/generate-pins`, {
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

      alert(resJson.message || 'PIN berhasil digenerate.');
      await fetchCards();
      props.onPinsUpdated?.();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal men-generate PIN');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadCsv = async () => {
    if (!props.scheduleId) return;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/cbt/schedules/${props.scheduleId}/participants/export-pins`, {
        credentials: 'include',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (!res.ok) throw new Error('Gagal mengunduh CSV PIN.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `daftar-pin-cbt-sesi-${props.scheduleId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Gagal mengunduh CSV PIN');
    }
  };

  const handlePrint = () => {
    window.print();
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

  const nonSimakCount = () => (data()?.participants || []).filter((p) => !p.isSimak).length;
  const missingPinCount = () =>
    (data()?.participants || []).filter((p) => !p.isSimak && (!p.accessPin || p.accessPin.trim().length === 0)).length;

  return (
    <Show when={props.show}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto">
        <div class="relative w-full max-w-5xl rounded-3xl bg-pearl dark:bg-secondary-900 shadow-2xl border border-secondary-200 dark:border-secondary-800 overflow-hidden flex flex-col max-h-[95vh] print:max-h-none print:shadow-none print:border-none print:rounded-none">
          {/* Header Action Bar (Hidden during print) */}
          <div class="p-4 sm:p-5 border-b border-secondary-100 dark:border-secondary-800 bg-white dark:bg-secondary-900 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0 print:hidden">
            <div>
              <h3 class="text-base sm:text-lg font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                <span>🖨️</span>
                <span>Cetak Kartu Peserta Ujian CBT</span>
              </h3>
              <p class="text-xs text-secondary-500 mt-0.5">
                {data()?.schedule.namaSesi} • [{data()?.exam.kode}] {data()?.exam.judul} • Ruang:{' '}
                {data()?.schedule.ruangan || 'Online / Lab CBT'}
              </p>
            </div>

            <div class="flex items-center gap-2 flex-wrap">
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
                <span>Cetak Kartu Sekarang</span>
              </Button>

              <button
                type="button"
                onClick={props.onClose}
                class="text-secondary-400 hover:text-secondary-600 p-1.5 rounded-full hover:bg-secondary-100 dark:hover:bg-secondary-800 font-bold text-sm ml-1"
                title="Tutup"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Filter Bar (Hidden during print) */}
          <div class="px-5 py-3 border-b border-secondary-100 dark:border-secondary-800 bg-secondary-50/60 dark:bg-secondary-800/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shrink-0 print:hidden">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-semibold text-secondary-500 mr-1">Tampilkan:</span>
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                class={`px-3 py-1 rounded-full font-semibold transition ${
                  filterMode() === 'ALL'
                    ? 'bg-action text-white shadow-xs'
                    : 'bg-white dark:bg-secondary-800 text-secondary-600 border border-secondary-200 dark:border-secondary-700'
                }`}
              >
                Semua ({data()?.participants.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('NON_SIMAK')}
                class={`px-3 py-1 rounded-full font-semibold transition ${
                  filterMode() === 'NON_SIMAK'
                    ? 'bg-action text-white shadow-xs'
                    : 'bg-white dark:bg-secondary-800 text-secondary-600 border border-secondary-200 dark:border-secondary-700'
                }`}
              >
                Non-SIMAK ({nonSimakCount()})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('WITH_PIN')}
                class={`px-3 py-1 rounded-full font-semibold transition ${
                  filterMode() === 'WITH_PIN'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-white dark:bg-secondary-800 text-secondary-600 border border-secondary-200 dark:border-secondary-700'
                }`}
              >
                Punya PIN ({data()?.participants.filter((p) => p.accessPin).length || 0})
              </button>
            </div>

            <div class="relative w-full sm:w-64">
              <input
                type="text"
                placeholder="Cari nomor peserta, nama, prodi..."
                value={searchQuery()}
                onInput={(e) => setSearchQuery(e.currentTarget.value)}
                class="w-full pl-8 pr-7 py-1.5 rounded-full text-xs bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 focus:outline-none focus:ring-2 focus:ring-action"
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

          {/* Cards Container (Printable Area) */}
          <div class="flex-1 overflow-y-auto p-4 sm:p-6 print:overflow-visible print:p-0">
            <Show
              when={!loading()}
              fallback={
                <div class="p-16 text-center text-secondary-400 text-caption">Memuat data kartu peserta...</div>
              }
            >
              <Show
                when={filteredParticipants().length > 0}
                fallback={
                  <div class="p-16 text-center text-secondary-400 text-caption space-y-2">
                    <p>Tidak ada data kartu peserta yang sesuai dengan filter.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterMode('ALL');
                        setSearchQuery('');
                      }}
                      class="text-action hover:underline font-semibold"
                    >
                      Tampilkan Semua Peserta
                    </button>
                  </div>
                }
              >
                {/* Print Grid: 2 Kartu per baris, page-break clean */}
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-4 print:break-inside-avoid">
                  <For each={filteredParticipants()}>
                    {(p) => (
                      <div class="relative p-4 rounded-2xl bg-white dark:bg-secondary-800/80 border-2 border-secondary-200 dark:border-secondary-700 flex flex-col justify-between shadow-xs print:shadow-none print:border-slate-800 print:p-4 print:bg-white print:text-black print:break-inside-avoid print:page-break-inside-avoid">
                        {/* Header Kartu */}
                        <div>
                          <div class="flex items-center justify-between border-b border-secondary-200 dark:border-secondary-700 print:border-slate-800 pb-2.5 gap-2">
                            <div class="flex items-center gap-2">
                              <img src={logoPoliteknik} alt="Logo" class="w-8 h-8 object-contain print:invert-0" />
                              <div>
                                <div class="text-[10px] font-bold tracking-wider uppercase text-secondary-500 print:text-slate-600 leading-tight">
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

                          {/* Data Sesi & Jadwal */}
                          <div class="mt-2.5 text-[11px] text-secondary-600 dark:text-secondary-300 print:text-slate-700 leading-relaxed space-y-0.5">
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

                          {/* Identitas Peserta (Nomor & Nama) */}
                          <div class="mt-3 p-2.5 rounded-xl bg-secondary-50 dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 print:bg-slate-50 print:border-slate-400">
                            <div class="text-[9px] uppercase font-bold text-secondary-400 print:text-slate-500 tracking-wider">
                              Nomor Peserta (NIM / No. Ujian):
                            </div>
                            <div class="text-sm font-bold font-mono text-secondary-900 dark:text-white print:text-black tracking-wide">
                              {p.nomorPeserta}
                            </div>
                            <div class="text-xs font-semibold text-secondary-800 dark:text-secondary-100 print:text-black mt-1">
                              {p.namaLengkap}
                            </div>
                            <Show when={p.instansiAtauProdi}>
                              <div class="text-[10px] text-secondary-500 print:text-slate-600 truncate mt-0.5">
                                {p.instansiAtauProdi}
                              </div>
                            </Show>
                          </div>
                        </div>

                        {/* Box Kredensial & PIN Akses */}
                        <div class="mt-3 space-y-2">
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

                          {/* Pemberitahuan Penting: Token Dibagikan di Ruangan */}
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
        </div>
      </div>
    </Show>
  );
}
