-- 0147_cpl_baku_sn_dikti.sql
-- Referensi butir baku CPL SN-DIKTI (sikap & keterampilan umum) + relasi adopsi
-- pada tabel cpl. Seed bersifat referensi awal; tim kurikulum dapat memverifikasi
-- rumusan resmi regulasi. Idempoten: aman dijalankan berulang.

CREATE TABLE IF NOT EXISTS "cpl_baku" (
  "id" serial PRIMARY KEY NOT NULL,
  "aspek" "cpl_aspek" NOT NULL,
  "jenjang" varchar(10) NOT NULL,
  "kode" varchar(20) NOT NULL,
  "deskripsi" text NOT NULL,
  "rujukan" varchar(255),
  "urutan" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "cpl_baku_aspek_jenjang_kode_unique"
  ON "cpl_baku" ("aspek", "jenjang", "kode");

ALTER TABLE "cpl" ADD COLUMN IF NOT EXISTS "cpl_baku_id" integer REFERENCES "cpl_baku"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "cpl_cpl_baku_id_idx" ON "cpl" ("cpl_baku_id");

-- ── Butir baku Sikap (berlaku semua jenjang) ──────────────────────────────────
INSERT INTO "cpl_baku" ("aspek", "jenjang", "kode", "deskripsi", "rujukan", "urutan") VALUES
('sikap', 'SEMUA', 'S1', 'Bertakwa kepada Tuhan Yang Maha Esa.', 'Permendikbud No. 3/2020 SN-DIKTI', 1),
('sikap', 'SEMUA', 'S2', 'Memiliki moral, etika, dan kepribadian yang baik.', 'Permendikbud No. 3/2020 SN-DIKTI', 2),
('sikap', 'SEMUA', 'S3', 'Menghargai keanekaragaman budaya, pandangan, agama, dan kepercayaan, serta pendapat atau temuan orisinal orang lain.', 'Permendikbud No. 3/2020 SN-DIKTI', 3),
('sikap', 'SEMUA', 'S4', 'Berkontribusi dalam peningkatan mutu kehidupan bermasyarakat, berbangsa, bernegara, dan kemajuan peradaban berdasarkan Pancasila.', 'Permendikbud No. 3/2020 SN-DIKTI', 4),
('sikap', 'SEMUA', 'S5', 'Bekerja sama serta memiliki kepekaan sosial dan kepedulian terhadap masyarakat dan lingkungan.', 'Permendikbud No. 3/2020 SN-DIKTI', 5),
('sikap', 'SEMUA', 'S6', 'Taat hukum dan disiplin dalam kehidupan bermasyarakat dan bernegara.', 'Permendikbud No. 3/2020 SN-DIKTI', 6),
('sikap', 'SEMUA', 'S7', 'Mengutamakan kepentingan nasional dan kepentingan bersama di atas kepentingan pribadi dan golongan.', 'Permendikbud No. 3/2020 SN-DIKTI', 7),
('sikap', 'SEMUA', 'S8', 'Menjunjung tinggi nilai kemanusiaan dalam menjalankan tugas berdasarkan agama, moral, dan etika.', 'Permendikbud No. 3/2020 SN-DIKTI', 8),
('sikap', 'SEMUA', 'S9', 'Menginternalisasi nilai, norma, dan etika akademik serta semangat kemandirian, kejuangan, dan kewirausahaan.', 'Permendikbud No. 3/2020 SN-DIKTI', 9)
ON CONFLICT ("aspek", "jenjang", "kode") DO NOTHING;

-- ── Butir baku Keterampilan Umum (D4 & S1) ────────────────────────────────────
INSERT INTO "cpl_baku" ("aspek", "jenjang", "kode", "deskripsi", "rujukan", "urutan") VALUES
('keterampilan_umum', 'D4', 'KU1', 'Menerapkan pemikiran logis, kritis, sistematis, dan inovatif dalam konteks pengembangan atau implementasi ilmu pengetahuan dan/atau teknologi sesuai bidang keahlian.', 'Permendikbud No. 3/2020 SN-DIKTI', 1),
('keterampilan_umum', 'D4', 'KU2', 'Menunjukkan kinerja mandiri, bermutu, dan terukur.', 'Permendikbud No. 3/2020 SN-DIKTI', 2),
('keterampilan_umum', 'D4', 'KU3', 'Mengkaji implikasi pengembangan atau implementasi ilmu pengetahuan dan teknologi terhadap kesejahteraan masyarakat.', 'Permendikbud No. 3/2020 SN-DIKTI', 3),
('keterampilan_umum', 'D4', 'KU4', 'Menyusun deskripsi saintifik hasil kajian secara sistematis dan logis.', 'Permendikbud No. 3/2020 SN-DIKTI', 4),
('keterampilan_umum', 'D4', 'KU5', 'Mengambil keputusan secara tepat dalam konteks penyelesaian masalah berdasarkan hasil analisis informasi dan data.', 'Permendikbud No. 3/2020 SN-DIKTI', 5),
('keterampilan_umum', 'D4', 'KU6', 'Memelihara dan mengembangkan jaringan kerja serta hubungan kerja dengan pemangku kepentingan.', 'Permendikbud No. 3/2020 SN-DIKTI', 6),
('keterampilan_umum', 'D4', 'KU7', 'Bertanggung jawab atas pencapaian hasil kerja kelompok dan melakukan supervisi serta evaluasi terhadap penyelesaian pekerjaan.', 'Permendikbud No. 3/2020 SN-DIKTI', 7),
('keterampilan_umum', 'D4', 'KU8', 'Melakukan evaluasi diri dan mengelola pembelajaran secara mandiri.', 'Permendikbud No. 3/2020 SN-DIKTI', 8),
('keterampilan_umum', 'D4', 'KU9', 'Mendokumentasikan, menyimpan, mengamankan, dan menemukan kembali data untuk menjamin kesahihan dan mencegah plagiasi.', 'Permendikbud No. 3/2020 SN-DIKTI', 9),
('keterampilan_umum', 'S1', 'KU1', 'Menerapkan pemikiran logis, kritis, sistematis, dan inovatif dalam konteks pengembangan atau implementasi ilmu pengetahuan dan/atau teknologi sesuai bidang keahlian.', 'Permendikbud No. 3/2020 SN-DIKTI', 1),
('keterampilan_umum', 'S1', 'KU2', 'Menunjukkan kinerja mandiri, bermutu, dan terukur.', 'Permendikbud No. 3/2020 SN-DIKTI', 2),
('keterampilan_umum', 'S1', 'KU3', 'Mengkaji implikasi pengembangan atau implementasi ilmu pengetahuan dan teknologi terhadap kesejahteraan masyarakat.', 'Permendikbud No. 3/2020 SN-DIKTI', 3),
('keterampilan_umum', 'S1', 'KU4', 'Menyusun deskripsi saintifik hasil kajian secara sistematis dan logis.', 'Permendikbud No. 3/2020 SN-DIKTI', 4),
('keterampilan_umum', 'S1', 'KU5', 'Mengambil keputusan secara tepat dalam konteks penyelesaian masalah berdasarkan hasil analisis informasi dan data.', 'Permendikbud No. 3/2020 SN-DIKTI', 5),
('keterampilan_umum', 'S1', 'KU6', 'Memelihara dan mengembangkan jaringan kerja serta hubungan kerja dengan pemangku kepentingan.', 'Permendikbud No. 3/2020 SN-DIKTI', 6),
('keterampilan_umum', 'S1', 'KU7', 'Bertanggung jawab atas pencapaian hasil kerja kelompok dan melakukan supervisi serta evaluasi terhadap penyelesaian pekerjaan.', 'Permendikbud No. 3/2020 SN-DIKTI', 7),
('keterampilan_umum', 'S1', 'KU8', 'Melakukan evaluasi diri dan mengelola pembelajaran secara mandiri.', 'Permendikbud No. 3/2020 SN-DIKTI', 8),
('keterampilan_umum', 'S1', 'KU9', 'Mendokumentasikan, menyimpan, mengamankan, dan menemukan kembali data untuk menjamin kesahihan dan mencegah plagiasi.', 'Permendikbud No. 3/2020 SN-DIKTI', 9)
ON CONFLICT ("aspek", "jenjang", "kode") DO NOTHING;
