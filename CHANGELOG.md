# Changelog

Semua perubahan penting pada proyek ini akan dicatat di sini.

Konteks format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/),
dan versioning mengikuti [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Nilai versi dibaca otomatis dari `package.json`.

## [Unreleased]

### Added
- **Admisi Tahapan Dinamis, Multi-Tier Pleno Approvals, & Biodata Terpusat (PMB)**:
  - **Tahapan Seleksi Dinamis & Approval Pleno Berjenjang**:
    - Mendukung konfigurasi tahapan seleksi dinamis pada setiap gelombang/jalur PMB dengan alur verifikasi berkas dan persetujuan pleno kelulusan berjenjang (dari tim seleksi Program Studi hingga validasi Wadir 1 / Direktur).
    - Status rekomendasi dan penetapan kelulusan transparan dengan catatan evaluasi kuota per program studi.
  - **Profil Biodata Calon Mahasiswa Terpusat & Reusable**:
    - Calon mahasiswa hanya perlu mengisi profil biodata (data pribadi, orang tua/wali, kontak) satu kali yang otomatis terhubung ke seluruh pendaftaran gelombang yang diikuti.
    - Menghapus nilai rapor self-reported dari biodata umum dan memindahkannya ke tahapan seleksi spesifik.
  - **Saran Otomatis Alamat & Data Asal Sekolah**:
    - Integrasi basis data wilayah resmi Kemendagri & Pos Indonesia untuk saran kelurahan, kecamatan, kota/kabupaten, dan kode pos secara akurat.
    - Saran pencarian sekolah Kemendikbud berdasarkan NPSN dan validasi format NISN 10 digit.
  - **Keterikatan Sesi Admisi dengan Periode Semester Akademik**:
    - Relasi langsung sesi pendaftaran gelombang PMB dengan tabel `periode_semester` (`periode_id`) untuk otomatisasi plotting angkatan mahasiswa baru.
  - **Proteksi Anti-Bot & Pengelolaan Kuota Prodi**:
    - Proteksi form registrasi publik `/daftar` dengan verifikasi Cloudflare Turnstile anti-bot.
    - Peringatan kuota daya tampung program studi pada antarmuka admin saat melakukan penetapan hasil pleno.

- **Optimasi Kecepatan Eksekusi CI/CD GitHub Actions**:
  - **Pinning Runtime Bun & Upgrade Runner**:
    - Memperbarui `oven-sh/setup-bun` ke versi `v2` dan mematok versi Bun ke `1.4.4` pada semua job CI (`Lint Code`, `Type Check Backend`, `Build Frontend`).
    - Menghilangkan latensi 5–10 menit akibat timeout koneksi ke CDN dinamis `bun.sh/download/latest`, memangkas durasi linting dari 11m menjadi 22 detik dan type check dari 11m menjadi 30 detik.
  - **Kontrol Konkurensi Alur Kerja (Workflow Concurrency)**:
    - Menambahkan `concurrency` dengan `cancel-in-progress: true` pada `ci.yml` untuk secara otomatis membatalkan build yang usang saat ada push baru pada branch yang sama.
    - Menambahkan `concurrency` berurutan (`cancel-in-progress: false`) pada `deploy-staging.yml` dan `deploy-production.yml` guna mencegah konflik SSH deployment saat terjadi merge berdekatan.
  - **Docker Build Layer Cache (GitHub Actions Cache)**:
    - Mengaktifkan `cache-from: type=gha` dan `cache-to: type=gha,mode=max` pada job `Docker Build Check`.

### Fixed
- **Preservasi URL Redirect Login SSO & Deteksi Sesi Pendaftaran Rombel Mandiri (`/rombel/enroll/:token`)**:
  - **Deteksi Sesi Aktif Otomatis**: Menghapus `'/rombel/enroll'` dari `PUBLIC_PATHS` di `AuthContext.tsx` dan menambahkan penanganan state `!auth.bootstrapped()` pada `RombelEnroll.tsx`, sehingga pengguna yang sudah memiliki sesi login aktif langsung terdeteksi sesinya dan tidak lagi disajikan tombol `[Masuk / Login]`.
  - **Preservasi Redirect OAuth Google SSO & 2FA**:
    - Utilitas terpusat `auth-redirect.ts` untuk sanitasi internal path aman (`getSafeRedirectUrl` pencegah Open Redirect), pembentukan/pembongkaran parameter OAuth `state` (`buildOAuthState` & `parseOAuthState`), dan penyimpanan cadangan di `sessionStorage`.
    - Dukungan schema query `state` pada backend `GET /auth/google/url` (`auth.schema.ts`, `auth.controller.ts`, `auth.routes.ts`) dan frontend client (`authController.ts`).
    - Memperbarui `Login.tsx` dan `GoogleCallback.tsx` agar setelah autentikasi Google SSO atau verifikasi 2FA berhasil, pengguna langsung diarahkan kembali ke URL tujuan asal (misalnya `/rombel/enroll/:token`), bukan selalu dialihkan ke dashboard.
  - **Navigasi Kembali ke Dashboard**:
    - Menambahkan tombol/link **"Kembali ke Dashboard"** pada `RombelEnroll.tsx` bagi peran non-mahasiswa, setelah mahasiswa berhasil mendaftar, di bawah tombol pendaftaran mahasiswa, serta saat link pendaftaran tidak valid/kedaluwarsa.
    - Mengganti tag `<a>` navigasi internal dengan komponen `<A>` dari `@solidjs/router` untuk menjaga integritas status SPA.

### Added
- **Penyempurnaan Editor Rubrik Esai, Filter & Paginasi, PIN Non-SIMAK, Cetak Kartu Ujian, Zoom KaTeX & Tema Gelap CBT**:
  - **Rich Markdown & Formula KaTeX pada Pedoman Penskoran Esai**:
    - Integrasi `RichMarkdownEditor` pada formulir penambahan dan pengeditan butir soal esai di manajemen CBT (`CbtManagement.tsx`), memungkinkan dosen menyusun rubrik penilaian lengkap dengan pemformatan teks, daftar, dan notasi rumus matematika LaTeX/KaTeX (`$f(x) = ...$`).
    - Penayangan rubrik pedoman penskoran secara terformat menggunakan `MarkdownViewer` berdampingan dengan lembar jawaban peserta di panel koreksi ujian (`CbtGradingView.tsx`).
  - **Filter Pencarian & Paginasi Daftar Sesi CBT & Paket Soal**:
    - Menambahkan input pencarian real-time dan kontrol paginasi pada tab *Jadwal & Sesi Ujian* maupun tab *Paket & Bank Soal* di `CbtManagement.tsx` untuk kemudahan navigasi saat daftar sesi dan naskah bertambah banyak.
  - **Generator PIN Otomatis Peserta Non-SIMAK & Ekspor Kredensial CSV**:
    - Fitur pembangkitan PIN acak 6-karakter otomatis (`POST /cbt/schedules/:scheduleId/participants/generate-pins`) dengan filter karakter mudah dibaca (menghindari karakter ambigu seperti `0, O, 1, I, L`) khusus untuk peserta seleksi PMB atau ujian eksternal tanpa akun SIMAK.
    - Opsi unduh daftar kredensial peserta (NIM/Nomor Ujian, Nama, Sesi, PIN Akses) ke dalam berkas CSV terstruktur (`GET /cbt/schedules/:scheduleId/participants/export-pins`).
  - **Halaman Khusus Cetak Kartu Peserta Ujian A4 (`/cbt/cards/:scheduleId`)**:
    - Halaman cetak terisolasi (`CbtParticipantCardsCetak.tsx`) dengan tata letak kisi 2 kolom standar A4 (`@media print`), menampilkan kartu peserta resmi (Nomor Ujian, Nama, Informasi Jadwal/Ruangan, PIN Akses Masuk Portal, dan catatan token ruang) bersih dari elemen navigasi web manajemen.
  - **Kontrol Pembesaran Rumus Matematika (KaTeX Math Zoom) Dinamis**:
    - Penambahan kontrol zoom ukuran rumus KaTeX (100% hingga 200%) dengan tombol cepat `A-`, persentase, `A+`, serta tombol siklus `🔍 Ukuran Rumus` pada portal ujian peserta (`CbtPortalExam.tsx`) dan lembar koreksi dosen (`CbtGradingView.tsx`).
    - Injeksi gaya terpusat via utilitas `cbtMathScale.ts` yang memperbarui tag `<style id="cbt-katex-dynamic-scale">` di `document.head` secara reaktif dan otomatis terinisialisasi saat perenderan `MarkdownViewer`.
  - **Penyesuaian Tema Tampilan (Mode Terang / Gelap) Peserta CBT**:
    - Tombol pemilihan tema (*Light / Dark mode toggle*) yang intuitif pada halaman login portal CBT (`CbtPortalLogin.tsx`), layar konfirmasi petunjuk ujian, dan bilah atas (*header*) pengerjaan ujian.
- **Penyempurnaan Pengelolaan Sesi CBT, Koreksi Jawaban, & Bonus Scoring**:
  - **Dropdown Action Button Sesi Ujian**: Mengelompokkan deretan tombol aksi horizontal menjadi menu dropdown ringkas `⚙️ Opsi Sesi ▾` (Kelola Pengawas, Sesi Susulan, Edit Sesi, Unduh Rekap CSV Ringkas, Unduh Matriks Butir Soal CSV, Hapus Sesi) berdampingan dengan tombol aksi cepat `📡 Pengawas`, `📝 Nilai & KHS`, dan status toggle sesi (`🚀 Buka Sesi` / `🏁 Selesai Sesi`).
  - **Rincian Komposisi & Proteksi Paket Soal**:
    - Ringkasan kartu paket soal mencantumkan rincian jumlah butir soal Pilihan Ganda (PG), Esai, Isian Singkat, dan total skor/bobot poin.
    - Menampilkan status badge `🔒 Terpakai di Sesi` jika paket soal sudah digunakan pada sesi ujian.
    - Memblokir penambahan atau impor butir soal baru pada paket soal yang sedang/sudah diujikan untuk menjaga integritas pengerjaan peserta.
    - Fitur **Duplikasi Paket Soal (`POST /cbt/exams/:examId/duplicate`)**: Menggandakan naskah ujian beserta butir-butir soalnya menjadi paket baru yang belum terikat sesi.
  - **Mekanisme Koreksi Kunci & Status Penskoran Bonus Soal**:
    - Dukungan status penskoran per butir soal: `NORMAL` (penilaian standar), `ALL_CORRECT` (bonus penuh untuk seluruh peserta), dan `VOID` (diabaikan/dibatalkan, di mana bobot soal otomatis dikeluarkan dari pembagi nilai maksimal ujian `maxScore`).
    - Fitur hitung ulang nilai (*re-grading*) otomatis dan aman pasca-koreksi kunci jawaban tanpa menimpa nilai yang telah dikoreksi manual oleh dosen.
  - **Skoring Kemiripan Teks Otomatis untuk Soal Isian Singkat (`SHORT_ANSWER`)**:
    - Skoring cerdas berbasis *Levenshtein distance similarity* yang mengabaikan spasi (*strip whitespaces*) dan perbedaan huruf besar/kecil (*case-insensitive*).
    - Dukungan multi alternatif kunci jawaban resmi yang dapat dipisahkan tanda koma atau baris baru.
  - **Panel Koreksi Manual Terkelompok per Peserta & Filtering**:
    - Menyajikan lembar jawaban esai dan isian singkat terkelompok per mahasiswa dalam satu kartu terpadu.
    - Filter pencarian nama/NIM peserta, filter status koreksi (Semua / Belum Dinilai / Sudah Dinilai), dan filter tipe soal (Semua / Esai / Isian Singkat).
    - Kartu butir isian singkat menampilkan persentase kemiripan teks otomatis, kunci terdekat, alternatif kunci resmi, dan formulir revisi nilai/umpan balik dosen.
  - **Paginasi Rekapitulasi Nilai Peserta**:
    - Kontrol halaman dinamis (10, 25, 50, 100 baris per halaman) dengan ringkasan rentang data peserta dan navigasi halaman lengkap pada tab Rekap Nilai Peserta.
- **Modul Ujian Online CBT (Computer-Based Test) & Proctoring Terpadu**:
  - **Arsitektur & Skema Database Terpisah**:
    - Skema database terisolasi (`apps/backend/src/models/cbt-schema.ts`) dengan pool koneksi `cbtDb` (`apps/backend/src/utils/cbt-db.ts`) dan migrasi terpisah (`0105_cbt_online_exam_engine.sql` dan `0106_cbt_attempt_webcam_snapshot.sql`).
    - Entitas lengkap: bank soal (`cbt_question_banks`), butir soal (`cbt_questions`), opsi jawaban (`cbt_question_options`), topik/kelompok (`cbt_question_topics`), wacana stimulus (`cbt_question_passages`), paket ujian (`cbt_exams`), relasi soal paket (`cbt_exam_questions`), jadwal sesi ujian (`cbt_schedules`), pengawas (`cbt_schedule_proctors`), peserta (`cbt_participants`), sesi pengerjaan (`cbt_attempts`), jawaban peserta (`cbt_attempt_answers`), dan catatan audit kecurangan (`cbt_cheat_logs`).
  - **Generator Template Soal & Parser Naskah Fleksibel (Word, Markdown ZIP, CSV)**:
    - Generator berkas template resmi (`.docx`, `.zip` markdown, `.csv`) via `CbtTemplateImportService`.
    - Parser berkas naskah soal Word (`.docx`) dan Markdown dengan penomoran fleksibel, pengenalan opsi jawaban (A–E), kunci jawaban eksplisit (`KUNCI: A` atau inline `#kunci`), ekstraksi topik/kelompok, dan deteksi gambar tersemat (*embedded images* base64/data URI).
  - **Dukungan Wacana Stimulus (Bahan Bacaan Bersama) & Topik/Kelompok Soal**:
    - Pengelompokan butir soal berdasarkan Topik/Kelompok (`cbt_question_topics`) dan Wacana Stimulus Bersama (`cbt_question_passages`).
    - Editor wacana stimulus in-situ dengan pratinjau Markdown richtext yang dapat ditautkan ke beberapa butir soal sekaligus.
  - **Portal Ujian Peserta (`/cbt` & `/cbt/ujian/:scheduleId`)**:
    - Login peserta via NIM/Nomor Peserta & Token Sesi, sinkronisasi waktu pengerjaan server-side (*drift mitigation*).
    - Opsi acak urutan butir soal (*shuffle questions*) dan acak urutan teks pilihan jawaban (*shuffle options*) dengan label huruf opsi (A, B, C, D, E) yang tetap berurutan alfabetis.
    - Pratinjau Markdown dan LaTeX/KaTeX formula pada teks pertanyaan maupun opsi jawaban.
    - Navigasi butir soal interaktif dengan palet warna status (sudah dijawab, ragu-ragu, belum dijawab).
    - Mode fullscreen otomatis, pencegahan alih jendela/aplikasi (*window blur / tab switch*), blok klik kanan, dan proteksi tangkapan layar (tombol PrintScreen & kombinasi tombol).
    - Kunci layar ujian otomatis dengan dialog peringatan dan pembukaan kembali hanya melalui verifikasi/izin pengawas ruang tanpa mereset jawaban peserta.
    - Snapshot pengawasan kamera webcam mahasiswa berkala yang ditransmisikan ke server untuk pemantauan integritas ujian.
  - **Ruang Pengawasan Langsung (Live Proctoring Room `/cbt/proctor/:scheduleId`)**:
    - Dashboard pemantauan peserta realtime (Sedang Mengerjakan, Layar Terkunci, Sudah Mengumpulkan, Belum Mulai).
    - Tampilan galeri kamera grid (*live grid monitoring*) snapshot webcam peserta ujian.
    - Kontrol aksi pengawas: buka kunci layar peserta, tambah kompensasi waktu, jeda/lanjutkan ujian, kumpulkan ujian paksa (*force submit*), ganti token ruangan, tambah peserta massal, dan log audit kecurangan (*cheat logs*).
  - **Penilaian & Sinkronisasi Nilai ke SIMAK (`/cbt/grading/:scheduleId`)**:
    - Lembar koreksi esai berbasis rubrik dengan masukan umpan balik dosen.
    - Sinkronisasi nilai otomatis ke kelas perkuliahan SIMAK (komponen/sub-komponen nilai) atau seleksi PMB.
    - Ekspor rekapitulasi nilai dalam format CSV.
  - **Pembatasan Hak Akses Dosen vs Admin pada CBT**:
    - Dosen dibatasi hanya dapat mengelola paket soal dan sesi ujian yang dibuat sendiri (`owner_user_id === user.id` dan `created_by === user.id`).
    - Admin dan Super Admin memiliki kontrol global untuk mengelola dan memantau seluruh paket soal dan jadwal ujian dari semua pengampu.
    - Validasi hak akses ketat pada pembuatan sesi, pengeditan butir soal, impor naskah soal, dan aksi pengawas ruang.
  - **Akses Pengawas Ruang (Proctor), Passcode Darurat, Sesi Susulan & Re-Grading CBT**:
    - **Akses Pengawas Terpisah & Passcode Darurat**: Pemilik sesi dan Admin dapat menugaskan dosen/instruktur/PLP lain sebagai Pengawas Ruang (`cbt_schedule_proctors`) dengan hak memantau ruangan tanpa wewenang mengubah naskah/jadwal/nilai. Disediakan juga fitur *Passcode Darurat* (`proctorPasscode`) untuk pengambilalihan ruang pengawas secara mendadak tanpa penugasan awal.
    - **CBT Mode Penugasan Tanpa Pengawasan (`PENUGASAN`)**: Sesi tugas mandiri berbasis batas waktu pengumpulan saja (*deadline-only*) yang bebas dari *lockout*, tanpa wajib token ruangan, dan tidak memicu penalti anti-curang ketat.
    - **Sesi Ujian Susulan / Remedial Otomatis**: Generator sesi susulan instan dari sesi induk dengan filter kriteria peserta: belum mengerjakan (*unattempted only*), belum mencapai passing grade (*failed/remedial only*), atau seluruh peserta.
    - **Solusi Perubahan Kunci/Konten Soal & Auto Re-Grading**: Pemeliharaan ID opsi jawaban secara in-place saat update butir soal (mencegah *orphaned answers*) serta layanan hitung ulang otomatis (*re-grading*) untuk seluruh attempt yang telah diserahkan jika kunci jawaban diperbarui.
    - **Unduh Hasil Ujian & Matriks Butir Soal Lengkap**: Pilihan ekspor CSV berstandar UTF-8 BOM untuk Rekapitulasi Nilai Ringkas (*Summary*) maupun Matriks Rincian Jawaban Per Butir Soal Lengkap (*Detailed Response Matrix*).
    - **Perbaikan Kamera Pemantauan Mahasiswa & Proteksi PrintScreen/Snipping Tool**:
      - Pengambilan snapshot webcam peserta diperbarui menggunakan `ImageCapture API` langsung dari `MediaStreamTrack` perangkat keras (*fallback* ke elemen `<video>`), menyelesaikan kendala layar hitam/avatar pada galeri pemantauan pengawas.
      - Proteksi menyeluruh terhadap tombol *PrintScreen* dan *Snipping Tool* (Win+Shift+S): integrasi *capture-phase keyboard listeners*, pembersihan ganda clipboard (`writeText` + `execCommand('copy')`), *instant full-page blur shield* saat jendela kehilangan fokus (`blur` / `visibilitychange`), serta lapisan *security watermark* dinamis berulang (NIM + Nama Mahasiswa + CBT SIMAK) di seluruh layar ujian.
    - **Penskalaan Nilai Ujian (Skala 0–100) & Fleksibilitas Konversi Skala SIMAK (0–10 vs 0–100)**:
      - **Pemisahan Total Skor Mentah vs Nilai Skala (0–100)**: Nilai akumulasi jawaban ujian (`finalScore` = objektif + esai) dipisahkan dari perbandingan ambang batas kelulusan (*passing grade*). Total skor mentah ditampilkan berdampingan dengan bobot maksimal ujian (`rawScore / maxScore`), dan nilai skala 0–100 (`scaledScore = (raw / max) * 100`) digunakan sebagai dasar penentuan status kelulusan (`isPassed = scaledScore >= passingGrade`) serta ringkasan statistik (rata-rata, tertinggi, terendah).
      - **Dukungan Skala Konversi SIMAK (0–10 vs 0–100)**: Sinkronisasi nilai CBT ke KHS Core SIMAK secara cerdas mendeteksi skala sistem aktif (`konversi_nilai` via `resolveNilaiEnvelope`). Disediakan opsi pemilihan skala target (`AUTO`, `0-10`, `0-100`) pada modal sinkronisasi nilai di frontend dan kalkulasi otomatis nilai akhir mata kuliah mahasiswa via `YudisiumService.recalcFinalGrades`.
      - **Pembaruan Antarmuka Pengawas, Portal Ujian, dan Riwayat Mahasiswa**:
        - Halaman Rekapitulasi Nilai (`CbtGradingView`): Kolom *Total Skor* (`raw / max`) dan *Nilai Skala (0–100)* terpisah rapi dengan badge visual Apple HIG.
        - Portal Selesai Ujian Mahasiswa (`CbtPortalExam`): Penayangan Nilai Akhir Sementara yang transparan dalam skala 0–100 disertai rincian total skor perolehan per bobot maksimal soal.
        - Dashboard Mahasiswa (`CbtStudentDashboard`): Riwayat pengerjaan menampilkan nilai skala 0–100 yang konsisten dengan passing grade.
        - Ekspor CSV Rekapitulasi: Penambahan kolom *Total Skor*, *Bobot Maksimal*, dan *Nilai Skala (0–100)*.
- **Keterangan Pelanggaran Panjang & Rich Markdown Editor**:
  - Perluasan batas karakter `keterangan` pelanggaran hingga 50.000 karakter pada `pelanggaran.schema.ts`.
  - Integrasi komponen `RichMarkdownEditor` pada formulir pencatatan/pengeditan pelanggaran (`/pelanggaran`) dengan dukungan pemformatan Markdown dan unggah lampiran bukti hingga 25 MB.
  - Perenderan `MarkdownViewer` (serta `stripMarkdown` pada tooltip) di tabel daftar pelanggaran, modal pratinjau/cetak Surat Peringatan (SP), dan riwayat pelanggaran di halaman `/bimbingan`.
- **Integrasi Google Workspace Mail API (Gmail API v1 REST)**:
  - Layanan pengiriman email terpadu `MailService` (`apps/backend/src/services/mail.service.ts`) menggunakan Service Account Google Workspace dengan Domain-Wide Delegation (DWD) JWT assertion RS256 dan impersonasi akun resmi kampus `simak@politekniksorowako.ac.id`.
  - In-memory token caching (`cachedGoogleToken`, validitas 3600 detik) untuk efisiensi pengiriman email massal tanpa penukaran token berulang ke Google OAuth endpoint.
  - Fallback otomatis ke Resend API jika kredensial Google Workspace belum terpasang di environment server.
- **Antrean Latar Belakang & Progress Bar Undangan Massal**:
  - Modal pengiriman massal pada Manajemen Pengguna (`/pengguna`) dilengkapi *real-time progress bar* dan indikator statistik (berhasil terkirim, gagal, daftar error).
  - Dukungan penerusan parameter pencarian aktif (`search`) ke backend sehingga penargetan angkatan/cohort tertentu tidak terputus.
  - Migrasi idempotent `0102_user_invitations.sql` dan `0103_sync_invitation_status_active_users.sql` untuk manajemen token undangan, sinkronisasi otomatis status akun aktif, dan penambahan composite index `idx_users_invitation_status_role`.
- **Pembayaran Online Realtime, Verifikasi Keuangan & Laporan Aliran Kas**:
  - Pembayaran online UKT & PMB via Virtual Account / QRIS (`PaymentGatewayService`, `PaymentModal.tsx`), verifikasi transaksi keuangan (`FinanceVerificationService`), dan laporan arus kas terpadu (`/laporan/aliran-kas`, `CashFlowService`, migrasi `0100_payment_online_and_cashflow.sql`).
  - Fitur pembersihan tagihan ganda, pembatalan tagihan massal, dan pencegahan *race condition* tagihan mahasiswa per periode melalui partial unique index (migrasi `0101_unique_tagihan_mahasiswa_periode.sql`).
- **Mode Impersonasi Pengguna (Super Admin & Admin)**:
  - Fitur masuk sebagai pengguna aktif tanpa mereset kata sandi (`POST /auth/impersonate/:userId`, `POST /auth/stop-impersonate`), proteksi terhadap *nested impersonation* & pelanggaran hierarki role, banner peringatan `ImpersonationBanner`, serta pencatatan audit `IMPERSONATE_START` dan `IMPERSONATE_STOP`.
- **Laporan Perolehan IP Semester & IPK serta Tren Regresi Dashboard Mahasiswa**:
  - Halaman analitik `/laporan/ip-semester-ipk` serta perluasan hak akses role `kemahasiswaan` & `wadir3` pada modul kemahasiswaan.
  - Grafik tren IPS & IPK dilengkapi garis regresi linier pada dashboard mahasiswa, perbaikan kalkulasi kartu total SKS, dan tata letak 3 kolom berdampingan dengan widget pengumuman.
- **Perbandingan Nilai Mengulang (Retake) & Auto-Set Nilai Terbaik KHS**:
  - Modal perbandingan riwayat nilai mata kuliah mengulang (*retake*) dan fitur pemilihan otomatis nilai terbaik untuk perhitungan IPK pada halaman `/khs`.
- **Tombol Aksi Kontekstual & Navigasi Sumber Pemicu Notifikasi**:
  - Tombol aksi langsung dari dropdown notifikasi `Navbar` dan sinkronisasi status baca notifikasi bimbingan.

### Changed
- **Migrasi Layanan Email Transaksional**:
  - Seluruh modul pengiriman email sistem (`user-invitation.service.ts`, `account-activation.service.ts`, dan `email-otp.service.ts`) dimigrasikan untuk menggunakan fasad terpusat `MailService.send()`.
- **Standarisasi Siklus Hidup Status Undangan Pengguna (*State Machine*)**:
  - Pemisahan penerbitan token undangan (`createInvitation`) dari penandaan status pengiriman.
  - Status `terkirim` (dan timestamp `invitation_sent_at`) hanya dicatat melalui `recordInvitationSuccess()` setelah email terkonfirmasi sukses dikirim oleh provider.
  - Penambahan penanganan status `gagal` (`recordInvitationFailure()`) jika pengiriman email ditolak/gagal oleh provider.
- **Filter Periode Semester Aktif Jurnal Presensi**:
  - Daftar kelas perkuliahan pada `/jurnal-presensi` difilter otomatis mengikuti periode semester aktif.

### Fixed
- **Sinkronisasi Perhitungan Rekap Kehadiran & Auto-Init Presensi BAP**:
  - Pembuatan, pembaruan tanggal/pertemuan baru, dan penyalinan BAP (`BapService.initDefaultPresensiForBap`) kini otomatis menginisialisasi baris presensi default `'hadir'` (`durasi_mangkir = 0`) bagi seluruh mahasiswa aktif di KRS kelas.
  - Migrasi idempotent `0104_backfill_empty_bap_presensi.sql` untuk mem-backfill presensi `'hadir'` pada BAP historis yang belum memiliki baris presensi.
  - Penyelarasan formula persentase kehadiran pada seluruh endpoint rekap (`getRekapKehadiranKelas`, `getRekapKelasList`, `getRekapMahasiswaList`, `getRekapKehadiranMahasiswa`) menjadi `(H + T + I + S) / totalPertemuan` selaras dengan syarat kelayakan ujian KHS.
  - Perbaikan `RombelPraktikumService.syncPresensiPraktikumToKelas` agar tetap menyinkronkan presensi `'hadir'` ke BAP kelas induk ketika seluruh peserta hadir penuh.
- **Penerusan Environment Google Workspace ke Container Docker & Logging MailService**:
  - Meneruskan variabel `GOOGLE_WORKSPACE_SENDER`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, dan `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` ke container backend pada `docker-compose.yml` dan `docker-compose.staging.yml`, disertai pemeriksaan prasyarat di `deploy.sh` dan `deploy-staging.sh`.
  - Sanitasi tanda kutip pembungkus pada `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` dan pengembalian error eksplisit saat Google Workspace API gagal agar tidak tertutup oleh kuota Resend.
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