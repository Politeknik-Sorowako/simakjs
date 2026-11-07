-- 0105_cbt_online_exam_module.sql
-- Modul Ujian Online Terpadu (SIMAK CBT - cbt.politekniksorowako.ac.id)
-- Idempoten untuk Postgres

DO $$ BEGIN
    CREATE TYPE "cbt_context_type" AS ENUM('AKADEMIK', 'PMB', 'PELATIHAN', 'REKRUTMEN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_visibility_scope" AS ENUM('PERSONAL', 'COURSE_TEAM', 'INSTITUTIONAL');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_bank_status" AS ENUM('DRAFT', 'TERVERIFIKASI', 'ARSIP');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_question_type" AS ENUM('SINGLE_CHOICE', 'WEIGHTED_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ESSAY');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_difficulty" AS ENUM('MUDAH', 'SEDANG', 'SULIT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_mc_scoring" AS ENUM('ALL_OR_NOTHING', 'PARTIAL_CREDIT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_selection_mode" AS ENUM('FIXED', 'BLUEPRINT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_navigation_mode" AS ENUM('FREE', 'LINEAR');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_result_visibility" AS ENUM('IMMEDIATE', 'AFTER_SESSION_END', 'HIDDEN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_schedule_status" AS ENUM('TERJADWAL', 'BERLANGSUNG', 'SELESAI', 'DITUTUP');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_participant_type" AS ENUM('MAHASISWA', 'PMB', 'EXTERNAL');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_attempt_status" AS ENUM('IN_PROGRESS', 'LOCKED', 'SUBMITTED', 'GRADED', 'DISQUALIFIED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "cbt_cheat_event_type" AS ENUM('TAB_SWITCH', 'WINDOW_BLUR', 'EXIT_FULLSCREEN', 'COPY_PASTE', 'DEVTOOLS', 'MULTI_DEVICE_ATTEMPT', 'PROCTOR_UNLOCK', 'PROCTOR_FORCE_SUBMIT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 1. Bank Soal
CREATE TABLE IF NOT EXISTS "cbt_question_banks" (
    "id" serial PRIMARY KEY NOT NULL,
    "kode" varchar(50) NOT NULL,
    "judul" varchar(255) NOT NULL,
    "deskripsi" text,
    "context_type" "cbt_context_type" DEFAULT 'AKADEMIK' NOT NULL,
    "visibility_scope" "cbt_visibility_scope" DEFAULT 'PERSONAL' NOT NULL,
    "program_studi_id" integer,
    "mata_kuliah_id" integer,
    "mata_kuliah_nama_snapshot" varchar(255),
    "owner_user_id" integer NOT NULL,
    "owner_nama_snapshot" varchar(255),
    "status" "cbt_bank_status" DEFAULT 'DRAFT' NOT NULL,
    "verified_by_user_id" integer,
    "verified_at" timestamp,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_question_banks" ADD CONSTRAINT "uq_cbt_bank_kode" UNIQUE("kode");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_bank_owner" ON "cbt_question_banks" ("owner_user_id");
CREATE INDEX IF NOT EXISTS "idx_cbt_bank_context" ON "cbt_question_banks" ("context_type", "program_studi_id");

-- 2. Topik
CREATE TABLE IF NOT EXISTS "cbt_question_topics" (
    "id" serial PRIMARY KEY NOT NULL,
    "bank_id" integer NOT NULL REFERENCES "cbt_question_banks"("id") ON DELETE CASCADE,
    "nama_topik" varchar(255) NOT NULL,
    "urutan" integer DEFAULT 1 NOT NULL,
    "sub_cpmk_id" integer,
    "kode_sub_cpmk_snapshot" varchar(50),
    "deskripsi" text,
    "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_topic_bank" ON "cbt_question_topics" ("bank_id", "urutan");

-- 3. Wacana / Stimulus
CREATE TABLE IF NOT EXISTS "cbt_question_passages" (
    "id" serial PRIMARY KEY NOT NULL,
    "bank_id" integer NOT NULL REFERENCES "cbt_question_banks"("id") ON DELETE CASCADE,
    "judul" varchar(255) NOT NULL,
    "konten_markdown" text NOT NULL,
    "audio_url" text,
    "max_audio_play" integer DEFAULT 2 NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_passage_bank" ON "cbt_question_passages" ("bank_id");

-- 4. Butir Soal
CREATE TABLE IF NOT EXISTS "cbt_questions" (
    "id" serial PRIMARY KEY NOT NULL,
    "bank_id" integer NOT NULL REFERENCES "cbt_question_banks"("id") ON DELETE CASCADE,
    "topic_id" integer REFERENCES "cbt_question_topics"("id") ON DELETE SET NULL,
    "passage_id" integer REFERENCES "cbt_question_passages"("id") ON DELETE SET NULL,
    "sub_cpmk_id" integer,
    "tipe_soal" "cbt_question_type" DEFAULT 'SINGLE_CHOICE' NOT NULL,
    "tingkat_kesulitan" "cbt_difficulty" DEFAULT 'SEDANG' NOT NULL,
    "pertanyaan_markdown" text NOT NULL,
    "media_url" text,
    "bobot_default" numeric(5, 2) DEFAULT '1.00' NOT NULL,
    "multiple_choice_scoring" "cbt_mc_scoring" DEFAULT 'ALL_OR_NOTHING' NOT NULL,
    "kunci_isian_singkat" jsonb,
    "pedoman_penskoran_markdown" text,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" integer,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_question_bank" ON "cbt_questions" ("bank_id", "tipe_soal");
CREATE INDEX IF NOT EXISTS "idx_cbt_question_topic" ON "cbt_questions" ("topic_id");

-- 5. Opsi Jawaban
CREATE TABLE IF NOT EXISTS "cbt_question_options" (
    "id" serial PRIMARY KEY NOT NULL,
    "question_id" integer NOT NULL REFERENCES "cbt_questions"("id") ON DELETE CASCADE,
    "label" varchar(10) NOT NULL,
    "teks_markdown" text NOT NULL,
    "media_url" text,
    "is_correct" boolean DEFAULT false NOT NULL,
    "score_weight" numeric(5, 2) DEFAULT '0.00' NOT NULL,
    "urutan" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_option_question" ON "cbt_question_options" ("question_id", "urutan");

-- 6. Paket Ujian
CREATE TABLE IF NOT EXISTS "cbt_exams" (
    "id" serial PRIMARY KEY NOT NULL,
    "kode_ujian" varchar(50) NOT NULL,
    "judul" varchar(255) NOT NULL,
    "deskripsi" text,
    "context_type" "cbt_context_type" DEFAULT 'AKADEMIK' NOT NULL,
    "visibility_scope" "cbt_visibility_scope" DEFAULT 'PERSONAL' NOT NULL,
    "owner_user_id" integer NOT NULL,
    "owner_nama_snapshot" varchar(255),
    "program_studi_id" integer,
    "mata_kuliah_id" integer,
    "bank_id" integer REFERENCES "cbt_question_banks"("id") ON DELETE SET NULL,
    "selection_mode" "cbt_selection_mode" DEFAULT 'FIXED' NOT NULL,
    "durasi_menit" integer DEFAULT 90 NOT NULL,
    "passing_grade" numeric(5, 2) DEFAULT '60.00' NOT NULL,
    "shuffle_questions" boolean DEFAULT true NOT NULL,
    "shuffle_options" boolean DEFAULT true NOT NULL,
    "navigation_mode" "cbt_navigation_mode" DEFAULT 'FREE' NOT NULL,
    "penalty_wrong_answer" numeric(5, 2) DEFAULT '0.00' NOT NULL,
    "max_cheat_violations" integer DEFAULT 3 NOT NULL,
    "require_fullscreen" boolean DEFAULT true NOT NULL,
    "require_seb" boolean DEFAULT false NOT NULL,
    "seb_config_key_hash" text,
    "result_visibility" "cbt_result_visibility" DEFAULT 'AFTER_SESSION_END' NOT NULL,
    "show_explanation" boolean DEFAULT false NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_exams" ADD CONSTRAINT "uq_cbt_exam_kode" UNIQUE("kode_ujian");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_exam_owner" ON "cbt_exams" ("owner_user_id");
CREATE INDEX IF NOT EXISTS "idx_cbt_exam_context" ON "cbt_exams" ("context_type", "program_studi_id");

-- 7. Blueprints & Fixed Questions
CREATE TABLE IF NOT EXISTS "cbt_exam_blueprints" (
    "id" serial PRIMARY KEY NOT NULL,
    "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE CASCADE,
    "bank_id" integer NOT NULL REFERENCES "cbt_question_banks"("id") ON DELETE CASCADE,
    "topic_id" integer REFERENCES "cbt_question_topics"("id") ON DELETE SET NULL,
    "tingkat_kesulitan" "cbt_difficulty" NOT NULL,
    "jumlah_soal" integer NOT NULL,
    "bobot_per_soal" numeric(5, 2) DEFAULT '1.00' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_blueprint_exam" ON "cbt_exam_blueprints" ("exam_id");

CREATE TABLE IF NOT EXISTS "cbt_exam_questions" (
    "id" serial PRIMARY KEY NOT NULL,
    "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE CASCADE,
    "question_id" integer NOT NULL REFERENCES "cbt_questions"("id") ON DELETE CASCADE,
    "urutan" integer DEFAULT 1 NOT NULL,
    "bobot" numeric(5, 2) DEFAULT '1.00' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_exam_questions" ADD CONSTRAINT "uq_cbt_exam_question" UNIQUE("exam_id", "question_id");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_exam_questions_exam" ON "cbt_exam_questions" ("exam_id", "urutan");

-- 8. Jadwal Ujian
CREATE TABLE IF NOT EXISTS "cbt_schedules" (
    "id" serial PRIMARY KEY NOT NULL,
    "exam_id" integer NOT NULL REFERENCES "cbt_exams"("id") ON DELETE CASCADE,
    "nama_sesi" varchar(255) NOT NULL,
    "ruangan" varchar(100),
    "waktu_mulai" timestamp NOT NULL,
    "waktu_selesai" timestamp NOT NULL,
    "token_ruang" varchar(10) NOT NULL,
    "token_updated_at" timestamp DEFAULT now() NOT NULL,
    "periode_id" integer,
    "kelas_kuliah_id" integer,
    "rombel_praktikum_id" integer,
    "komponen_nilai_id" integer,
    "sub_komponen_nilai_id" integer,
    "admission_session_id" integer,
    "admission_stage_id" integer,
    "selection_component_id" integer,
    "enforce_attendance_eligibility" boolean DEFAULT false NOT NULL,
    "enforce_finance_eligibility" boolean DEFAULT false NOT NULL,
    "catatan_pengawas" text,
    "bap_signature_uuid" uuid,
    "status_sesi" "cbt_schedule_status" DEFAULT 'TERJADWAL' NOT NULL,
    "created_by" integer,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_sched_exam" ON "cbt_schedules" ("exam_id", "status_sesi");
CREATE INDEX IF NOT EXISTS "idx_cbt_sched_waktu" ON "cbt_schedules" ("waktu_mulai", "waktu_selesai");
CREATE INDEX IF NOT EXISTS "idx_cbt_sched_kelas" ON "cbt_schedules" ("kelas_kuliah_id");

-- 9. Proctor
CREATE TABLE IF NOT EXISTS "cbt_schedule_proctors" (
    "id" serial PRIMARY KEY NOT NULL,
    "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
    "user_id" integer NOT NULL,
    "nama_pengawas_snapshot" varchar(255),
    "is_koordinator" boolean DEFAULT false NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_schedule_proctors" ADD CONSTRAINT "uq_cbt_sched_proctor" UNIQUE("schedule_id", "user_id");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

-- 10. Peserta
CREATE TABLE IF NOT EXISTS "cbt_participants" (
    "id" serial PRIMARY KEY NOT NULL,
    "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
    "participant_type" "cbt_participant_type" DEFAULT 'MAHASISWA' NOT NULL,
    "nomor_peserta" varchar(64) NOT NULL,
    "user_id" integer,
    "mahasiswa_id" integer,
    "application_id" integer,
    "nama_lengkap" varchar(255) NOT NULL,
    "email" varchar(255),
    "nik" varchar(32),
    "instansi_atau_prodi" varchar(255),
    "posisi_target" varchar(255),
    "access_pin_hash" text,
    "access_pin_encrypted" text,
    "is_attendance_eligible" boolean DEFAULT true NOT NULL,
    "persentase_hadir_snapshot" numeric(5, 2),
    "is_finance_eligible" boolean DEFAULT true NOT NULL,
    "is_eligible_override" boolean DEFAULT false NOT NULL,
    "override_reason" text,
    "extra_time_minutes" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_participants" ADD CONSTRAINT "uq_cbt_sched_nomor_peserta" UNIQUE("schedule_id", "nomor_peserta");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_participant_sched" ON "cbt_participants" ("schedule_id", "participant_type");
CREATE INDEX IF NOT EXISTS "idx_cbt_participant_nomor" ON "cbt_participants" ("nomor_peserta");

-- 11. Attempts
CREATE TABLE IF NOT EXISTS "cbt_attempts" (
    "id" serial PRIMARY KEY NOT NULL,
    "schedule_id" integer NOT NULL REFERENCES "cbt_schedules"("id") ON DELETE CASCADE,
    "participant_id" integer NOT NULL REFERENCES "cbt_participants"("id") ON DELETE CASCADE,
    "status" "cbt_attempt_status" DEFAULT 'IN_PROGRESS' NOT NULL,
    "started_at" timestamp DEFAULT now() NOT NULL,
    "expires_at" timestamp NOT NULL,
    "submitted_at" timestamp,
    "last_heartbeat_at" timestamp DEFAULT now() NOT NULL,
    "active_session_token" varchar(128) NOT NULL,
    "device_fingerprint" varchar(255),
    "ip_address" varchar(64),
    "user_agent" text,
    "question_order_json" jsonb NOT NULL,
    "cheat_violation_count" integer DEFAULT 0 NOT NULL,
    "lock_reason" text,
    "objective_score" numeric(6, 2) DEFAULT '0.00' NOT NULL,
    "essay_score" numeric(6, 2) DEFAULT '0.00' NOT NULL,
    "final_score" numeric(6, 2) DEFAULT '0.00' NOT NULL,
    "is_passed" boolean DEFAULT false NOT NULL,
    "is_synced_to_target" boolean DEFAULT false NOT NULL,
    "synced_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_attempts" ADD CONSTRAINT "uq_cbt_sched_participant_attempt" UNIQUE("schedule_id", "participant_id");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_status" ON "cbt_attempts" ("schedule_id", "status");
CREATE INDEX IF NOT EXISTS "idx_cbt_attempt_token" ON "cbt_attempts" ("active_session_token");

-- 12. Jawaban & Log Kecurangan
CREATE TABLE IF NOT EXISTS "cbt_attempt_answers" (
    "id" serial PRIMARY KEY NOT NULL,
    "attempt_id" integer NOT NULL REFERENCES "cbt_attempts"("id") ON DELETE CASCADE,
    "question_id" integer NOT NULL REFERENCES "cbt_questions"("id") ON DELETE CASCADE,
    "selected_option_ids" jsonb,
    "answer_text" text,
    "attachment_url" text,
    "is_doubtful" boolean DEFAULT false NOT NULL,
    "is_correct" boolean,
    "score_earned" numeric(5, 2) DEFAULT '0.00' NOT NULL,
    "grader_user_id" integer,
    "grader_feedback" text,
    "client_updated_at" timestamp,
    "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$ BEGIN
    ALTER TABLE "cbt_attempt_answers" ADD CONSTRAINT "uq_cbt_attempt_question" UNIQUE("attempt_id", "question_id");
EXCEPTION
    WHEN duplicate_table THEN null;
    WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "idx_cbt_answer_attempt" ON "cbt_attempt_answers" ("attempt_id");

CREATE TABLE IF NOT EXISTS "cbt_cheat_logs" (
    "id" serial PRIMARY KEY NOT NULL,
    "attempt_id" integer NOT NULL REFERENCES "cbt_attempts"("id") ON DELETE CASCADE,
    "event_type" "cbt_cheat_event_type" NOT NULL,
    "keterangan" text NOT NULL,
    "metadata_json" jsonb,
    "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cbt_cheat_attempt" ON "cbt_cheat_logs" ("attempt_id", "created_at");

