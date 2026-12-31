-- 0143_bkd_distribusi_bap_dan_approvals.sql
-- Distribusi kredit BAP praktikum (ditetapkan Prodi/Admin) dan approval TTE BKD
-- berjenjang (Dosen Pengampu -> Kaprodi/Prodi). Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "bkd_distribusi_bap" (
  "id" serial PRIMARY KEY,
  "rombel_praktikum_id" integer NOT NULL REFERENCES "rombel_praktikum"("id") ON DELETE CASCADE,
  "kelas_kuliah_id" integer NOT NULL REFERENCES "kelas_kuliah"("id") ON DELETE CASCADE,
  "periode_id" varchar(5) NOT NULL REFERENCES "periode_akademik"("id") ON DELETE CASCADE,
  "dosen_pengampu_id" integer NOT NULL REFERENCES "dosen"("id") ON DELETE CASCADE,
  "instruktur_id" integer REFERENCES "dosen"("id") ON DELETE SET NULL,
  "mode" varchar(16) NOT NULL DEFAULT 'PENUH',
  "catatan" text,
  "status" varchar(16) NOT NULL DEFAULT 'DITETAPKAN',
  "ditetapkan_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "ditetapkan_at" timestamp NOT NULL DEFAULT now(),
  "dicabut_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dicabut_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "bkd_distribusi_bap_periode_status_idx"
  ON "bkd_distribusi_bap" ("periode_id", "status");

CREATE INDEX IF NOT EXISTS "bkd_distribusi_bap_rombel_periode_idx"
  ON "bkd_distribusi_bap" ("rombel_praktikum_id", "periode_id");

CREATE UNIQUE INDEX IF NOT EXISTS "bkd_distribusi_bap_active_uidx"
  ON "bkd_distribusi_bap" ("rombel_praktikum_id", "periode_id")
  WHERE "status" = 'DITETAPKAN';

CREATE TABLE IF NOT EXISTS "bkd_approvals" (
  "id" serial PRIMARY KEY,
  "dosen_id" integer NOT NULL REFERENCES "dosen"("id") ON DELETE CASCADE,
  "periode_id" varchar(5) NOT NULL REFERENCES "periode_akademik"("id") ON DELETE CASCADE,
  "status" varchar(32) NOT NULL DEFAULT 'BELUM_DITANDATANGANI',
  "dosen_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dosen_actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "dosen_nama" varchar(255),
  "dosen_jabatan" varchar(150),
  "dosen_nip" varchar(50),
  "dosen_signed_at" timestamp,
  "dosen_doc_hash" varchar(64),
  "kaprodi_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "kaprodi_actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "kaprodi_nama" varchar(255),
  "kaprodi_jabatan" varchar(150),
  "kaprodi_nip" varchar(50),
  "kaprodi_approved_at" timestamp,
  "signature_id" integer REFERENCES "document_signatures"("id") ON DELETE SET NULL,
  "verify_uuid" uuid,
  "revoked_at" timestamp,
  "revoked_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "revoke_reason" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "bkd_approvals_dosen_periode_uidx"
  ON "bkd_approvals" ("dosen_id", "periode_id");

CREATE INDEX IF NOT EXISTS "bkd_approvals_periode_status_idx"
  ON "bkd_approvals" ("periode_id", "status");
