-- 0137_khs_approvals.sql
-- Prosedur approval berjenjang KHS (Tahap 1: Kaprodi -> Tahap 2: Wakil Direktur I Bidang Akademik)
-- disertai penguncian hash nilai sementara dan relasi ke tanda tangan digital (document_signatures).
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "khs_approvals" (
  "id" serial PRIMARY KEY,
  "mahasiswa_id" integer NOT NULL REFERENCES "mahasiswa"("id") ON DELETE CASCADE,
  "periode_id" varchar(5) NOT NULL REFERENCES "periode_akademik"("id") ON DELETE CASCADE,
  "status" varchar(32) NOT NULL DEFAULT 'BELUM_DISETUJUI',
  "kaprodi_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "kaprodi_actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "kaprodi_nama" varchar(255),
  "kaprodi_jabatan" varchar(150),
  "kaprodi_nip" varchar(50),
  "kaprodi_approved_at" timestamp,
  "kaprodi_doc_hash" varchar(64),
  "wadir1_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "wadir1_actor_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "wadir1_nama" varchar(255),
  "wadir1_jabatan" varchar(150),
  "wadir1_nip" varchar(50),
  "wadir1_approved_at" timestamp,
  "signature_id" integer REFERENCES "document_signatures"("id") ON DELETE SET NULL,
  "verify_uuid" uuid,
  "revoked_at" timestamp,
  "revoked_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "revoke_reason" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "khs_approvals_mhs_periode_uidx"
  ON "khs_approvals" ("mahasiswa_id", "periode_id");

CREATE INDEX IF NOT EXISTS "khs_approvals_periode_status_idx"
  ON "khs_approvals" ("periode_id", "status");

-- Backfill idempoten dari tanda tangan KHS aktif yang sudah terbit sebelum migrasi ini.
INSERT INTO "khs_approvals" (
  "mahasiswa_id",
  "periode_id",
  "status",
  "kaprodi_user_id",
  "kaprodi_actor_user_id",
  "kaprodi_nama",
  "kaprodi_jabatan",
  "kaprodi_approved_at",
  "kaprodi_doc_hash",
  "signature_id",
  "verify_uuid",
  "created_at",
  "updated_at"
)
SELECT DISTINCT ON (m.id, p.id)
  m.id,
  p.id,
  'DISAHKAN',
  ds.signer_user_id,
  ds.signer_user_id,
  ds.signer_nama,
  ds.signer_jabatan,
  ds.signed_at,
  ds.doc_hash,
  ds.id,
  ds.verify_uuid,
  ds.signed_at,
  ds.signed_at
FROM "document_signatures" ds
INNER JOIN "mahasiswa" m ON m.id = CAST(split_part(ds.ref_id, ':', 2) AS integer)
INNER JOIN "periode_akademik" p ON p.id = split_part(ds.ref_id, ':', 3)
WHERE ds.tenant = 'simak'
  AND ds.doc_type = 'KHS'
  AND ds.revoked_at IS NULL
  AND ds.ref_id ~ '^khs:[0-9]+:.+$'
ORDER BY m.id, p.id, ds.signed_at DESC, ds.id DESC
ON CONFLICT ("mahasiswa_id", "periode_id") DO NOTHING;
