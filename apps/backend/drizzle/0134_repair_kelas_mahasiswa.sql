-- 0134_repair_kelas_mahasiswa.sql
-- Repair: tabel kelas_mahasiswa + composite FK periode terlewat di staging
-- karena tracking migration pernah berada di depan schema aktual (rekonsiliasi
-- menandai migrasi sebagai applied tanpa benar-benar menjalankannya).
--
-- SQL ini menggabungkan ulang 0132 + 0133 secara idempoten. Entri journal baru
-- memastikan drizzle-kit benar-benar menjalankannya pada DB yang tracking-nya
-- sudah melewati 0132/0133. Aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "kelas_mahasiswa" (
  "id" serial PRIMARY KEY,
  "periode_id" varchar(5) NOT NULL REFERENCES "periode_akademik"("id") ON DELETE RESTRICT,
  "program_studi_id" integer NOT NULL REFERENCES "program_studi"("id") ON DELETE CASCADE,
  "tingkat" smallint NOT NULL,
  "huruf" varchar(1) NOT NULL,
  "spesialisasi" varchar(100) NOT NULL DEFAULT '',
  "spesialisasi_key" varchar(100) NOT NULL DEFAULT '',
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "kelas_mahasiswa_unique"
  ON "kelas_mahasiswa" ("periode_id", "program_studi_id", "tingkat", "huruf", "spesialisasi_key");

CREATE INDEX IF NOT EXISTS "kelas_mahasiswa_periode_idx"
  ON "kelas_mahasiswa" ("periode_id", "program_studi_id");

CREATE TABLE IF NOT EXISTS "kelas_mahasiswa_anggota" (
  "id" serial PRIMARY KEY,
  "kelas_mahasiswa_id" integer NOT NULL REFERENCES "kelas_mahasiswa"("id") ON DELETE CASCADE,
  "mahasiswa_id" integer NOT NULL REFERENCES "mahasiswa"("id") ON DELETE CASCADE,
  "periode_id" varchar(5) NOT NULL REFERENCES "periode_akademik"("id") ON DELETE CASCADE,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "kelas_mahasiswa_anggota_unique"
  ON "kelas_mahasiswa_anggota" ("periode_id", "mahasiswa_id");

CREATE INDEX IF NOT EXISTS "kelas_mahasiswa_anggota_kelas_idx"
  ON "kelas_mahasiswa_anggota" ("kelas_mahasiswa_id");

CREATE UNIQUE INDEX IF NOT EXISTS "kelas_mahasiswa_id_periode_unique"
  ON "kelas_mahasiswa" ("id", "periode_id");

DO $$
BEGIN
  ALTER TABLE "kelas_mahasiswa_anggota"
    ADD CONSTRAINT "kelas_mahasiswa_anggota_kelas_periode_fk"
    FOREIGN KEY ("kelas_mahasiswa_id", "periode_id")
    REFERENCES "kelas_mahasiswa" ("id", "periode_id")
    ON DELETE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
