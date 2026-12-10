-- 0130_cbt_schedule_nilai_max.sql
-- Nilai maksimal per sesi ujian CBT. Nilai akhir sesi dihitung sebagai
-- nilai_max * skor / skor_max (default 100 bila NULL). Utamanya dipakai pada
-- sesi remedial agar plafon nilai dapat dibatasi (mis. 70).
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cbt_schedules" ADD COLUMN IF NOT EXISTS "nilai_max" numeric(5,2);
