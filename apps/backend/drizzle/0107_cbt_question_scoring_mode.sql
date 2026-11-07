-- Custom migration: Add scoring_mode to cbt_questions and cbt_exam_questions
ALTER TABLE IF EXISTS cbt_questions ADD COLUMN IF NOT EXISTS scoring_mode text DEFAULT 'NORMAL' NOT NULL;
ALTER TABLE IF EXISTS cbt_exam_questions ADD COLUMN IF NOT EXISTS scoring_mode text DEFAULT 'NORMAL' NOT NULL;

