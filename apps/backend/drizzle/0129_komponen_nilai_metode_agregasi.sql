-- 0129_komponen_nilai_metode_agregasi.sql
-- Opsi metode agregasi nilai sub-komponen per komponen nilai:
--   BOBOT     (default, perilaku lama): rata-rata berbobot, komponen lengkap
--             hanya bila seluruh sub terisi dan total bobot sub = 100%.
--   TERTINGGI : nilai komponen = nilai sub-komponen tertinggi yang terisi,
--               bobot diabaikan. Berguna untuk nilai remedial agar nilai
--               terakhir tidak pernah turun di bawah nilai sebelumnya.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "komponen_nilai" ADD COLUMN IF NOT EXISTS "metode_agregasi" varchar(20) DEFAULT 'BOBOT' NOT NULL;
