import { t } from 'elysia';

const bobotField = t.Optional(t.Union([t.Number({ minimum: 0, maximum: 100 }), t.Null()]));

export const getRpsTopikCpmkSchema = {
  detail: { tags: ['RPS'], summary: 'Daftar pemetaan topik RPS ke CPMK' },
  query: t.Object({
    topikId: t.Optional(t.Numeric()),
    cpmkId: t.Optional(t.Numeric()),
  }),
};

export const createRpsTopikCpmkSchema = {
  detail: { tags: ['RPS'], summary: 'Tambah pemetaan topik RPS ke CPMK berbobot' },
  body: t.Object({
    rpsTopikId: t.Integer(),
    cpmkId: t.Integer(),
    bobot: bobotField,
  }),
};

export const setRpsTopikCpmkSchema = {
  detail: { tags: ['RPS'], summary: 'Ganti seluruh pemetaan CPMK untuk satu topik RPS' },
  params: t.Object({ topikId: t.Numeric() }),
  body: t.Object({
    items: t.Array(
      t.Object({
        cpmkId: t.Integer(),
        bobot: bobotField,
      }),
    ),
  }),
};

export const deleteRpsTopikCpmkSchema = {
  detail: { tags: ['RPS'], summary: 'Hapus pemetaan topik RPS ke CPMK' },
  params: t.Object({ id: t.Numeric() }),
};
