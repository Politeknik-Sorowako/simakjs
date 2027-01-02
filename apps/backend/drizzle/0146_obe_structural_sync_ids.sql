-- 0146_obe_structural_sync_ids.sql
-- Penanda sinkronisasi PDDIKTI untuk data struktural OBE (cpl, cpmk, profil_lulusan).
-- Bobot kontribusi (pivot) TIDAK termasuk di sini dan tidak boleh ditulis feeder.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "id_pddikti" varchar(50);
ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "is_synced" boolean DEFAULT false NOT NULL;
ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "last_sync_at" timestamp;
UPDATE "cpl" SET "is_synced" = false WHERE "is_synced" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "cpl_id_pddikti_unique"
  ON "cpl" ("id_pddikti") WHERE "id_pddikti" IS NOT NULL;

ALTER TABLE "cpmk" ADD COLUMN IF NOT EXISTS "id_pddikti" varchar(50);
ALTER TABLE "cpmk" ADD COLUMN IF NOT EXISTS "is_synced" boolean DEFAULT false NOT NULL;
ALTER TABLE "cpmk" ADD COLUMN IF NOT EXISTS "last_sync_at" timestamp;
UPDATE "cpmk" SET "is_synced" = false WHERE "is_synced" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "cpmk_id_pddikti_unique"
  ON "cpmk" ("id_pddikti") WHERE "id_pddikti" IS NOT NULL;

ALTER TABLE "profil_lulusan" ADD COLUMN IF NOT EXISTS "id_pddikti" varchar(50);
ALTER TABLE "profil_lulusan" ADD COLUMN IF NOT EXISTS "is_synced" boolean DEFAULT false NOT NULL;
ALTER TABLE "profil_lulusan" ADD COLUMN IF NOT EXISTS "last_sync_at" timestamp;
UPDATE "profil_lulusan" SET "is_synced" = false WHERE "is_synced" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "profil_lulusan_id_pddikti_unique"
  ON "profil_lulusan" ("id_pddikti") WHERE "id_pddikti" IS NOT NULL;
