-- Migration: 0103_sync_invitation_status_active_users
-- Description: Sync active users with completed password setup to teraktivasi status, and add optimized index

-- 1. Tandai akun yang sudah aktif dan tidak wajib ganti password sebagai 'teraktivasi'
UPDATE "users"
SET "invitation_status" = 'teraktivasi',
    "invitation_accepted_at" = COALESCE("invitation_accepted_at", now())
WHERE "is_active" = true 
  AND "must_change_password" = false
  AND "invitation_status" IN ('belum_dikirim', 'gagal');

-- 2. Buat composite index untuk pencarian dan filter cepat di manajemen pengguna
CREATE INDEX IF NOT EXISTS "idx_users_invitation_status_role" ON "users" ("invitation_status", "role");
