-- =====================================================================
-- Diagnostik anomali teks opsi CBT (READ-ONLY)
-- Jalankan terhadap database CBT (pool `cbtDb`, lihat CBT_DATABASE_URL).
-- JANGAN menjalankan UPDATE apa pun sebelum:
--   1) backup (pg_dump) tabel terkait, dan
--   2) meninjau hasil query seleksi di bawah.
-- =====================================================================

-- 1) Opsi dengan teks mencurigakan ("ini", kosong, "null", "undefined").
SELECT
  q.id            AS question_id,
  q.tipe_soal,
  q.bank_id,
  o.id            AS option_id,
  o.label,
  o.urutan,
  o.is_active,
  o.is_correct,
  o.teks_markdown
FROM cbt_question_options o
JOIN cbt_questions q ON q.id = o.question_id
WHERE o.teks_markdown IS NULL
   OR lower(trim(o.teks_markdown)) IN ('ini', '', 'null', 'undefined')
ORDER BY q.id, o.urutan;

-- 2) Soal pilihan ganda yang opsi aktifnya < 2 (struktur rusak).
SELECT
  q.id            AS question_id,
  q.tipe_soal,
  count(*) FILTER (WHERE o.is_active) AS active_options
FROM cbt_questions q
JOIN cbt_question_options o ON o.question_id = q.id
WHERE q.tipe_soal IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'WEIGHTED_CHOICE')
GROUP BY q.id, q.tipe_soal
HAVING count(*) FILTER (WHERE o.is_active) < 2
ORDER BY q.id;

-- 3) Dampak: soal terindikasi dipakai di paket/sesi mana, dan berapa attempt.
SELECT
  q.id            AS question_id,
  eq.exam_id,
  e.kode_ujian,
  count(DISTINCT s.id) AS schedule_count,
  count(DISTINCT a.id) AS attempt_count,
  count(DISTINCT a.id) FILTER (WHERE a.question_snapshot_json IS NULL) AS attempt_without_snapshot
FROM cbt_question_options o
JOIN cbt_questions q        ON q.id = o.question_id
JOIN cbt_exam_questions eq  ON eq.question_id = q.id
JOIN cbt_exams e            ON e.id = eq.exam_id
LEFT JOIN cbt_schedules s   ON s.exam_id = e.id
LEFT JOIN cbt_attempts a    ON a.schedule_id = s.id
WHERE o.teks_markdown IS NULL
   OR lower(trim(o.teks_markdown)) IN ('ini', '', 'null', 'undefined')
GROUP BY q.id, eq.exam_id, e.kode_ujian
ORDER BY attempt_count DESC;

-- 4) Cek apakah snapshot attempt juga menyimpan teks "ini".
SELECT
  a.id            AS attempt_id,
  a.schedule_id,
  a.status,
  jsonb_path_exists(a.question_snapshot_json, '$.** ? (@ == "ini")') AS snapshot_contains_ini
FROM cbt_attempts a
WHERE a.question_snapshot_json IS NOT NULL
  AND jsonb_path_exists(a.question_snapshot_json, '$.** ? (@ == "ini")')
ORDER BY a.id;

-- =====================================================================
-- KOREKSI (TEMPLATE) — jalankan HANYA setelah backup & verifikasi:
--
-- Backup:
--   pg_dump "$CBT_DATABASE_URL" -t cbt_question_options -t cbt_questions \
--     -f cbt_options_backup_$(date +%Y%m%d-%H%M%S).sql
--
-- Koreksi satu per satu (contoh, setelah meninjau query 1):
--   UPDATE cbt_question_options
--   SET teks_markdown = '<teks benar>'
--   WHERE id = <option_id>;
--
-- Catatan: attempt yang sudah punya snapshot tetap menampilkan teks versi
-- peserta (by design). Tentukan kebijakan bisnis: koreksi snapshot terkait
-- atau tetap menilai dari snapshot asli. Setelah koreksi, hitung ulang nilai
-- attempt terdampak lewat service re-grading (bukan UPDATE kolom skor manual).
-- =====================================================================
