-- 0139_payment_orders_provider_fields.sql
-- Menambahkan jejak provider, rekening, dan referensi eksternal pada payment_orders.
-- Idempoten: aman dijalankan berulang.

ALTER TABLE "payment_orders" ADD COLUMN IF NOT EXISTS "provider" "payment_provider_type";
ALTER TABLE "payment_orders" ADD COLUMN IF NOT EXISTS "rekening_id" integer REFERENCES "rekening_pembayaran"("id") ON DELETE SET NULL;
ALTER TABLE "payment_orders" ADD COLUMN IF NOT EXISTS "external_ref" varchar(150);

CREATE INDEX IF NOT EXISTS "payment_orders_provider_idx" ON "payment_orders" ("provider");
CREATE INDEX IF NOT EXISTS "payment_orders_rekening_id_idx" ON "payment_orders" ("rekening_id");
CREATE INDEX IF NOT EXISTS "payment_orders_va_number_idx" ON "payment_orders" ("va_number");
