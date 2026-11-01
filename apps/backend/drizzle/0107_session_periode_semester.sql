-- Migration: 0107_session_periode_semester.sql
-- Idempotent migration for linking admission sessions to academic semester period

ALTER TABLE "admission_sessions" ADD COLUMN IF NOT EXISTS "periode_id" varchar(5) REFERENCES "periode_akademik"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "idx_admission_sessions_periode" ON "admission_sessions" ("periode_id");
