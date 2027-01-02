-- 0150_rps_topik_sub_cpmk.sql
-- Pivot relasi banyak-ke-banyak antara topik/materi RPS (rps_topik) dan Sub-CPMK.
-- Sub-CPMK menjadi entri utama kontribusi materi; CPMK induk diturunkan otomatis.
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "rps_topik_sub_cpmk" (
  "id" serial PRIMARY KEY NOT NULL,
  "rps_topik_id" integer NOT NULL REFERENCES "rps_topik"("id") ON DELETE CASCADE,
  "sub_cpmk_id" integer NOT NULL REFERENCES "sub_cpmk"("id") ON DELETE CASCADE,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "rps_topik_sub_cpmk_unique"
  ON "rps_topik_sub_cpmk" ("rps_topik_id", "sub_cpmk_id");

CREATE INDEX IF NOT EXISTS "rps_topik_sub_cpmk_topik_idx"
  ON "rps_topik_sub_cpmk" ("rps_topik_id");

CREATE INDEX IF NOT EXISTS "rps_topik_sub_cpmk_sub_cpmk_idx"
  ON "rps_topik_sub_cpmk" ("sub_cpmk_id");

-- Bersihkan referensi yatim (legacy) yang menunjuk Sub-CPMK sudah tidak ada,
-- agar backfill di bawah tidak gagal karena foreign key.
UPDATE "rps_topik" rt
SET "sub_cpmk_id" = NULL
WHERE rt."sub_cpmk_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "sub_cpmk" sc WHERE sc."id" = rt."sub_cpmk_id"
  );

-- Backfill idempoten dari relasi tunggal lama (rps_topik.sub_cpmk_id).
INSERT INTO "rps_topik_sub_cpmk" ("rps_topik_id", "sub_cpmk_id")
SELECT rt."id", rt."sub_cpmk_id"
FROM "rps_topik" rt
INNER JOIN "sub_cpmk" sc ON sc."id" = rt."sub_cpmk_id"
WHERE rt."sub_cpmk_id" IS NOT NULL
ON CONFLICT ("rps_topik_id", "sub_cpmk_id") DO NOTHING;

-- Pastikan CPMK induk dari Sub-CPMK lama juga tertaut di pivot CPMK.
INSERT INTO "rps_topik_cpmk" ("rps_topik_id", "cpmk_id", "bobot")
SELECT rt."id", sc."cpmk_id", NULL
FROM "rps_topik" rt
INNER JOIN "sub_cpmk" sc ON sc."id" = rt."sub_cpmk_id"
WHERE rt."sub_cpmk_id" IS NOT NULL
ON CONFLICT ("rps_topik_id", "cpmk_id") DO NOTHING;
