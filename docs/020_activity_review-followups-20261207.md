# Aktivitas — Tindak Lanjut Review PR #752

Tanggal: 2026-12-07
Cakupan: rate limit auth, integritas konten CBT, bootstrap test.

## Temuan yang ditutup

1. **IDOR `saveExamQuestion`** — `questionId` kini diverifikasi harus tertaut ke `examId` lewat `cbtExamQuestions` sebelum baris `cbt_questions` disentuh.
2. **Recovery `clear-rate-limit`** — `POST /auth/clear-rate-limit` dikecualikan dari limiter global agar admin tetap bisa membuka lock saat bucket IP penuh. Aturan path dipusatkan di `utils/auth-rate-limit-paths.ts`.
3. **Review memakai snapshot** — `getAttemptReviewDetail` membaca teks soal, opsi, wacana, rubrik esai, dan kunci isian dari `attempt.questionSnapshotJson`; snapshot builder menyimpan field tersebut. Kunci/bobot opsi tetap diambil dari baris opsi terkini (untuk koreksi kunci).
4. **Partial write** — `saveExamQuestion` memvalidasi kepemilikan/duplikasi opsi sebelum menulis, lalu seluruh update (pertanyaan, relasi paket, opsi, soft-delete) dijalankan dalam `cbtDb.transaction`.
5. **Snapshot di query polling** — `getProctorRoomOverview`, grading overview, pending essays, dan ekspor nilai memakai kolom eksplisit tanpa `question_snapshot_json`.
6. **Limiter login portal** — hanya `CbtCredentialError` (PIN/password/token ruang salah) yang dihitung; error DB/internal tidak mengunci peserta.
7. **GET `/auth/*`** — `/auth/me` dan `/auth/invitation/verify` memakai limiter read 120/menit/IP; GET lain tetap dilewati.
8. **Banner proctor** — perubahan konten difilter `createdAt >= schedule.waktuMulai` agar tidak membawa riwayat sesi lama.
9. **Audit perubahan** — bobot, reorder, shuffle override, dan pin urutan juga dicatat ke `cbt_content_changes`.
10. **Bootstrap test** — `pre-test.ts` menjalankan `ensure-enums` + `drizzle-kit push` dengan `schema.ts` **dan** `cbt-schema.ts`; `drizzle.config.ts` menyertakan kedua schema agar push tidak menganggap tabel CBT yatim.
11. **Excel** — kolom `No` pada sheet `Matriks Butir` ikut diperlakukan numerik.

## Verifikasi

- `bunx biome ci .` — 755 file bersih.
- `tsc` backend & frontend — 0 error.
- 111 test scoped lulus (rate-limit, cbt-portal, cbt-proctor-grading, cbt-template-import, cbt-question-reorder, cbt-bulk-delete, cbt-shuffle, cbt-student-sessions, drizzle-journal, auth, session, me).
- Test baru: IDOR lintas paket, partial-write opsi invalid, review memakai snapshot, log bobot, `CbtCredentialError`.
