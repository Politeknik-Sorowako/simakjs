-- 0132_kelas_mahasiswa.sql
-- Referensi kelas mahasiswa per semester (rombongan administratif):
-- tingkat + huruf (+ spesialisasi opsional). Berbeda dari kelas_kuliah yang
-- merupakan kelas per mata kuliah. Idempoten: aman dijalankan berulang.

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
