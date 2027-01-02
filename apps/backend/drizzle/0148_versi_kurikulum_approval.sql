-- 0148_versi_kurikulum_approval.sql
-- Versi + status approval perangkat kurikulum OBE (per prodi × kurikulum).
-- Snapshot rantai OBE disimpan imutabel saat diajukan; approval berjenjang
-- Prodi/Kaprodi -> Wadir 1 Akademik. Idempoten: aman dijalankan berulang.

DO $$
BEGIN
  CREATE TYPE "versi_kurikulum_status" AS ENUM (
    'draft', 'diajukan', 'diperiksa', 'disetujui', 'ditolak', 'dibatalkan'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "versi_kurikulum" (
  "id" serial PRIMARY KEY NOT NULL,
  "kurikulum_id" integer NOT NULL REFERENCES "kurikulum"("id") ON DELETE CASCADE,
  "program_studi_id" integer NOT NULL REFERENCES "program_studi"("id") ON DELETE CASCADE,
  "nomor" varchar(100) NOT NULL,
  "status" "versi_kurikulum_status" DEFAULT 'draft' NOT NULL,
  "snapshot_json" jsonb,
  "catatan_pengajuan" text,
  "alasan_tolak" text,
  "diajukan_oleh" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "diajukan_at" timestamp,
  "disetujui_oleh" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "disetujui_at" timestamp,
  "tte_uuid" uuid,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "versi_kurikulum_nomor_unique"
  ON "versi_kurikulum" ("kurikulum_id", "nomor");
CREATE UNIQUE INDEX IF NOT EXISTS "versi_kurikulum_active_uidx"
  ON "versi_kurikulum" ("kurikulum_id")
  WHERE "status" IN ('draft', 'diajukan', 'diperiksa');
CREATE INDEX IF NOT EXISTS "versi_kurikulum_prodi_idx"
  ON "versi_kurikulum" ("program_studi_id", "status");
CREATE INDEX IF NOT EXISTS "versi_kurikulum_kurikulum_idx"
  ON "versi_kurikulum" ("kurikulum_id");

CREATE TABLE IF NOT EXISTS "versi_kurikulum_status_log" (
  "id" serial PRIMARY KEY NOT NULL,
  "versi_kurikulum_id" integer NOT NULL REFERENCES "versi_kurikulum"("id") ON DELETE CASCADE,
  "dari_status" "versi_kurikulum_status",
  "ke_status" "versi_kurikulum_status" NOT NULL,
  "alasan" text,
  "oleh_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "versi_kurikulum_status_log_versi_idx"
  ON "versi_kurikulum_status_log" ("versi_kurikulum_id");
