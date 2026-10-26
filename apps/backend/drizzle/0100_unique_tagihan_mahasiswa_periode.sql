-- Migration: 0100_unique_tagihan_mahasiswa_periode
-- Tujuan:
-- 1. Bersihkan record duplikat lama pada tabel tagihan (pertahankan 1 record dengan nominal_terbayar > 0 atau ID terkecil).
-- 2. Tambahkan unique constraint / unique index pada (mahasiswa_id, periode_id) agar tidak terjadi race-condition double billing.

-- Hapus duplikat yang belum terbayar (nominal_terbayar = 0) jika ada lebih dari 1 record untuk (mahasiswa_id, periode_id)
DELETE FROM tagihan
WHERE id IN (
  SELECT t.id
  FROM tagihan t
  JOIN (
    SELECT mahasiswa_id, periode_id, MIN(id) AS keep_id
    FROM tagihan
    GROUP BY mahasiswa_id, periode_id
    HAVING COUNT(*) > 1
  ) dups ON t.mahasiswa_id = dups.mahasiswa_id 
        AND t.periode_id = dups.periode_id 
        AND t.id <> dups.keep_id
  WHERE t.nominal_terbayar = 0
);

-- Buat Unique Index idempoten pada (mahasiswa_id, periode_id)
CREATE UNIQUE INDEX IF NOT EXISTS tagihan_mahasiswa_periode_unique_idx
ON tagihan (mahasiswa_id, periode_id);
