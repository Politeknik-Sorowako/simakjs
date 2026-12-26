import { t } from 'elysia';

const kategoriSchema = t.Union([t.Literal('ukt'), t.Literal('pmb_pendaftaran'), t.Literal('pmb_daftar_ulang')]);

const refTypeSchema = t.Union([
  t.Literal('tagihan'),
  t.Literal('application'),
  t.Literal('mahasiswa'),
  t.Literal('none'),
]);

const kelompokSchema = t.Union([t.Literal('ukt'), t.Literal('pmb'), t.Literal('lainnya')]);

export const getRekeningSchema = {
  detail: { tags: ['Keuangan'], summary: 'Daftar rekening pembayaran UKT/PMB' },
  query: t.Optional(
    t.Object({
      kategori: t.Optional(kategoriSchema),
    }),
  ),
};

export const createRekeningSchema = {
  detail: { tags: ['Keuangan'], summary: 'Tambah rekening pembayaran UKT/PMB' },
  body: t.Object({
    kategori: kategoriSchema,
    namaRekening: t.String({ minLength: 1, maxLength: 150 }),
    nomorRekening: t.String({ minLength: 1, maxLength: 50 }),
    bank: t.String({ minLength: 1, maxLength: 100 }),
    merchantId: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
    vaPrefix: t.Optional(t.Union([t.String({ maxLength: 30 }), t.Null()])),
    providerId: t.Optional(t.Union([t.Number(), t.Null()])),
    isActive: t.Optional(t.Boolean()),
  }),
};

export const updateRekeningSchema = {
  detail: { tags: ['Keuangan'], summary: 'Perbarui rekening pembayaran UKT/PMB' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    kategori: t.Optional(kategoriSchema),
    namaRekening: t.Optional(t.String({ minLength: 1, maxLength: 150 })),
    nomorRekening: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
    bank: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
    merchantId: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
    vaPrefix: t.Optional(t.Union([t.String({ maxLength: 30 }), t.Null()])),
    providerId: t.Optional(t.Union([t.Number(), t.Null()])),
    isActive: t.Optional(t.Boolean()),
  }),
};

export const deleteRekeningSchema = {
  detail: { tags: ['Keuangan'], summary: 'Hapus rekening pembayaran UKT/PMB' },
  params: t.Object({ id: t.Numeric() }),
};

export const importStatementSchema = {
  detail: { tags: ['Keuangan'], summary: 'Impor mutasi/statement bank CSV' },
  body: t.Object({
    rekeningId: t.Number(),
    fileName: t.Optional(t.String({ maxLength: 255 })),
    content: t.String({ minLength: 1, maxLength: 5_000_000 }),
  }),
};

export const getStatementImportsSchema = {
  detail: { tags: ['Keuangan'], summary: 'Riwayat impor mutasi bank' },
  query: t.Optional(
    t.Object({
      rekeningId: t.Optional(t.Numeric()),
    }),
  ),
};

export const getJenisTransaksiSchema = {
  detail: { tags: ['Keuangan'], summary: 'Daftar jenis transaksi (master kategori)' },
};

export const createJenisTransaksiSchema = {
  detail: { tags: ['Keuangan'], summary: 'Tambah jenis transaksi' },
  body: t.Object({
    kode: t.String({ minLength: 2, maxLength: 30 }),
    nama: t.String({ minLength: 1, maxLength: 100 }),
    refType: t.Optional(refTypeSchema),
    kelompok: t.Optional(kelompokSchema),
    isActive: t.Optional(t.Boolean()),
  }),
};

export const updateJenisTransaksiSchema = {
  detail: { tags: ['Keuangan'], summary: 'Perbarui jenis transaksi' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    kode: t.Optional(t.String({ minLength: 2, maxLength: 30 })),
    nama: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
    refType: t.Optional(refTypeSchema),
    kelompok: t.Optional(kelompokSchema),
    isActive: t.Optional(t.Boolean()),
  }),
};

export const deleteJenisTransaksiSchema = {
  detail: { tags: ['Keuangan'], summary: 'Hapus jenis transaksi' },
  params: t.Object({ id: t.Numeric() }),
};

export const getVaAllocationsSchema = {
  detail: { tags: ['Keuangan'], summary: 'Daftar alokasi Virtual Account statis' },
  query: t.Optional(
    t.Object({
      search: t.Optional(t.String()),
      status: t.Optional(t.Union([t.Literal('active'), t.Literal('released'), t.Literal('all')])),
      kategori: t.Optional(t.Union([kategoriSchema, t.Literal('all')])),
    }),
  ),
};

export const createVaAllocationSchema = {
  detail: { tags: ['Keuangan'], summary: 'Tambah alokasi Virtual Account statis' },
  body: t.Object({
    vaNumber: t.String({ minLength: 6, maxLength: 64 }),
    nim: t.Optional(t.Union([t.String({ maxLength: 50 }), t.Null()])),
    noPendaftar: t.Optional(t.Union([t.String({ maxLength: 30 }), t.Null()])),
    kategori: t.Optional(t.Union([kategoriSchema, t.Null()])),
    rekeningId: t.Optional(t.Union([t.Number(), t.Null()])),
  }),
};

export const importVaAllocationSchema = {
  detail: { tags: ['Keuangan'], summary: 'Impor massal mapping VA ↔ NIM/NoPendaftar' },
  body: t.Object({
    content: t.String({ minLength: 1, maxLength: 5_000_000 }),
    fileName: t.Optional(t.String({ maxLength: 255 })),
    rekeningId: t.Optional(t.Union([t.Number(), t.Null()])),
    kategori: t.Optional(t.Union([kategoriSchema, t.Null()])),
  }),
};

export const releaseVaAllocationSchema = {
  detail: { tags: ['Keuangan'], summary: 'Rilis (nonaktifkan) alokasi Virtual Account' },
  params: t.Object({ id: t.Numeric() }),
};

export const getReconciliationSchema = {
  detail: { tags: ['Keuangan'], summary: 'Daftar rekonsiliasi harian per rekening' },
  query: t.Optional(
    t.Object({
      tanggal: t.Optional(t.String()),
      rekeningId: t.Optional(t.Numeric()),
      status: t.Optional(
        t.Union([t.Literal('matched'), t.Literal('unmatched'), t.Literal('mismatch'), t.Literal('all')]),
      ),
    }),
  ),
};

export const runReconciliationSchema = {
  detail: { tags: ['Keuangan'], summary: 'Jalankan rekonsiliasi harian per rekening' },
  body: t.Optional(
    t.Object({
      tanggal: t.Optional(t.String()),
      rekeningId: t.Optional(t.Union([t.Number(), t.Null()])),
    }),
  ),
};

export const getReconciliationUnmatchedQueueSchema = {
  detail: { tags: ['Keuangan'], summary: 'Antrean transaksi belum cocok/mismatch' },
};

export const matchReconciliationRowSchema = {
  detail: { tags: ['Keuangan'], summary: 'Cocokkan manual baris mutasi ke order pembayaran' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Optional(
    t.Object({
      orderId: t.Optional(t.Union([t.String({ maxLength: 60 }), t.Null()])),
    }),
  ),
};

export const unmatchReconciliationRowSchema = {
  detail: { tags: ['Keuangan'], summary: 'Cabut kecocokan baris mutasi (unmatch)' },
  params: t.Object({ id: t.Numeric() }),
};
