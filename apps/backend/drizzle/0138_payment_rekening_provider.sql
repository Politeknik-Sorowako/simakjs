-- 0138_payment_rekening_provider.sql
-- Fondasi konfigurasi pembayaran UKT & PMB: rekening per kategori dan provider config.
-- Idempoten: aman dijalankan berulang.

DO $$
BEGIN
  CREATE TYPE "payment_kategori" AS ENUM ('ukt', 'pmb_pendaftaran', 'pmb_daftar_ulang');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "payment_provider_type" AS ENUM ('kopra_h2h', 'snap', 'midtrans', 'statement_import', 'mock');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "payment_provider_config" (
  "id" serial PRIMARY KEY,
  "provider" "payment_provider_type" NOT NULL,
  "base_url" varchar(255),
  "client_id" varchar(150),
  "config_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_provider_config_provider_uidx"
  ON "payment_provider_config" ("provider");

CREATE TABLE IF NOT EXISTS "rekening_pembayaran" (
  "id" serial PRIMARY KEY,
  "kategori" "payment_kategori" NOT NULL,
  "nama_rekening" varchar(150) NOT NULL,
  "nomor_rekening" varchar(50) NOT NULL,
  "bank" varchar(100) NOT NULL,
  "merchant_id" varchar(100),
  "va_prefix" varchar(30),
  "provider_id" integer REFERENCES "payment_provider_config"("id") ON DELETE SET NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "rekening_pembayaran_kategori_uidx"
  ON "rekening_pembayaran" ("kategori");

CREATE INDEX IF NOT EXISTS "rekening_pembayaran_active_idx"
  ON "rekening_pembayaran" ("is_active");

-- Seed konfigurasi provider mock bawaan (idempoten).
INSERT INTO "payment_provider_config" ("provider", "base_url", "client_id", "config_json", "is_active")
VALUES ('mock', NULL, NULL, '{}'::jsonb, true)
ON CONFLICT ("provider") DO NOTHING;
