export interface CbtCapturedPhoto {
  dataUrl: string;
  width: number;
  height: number;
}

export interface CbtPhotoQuality {
  width: number;
  height: number;
  blurScore: number;
  meanLuminance: number;
  isBlurry: boolean;
  lowResolution: boolean;
  lowLight: boolean;
  tooBright: boolean;
}

const MAX_EDGE = 2000;

function drawToCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia pada perangkat ini.');
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Mengambil foto dari stream kamera. Prioritas ImageCapture (resolusi penuh),
 * fallback ke frame video.
 */
export async function capturePhotoFromStream(
  stream: MediaStream,
  video?: HTMLVideoElement | null,
): Promise<CbtCapturedPhoto> {
  const track = stream.getVideoTracks()[0];

  // biome-ignore lint/suspicious/noExplicitAny: ImageCapture belum ada di sebagian browser
  const ImageCaptureCtor = (globalThis as any).ImageCapture;
  if (track && typeof ImageCaptureCtor === 'function') {
    try {
      const imageCapture = new ImageCaptureCtor(track);
      const blob = await imageCapture.takePhoto();
      const bitmap = await createImageBitmap(blob);
      const canvas = drawToCanvas(bitmap, bitmap.width, bitmap.height);
      bitmap.close?.();
      return {
        dataUrl: canvas.toDataURL('image/jpeg', 0.9),
        width: canvas.width,
        height: canvas.height,
      };
    } catch {
      // Fallback ke video di bawah (mis. Safari / kamera yang tidak mendukung takePhoto).
    }
  }

  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    throw new Error('Pratinjau kamera belum siap. Tunggu sebentar lalu coba lagi.');
  }

  const canvas = drawToCanvas(video, video.videoWidth, video.videoHeight);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Menilai ketajaman (variance of Laplacian), cahaya, dan resolusi foto.
 * Heuristik: tidak memblokir peserta, hanya memberi peringatan.
 */
export function assessPhotoQuality(photo: CbtCapturedPhoto): Promise<CbtPhotoQuality> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const sampleWidth = 320;
        const sampleHeight = Math.max(1, Math.round((image.height / image.width) * sampleWidth));
        const canvas = document.createElement('canvas');
        canvas.width = sampleWidth;
        canvas.height = sampleHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas tidak tersedia.');
        ctx.drawImage(image, 0, 0, sampleWidth, sampleHeight);
        const data = ctx.getImageData(0, 0, sampleWidth, sampleHeight).data;

        const gray = new Float32Array(sampleWidth * sampleHeight);
        let luminanceSum = 0;
        for (let i = 0; i < gray.length; i++) {
          const offset = i * 4;
          const value = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
          gray[i] = value;
          luminanceSum += value;
        }
        const meanLuminance = luminanceSum / gray.length;

        let sum = 0;
        let sumSq = 0;
        let count = 0;
        for (let y = 1; y < sampleHeight - 1; y++) {
          for (let x = 1; x < sampleWidth - 1; x++) {
            const idx = y * sampleWidth + x;
            const laplacian =
              4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - sampleWidth] - gray[idx + sampleWidth];
            sum += laplacian;
            sumSq += laplacian * laplacian;
            count++;
          }
        }
        const mean = count > 0 ? sum / count : 0;
        const variance = count > 0 ? sumSq / count - mean * mean : 0;
        const blurScore = Math.max(0, Math.round(variance));

        resolve({
          width: photo.width,
          height: photo.height,
          blurScore,
          meanLuminance,
          isBlurry: blurScore < 100,
          lowResolution: Math.max(photo.width, photo.height) < 1000,
          lowLight: meanLuminance < 40,
          tooBright: meanLuminance > 220,
        });
      } catch (error) {
        reject(error);
      }
    };
    image.onerror = () => reject(new Error('Gagal membaca foto.'));
    image.src = photo.dataUrl;
  });
}

export function rotatePhoto(photo: CbtCapturedPhoto, degrees: 90 | 180 | 270): Promise<CbtCapturedPhoto> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const radians = (degrees * Math.PI) / 180;
        const swap = degrees === 90 || degrees === 270;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? image.height : image.width;
        canvas.height = swap ? image.width : image.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas tidak tersedia.');
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(radians);
        ctx.drawImage(image, -image.width / 2, -image.height / 2);
        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.9),
          width: canvas.width,
          height: canvas.height,
        });
      } catch (error) {
        reject(error);
      }
    };
    image.onerror = () => reject(new Error('Gagal memutar foto.'));
    image.src = photo.dataUrl;
  });
}

export function photoToFile(photo: CbtCapturedPhoto, fileName: string): File {
  const [header, base64] = photo.dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(header)?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], fileName, { type: mime });
}
