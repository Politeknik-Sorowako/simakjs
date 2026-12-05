/**
 * Memicu pemeriksaan service worker lebih awal saat pengguna masuk ke portal CBT.
 * Tujuannya agar peserta secepat mungkin menerima build terbaru (banner "Versi baru
 * tersedia" global akan muncul bila ada pembaruan). Tidak memblokir alur login.
 */
export function nudgeCbtClientUpdate(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .getRegistration()
    .then((registration) => registration?.update())
    .catch(() => {
      // Abaikan kegagalan jaringan/registrasi; pemeriksaan berkala tetap berjalan.
    });
}
