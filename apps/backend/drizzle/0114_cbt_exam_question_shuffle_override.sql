-- Override acak opsi jawaban per butir soal pada paket ujian.
-- NULL = ikuti pengaturan paket; true = selalu acak; false = tidak diacak.
-- Idempotent agar aman dijalankan berulang.
ALTER TABLE IF EXISTS "cbt_exam_questions"
  ADD COLUMN IF NOT EXISTS "shuffle_options_override" boolean;
