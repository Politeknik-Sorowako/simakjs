-- Menyimpan informasi perangkat peserta CBT (hasil parsing User-Agent + info klien)
-- untuk ditampilkan pada Live Proctoring. Idempotent agar aman dijalankan berulang.
ALTER TABLE IF EXISTS "cbt_attempts" ADD COLUMN IF NOT EXISTS "device_info" jsonb;
