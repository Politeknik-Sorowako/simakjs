-- Backfill presensi default ('hadir', durasi_mangkir = 0) untuk BAP yang belum memiliki data presensi
-- bagi seluruh mahasiswa aktif yang terdaftar di KRS kelas kuliah tersebut.
-- Idempoten: hanya memasukkan record jika pasangan (bap_id, mahasiswa_id) belum ada di tabel presensi.

INSERT INTO "presensi" ("bap_id", "mahasiswa_id", "status", "durasi_mangkir")
SELECT b."id", k."mahasiswa_id", 'hadir', 0
FROM "bap" b
INNER JOIN "krs" k ON k."kelas_kuliah_id" = b."kelas_kuliah_id"
INNER JOIN "mahasiswa" m ON m."id" = k."mahasiswa_id"
WHERE LOWER(COALESCE(m."status", 'aktif')) != 'cuti'
  AND NOT EXISTS (
    SELECT 1 FROM "presensi" p
    WHERE p."bap_id" = b."id"
      AND p."mahasiswa_id" = k."mahasiswa_id"
  );

