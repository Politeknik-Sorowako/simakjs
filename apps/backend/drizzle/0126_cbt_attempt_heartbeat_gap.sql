-- 0126_cbt_attempt_heartbeat_gap.sql
-- Penandaan attempt CBT yang heartbeat-nya bolong (indikasi klien tanpa UI
-- atau akses API langsung). Bersifat audit/penandaan, bukan pemblokiran.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "heartbeat_gap_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "last_heartbeat_gap_seconds" integer;
