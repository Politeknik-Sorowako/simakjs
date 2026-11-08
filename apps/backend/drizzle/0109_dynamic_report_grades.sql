-- Migration: 0106_dynamic_report_grades.sql
-- Idempotent migration for dynamic applicant report grades by admin during document verification

CREATE TABLE IF NOT EXISTS application_report_grades (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  nama_mapel VARCHAR(100) NOT NULL,
  semester INTEGER DEFAULT 1,
  nilai NUMERIC(5, 2) NOT NULL,
  catatan TEXT,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_app_report_grades ON application_report_grades (application_id);

