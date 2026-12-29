-- 0142_payment_va_callback_reconciliation.sql
-- Static Virtual Account allocations, callback log (idempotency), dan rekap rekonsiliasi harian.
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "payment_va_allocations" (
  "id" serial PRIMARY KEY,
  "va_number" varchar(64) NOT NULL,
  "mahasiswa_id" integer REFERENCES "mahasiswa"("id") ON DELETE SET NULL,
  "application_id" integer REFERENCES "applications"("id") ON DELETE SET NULL,
  "kategori" "payment_kategori" NOT NULL,
  "rekening_id" integer REFERENCES "rekening_pembayaran"("id") ON DELETE SET NULL,
  "status" varchar(20) NOT NULL DEFAULT 'active',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_va_allocations_va_number_uidx"
  ON "payment_va_allocations" ("va_number");
CREATE INDEX IF NOT EXISTS "payment_va_allocations_mahasiswa_idx"
  ON "payment_va_allocations" ("mahasiswa_id");
CREATE INDEX IF NOT EXISTS "payment_va_allocations_application_idx"
  ON "payment_va_allocations" ("application_id");
CREATE INDEX IF NOT EXISTS "payment_va_allocations_status_idx"
  ON "payment_va_allocations" ("status");
CREATE INDEX IF NOT EXISTS "payment_va_allocations_rekening_idx"
  ON "payment_va_allocations" ("rekening_id");

DO $$
BEGIN
  ALTER TABLE "payment_va_allocations"
    ADD CONSTRAINT "payment_va_allocations_identity_check"
    CHECK (
      (CASE WHEN "mahasiswa_id" IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN "application_id" IS NOT NULL THEN 1 ELSE 0 END) = 1
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "payment_callbacks" (
  "id" serial PRIMARY KEY,
  "idempotency_key" varchar(150) NOT NULL,
  "provider" "payment_provider_type",
  "order_id" varchar(60),
  "va_number" varchar(64),
  "nominal" integer,
  "status" varchar(20) NOT NULL DEFAULT 'received',
  "raw_payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "signature_valid" boolean NOT NULL DEFAULT false,
  "error_message" text,
  "processed_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_callbacks_idempotency_key_uidx"
  ON "payment_callbacks" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "payment_callbacks_order_idx"
  ON "payment_callbacks" ("order_id");
CREATE INDEX IF NOT EXISTS "payment_callbacks_va_number_idx"
  ON "payment_callbacks" ("va_number");
CREATE INDEX IF NOT EXISTS "payment_callbacks_status_idx"
  ON "payment_callbacks" ("status");

CREATE TABLE IF NOT EXISTS "payment_reconciliations" (
  "id" serial PRIMARY KEY,
  "rekening_id" integer REFERENCES "rekening_pembayaran"("id") ON DELETE SET NULL,
  "tanggal" date NOT NULL,
  "saldo_awal" integer NOT NULL DEFAULT 0,
  "total_masuk" integer NOT NULL DEFAULT 0,
  "total_keluar" integer NOT NULL DEFAULT 0,
  "total_sistem" integer NOT NULL DEFAULT 0,
  "selisih" integer NOT NULL DEFAULT 0,
  "matched_count" integer NOT NULL DEFAULT 0,
  "unmatched_count" integer NOT NULL DEFAULT 0,
  "mismatch_count" integer NOT NULL DEFAULT 0,
  "status" varchar(20) NOT NULL DEFAULT 'unmatched',
  "catatan" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_reconciliations_rekening_tanggal_uidx"
  ON "payment_reconciliations" ("rekening_id", "tanggal");
CREATE INDEX IF NOT EXISTS "payment_reconciliations_tanggal_idx"
  ON "payment_reconciliations" ("tanggal");
CREATE INDEX IF NOT EXISTS "payment_reconciliations_status_idx"
  ON "payment_reconciliations" ("status");
