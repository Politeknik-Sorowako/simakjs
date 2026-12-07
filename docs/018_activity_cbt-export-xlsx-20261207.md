# Aktivitas — Ekspor Nilai CBT ke Excel (.xlsx) & Menu Ekspor Terpadu

Tanggal: 2026-12-07
Modul: CBT — Rekapitulasi Nilai & Penilaian Ujian (`/cbt/grading/:scheduleId`)

## Tujuan

1. Pengguna dapat mengunduh rekap nilai CBT dalam format **Excel (.xlsx)**, bukan hanya CSV.
2. Dua tombol CSV yang memakan ruang diganti satu menu **Ekspor** berisi daftar tombol.
3. Format angka di Excel benar (bisa langsung di-`SUM`/`AVERAGE`), bukan teks.

## Perubahan

### Backend

- `apps/backend/src/services/cbt-sync.service.ts`
  - `exportScoresCsv()` dipecah menjadi `buildScoresExport()` yang mengembalikan
    data terstruktur (`headers`, `rows`, `numericHeaders`) per sheet + string CSV.
  - CSV tetap memakai format lama (UTF-8 BOM, `\r\n`, escaping yang sama).
  - Sheet: `Rekap Nilai`; untuk mode `detailed` ditambah `Matriks Butir`.
- `apps/backend/src/controllers/cbt-proctor-grading.controller.ts`
  - `GET /cbt/schedules/:scheduleId/export-scores` menerima `?format=json`
    (default `csv`, backward compatible).
  - Hak akses tetap `verifyScheduleAccess(..., { requireOwnerOrAdmin: true })`.

### Frontend

- `apps/frontend/src/routes/cbt/CbtGradingView.tsx`
  - Dua tombol CSV diganti satu `DropdownMenu` "Ekspor" berisi 4 aksi:
    `Rekap Ringkas — Excel (.xlsx)`, `Rekap Ringkas — CSV (.csv)`,
    `Matriks Butir Soal — Excel (.xlsx)`, `Matriks Butir Soal — CSV (.csv)`.
  - Status `Menyiapkan...` + trigger disabled selama unduhan berjalan.
- `apps/frontend/src/utils/export.ts`
  - `exportAoaToExcel()`: multi-sheet, sheet `Info`, lebar kolom adaptif,
    autofilter, format angka (`0`, `0.0`, `0.00`).
  - Nilai non-angka (mis. `-`) tetap teks; teks berawalan `=` tetap disimpan
    sebagai string sehingga tidak dieksekusi sebagai formula.
- `apps/frontend/src/components/ui/DropdownMenu.tsx`
  - Dukungan label grup pada item `separator`.
  - Navigasi keyboard `ArrowUp`/`ArrowDown`/`Home`/`End`, `aria-haspopup="menu"`,
    `aria-expanded`, dan `Escape` mengembalikan fokus ke trigger.
  - Target sentuh item dapat diperbesar via `itemClass` (CBT memakai `min-h-11` di mobile).

## Verifikasi

- `bunx tsc --noEmit -p tsconfig.ci.json` (backend) — bersih.
- `bunx tsc --noEmit` (frontend) — bersih.
- `bunx biome ci .` — bersih.
- `bun test --timeout 20000 src/__tests__/cbt-proctor-grading.test.ts` — **10 pass**
  (termasuk konsistensi `buildScoresExport` vs CSV).
- Uji runtime workbook: sheet `Info` + `Rekap Nilai`, `43.00` tersimpan sebagai
  angka dengan format `0.00`, teks `=HYPERLINK(...)` tetap string, autofilter aktif,
  lebar kolom terbentuk.

## Catatan

- Tidak ada migrasi database dan tidak ada dependency baru (`xlsx` sudah dipakai frontend).
- Ekspor tetap memakai data live (belum snapshot); isu snapshot konten ujian dibahas terpisah.
