-- 0128_cbt_allow_section_navigation.sql
-- Opsi "peserta boleh berpindah antar kelompok soal" (maju/kembali) pada paket
-- ujian dengan kelompok berdurasi. Default mati agar perilaku lama tetap.
-- `cbt_attempts.allow_section_navigation` adalah snapshot kebijakan saat attempt
-- dimulai supaya perubahan paket tidak mengubah pengerjaan yang berjalan.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cbt_exams" ADD COLUMN IF NOT EXISTS "allow_section_navigation" boolean DEFAULT false NOT NULL;
ALTER TABLE "cbt_attempts" ADD COLUMN IF NOT EXISTS "allow_section_navigation" boolean DEFAULT false NOT NULL;
