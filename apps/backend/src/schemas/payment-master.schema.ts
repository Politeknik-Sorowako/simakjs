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
