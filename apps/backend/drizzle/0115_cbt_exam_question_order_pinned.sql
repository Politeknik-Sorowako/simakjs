-- Kunci posisi urutan butir soal tertentu agar tidak ikut diacak saat
-- paket ujian mengaktifkan shuffleQuestions. Idempotent.
ALTER TABLE IF EXISTS "cbt_exam_questions"
  ADD COLUMN IF NOT EXISTS "order_pinned" boolean NOT NULL DEFAULT false;
