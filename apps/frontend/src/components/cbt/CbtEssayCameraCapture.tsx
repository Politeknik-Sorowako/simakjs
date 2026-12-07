import { createSignal, onCleanup, Show } from 'solid-js';
import { API_URL } from '../../utils/api';
import {
  assessPhotoQuality,
  type CbtCapturedPhoto,
  type CbtPhotoQuality,
  capturePhotoFromStream,
  photoToFile,
  rotatePhoto,
} from '../../utils/cbt-camera';
import { CbtDialogModal, createCbtDialog } from './CbtDialogModal';

export interface CbtEssayCameraAttachment {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  source: 'CAMERA_REAR' | 'CAMERA_FRONT' | 'WEBCAM' | 'SCANNER' | 'UPLOAD';
  capturedAt: string;
  blurScore?: number | null;
}

export interface CbtEssayCameraCaptureProps {
  attemptId: number;
  questionId: number;
  sessionToken?: string;
  deviceFingerprint?: string;
  disabled?: boolean;
  onUploaded: (attachment: CbtEssayCameraAttachment) => void | Promise<void>;
}

type CameraState = 'idle' | 'requesting' | 'streaming' | 'reviewing' | 'uploading';

export function CbtEssayCameraCapture(props: CbtEssayCameraCaptureProps) {
  const cbtDialog = createCbtDialog();
  const [isOpen, setIsOpen] = createSignal(false);
  const [state, setState] = createSignal<CameraState>('idle');
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null);
  const [photo, setPhoto] = createSignal<CbtCapturedPhoto | null>(null);
  const [pendingFile, setPendingFile] = createSignal<File | null>(null);
  const [quality, setQuality] = createSignal<CbtPhotoQuality | null>(null);
  const [devices, setDevices] = createSignal<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = createSignal<string | null>(null);
  const [facingMode, setFacingMode] = createSignal<'environment' | 'user'>('environment');
  const [isTouchDevice, setIsTouchDevice] = createSignal(false);

  let stream: MediaStream | null = null;
  let videoRef: HTMLVideoElement | undefined;
  let fileInputRef: HTMLInputElement | undefined;

  const stopStream = () => {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    if (videoRef) videoRef.srcObject = null;
  };

  const dispatchCameraEvent = (name: 'cbt:camera-start' | 'cbt:camera-end') => {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name));
  };

  const closeModal = () => {
    stopStream();
    dispatchCameraEvent('cbt:camera-end');
    setIsOpen(false);
    setState('idle');
    setPhoto(null);
    setPendingFile(null);
    setQuality(null);
    setErrorMessage(null);
  };

  const listDevices = async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((device) => device.kind === 'videoinput');
      setDevices(videoInputs);
      if (!activeDeviceId() && videoInputs[0]) setActiveDeviceId(videoInputs[0].deviceId);
    } catch {
      setDevices([]);
    }
  };

  const startCamera = async (options?: { deviceId?: string; facing?: 'environment' | 'user' }) => {
    setErrorMessage(null);
    setState('requesting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Perangkat ini tidak mendukung akses kamera langsung.');
      }
      stopStream();
      const requestedFacing = options?.facing || facingMode();
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: options?.deviceId
          ? { deviceId: { exact: options.deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
      };
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef) {
        videoRef.srcObject = stream;
        await videoRef.play().catch(() => undefined);
      }
      setState('streaming');
      await listDevices();
    } catch (error) {
      // Fallback terakhir: minta kamera apa pun yang tersedia (desktop tanpa
      // kamera belakang, atau constraint facingMode tidak didukung).
      if (!options?.deviceId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          if (videoRef) {
            videoRef.srcObject = stream;
            await videoRef.play().catch(() => undefined);
          }
          setState('streaming');
          await listDevices();
          return;
        } catch {
          // lanjut ke pesan error di bawah
        }
      }
      stopStream();
      setState('idle');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Kamera tidak dapat dibuka. Gunakan opsi unggah/pindai sebagai alternatif.',
      );
    }
  };

  const openCamera = async () => {
    if (props.disabled) return;
    setIsOpen(true);
    dispatchCameraEvent('cbt:camera-start');
    if (typeof window !== 'undefined') {
      setIsTouchDevice(window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
    }
    await startCamera();
  };

  const switchCamera = async () => {
    const nextFacing = facingMode() === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setActiveDeviceId(null);
    await startCamera({ facing: nextFacing });
  };

  const capture = async () => {
    if (!stream) return;
    try {
      const captured = await capturePhotoFromStream(stream, videoRef);
      const assessment = await assessPhotoQuality(captured);
      setPhoto(captured);
      setQuality(assessment);
      setPendingFile(null);
      setState('reviewing');
    } catch (error) {
      cbtDialog.alert({
        title: 'Gagal Mengambil Foto',
        message: error instanceof Error ? error.message : 'Kamera belum siap. Coba lagi.',
        variant: 'danger',
      });
    }
  };

  const retake = async () => {
    setPhoto(null);
    setPendingFile(null);
    setQuality(null);
    setState('streaming');
    if (!stream) await startCamera();
  };

  const rotate = async () => {
    const current = photo();
    if (!current) return;
    try {
      const rotated = await rotatePhoto(current, 90);
      const assessment = await assessPhotoQuality(rotated);
      setPhoto(rotated);
      setQuality(assessment);
    } catch {
      // Abaikan; peserta tetap bisa memakai foto apa adanya.
    }
  };

  const handleFilePicked = async (file: File) => {
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!isImage) {
      // PDF scanner langsung diunggah tanpa pratinjau gambar.
      setPendingFile(file);
      setPhoto(null);
      setQuality(null);
      setState('reviewing');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Gagal membaca gambar.'));
        img.src = dataUrl;
      });
      const captured = { dataUrl, width: image.width, height: image.height };
      const assessment = await assessPhotoQuality(captured);
      setPhoto(captured);
      setQuality(assessment);
      setPendingFile(file);
      setState('reviewing');
    } catch (error) {
      cbtDialog.alert({
        title: 'Gagal Membaca Berkas',
        message: error instanceof Error ? error.message : 'Berkas gambar tidak valid.',
        variant: 'danger',
      });
    }
  };

  const source = (): CbtEssayCameraAttachment['source'] => {
    if (pendingFile() && !photo()) return 'SCANNER';
    if (state() === 'reviewing' && pendingFile()) return 'SCANNER';
    if (isTouchDevice()) return facingMode() === 'environment' ? 'CAMERA_REAR' : 'CAMERA_FRONT';
    return 'WEBCAM';
  };

  const usePhoto = async () => {
    if (state() === 'uploading') return;
    setState('uploading');
    try {
      const currentPhoto = photo();
      const file =
        pendingFile() ||
        (currentPhoto ? photoToFile(currentPhoto, `jawaban-${props.questionId}-${Date.now()}.jpg`) : null);
      if (!file) throw new Error('Tidak ada foto yang dipilih.');

      const formData = new FormData();
      formData.append('file', file);
      formData.append('attemptId', String(props.attemptId));
      formData.append('questionId', String(props.questionId));
      formData.append('source', source());
      if (props.sessionToken) formData.append('sessionToken', props.sessionToken);
      if (props.deviceFingerprint) formData.append('deviceFingerprint', props.deviceFingerprint);
      if (currentPhoto) {
        formData.append('width', String(currentPhoto.width));
        formData.append('height', String(currentPhoto.height));
      }
      const blur = quality()?.blurScore;
      if (blur != null) formData.append('blurScore', String(blur));

      const res = await fetch(`${API_URL}/cbt/portal/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(props.sessionToken ? { 'x-cbt-session-token': props.sessionToken } : {}),
          ...(props.deviceFingerprint ? { 'x-cbt-device-id': props.deviceFingerprint } : {}),
        },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah foto jawaban.');

      await props.onUploaded(json.attachment);
      closeModal();
    } catch (error) {
      cbtDialog.alert({
        title: 'Gagal Mengunggah Foto',
        message: error instanceof Error ? error.message : 'Gagal mengunggah foto jawaban.',
        variant: 'danger',
      });
      setState('reviewing');
    }
  };

  onCleanup(() => {
    stopStream();
    dispatchCameraEvent('cbt:camera-end');
  });

  return (
    <>
      <button
        type="button"
        disabled={props.disabled}
        onClick={openCamera}
        class="px-2.5 py-1.5 rounded-lg text-caption font-semibold text-action bg-action/10 hover:bg-action/20 active:scale-95 transition-all disabled:opacity-40 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
        title="Ambil foto jawaban dengan kamera perangkat"
      >
        <span>📷 Kamera</span>
      </button>

      <Show when={isOpen()}>
        <div class="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div class="w-full max-w-3xl max-h-[96vh] bg-white dark:bg-secondary-900 rounded-2xl sm:rounded-3xl border border-secondary-200 dark:border-secondary-700 shadow-2xl flex flex-col overflow-hidden">
            <div class="px-4 py-3 border-b border-secondary-200 dark:border-secondary-700 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 class="text-subheadline font-bold text-secondary-900 dark:text-secondary-100 flex items-center gap-2">
                  <span>📷</span> Foto Jawaban Esai
                </h3>
                <p class="text-[11px] text-secondary-500 dark:text-secondary-400">
                  {state() === 'reviewing'
                    ? 'Periksa kejelasan foto sebelum digunakan.'
                    : 'Posisikan seluruh lembar jawaban di dalam bingkai.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                class="w-9 h-9 rounded-full bg-secondary-100 dark:bg-secondary-800 text-secondary-600 dark:text-secondary-300 hover:bg-secondary-200 dark:hover:bg-secondary-700 font-bold active:scale-95 transition"
                title="Tutup kamera"
              >
                ✕
              </button>
            </div>

            <div class="flex-1 min-h-0 bg-secondary-950 relative overflow-hidden">
              <Show when={state() !== 'reviewing'}>
                <video
                  ref={videoRef}
                  autoplay
                  playsinline
                  muted
                  class="w-full h-full max-h-[62vh] object-contain bg-black"
                />
                <Show when={state() === 'requesting'}>
                  <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white bg-black/60">
                    <span class="w-8 h-8 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span class="text-caption font-semibold">Membuka kamera...</span>
                  </div>
                </Show>
                <Show when={state() === 'streaming'}>
                  <div class="pointer-events-none absolute inset-6 sm:inset-10 border-2 border-white/70 rounded-2xl" />
                  <div class="absolute bottom-3 left-0 right-0 flex items-center justify-center gap-2 px-3">
                    <Show when={devices().length > 1 || isTouchDevice()}>
                      <button
                        type="button"
                        onClick={switchCamera}
                        class="px-3 py-2 rounded-full bg-white/90 text-secondary-900 text-caption font-bold hover:bg-white active:scale-95 transition"
                      >
                        🔄 Ganti Kamera
                      </button>
                    </Show>
                    <button
                      type="button"
                      onClick={capture}
                      class="px-6 py-3 rounded-full bg-white text-secondary-900 text-body font-bold shadow-lg hover:bg-secondary-100 active:scale-95 transition"
                    >
                      ● Jepret
                    </button>
                  </div>
                </Show>
              </Show>

              <Show when={state() === 'reviewing'}>
                <div class="w-full h-full max-h-[62vh] overflow-auto bg-black flex items-center justify-center">
                  <Show
                    when={photo()}
                    fallback={
                      <div class="p-8 text-center text-white space-y-2">
                        <div class="text-4xl">📎</div>
                        <p class="text-caption font-semibold">{pendingFile()?.name}</p>
                        <p class="text-[11px] text-white/70">Pratinjau PDF tidak tersedia. Pastikan berkas benar.</p>
                      </div>
                    }
                  >
                    {(current) => (
                      <img
                        src={current().dataUrl}
                        alt="Pratinjau jawaban"
                        class="max-w-full max-h-[62vh] object-contain"
                      />
                    )}
                  </Show>
                </div>
                <div class="absolute top-3 left-3 right-3 flex flex-wrap gap-2">
                  <Show when={quality()?.isBlurry}>
                    <span class="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                      ⚠️ Foto tampak buram
                    </span>
                  </Show>
                  <Show when={quality()?.lowResolution}>
                    <span class="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                      ⚠️ Resolusi rendah
                    </span>
                  </Show>
                  <Show when={quality()?.lowLight}>
                    <span class="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                      ⚠️ Kurang cahaya
                    </span>
                  </Show>
                  <Show when={quality()?.tooBright}>
                    <span class="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold">
                      ⚠️ Terlalu terang
                    </span>
                  </Show>
                </div>
              </Show>

              <Show when={errorMessage()}>
                <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white bg-black/80">
                  <div class="text-4xl">🚫</div>
                  <p class="text-caption font-semibold max-w-md">{errorMessage()}</p>
                  <div class="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => startCamera()}
                      class="px-4 py-2 rounded-full bg-white text-secondary-900 text-caption font-bold active:scale-95 transition"
                    >
                      Coba Lagi
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef?.click()}
                      class="px-4 py-2 rounded-full bg-action text-white text-caption font-bold active:scale-95 transition"
                    >
                      Pilih Berkas / Pindai
                    </button>
                  </div>
                </div>
              </Show>
            </div>

            <div class="px-4 py-3 border-t border-secondary-200 dark:border-secondary-700 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => fileInputRef?.click()}
                class="px-3 py-2 rounded-full text-caption font-semibold text-secondary-700 dark:text-secondary-200 bg-secondary-100 dark:bg-secondary-800 hover:bg-secondary-200 dark:hover:bg-secondary-700 active:scale-95 transition"
              >
                📎 Pilih / Pindai Berkas
              </button>
              <div class="flex items-center gap-2">
                <Show when={state() === 'reviewing'}>
                  <button
                    type="button"
                    onClick={retake}
                    class="px-4 py-2 rounded-full text-caption font-semibold text-secondary-700 dark:text-secondary-200 bg-secondary-100 dark:bg-secondary-800 hover:bg-secondary-200 dark:hover:bg-secondary-700 active:scale-95 transition"
                  >
                    ↺ Ulangi
                  </button>
                  <Show when={photo()}>
                    <button
                      type="button"
                      onClick={rotate}
                      class="px-4 py-2 rounded-full text-caption font-semibold text-secondary-700 dark:text-secondary-200 bg-secondary-100 dark:bg-secondary-800 hover:bg-secondary-200 dark:hover:bg-secondary-700 active:scale-95 transition"
                    >
                      ⟳ Putar
                    </button>
                  </Show>
                  <button
                    type="button"
                    disabled={state() === 'uploading'}
                    onClick={usePhoto}
                    class="px-4 py-2 rounded-full bg-action text-white text-caption font-bold hover:bg-action-focus active:scale-95 transition disabled:opacity-50 flex items-center gap-2"
                  >
                    <Show when={state() === 'uploading'}>
                      <span class="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    </Show>
                    {state() === 'uploading' ? 'Mengunggah...' : 'Gunakan Foto'}
                  </button>
                </Show>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              class="hidden"
              onClick={() => {
                if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cbt:file-picker-start'));
              }}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) void handleFilePicked(file);
                e.currentTarget.value = '';
                if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cbt:file-picker-end'));
              }}
            />
          </div>
        </div>
      </Show>

      <CbtDialogModal dialog={cbtDialog.dialog()} onClose={cbtDialog.close} />
    </>
  );
}
