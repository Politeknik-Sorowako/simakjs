# BACKLOG — Temuan Keamanan & Perbaikan

Daftar item keamanan yang teridentifikasi tapi belum diimplementasikan. Dikelompokkan berdasarkan prioritas.

---

## HIGH — Segera Dikerjakan

- [x] **Password policy inkonsisten**: Register (`schemas/auth.schema.ts`) min 6 tanpa complexity. Reset (`auth.controller.ts`) min 8 + huruf kapital + angka. Admin reset (`user.controller.ts`) min 6 tanpa complexity. Standarisasi ke satu kebijakan.
- [x] **Rate-limit in-memory per-email**: `auth.controller.ts:14-15` — hanya berbasis email, tanpa IP/UA fingerprint. Distributed attack lolos. Pertimbangkan Redis-backed rate limit atau minimal gabung IP+email sebagai key.

---

## MEDIUM — Sprint Berikutnya

- [x] **`forgot-password` token disclosure**: `auth.controller.ts:493-498` — saat `NODE_ENV=test`, API mengembalikan `{ token }` dalam response body. Berbahaya jika test env bocor ke produksi. Guard lebih ketat atau hapus path test dari controller.
- [x] **Swagger/E2E ter-expose di staging**: `app.ts:65,76` — `isDevelopment = NODE_ENV !== 'production'` membuat Swagger aktif di staging. Pertimbangkan `NODE_ENV === 'development'` saja, atau disable di staging secara eksplisit.
- [x] **Upload admisi tanpa validasi**: `controllers/admisi.controller.ts:171-214` — tidak cek `file.size`, `file.type`, atau magic bytes. Path traversal mitigasi parsial tapi header-injection via `originalName` (`Content-Disposition: filename="${doc.originalName}"`) masih mungkin.

---

## LOW — Backlog / Best Practice

- [x] **Race condition sliding refresh** *(wont-fix — accepted risk)*: Dua request simultan bisa memicu refresh independen — token pertama valid beberapa detik lebih pendek dari ideal. Overkill untuk mitigasi (perlu mutex per-user).
- [x] **Frontend idle timer drift** *(wont-fix — accepted risk)*: Timer frontend dijadwalkan berdasarkan `exp` token saat login/refresh. Jika backend sliding refresh mengirim token baru sebelum timer frontend update, gap beberapa detik mungkin terjadi. Dalam praktik negligible.
- [x] **WebSocket token via query param**: `app.ts:295` — token dikirim via `?token=` yang bisa bocor ke access log/proxy. Pindah ke `Sec-WebSocket-Protocol` header.
- [x] **Token storage di localStorage**: Frontend simpan JWT di `localStorage` — rentan XSS curi token. httpOnly cookie sudah tersedia sebagai alternatif (backend sudah set). Evaluasi migrasi penuh ke cookie-only.
- [x] **Admin role whitelist**: Register tidak memblokir role `kaprodi`, `prodi`, `plp`, `instruktur` secara eksplisit — hanya `admin`, `prodi`, `keuangan` yang diblokir. Pastikan tidak ada role sensitif yang bisa didaftarkan mandiri.
- [x] **Kontrak 401 vs 403 tidak konsisten**: Banyak controller memetakan `!user` (tidak login/kedaluwarsa/kill-switch) ke `403`, padahal secara semantik harus `401`; `403` seharusnya hanya untuk role mismatch. Frontend `fetchApi` hanya auto-logout+redirect pada `401`. Mitigasi saat ini: poller notifikasi (401) + redirect langsung setelah bump menutup gap, tapi refactor kontrak endpoint perlu dijadwalkan.

---

## Ditutup tanpa aksi (accepted risk)

- [x] **Race sliding refresh**: JWT stateless — tidak ada rotasi/invalidasi token lama server-side; dua token hasil refresh independen dan keduanya valid penuh sampai `exp` masing-masing. Tidak ada shared mutable state yang diperebutkan, sehingga mutex per-user tidak relevan. Tidak ada degradasi masa berlaku.
- [x] **Idle timer drift**: Pasca-PR #416, `sessionExp` frontend disinkronkan via event `simak:token-refresh` tiap respons membawa `X-Refresh-Token`, lalu timer dijadwalkan ulang. Sisa skenario (slide tepat antara respons terakhir & fire timer) berakibat fail-closed ke logout beberapa detik lebih awal — aman, tanpa kebocoran sesi.

## Selesai (PR #656, Deploy #657 — feat/pelanggaran-markdown-keterangan)

- [x] Perluasan batas karakter `keterangan` pelanggaran hingga 50.000 karakter pada `pelanggaran.schema.ts`.
- [x] Integrasi `RichMarkdownEditor` (dengan dukungan unggah lampiran bukti hingga 25 MB) untuk pencatatan keterangan pelanggaran dan `MarkdownViewer` pada tabel pelanggaran, cetak SP, serta halaman `/bimbingan`.

## Selesai (PR #654, Deploy #655 — fix/rekap-presensi-mismatch)

- [x] Auto-inisialisasi presensi default `'hadir'` (`durasi_mangkir = 0`) saat BAP dibuat, diperbarui, atau disalin (`BapService.initDefaultPresensiForBap`) bagi seluruh mahasiswa aktif di KRS kelas kuliah.
- [x] Migrasi idempotent `0104_backfill_empty_bap_presensi.sql` untuk mem-backfill presensi `'hadir'` pada BAP historis yang belum memiliki record presensi.
- [x] Penyelarasan rumus persentase kehadiran di seluruh endpoint rekap presensi menjadi `(H + T + I + S) / totalPertemuan` selaras dengan syarat kelayakan ujian KHS, serta perbaikan sinkronisasi `syncPresensiPraktikumToKelas` saat seluruh peserta hadir.

## Selesai (PR #647, #648, #650, #652, Deploy #649, #653 — feat/google-workspace-mail-and-invitation-status)

- [x] Integrasi Google Workspace Gmail API v1 (Service Account DWD JWT RS256, sender `simak@politekniksorowako.ac.id`) dengan token caching 3600 detik dan penerusan env ke container Docker (`docker-compose.yml` & `docker-compose.staging.yml`).
- [x] Antrean latar belakang pengiriman undangan aktivasi akun & password massal (`InvitationQueueService`) dilengkapi progress bar real-time dan pelacakan status undangan (`belum_dikirim`, `terkirim`, `gagal`, `kedaluwarsa`, `teraktivasi`).
- [x] Migrasi `0102_user_invitations.sql` dan `0103_sync_invitation_status_active_users.sql` serta kelengkapan serialisasi `invitationStatus` pada schema response `GET /users`.

## Selesai (PR #644, #646, Deploy #645, #649 — feat/dashboard-mahasiswa-tren-ip-dan-ipk)

- [x] Visualisasi grafik tren IPS & IPK dengan garis regresi linier pada dashboard mahasiswa, perbaikan kalkulasi kartu total SKS, dan penataan widget pengumuman dalam baris 3 kolom.

## Selesai (PR #639, #643, Deploy #641, #645 — feat/payment-online-cashflow & feat/tagihan-cleanup-and-unique-guard)

- [x] Pembayaran online realtime UKT & PMB (`PaymentGatewayService`), verifikasi keuangan (`FinanceVerificationService`), dan laporan aliran kas (`/laporan/aliran-kas`, migrasi `0100_payment_online_and_cashflow.sql`), serta penonaktifan tombol simulasi sandbox di `production`.
- [x] Pencegahan tagihan ganda dan *race condition* via partial unique index per `(mahasiswa_id, periode_id)` (`0101_unique_tagihan_mahasiswa_periode.sql`) disertai fitur pembersihan duplikat dan pembatalan tagihan massal.

## Selesai (PR #642, Deploy #645 — feat/kemahasiswaan-wadir3-access-and-laporan-ipk)

- [x] Halaman laporan analitik perolehan IP Semester & IPK (`/laporan/ip-semester-ipk`) dan perluasan akses role `kemahasiswaan` & `wadir3` pada modul kemahasiswaan.

## Selesai (PR #635, Deploy #636 — feat/super-admin-impersonation)

- [x] Mode impersonasi pengguna untuk Super Admin dan Admin tanpa mereset kata sandi pengguna, dilengkapi proteksi *nested impersonation* & hierarki role, `ImpersonationBanner`, serta pencatatan audit `IMPERSONATE_START` / `IMPERSONATE_STOP`.

## Selesai (PR #633, Deploy #634 — feat/khs-aksi-ipk-retake-and-auto-best-grade)

- [x] Optimasi kolom aksi IPK, modal perbandingan riwayat nilai mata kuliah mengulang (*retake*), dan pemilihan otomatis nilai terbaik pada halaman `/khs`.

## Selesai (PR #631 — feat/bpa-nilai-sikap-khs-and-periode-backfill)

- [x] Sinkronisasi nilai sikap KHS dengan Buku Pedoman Akademik (BPA) 2025 Pasal 20 berdasarkan akumulasi pelanggaran dan status SP mahasiswa yang ter-filter per semester/periode akademik.
- [x] Migrasi `0099_backfill_pelanggaran_periode_id.sql` untuk memastikan integritas relasi `periode_id` pada seluruh data pelanggaran historis.
- [x] Menampilkan badge nilai sikap (A, B, C, D) dan keterangan resmi pada kartu ringkasan KHS mahasiswa dan preview cetak.

## Selesai (PR #629 — fix/legacy-grade-import-batching-504)

- [x] Optimasi impor nilai legacy masif dengan batching 50 mahasiswa per sub-request, mengatasi HTTP 504 Gateway Timeout pada reverse proxy Nginx.
- [x] Komponen frontend dengan real-time progress bar dan retry handling per batch.

## Selesai (PR #627, #628 — feat/khs-legacy-grade-import)

- [x] Otomatisasi impor nilai transkrip/KHS mahasiswa lama tanpa memerlukan definisi KRS atau kelas perkuliahan terlebih dahulu.
- [x] Tombol dan modal impor nilai legacy langsung pada antarmuka KHS untuk admin/prodi.

## Selesai (PR #626 — feat/capsule-tabs-standardization)

- [x] Standarisasi tab navigasi menggunakan Capsule Tabs berestetika Apple di seluruh modul aplikasi.

## Selesai (PR #624 — feat/executive-roles-wadir-direktur)

- [x] Penambahan role eksekutif kampus `wadir1`, `wadir2`, `wadir3`, dan `direktur` beserta permission groups dan scoping data institusi.

## Selesai (PR #620, #622 — feat/pelanggaran-tindak-lanjut-berjenjang-tte)

- [x] Alur tindak lanjut kedisiplinan dan SP berjenjang sesuai BPA 2025 Pasal 32 (Dosen Pembina $\rightarrow$ Kaprodi $\rightarrow$ Wadir 3 $\rightarrow$ Direktur).
- [x] Rich text editor (HTML) untuk penerbitan surat keputusan resmi tindak lanjut kedisiplinan.
- [x] Integrasi stempel tanda tangan elektronik (TTE) berbasis QR signed-hash idempoten.

## Selesai (PR #450 — feat/email-from-postman)

- [x] Sender email Resend tidak lagi memakai sandbox `onboarding@resend.dev` — kini `EMAIL_FROM` (default `SIMAK <postman@politekniksorowako.ac.id>`) pada aktivasi akun & reset password, dengan helper terpusat `getEmailFrom()` (`utils/email.ts`). Domain kampus terverifikasi di Resend sehingga SPF/DKIM proper (anti-spoofing & deliverability lebih baik).

## Selesai (PR #416 — feat/cookie-only-auth)

- [x] Migrasi cookie-only frontend — hapus injeksi header `Authorization` & baca/tulis JWT di `localStorage` (10 titik).
- [x] `AuthContext` bootstrap dari `GET /auth/me` — identitas + `exp` sesi; idle timer pakai `exp` dari `/me` bukan decode JWT.
- [x] Sliding refresh tetap jalan — `X-Refresh-Token` → cookie; event hanya membawa `exp` untuk reschedule timer.
- [x] Konsumen langsung (`ThemeToggle`, `Profil`, `StudentAvatar`, `mahasiswaController`, `auditController`, `presensiController`) bersih dari localStorage token.

## Selesai (PR #415 — feat/auth-me-endpoint)

- [x] Endpoint `GET /auth/me` — resolve sesi dari cookie httpOnly, kembalikan identitas + `exp`; 401 bila tanpa sesi.

## Selesai (PR #414 — fix/low-security-contracts)

- [x] WebSocket bimbingan dihapus — dead code tanpa konsumen; menutup permukaan serangan token di query param.
- [x] Kontrak 401/403 distandarisasi — pecah guard `!user || <role>` jadi `!user → 401` dan role-mismatch → `403` di 54 controller (209 guard).
- [x] Spike cookie-only selesai — hasil **NO-GO** (butuh endpoint `/auth/me` + sumber `exp` untuk idle timer); migrasi ditunda sebagai PR terpisah.

## Selesai (PR #413 — fix/medium-security-hardening)

- [x] `forgot-password` token disclosure dihapus — cabang `NODE_ENV=test` yang mengembalikan `{ token }` dibuang; token kini via `AuthService.createPasswordResetForEmail()`.
- [x] Swagger/E2E dikunci dari staging — `isDevelopment = NODE_ENV === 'development'`; guard e2e hanya `development|test`.
- [x] Upload admisi divalidasi — batas 5 MB, allowlist ekstensi, magic bytes (PDF/JPEG/PNG/WebP) via `utils/file-validation.ts`.
- [x] Header-injection `Content-Disposition` dicegah — sanitasi `originalName` di download admisi.

## Selesai (PR #412 — fix/password-policy-and-rate-limit)

- [x] Password policy tersentralisasi — `validatePassword()` (min 8 + kapital + angka) di register, reset, admin reset, profile update, admisi.
- [x] Rate-limit komposit IP+email — key `login:<ip>:<email>` & `forgot:<ip>:<email>`, sweep interval, scan keys di clearRateLimit.
- [x] Role allowlist register — hanya `dosen|mahasiswa|guest` (defense-in-depth).
- [x] Typed error `PasswordValidationError` — registrasi catch block pakai `instanceof` bukan string matching.
- [x] `updateProfile` bypass diperbaiki — sekarang pakai `validatePassword()`.
- [x] `clearRateLimit` collect-before-delete — hindari mutasi Map saat iterasi.

## Selesai (PR #408 — feat/session-duration-idle)

- [x] JWT tanpa expiry — sekarang memuat `iat`/`exp` sesuai `SESSION_DURATION_MINUTES`.
- [x] Cookie `maxAge` hardcoded 7 hari — sekarang disinkronkan dengan durasi sesi.
- [x] Logout stateless — sekarang menghapus cookie `access_token` server-side.
- [x] 2FA interim token abadi — sekarang kedaluwarsa 10 menit.
- [x] Parameter `SESSION_DURATION_MINUTES` dengan validasi range (15–10080).
- [x] Sliding idle timeout via `X-Refresh-Token` + cookie.
- [x] Frontend idle timer + warning 5 menit + auto-logout.
