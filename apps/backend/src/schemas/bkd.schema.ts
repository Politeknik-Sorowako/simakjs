import { t } from 'elysia';

export const getRekapBkdSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Rekap BKD Dosen (Mengajar, Presensi, Praktikum, Bimbingan, SKS Diampu)',
    description:
      'Mengambil rekapitulasi beban kerja dosen (BKD) per periode: agregat mengajar per kelas/mata kuliah (SKS, jumlah pertemuan, total menit), rekap presensi, rekap mengajar & presensi praktikum per rombel (instruktur rombel / pengisi BAP praktikum / distribusi kredit BAP oleh Prodi, termasuk SKS praktikum), SKS diampu unik per mata kuliah, dan riwayat bimbingan akademik.',
  },
  query: t.Object({
    dosenId: t.Optional(t.Numeric({ error: 'ID Dosen tidak valid' })),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
  }),
};

export const getBkdSignatureSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Status tanda tangan digital (TTE) BKD Dosen',
    description:
      'Mengambil status TTE BKD (Dosen Pengampu menandatangani → Kaprodi/Prodi menyetujui), termasuk identitas penanda tangan, QR verifikasi, dan deteksi perubahan data (stale).',
  },
  query: t.Object({
    dosenId: t.Optional(t.Numeric({ error: 'ID Dosen tidak valid' })),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
  }),
};

export const signBkdDosenSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Tandatangani BKD oleh Dosen Pengampu',
    description:
      'Tahap 1 TTE BKD: dosen pengampu menandatangani laporan BKD miliknya. Data berubah → perlu tanda tangan ulang.',
  },
  body: t.Object({
    dosenId: t.Optional(t.Numeric({ error: 'ID Dosen tidak valid' })),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
  }),
};

export const approveBkdKaprodiSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Setujui & terbitkan TTE BKD oleh Kaprodi/Prodi',
    description:
      'Tahap 2 TTE BKD: Kaprodi/Prodi menyetujui BKD yang telah ditandatangani dosen dan menerbitkan tanda tangan QR resmi.',
  },
  body: t.Object({
    dosenId: t.Numeric({ error: 'ID Dosen tidak valid' }),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
  }),
};

export const cancelBkdSignatureSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Batalkan / cabut tanda tangan digital (TTE) BKD',
    description:
      'Dosen pengampu dapat membatalkan tanda tangannya sendiri sebelum disetujui Prodi; Prodi/Kaprodi/Admin dapat mencabut tanda tangan maupun TTE yang sudah terbit. Alasan wajib diisi.',
  },
  body: t.Object({
    dosenId: t.Optional(t.Numeric({ error: 'ID Dosen tidak valid' })),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
    reason: t.String({ minLength: 3, maxLength: 500, error: 'Alasan pembatalan minimal 3 karakter' }),
  }),
};

export const listDistribusiBapSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Daftar distribusi kredit BAP praktikum',
    description:
      'Menampilkan rombel praktikum pada periode beserta status distribusi kredit BAP (dosen pengampu/instruktur). Hanya Prodi/Admin.',
  },
  query: t.Object({
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
  }),
};

export const setDistribusiBapSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Tetapkan distribusi kredit BAP praktikum ke dosen pengampu',
    description:
      'Prodi/Admin menetapkan kredit penuh (mode PENUH) BAP praktikum sebuah rombel kepada dosen pengampu kelas induk.',
  },
  body: t.Object({
    rombelPraktikumId: t.Numeric({ error: 'ID rombel tidak valid' }),
    periodeId: t.String({ minLength: 1, maxLength: 10, error: 'Periode akademik tidak valid' }),
    dosenPengampuId: t.Numeric({ error: 'ID dosen pengampu tidak valid' }),
    catatan: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
  }),
};

export const revokeDistribusiBapSchema = {
  detail: {
    tags: ['BKD'],
    summary: 'Cabut distribusi kredit BAP praktikum',
    description:
      'Prodi/Admin mencabut distribusi kredit BAP praktikum (mengembalikan ke atribusi default instruktur/pengisi BAP).',
  },
  params: t.Object({
    id: t.Numeric({ error: 'ID distribusi tidak valid' }),
  }),
};
