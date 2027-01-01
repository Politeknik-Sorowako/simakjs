-- 0144_rps_topik_cpmk.sql
-- Pivot relasi berbobot antara topik/materi RPS (rps_topik) dan CPMK.
-- Satu topik dapat berkontribusi pada lebih dari satu CPMK dengan bobot.
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "rps_topik_cpmk" (
  "id" serial PRIMARY KEY NOT NULL,
  "rps_topik_id" integer NOT NULL REFERENCES "rps_topik"("id") ON DELETE CASCADE,
  "cpmk_id" integer NOT NULL REFERENCES "cpmk"("id") ON DELETE CASCADE,
  "bobot" numeric(5, 2),
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "rps_topik_cpmk_unique"
  ON "rps_topik_cpmk" ("rps_topik_id", "cpmk_id");

CREATE INDEX IF NOT EXISTS "rps_topik_cpmk_topik_idx"
  ON "rps_topik_cpmk" ("rps_topik_id");

CREATE INDEX IF NOT EXISTS "rps_topik_cpmk_cpmk_idx"
  ON "rps_topik_cpmk" ("cpmk_id");

-- Backfill idempoten dari relasi tunggal lama (rps_topik.cpmk_id)
INSERT INTO "rps_topik_cpmk" ("rps_topik_id", "cpmk_id", "bobot")
SELECT "id", "cpmk_id", NULL
FROM "rps_topik"
WHERE "cpmk_id" IS NOT NULL
ON CONFLICT ("rps_topik_id", "cpmk_id") DO NOTHING;
