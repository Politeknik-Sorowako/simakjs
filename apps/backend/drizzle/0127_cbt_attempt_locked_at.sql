-- 0127_cbt_attempt_locked_at.sql
-- Mencatat kapan attempt CBT terkunci (otomatis karena pelanggaran atau
-- dijeda pengawas) agar durasi terblokir sampai dibuka kembali dapat
-- dilaporkan pada Log Kejadian Pelanggaran.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "locked_at" timestamp;
