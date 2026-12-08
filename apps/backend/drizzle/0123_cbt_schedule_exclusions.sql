-- Pengecualian peserta per sesi CBT (mahasiswa yang sengaja dikeluarkan pengawas).
-- Tanpa catatan ini, jadwal berbasis kelas kuliah muncul kembali di portal mahasiswa
-- karena fallback KRS dan bisa ter-auto-enroll saat login.
-- Idempotent: aman dijalankan berulang (safe-migrate).

CREATE TABLE IF NOT EXISTS "cbt_schedule_exclusions" (
  "id" serial PRIMARY KEY,
  "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
  "nomor_peserta" varchar(64) NOT NULL,
  "user_id" integer,
  "mahasiswa_id" integer,
  "email" varchar(255),
  "nama_snapshot" varchar(255),
  "alasan" text,
  "created_by" integer,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "uq_cbt_sched_exclusion_nomor" UNIQUE ("schedule_id", "nomor_peserta")
);

CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exclusion_sched"
  ON "cbt_schedule_exclusions" ("schedule_id");

CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exclusion_mhs"
  ON "cbt_schedule_exclusions" ("mahasiswa_id");

CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exclusion_user"
  ON "cbt_schedule_exclusions" ("user_id");
