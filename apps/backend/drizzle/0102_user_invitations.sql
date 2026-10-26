-- Migration: 0102_user_invitations
-- Description: Add user invitation tracking, columns on users, and user_invitations table

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invitation_status" varchar(20) DEFAULT 'belum_dikirim' NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invitation_sent_at" timestamp;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "invitation_accepted_at" timestamp;
CREATE INDEX IF NOT EXISTS "idx_users_invitation_status" ON "users" ("invitation_status");

CREATE TABLE IF NOT EXISTS "user_invitations" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "email" varchar(255) NOT NULL,
  "token" varchar(255) NOT NULL UNIQUE,
  "status" varchar(20) DEFAULT 'pending' NOT NULL,
  "expires_at" timestamp NOT NULL,
  "sent_at" timestamp DEFAULT now() NOT NULL,
  "accepted_at" timestamp,
  "sent_by_user_id" integer REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_user_invitations_user_id" ON "user_invitations" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_user_invitations_token" ON "user_invitations" ("token");

-- Backfill: Pengguna yang sudah aktif ditandai sebagai 'teraktivasi'
UPDATE "users" 
SET "invitation_status" = 'teraktivasi' 
WHERE "is_active" = true AND "invitation_status" = 'belum_dikirim';
