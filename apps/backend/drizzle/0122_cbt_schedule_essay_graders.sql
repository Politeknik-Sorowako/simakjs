-- Penugasan dosen pemeriksa esai per sesi CBT.
-- Idempotent: aman dijalankan berulang (safe-migrate).

CREATE TABLE IF NOT EXISTS "cbt_schedule_essay_graders" (
  "id" serial PRIMARY KEY,
  "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL,
  "nama_dosen_snapshot" varchar(255),
  "assigned_by_user_id" integer,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "uq_cbt_schedule_essay_grader" UNIQUE ("schedule_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_cbt_schedule_essay_graders_user"
  ON "cbt_schedule_essay_graders" ("user_id", "schedule_id");
