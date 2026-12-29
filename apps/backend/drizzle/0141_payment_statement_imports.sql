-- 0141_payment_statement_imports.sql
-- Riwayat impor mutasi/statement CSV dan baris hasil klasifikasinya (matched/unmatched/mismatch/error).
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "payment_statement_imports" (
  "id" serial PRIMARY KEY,
  "rekening_id" integer REFERENCES "rekening_pembayaran"("id") ON DELETE SET NULL,
  "file_name" varchar(255),
  "total_rows" integer NOT NULL DEFAULT 0,
  "matched_count" integer NOT NULL DEFAULT 0,
  "unmatched_count" integer NOT NULL DEFAULT 0,
  "mismatch_count" integer NOT NULL DEFAULT 0,
  "error_count" integer NOT NULL DEFAULT 0,
  "imported_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "payment_statement_imports_rekening_idx"
  ON "payment_statement_imports" ("rekening_id");

CREATE TABLE IF NOT EXISTS "payment_statement_rows" (
  "id" serial PRIMARY KEY,
  "import_id" integer NOT NULL REFERENCES "payment_statement_imports"("id") ON DELETE CASCADE,
  "row_number" integer NOT NULL,
  "tanggal" varchar(20),
  "va_number" varchar(100),
  "nominal" integer,
  "direction" varchar(20),
  "raw_status" varchar(50),
  "berita" text,
  "classification" varchar(20) NOT NULL,
  "message" text,
  "matched_order_id" integer REFERENCES "payment_orders"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "payment_statement_rows_import_idx"
  ON "payment_statement_rows" ("import_id");

CREATE INDEX IF NOT EXISTS "payment_statement_rows_classification_idx"
  ON "payment_statement_rows" ("classification");
