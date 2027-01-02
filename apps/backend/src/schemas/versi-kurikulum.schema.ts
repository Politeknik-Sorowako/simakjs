import { t } from 'elysia';

export const getVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Daftar versi kurikulum OBE' },
  query: t.Object({
    kurikulumId: t.Optional(t.Numeric()),
    prodiId: t.Optional(t.Numeric()),
  }),
};

export const getVersiKurikulumByIdSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Detail versi kurikulum beserta log status' },
  params: t.Object({ id: t.Numeric() }),
};

export const createVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Buat draft versi kurikulum baru' },
  body: t.Object({
    kurikulumId: t.Integer(),
    nomor: t.Optional(t.String({ maxLength: 100 })),
    catatanPengajuan: t.Optional(t.String()),
  }),
};

export const ajukanVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Ajukan versi (bekukan snapshot rantai OBE)' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({ catatan: t.Optional(t.String()) }),
};

export const setujuiVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Setujui versi (Wadir 1)' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Optional(t.Object({ catatan: t.Optional(t.String()) })),
};

export const tolakVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Tolak versi (Wadir 1)' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({ alasan: t.String({ minLength: 5 }) }),
};

export const batalkanVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Batalkan draft/versi diajukan' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Optional(t.Object({ alasan: t.Optional(t.String()) })),
};

export const compareVersiKurikulumSchema = {
  detail: { tags: ['Versi Kurikulum'], summary: 'Bandingkan dua versi kurikulum' },
  query: t.Object({ idA: t.Numeric(), idB: t.Numeric() }),
};
