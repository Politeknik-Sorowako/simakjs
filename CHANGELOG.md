# Changelog

Semua perubahan penting pada proyek ini akan dicatat di sini.

Konteks format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/),
dan versioning mengikuti [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Nilai versi dibaca otomatis dari `package.json`.

## [Unreleased]

### Added
- **Integrasi Google Workspace Mail API (Gmail API v1 REST)**:
  - Layanan pengiriman email terpadu `MailService` (`apps/backend/src/services/mail.service.ts`) menggunakan Service Account Google Workspace dengan Domain-Wide Delegation (DWD) JWT assertion RS256 dan impersonasi akun resmi kampus `simak@politekniksorowako.ac.id`.
  - In-memory token caching (`cachedGoogleToken`, validitas 3600 detik) untuk efisiensi pengiriman email massal tanpa penukaran token berulang ke Google OAuth endpoint.
  - Fallback otomatis ke Resend API jika kredensial Google Workspace belum terpasang di environment server.
- **Antrean Latar Belakang & Progress Bar Undangan Massal**:
  - Modal pengiriman massal pada Manajemen Pengguna (`/pengguna`) dilengkapi *real-time progress bar* dan indikator statistik (berhasil terkirim, gagal, daftar error).
  - Dukungan penerusan parameter pencarian aktif (`search`) ke backend sehingga penargetan angkatan/cohort tertentu tidak terputus.
  - Migrasi idempotent `0103_sync_invitation_status_active_users.sql` untuk sinkronisasi otomatis status akun aktif dan penambahan composite index `idx_users_invitation_status_role`.

### Changed
- **Migrasi Layanan Email Transaksional**:
  - Seluruh modul pengiriman email sistem (`user-invitation.service.ts`, `account-activation.service.ts`, dan `email-otp.service.ts`) dimigrasikan untuk menggunakan fasad terpusat `MailService.send()`.
- **Standarisasi Siklus Hidup Status Undangan Pengguna (*State Machine*)**:
  - Pemisahan penerbitan token undangan (`createInvitation`) dari penandaan status pengiriman.
  - Status `terkirim` (dan timestamp `invitation_sent_at`) hanya dicatat melalui `recordInvitationSuccess()` setelah email terkonfirmasi sukses dikirim oleh provider.
  - Penambahan penanganan status `gagal` (`recordInvitationFailure()`) jika pengiriman email ditolak/gagal oleh provider.

### Fixed
- **Serialisasi Data Pengguna pada Response Schema Elysia**:
  - Menambahkan field `invitationStatus`, `invitationSentAt`, `invitationAcceptedAt`, dan `isGlobalScope` pada `getAllUsersSchema.response[200].data.items` dan `userResponseObject` di `user.schema.ts` guna mencegah serializer Elysia memotong (*strip*) field status undangan dari payload JSON `GET /users`.
  - Menambahkan parameter query `filterInvitationStatus` pada `getAllUsersSchema.query` agar filter status undangan di antarmuka web berfungsi valid.

## [1.1.0] - 2026-10-25

### Added
- **Sinkronisasi Nilai Sikap KHS Mahasiswa (BPA 2025 Pasal 20)**:
  - Perhitungan dinamis Nilai Sikap pada Kartu Hasil Studi (`/khs` dan `/khs/cetak/:mhsId/:periodeId`) berbasis degradasi sikap semester dari rekap pelanggaran mahasiswa:
    - Peringatan Lisan: degradasi $-0,25$ per sanksi.
    - Peringatan Tertulis: degradasi $-1,0$ per sanksi.
    - Angka Mutu: $AM = \max(0, 4.0 - \text{degradasi})$.
    - Klasifikasi: Istimewa ($AM = 4,0$), Sangat Baik ($3,0 < AM < 4,0$), Baik ($2,0 < AM \le 3,0$), dan Cukup ($AM \le 2,0$).
    - Huruf Mutu: `A`, `A-`, `B`, dan `C`.
    - Narasi KHS terformat konsisten `${sebutan} (${am.toFixed(2).replace('.', ',')})`.
  - Penanganan fallback tanggal dinamis (`resolvePeriodeIdFromTanggal`) saat `periode_id` pada catatan pelanggaran bernilai `NULL`.
  - Migrasi idempotent `0099_backfill_pelanggaran_periode_id.sql` untuk backfill `periode_id` pada seluruh data pelanggaran historis.
  - Pengisian otomatis `periodeId` saat insert dan update pelanggaran via impor CSV (`CsvImportService.importPelanggaran`).
- **Modul Tugas Akhir (TA)**:
  - Manajemen pengajuan judul, proposal, dan seminar/sidang tugas akhir (`/tugas-akhir`).
  - Rubrik penilaian tugas akhir bertingkat (`ta_rubrik_penilaian`), sidang (`ta_sidang`), kartu kendali bimbingan, pengesahan, dan berita acara kelulusan. Migrasi `0092_tugas_akhir.sql` dan `0093_ta_rubrik_kategori.sql`.
- **Modul Tindak Lanjut Kedisiplinan Berjenjang (BPA Pasal 32)**:
  - Alur tindak lanjut berjenjang Level 1 s.d. Level 4 (Coaching Dosen PA, Pemanggilan Orang Tua, hingga Sidang Disiplin Kampus).
  - Formulir pembinaan dilengkapi Rich Markdown Editor dan TTE QR Verification untuk validasi dokumen pembinaan fisik/digital.
  - Alur persetujuan berjenjang: Dosen PA $\rightarrow$ Kaprodi $\rightarrow$ Wadir 1/Wadir 3 $\rightarrow$ Direktur. Migrasi `0097_pelanggaran_tindak_lanjut.sql`.
- **Role Pimpinan & Matriks Akses Multi-Role**:
  - Penambahan role baru: `wadir1` (Bidang Akademik), `wadir2` (Bidang Keuangan & Administrasi), `wadir3` (Bidang Kemahasiswaan & Kerjasama), `direktur`, `lppm`, dan `kemahasiswaan` pada enum `user_role` dan tabel `role_groups`. Migrasi `0096` dan `0098`.
- **Modul Pengumuman Berbasis Peran**:
  - Manajemen pengumuman kampus (`/pengumuman`) dengan penargetan multi-role (`pengumuman_role_targets`), pop-up modal pengumuman wajib baca saat login pertama kali, dan banner quick menu. Migrasi `0094` dan `0095`.
- **Modul SKPI (Surat Keterangan Pendamping Ijazah)**:
  - Pencatatan kegiatan mahasiswa mandiri & verifikasi staf prodi/kemahasiswaan, format penomoran SKPI otomatis berbasis parameter sistem, dan cetak dokumen SKPI. Migrasi `0084` dan `0086`.
- **Impor & Migrasi Nilai KHS Legacy**:
  - Endpoint `POST /yudisium/import-nilai-legacy` untuk migrasi otomatis nilai mahasiswa lama tanpa kewajiban mendefinisikan KRS atau kelas kuliah secara manual.
  - Tombol modal impor nilai legacy langsung pada antarmuka KHS (`/khs`).
  - Optimasi pemrosesan *chunked batching* per 50 mahasiswa untuk mengeliminasi HTTP 504 Gateway Timeout pada pemrosesan ribuan data.
- **Modul Aktivitas MBKM (Magang & Kuliah Kerja Praktik)**:
  - Tabel `jenis_aktivitas_mbkm`, `aktivitas_mbkm`, `anggota_aktivitas_mbkm`, `bimbing_aktivitas_mbkm`, dan `konversi_aktivitas_mbkm` (cerminan entitas `aktivitas_mahasiswa` Neo Feeder). Migrasi `0088_aktivitas_mbkm.sql`.
  - Alur persetujuan `draft → diajukan → disetujui/ditolak → selesai` dengan prasyarat: periode akademik, SKS > 0, minimal satu anggota, dan minimal satu pembimbing.
  - Auto-taut bimbingan kategori `MAGANG` saat aktivitas disetujui (idempoten) sehingga sesi bimbingan PKL tercatat dan ter-kredit ke rekap BKD.
  - Rekognisi SKS ke mata kuliah (unik per aktivitas × MK, total tidak melebihi SKS aktivitas).
  - Halaman `/aktivitas-mbkm`: form periode semester terisi otomatis dari periode aktif, dropdown dengan pencarian untuk daftar panjang, ubah isian (status draft), hapus aktivitas (draft/ditolak tanpa bimbingan tertaut), serta tambah/hapus rekognisi SKS.
- **Override status persetujuan MBKM** (`POST /aktivitas-mbkm/:id/override-status`): `admin`/`super_admin`/`prodi`/`kaprodi` dapat memaksa status ke salah satu dari 5 status di luar alur normal. Alasan **wajib** (10–500 karakter) dan tersimpan permanen di tabel `aktivitas_mbkm_status_log` (migrasi `0089`).
- **Modul Penetapan Pembimbing** (migrasi `0087_pembimbing_mahasiswa.sql`): tabel `pembimbing_mahasiswa` untuk slot `PKL`, `TA_UTAMA`, dan `TA_PENDAMPING`; mendukung pembimbing internal (`dosenId`) maupun eksternal (nama + instansi).
- **Penarikan data PDDIKTI Neo Feeder**: `POST /pddikti/test-connection`, `GET /pddikti/pull/entities`, `GET /pddikti/pull/preview`, `POST /pddikti/pull/apply`. Alur **preview → apply** yang idempoten terhadap kunci `idPddikti`.
- **Tanda Tangan Elektronik (TTE) Fase 1 — QR Signed-Hash internal** untuk dokumen cetak (prioritas KHS):
  - Tabel `document_signatures` menyimpan hash kanonik SHA-256 dan HMAC-SHA256, verify UUID unik, identitas signer, dan snapshot payload.
  - Endpoint publik verifikasi dokumen `/document-signatures/verify/:uuid` dan halaman `/v/:uuid`.
  - Migrasi `0079_document_signatures.sql`.

### Changed
- **Rebrand global sesuai `DESIGN.md`**: aksen interaktif tunggal Action Blue (`#0066cc`, fokus `#0071e3`, `#2997ff` di dark), tombol pill, hairline divider tanpa shadow pada chrome, micro-interaction `active:scale-95`.
- **Standarisasi Capsule Tabs**: seluruh tab navigasi di berbagai modul telah diseragamkan menggunakan format *Capsule Tabs*.
- **Sidebar Menu Highlighting**: indikator rute aktif diperbaiki menggunakan evaluasi `prop end` agar menu induk tidak tersorot ganda saat submenu aktif.
- **Input Nilai Save Modes**: opsi pemilihan mode simpan nilai (Auto Save instan vs Batch Save manual) untuk kenyamanan dosen pada koneksi lab/kantor yang fluktuatif.
- **Enkripsi parameter rahasia at-rest** (`SETTINGS_SECRET_KEY`, AES-256-GCM): `FEEDER_PASSWORD` kini disimpan dengan prefix `enc:v1:`.
- **Guard parameter env-only**: key sensitif sistem ditolak (400) bila ditulis via `PUT /system/parameters/:key`.
- **Email Sender (Resend)**: pengirim email transaksional kini terpusat via `getEmailFrom()` menggunakan domain kampus terverifikasi `SIMAK <postman@politekniksorowako.ac.id>`.

### Fixed
- **Sinkronisasi Nilai Sikap KHS**: Nilai sikap tidak lagi statis `Istimewa (4,00)` melainkan tersinkronisasi 100% dengan degradasi sanksi semester dari rekap pelanggaran mahasiswa.
- **Predikat Sanksi TXLY Kedisiplinan**: Setiap kelipatan 4 sanksi lisan otomatis dikonversikan menjadi 1 sanksi tertulis pada akumulasi.
- **Eliminasi 504 Gateway Timeout pada Impor Nilai**: Pemrosesan batching bertahap per 50 mahasiswa mencegah request hang saat mengimpor ribuan data KHS.
- **Error Agregasi Tanggal Semester Lalu Pelanggaran**: Menggunakan fungsi native PostgreSQL `EXTRACT(MONTH FROM tanggal)` untuk keandalan agregasi periode lampau.

## [1.0.0] - 2026-08-07

### Added
- Modul **Konfigurasi** menggantikan menu **Integrasi Data**, berisi:
  - Manajemen User (existing, penyesuaian peran Vokasi).
  - Pemberian Akses per Role Group — matriks RBAC (baris = modul, kolom = role group) dengan aksi View, Create, Update, Delete, Export, Approve.
  - Pemberian Scope Program Studi — pemberian akses multi-prodi per user + opsi `is_global_scope`.
  - Parameter Kompensasi & Akademik — aturan dinamis Vokasi (durasi harian, pengali denda mangkir / izin-sakit, ambang SP1/SP2/SP3, kunci kartu ujian).
  - Usulan dan Evaluasi Sistem (pindah ke bawah Konfigurasi).
  - About & Versioning — versi otomatis dari `package.json` dipadukan dengan nomor build, git commit hash, dan status kesehatan sistem.
- Tabel baru: `role_groups`, `permissions`, `role_group_permissions`, `user_prodi_scopes`.
- Kolom baru: `users.is_global_scope`, `system_settings.param_type`, `system_settings.updated_by`.
- Peran Vokasi baru pada enum `user_role`: `kaprodi`, `plp`, `instruktur`.
- Skrip `scripts/generate-version.js` untuk membangun `version.json` saat build.
- Endpoint sistem: `/system/version`, `/system/health`, `/system/parameters`, `/rbac/*`, `/prodi-scope/*`.
- Nilai kompensasi (batas harian & pengali denda) kini dinamis melalui `system_parameters`, tidak lagi di-hardcode.