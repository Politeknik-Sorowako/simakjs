-- 0145_cpl_aspek_sn_dikti.sql
-- Klasifikasi 4 aspek CPL sesuai SN-DIKTI (Permendikbud No. 3/2020):
-- sikap, pengetahuan, keterampilan_umum, keterampilan_khusus.
-- `sumber` menandai aspek berasal dari ketentuan nasional (sn_dikti) atau rumusan prodi.
-- Idempoten: aman dijalankan berulang.

DO $$
BEGIN
  CREATE TYPE "cpl_aspek" AS ENUM ('sikap', 'pengetahuan', 'keterampilan_umum', 'keterampilan_khusus');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "aspek" "cpl_aspek";
ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "sumber" varchar(20);

UPDATE "cpl" SET "aspek" = 'pengetahuan' WHERE "aspek" IS NULL;
UPDATE "cpl" SET "sumber" = CASE
  WHEN "aspek" IN ('sikap', 'keterampilan_umum') THEN 'sn_dikti'
  ELSE 'prodi'
END WHERE "sumber" IS NULL;

ALTER TABLE "cpl" ALTER COLUMN "aspek" SET DEFAULT 'pengetahuan';
ALTER TABLE "cpl" ALTER COLUMN "aspek" SET NOT NULL;
ALTER TABLE "cpl" ALTER COLUMN "sumber" SET DEFAULT 'prodi';
ALTER TABLE "cpl" ALTER COLUMN "sumber" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "cpl_aspek_idx" ON "cpl" ("aspek");
