-- Kelompok soal berurutan + timer per kelompok untuk modul CBT.
-- Idempotent: aman dijalankan berulang (safe-migrate).

-- 1) Konfigurasi section pada paket ujian.
ALTER TABLE "cbt_exams" ADD COLUMN IF NOT EXISTS "sections_enabled" boolean NOT NULL DEFAULT false;
ALTER TABLE "cbt_exams" ADD COLUMN IF NOT EXISTS "sections_enabled_at" timestamp;

-- Attempt yang dimulai sebelum fitur diaktifkan tidak terkena aturan section.
UPDATE "cbt_exams"
SET "sections_enabled_at" = now()
WHERE "sections_enabled" = true AND "sections_enabled_at" IS NULL;

-- 2) Section aktif per attempt (state timer).
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "current_section_key" varchar(80);

-- 3) Daftar kelompok soal & durasi per paket.
CREATE TABLE IF NOT EXISTS "cbt_exam_sections" (
  "id" serial PRIMARY KEY,
  "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE CASCADE,
  "section_key" varchar(80) NOT NULL,
  "group_type" varchar(20) NOT NULL,
  "nama" varchar(255) NOT NULL,
  "urutan" integer NOT NULL DEFAULT 1,
  "durasi_menit" integer,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "uq_cbt_exam_section_key" UNIQUE ("exam_id", "section_key")
);

CREATE INDEX IF NOT EXISTS "idx_cbt_exam_sections_order"
  ON "cbt_exam_sections" ("exam_id", "urutan");

-- 4) State timer per attempt.
CREATE TABLE IF NOT EXISTS "cbt_attempt_sections" (
  "id" serial PRIMARY KEY,
  "attempt_id" integer NOT NULL REFERENCES "cbt_attempts"("id") ON DELETE CASCADE,
  "section_key" varchar(80) NOT NULL,
  "nama" varchar(255) NOT NULL,
  "urutan" integer NOT NULL,
  "durasi_menit" integer,
  "status" varchar(20) NOT NULL DEFAULT 'PENDING',
  "started_at" timestamp,
  "expires_at" timestamp,
  "completed_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "uq_cbt_attempt_section_key" UNIQUE ("attempt_id", "section_key")
);

CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_sections_order"
  ON "cbt_attempt_sections" ("attempt_id", "urutan");

CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_sections_status"
  ON "cbt_attempt_sections" ("attempt_id", "status");
