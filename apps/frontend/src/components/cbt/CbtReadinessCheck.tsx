import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import { describeCbtCameraError } from '../../utils/cbt-camera-error';
import { isIosTouchDevice } from '../../utils/cbt-client-info';
import { type FullscreenCapability, isStandaloneDisplayMode } from '../../utils/cbt-fullscreen';
import { Button } from '../ui/Button';

type CheckTone = 'ok' | 'warn' | 'bad' | 'info';

interface CbtReadinessCheckProps {
  /** Hasil percobaan fullscreen; `checking` sebelum peserta menekan "Mulai". */
  fullscreenCapability: FullscreenCapability | 'checking';
  /** Aktif hanya bila sesi mewajibkan kamera. */
  requireCamera?: boolean;
  /** Dipakai tombol "Coba Lagi" pada perangkat yang menolak fullscreen. */
  onRequestFullscreen?: () => void;
}

const toneClass: Record<CheckTone, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  warn: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  bad: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
  info: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900',
};

function StatusPill(props: { tone: CheckTone; label: string }) {
  return (
    <span
      class={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${toneClass[props.tone]}`}
    >
      {props.label}
    </span>
  );
}

function CheckRow(props: { label: string; tone: CheckTone; value: string; hint?: string }) {
  return (
    <div class="flex flex-col gap-1 rounded-xl border border-secondary-200/70 bg-white/70 p-2.5 dark:border-secondary-700/70 dark:bg-secondary-900/40">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-semibold uppercase tracking-wide text-secondary-500 dark:text-secondary-400">
          {props.label}
        </span>
        <StatusPill tone={props.tone} label={props.value} />
      </div>
      <Show when={props.hint}>
        <span class="text-[11px] leading-snug text-secondary-500 dark:text-secondary-400">{props.hint}</span>
      </Show>
    </div>
  );
}

/**
 * Kartu pemeriksaan kesiapan perangkat sebelum ujian dimulai.
 *
 * Tidak pernah memblokir peserta: seluruh temuan bersifat informatif dengan
 * langkah perbaikan yang spesifik per platform. Fokus utama adalah iPhone/iPad
 * yang tidak memiliki Fullscreen API untuk elemen umum.
 */
export function CbtReadinessCheck(props: CbtReadinessCheckProps) {
  const [displayMode, setDisplayMode] = createSignal<'browser' | 'standalone'>('browser');
  const [storageOk, setStorageOk] = createSignal(true);
  const [online, setOnline] = createSignal(true);
  const [wakeLockOk, setWakeLockOk] = createSignal(true);
  const [isIos, setIsIos] = createSignal(false);
  const [cameraState, setCameraState] = createSignal<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [cameraError, setCameraError] = createSignal('');

  const probeStorage = () => {
    try {
      const key = '__cbt_probe__';
      localStorage.setItem(key, '1');
      const value = localStorage.getItem(key);
      localStorage.removeItem(key);
      return value === '1';
    } catch {
      return false;
    }
  };

  onMount(() => {
    setDisplayMode(isStandaloneDisplayMode() ? 'standalone' : 'browser');
    setStorageOk(probeStorage());
    setOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    setWakeLockOk(typeof navigator !== 'undefined' && 'wakeLock' in navigator);
    setIsIos(isIosTouchDevice());

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    onCleanup(() => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });
  });

  const fullscreenRow = (): { tone: CheckTone; value: string; hint: string } => {
    if (props.fullscreenCapability === 'checking') {
      return { tone: 'info', value: 'Belum diperiksa', hint: 'Akan diperiksa otomatis saat Anda menekan "Mulai".' };
    }
    if (props.fullscreenCapability === 'standalone') {
      return { tone: 'ok', value: 'Mode aplikasi', hint: 'Berjalan tanpa toolbar browser (setara layar penuh).' };
    }
    if (props.fullscreenCapability === 'entered') {
      return { tone: 'ok', value: 'Aktif', hint: 'Mode layar penuh browser berhasil diaktifkan.' };
    }
    if (props.fullscreenCapability === 'rejected') {
      return {
        tone: 'warn',
        value: 'Ditolak browser',
        hint: 'Browser menolak mode layar penuh. Ujian tetap berjalan dan tetap terpantau.',
      };
    }
    return {
      tone: isIos() ? 'info' : 'warn',
      value: 'Tidak didukung',
      hint: isIos()
        ? 'iPhone/iPad tidak menyediakan layar penuh untuk halaman web. Ujian tetap terpantau.'
        : 'Browser ini tidak menyediakan Fullscreen API. Jangan berpindah aplikasi selama ujian.',
    };
  };

  const testCamera = async () => {
    setCameraState('testing');
    setCameraError('');
    try {
      if (!window.isSecureContext) {
        throw new Error('Kamera hanya dapat diakses melalui koneksi HTTPS.');
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser ini tidak menyediakan akses kamera (mode tidak aman / browser tidak mendukung).');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false });
      stream.getTracks().forEach((track) => track.stop());
      setCameraState('ok');
    } catch (err: unknown) {
      setCameraState('error');
      setCameraError(describeCbtCameraError(err));
    }
  };

  return (
    <div class="mb-6 rounded-2xl border border-secondary-200/80 bg-secondary-50/70 p-4 dark:border-secondary-800 dark:bg-secondary-800/40">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div>
          <p class="text-caption font-bold text-secondary-900 dark:text-secondary-100">Kesiapan Perangkat</p>
          <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
            Periksa sebelum memulai agar tidak terkendala di tengah ujian.
          </p>
        </div>
        <StatusPill
          tone={online() && storageOk() ? 'ok' : 'warn'}
          label={online() && storageOk() ? 'Siap' : 'Perlu perhatian'}
        />
      </div>

      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <CheckRow
          label="Mode tampilan"
          tone={displayMode() === 'standalone' ? 'ok' : 'info'}
          value={displayMode() === 'standalone' ? 'Mode aplikasi' : 'Tab browser'}
          hint={
            displayMode() === 'standalone'
              ? 'Toolbar browser tidak tampil.'
              : 'Toolbar browser tetap terlihat — ini normal di iPhone.'
          }
        />
        <CheckRow label="Layar penuh" {...fullscreenRow()} />
        <CheckRow
          label="Koneksi"
          tone={online() ? 'ok' : 'bad'}
          value={online() ? 'Online' : 'Offline'}
          hint={online() ? undefined : 'Jawaban tetap disimpan lokal dan disinkronkan saat kembali online.'}
        />
        <CheckRow
          label="Penyimpanan"
          tone={storageOk() ? 'ok' : 'bad'}
          value={storageOk() ? 'Tersedia' : 'Terblokir'}
          hint={
            storageOk()
              ? undefined
              : 'Mode privat / penyimpanan diblokir. Jangan menutup atau memuat ulang halaman ujian.'
          }
        />
        <CheckRow
          label="Layar tetap menyala"
          tone={wakeLockOk() ? 'ok' : 'warn'}
          value={wakeLockOk() ? 'Didukung' : 'Terbatas'}
          hint={wakeLockOk() ? undefined : 'Atur Auto-Lock minimal 5 menit agar layar tidak mati saat mengerjakan.'}
        />
        <Show when={props.requireCamera}>
          <CheckRow
            label="Kamera"
            tone={cameraState() === 'ok' ? 'ok' : cameraState() === 'error' ? 'bad' : 'info'}
            value={
              cameraState() === 'ok'
                ? 'Siap'
                : cameraState() === 'error'
                  ? 'Gagal'
                  : cameraState() === 'testing'
                    ? 'Menguji...'
                    : 'Belum diuji'
            }
            hint={cameraState() === 'error' ? cameraError() : 'Ujian ini mewajibkan kamera pengawasan.'}
          />
        </Show>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-2">
        <Show when={props.requireCamera}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={cameraState() === 'testing'}
            onClick={() => void testCamera()}
          >
            Tes Kamera
          </Button>
        </Show>
        <Show when={props.fullscreenCapability === 'rejected' && props.onRequestFullscreen}>
          <Button type="button" variant="secondary" size="sm" onClick={() => props.onRequestFullscreen?.()}>
            Coba Layar Penuh
          </Button>
        </Show>
      </div>

      <Show when={isIos()}>
        <details class="group mt-3 rounded-xl border border-secondary-200/70 bg-white/60 dark:border-secondary-700/70 dark:bg-secondary-900/40">
          <summary class="cursor-pointer list-none px-3 py-2 text-[12px] font-semibold text-action dark:text-action-ondark">
            <span class="group-open:hidden">▸ </span>
            <span class="hidden group-open:inline">▾ </span>
            Cara mengaktifkan pengawasan setara (iPhone/iPad)
          </summary>
          <div class="space-y-3 border-t border-secondary-200/70 px-3 py-3 text-[12px] leading-relaxed text-secondary-600 dark:border-secondary-700/70 dark:text-secondary-300">
            <div>
              <p class="mb-1 font-bold text-secondary-800 dark:text-secondary-100">A. Guided Access (disarankan)</p>
              <ol class="list-decimal space-y-0.5 pl-4">
                <li>Buka kembali perangkat, lalu masuk ke Setelan → Aksesibilitas → Guided Access, dan aktifkan.</li>
                <li>Tetapkan sandi Guided Access agar hanya pengawas yang dapat mengakhiri.</li>
                <li>Buka halaman ujian ini di Safari, lalu klik tiga kali tombol samping (atau tombol Home).</li>
                <li>Tekan "Mulai" pada layar Guided Access, kemudian kerjakan ujian.</li>
              </ol>
              <p class="mt-1 text-[11px] text-secondary-500 dark:text-secondary-400">
                Guided Access mengunci perangkat pada satu aplikasi sehingga perpindahan aplikasi tidak mungkin
                dilakukan.
              </p>
            </div>
            <div>
              <p class="mb-1 font-bold text-secondary-800 dark:text-secondary-100">
                B. Mode aplikasi / Tambah ke Layar Utama (opsional)
              </p>
              <ol class="list-decimal space-y-0.5 pl-4">
                <li>Di Safari, ketuk ikon Bagikan, lalu pilih "Tambah ke Layar Utama" dan tekan "Tambah".</li>
                <li>Buka ikon SIMAK dari Layar Utama, lalu masuk dengan NIM + kata sandi atau PIN peserta.</li>
              </ol>
              <p class="mt-1 text-[11px] text-secondary-500 dark:text-secondary-400">
                Mode aplikasi menghilangkan toolbar browser. Gunakan Safari (bukan mode aplikasi) bila ujian mewajibkan
                kamera atau bila Anda masuk memakai Google SSO.
              </p>
            </div>
            <div>
              <p class="mb-1 font-bold text-secondary-800 dark:text-secondary-100">Hal yang tetap berjalan di iPhone</p>
              <ul class="list-disc space-y-0.5 pl-4">
                <li>Perpindahan aplikasi / tab tetap tercatat sebagai pelanggaran.</li>
                <li>Setiap halaman ujian diberi watermark nomor peserta dan nama.</li>
                <li>Tangkapan layar tidak dapat diblokir oleh browser apa pun di iOS.</li>
              </ul>
            </div>
          </div>
        </details>
      </Show>
    </div>
  );
}

/** Ringkasan status untuk banner ringkas di dalam ujian. */
export function fullscreenCapabilityLabel(capability: FullscreenCapability | 'checking'): string {
  switch (capability) {
    case 'entered':
      return 'Layar penuh aktif';
    case 'standalone':
      return 'Mode aplikasi';
    case 'rejected':
      return 'Layar penuh ditolak browser';
    case 'absent':
      return 'Layar penuh tidak tersedia di perangkat ini';
    default:
      return 'Layar penuh belum diperiksa';
  }
}
