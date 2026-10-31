-- Migration: 0105_dynamic_pmb_and_biodata.sql
-- Idempotent migration for dynamic admission stages, approvals, multi-prodi, and complete eCampuz biodata

-- 1. Updates to admission_sessions
ALTER TABLE admission_sessions ADD COLUMN IF NOT EXISTS max_pilihan_prodi INTEGER DEFAULT 2 NOT NULL;
ALTER TABLE admission_sessions ADD COLUMN IF NOT EXISTS is_jalur_bypass_biaya BOOLEAN DEFAULT false NOT NULL;

-- 2. Updates to applications table for complete eCampuz biodata & administration verification
ALTER TABLE applications ADD COLUMN IF NOT EXISTS nisn VARCHAR(20);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS npsn VARCHAR(20);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS jenis_smta VARCHAR(50);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS kota_smta VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS propinsi_smta VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS alamat_1 TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS alamat_2 TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS kelurahan VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS kecamatan VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS kota VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS no_hp VARCHAR(25);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS nilai_rapor_mtk NUMERIC(5, 2);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS nilai_rapor_bing NUMERIC(5, 2);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS nilai_rapor_bind NUMERIC(5, 2);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS nik_ayah VARCHAR(16);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS nama_ayah VARCHAR(255);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS pekerjaan_ayah VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS penghasilan_ayah VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS pendidikan_ayah VARCHAR(50);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS nik_ibu VARCHAR(16);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS nama_ibu VARCHAR(255);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS pekerjaan_ibu VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS penghasilan_ibu VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS pendidikan_ibu VARCHAR(50);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS alamat_ortu TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS kota_ortu VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS no_telp_ortu VARCHAR(25);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS penghasilan_ortu VARCHAR(100);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS sumber_informasi VARCHAR(100);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS sumber_dana VARCHAR(100);

ALTER TABLE applications ADD COLUMN IF NOT EXISTS ukt_kategori VARCHAR(50);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS ukt_nominal NUMERIC(12, 2);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS catatan_ukt TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS admin_pj_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS catatan_admin TEXT;

-- 3. Dynamic Admission Stages
CREATE TABLE IF NOT EXISTS admission_stages (
  id SERIAL PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES admission_sessions(id) ON DELETE CASCADE,
  kode VARCHAR(50) NOT NULL,
  nama_tahap VARCHAR(255) NOT NULL,
  urutan INTEGER DEFAULT 1 NOT NULL,
  is_bypass BOOLEAN DEFAULT false NOT NULL,
  is_score_published BOOLEAN DEFAULT false NOT NULL,
  tanggal_mulai DATE,
  tanggal_selesai DATE,
  tanggal_pengumuman TIMESTAMP,
  passing_grade NUMERIC(5, 2),
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
  CONSTRAINT uq_adm_stage_session_kode UNIQUE (session_id, kode)
);

CREATE INDEX IF NOT EXISTS idx_adm_stage_session ON admission_stages (session_id, urutan);

-- 4. Applicant Progress per Stage
CREATE TABLE IF NOT EXISTS applicant_stage_progress (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  stage_id INTEGER NOT NULL REFERENCES admission_stages(id) ON DELETE CASCADE,
  status VARCHAR(30) DEFAULT 'MENUNGGU' NOT NULL,
  score NUMERIC(5, 2),
  catatan TEXT,
  evaluated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  evaluated_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
  CONSTRAINT uq_adm_app_stage UNIQUE (application_id, stage_id)
);

CREATE INDEX IF NOT EXISTS idx_adm_app_stage ON applicant_stage_progress (application_id, stage_id);

-- 5. Multi-tier Stage Approvals (Komite PMB -> Wadir 1 -> Direktur)
CREATE TABLE IF NOT EXISTS admission_stage_approvals (
  id SERIAL PRIMARY KEY,
  stage_id INTEGER NOT NULL REFERENCES admission_stages(id) ON DELETE CASCADE,
  approver_role VARCHAR(30) NOT NULL,
  urutan INTEGER NOT NULL,
  status VARCHAR(20) DEFAULT 'MENUNGGU' NOT NULL,
  approver_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approver_nama VARCHAR(255),
  catatan TEXT,
  signature_uuid UUID,
  decided_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  CONSTRAINT uq_adm_stage_approver_role UNIQUE (stage_id, approver_role)
);

CREATE INDEX IF NOT EXISTS idx_adm_stage_approval ON admission_stage_approvals (stage_id, status);

-- 6. Dynamic Multi-Prodi Choices
CREATE TABLE IF NOT EXISTS application_prodi_choices (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  prodi_id INTEGER NOT NULL REFERENCES program_studi(id) ON DELETE RESTRICT,
  urutan_pilihan INTEGER NOT NULL,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  CONSTRAINT uq_adm_app_prodi_urutan UNIQUE (application_id, urutan_pilihan)
);

CREATE INDEX IF NOT EXISTS idx_adm_prodi_choices ON application_prodi_choices (application_id, urutan_pilihan);

-- 7. Application Transfer Requests (Pindah Prodi / Pindah Jalur)
CREATE TABLE IF NOT EXISTS application_transfer_requests (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  jenis_transfer VARCHAR(30) NOT NULL,
  from_session_id INTEGER REFERENCES admission_sessions(id) ON DELETE SET NULL,
  to_session_id INTEGER REFERENCES admission_sessions(id) ON DELETE SET NULL,
  from_prodi_id INTEGER REFERENCES program_studi(id) ON DELETE SET NULL,
  to_prodi_id INTEGER REFERENCES program_studi(id) ON DELETE SET NULL,
  alasan TEXT NOT NULL,
  status VARCHAR(20) DEFAULT 'MENUNGGU' NOT NULL,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  catatan_admin TEXT,
  decided_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_adm_transfer_req ON application_transfer_requests (application_id, status);

-- 8. Centralized Applicant Profiles (Reusable Biodata across sessions)
CREATE TABLE IF NOT EXISTS applicant_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  nik VARCHAR(16),
  nama_lengkap VARCHAR(255),
  tempat_lahir VARCHAR(100),
  tanggal_lahir DATE,
  jenis_kelamin jenis_kelamin,
  id_agama INTEGER,
  kewarganegaraan VARCHAR(5) DEFAULT 'ID',
  jalan TEXT,
  rt VARCHAR(5),
  rw VARCHAR(5),
  kode_pos VARCHAR(10),
  telepon VARCHAR(20),
  no_hp VARCHAR(25),
  alamat_1 TEXT,
  alamat_2 TEXT,
  kelurahan VARCHAR(100),
  kecamatan VARCHAR(100),
  kota VARCHAR(100),
  nama_ibu_kandung VARCHAR(255),
  asal_sekolah VARCHAR(255),
  jenis_smta VARCHAR(50),
  jurusan_sekolah VARCHAR(255),
  tahun_lulus VARCHAR(4),
  nisn VARCHAR(20),
  npsn VARCHAR(20),
  kota_smta VARCHAR(100),
  propinsi_smta VARCHAR(100),
  nilai_rapor_mtk NUMERIC(5, 2),
  nilai_rapor_bing NUMERIC(5, 2),
  nilai_rapor_bind NUMERIC(5, 2),
  nik_ayah VARCHAR(16),
  nama_ayah VARCHAR(255),
  pekerjaan_ayah VARCHAR(100),
  penghasilan_ayah VARCHAR(100),
  pendidikan_ayah VARCHAR(50),
  nik_ibu VARCHAR(16),
  nama_ibu VARCHAR(255),
  pekerjaan_ibu VARCHAR(100),
  penghasilan_ibu VARCHAR(100),
  pendidikan_ibu VARCHAR(50),
  alamat_ortu TEXT,
  kota_ortu VARCHAR(100),
  no_telp_ortu VARCHAR(25),
  penghasilan_ortu VARCHAR(100),
  sumber_informasi VARCHAR(100),
  sumber_dana VARCHAR(100),
  ukuran_jas VARCHAR(10),
  created_at TIMESTAMP DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_applicant_profiles_user ON applicant_profiles (user_id);

-- 7. Add NISN and NPSN to mahasiswa table for PDDIKTI Feeder sync
ALTER TABLE mahasiswa ADD COLUMN IF NOT EXISTS nisn VARCHAR(20);
ALTER TABLE mahasiswa ADD COLUMN IF NOT EXISTS npsn VARCHAR(20);


