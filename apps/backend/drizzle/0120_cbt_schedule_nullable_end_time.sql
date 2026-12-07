-- Sesi CBT boleh tanpa batas akhir (berakhir saat pengawas menutup sesi).
-- Idempotent: aman dijalankan berulang (safe-migrate).

ALTER TABLE "cbt_schedules"
  ALTER COLUMN "waktu_selesai" DROP NOT NULL;
