import { isCbtKioskApp } from './cbt-kiosk';

/**
 * Menerjemahkan error `getUserMedia()` menjadi pesan yang bisa ditindaklanjuti
 * peserta — terutama di aplikasi kiosk, di mana izin kamera diberikan lewat
 * Pengaturan Android/iOS, bukan dialog browser.
 */
export function describeCbtCameraError(error: unknown): string {
  const name = typeof DOMException !== 'undefined' && error instanceof DOMException ? error.name : '';
  const raw = error instanceof Error ? error.message : '';
  const kiosk = isCbtKioskApp();

  if (name === 'NotAllowedError' || name === 'SecurityError' || /permission|denied|not allowed/i.test(raw)) {
    return kiosk
      ? 'Izin kamera ditolak. Buka Pengaturan perangkat → Aplikasi → SIMAK CBT Kiosk → Izin → Kamera, aktifkan, lalu ketuk Coba Lagi.'
      : 'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan browser/aplikasi, lalu ketuk Coba Lagi.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || /device not found|no camera/i.test(raw)) {
    return 'Kamera tidak ditemukan pada perangkat ini. Gunakan opsi unggah/pindai sebagai alternatif.';
  }
  if (name === 'NotReadableError' || /could not start|in use|track start/i.test(raw)) {
    return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut, lalu ketuk Coba Lagi.';
  }
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Kamera hanya dapat diakses melalui koneksi HTTPS.';
  }
  return raw || 'Kamera tidak dapat dibuka. Gunakan opsi unggah/pindai sebagai alternatif.';
}
