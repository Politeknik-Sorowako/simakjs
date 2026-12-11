-- 0131_cbt_schedule_hasil_dirilis.sql
-- Opsi rilis/tidak rilis hasil ujian per sesi. NULL = ikuti kebijakan
-- `resultVisibility` paket soal (perilaku lama), true = paksa tampil,
-- false = paksa sembunyikan. Idempoten: aman dijalankan berulang.

ALTER TABLE "cbt_schedules" ADD COLUMN IF NOT EXISTS "hasil_dirilis" boolean;
