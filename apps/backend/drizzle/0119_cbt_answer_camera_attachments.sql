-- Lampiran foto jawaban esai CBT (kamera/scanner) + snapshot lampiran per jawaban.
-- Idempotent: aman dijalankan berulang (safe-migrate).

CREATE TABLE IF NOT EXISTS "cbt_attempt_attachments" (
  "id" text PRIMARY KEY,
  "attempt_id" integer NOT NULL REFERENCES "cbt_attempts"("id") ON DELETE CASCADE,
  "question_id" integer NOT NULL REFERENCES "cbt_questions"("id") ON DELETE CASCADE,
  "file_url" text NOT NULL,
  "file_name" varchar(255) NOT NULL,
  "mime_type" varchar(100) NOT NULL,
  "size_bytes" bigint NOT NULL,
  "width" integer,
  "height" integer,
  "source" varchar(20) NOT NULL,
  "blur_score" numeric(6,2),
  "captured_at" timestamp,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_attachments_lookup"
  ON "cbt_attempt_attachments" ("attempt_id", "question_id", "is_active");

ALTER TABLE "cbt_attempt_answers"
  ADD COLUMN IF NOT EXISTS "attachments_json" jsonb;
