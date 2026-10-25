-- Backfill periode_id pada tabel pelanggaran yang masih bernilai NULL sesuai formula pemetaan tanggal BPA (idempotent)
-- Bulan 8-12: Ganjil (YYYY1)
-- Bulan 1: Lanjutan Ganjil ((YYYY-1)1)
-- Bulan 2-7: Genap ((YYYY-1)2)
UPDATE "pelanggaran"
SET "periode_id" = (
  CASE
    WHEN EXTRACT(MONTH FROM "tanggal") >= 8 THEN EXTRACT(YEAR FROM "tanggal")::text || '1'
    WHEN EXTRACT(MONTH FROM "tanggal") = 1 THEN (EXTRACT(YEAR FROM "tanggal") - 1)::text || '1'
    ELSE (EXTRACT(YEAR FROM "tanggal") - 1)::text || '2'
  END
)
WHERE "periode_id" IS NULL AND "tanggal" IS NOT NULL;
