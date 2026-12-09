-- 0125_cbt_cheat_return_event.sql
-- Menambahkan jenis kejadian "peserta kembali mengerjakan ujian" agar pengawas
-- dapat mereview durasi peserta berada di luar ujian (tab switch / blur /
-- keluar fullscreen). Idempoten: aman dijalankan berulang.

ALTER TYPE "cbt_cheat_event_type" ADD VALUE IF NOT EXISTS 'RETURN_TO_EXAM' BEFORE 'PROCTOR_UNLOCK';
