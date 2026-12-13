-- 0135_cbt_kiosk_client_signals.sql
-- Sinyal aplikasi kiosk CBT (Android/iOS): tangkapan layar dan upaya keluar
-- kiosk dicatat sebagai bahan review pengawas. Keduanya TIDAK menambah
-- hitungan pelanggaran otomatis (ditangani di CbtExamPortalService).
-- Idempoten: aman dijalankan berulang.

ALTER TYPE "cbt_cheat_event_type" ADD VALUE IF NOT EXISTS 'SCREEN_CAPTURE' AFTER 'PROCTOR_FORCE_SUBMIT';
ALTER TYPE "cbt_cheat_event_type" ADD VALUE IF NOT EXISTS 'KIOSK_EXIT_ATTEMPT' AFTER 'SCREEN_CAPTURE';
