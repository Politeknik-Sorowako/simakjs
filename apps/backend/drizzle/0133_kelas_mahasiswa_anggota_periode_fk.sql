-- 0133_kelas_mahasiswa_anggota_periode_fk.sql
-- Menjamin `kelas_mahasiswa_anggota.periode_id` selalu sama dengan periode
-- kelasnya lewat composite FK. Idempoten: aman dijalankan berulang.
--
-- Catatan: constraint ini sengaja hanya ada di migrasi (SQL), bukan di
-- schema.ts, karena `drizzle-kit push` tidak membuat unique index (id,
-- periode_id) yang dianggap redundan dengan primary key sehingga FK composite
-- gagal dibuat. Database nyata memakai `drizzle-kit migrate`.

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
