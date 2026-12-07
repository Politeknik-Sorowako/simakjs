-- Snapshot konten ujian per attempt + soft-delete opsi + audit perubahan konten.
-- Idempotent: aman dijalankan berulang (safe-migrate).

-- 1) Snapshot konten per attempt: teks soal, opsi, kunci, dan urutan tampil
--    dibekukan saat peserta mulai, sehingga edit konten tidak mengubah apa
--    yang sudah dilihat/dipilih peserta.
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "question_snapshot_json" jsonb;

-- 2) Soft-delete opsi: opsi yang dihapus penulis tidak benar-benar dihapus
--    agar `selected_option_ids` milik peserta tetap dapat dipetakan.
ALTER TABLE "cbt_question_options" ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "idx_cbt_option_active"
  ON "cbt_question_options" ("question_id", "is_active", "urutan");

-- 3) Audit perubahan konten yang terjadi setelah paket dipakai di sesi ujian.
CREATE TABLE IF NOT EXISTS "cbt_content_changes" (
  "id" serial PRIMARY KEY,
  "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE CASCADE,
  "question_id" integer REFERENCES "cbt_questions"("id") ON DELETE SET NULL,
  "actor_user_id" integer,
  "action" varchar(40) NOT NULL,
  "before_json" jsonb,
  "after_json" jsonb,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_cbt_content_changes_exam"
  ON "cbt_content_changes" ("exam_id", "created_at");
