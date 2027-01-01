# CODEBASE_CONTEXT.md — SIMAK Vokasi Architectural & Knowledge Base (v1.1.0)

---

## 1. Executive Summary

**SIMAK Vokasi** (Sistem Informasi Akademik Politeknik Sorowako / Pendidikan Vokasi) adalah platform manajemen akademik berbasis web yang dirancang khusus untuk kebutuhan perguruan tinggi vokasi. 

Sistem ini mencakup siklus akademik end-to-end:
- **Penerimaan Mahasiswa Baru (Admisi & Seleksi)**
- **Struktur Kurikulum & Outcome-Based Education (OBE)** (Visi Misi, Profil Lulusan, CPL, CPMK, Sub-CPMK, Bahan Kajian, RPS, Copy RPS Lintas Prodi)
- **Registrasi & Kartu Rencana Studi (KRS)** (termasuk toggle proteksi tunggakan)
- **Manajemen Kelas & Rombel Praktikum** (termasuk Self-Enrollment via QR/Link)
- **Jurnal Perkuliahan (BAP) & Presensi** (Teori & Praktikum dengan auto-inisialisasi presensi `'hadir'` saat BAP dibuat, sinkronisasi rumus rekap kehadiran dengan KHS, filter periode semester aktif, serta verifikasi presensi unknown dan self-healing)
- **Sistem Kedisiplinan, Apel & Kompensasi** (Pelanggaran dengan Rich Markdown Editor hingga 50.000 karakter & lampiran bukti, Apel Lintas Prodi dengan autosave, Hitungan Denda/Poin Menit Alpa dengan Cap 480 Menit/Hari)
- **Tindak Lanjut Kedisiplinan Berjenjang (BPA Pasal 32)** (Coaching, Pemanggilan Ortu, Sidang Disiplin, approval bertingkat Kaprodi $\rightarrow$ Wadir $\rightarrow$ Direktur, dan QR verification pembinaan)
- **Bimbingan Akademik & Konseling** (Diskusi dua arah dosen wali-mahasiswa, tombol aksi kontekstual dari notifikasi, & lampiran berkas)
- **Penilaian & Kartu Hasil Studi (KHS)** (Multi-metode input M1/M2/M3, envelope konversi nilai dinamis, perbandingan nilai mengulang / *retake* & *auto-set best grades* IPK, impor nilai legacy dengan batching, laporan perolehan IP Semester & IPK, grafik tren IPS/IPK dengan regresi linier di dashboard mahasiswa, dan sinkronisasi Nilai Sikap BPA 2025 Pasal 20)
- **Tugas Akhir (TA)** (Siklus pengajuan proposal, penetapan pembimbing/penguji, rubrik penilaian seminar & sidang, berita acara, pengesahan, kartu kendali)
- **Surat Keterangan Pendamping Ijazah (SKPI)** (Pencatatan kegiatan mandiri, verifikasi staf prodi/kemahasiswaan, format nomor otomatis, dan cetak SKPI)
- **Pengumuman Kampus** (Multi-role targetting, modal pop-up on login, banner quick menu)
- **Keuangan, Pembayaran Online & Aliran Kas** (Skema tarif, tagihan UKT/SPP dengan pencegahan duplikat & pembatalan massal, pembayaran online realtime UKT/PMB via Virtual Account/QRIS, verifikasi keuangan, dan laporan aliran kas)
- **Pengajuan Cuti Akademik & Yudisium/Kelulusan**
- **Evaluasi Sistem & Feedback Pengguna**
- **Audit Log & Riwayat Aktivitas Sistem**
- **Integrasi PDDIKTI Neo Feeder** (konfigurasi & uji koneksi, write guard, penarikan referensi/master, data transaksional, penugasan dosen pengajar)
- **Penetapan Pembimbing** (PKL/magang, Tugas Akhir 1 & 2, termasuk pembimbing lapangan eksternal/industri)
- **Aktivitas MBKM** (magang/KKP dengan anggota, pembimbing, rekognisi SKS, auto-taut bimbingan PKL ke BKD, dan override status persetujuan yang tercatat)
- **Tanda Tangan Elektronik (TTE) & Verifikasi Dokumen** (QR Signed-Hash internal Fase 1 untuk KHS + halaman publik verifikasi QR)
- **Manajemen Pengguna, Impersonasi & Undangan Aktivasi Massal** (Mode impersonasi pengguna untuk Super Admin/Admin dengan jejak audit, pengiriman tautan aktivasi & penetapan kata sandi bertahap via Google Workspace Mail API / DWD, pelacakan antrean latar belakang, dan sinkronisasi status undangan akun)
- **Modul Ujian Online CBT & Live Proctoring** (Bank soal mandiri & impor naskah Word .docx/Markdown ZIP/CSV, wacana stimulus bersama, acak soal & teks opsi berhuruf urut A-E, pencegahan kecurangan dengan mode fullscreen, deteksi blur, proteksi tangkapan layar tombol PrintScreen & Snipping Tool, streaming webcam snapshot mahasiswa berkala ke live proctor grid, kontrol pengawas serentak/individu, koreksi esai berbasis rubrik dengan Rich Markdown & formula KaTeX, ekspor nilai CSV & matriks respon butir, penskalaan nilai ujian 0-100 terhadap passing grade, sinkronisasi nilai fleksibel ke kelas SIMAK dengan konversi skala 0-10 vs 0-100, sesi susulan otomatis, re-grading in-place, pembatasan hak akses Dosen vs Admin, filter & paginasi sesi/paket, generator PIN acak & ekspor kredensial non-SIMAK, cetak kartu ujian resmi A4 di `/cbt/cards/:scheduleId`, kontrol zoom notasi rumus KaTeX dinamis 100%–200%, dan toggle tema terang/gelap pada portal peserta)

---

## 2. Tech Stack Overview

| Layer | Teknologi / Pustaka | Keterangan & Versi |
| :--- | :--- | :--- |
| **Runtime & Monorepo** | **Bun** | Runtime JavaScript/TypeScript super cepat & paket manager monorepo (`apps/*`). |
| **Backend Framework** | **ElysiaJS v1.0.0** | Web framework berbasis Bun yang sangat cepat dan terintegrasi type-safety. |
| **Backend ORM & DB** | **Drizzle ORM v0.45.x** + **PostgreSQL** (`pg` v8.11) | Object-Relational Mapping dengan performa tinggi dan skema terdefinisi di TypeScript. |
| **Frontend Framework** | **SolidJS v1.8.x** | Reactive UI framework fine-grained tanpa Virtual DOM. |
| **Build Tool (Frontend)** | **Vite v5.0.x** | Bundler frontend ultra-cepat dengan HMR. |
| **State & Data Fetching** | **Solid Query v5.40.x** (`@tanstack/solid-query`) | Asynchronous state management & caching. |
| **API Contract & Type Safety** | **Elysia Eden Treaty v1.4.3** (`@elysiajs/eden`) | End-to-end type safety antara backend ElysiaJS dan frontend SolidJS. |
| **Styling** | **TailwindCSS v3.4.x** + **Vanilla CSS** | System styling berbasis utility class dan custom design tokens (Apple-inspired). |
| **Code Formatting & Linting** | **Biome v2.5.2** | Linting & formatting terpadu cepat menggantikan ESLint & Prettier. |
| **Testing** | **Bun Test** (Backend), **Playwright v1.61.x** (Frontend E2E) | Unit/integration testing backend & E2E testing frontend. |
| **Email** | **Google Workspace API (Gmail API v1)** + **Resend** (Fallback) | Pengiriman email transaksional (undangan aktivasi akun, verifikasi 2FA OTP, reset password) via Service Account Domain-Wide Delegation (DWD) JWT RS256 akun `simak@politekniksorowako.ac.id`, dengan fallback ke Resend API. |
| **Export & Visualisasi** | **Chart.js**, **jsPDF + AutoTable**, **XLSX**, **QRCode** | Visualisasi grafik, ekspor PDF/Excel, dan pembuatan QR Code. |

---

## 3. Directory Structure Map

```
simakjs/
├── apps/
│   ├── backend/                     # App Backend (ElysiaJS + Drizzle)
│   │   ├── src/
│   │   │   ├── app.ts               # Inisialisasi Elysia app, plugin, CORS, & Swagger
│   │   │   ├── index.ts             # Entry point runner Bun
│   │   │   ├── controllers/         # Handler HTTP request (64 file controller)
│   │   │   ├── services/            # Logika bisnis & query Drizzle (82 file service)
│   │   │   ├── routes/              # Definisi endpoint Elysia (65 file route)
│   │   │   ├── models/
│   │   │   │   ├── schema.ts        # Skema Drizzle ORM utama (tabel, enum, relasi DB)
│   │   │   │   └── cbt-schema.ts    # Skema Drizzle ORM modul Ujian Online CBT
│   │   │   ├── middlewares/         # Auth & context middlewares
│   │   │   ├── plugins/             # Plugin custom (Audit Log otomatis, JWT)
│   │   │   ├── schemas/             # TypeBox schema validation
│   │   │   ├── utils/               # Timezone, DB connection, cbtDb, role utils, dosen-scope, grade-calc, email helper
│   │   │   ├── scripts/             # Script DB migration, seed, backup, & safe-migrate
│   │   │   └── __tests__/           # Test suite backend
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── frontend/                    # App Frontend (SolidJS + Vite)
│       ├── src/
│       │   ├── index.tsx            # Entry point mount SolidJS
│       │   ├── App.tsx              # Router utama & provider wrapper
│       │   ├── index.css            # Custom CSS tokens & utilities
│       │   ├── components/          # Komponen UI (Layout, Sidebar, Modal, UI primitives, Pagination, cbt/*)
│       │   ├── controllers/         # Signal/resource wrappers memanggil Eden API (55 file)
│       │   ├── routes/              # Halaman UI / Views per fitur (termasuk cbt/*)
│       │   ├── contexts/            # Reactivity contexts (Auth, Theme, Toast, Workspace)
│       │   ├── hooks/               # Custom hooks SolidJS (e.g. usePagination)
│       │   └── utils/               # Client Eden Treaty (`eden.ts`), export, format
│       ├── package.json
│       ├── vite.config.ts
│       └── tailwind.config.js
│
├── docs/                            # Dokumentasi proyek & panduan deployment
├── scripts/                         # Script pembantu monorepo & versioning
├── AGENTS.md                        # Aturan standar AI Agent (MANDATORY)
├── DESIGN.md                        # Pedoman Sistem Desain UI (Apple-inspired)
├── CODEBASE_CONTEXT.md              # Peta pengetahuan arsitektur proyek ini
├── biome.json                       # Konfigurasi linter & formatter Biome
├── docker-compose.yml               # Konfigurasi containerized database Postgres
├── package.json                     # Monorepo root package.json
└── deploy.sh                        # Script otomatisasi deployment
```

---

## 4. Data Model & Schema Summary

Seluruh entitas database dikelola melalui Drizzle ORM pada file [schema.ts](file:///home/nasrulhamid/app-projects/simakjs/apps/backend/src/models/schema.ts).

### Modul Entitas Utama:

1. **Pengguna, Hak Akses, Parameter & Audit:**
   - `users`: Data kredensial pengguna (email, password hash bcrypt, status aktif, `invitationStatus` (`belum_dikirim`/`terkirim`/`teraktivasi`/`kedaluwarsa`/`gagal`), `invitationSentAt`, `invitationAcceptedAt`, dan composite index `idx_users_invitation_status_role`).
   - `userRoles`: Pemetaan role pengguna dengan enum `user_role` (`super_admin`, `admin`, `kaprodi`, `prodi`, `dosen`, `plp`, `instruktur`, `mahasiswa`, `keuangan`, `guest`, `calon_mahasiswa`, `wadir1`, `wadir2`, `wadir3`, `direktur`, `lppm`, `kemahasiswaan`).
   - `userInvitations` (`user_invitations`): Token undangan aktivasi & penetapan password akun pengguna (SHA-256 hash, masa berlaku 72 jam, status `pending`/`accepted`/`revoked`/`expired`, dan audit ID pengirim).
   - `systemSettings`: Parameter dinamis sistem (`system_settings`) seperti timezone `APP_TIMEZONE`, toggle blocking KRS/KHS, skala nilai max, toleransi kompensasi.
   - `auditLogs`: Pencatatan otomatis audit riwayat aktivitas dan mutasi data sistem.
   - `passwordResets`: Token reset kata sandi pengguna.

2. **Struktur Akademik & Data Master:**
   - `programStudi`: Data Program Studi dan jenjang pendidikan.
   - `periodeAkademik`: Semester/Tahun Ajaran aktif dan historis.
   - `dosen`: Data master dosen (NIDN, NIP, nama, prodi, status).
   - `mahasiswa`: Data master mahasiswa (NIM, nama, prodi, angkatan, status akademik).
   - `mahasiswaKeluar`: Catatan mahasiswa drop-out/lulus/pindah.
   - `kelasMahasiswa` (`kelas_mahasiswa`) & `kelasMahasiswaAnggota` (`kelas_mahasiswa_anggota`): Referensi kelas administratif per periode — `tingkat` (1–8) + `huruf` (A–Z) + `spesialisasi` bebas (boleh kosong) dan keanggotaan mahasiswa per periode (unik per `periode_id, mahasiswa_id`). Label tampilan `XY` atau `XY · Spesialisasi`. Berbeda dari `kelasKuliah` yang merupakan kelas per mata kuliah. Migrasi `0132`–`0134` (`0134` = repair idempoten pasca insiden tracking migration).

3. **Kurikulum & Outcome-Based Education (OBE):**
   - `kurikulum`, `kurikulumMataKuliah`, `angkatanKurikulum`: Kurikulum dan pemetaannya per angkatan.
   - `mataKuliah`: Data mata kuliah (kode, nama, SKS teori/praktik).
   - `profilLulusan`, `cpl`, `cplProfilLulusan`: Capaian Pembelajaran Lulusan & Profil Lulusan.
   - `cpmk`, `subCpmk`, `cpmkCpl`: Capaian Pembelajaran Mata Kuliah dan relasinya ke CPL.
   - `bahanKajian`, `bahanKajianCpl`, `mataKuliahBahanKajian`: Bahan kajian kurikulum.
   - `visiMisiProdi`: Visi dan misi tiap program studi.
   - `rps`, `rpsTopik`, `rencanaEvaluasi`, `rencanaEvaluasiSubCpmk`: Rencana Pembelajaran Semester.

4. **Perkuliahan & Rombel Praktikum:**
   - `kelasKuliah`: Kelas perkuliahan induk per periode.
   - `dosenPengajarKelas`: Penugasan tim dosen pengajar kelas.
   - `krs`: Kartu Rencana Studi mahasiswa (status: `draft`, `submitted`, `approved`, `rejected`).
   - `rombelPraktikum`, `rombelPraktikumMahasiswa`, `rombelDosenPengajar`: Kelompok praktikum kecil di bawah kelas induk.
   - `rombelEnrollmentLog`: Log pendaftaran praktikum via QR Code / Link.

5. **Jurnal BAP & Presensi:**
   - `bap`: Buku Catatan Pelaksanaan Perkuliahan (materi, dosen hadir, jam). Saat dibuat/diperbarui/disalin, otomatis menginisialisasi baris `presensi` berstatus `'hadir'` bagi seluruh mahasiswa aktif di KRS kelas.
   - `presensi`: Kehadiran mahasiswa teori (status: `hadir`, `izin`, `sakit`, `alpa`, `terlambat`, `?`).
   - `bapPraktikum`, `presensiPraktikum`: BAP dan Presensi khusus kelompok praktikum yang disinkronkan ke kelas induk.

6. **Kedisiplinan, Apel, Ketidakhadiran & Kompensasi:**
   - `kelompokApel`, `kelompokApelAnggota`, `sesiApel`, `presensiApel`: Pengelolaan kehadiran kegiatan Apel (fleksibel lintas prodi & autosave).
   - `ketidakhadiran`: Tabel agregat sentral ketidakhadiran mahasiswa lintas sumber (`BAP`, `APEL`, `MANUAL`, `PRAKTIKUM`) dengan fitur verifikasi unknown presensi & self-healing.
   - `pasalPelanggaran`, `pelanggaran`: Catatan poin pelanggaran mahasiswa (hard-delete independen oleh admin & prodi, serta kolom `keterangan` mendukung teks Rich Markdown panjang hingga 50.000 karakter beserta lampiran bukti).
   - `kompensasiBayar`: Catatan pembayaran/pelunasan menit kompensasi alpa.
   - `kompensasiManual`: Penambahan/pengurangan poin kompensasi manual.

7. **Bimbingan Akademik & Konseling:**
   - `kategoriBimbingan`, `bimbingan`, `bimbinganThread`, `sesiBimbingan`, `sesiBimbinganBalasan`, `bimbinganAttachments`: Diskusi, balasan dua arah, dan lampiran berkas bimbingan dosen wali.

8. **Penilaian, Keuangan, Yudisium & Feedback:**
   - `komponenNilai`, `nilaiKomponenMahasiswa`, `nilaiPraktik`: Komponen bobot & nilai multi-metode (M1, M2, M3). `komponenNilai.metodeAgregasi` (`BOBOT`/`TERTINGGI`) menentukan cara nilai sub-komponen digabung menjadi nilai komponen.
   - `konversiNilai`, `skalaPredikatKelulusan`: Aturan skala konversi huruf mutu, indeks, & predikat kelulusan.
   - `pengajuanYudisium`: Pengajuan kelulusan mahasiswa.
   - `gelombangAdmisi`, `pendaftar`, `dokumenPendaftar`, `seleksiPendaftar`, `pembayaranAdmisi`: Modul Admisi.
   - `tagihan`, `transaksiPembayaran`, `skemaTarif`, `paymentTransactions`, `financeVerifications`, `cashFlowEntries`: Modul Keuangan, Pembayaran Online Realtime UKT/PMB, Verifikasi Keuangan, dan Laporan Aliran Kas (dengan partial unique index tagihan aktif per `mahasiswa_id, periode_id`).
   - `pengajuanCuti`: Pengajuan izin cuti akademik mahasiswa.
   - `systemFeedbacks`: Umpan balik dan evaluasi pengguna terhadap kinerja sistem (`/evaluasi-sistem`).
   - `documentSignatures`: TTE Fase 1 — tanda tangan QR signed-hash dokumen cetak (KHS, dst.). Multi-tenant; menyimpan `docHash` (SHA-256 kanonik snapshot payload), `signature` (HMAC-SHA256 dari `<kid>:<docHash>`), `kid`, `verifyUuid` unik, identitas penandatangan, `payloadSnapshot` (jsonb), dan `revokedAt`.

9. **Penetapan Pembimbing:**
   - `pembimbingMahasiswa` (`pembimbing_mahasiswa`): penetapan pembimbing per mahasiswa untuk slot `PKL`, `TA_UTAMA`, dan `TA_PENDAMPING`. Mendukung pembimbing internal (`dosenId`) maupun eksternal (`namaEksternal` + `instansiEksternal`) serta status aktif.

10. **Aktivitas MBKM (Magang & Kuliah Kerja):**
   - `jenisAktivitasMbkm` (`jenis_aktivitas_mbkm`): master jenis kegiatan (Magang, PKL, KKP, dst.) beserta `kode`, `idJenisFeeder`, `isFlagship`, `isAktif`.
   - `aktivitasMbkm` (`aktivitas_mbkm`): kegiatan MBKM — `judul`, `jenisId`, `periodeId`, `programStudiId`, tanggal mulai/selesai, `sks`, `status` (`draft`/`diajukan`/`disetujui`/`ditolak`/`selesai`), `idPddikti`, `createdById`, `disetujuiOlehId`, `disetujuiAt`.
   - `anggotaAktivitasMbkm`, `bimbinganAktivitasMbkm`, `konversiAktivitasMbkm`: peserta (`peran` ketua/anggota), dosen pembimbing (`kategori` pembimbing/pendamping), dan rekognisi SKS ke `mataKuliah` (`sksDiakui`, unik per aktivitas × MK).
   - `aktivitasMbkmStatusLog` (`aktivitas_mbkm_status_log`): jejak override status manual — `dariStatus`, `keStatus`, `alasan` (wajib), `olehUserId`, `createdAt`. Audit log otomatis tidak menyimpan alasan, sehingga riwayat ini sumber kebenarannya.
   - Tautan `bimbingan.aktivitasMbkmId` (FK `ON DELETE SET NULL`) menandai baris bimbingan kategori `MAGANG` yang dibuat otomatis dari aktivitas MBKM.

11. **Modul Tugas Akhir (TA):**
    - `tugasAkhir` (`tugas_akhir`): pendaftaran & progres TA mahasiswa — `mahasiswaId`, `dosenPembimbing1Id`, `dosenPembimbing2Id`, `judul`, `status` (`PENGAJUAN`, `DISETUJUI`, `SEMINAR_PROPOSAL`, `SEMINAR_HASIL`, `SIDANG`, `LULUS`, `REVISI`).
    - `taRubrikKategori`, `taRubrikPenilaian`: rubrik penilaian terstandarisasi untuk seminar dan sidang TA.
    - `taSidang`, `taPenilaianSidang`: penjadwalan sidang TA (penguji, tanggal, ruangan) dan input nilai rubrik sidang oleh dosen penguji/pembimbing.

12. **Kedisiplinan & Tindak Lanjut Berjenjang:**
    - `pelanggaranTindakLanjut` (`pelanggaran_tindak_lanjut`): kasus kedisiplinan dan SP mahasiswa — `mahasiswaId`, `pelanggaranId`, `tingkat` (`TEGURAN_LISAN`, `PERINGATAN_TERTULIS_1`, `PERINGATAN_TERTULIS_2`, `SK_SKORSING`, `SK_DO`), `tenggatWaktu`, `statusPenyelesaian`, rich text HTML surat tindak lanjut.
    - `pelanggaranTindakLanjutPersetujuan`: approval chain berjenjang (Dosen Pembina/Wali $\rightarrow$ Kaprodi $\rightarrow$ Wadir 3/Direktur) dengan TTE digital signature QR stamp.

13. **Pengumuman Kampus:**
    - `pengumuman` (`pengumuman`): broadcast pengumuman akademik & institusi — `judul`, `konten`, `kategori`, `lampiranUrl`, `isPinned`, `isPublished`.
    - `pengumumanRoleTargets`, `pengumumanReads`: penargetan peran penerima (mahasiswa, dosen, staf) dan pelacakan status baca per pengguna.

14. **SKPI (Surat Keterangan Pendamping Ijazah):**
    - `kategoriKegiatanSkpi` (`kategori_kegiatan_skpi`): master kategori capaian prestasi/organisasi/sertifikasi mahasiswa.
    - `skpiKegiatanMahasiswa` (`skpi_kegiatan_mahasiswa`): portofolio kegiatan mahasiswa beserta bukti sertifikat, status verifikasi prodi/kemahasiswaan, dan poin SKPI.

---

## 5. Core Business Logic Reference

### A. Standarisasi Timezone (Asia/Makassar / WITA UTC+8)
- Seluruh logika waktu dan tanggal sistem beroperasi secara standar pada zona waktu **Asia/Makassar (WITA, UTC+8)**.
- Dikelola melalui helper terpusat `apps/backend/src/utils/timezone.ts` (`getNowDateString()`, `getNowTimeString()`, `formatDateTimeInTimezone()`, `getAppTimezone()`) dan `SystemParameterService`.
- Backend memastikan tanggal dan jam tetap konsisten terhadap perbatasan pergantian hari UTC (misal UTC 23:30 = jam 07:30 WITA hari berikutnya).

### B. Kalkulasi Poin Kompensasi & Batas Harian (Cap 480 Menit)
- Ketidakhadiran (Alpa/Mangkir) dan Izin/Sakit/Terlambat dihitung dalam durasi menit.
- **Pengali (Multiplier)**: Poin dikalkulasi menggunakan nilai konfigurasional sistem (`pengaliMangkir` = 2x, `pengaliIzinSakit` = 1x).
- **Batas Maksimal Harian (Daily Cap Limit)**: Total durasi mentah akumulasi perkuliahan per mahasiswa per hari dibatasi maksimal **480 menit (8 jam)** via parameter `DURASI_HARIAN_MENIT`. Jika total mentah melebihi 480 menit, poin dihitung secara proporsional berpatokan pada batas 480 menit.
- **Sisa Kompensasi**: `sisaKompensasi` = `totalKompensasi` (Presensi + Apel + Pelanggaran + Manual) - `totalDibayar` (`kompensasiBayar`).

### C. Multi-Metode Penilaian & Envelope Aturan Konversi Nilai
- **Metode Penilaian Non-Destruktif**:
  - **M1**: Nilai Akhir Langsung.
  - **M2**: Nilai per Komponen (diturunkan dari bobot komponen).
  - **M3**: Nilai per Sub-Komponen (diturunkan dari sub-kriteria evaluasi).
- **Metode Agregasi Sub-Komponen (`komponen_nilai.metode_agregasi`)**:
  - `BOBOT` (default): nilai komponen = rata-rata berbobot sub-komponen; komponen dianggap lengkap hanya bila seluruh sub terisi dan total bobot sub = 100%.
  - `TERTINGGI`: nilai komponen = nilai sub-komponen tertinggi yang terisi; bobot diabaikan, komponen lengkap bila minimal satu sub terisi. Dapat diatur per komponen di panel **Komposisi Bobot Nilai** (`/input-nilai`) dan direkomendasikan untuk nilai remedial agar nilai baru tidak menurunkan nilai sebelumnya.
  - Sinkronisasi nilai sesi CBT remedial/susulan dapat mengaktifkan opsi ini lewat `useHighestAggregation` pada `POST /cbt/schedules/:id/sync-scores` (opt-in, default mati).
  - Nilai lama dan nilai remedial tetap tersimpan sebagai sub-komponen terpisah (non-destruktif); helper `resolveAggregationMode()` di `apps/backend/src/utils/grade-calc.ts` dipakai konsisten oleh `buildFinalScore`, `KhsService`, `YudisiumService`, dan hitung ulang pasca-sinkronisasi CBT. Migrasi `0129`.
- **Bobot Komponen/Sub 0%**:
  - `komponen_nilai.bobot` dan `sub_komponen_nilai.bobot` boleh `0..100` (schema API `yudisium` minimum 0, tanpa migrasi baru). Total bobot komponen tetap wajib tepat 100%, dan total sub wajib 100% pada mode `BOBOT`.
  - Sub ber-bobot 0 yang belum diisi **tidak** membuat komponen dianggap belum lengkap; komponen ber-bobot 0 tidak menambah nilai akhir (`buildFinalScore`). Berguna untuk komponen dokumentasi/opsional tanpa mengganggu perhitungan NA.
- **Envelope Rentang Nilai Dinamis**:
  - Validasi rentang nilai input (`0-100` atau `0.00-10.00`) mengikuti envelope aturan konversi nilai global yang dikonfigurasi pada `/khs` (`resolveNilaiEnvelope()` di `apps/backend/src/utils/grade-calc.ts`).
- **Laporan Nilai Semester (`/laporan/nilai-semester`)**:
  - Tabel matriks dapat diurutkan per kolom (No/Kelas/NIM/Nama/IPS/sebaran huruf/kolom MK) dengan siklus asc → desc → default, `aria-sort`, dan nilai kosong di akhir.
  - Tooltip kode MK menampilkan nama dosen pengampu (dari `dosen_pengajar_kelas`), dan klik kode MK membuka modal detail komponen & sub-komponen per mahasiswa (`GET /khs/laporan-nilai-semester/detail-mk`).
  - Filter **Hanya nilai yang sudah dirilis/dikunci** (default aktif, `hanyaDirilis=true`): baris dari `kelas_kuliah.is_locked = false` ditampilkan tanpa nilai, memicu warning `NILAI_BELUM_DIRILIS`, dianggap pending (status `BELUM_LENGKAP`), dan dikecualikan dari IPS/IPK/tren serta ekspor. Tanpa filter = perilaku lama.
- **Visibilitas Draft vs Final Mahasiswa (`kelasKuliah.isLocked`)**:
  - Saat diakses oleh role `mahasiswa`, endpoint rincian komponen (`KhsService.getRincianKomponen`) dan `getKhs` menyembunyikan nilai (`nilaiAngka`, `nilaiHuruf`, `nilaiIndeks`, serta nilai tiap komponen bernilai `null`, `isReleased: false`) selama kelas belum dikunci/final (`kelasKuliah.isLocked = false`).

### D. Rombel Praktikum & Rekapitulasi ke Kelas Induk
- Kelas mata kuliah praktikum dapat dipecah menjadi kelompok praktikum (`rombelPraktikum`).
- Dosen/Instruktur dapat mengisi `bapPraktikum` dan `presensiPraktikum` untuk masing-masing kelompok.
- Metode `syncPresensiPraktikumToKelas` merekapitulasi kehadiran dari seluruh rombel praktikum ke BAP & Presensi `kelasKuliah` induk, termasuk menyinkronkan status `'hadir'` (`durasiMangkir: 0`) ketika seluruh peserta hadir penuh.
- **Pendaftaran Mandiri Rombel (`/rombel/enroll/:token`) & Penanganan Redirect SSO**:
  - Mahasiswa dapat mendaftar mandiri ke kelompok praktikum melalui tautan/QR code pendaftaran terbuka (`rombelPraktikumController.enrollByToken`).
  - Halaman `RombelEnroll.tsx` mendukung deteksi sesi login aktif tanpa melewati probe `/auth/me` di `AuthContext`, menampilkan tombol *Join Rombel* langsung bagi mahasiswa yang sudah login.
  - Untuk pengguna belum login, alur autentikasi mengamankan URL redirect asal (`/rombel/enroll/:token`) melalui parameter `state` OAuth Google (`redirect:<encodedUrl>`) dan fallback `sessionStorage` (`auth-redirect.ts`), sehingga pasca-login Google SSO atau verifikasi 2FA, pengguna secara otomatis diarahkan kembali ke halaman pendaftaran rombel dengan opsi navigasi kembali ke dashboard.

### E. Multi-Role Access Control (RBAC) & Scoping
- **Single-Role Restriction**: Role `super_admin`, `mahasiswa`, `guest`, dan `calon_mahasiswa` bersifat eksklusif (tidak bisa digabung dengan role lain).
- **Multi-Role Allowed**: User staf seperti `admin`, `kaprodi`, `prodi`, `dosen`, `keuangan`, `plp`, `instruktur` dapat memiliki kombinasi beberapa role sekaligus.
- **Prodi Scoping**: Helper `canAccessAllProdi()` (`apps/backend/src/utils/role.ts`) memberikan akses lintas prodi secara global kepada role `super_admin`, `admin`, `kemahasiswaan`, `wadir1`, `wadir2`, `wadir3`, dan `direktur` (serta akun dengan flag `isGlobalScope`). Role `prodi` dan `kaprodi` tetap dibatasi akses datanya berdasarkan `programStudiId` yang ditautkan pada `user_prodi_scopes`; verifikator SKPI (`STAFF_VERIFIER_ROLES`) mencakup `super_admin`, `admin`, `prodi`, `kaprodi`, `kemahasiswaan`, dan `wadir3`.
- **Dosen Scoping (`dosen-scope.ts`)**: Method `guardMkScope`, `guardKelasScope`, dan `guardRombelScope` memastikan dosen/instruktur hanya dapat mengelola MK, kelas, dan rombel yang benar-benar mereka ampu.
- **Override Status MBKM**: `admin`/`super_admin`/`prodi`/`kaprodi` boleh memaksa status persetujuan aktivitas MBKM di luar alur normal (`OVERRIDE_ROLES`). `kemahasiswaan` sengaja dikecualikan.
- **Penetapan Pembimbing**: menu & route `/penetapan-pembimbing` tidak dibuka untuk role `dosen` murni; dosen yang juga memegang `admin`/`kaprodi`/`prodi` tetap punya akses karena `hasRole()` mengevaluasi seluruh daftar `roles`.

### F. Audit Logging Otomatis (`audit.plugin.ts`)
- Plugin audit global secara otomatis mengintersep dan mencatat setiap operasi mutasi (`POST`, `PUT`, `PATCH`, `DELETE`) ke tabel `audit_logs`.
- Mencatat `userId`, `actionType`, `tableName`, `recordId`, dan payload detail sebelum/sesudah mutasi tanpa perlu instrumentasi manual di setiap controller.

### G. Self-Healing Verifikasi Presensi Unknown & Auto-Init Presensi BAP
- Jika baris ketidakhadiran berstatus *orphan* (hilang karena inkonsistensi historis tetapi catatan sumber presensi BAP masih ada), sistem verifikasi secara otomatis merekonstruksi baris ketidakhadiran sebelum menerapkan anulir/penyesuaian durasi.
- **Auto-Init Presensi BAP (`BapService.initDefaultPresensiForBap`)**: Setiap pembuatan, pembaruan tanggal/pertemuan baru, atau penyalinan BAP otomatis menginisialisasi baris `presensi` berstatus `'hadir'` (`durasiMangkir: 0`) untuk seluruh mahasiswa aktif (non-cuti) di KRS kelas kuliah tersebut. Data historis dibackfill secara idempoten melalui migrasi `0104_backfill_empty_bap_presensi.sql`.
- **Sinkronisasi Rumus Rekap Kehadiran**: Seluruh endpoint rekapitulasi kehadiran (`/presensi/rekap-kehadiran`, `/presensi/rekap-kelas-list`, `/presensi/rekap-mahasiswa-list`, `/presensi/rekap-kehadiran-mahasiswa`) menghitung persentase kehadiran secara konsisten dengan rumus kelayakan ujian KHS: $\text{Persentase Hadir} = \text{round}\left(\frac{H + T + I + S}{\text{totalPertemuan}} \times 100\right)$, menggabungkan populasi mahasiswa KRS aktif dan catatan presensi BAP.

### H. Penanganan Tanggal (Eden Date Handling)
- **Kolom `date()` (Calendar Date, misal `tanggal`, `tanggalLahir`)**: Menggunakan Drizzle `date('col', { mode: 'string' })` dan schema Eden `t.String()`. String di-pass murni dalam format `'YYYY-MM-DD'` tanpa konversi timezone atau `new Date().toISOString()` untuk mencegah bugs selisih hari.
- **Kolom `timestamp()` (misal `createdAt`, `updatedAt`)**: Menggunakan schema Eden `t.Date()`.

### I. Layanan Email Terpadu (Google Workspace API & Resend Fallback)
- Seluruh email transaksional sistem (undangan aktivasi akun, verifikasi 2FA OTP, reset password) dikirim secara terpusat melalui fasad `MailService` (`apps/backend/src/services/mail.service.ts`).
- **Prioritas 1 (Google Workspace API / Gmail API v1)**:
  - Mengirim email langsung via REST endpoint `https://gmail.googleapis.com/gmail/v1/users/{sender}/messages/send`.
  - Menggunakan Service Account dengan Domain-Wide Delegation (DWD) JWT assertion RS256 (`GOOGLE_SERVICE_ACCOUNT_EMAIL` & `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` diteruskan ke container Docker di `docker-compose.yml` & `docker-compose.staging.yml`) dan mengimpersonasi akun resmi institusi `simak@politekniksorowako.ac.id` (`GOOGLE_WORKSPACE_SENDER`).
  - Dilengkapi *in-memory access token caching* (3600 detik) dan sanitasi otomatis tanda kutip pembungkus pada private key untuk mengeliminasi overhead penukaran token JWT berulang saat memproses ratusan email di antrean batch.
  - Membangun payload pesan RFC 2822 MIME standar secara native (`multipart/alternative`, text/plain, dan text/html dengan encoding Base64URL).
  - **Fail-Explicit saat Dikonfigurasi**: Jika Google Workspace API sudah dikonfigurasi namun pengiriman gagal, `MailService` mengembalikan error eksplisit (`provider: 'google_workspace'`) tanpa jatuh diam-diam ke Resend agar masalah DWD/kredensial tidak tertutup oleh kuota Resend yang terbatas.
- **Prioritas 2 / Fallback (Resend API)**:
  - Hanya jika kredensial Google Workspace belum terpasang sama sekali di `.env`, sistem beralih ke Resend API (`resend` v6.16.0) dengan sender terpusat `getEmailFrom()` di `apps/backend/src/utils/email.ts`.
- **Mode Uji (Test Mode)**:
  - Otomatis beroperasi dalam mode `noop` saat `NODE_ENV === 'test'` sehingga pengujian otomatis tidak memicu pengiriman email fisik ke jaringan eksternal.

### J. Tanda Tangan Elektronik (TTE) Fase 1 — QR Signed-Hash Internal
- Dokumen cetak (prioritas KHS) ditandatangani digital memakai skema hash-tertanda internal: `docHash = sha256Hex(canonicalJson(payloadSnapshot))` dan `signature = HMAC-SHA256(secretAktif, "<kid>:<docHash>")`. Seluruh logika terpusat di `apps/backend/src/services/document-signature.service.ts` + `apps/backend/src/utils/document-signing.ts`.
- **Idempoten**: penandatanganan ulang dokumen yang sama (`tenant + docType + refId`) mengembalikan signature yang sudah ada. Field volatil (mis. `requestedByUserId`) sengaja **tidak** di-hash agar QR tercetak stabil lintas pemanggil.
- **Verifikasi publik** `GET /document-signatures/verify/:uuid` (tanpa sesi, terdaftar di `PUBLIC_NO_SESSION_PATHS` di `app.ts`) me-recompute HMAC dan mengembalikan `VALID` / `REVOKED`(HTTP 410) / `TAMPERED` / `NOT_FOUND`(HTTP 404); PII pada respons publik di-mask (`maskNama`→`A***a`, `maskNim`→`***1234`).
- **Penandatangan KHS**: staff `admin/super_admin/prodi/kaprodi`; server me-resolusi signer otoritatif (Kaprodi prodi mahasiswa, fallback label pimpinan). Mahasiswa boleh mencetak KHS sendiri. Endpoint terproteksi: `POST /document-signatures/khs/:mhsId/:periodeId/sign`, `GET /document-signatures/khs/:mhsId/:periodeId`, `POST /document-signatures/:uuid/revoke`.
- **Kunci & domain**: satu kunci kampus HMAC-SHA256 ber-versi via `kid` (env `SIGN_HMAC_KEYS` JSON, `SIGN_ACTIVE_KID`, default `k1`). Domain verifikasi final `https://verify.politekniksorowako.ac.id` (env `VERIFY_BASE_URL`); QR mengarah ke `/v/:uuid`; halaman publik frontend `/verifikasi/:uuid` & `/v/:uuid`.
- **Infrastruktur domain (produksi)**: `https://verify.politekniksorowako.ac.id` sudah live dan disajikan oleh frontend produksi + proxy `/api` ke backend produksi; TLS Let's Encrypt dengan auto-renew (`certbot.timer`). `VERIFY_BASE_URL` dipin eksplisit di `.env` produksi. Route `/v/:uuid` & endpoint verifikasi publik aktif begitu produksi memuat build berisi kode TTE.
- Dirancang agar mudah diekstrak menjadi `sign-service` bersama SIMAK+ERP (pola Strangler) pada fase berikutnya. Migrasi `0079_document_signatures.sql`; dependensi `qrcode` (backend & frontend).

### K. Alur Persetujuan Aktivitas MBKM & Auto-Taut Bimbingan PKL
- Alur normal: `draft → diajukan → disetujui | ditolak → selesai`. Transisi dijaga ketat di `AktivitasMbkmService` (`ajukan`, `setujui`, `tolak`, `setSelesai`), masing-masing memeriksa status asal.
- Prasyarat `ajukan`: `periodeId` terisi, `sks > 0`, minimal satu anggota, dan minimal satu pembimbing. Karena itu form frontend mengisi **periode akademik aktif secara default**.
- Saat **disetujui**, `linkBimbing()` membuat/menaut baris `bimbingan` kategori `MAGANG` untuk tiap pasangan (pembimbing × anggota) secara **idempoten** — baris yang sudah tertaut tidak ditimpa (`aktivitas_mbkm_id IS NULL`), sehingga approve ulang tidak menggandakan. Sesi bimbingan dan kredit BKD memakai alur bimbingan yang sudah ada (`status_bkd`), sehingga logika BKD tidak diubah.
- Rekognisi SKS (`konversiAktivitasMbkm`) hanya boleh ditambah setelah aktivitas meninggalkan `draft`/`diajukan`, unik per (aktivitas × mata kuliah), dan total `sksDiakui` tidak boleh melebihi `sks` aktivitas.

### L. Override Status Persetujuan MBKM
- `POST /aktivitas-mbkm/:id/override-status` memaksa status ke salah satu dari 5 status, **di luar** alur normal, untuk koreksi data lapangan (pengajuan tersesat / persetujuan keliru).
- **Role**: `admin`, `super_admin`, `prodi`, `kaprodi` (`OVERRIDE_ROLES`) — sengaja **tanpa** `kemahasiswaan` karena ini keputusan akademik; tetap dibatasi scoping prodi lewat `loadOwned()`.
- **Alasan wajib** 10–500 karakter dan disimpan permanen di `aktivitas_mbkm_status_log`. Audit log otomatis hanya mencatat pelaku + endpoint, bukan alasan maupun status asal, sehingga tabel ini sumber kebenaran riwayat.
- Efek samping: naik ke `disetujui` tetap menjalankan `linkBimbing()` dan menstempel `disetujuiOlehId/At`; turun ke `draft`/`diajukan`/`ditolak` **memutus** `bimbingan.aktivitas_mbkm_id` (baris bimbingan, sesi, dan kredit BKD tetap tersimpan sebagai riwayat) serta membersihkan stempel persetujuan. Status tujuan sama dengan status saat ini ditolak (400).

### M. Penarikan Data PDDIKTI Neo Feeder
- Endpoint: `POST /pddikti/test-connection`, `GET /pddikti/pull/entities`, `GET /pddikti/pull/preview`, `POST /pddikti/pull/apply`, `POST /pddikti/sync`.
- Alur pull bersifat **preview → apply**: admin melihat ringkasan (`baru`/`berubah`/`sama`) dan memilih entitas sebelum data ditulis. Apply bersifat idempoten terhadap kunci `idPddikti`.
- **Write guard**: operasi tulis ke Feeder dibatasi lewat konfigurasi, sehingga penarikan data tidak serta-merta mengubah data di Feeder.
- `FEEDER_PASSWORD` disimpan **terenkripsi at-rest** (`enc:v1:` + AES-256-GCM); nilai plaintext lama tetap terbaca (fallback pass-through) agar deploy tanpa env baru tidak memutus koneksi.

### N. Enkripsi Parameter Rahasia (`SETTINGS_SECRET_KEY`)
- Helper terpusat `apps/backend/src/utils/secret-crypto.ts` (`encryptSecret`/`decryptSecret`). Kunci menerima hex 64 karakter, base64 32 byte, atau utf-8 32 karakter.
- Bila env tidak tersedia/invalid, penyimpanan **jatuh ke plaintext dengan satu warning** (fail-open) supaya deployment baru tidak rusak; sebaliknya, nilai terenkripsi tanpa kunci akan didekripsi menjadi string kosong agar kunci salah tidak terkirim ke server eksternal.
- Key env-only (`SETTINGS_SECRET_KEY`, `JWT_SECRET`, `SIGN_*`, `VERIFY_BASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `FEEDER_*`) **ditolak (400)** bila ditulis via `PUT /system/parameters/:key` (`ENV_ONLY_PARAM_KEYS` di `system-parameter.service.ts`), agar admin tidak menyangka perubahan dari UI berpengaruh.

### O. Disiplin Migrasi Database (Journal Drizzle)
- `drizzle-kit migrate` **hanya** menjalankan entri yang terdaftar di `drizzle/meta/_journal.json`. File `*.sql` yang tidak terdaftar **dilewati tanpa error**.
- Akibatnya pernah terjadi insiden produksi: tabel `aktivitas_mbkm_status_log` (migrasi `0089`) tidak pernah dibuat karena entri journal-nya lupa ditambahkan, sehingga `GET /aktivitas-mbkm` mengembalikan **500** sementara deploy terlihat sukses. Test lokal tidak menangkapnya karena `pre-test.ts` memakai `drizzle-kit push` yang menyinkronkan skema langsung dari `schema.ts` dan tidak membaca journal.
- Karena itu: setiap migrasi baru **wajib** didaftarkan di journal, dan dijaga oleh test `apps/backend/src/__tests__/drizzle-journal.test.ts` (gagal bila ada file migrasi lebih baru yang tidak terdaftar, atau entri journal tanpa file).
- Diketahui masih ada satu orphan historis: `0078_add_hadir_to_ketidakhadiran_status.sql` tidak terdaftar di journal (nomor 0078 dilewati). Efeknya tertutupi `ensure-enums.ts` yang menambahkan enum `HADIR` saat runtime.
- Semua migrasi WAJIB idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, guard constraint) karena `safe-migrate` dapat dijalankan berulang.

### P. Nilai Sikap KHS (BPA 2025 Pasal 20)
- Nilai sikap pada KHS (`A`, `B`, `C`, `D`) dikalkulasi secara scoped per semester/periode akademik berdasarkan akumulasi poin pelanggaran dan surat peringatan aktif mahasiswa pada periode tersebut sesuai Buku Pedoman Akademik (BPA) 2025 Pasal 20:
  - **Nilai A (Sangat Baik)**: Mahasiswa tidak memiliki catatan pelanggaran berstatus verifikasi pada semester berjalan (poin pelanggaran = 0).
  - **Nilai B (Baik)**: Mahasiswa memiliki catatan pelanggaran ringan/sedang dengan sanksi maksimal Teguran Lisan / surat peringatan ringan (SP 1 belum terbit).
  - **Nilai C (Cukup)**: Mahasiswa mendapatkan sanksi Peringatan Tertulis 1 (SP 1) atau Peringatan Tertulis 2 (SP 2) pada semester berjalan.
  - **Nilai D (Kurang)**: Mahasiswa dikenai sanksi berat (Skorsing atau Drop Out / D.O.) pada semester berjalan.
- Helper `hitungNilaiSikap()` di `grade-calc.ts` menerima histori pelanggaran dan tindak lanjut periode terkait. Migrasi `0099_backfill_pelanggaran_periode_id.sql` menjamin seluruh pelanggaran memiliki relasi `periode_id` eksplisit untuk filter periode yang presisi, dan impor CSV / pencatatan pelanggaran (`CsvImportService.importPelanggaran` & `PelanggaranService.create`) otomatis memastikan periode hasil resolusi tanggal tersedia di `periode_akademik` (`ensurePeriodeAkademik`) agar tanggal historis tetap valid terhadap FK `periode_id`.

### Q. Kedisiplinan & Tindak Lanjut Berjenjang (BPA 2025 Pasal 32)
- Pelanggaran kedisiplinan mahasiswa yang memerlukan tindak lanjut sanksi diproses melalui modul `PelanggaranTindakLanjutService` dengan alur persetujuan bertingkat (berjenjang) sesuai BPA Pasal 32:
  - `TEGURAN_LISAN`: Dosen Pembina / Wali $\rightarrow$ Kaprodi.
  - `PERINGATAN_TERTULIS_1` & `PERINGATAN_TERTULIS_2`: Dosen Pembina $\rightarrow$ Kaprodi $\rightarrow$ Wadir 3 (Bidang Kemahasiswaan).
  - `SK_SKORSING` & `SK_DO`: Dosen Pembina $\rightarrow$ Kaprodi $\rightarrow$ Wadir 3 $\rightarrow$ Direktur.
- Setiap persetujuan membubuhkan paraf/tanda tangan digital TTE berbasis QR hash (idempoten per entitas dokumen) dan generate surat resmi HTML format cetak.

### R. Modul Tugas Akhir (TA) & Rubrik Sidang
- Pengelolaan siklus hidup tugas akhir vokasi mulai dari pendaftaran judul, verifikasi kuota pembimbing utama/pendamping, seminar proposal, seminar hasil, hingga sidang akhir kelulusan.
- Mendukung konfigurasi komponen rubrik penilaian dinamis (`taRubrikKategori` dan `taRubrikPenilaian`) yang dinilai oleh tim dosen penguji dan dosen pembimbing saat sidang TA.

### S. Batching Impor Data Masif (KHS Legacy & Mitigasi 504 Timeout)
- Operasi pengunggahan/impor data skala besar (seperti impor nilai KHS legacy mahasiswa angkatan lama via CSV/Excel) wajib diproses dalam batch terpisah (misalnya chunk 50 mahasiswa per sub-request) dengan error handling granular per baris.
- Mengeliminasi risiko Nginx Reverse Proxy HTTP 504 Gateway Timeout pada server produksi saat memproses ribuan data nilai transkrip sekaligus.

### T. Siklus Hidup Status Undangan Pengguna (*State Machine* & Antrean Latar Belakang)
- **Standardisasi Status Undangan (`users.invitation_status`)**:
  - `belum_dikirim`: Akun baru dibuat (impor CSV, generasi akun massal, atau pembuatan manual) dan belum pernah menerima tautan undangan aktivasi.
  - `terkirim`: Email undangan dan tautan aktivasi berhasil dikirim via provider email (disertai timestamp `invitation_sent_at`).
  - `gagal`: Pengiriman email ditolak/gagal oleh provider (misal: kuota habis atau alamat email tidak valid).
  - `kedaluwarsa`: Token melebihi batas waktu (72 jam) dan belum diaktivasi oleh pengguna.
  - `teraktivasi`: Pengguna berhasil membuka tautan, menetapkan kata sandi baru, atau masuk pertama kali melalui Google SSO (disertai timestamp `invitation_accepted_at`).
- **Pemisahan Token & Status Atomik**:
  - `createInvitation(userId, email, sentByUserId)` murni menerbitkan token acak ber-hash SHA-256 pada tabel `user_invitations` berstatus `pending`.
  - Pembaruan status pengguna menjadi `terkirim` (`recordInvitationSuccess`) hanya dieksekusi setelah email terkonfirmasi sukses dikirim. Jika pengiriman gagal, status dicatat sebagai `gagal` (`recordInvitationFailure`).
- **Antrean Latar Belakang (`InvitationQueueService`)**:
  - Pengiriman undangan massal diproses secara asinkron (*chunked batching* per 5 pengguna dengan jeda 250ms) agar tidak memblokir respon HTTP server.
  - Frontend memantau status secara berkala melalui polling progress bar real-time (`/users/invitations/jobs/:jobId`).
- **Pencarian Terkoneksi & Serialisasi Schema**:
  - Modal pengiriman massal pada antarmuka `/pengguna` meneruskan parameter pencarian aktif (`search`) ke backend sehingga penargetan cohort/angkatan tertentu tidak terputus.
  - Skema response Elysia (`getAllUsersSchema` & `userResponseObject`) mengekspos properti `invitationStatus`, `invitationSentAt`, `invitationAcceptedAt`, `isGlobalScope`, dan parameter query `filterInvitationStatus` untuk menjamin integritas serialisasi data.

### U. Mode Impersonasi Pengguna (Super Admin & Admin)
- Super Admin dan Admin dapat masuk sebagai pengguna aktif (`POST /auth/impersonate/:userId`) untuk mendiagnosis kendala pengguna secara langsung tanpa mereset kata sandi pengguna tersebut.
- Dilindungi dari *nested impersonation* dan pelanggaran hierarki role (Admin tidak dapat mengimpersonasi Super Admin atau sesama Admin).
- Selama sesi impersonasi aktif, antarmuka menampilkan `ImpersonationBanner` berwarna amber dengan tombol keluar sesi (`POST /auth/stop-impersonate`, dilengkapi fallback email admin asli). Seluruh aktivitas dicatat ke `audit_logs` dengan aksi `IMPERSONATE_START` dan `IMPERSONATE_STOP`.

### V. Pembayaran Online Realtime, Verifikasi Keuangan, & Pencegahan Tagihan Ganda
- Modul keuangan mendukung pembayaran online UKT & PMB via Virtual Account / QRIS (`PaymentGatewayService`), verifikasi transaksi keuangan (`FinanceVerificationService`), serta pelaporan arus kas terpadu (`CashFlowService`, halaman `/laporan/aliran-kas`, migrasi `0100_payment_online_and_cashflow.sql`). Tombol simulasi pembayaran sandbox otomatis disembunyikan dan dinonaktifkan pada environment `production`.
- Pencegahan duplikasi dan *race condition* tagihan mahasiswa pada satu periode akademik dijaga menggunakan partial unique index `idx_unique_tagihan_aktif_mhs_periode` (`0101_unique_tagihan_mahasiswa_periode.sql`) disertai fitur pembersihan tagihan ganda dan pembatalan tagihan massal.

### W. Keterangan Pelanggaran Rich Markdown & Lampiran Bukti
- Kolom `keterangan` pada pencatatan pelanggaran (`/pelanggaran`) mendukung teks berformat Markdown panjang hingga **50.000 karakter** (`pelanggaran.schema.ts`) menggunakan komponen `RichMarkdownEditor` dengan dukungan unggah lampiran bukti hingga 25 MB.
- Ditampilkan secara terformat menggunakan `MarkdownViewer` (dan `stripMarkdown` untuk tooltip ringkas) pada tabel daftar pelanggaran, modal pratinjau/cetak Surat Peringatan (SP), serta riwayat pelanggaran mahasiswa di halaman `/bimbingan`.

### X. Modul Ujian Online CBT & Live Proctoring Engine
- **Skema & Database**:
  - Skema database CBT terisolasi di `apps/backend/src/models/cbt-schema.ts` dengan pool koneksi `cbtDb` (`apps/backend/src/utils/cbt-db.ts`) dan migrasi terpisah (`0105_cbt_online_exam_module.sql`, `0106_cbt_attempt_webcam_snapshot.sql`, dan `0107_cbt_question_scoring_mode.sql`).
  - Mengelola entitas bank soal, butir soal, opsi jawaban berbobot, wacana stimulus bersama, jadwal sesi, pengawas, peserta, pengerjaan (attempt), jawaban, dan cheat logs.
- **Generator & Parser Naskah Soal**:
  - `CbtTemplateImportService` mendukung pembuatan template naskah resmi (`.docx`, `.zip` markdown, `.csv`) dan penguraian naskah fleksibel bebas termasuk penomoran otomatis, deteksi gambar tersemat (*embedded images* base64), ekstraksi wacana stimulus bersama, topik/kelompok, dan parsing kunci jawaban.
- **Keamanan Ujian & Integritas Peserta**:
  - Antarmuka ujian mahasiswa (`/cbt/ujian/:scheduleId`) dilengkapi deteksi fullscreen, peringatan alih aplikasi (*blur/switch tab*), blok klik kanan, proteksi tombol PrintScreen, kunci otomatis jika pelanggaran melebihi batas (dibuka kembali via izin pengawas tanpa mereset jawaban), dan transmisi snapshot webcam berkala setiap 12 detik.
  - Opsi acak urutan soal dan teks pilihan jawaban dengan penomoran abjad (A–E) yang tetap berurutan alfabetis.
- **Live Proctoring & Penilaian**:
  - Ruang pengawasan langsung (`/cbt/proctor/:scheduleId`) dengan grid kamera live monitoring snapshot mahasiswa (berbasis `ImageCapture API` & fallback video), aksi pengawas serentak/individu (buka kunci, tambah waktu, pause/resume, kumpulkan paksa, ganti token, tambah peserta massal).
  - Penilaian esai berbasis rubrik penskoran dan sinkronisasi nilai langsung ke komponen/sub-komponen kelas perkuliahan SIMAK.
- **Akses Pengawas Ruang, Passcode Darurat, Sesi Susulan & Re-Grading**:
  - Penugasan pengawas ruang terpisah (`cbt_schedule_proctors`) untuk Dosen/PLP/Instruktur dengan hak pantau tanpa merusak kepemilikan sesi.
  - Akses pengawas darurat berbasis passcode (`proctorPasscode`) untuk pengambilalihan instan tanpa penugasan awal.
  - Mode pengerjaan tugas mandiri tanpa pengawasan (`PENUGASAN` / *deadline-only*).
  - Generator sesi ujian susulan/remedial otomatis dari sesi induk berdasarkan kriteria pengerjaan/kelulusan peserta.
  - Pemeliharaan ID opsi jawaban: editor mengirim `id` opsi dan backend memperbarui per ID (bukan index); klien lama tetap didukung dengan pemetaan posisi. Opsi yang dihapus tetapi pernah dipilih peserta di-soft-delete (`is_active = false`) agar `selected_option_ids` tidak menggantung, serta layanan hitung ulang nilai (*re-grading*) otomatis.
  - **Snapshot konten per attempt** (`cbt_attempts.question_snapshot_json`, migrasi `0117`): teks soal, opsi, urutan acak, bobot, topik, wacana, rubrik esai, dan kunci isian dibekukan saat peserta mulai; portal **dan layar review/nilai esai** selalu memakai snapshot sehingga edit konten tidak mengubah tampilan/jawaban peserta maupun prompt yang dinilai dosen. Edit konten (`saveExamQuestion`, reorder, bulk-delete, bulk weight/shuffle/pin) ditolak selama ada attempt `IN_PROGRESS`/`LOCKED`; `saveExamQuestion` memvalidasi kepemilikan butir+opsi dan memakai transaksi agar tidak ada partial write. Perubahan setelah paket dipakai (termasuk bobot/urutan/shuffle) dicatat ke `cbt_content_changes` serta ditampilkan sebagai banner di Live Proctor (hanya perubahan sejak sesi dimulai).
  - PIN universal `123456`/`PIN123` hanya aktif bila `CBT_ALLOW_DEMO_PIN=1` dan bukan produksi; login portal dibatasi 10 percobaan/15 menit per nomor peserta + IP.
  - **Turnstile pada login portal (opt-in)**: parameter global `CBT_LOGIN_TURNSTILE_ENABLED` (default `false`, diatur dari `/konfigurasi-parameter`) mewajibkan Cloudflare Turnstile pada `POST /cbt/portal/auth/login` untuk semua jalur (kredensial SIMAK, PIN peserta tamu, sesi SIMAK aktif). Status dibaca publik lewat `GET /cbt/portal/turnstile-status` (`enabled`, `configured`); kegagalan captcha mengembalikan `400` berkode `TURNSTILE_FAILED` dan **tidak** dihitung sebagai kegagalan kredensial pada rate limit. Google SSO tidak terpengaruh. Secret/site key memakai env `TURNSTILE_SECRET_KEY` & `VITE_TURNSTILE_SITE_KEY`.
  - Ekspor hasil ujian dalam format CSV UTF-8 BOM untuk Rekapitulasi Ringkas maupun Matriks Rincian Butir Soal Lengkap.
  - Ekspor **Excel (.xlsx)** multi-sheet dari data terstruktur yang sama (`GET /cbt/schedules/:id/export-scores?format=json` + `exportAoaToExcel` di frontend): sheet `Info`, `Rekap Nilai`, dan `Matriks Butir` (mode detailed), dengan tipe angka asli, format `0.00`, autofilter, dan lebar kolom adaptif. Tombol CSV lama digabung ke satu menu **Ekspor** (`DropdownMenu`) agar hemat ruang.
  - Pengelompokan baris sesi menjadi menu dropdown terpadu `⚙️ Opsi Sesi ▾`.
  - Dukungan duplikasi paket soal (`POST /cbt/exams/:examId/duplicate`), rincian komposisi butir soal (PG, Esai, Isian, Bobot Poin), dan penguncian tambah/impor butir jika paket soal telah terpakai di sesi ujian (`isUsed = true`).
  - Mekanisme koreksi kunci dan status penskoran bonus: `NORMAL`, `ALL_CORRECT` (bonus penuh), dan `VOID` (diabaikan dengan mengecualikan bobot soal dari pembagi `maxScore`).
  - Skoring otomatis soal isian singkat (`SHORT_ANSWER`) dengan kemiripan string (*Levenshtein distance similarity*) mengabaikan spasi dan huruf kapital, multi alternatif kunci, serta panel koreksi manual terkelompok per mahasiswa dengan filtering pencarian dan paginasi rekapitulasi nilai.
- **Rubrik Esai Rich Editor, PIN Non-SIMAK, Kartu Ujian A4, Zoom KaTeX & Tema Gelap**:
  - `RichMarkdownEditor` terintegrasi pada pembuatan/pengeditan rubrik pedoman penskoran butir esai di `CbtManagement.tsx` dengan formula KaTeX (`$f(x) = \dots$`) dan ditampilkan terformat melalui `MarkdownViewer` di `CbtGradingView.tsx`.
  - Filter pencarian dan paginasi interaktif pada daftar sesi dan daftar paket soal di `CbtManagement.tsx`.
  - Generator PIN acak 6-karakter otomatis (`POST /cbt/schedules/:scheduleId/participants/generate-pins`) dengan filter karakter mudah dibaca (menghindari `0, O, 1, I, L`) bagi peserta non-SIMAK/eksternal dan ekspor kredensial ke berkas CSV (`GET /cbt/schedules/:scheduleId/participants/export-pins`).
  - Halaman cetak kartu ujian resmi A4 mandiri di rute `/cbt/cards/:scheduleId` (`CbtParticipantCardsCetak.tsx`) dengan layout cetak 2 kolom standar A4 (`@media print`) tanpa elemen navigasi manajemen.
  - Kontrol pembesaran formula matematika KaTeX (100%–200%) dengan tombol `A-`, persentase, `A+`, dan siklus instan melalui modul utilitas `cbtMathScale.ts` yang menginjeksi tag `<style id="cbt-katex-dynamic-scale">` ke `document.head` secara dinamis dan auto-initialize di `MarkdownViewer.tsx`.
  - Fitur toggle mode terang dan gelap (*light/dark mode*) pada portal ujian peserta (`CbtPortalLogin.tsx` dan `CbtPortalExam.tsx`).
- **Kelompok Soal Berdurasi & Auto-Advance**:
  - Konfigurasi per paket di `cbt_exam_sections` (`section_key`: `passage:<id>` / `topic:<id>` / `standalone`, `durasi_menit` nullable = tanpa batas) dan state per attempt di `cbt_attempt_sections` (`PENDING`/`ACTIVE`/`COMPLETED`/`EXPIRED`), dengan `cbt_attempts.current_section_key` sebagai penanda kelompok aktif.
  - Saat `cbt_exams.sections_enabled = true`, urutan soal disusun per kelompok kontigu (`buildSectionedQuestionOrder`) dan server menolak autosave jawaban ke kelompok yang belum aktif/sudah dikunci.
  - Timer bersifat server-authoritative. `reconcileAttemptSections` melakukan auto-advance berbasis waktu absolut saat heartbeat/start, termasuk mengejar kelompok yang terlewat saat peserta offline. Sisa waktu kelompok tidak dibawa ke kelompok berikutnya.
  - `POST /cbt/portal/session/advance` untuk maju manual/ timeout; pengawas dapat menambah waktu, pause/unlock (kompensasi timer kelompok), dan melihat badge kelompok aktif di Live Proctor.
  - Snapshot attempt versi 2 menyimpan `sectionKey` per soal dan metadata section, sehingga perubahan topik/wacana tidak mengubah pembagian kelompok attempt berjalan.
  - **Opsi bebas pindah kelompok** (`cbt_exams.allow_section_navigation`, migrasi `0128`; disnapshot ke `cbt_attempts.allow_section_navigation` saat attempt dibuat): bila aktif, peserta boleh membuka kelompok mana pun (maju/kembali). Timer kelompok berjalan sejak kelompok pertama kali dibuka, **tidak berhenti** saat ditinggalkan, dan kelompok yang habis waktunya dikunci (`EXPIRED`) tanpa memindahkan paksa peserta. Tidak ada auto-advance; `POST /cbt/portal/session/advance` menerima `targetSectionKey`, dan jawaban/lampiran hanya diterima untuk kelompok berstatus `ACTIVE` yang belum lewat batas (+grace). Ujian selesai otomatis hanya saat waktu total habis atau tidak ada kelompok `ACTIVE`/`PENDING` tersisa. Default **nonaktif** = perilaku berurutan lama dipertahankan.
- **Jawaban Esai via Kamera & Lampiran Foto**:
  - Tabel `cbt_attempt_attachments` menyimpan metadata foto/scanner (maks. 3 per soal, JPG/PNG/WEBP/PDF, validasi magic bytes) dan `cbt_attempt_answers.attachments_json` menyimpan snapshot lampiran jawaban. Jawaban foto-only dihitung sebagai jawaban terisi.
  - Komponen `CbtEssayCameraCapture` mendukung kamera belakang/depan (HP), webcam (desktop), fallback file/scanner, pratinjau layar penuh, putar, serta peringatan blur/resolusi/cahaya sebelum foto digunakan.
  - Lampiran dapat disisipkan ke teks Markdown jawaban dan ditampilkan sebagai galeri ber-zoom di `CbtGradingView`. Upload divalidasi terhadap attempt, session token, perangkat, section aktif, dan kepemilikan butir soal.
  - Aset gambar soal/opsi disimpan relatif (`/storage/...`) dan folder `storage` backend dipasang sebagai volume persisten (`storage_data`/`storage_data_staging`) agar tidak hilang saat redeploy.
- **Sesi Tanpa Batas Akhir & Tutup Sesi Otomatis**:
  - `cbt_schedules.waktu_selesai` nullable. Jika kosong, sesi tidak membatasi waktu bergabung; setiap attempt tetap dibatasi `durasi_menit` ujian (plus extra time) sejak peserta mulai. Sesi berakhir saat pengawas menutupnya.
  - Menutup sesi (`status_sesi = SELESAI/DITUTUP`) memakai two-phase close: attempt aktif dikunci, peserta diberi grace period singkat untuk mengirim jawaban terakhir, lalu sisa attempt difinalisasi otomatis (`finalized_at`). Peserta tidak dapat melanjutkan setelah sesi ditutup.
  - Pengawas dapat melanjutkan peserta yang tidak sengaja submit (`SUBMITTED`) dengan mempertahankan seluruh jawaban dan sisa waktu saat submit; resume ditolak jika nilai sudah `GRADED`/disinkronkan ke KHS atau sesi sudah berakhir.
  - Admin dapat menugaskan dosen lain sebagai **pemeriksa esai** per sesi (`cbt_schedule_essay_graders`). Peran `GRADER` hanya boleh melihat rekap/review dan menilai esai; tidak boleh mengawasi ruang, mengubah sesi, atau menyinkronkan nilai.
  - Sinkronisasi nilai akademik oleh dosen/instruktur dibatasi pada kelas yang diampu (`dosen_pengajar_kelas`); daftar target sinkronisasi juga difilter. Admin tetap dapat menyinkronkan seluruh kelas.
  - Live Proctor menampilkan metadata `Waktu`, `Durasi`, `Pengawas`, dan `Kelas` (nama kelas + kode/nama mata kuliah) pada header ruang.
- **Scoping Hak Akses Dosen vs Admin**:
  - Dosen dibatasi hanya dapat mengelola paket soal dan sesi ujian yang dibuat sendiri (`owner_user_id === user.id` dan `created_by === user.id`).
  - Admin & Super Admin memiliki hak akses penuh untuk mengelola seluruh paket soal dan jadwal sesi ujian dari semua dosen/admin.
- **Kompatibilitas Perangkat & Identitas Peserta**:
  - Kapabilitas layar penuh ditentukan dari **hasil percobaan** `requestFullscreen()` (`standalone`/`entered`/`rejected`/`absent`) pada `apps/frontend/src/utils/cbt-fullscreen.ts` — bukan dari User-Agent. Aturan fullscreen hanya ditegakkan bila attempt terbukti masuk (`entered`); iPhone (`absent`) dan WKWebView/Chrome iOS (`rejected`) tidak pernah menghasilkan pelanggaran. Restore fullscreen hanya lewat gesture peserta (bukan timer), dengan grace 10 detik dan batas 1 event/60 detik.
  - iPadOS 13+ memakai User-Agent macOS secara default, sehingga iPad tidak boleh dideteksi dari UA. Klien mengirim `clientInfo.touch`/`isTouch`; server menampilkan label "iPadOS (mode desktop)" dan `blockMobile` memakai `deviceType` + info sentuh.
  - `cbt_attempts.device_info` (jsonb, migrasi `0113_cbt_attempt_device_info.sql`) menyimpan hasil parsing UA + metadata klien (`displayMode`, `fullscreenCapability`, `touch`, `screen`, `timezone`, `label`) dan ditampilkan pada Live Proctoring (badge "Tanpa Fullscreen"/"Mode aplikasi").
  - Satu aksi pindah aplikasi dihitung sekali (`TAB_SWITCH`); `blur` tanpa `hidden` pada perangkat sentuh (Control Center/notifikasi/keyboard) bukan pelanggaran. Event `EXIT_FULLSCREEN` diabaikan server untuk perangkat non-desktop yang melaporkan tanpa kapabilitas, serta dibatasi 1 event/heartbeat.
  - Perpindahan Safari ↔ mode aplikasi (PWA) pada perangkat yang sama ditangani `autoRebind` saat login (UA + IP identik, sesi lama idle > 30 detik, maksimal sekali per sesi) agar tidak memicu `DEVICE_MISMATCH`.
  - Panduan iPhone: **Guided Access** (kiosk setara) atau Tambah ke Layar Utama (PWA). `getUserMedia` di PWA standalone iOS tidak reliabel (WebKit bug 273938), sehingga PWA hanya disarankan bila kamera tidak wajib. Tangkapan layar di iOS/Android tidak dapat diblokir browser — penggantinya watermark identitas + deteksi perpindahan aplikasi.
  - Halaman CBT memakai autentikasi cookie-only melalui `cbtFetch` (`apps/frontend/src/utils/cbt-api.ts`); header `Authorization: Bearer` legacy tidak lagi dikirim. Backend memprioritaskan cookie di atas Bearer agar token lama di localStorage tidak membayangi sesi yang valid.
- **Override Acak Opsi per Butir Soal**:
  - `cbt_exam_questions.shuffle_options_override` (NULL = ikuti paket, `true` = selalu acak, `false` = tetap; migrasi `0114_cbt_exam_question_shuffle_override.sql`). Dapat diatur massal via `PUT /cbt/exams/:examId/questions/bulk-shuffle-options` dan per butir pada form edit butir soal.
  - Portal peserta memakai `resolveShuffleOptions()` (`apps/backend/src/utils/cbt-shuffle.ts`); hanya berlaku untuk `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, dan `WEIGHTED_CHOICE` (`TRUE_FALSE`, esai, dan isian singkat tidak diacak).
- **Kunci Posisi Urutan Soal per Butir**:
  - `cbt_exam_questions.order_pinned` (default `false`; migrasi `0115_cbt_exam_question_order_pinned.sql`). Dapat diatur massal via `PUT /cbt/exams/:examId/questions/bulk-order-pinned` dan per butir pada form edit.
  - `buildGroupedQuestionOrder(..., pinnedQuestionIds)` mempertahankan posisi soal yang dikunci pada slot mandiri/bucket grup asalnya. Berlaku untuk attempt baru; attempt berjalan tetap memakai urutan yang tersimpan.
- **Geser Urutan Soal Massal**:
  - `PUT /cbt/exams/:examId/questions/bulk-reorder` (`{ questionIds, targetPosition }`) memindahkan blok butir terpilih sekaligus dengan urutan relatif dipertahankan, lalu menormalkan `urutan` 1..N dalam satu transaksi. Berlaku untuk attempt baru.
- **Pengecualian Peserta per Sesi (`cbt_schedule_exclusions`)**:
  - Mengeluarkan peserta dari Live Proctor (single maupun bulk `REMOVE_PARTICIPANT`) mencatat baris di `cbt_schedule_exclusions` (migrasi `0123_cbt_schedule_exclusions.sql`) berisi `nomor_peserta`, `user_id`, `mahasiswa_id`, `email`, dan `nama_snapshot`.
  - `getStudentSessions` menyaring sesi yang dikecualikan, termasuk yang muncul lewat fallback kelas KRS — sehingga mahasiswa yang dikeluarkan dari paket B tidak lagi melihat sesi B di portal walau masih terdaftar di kelas yang sama.
  - Login portal (`autoEnrollKrsStudentIfEligible`) menolak auto-enroll untuk identitas yang dikecualikan dengan pesan eksplisit, alih-alih mendaftarkan ulang diam-diam.
  - Pengecualian dihapus otomatis ketika peserta ditambahkan kembali lewat `addParticipant` atau `addParticipantsBulk` (termasuk impor kelas KRS). Pengeluaran bersifat permanen sampai ditambahkan ulang; pengeluaran sebelum rilis ini tidak tercatat, jadi perlu dikeluarkan sekali lagi.
- **Sesi Multi-Paket Soal (Satu Ruang, Banyak Paket)**:
  - Satu sesi CBT (`cbt_schedules`) dapat memuat beberapa paket soal (mis. varian A/B antikecurangan) dengan peserta, waktu, token ruang, dan pengawas yang tetap satu. Dikelola di tabel `cbt_schedule_exams` (migrasi `0124_cbt_schedule_multi_exam.sql`, idempotent + backfill sesi lama sebagai paket `Utama`).
  - `cbt_participants.exam_id` menyimpan paket pilihan peserta (NULL = paket utama `cbt_schedules.exam_id`); `cbt_attempts.exam_id` + `exam_label_snapshot` membekukan paket saat attempt dimulai sehingga perubahan paket sesi tidak mengubah pengerjaan berjalan.
  - Resolver terpusat `apps/backend/src/utils/cbt-exam-resolve.ts` (`resolveEffectiveExamId`, `resolveEffectiveExamConfig`) dipakai portal, penilaian, dan sinkronisasi nilai: urutan paket efektif = attempt → peserta → utama; override durasi/passing grade/visibilitas/acak disimpan di `cbt_schedule_exams` (NULL = ikut paket soal).
  - Pemetaan peserta: `POST /cbt/schedules/:id/participants/assign-exam` (bulk ID) dan `.../assign-exam-by-nomor` (tempel NIM). Pemetaan terkunci bila attempt peserta `IN_PROGRESS`/`LOCKED`; paket yang masih punya peserta/attempt tidak dapat dihapus dari sesi; paket soal tidak dapat dihapus bila terdaftar di sesi mana pun.
  - Live Proctor menampilkan kolom Paket + filter paket, badge paket pada kartu kamera, serta aksi massal "Tetapkan Paket <label>" pada menu Aksi Lainnya.
  - **Sesi remedial/susulan dapat memilih paket sendiri**: `POST /cbt/schedules/:id/followup` menerima `packages` (opsional). Kosong = warisi seluruh paket sesi induk (perilaku lama). Bila diisi, paket tersebut dipakai (label/override durasi & passing grade diwarisi bila `examId` sama dengan paket induk), `cbt_schedules.exam_id` = paket pertama, konteks paket wajib sama dengan sesi induk, `nilai_max` sesi induk ikut diwarisi, dan `cbt_participants.exam_id` hasil salinan direset ke NULL bila paketnya tidak ada di sesi baru. UI modal follow-up menyediakan daftar checkbox paket dengan default mengikuti sesi induk.
- **Durasi Kecurangan & Kembali Mengerjakan**:
  - Setiap pelanggaran (`TAB_SWITCH`/`WINDOW_BLUR`/`EXIT_FULLSCREEN`) menandai `awayStartedAt`; saat peserta kembali, portal mengirim event `RETURN_TO_EXAM` (enum migrasi `0125_cbt_cheat_return_event.sql`) berisi `durationMs`, `awayStartedAt`, dan `relatedEventType`.
  - Event kembali **tidak** menambah `cheatViolationCount` dan tidak memicu lock; server menghitung ulang durasi dari `awayStartedAt`, meng-clamp ke durasi ujian, dan menandai `durationMismatch` bila selisih >30 detik dari nilai klien.
  - Modal **Log Kejadian Pelanggaran** menampilkan total waktu di luar ujian, jumlah pelanggaran, durasi terlama, dan durasi per kejadian. Klik jeda di bawah 1 detik diabaikan (grace).
  - **Waktu terblokir ikut dihitung**: `cbt_attempts.locked_at` (migrasi `0127`) diisi saat attempt terkunci (auto-lock pelanggaran, jeda pengawas, atau pause idle) dan dikosongkan saat pengawas membuka kunci. Log `PROCTOR_UNLOCK` menyimpan `lockedAt` + `lockedDurationMs`, dan ringkasan memakai gabungan interval (`apps/frontend/src/utils/cbt-cheat-summary.ts`) sehingga waktu menunggu pengawas tidak dihitung ganda dengan event `RETURN_TO_EXAM`. Jika masih terkunci, periode berjalan ikut ditampilkan.
- **Hardening Overlay iOS & Guard Server**:
  - Watchdog portal berjalan tiap 1 detik; fokus hilang saat halaman tetap `visible` (Control Center / AssistiveTouch / notifikasi) langsung mem-blur konten dan dicatat dengan `metadata.osOverlayLikely`.
  - Pelanggaran overlay baru dicatat setelah `CBT_OVERLAY_VIOLATION_SECONDS` (default 2 dtk); di bawah `CBT_OVERLAY_GRACE_SECONDS` (default 1 dtk) hanya menghasilkan `RETURN_TO_EXAM` tanpa pelanggaran. Watermark identitas dinaikkan ke 8–10% dan menyertakan timestamp.
  - Guard server **default mati** (`CBT_HEARTBEAT_GUARD_ENABLED=false`): gap heartbeat > `CBT_HEARTBEAT_MAX_GAP_SECONDS` (default 120) menaikkan `cbt_attempts.heartbeat_gap_count` + `last_heartbeat_gap_seconds` (migrasi `0126`), ditampilkan sebagai badge **Perlu ditinjau** di Live Proctor. Jawaban tetap disimpan (penandaan, bukan pemblokiran).
  - Rate limit autosave portal 240 req/menit per attempt+IP, terpisah dari limiter login; header `sec-fetch-site` lintas origin hanya di-log pada tahap ini.
  - Editor Markdown/jawaban esai memakai `spellcheck=false`, `autocorrect=off`, `autocapitalize=off`, `autocomplete=off` agar tidak mengganggu penulisan soal & jawaban.
- **Daftar Sesi Ujian Ringkas (Manajemen CBT)**:
  - Kartu sesi di `/cbt` diringkas menjadi blok waktu + nama + satu badge status + baris meta (`[kode paket] · ruangan · jumlah peserta`), dikelompokkan per tanggal dengan header `<h4>` (“Hari Ini · …”, “Besok”, “Kemarin”).
  - Filter baru **Hari Ini** memakai zona waktu `Asia/Makassar` (`Intl.DateTimeFormat('en-CA')`), default nonaktif, dengan badge jumlah sesi hari ini dan empty state adaptif.
  - Sortir baru: default **tanggal DESC + jam mulai ASC**, dapat diubah ke 4 kombinasi (tanggal baru/lama × jam awal/akhir) lewat select ber-`optgroup`. Filter/sort/group dihitung client-side dari endpoint daftar yang sudah ada.
  - Detail yang dipindah ke halaman sesi: passing grade, rilis nilai, pengacakan soal/opsi, dosen pemilik, tipe sesi (reguler/remedial/susulan/penugasan), dan jumlah peserta ditampilkan pada panel **Informasi Sesi** di Live Proctor (`getProctorRoomOverview` kini mengirim field tersebut). Daftar tidak lagi menampilkan nama seluruh pengawas/dosen.
  - Tombol per-baris **Pengawas** dihapus; baris sesi menampilkan dua baris meta statis **👮 Pengawas:** dan **📝 Pemeriksa Esai:** (truncate + `title` berisi daftar lengkap, fallback "Belum ditugaskan"). `getAllSchedules` kini mengirim `essayGraders: [{ userId, nama }]` per sesi, dan nama pemeriksa esai ikut dicocokkan pada kolom pencarian. Navigasi ke ruang pengawas tetap lewat judul sesi (GRADER diarahkan ke `/cbt/grading/:id`) dan menu **Opsi Sesi**.
- **Aksi Massal Peserta (Live Proctor)**:
  - Endpoint generik `POST /cbt/schedules/:scheduleId/proctor/bulk-action` menerima `action` (`UNLOCK`, `RESUME`, `PAUSE`, `FORCE_SUBMIT`, `EXTRA_TIME`, `RESET_DEVICE`, `RESET_ATTEMPT`, `RESUME_SUBMITTED`, `REMOVE_PARTICIPANT`), maksimal 50 ID per request, dan memproses tiap peserta secara individual (partial success).
  - Respons berisi `requested`, `succeeded`, `failed[{attemptId, participantId, nama, error}]`; ID divalidasi harus milik sesi tersebut. Aksi destruktif (`FORCE_SUBMIT`, `RESET_ATTEMPT`, `REMOVE_PARTICIPANT`) memerlukan konfirmasi UI dan `RESET_ATTEMPT` wajib alasan ≥3 karakter.
  - Live Proctor menyediakan kolom checkbox (tabel & kartu kamera), select-all terhadap peserta terfilter, bulk action bar dengan hitungan eligible per aksi, progres chunk 25 ID, serta tetap memilih peserta yang gagal agar bisa diulang. Aksi serentak lama di menu **Aksi Pengawas** tetap tersedia.
- **Alarm Pelanggaran & Tab Perlu Pengawasan (Live Proctor)**:
  - `getProctorRoomOverview` menyertakan `attempt.lastViolationAt` & `attempt.lastViolationType` hasil agregasi `cbt_cheat_logs` (hanya event pelanggaran; `RETURN_TO_EXAM`, `PROCTOR_UNLOCK`, `PROCTOR_FORCE_SUBMIT` dikecualikan), tanpa endpoint/migrasi baru.
  - Pabrik `apps/frontend/src/utils/cbt-proctor-alert.ts` menyediakan `collectViolationBaseline` + `scanViolationAlerts` (deteksi pelanggaran baru anti-alarm-palsu saat halaman dibuka, termasuk event yang terjadi saat polling dijeda) serta `assessProctorAttention` (triase severity critical/warning/attention).
  - Alarm default **mati** sampai pengawas menekan **Aktifkan Alarm** (gesture audio); beep dua nada via Web Audio maksimal 3×/10 detik, satu bunyi per batch poll. Banner pelanggaran tetap tampil tanpa suara, judul tab diberi prefiks jumlah alarm belum diakui, dan preferensi disimpan di `localStorage`.
  - Filter status Live Proctor memiliki tab **Perlu Pengawasan (n)** yang menampilkan peserta aktif berstatus kritis (terkunci / mencapai batas pelanggaran), waspada (pelanggaran / idle / heartbeat bolong), atau perhatian (dijeda). Tabel dan galeri kamera menandai peserta tersebut dengan border merah agar mudah ditemukan; tidak ada view/tab tampilan terpisah.
- **Default Proctor Sesi Baru**:
  - `DEFAULT_CBT_PROCTOR_SETTINGS` di `cbt-schema.ts`: `maxCheatViolations: 3`, `forceLightMode: true`, `autoFreezeIdleTimer: true`, `idleThresholdSeconds: 120` (selain default browser/fullscreen yang sudah ada).
  - `resolveCbtProctorSettings(saved)` menggabungkan default dengan setting tersimpan: field yang belum ada mengikuti default baru, nilai eksplisit lama tidak ditimpa. Dipakai pada `createSchedule`, `getProctorRoomOverview`, dan resolusi kebijakan portal (login/start/heartbeat).
  - Form buat/edit sesi, modal keamanan Live Proctor, dan tampilan fallback memakai angka 3/true/120; aksi **Jeda Idle** mengirim `idleThresholdSeconds: 120` (memperbaiki payload lama yang salah nama field).
- **Nilai Maksimal Sesi (`cbt_schedules.nilai_max`)**:
  - Kolom `numeric(5,2)` nullable (migrasi `0130`); `NULL` = 100. Dapat diatur saat buat/edit sesi di `/cbt/manage` (field **Nilai Maksimal Sesi / nilai_max**) dan diperbarui lewat `PUT /cbt/schedules/:id/settings`.
  - Seluruh nilai CBT dihitung sebagai `nilai_max × skor / skor_max` via helper `scaleRawScoreToNilaiMax()` (`apps/backend/src/utils/cbt-scoring.ts`), dipakai konsisten oleh overview penilaian, portal peserta (hasil akhir & submit), Live Proctor peserta, regrade, attempt review, sinkronisasi SIMAK/PMB, ekspor CSV/XLSX, dan perbandingan nilai sesi induk (remedial/susulan).
  - `passing_grade` tetap dibandingkan terhadap nilai hasil skala; form menampilkan peringatan bila passing grade > `nilai_max`.
  - Utamanya dipakai sesi remedial: mis. `nilai_max = 70` membatasi plafon nilai CBT.
  - Pengaturan `nilai_max` & **rilis nilai** dipusatkan di halaman penilaian `/cbt/grading/:id` (pemilik/admin; `GRADER` hanya baca). Mengubah `nilai_max` langsung menghitung ulang `is_passed` seluruh attempt sesi (`recalculateSchedulePassedStatus`) tanpa mengubah skor mentah; nilai KHS yang sudah tersinkron tidak berubah otomatis.
- **Rilis Nilai per Sesi (`cbt_schedules.hasil_dirilis`)**:
  - Tri-state nullable (migrasi `0131`): `NULL` = ikuti `resultVisibility` paket (perilaku lama), `true` = paksa tampil, `false` = paksa sembunyikan. Portal peserta memakai nilai efektif ini pada respons hasil/submit.
  - Portal peserta selalu menampilkan pemberitahuan bahwa nilai masih dapat berubah sampai dosen merilis nilai final, dan skala nilai mengikuti `nilai_max`.
- **Koreksi Esai Jawaban Kosong**:
  - `CbtGradingService.getPendingEssaysForGrading` memastikan setiap pasangan (attempt × soal `ESSAY`/`SHORT_ANSWER`) pada paket memiliki baris `cbt_attempt_answers` (insert idempoten `onConflictDoNothing` per batch 500). Peserta yang tidak mengisi jawaban tetap muncul di **Koreksi Esai Manual** dengan `answerText: ''`, sehingga pemeriksa dapat memberi skor 0..bobot. Tanpa relasi `cbtExamQuestions` (data legacy), perilaku lama dipertahankan.
  - Tab **Koreksi Esai** (`/cbt/grading/:id`) menyediakan toggle **Sembunyikan Soal** per butir dan **Sembunyikan Semua Soal** pada toolbar filter agar pemeriksa fokus pada jawaban & penilaian. Preferensi global disimpan di `localStorage` (`cbt_grading_hide_questions`), override per butir berlaku untuk sesi berjalan. Teks soal + tombol perbesar rumus disembunyikan; **Pedoman Penskoran tetap tampil** karena dipakai menilai. Murni frontend, tanpa perubahan API.
- **Impor Skor Esai (Excel/CSV/Tempel)**:
  - Tombol **Impor Skor** pada tab Koreksi Esai membuka `EssayScoreImportModal` dengan dua mode: **Per Nomor Soal** (`NIM, No. Soal, Skor, Feedback?`) dan **Skor Akhir Saja** (`NIM, Total Skor Esai, Feedback?`). Mendukung unggah `.xlsx/.xls/.csv`, tempel dari spreadsheet, unduh template, serta laporan error per baris.
  - Mode skor akhir mendistribusikan total skor peserta ke setiap butir esai/isian singkat secara proporsional menurut bobot maksimal butir (sisa pembulatan ke butir terakhir, total dibatasi `sum(maxBobot)`).
  - Nomor soal mengikuti `cbt_exam_questions.urutan` paket attempt (stabil meski urutan tampilan peserta diacak); `getPendingEssaysForGrading` kini mengembalikan `nomorSoal` dan `maxBobot` sesuai bobot paket.
  - `POST /cbt/schedules/:id/grading/essays/batch` (maks. 500 baris) memproses tiap baris secara individual (partial success) dan menghitung ulang attempt terdampak sekali per attempt via `CbtGradingService.recalculateAttemptScore` (dipakai juga oleh penilaian tunggal).
- **Wajib Mode Terang per Sesi (`proctor_settings.forceLightMode`)**:
  - Proctor dapat mengaktifkan **Wajib Mode Terang** dari modal keamanan Live Proctor atau form buat/edit sesi; nilai disimpan pada `cbt_schedules.proctor_settings` (jsonb, tanpa migrasi).
  - Portal peserta memakai override sementara pada `ThemeContext` (`forcedTheme`/`setForcedTheme`) sehingga tampilan dipaksa light **tanpa mengubah preferensi tema tersimpan**; setelah keluar ujian tema kembali seperti semula. Tombol ganti tema diganti pill status “Mode terang wajib” (bukan warna/ikon saja).
  - Kebijakan disiarkan real-time lewat `GET /cbt/portal/session/status` (`forceLightMode`, dipoll 3 detik) dan data awal login/start, sehingga perubahan proctor berlaku tanpa reload peserta.
- **Aplikasi Kiosk CBT (Android/iOS, BYOD — `apps/cbt-kiosk`)**:
  - Shell **Capacitor** yang memuat portal peserta remote `/cbt?kiosk=1`; web `/cbt` tetap didukung penuh dan tidak bergantung pada aplikasi.
  - Sinyal kiosk dikirim di `clientInfo` (`app: 'cbt-kiosk'`, `appVersion`, `kioskMode`, `kioskType` = `aac`/`guided_access`/`screen_pinning`/`device_owner`/`browser`, `captureDetected`) lalu disimpan di `cbt_attempts.device_info.kiosk` (jsonb, tanpa migrasi skema) dan ditampilkan pada label Live Proctor (mis. `Android 14 · Kiosk v1.2.0 (Screen Pinning)`).
  - Kebijakan: `blockMobile` mengecualikan kiosk resmi yang versinya memenuhi `CBT_KIOSK_MIN_APP_VERSION`; event `EXIT_FULLSCREEN` diabaikan untuk klien kiosk; nilai dianggap hanya sinyal pengawasan (server tetap sumber kebenaran).
  - Event integritas baru `SCREEN_CAPTURE` & `KIOSK_EXIT_ATTEMPT` (migrasi `0135_cbt_kiosk_client_signals.sql`) dicatat ke `cbt_cheat_logs` tetapi **tidak** menambah `cheat_violation_count` (BYOD tidak bisa dikunci absolut; bahan review pengawas).
  - Konfigurasi publik `GET /cbt/portal/mobile-config` (`enabled`, `minAppVersion`, `forceUpdate`, `allowedTypes`, `webAccess`) diatur parameter global `CBT_KIOSK_ENABLED`, `CBT_KIOSK_MIN_APP_VERSION`, `CBT_KIOSK_FORCE_UPDATE`; layar force-update tampil di login hanya bila `forceUpdate=true` (kill switch tanpa rilis aplikasi).
  - Util terpusat: `apps/backend/src/utils/cbt-kiosk.ts` (evaluasi/versi/label) dan `apps/frontend/src/utils/cbt-kiosk.ts` (deteksi `window.__CBT_KIOSK__`, event `cbt:screen-capture`, plugin `CbtKiosk`).

### Y. Admisi Tahapan Dinamis, Approval Pleno Berjenjang, & Biodata Terpusat (PMB)
- **Skema & Migrasi**:
  - Dikelola melalui migrasi `0108_dynamic_pmb_and_biodata.sql`, `0109_dynamic_report_grades.sql`, dan `0110_session_periode_semester.sql`.
  - Tabel `admission_sessions` terhubung langsung dengan `periode_semester` (`periode_id`) untuk penataan angkatan dan kalender akademik yang sinkron.
  - Tabel `dynamic_stages` dan `stage_submissions` mendukung alur seleksi fleksibel bertahap (administrasi berkas, ujian tulis/CBT, wawancara, hingga penetapan kelulusan).
- **Alur Persetujuan Pleno Kelulusan Berjenjang**:
  - Mendukung proses rekomendasi kelulusan dari tim penilai Program Studi hingga validasi final oleh Wakil Direktur 1 / Direktur.
  - Antarmuka seleksi dilengkapi peringatan kapasitas daya tampung dan kuota per program studi untuk mencegah over-admission.
- **Biodata Calon Mahasiswa Terpusat**:
  - Calon mahasiswa cukup mengisi satu profil biodata terpusat (identitas diri, data orang tua/wali, data kontak) yang otomatis digunakan untuk berbagai gelombang seleksi yang didaftarkan.
  - Komponen saran alamat terintegrasi dengan data resmi Kemendagri & Pos Indonesia (provinsi, kabupaten/kota, kecamatan, kelurahan, dan kode pos).
  - Komponen pencarian sekolah Kemendikbud berdasarkan NPSN dengan verifikasi format NISN 10 digit.
- **Keamanan Pendaftaran Publik**:
  - Endpoint registrasi akun calon mahasiswa (`/daftar`) dilindungi verifikasi Cloudflare Turnstile anti-bot.

### Z. Optimasi Performa CI/CD & GitHub Actions Workflow Concurrency
- **Pinning Runtime Bun (`oven-sh/setup-bun@v2`)**:
  - Menggunakan versi tetap `bun-version: '1.4.4'` pada `.github/workflows/ci.yml` untuk menghilangkan pemanggilan API dinamis ke `bun.sh/download/latest`, mencegah request timeout (5–10 menit hang) akibat throttling IP runner GitHub.
  - Durasi linting terpangkas dari 11m menjadi ~22 detik, type-checking dari 11m menjadi ~30 detik.
- **Workflow Concurrency**:
  - `ci.yml` dikonfigurasi dengan `concurrency` (`cancel-in-progress: true`) untuk membatalkan build usang saat push beruntun.
  - `deploy-staging.yml` dan `deploy-production.yml` dikonfigurasi dengan `cancel-in-progress: false` untuk menjamin proses deployment SSH ke VPS dieksekusi secara sekuensial dan aman dari race condition.
- **Docker Layer Cache**:
  - Job `docker-build-check` memanfaatkan cache GitHub Actions (`cache-from: type=gha`, `cache-to: type=gha,mode=max`).

### AA. Rate Limit Autentikasi & Pencegahan Lockout
- Util terpusat `apps/backend/src/utils/rate-limit.ts` (`RateLimiter`): mode **failure-only** (`isLimited`/`record`/`reset`) untuk kredensial, `consume` untuk endpoint aksi, `clearWhere`, dan sweeper global.
- Login hanya menambah hitungan saat kredensial gagal; login sukses (termasuk challenge 2FA) mereset bucket akun.
- Limiter global per-IP **300 request / 15 menit** dan hanya menghitung POST kredensial; `POST /auth/clear-rate-limit`, logout, dan SSO URL dikecualikan agar recovery tetap bisa dipakai saat bucket penuh.
- `GET /auth/me` dan `GET /auth/invitation/verify` memakai limiter read terpisah (120/menit/IP), bukan kuota kredensial.
- `POST /auth/clear-rate-limit` membersihkan bucket login/forgot per email **dan** bucket global per-IP (default IP pemanggil, bisa `ip` eksplisit).
- Pesan 429 memakai `retryAfter` aktual; `getClientIp` menghormati `cf-connecting-ip`.

### AB. Referensi Kelas Mahasiswa per Semester (XY + Spesialisasi) & Konsistensi Periode
- **Modul `/kelas-mahasiswa`** (admin, super_admin, prodi, kaprodi dengan scope prodi) mengelola `kelas_mahasiswa` + `kelas_mahasiswa_anggota` sebagai referensi kelas administratif per semester. Fitur: tambah/edit/hapus (nonaktif bila masih punya anggota), impor definisi (`tingkat,huruf,spesialisasi`), impor anggota (`nim,tingkat,huruf,spesialisasi`), salin antar-periode (offset tingkat, merge/replace, opsional anggota), dan daftar anggota per kelas.
- Label kanonik satu kolom: `1A` bila spesialisasi kosong, `1A · Pengelasan` bila terisi. Unik per `(periode_id, program_studi_id, tingkat, huruf, lower(btrim(spesialisasi)))` via kolom `spesialisasi_key`. Huruf boleh berulang pada spesialisasi berbeda; impor anggota menolak baris ambigu bila spesialisasi tidak diisi.
- **Laporan Nilai Semester** memakai `kelas_mahasiswa` sebagai sumber kolom Kelas (per kelompok semester MK), dengan fallback parse `kelas_kuliah.nama_kelas` lama → `XY` dan warning `KELAS_MAHASISWA_TIDAK_TERDEFINISI`. Fallback parse mengenali `1C`, `TI-3A`, `101RM1T-1C`, `A`, dan menolak `LEGACY`.
- **Resolver semester MK terpusat** `apps/backend/src/utils/semester-mk.ts`: kurikulum angkatan → kurikulum prodi (semester terkecil) → digit pertama kode MK (1–8) → `SEMESTER_MK_TIDAK_DIKETAHUI`. Filter baru `tanpaSemester=true` menampilkan kelompok tak terpetakan.
- **Periode akademik** `apps/backend/src/utils/periode-akademik.ts`: ID `YYYYT` dengan `YYYY` = tahun awal tahun akademik (Genap `20262` = `2026/2027`, bukan `2025/2026`). Ganjil mulai 1 September, Genap 1 Februari tahun berikutnya. Laporan mengirim `meta.periodeBelumDimulai` + warning `PERIODE_BELUM_DIMULAI`; impor nilai legacy mode AUTO menolak periode hasil hitung yang belum dimulai (periode harus eksplisit).
- Script audit read-only `apps/backend/src/scripts/audit-nilai-periode-masa-depan.ts` mendata KRS bernilai pada periode belum dimulai untuk diputuskan pindah/impor ulang (backup dulu).

### AC. Perangkat Kurikulum OBE Berelasi (RPS—CPMK—CPL—PL), SN-DIKTI, Versi & Approval
- **Relasi berbobot**: pivot `rps_topik_cpmk` (topik RPS → banyak CPMK, `bobot` 0–100%; total ≤100, kosong=merata) via `/rps-topik-cpmk` (guard `RPS_EDITOR_ROLES` + `guardMkScope`). `RpsService.getRps` mengembalikan `cpmkMappings`; `addTopik`/`updateTopik` menerima `cpmkItems`; `copyRps` menyalin pivot.
- **Aspek SN-DIKTI**: enum `cpl_aspek` (`sikap`, `pengetahuan`, `keterampilan_umum`, `keterampilan_khusus`) + `cpl.sumber` (`sn_dikti` untuk sikap/KU, `prodi` untuk lainnya). Referensi butir baku nasional di tabel `cpl_baku` (migrasi `0147`, seed Sikap `SEMUA` + KU `D4`/`S1`), diadopsi lewat `cpl.cpl_baku_id` via `GET /cpl/baku`; validasi hanya untuk aspek sikap/KU.
- **Pemisahan struktural vs bobot**: data struktural (`cpl`,`cpmk`,`profil_lulusan`) punya `id_pddikti/is_synced/last_sync_at`; tabel pivot/bobot TIDAK pernah menjadi entitas pull Feeder (dijaga test `pddikti-eligibility.test.ts`).
- **Peta OBE**: `GET /laporan-obe/obe-map?prodiId=&periodeId=` (resolve kurikulum aktif: `semesterMulai` periode → `isAktif` → terbaru) mengembalikan graf `RPS(topik)→CPMK→CPL→PL` dengan bobot ternormalisasi (1.0 per sumber). Halaman `/peta-obe` menampilkan 4 kolom berjenjang + drill-down + legenda 4 aspek + mode review Wadir 1.
- **Versi & approval**: `versi_kurikulum` (snapshot JSONB imutabel saat diajukan; state `draft→diajukan→disetujui|ditolak|dibatalkan`, unik satu draft/diajukan/diperiksa per kurikulum) + `versi_kurikulum_status_log` (alasan). `POST /versi-kurikulum/:id/ajukan` (Prodi/Kaprodi), `setujui`/`tolak` (Wadir 1 / admin); approve mengunci `kurikulum.isAktif/isLocked` dan membubuhkan paraf TTE QR (`doc_type='VERSI_KURIKULUM'`, best-effort bila `SIGN_HMAC_KEYS` tersedia) → `versi_kurikulum.tte_uuid`.
- **Kodifikasi otomatis**: util `utils/kode-otomatis.ts` (`nextSequenceCode`, `KODE_PREFIX`) — PL `PL-001`, CPL `CPL-001` (skip butir baku), CPMK `{MK.kode}-CPMK-001`, Sub-CPMK `{CPMK.kode}.001`; kode kosong di form/import di-generate otomatis (migrasi `0149` perluas `cpmk.kode`/`sub_cpmk.kode` 64).
- **Simpan mapping atomik**: `PUT /cpmk-cpl-mapping/cpmk/:cpmkId`, `PUT /cpl-mapping/cpl/:cplId`, `PUT /bahan-kajian-cpl-mapping/bahan-kajian/:bahanKajianId` (replace-all transaksi; bobot kosong=`null`=merata); modal mapping `Cpmk.tsx`/`Cpl.tsx`/`BahanKajian.tsx` memakai checklist + tombol **Simpan Perubahan**.
- **Relasi daftar OBE**: response schema Elysia `GET /cpmk` wajib mengikutsertakan `mataKuliah`, `subCpmk`, `cplMappings`; `GET /cpl` menyertakan `profilLulusanMappings`; `GET /bahan-kajian` menyertakan `cplMappings` (jika tidak, Elysia memangkas field relasi sehingga kolom tabel tampil `-`/`0`).
- **Refresh deterministik**: halaman OBE (`Cpmk`, `Cpl`, `BahanKajian`) memakai signal `refreshVersion` + `invalidate()` pada source `createResource` (sumber objek stabil) — mutasi CPMK/Sub-CPMK/mapping/import/Refresh selalu memicu re-fetch daftar utama dan badge hitung ikut terbarui.
- **Filter seragam**: komponen `components/obe/ProdiPeriodeFilter` (terhubung `WorkspaceContext`) di 6 halaman OBE; periode = konteks kurikulum aktif.
- **Tema terang/gelap**: semua halaman OBE (`PetaObe`, `Cpl`, `Cpmk`, `BahanKajian`, `ProfilLulusan`, `VisiMisiProdi`, `LaporanObe`, `BobotPenilaianObe`, `EvaluasiKurikulum`) memakai pasangan token light+`dark:` (`bg-white dark:bg-secondary-900`, `text-ink dark:text-white`, hairline `secondary-100/800`), bukan `slate-*`/`bg-[#1e293b]`/`text-white` tunggal.

---

## 6. API & Route Patterns

### Backend Endpoint Definition (ElysiaJS)
Endpoint backend didefinisikan secara modular di `apps/backend/src/routes/` dan dipasang pada instance Elysia di `apps/backend/src/app.ts`.

Contoh struktur Route + Controller:
```ts
// routes/mahasiswa.routes.ts
import { Elysia } from 'elysia';
import { MahasiswaController } from '../controllers/mahasiswa.controller';

export const mahasiswaRoutes = new Elysia({ prefix: '/mahasiswa' })
  .get('/', MahasiswaController.getAll)
  .post('/', MahasiswaController.create);
```

### Type-Safe Frontend API Client (Eden Treaty)
Frontend memanggil API secara type-safe melalui instance Eden pada [eden.ts](file:///home/nasrulhamid/app-projects/simakjs/apps/frontend/src/utils/eden.ts):

```ts
import { eden, unwrap } from '@/utils/eden';

// Pemanggilan endpoint type-safe dengan unwrap error handling
const data = await unwrap(eden.api.mahasiswa.get({ query: { page: 1 } }));
```

Kredensial JWT otomatis disisipkan di header `Authorization: Bearer <token>` melalui fetcher di `eden.ts`.

---

## 7. Developer Conventions & Rules for AI Agents

Setiap AI Agent yang bekerja pada repositori ini **WAJIB** mematuhi aturan berikut (sesuai `AGENTS.md`):

1. **Strict Type-Safety**:
   - Mandatory `"strict": true`.
   - Dilarang keras menggunakan tipe `any` pada kode baru (`noExplicitAny` diset `"error"` di `biome.json`). Gunakan `unknown`, `SafeAny` (`Record<string, unknown>`), atau interface spesifik.
   - Pengecualian `any` hanya diizinkan pada return type Elysia `Promise<any>` & `AuthContext<any>` dengan komentar `// biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement`.

2. **Pola Backend**:
   - Controller menggunakan static methods yang mendestrukturisasi `AuthContext`, memeriksa `getCurrentUser()`, dan dibungkus `try/catch`.
   - Service & DB layer menggunakan static methods Drizzle ORM dengan klausa `where` eksplisit (hindari unbounded queries).
   - Operasi impor CSV wajib diproses per baris (row-by-row) dengan error handling individu.

3. **Pola Frontend (SolidJS) & UI Design System**:
   - **Otoritas Desain `@DESIGN.md`**: Selalu merujuk ke `DESIGN.md` sebelum membuat/mengubah UI. Wajib mematuhi estetika Apple (SF Pro/Inter typography ladder, Action Blue interactive color `#0066cc`, pearl surfaces, pill/capsule buttons `rounded-full`, hairline dividers, scale micro-interactions `active:scale-95`).
   - Komponen mengekspor deklarasi fungsi standar sebagai `default` dibungkus `<MainLayout>`.
   - Menggunakan reaktivitas native SolidJS (`createSignal`, `createResource`, `createMemo`) bukan React hooks.
   - **Props Integrity**: Dilarang mendestrukturisasi `props` pada signature komponen SolidJS untuk menjaga tracking chain reaktivitas signal.

4. **Git & CI/CD Workflow**:
   - **Dilarang Direct Push**: Jangan pernah melakukan push langsung ke cabang `development` atau `main`.
   - **Pull Request (PR) — Staging-First**: Semua perubahan fitur/hotfix WAJIB dikirim via Pull Request menyasar cabang `development` (staging) terlebih dahulu. Merge ke `development` memicu staging deploy. Setelah verifikasi staging, promot ke produksi HANYA melalui PR lanjutan `development -> main`; `main` tidak menerima PR fitur/hotfix langsung.
   - **Sandbox Token Clean**: Selalu jalankan `env -u GITHUB_TOKEN git ...` sebelum operasi git remote.

5. **Pre-commit Verification & Testing Strategy**:
   Sebelum melakukan commit/push/PR, agen WAJIB memastikan seluruh cek berikut:
   ```bash
   # 1. Linting & Type-Safety (Cepat, < 2 detik)
   bun run lint
   cd apps/backend && bunx tsc --noEmit -p tsconfig.ci.json
   cd apps/frontend && bunx tsc --noEmit
   ```
   - **Testing Scoped**: Hindari menjalankan `bun test` blanket di root. Gunakan targeted test untuk modul terkait (e.g. `bun test apps/backend/src/tests/<modul>.test.ts` atau `bun test -t "<nama-fitur>"`).
   - **Backend DB Test**: Jika menguji integrasi DB backend secara lokal, pastikan PostgreSQL aktif lalu jalankan `cd apps/backend && bun run test`.
   - **Frontend Only**: Cukup lakukan linting dan `tsc --noEmit` frontend.
