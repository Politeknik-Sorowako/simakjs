# 022 — CBT: Kelompok Soal Berdurasi & Jawaban Esai via Kamera

Tanggal: 2026-12-07
Modul: CBT (`apps/backend`, `apps/frontend`)

## Ringkasan

Menambahkan dua kemampuan pada modul CBT:

1. **Kelompok soal berurutan + timer per kelompok.** Pembuat soal dapat menentukan durasi tiap kelompok (topik, wacana, atau soal mandiri). Peserta wajib menyelesaikan kelompok aktif; saat waktu habis jawaban dikunci dan peserta otomatis dipindahkan ke kelompok berikutnya. Sisa waktu tidak dibawa.
2. **Jawaban esai via kamera.** Peserta dapat memotret jawaban tulis tangan menggunakan kamera belakang/depan (HP), webcam (desktop), atau file/scanner. Foto ditinjau (zoom/putar), diberi peringatan blur/resolusi/cahaya, lalu diunggah sebagai lampiran terstruktur dan/atau disisipkan ke teks Markdown.

## Perubahan Utama

### Skema & migrasi
- `0118_cbt_exam_section_timers.sql`
  - `cbt_exams.sections_enabled`, `cbt_exams.sections_enabled_at`
  - `cbt_attempts.current_section_key`
  - tabel `cbt_exam_sections`, `cbt_attempt_sections`
- `0119_cbt_answer_camera_attachments.sql`
  - tabel `cbt_attempt_attachments`
  - `cbt_attempt_answers.attachments_json`

### Backend
- `utils/cbt-sections.ts`: resolve section key, penyusunan urutan per kelompok, window timer, normalisasi durasi.
- `services/cbt-portal.service.ts`:
  - `ensureAttemptSections`, `reconcileAttemptSections`, `getAttemptSectionContext`
  - `advanceAttemptSection`
  - validasi section pada `saveAnswersBatch`
  - snapshot v2 dengan `sectionKey`
  - `uploadAnswerAttachment`, `deleteAnswerAttachment`
- `services/cbt-proctor.service.ts`: konfigurasi section paket, tambah waktu/pause/unlock sadar section, badge section pada Live Proctor.
- `services/cbt-grading.service.ts`: lampiran pada koreksi esai dan hitungan jawaban kosong.
- Endpoint baru:
  - `GET/PUT /cbt/exams/:examId/sections`
  - `POST /cbt/exams/:examId/uploads` (aset gambar/PDF konten soal oleh pembuat soal)
  - `POST /cbt/portal/session/advance`
  - `POST /cbt/portal/upload` (sekarang wajib `attemptId` + `questionId`)
  - `DELETE /cbt/portal/session/attachments/:attachmentId`

### Frontend
- `CbtManagement.tsx`: panel **Kelompok Soal & Durasi** (toggle, input durasi, urutan).
- `CbtPortalExam.tsx`: section bar, timer kelompok, navigasi terkunci, modal konfirmasi, auto-advance, sinkronisasi heartbeat.
- `CbtEssayEditor.tsx` + `CbtEssayCameraCapture.tsx`: tombol kamera, pratinjau/zoom/putar, peringatan kualitas, strip lampiran.
- `CbtGradingView.tsx`: galeri foto jawaban.
- `CbtLiveProctor.tsx`: badge kelompok aktif + sisa waktu kelompok.

## Aturan Perilaku

- Timer kelompok hanya aktif jika `sections_enabled = true`.
- Kelompok tanpa durasi (`null`) berjalan sampai peserta menekan **Lanjut** atau batas total ujian habis.
- Total durasi kelompok ber-timer tidak boleh melebihi `cbt_exams.durasi_menit`.
- Maju lebih awal diperbolehkan dengan konfirmasi; kelompok sebelumnya langsung terkunci.
- Attempt yang dimulai sebelum `sections_enabled_at` tidak terkena aturan section.
- Foto esai maksimal 3 per butir; jawaban boleh foto saja tanpa teks.
- Upload ditolak jika attempt bukan `IN_PROGRESS`, session/device tidak cocok, atau butir berada di kelompok yang tidak aktif.
- **Penyimpanan aset**: folder `/app/apps/backend/storage` wajib memakai volume persisten (`storage_data` / `storage_data_staging`) agar gambar soal dan lampiran tidak hilang saat container dibuat ulang. URL gambar disimpan sebagai path relatif `/storage/...` dan diresolusi ke origin aktif saat dirender.

## Sesi Tanpa Batas Akhir & Tutup Sesi

- `cbt_schedules.waktu_selesai` boleh `NULL`. Sesi tanpa batas akhir tetap membatasi durasi tiap attempt; sesi berakhir saat pengawas menutup.
- Form sesi menampilkan label **Opsional** dan dapat mengosongkan kembali waktu selesai saat edit.
- Menutup sesi (`SELESAI`/`DITUTUP`) memakai **two-phase close**: attempt aktif dikunci, peserta diberi grace period ±10 detik untuk menyimpan jawaban terakhir, lalu attempt sisa difinalisasi otomatis. `cbt_schedules.closing_at`/`finalized_at` menandai fase ini.
- Selama grace, klien peserta mempoll status ringan tiap 3 detik, mengunci UI, mengirim jawaban terakhir, lalu submit. Setelah finalisasi, peserta tidak dapat melanjutkan.
- Live Proctor menampilkan waktu mulai/selesai (WITA), durasi, daftar pengawas, dan kelas kuliah terkait, serta progres “Menyimpan jawaban peserta…” saat sesi ditutup.
- **Lanjutkan setelah submit tidak sengaja**: pengawas dapat mengembalikan attempt `SUBMITTED` ke `IN_PROGRESS` dengan jawaban utuh dan sisa waktu saat submit. Resume ditolak untuk attempt `GRADED`, nilai yang sudah disinkronkan, sisa waktu 0, atau sesi yang sudah berakhir.
- **Pemeriksa esai**: admin dapat menugaskan dosen lain per sesi melalui `cbt_schedule_essay_graders`. Dosen pemeriksa hanya memiliki akses rekap/review/nilai esai.
- **Sinkronisasi nilai**: dosen/instruktur hanya dapat menyinkronkan kelas yang diampu (`dosen_pengajar_kelas`); target kelas di modal sinkronisasi juga difilter. Admin dapat menyinkronkan semua kelas.

## Turnstile pada Login Portal CBT

- Parameter global `CBT_LOGIN_TURNSTILE_ENABLED` (default `false`) terpisah dari `LOGIN_TURNSTILE_ENABLED` milik login SIMAK, dapat diaktifkan admin di `/konfigurasi-parameter`.
- Saat aktif, `POST /cbt/portal/auth/login` memverifikasi `turnstileToken` via `verifyTurnstile()` untuk semua jalur login (SIMAK, PIN peserta tamu, sesi SIMAK aktif).
- `GET /cbt/portal/turnstile-status` (publik) mengembalikan `{ enabled, configured }` agar halaman `/cbt` dapat menampilkan widget dan mendeteksi konfigurasi yang belum lengkap.
- Kegagalan captcha mengembalikan `400` dengan `code: 'TURNSTILE_FAILED'` dan tidak menambah bucket rate limit kredensial.
- Token bersifat sekali pakai; frontend mereset widget setelah login gagal atau captcha kedaluwarsa. Bila fitur aktif namun site key/secret belum terpasang, tombol masuk dinonaktifkan dan admin harus melengkapi env.
## Koreksi Esai Jawaban Kosong

- `getPendingEssaysForGrading` memastikan baris `cbt_attempt_answers` ada untuk setiap pasangan attempt × soal esai/isian singkat pada paket (`cbtExamQuestions`), memakai `insert ... onConflictDoNothing` per batch 500.
- Peserta yang tidak mengisi jawaban tetap tampil di tab **Koreksi Esai Manual** dengan `answerText: ''` dan skor awal 0; pemeriksa dapat menyimpan skor beserta feedback seperti biasa.
- Operasi idempoten: membuka tab berulang tidak menggandakan baris (unique `uq_cbt_attempt_question`). Autosave peserta tetap aman karena memakai upsert `COALESCE`.
- Paket legacy tanpa relasi `cbtExamQuestions` tidak membuat baris baru (perilaku lama).

## Wajib Mode Terang (`forceLightMode`)

- Opsi baru pada `CbtProctorSettings` (`cbt_schedules.proctor_settings` jsonb, tanpa migrasi) yang dapat diaktifkan proctor dari modal keamanan Live Proctor atau form buat/edit sesi.
- `ThemeContext` menyediakan override sementara (`forcedTheme`/`setForcedTheme`) yang tidak menulis ke `localStorage`; tema pribadi peserta otomatis kembali setelah keluar ujian.
- `GET /cbt/portal/session/status` mengembalikan `forceLightMode` (dipoll 3 detik) sehingga perubahan proctor berlaku real-time; data login/start juga membawa `proctorSettings.forceLightMode`.
- Saat aktif, tombol ganti tema di portal peserta diganti pill status **“Mode terang wajib”** (`role="status"`, teks + ikon) agar kebijakan jelas dan tidak dapat dibalik peserta.

## Daftar Sesi Ujian Ringkas

- Kartu sesi di `/cbt` memakai layout compact: blok jam mulai/selesai, nama sesi, satu badge status, flag sesi khusus, lalu baris meta `[kode paket] · ruangan · jumlah peserta`. Token ruang dan aksi (Pengawas, Nilai & KHS, Opsi Sesi) tetap di sisi kanan.
- Sesi dikelompokkan per tanggal (header “Hari Ini”, “Besok”, “Kemarin”, atau tanggal lengkap). Paginasi dihitung dari array datar terurut, lalu grup dibentuk di dalam halaman aktif.
- Filter **Hari Ini** memakai date key `Asia/Makassar` (bukan `toISOString().split('T')[0]`) dan default nonaktif. Empty state menawarkan “Tampilkan Semua Sesi”.
- Sortir default **tanggal DESC + waktu mulai ASC**, dengan opsi tanggal baru/lama × jam awal/akhir. Semua filter/sort berjalan client-side; endpoint `/cbt/schedules` tidak berubah.
- Detail dipindah ke halaman sesi: passing grade, rilis nilai, pengacakan soal/opsi, dosen pemilik, tipe sesi, dan jumlah peserta tampil pada panel **Informasi Sesi** di Live Proctor; daftar tidak lagi memuat nama pengawas/dosen atau chip operasional.

## Aksi Massal Peserta

- Endpoint `POST /cbt/schedules/:scheduleId/proctor/bulk-action` menangani aksi `UNLOCK`, `RESUME`, `PAUSE`, `FORCE_SUBMIT`, `EXTRA_TIME`, `RESET_DEVICE`, `RESET_ATTEMPT`, `RESUME_SUBMITTED`, dan `REMOVE_PARTICIPANT`.
- Maksimal 50 ID per request; frontend mengirim per chunk 25 dengan progress. Setiap peserta diproses terpisah sehingga kegagalan satu peserta tidak membatalkan lainnya.
- Eligibility divalidasi di server: `UNLOCK`/`RESUME` hanya `LOCKED`, `PAUSE` hanya `IN_PROGRESS`, `FORCE_SUBMIT`/`EXTRA_TIME`/`RESET_DEVICE` hanya `IN_PROGRESS` atau `LOCKED`, `RESUME_SUBMITTED` hanya `SUBMITTED` dengan sisa waktu.
- Respons `{ requested, succeeded, failed[] }`; ID lintas sesi ditolak. `RESET_ATTEMPT` membutuhkan alasan minimal 3 karakter.
- UI Live Proctor: checkbox per baris/kartu, select-all terhadap peserta terfilter, bulk action bar dengan jumlah eligible, konfirmasi berisi daftar nama, dan peserta gagal tetap terpilih.

## Default Proctor Sesi Baru

- `DEFAULT_CBT_PROCTOR_SETTINGS`: `maxCheatViolations: 3`, `forceLightMode: true`, `autoFreezeIdleTimer: true`, `idleThresholdSeconds: 120`.
- Sesi baru dari form maupun API tanpa `proctorSettings` otomatis memakai nilai tersebut. `resolveCbtProctorSettings()` menggabungkan default dengan setting tersimpan; nilai eksplisit lama tidak ditimpa.
- Ambang idle di Live Proctor, kompensasi heartbeat, dan aksi Jeda Idle memakai 120 detik. Payload Jeda Idle diperbaiki menjadi `idleThresholdSeconds` (sebelumnya `thresholdSeconds` sehingga server memakai default 45 detik).

## Verifikasi

- `bunx tsc --noEmit` backend & frontend lulus.
- `bunx biome ci .` lulus.
- Test scoped:
  - `cbt-sections.test.ts` (6 test)
  - `cbt-portal.test.ts` (16 test, termasuk section manual/auto-advance dan lampiran kamera)
  - `drizzle-journal.test.ts`
- Uji manual staging diperlukan untuk kamera perangkat nyata (Android/iPhone/desktop/scanner) dan timer kelompok lintas tab/offline.

## Catatan

- Soal tetap dikirim sekali dalam snapshot; pembatasan section berlaku pada perubahan jawaban di server, bukan penyembunyian soal.
- File lampiran disimpan di `storage/cbt-attachments` dengan nama UUID. Hardening signed URL dapat dilakukan pada fase berikutnya.
