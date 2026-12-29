-- 0140_jenis_transaksi.sql
-- Master kategori transaksi dinamis (bukan enum hardcode) + seed bawaan UKT/PMB.
-- Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "jenis_transaksi" (
  "id" serial PRIMARY KEY,
  "kode" varchar(30) NOT NULL,
  "nama" varchar(100) NOT NULL,
  "ref_type" varchar(20) NOT NULL DEFAULT 'none',
  "kelompok" varchar(20) NOT NULL DEFAULT 'lainnya',
  "is_system" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "jenis_transaksi_kode_uidx"
  ON "jenis_transaksi" ("kode");

CREATE INDEX IF NOT EXISTS "jenis_transaksi_ref_type_idx"
  ON "jenis_transaksi" ("ref_type");

CREATE INDEX IF NOT EXISTS "jenis_transaksi_kelompok_idx"
  ON "jenis_transaksi" ("kelompok");

INSERT INTO "jenis_transaksi" ("kode", "nama", "ref_type", "kelompok", "is_system", "is_active")
VALUES
  ('ukt', 'UKT / SPP', 'tagihan', 'ukt', true, true),
  ('pmb_pendaftaran', 'Biaya Pendaftaran PMB', 'application', 'pmb', true, true),
  ('pmb_daftar_ulang', 'Daftar Ulang PMB', 'application', 'pmb', true, true)
ON CONFLICT ("kode") DO NOTHING;
