# Aktivitas — Perbaikan Kompatibilitas Fullscreen CBT di iOS

Tanggal: 2026-12-07
Branch: `fix/cbt-ios-fullscreen-compat` (PR #745, sudah merge ke `development` dan deploy staging)
PR lanjutan: `fix/cbt-mobile-polish` (polish mobile + dokumentasi + CI)

## Konteks

Keluhan tersering pengguna CBT: **mode layar penuh gagal di perangkat iOS**, mayoritas iPhone.
Kebijakan ujian saat itu: **kamera tidak diwajibkan** dan **iPhone diizinkan** mengerjakan ujian.

## Akar masalah

1. `isLikelyIOSDesktopMode()` menolak fullscreen pada iPad yang memakai User-Agent macOS
   (default sejak iPadOS 13) — padahal iPad 16.4+ mendukung Fullscreen API.
2. Hasil `requestExamFullscreen()` diabaikan. Bila API ada tetapi gagal (WKWebView/Chrome iOS),
   watchdog mencatat `EXIT_FULLSCREEN` tiap 5 detik sehingga peserta terkunci ±25 detik.
3. Restore fullscreen setelah file picker dipanggil dari `setTimeout` (iOS menolak tanpa gesture).
4. Satu aksi pindah aplikasi di ponsel menghasilkan dua pelanggaran (`TAB_SWITCH` + `WINDOW_BLUR`).
5. UI menampilkan instruksi yang mustahil di iPhone ("nonaktifkan mode situs desktop",
   "tangkapan layar otomatis tercatat").

## Perubahan

- Kapabilitas fullscreen dari hasil percobaan nyata: `standalone | entered | rejected | absent`
  (`apps/frontend/src/utils/cbt-fullscreen.ts`), tanpa gate User-Agent.
- `CbtPortalExam`: enforcement hanya saat `entered`, grace 10 detik, batas 1 pelanggaran/60 detik,
  blur tanpa `hidden` bukan pelanggaran, restore fullscreen via gesture, resync sisa waktu saat
  kembali visible, banner & tata tertib adaptif per platform, `min-h-dvh`.
- `CbtReadinessCheck`: kartu kesiapan perangkat + panduan Guided Access / Tambah ke Layar Utama.
- `CbtPortalLogin`: catatan mode aplikasi + `clientInfo` pada login.
- Backend: `displayMode`/`fullscreenCapability` di `device_info`; label "iPadOS (mode desktop)";
  versi OS iOS 26 dari `Version/` (UA dibekukan); abaikan `EXIT_FULLSCREEN` untuk perangkat
  non-desktop tanpa kapabilitas; dedupe per heartbeat; `blockMobile` sadar iPad desktop-mode;
  `autoRebind` Safari ↔ PWA sekali per sesi.
- Live Proctor & Management: badge "Mode aplikasi", tooltip kapabilitas, peringatan saat
  "Tolak Perangkat Seluler" diaktifkan.

## Verifikasi

- `bun test src/__tests__/cbt-portal.test.ts src/__tests__/cbt-device-info.test.ts` → 25 pass.
- `apps/frontend/tests/cbt-ios-fullscreen.spec.ts` (emulasi iPhone) → 2 pass.
- `bun run lint`, `bunx biome ci .`, `tsc --noEmit` backend & frontend → bersih.
- Staging build `20261206.2130`: bundle memuat `Kesiapan Perangkat` & `Guided Access`,
  string lama "Mode Situs Desktop terdeteksi" tidak ada; `/api/health` 200.

## Checklist uji perangkat (staging)

- [ ] iPhone Safari 18 — mulai ujian, tanpa penalti fullscreen.
- [ ] iPhone Safari 26 — idem; banner iPhone tampil.
- [ ] iPhone Chrome 158 — idem (WKWebView).
- [ ] iPhone: pindah aplikasi 1x → tercatat 1 pelanggaran.
- [ ] iPad Safari setelan default → tap "Mulai" langsung layar penuh.
- [ ] iPad Chrome → banner "Browser menolak mode layar penuh", tanpa auto-lock.
- [ ] Tutup layar 1–2 menit → timer akurat setelah kembali.
- [ ] Upload lampiran pada soal esai → tanpa `EXIT_FULLSCREEN` palsu.

## Catatan / tindak lanjut

- Tanpa migrasi database (semua field baru di `device_info` jsonb).
- Kamera pada PWA standalone iOS belum reliabel (WebKit bug 273938) — PWA bersifat opsional.
- Tangkapan layar di iOS/Android tidak dapat diblokir; penggantinya watermark + pengawasan.
- Kill switch `CBT_FULLSCREEN_ENFORCE` belum diperlukan; dapat ditambahkan bila ops meminta.
