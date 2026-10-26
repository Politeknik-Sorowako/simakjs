CREATE TABLE IF NOT EXISTS "payment_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" varchar(60) NOT NULL UNIQUE,
	"kategori" varchar(30) NOT NULL,
	"tagihan_id" integer REFERENCES "tagihan"("id") ON DELETE CASCADE,
	"termin_ke" integer,
	"application_id" integer REFERENCES "applications"("id") ON DELETE CASCADE,
	"user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
	"mahasiswa_id" integer REFERENCES "mahasiswa"("id") ON DELETE SET NULL,
	"nominal" integer NOT NULL,
	"metode_pembayaran" varchar(30) NOT NULL,
	"channel_kode" varchar(50),
	"status" varchar(30) DEFAULT 'pending' NOT NULL,
	"qr_string" text,
	"va_number" varchar(60),
	"bukti_bayar_url" text,
	"catatan_pembayar" text,
	"verified_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
	"verified_at" timestamp,
	"catatan_verifikasi" text,
	"gateway_ref" varchar(100),
	"paid_at" timestamp,
	"expired_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "payment_orders_order_id_idx" ON "payment_orders" ("order_id");
CREATE INDEX IF NOT EXISTS "payment_orders_tagihan_id_idx" ON "payment_orders" ("tagihan_id");
CREATE INDEX IF NOT EXISTS "payment_orders_application_id_idx" ON "payment_orders" ("application_id");
CREATE INDEX IF NOT EXISTS "payment_orders_status_idx" ON "payment_orders" ("status");
CREATE INDEX IF NOT EXISTS "payment_orders_created_at_idx" ON "payment_orders" ("created_at");
