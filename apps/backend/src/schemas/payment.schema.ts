import { t } from 'elysia';

export const createPaymentOrderSchema = {
  body: t.Object({
    kategori: t.Union([t.Literal('ukt'), t.Literal('pmb_pendaftaran'), t.Literal('pmb_daftar_ulang')]),
    nominal: t.Number({ minimum: 1000 }),
    metodePembayaran: t.Union([t.Literal('qris'), t.Literal('va'), t.Literal('transfer_manual'), t.Literal('kasir')]),
    channelKode: t.Optional(t.String()),
    tagihanId: t.Optional(t.Number()),
    terminKe: t.Optional(t.Number()),
    applicationId: t.Optional(t.Number()),
    catatanPembayar: t.Optional(t.String()),
    buktiBayarUrl: t.Optional(t.String()),
  }),
};

export const manualProofSchema = {
  body: t.Object({
    buktiBayarUrl: t.String({ minLength: 5 }),
    catatan: t.Optional(t.String()),
  }),
};

export const verificationActionSchema = {
  body: t.Object({
    catatan: t.Optional(t.String()),
    alasan: t.Optional(t.String()),
  }),
};
