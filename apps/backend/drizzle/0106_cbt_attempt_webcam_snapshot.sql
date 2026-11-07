ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "last_webcam_snapshot" text;
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "last_webcam_captured_at" timestamp without time zone;

