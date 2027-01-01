import { t } from 'elysia';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const khsStageSchema = t.Union([t.Literal('kaprodi'), t.Literal('wadir1'), t.Literal('override_full')]);

export const verifySignaturePostSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Verifikasi Tanda Tangan Dokumen',
    description:
      'Verifikasi publik tanda tangan dokumen via verifyUuid (tanpa autentikasi). Dilindungi Turnstile sebagai antibot.',
  },
  body: t.Object({
    uuid: t.String({ pattern: UUID_PATTERN.source, examples: ['70960e44-7a9e-4f78-9b7e-1a2b3c4d5e6f'] }),
    turnstileToken: t.Optional(t.String()),
  }),
};

export const verifyKhsSnapshotPostSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Buka Snapshot KHS Tersegel (Verifikasi Eksternal)',
    description:
      'Membuka rincian nilai KHS tersegel & data kop surat untuk verifikasi keidentikan dan unduh PDF resmi dari luar sistem menggunakan konfirmasi NIM mahasiswa.',
  },
  body: t.Object({
    uuid: t.String({ pattern: UUID_PATTERN.source }),
    nim: t.String({ minLength: 1, maxLength: 50 }),
    turnstileToken: t.Optional(t.String()),
  }),
};

export const verifySnapshotPostSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Buka Snapshot Dokumen Tersegel (Semua Jenis)',
    description:
      'Membuka rincian dokumen tersegel & data kop surat untuk verifikasi keidentikan dan unduh PDF resmi dari luar sistem. Konfirmasi identitas: NIM (KHS/SKPI/Transkrip/TL) atau NIP/NUPTK (BKD).',
  },
  body: t.Object({
    uuid: t.String({ pattern: UUID_PATTERN.source }),
    confirmValue: t.String({ minLength: 1, maxLength: 100 }),
    turnstileToken: t.Optional(t.String()),
  }),
};

export const signKhsSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Approval & Tanda Tangan KHS (2 Tahap Kaprodi → Wadir I)',
    description:
      'Menjalankan persetujuan Tahap 1 (Kaprodi), pengesahan Tahap 2 (Wakil Direktur I Bidang Akademik) dengan penerbitan QR TTE, atau override darurat Admin.',
  },
  params: t.Object({
    mhsId: t.String(),
    periodeId: t.String(),
  }),
  body: t.Optional(
    t.Object({
      stage: t.Optional(khsStageSchema),
    }),
  ),
};

export const listKhsSignStatusSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Daftar Status Approval & Tanda Tangan KHS per Periode',
    description:
      'Daftar mahasiswa beserta progres approval 2 tahap (Kaprodi → Wadir I) dan status TTE KHS. Hanya Kaprodi/Wadir I/Admin/super_admin.',
  },
  query: t.Object({
    periodeId: t.String({ minLength: 1 }),
    programStudiId: t.Optional(t.Numeric({ minimum: 1 })),
    search: t.Optional(t.String({ maxLength: 100 })),
    status: t.Optional(
      t.Union(
        [
          t.Literal('all'),
          t.Literal('unsigned'),
          t.Literal('pending_wadir1'),
          t.Literal('signed'),
          t.Literal('revoked'),
        ],
        { default: 'all' },
      ),
    ),
    page: t.Optional(t.Numeric({ default: 1, minimum: 1 })),
    limit: t.Optional(t.Numeric({ default: 20, minimum: 1, maximum: 100 })),
  }),
};

export const bulkSignKhsSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Approval & Tanda Tangan KHS Massal',
    description:
      'Memproses persetujuan Tahap 1 (Kaprodi), Tahap 2 (Wadir I), atau override darurat Admin secara massal (maks 50 per permintaan).',
  },
  body: t.Object({
    periodeId: t.String({ minLength: 1 }),
    mahasiswaIds: t.Array(t.Integer({ minimum: 1 }), { minItems: 1, maxItems: 50 }),
    stage: t.Optional(khsStageSchema),
  }),
};

export const getSignatureByRefSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Status Approval & Tanda Tangan KHS',
    description: 'Mengambil progres approval 2 tahap & tanda tangan KHS aktif (jika ada) untuk tampilan dan cetak.',
  },
  params: t.Object({
    mhsId: t.String(),
    periodeId: t.String(),
  }),
};

export const bulkRevokeSignaturesSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Cabut Tanda Tangan Massal',
    description:
      'Mencabut beberapa tanda tangan sekaligus (maks 50 per permintaan) dengan satu alasan. Proses per-baris; uuid tak dikenal masuk daftar gagal.',
  },
  body: t.Object({
    uuids: t.Array(t.String({ pattern: UUID_PATTERN.source }), { minItems: 1, maxItems: 50 }),
    reason: t.String({ minLength: 3, maxLength: 500 }),
  }),
};

export const revokeSignatureSchema = {
  detail: {
    tags: ['Dokumen'],
    summary: 'Cabut Tanda Tangan Dokumen',
    description: 'Mencabut tanda tangan dokumen sehingga status verifikasi menjadi REVOKED.',
  },
  params: t.Object({
    uuid: t.String({ pattern: UUID_PATTERN.source }),
  }),
  body: t.Object({
    reason: t.String({ minLength: 3, maxLength: 500 }),
  }),
};
