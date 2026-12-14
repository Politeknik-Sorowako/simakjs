-- 0136_krs_is_withheld.sql
-- Rilis nilai per mahasiswa: ketika rilis ditahan (`is_withheld = true`), nilai KRS
-- tersebut disembunyikan dari mahasiswa (KHS/Transkrip) dan dikecualikan dari IPS/IPK
-- walau kelas induk sudah dikunci/dirilis. Dosen/admin tetap dapat mengedit nilainya.
-- Idempoten: aman dijalankan berulang.
ALTER TABLE "krs" ADD COLUMN IF NOT EXISTS "is_withheld" boolean NOT NULL DEFAULT false;
