-- Backfill presensi_praktikum default ('hadir', durasi_mangkir = 0) untuk BAP praktikum yang belum memiliki data presensi
-- bagi seluruh mahasiswa aktif yang terdaftar sebagai anggota rombel_praktikum_mahasiswa pada rombel tersebut.
-- Idempoten: hanya memasukkan record jika pasangan (bap_praktikum_id, mahasiswa_id) belum ada di tabel presensi_praktikum.

INSERT INTO "presensi_praktikum" ("bap_praktikum_id", "mahasiswa_id", "status", "durasi_mangkir")
SELECT bp."id", rpm."mahasiswa_id", 'hadir', 0
FROM "bap_praktikum" bp
INNER JOIN "rombel_praktikum_mahasiswa" rpm ON rpm."rombel_praktikum_id" = bp."rombel_praktikum_id"
INNER JOIN "mahasiswa" m ON m."id" = rpm."mahasiswa_id"
WHERE LOWER(COALESCE(m."status", 'aktif')) != 'cuti'
  AND NOT EXISTS (
    SELECT 1 FROM "presensi_praktikum" pp
    WHERE pp."bap_praktikum_id" = bp."id"
      AND pp."mahasiswa_id" = rpm."mahasiswa_id"
  );
