-- Sesi CBT multi-paket soal: satu sesi dapat memuat beberapa paket (varian A/B)
-- sementara peserta, waktu, token ruang, dan pengawas tetap satu.
-- Idempotent: aman dijalankan berulang (safe-migrate).

CREATE TABLE IF NOT EXISTS "cbt_schedule_exams" (
  "id" serial PRIMARY KEY,
  "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
  "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE RESTRICT,
  "label" varchar(32) NOT NULL,
  "urutan" integer NOT NULL DEFAULT 0,
  "durasi_menit" integer,
  "passing_grade" numeric(5, 2),
  "result_visibility" varchar(24),
  "shuffle_questions" boolean,
  "shuffle_options" boolean,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_cbt_sched_exam'
  ) THEN
    ALTER TABLE "cbt_schedule_exams"
      ADD CONSTRAINT "uq_cbt_sched_exam" UNIQUE ("schedule_id", "exam_id");
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_cbt_sched_exam_label'
  ) THEN
    ALTER TABLE "cbt_schedule_exams"
      ADD CONSTRAINT "uq_cbt_sched_exam_label" UNIQUE ("schedule_id", "label");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exam_exam" ON "cbt_schedule_exams" ("exam_id");
CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exam_sched" ON "cbt_schedule_exams" ("schedule_id");

-- Paket efektif per peserta (NULL = paket utama sesi).
ALTER TABLE "cbt_participants" ADD COLUMN IF NOT EXISTS "exam_id" integer;

-- Snapshot paket efektif per attempt + label agar riwayat stabil.
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "exam_id" integer;
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "exam_label_snapshot" varchar(32);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cbt_participants_exam_id_fkey'
  ) THEN
    ALTER TABLE "cbt_participants"
      ADD CONSTRAINT "cbt_participants_exam_id_fkey"
      FOREIGN KEY ("exam_id") REFERENCES "cbt_exams"("id") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cbt_attempts_exam_id_fkey'
  ) THEN
    ALTER TABLE "cbt_attempts"
      ADD CONSTRAINT "cbt_attempts_exam_id_fkey"
      FOREIGN KEY ("exam_id") REFERENCES "cbt_exams"("id") ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_participant_exam" ON "cbt_participants" ("exam_id");
CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_exam" ON "cbt_attempts" ("exam_id");

-- Backfill: setiap sesi lama menjadi sesi satu paket bernama 'Utama'.
INSERT INTO "cbt_schedule_exams" ("schedule_id", "exam_id", "label", "urutan")
SELECT s."id", s."exam_id", 'Utama', 0
FROM "cbt_schedules" s
WHERE NOT EXISTS (
  SELECT 1 FROM "cbt_schedule_exams" e WHERE e."schedule_id" = s."id"
);

-- Backfill: attempt lama mewarisi paket utama sesinya.
UPDATE "cbt_attempts" a
SET "exam_id" = s."exam_id"
FROM "cbt_schedules" s
WHERE a."schedule_id" = s."id" AND a."exam_id" IS NULL;
