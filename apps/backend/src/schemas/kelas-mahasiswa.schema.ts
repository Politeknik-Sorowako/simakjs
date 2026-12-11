import { t } from 'elysia';

const definisiItem = t.Object({
  tingkat: t.Union([t.Numeric(), t.String()]),
  huruf: t.String({ minLength: 1, maxLength: 1 }),
  spesialisasi: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
});

const anggotaItem = t.Object({
  nim: t.String({ minLength: 1, maxLength: 30 }),
  tingkat: t.Union([t.Numeric(), t.String()]),
  huruf: t.String({ minLength: 1, maxLength: 1 }),
  spesialisasi: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
});

export const getKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Daftar kelas mahasiswa per periode & prodi' },
  query: t.Object({
    periodeId: t.String({ minLength: 5, maxLength: 5 }),
    programStudiId: t.Numeric(),
    search: t.Optional(t.String()),
    includeInactive: t.Optional(t.Union([t.Boolean(), t.String()])),
  }),
};

export const getAnggotaKelasSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Daftar anggota kelas mahasiswa' },
  params: t.Object({ id: t.Numeric() }),
};

export const createKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Buat kelas mahasiswa' },
  body: t.Object({
    periodeId: t.String({ minLength: 5, maxLength: 5 }),
    programStudiId: t.Numeric(),
    tingkat: t.Union([t.Numeric(), t.String()]),
    huruf: t.String({ minLength: 1, maxLength: 1 }),
    spesialisasi: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
  }),
};

export const updateKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Perbarui kelas mahasiswa' },
  params: t.Object({ id: t.Numeric() }),
  body: t.Object({
    tingkat: t.Optional(t.Union([t.Numeric(), t.String()])),
    huruf: t.Optional(t.String({ minLength: 1, maxLength: 1 })),
    spesialisasi: t.Optional(t.Union([t.String({ maxLength: 100 }), t.Null()])),
    isActive: t.Optional(t.Boolean()),
  }),
};

export const deleteKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Hapus/nonaktifkan kelas mahasiswa' },
  params: t.Object({ id: t.Numeric() }),
};

export const importDefinisiKelasSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Impor definisi kelas (tingkat, huruf, spesialisasi)' },
  body: t.Object({
    periodeId: t.String({ minLength: 5, maxLength: 5 }),
    programStudiId: t.Numeric(),
    items: t.Array(definisiItem),
  }),
};

export const importAnggotaKelasSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Impor anggota kelas (NIM → kelas)' },
  body: t.Object({
    periodeId: t.String({ minLength: 5, maxLength: 5 }),
    programStudiId: t.Numeric(),
    items: t.Array(anggotaItem),
  }),
};

export const copyKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Salin kelas & anggota dari periode lain' },
  body: t.Object({
    sourcePeriodeId: t.String({ minLength: 5, maxLength: 5 }),
    targetPeriodeId: t.String({ minLength: 5, maxLength: 5 }),
    programStudiId: t.Numeric(),
    tingkatOffset: t.Optional(t.Numeric()),
    includeAnggota: t.Optional(t.Boolean()),
    mode: t.Optional(t.Union([t.Literal('merge'), t.Literal('replace')])),
  }),
};

export const removeAnggotaKelasSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Keluarkan mahasiswa dari kelas pada periode' },
  query: t.Object({ periodeId: t.String({ minLength: 5, maxLength: 5 }), mahasiswaId: t.Numeric() }),
};

export const templateKelasMahasiswaSchema = {
  detail: { tags: ['Kelas Mahasiswa'], summary: 'Unduh template CSV kelas mahasiswa' },
};
