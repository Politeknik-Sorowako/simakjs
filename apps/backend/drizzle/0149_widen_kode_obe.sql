-- 0149_widen_kode_obe.sql
-- Perluas panjang kolom kode CPMK & Sub-CPMK agar muat kodefikasi otomatis
-- berprefiks komponen penyusun, mis. `TI001-CPMK-001` dan `TI001-CPMK-001.001`.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cpmk" ALTER COLUMN "kode" TYPE varchar(64);
ALTER TABLE "sub_cpmk" ALTER COLUMN "kode" TYPE varchar(64);
