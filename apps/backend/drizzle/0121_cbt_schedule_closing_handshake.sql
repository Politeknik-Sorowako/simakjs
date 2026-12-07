-- Two-phase close sesi CBT: beri peserta grace period untuk menyimpan jawaban
-- terakhir sebelum seluruh attempt difinalisasi.
-- Idempotent: aman dijalankan berulang (safe-migrate).

ALTER TABLE "cbt_schedules"
  ADD COLUMN IF NOT EXISTS "closing_at" timestamp,
  ADD COLUMN IF NOT EXISTS "finalized_at" timestamp;
