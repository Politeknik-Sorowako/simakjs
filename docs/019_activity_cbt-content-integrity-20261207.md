# Aktivitas — Integritas Konten Ujian CBT (Snapshot, Guard Edit, PIN)

Tanggal: 2026-12-07
Modul: CBT — Bank Soal, Paket Ujian, Portal Peserta, Live Proctoring

## Latar belakang

Ditemukan opsi jawaban peserta berubah teks (mis. "elastisitas" menjadi "ini") dan
kekhawatiran jawaban berubah saat ujian. Penyebab struktural:

1. Portal membaca konten langsung dari `cbt_questions`/`cbt_question_options` setiap
   `session/start`, tanpa snapshot. Edit konten langsung terlihat peserta pada reload.
2. `saveExamQuestion` memperbarui opsi **berdasarkan index** dan tanpa guard attempt
   aktif, sehingga reorder/insert/delete dapat memakai ulang ID opsi yang sudah dipilih.
3. Opsi yang dihapus membuat `selected_option_ids` menggantung.
4. PIN peserta tamu menerima nilai universal `123456`/`PIN123` tanpa rate limit.

## Perubahan

### Snapshot konten per attempt
- Migrasi `0117_cbt_attempt_content_snapshot.sql`:
  - `cbt_attempts.question_snapshot_json` (jsonb).
  - `cbt_question_options.is_active` (soft-delete) + index.
  - Tabel `cbt_content_changes` untuk audit perubahan konten.
- `CbtExamPortalService.buildAttemptSnapshot()` membekukan teks soal, opsi, urutan
  tampil hasil acak, bobot, topik, dan wacana saat attempt pertama dimulai.
- `startExamAttempt` selalu menyajikan snapshot; attempt lama tanpa snapshot dibuatkan
  secara lazy. Reload/reconnect peserta tidak lagi terpengaruh edit konten.

### Guard & audit perubahan
- `assertExamContentEditable()` menolak `saveExamQuestion`, reorder, bulk-delete,
  bulk weight/shuffle/pin selama ada attempt `IN_PROGRESS`/`LOCKED`.
- Edit yang dilakukan setelah paket dipakai dicatat ke `cbt_content_changes`
  (before/after, aktor).
- `GET /cbt/schedules/:id/proctor-room` menyertakan `contentChanges`; Live Proctor
  menampilkan banner peringatan bila konten pernah diubah.

### Opsi berbasis ID + soft-delete
- Editor mengirim `id` opsi; backend memperbarui per ID (bukan index).
- Klien lama tanpa `id` tetap didukung dengan pemetaan posisi.
- Opsi yang dihapus tetapi pernah dipilih peserta di-soft-delete (`is_active=false`),
  bukan dihapus; query portal/manajemen/cetak memfilter opsi aktif.

### Keamanan portal
- PIN universal hanya aktif bila `CBT_ALLOW_DEMO_PIN=1` dan `NODE_ENV !== 'production'`.
- Login portal dibatasi 10 percobaan / 15 menit per nomor peserta + IP.

### Parser impor
- Validasi opsi duplikat (mengabaikan opsi gambar) untuk menandai hasil parsing yang
  mencurigakan sebelum impor.

## Verifikasi

- `bun test --timeout 20000` untuk: `cbt-portal`, `cbt-proctor-grading`,
  `cbt-template-import`, `cbt-question-reorder`, `cbt-question-shuffle-override`,
  `cbt-student-sessions-matching`, `drizzle-journal`, `rate-limit`, `auth` → **81 pass**.
- Test baru: snapshot tetap sama setelah konten diubah + edit ditolak saat attempt aktif.
- `tsc` backend/frontend dan `biome ci` bersih.

## Catatan
- Regrade manual tetap memakai kunci terbaru (fitur koreksi kunci), tetapi konten yang
  dilihat peserta tidak berubah karena snapshot.
- Perubahan PIN demo memerlukan konfigurasi env eksplisit bila masih dibutuhkan di
  lingkungan latihan.
