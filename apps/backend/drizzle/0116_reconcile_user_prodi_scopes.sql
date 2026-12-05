-- Rekonsiliasi dua store scope prodi:
--   `users.prodi_ids` (legacy) vs `user_prodi_scopes` (kanonik).
-- Idempotent; aman dijalankan berulang.

-- 1) Backfill scope untuk user yang BELUM punya baris scope (legacy-only),
--    dari kolom `prodi_ids` — mencegah lockout kaprodi/prodi data lama.
INSERT INTO "user_prodi_scopes" ("user_id", "program_studi_id")
SELECT u."id", (elem)::int
FROM "users" u
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN jsonb_typeof(u."prodi_ids") = 'array' THEN u."prodi_ids" ELSE '[]'::jsonb END
) AS elem
WHERE elem ~ '^[0-9]+$'
  AND EXISTS (SELECT 1 FROM "program_studi" ps WHERE ps."id" = (elem)::int)
  AND NOT EXISTS (SELECT 1 FROM "user_prodi_scopes" s WHERE s."user_id" = u."id")
ON CONFLICT ("user_id", "program_studi_id") DO NOTHING;

-- 2) Jadikan `user_prodi_scopes` kanonik: mirror `prodi_ids` <- scopes untuk
--    user yang sudah punya baris scope (menghapus ID yang sudah dicabut),
--    kecuali user ber-scope global.
UPDATE "users" u
SET "prodi_ids" = COALESCE(
  (
    SELECT jsonb_agg(s."program_studi_id" ORDER BY s."program_studi_id")
    FROM "user_prodi_scopes" s
    WHERE s."user_id" = u."id"
  ),
  '[]'::jsonb
)
WHERE u."is_global_scope" = false
  AND EXISTS (SELECT 1 FROM "user_prodi_scopes" s WHERE s."user_id" = u."id");
