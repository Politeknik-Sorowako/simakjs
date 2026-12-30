import { t } from 'elysia';

export const dosenPengajarBody = t.Object({
  dosenId: t.Integer({ default: 1 }),
  kelasKuliahId: t.Integer({ default: 1 }),
  sksBebanMengajar: t.Optional(t.Integer({ minimum: 0, maximum: 24 })),
  idPddikti: t.Optional(t.String()),
});

export const updateDosenPengajarBody = t.Partial(
  t.Object({
    dosenId: t.Integer(),
    kelasKuliahId: t.Integer(),
    sksBebanMengajar: t.Integer(),
    idPddikti: t.String(),
  }),
);

export const getDosenPengajarSchema = {
  detail: {
    tags: ['Dosen Pengajar Kelas'],
    summary: 'Daftar Plotting Dosen Pengajar',
    description: 'Mengambil data plotting dosen ke kelas kuliah.',
  },
  query: t.Object({
    page: t.Optional(t.Numeric({ default: 1 })),
    limit: t.Optional(t.Numeric({ default: 10 })),
    kelasKuliahId: t.Optional(t.Numeric()),
    dosenId: t.Optional(t.Numeric()),
    periodeId: t.Optional(t.String()),
    currentOnly: t.Optional(t.Boolean({ default: false })),
  }),
  response: {
    200: t.Object({
      data: t.Array(
        t.Object({
          id: t.Integer(),
          dosenId: t.Integer(),
          kelasKuliahId: t.Integer(),
          sksBebanMengajar: t.Union([t.Integer(), t.Null()]),
          idPddikti: t.Union([t.String(), t.Null()]),
          createdAt: t.Union([t.Date(), t.Null()], { default: null }),
          updatedAt: t.Union([t.Date(), t.Null()], { default: null }),
          dosen: t.Union([
            t.Object({
              id: t.Integer(),
              nip: t.String(),
              nama: t.String(),
              email: t.String(),
            }),
            t.Null(),
          ]),
          kelasKuliah: t.Union([
            t.Object({
              id: t.Integer(),
              namaKelas: t.String(),
              periodeId: t.String(),
              mataKuliah: t.Optional(
                t.Union([
                  t.Object({
                    id: t.Integer(),
                    kode: t.String(),
                    nama: t.String(),
                    sksTotal: t.Integer(),
                  }),
                  t.Null(),
                ]),
              ),
            }),
            t.Null(),
          ]),
        }),
      ),
      meta: t.Object({
        total: t.Integer(),
        page: t.Integer(),
        limit: t.Integer(),
        totalPages: t.Integer(),
      }),
    }),
  },
};

export const createDosenPengajarSchema = {
  detail: {
    tags: ['Dosen Pengajar Kelas'],
    summary: 'Plot Dosen ke Kelas',
    description: 'Menambahkan mapping dosen pengajar ke suatu kelas.',
  },
  body: dosenPengajarBody,
  response: {
    201: t.Object({
      id: t.Integer(),
      dosenId: t.Integer(),
      kelasKuliahId: t.Integer(),
      sksBebanMengajar: t.Union([t.Integer(), t.Null()]),
      idPddikti: t.Union([t.String(), t.Null()]),
      createdAt: t.Union([t.Date(), t.Null()], { default: null }),
      updatedAt: t.Union([t.Date(), t.Null()], { default: null }),
    }),
    400: t.Object({
      error: t.String(),
    }),
    401: t.Object({
      error: t.String(),
    }),
    403: t.Object({
      error: t.String(),
    }),
    404: t.Object({
      error: t.String(),
    }),
  },
};

export const deleteDosenPengajarSchema = {
  detail: {
    tags: ['Dosen Pengajar Kelas'],
    summary: 'Hapus Plotting Dosen',
    description: 'Menghapus mapping dosen pengajar dari suatu kelas.',
  },
  params: t.Object({
    id: t.Numeric(),
  }),
  response: {
    200: t.Object({
      message: t.String(),
    }),
    400: t.Object({
      error: t.String(),
    }),
    401: t.Object({
      error: t.String(),
    }),
    403: t.Object({
      error: t.String(),
    }),
    404: t.Object({
      error: t.String(),
    }),
  },
};

export const getMyTeachingCoursesSchema = {
  detail: {
    tags: ['Dosen Pengajar Kelas'],
    summary: 'Portofolio Mata Kuliah Diampu & Katalog Referensi RPS Lintas Prodi/Periode',
    description:
      'Mengambil daftar mata kuliah yang diampu dosen/instruktur (baik pengajar teori maupun instruktur rombel praktikum) lintas prodi & lintas periode semester, lengkap dengan ringkasan RPS, topik materi, dan jumlah BAP. Mendukung scope=catalog untuk eksplorasi RPS kampus dalam mode baca-saja.',
  },
  query: t.Object({
    scope: t.Optional(t.Union([t.Literal('mine'), t.Literal('catalog')])),
    periodeId: t.Optional(t.String()),
    programStudiId: t.Optional(t.Numeric()),
    search: t.Optional(t.String()),
    rpsFilter: t.Optional(t.Union([t.Literal('all'), t.Literal('ready'), t.Literal('empty')])),
    dosenId: t.Optional(t.Numeric()),
  }),
  response: {
    200: t.Object({
      summary: t.Object({
        totalMyCourses: t.Integer(),
        uniqueProdiCount: t.Integer(),
        uniquePeriodeCount: t.Integer(),
        myRpsReadyCount: t.Integer(),
      }),
      facets: t.Object({
        periodes: t.Array(
          t.Object({
            id: t.String(),
            nama: t.String(),
            aktif: t.Boolean(),
          }),
        ),
        prodis: t.Array(
          t.Object({
            id: t.Integer(),
            kode: t.String(),
            nama: t.String(),
            jenjang: t.String(),
          }),
        ),
      }),
      items: t.Array(
        t.Object({
          key: t.String(),
          mataKuliahId: t.Integer(),
          periodeId: t.String(),
          isTeaching: t.Boolean(),
          canEditRps: t.Boolean(),
          isCrossProdi: t.Boolean(),
          mataKuliah: t.Object({
            id: t.Integer(),
            kode: t.String(),
            nama: t.String(),
            sksTotal: t.Integer(),
            sksTatapMuka: t.Union([t.Integer(), t.Null()]),
            sksPraktek: t.Union([t.Integer(), t.Null()]),
          }),
          programStudi: t.Union([
            t.Object({
              id: t.Integer(),
              kode: t.String(),
              nama: t.String(),
              jenjang: t.String(),
            }),
            t.Null(),
          ]),
          periode: t.Union([
            t.Object({
              id: t.String(),
              nama: t.String(),
              aktif: t.Boolean(),
            }),
            t.Null(),
          ]),
          pengampuNames: t.Array(t.String()),
          kelasList: t.Array(
            t.Object({
              kelasKuliahId: t.Integer(),
              namaKelas: t.String(),
              peran: t.Union([
                t.Literal('pengajar'),
                t.Literal('instruktur_praktikum'),
                t.Literal('pengajar_dan_instruktur'),
                t.Literal('referensi'),
              ]),
              sksBebanMengajar: t.Union([t.Integer(), t.Null()]),
              bapCount: t.Integer(),
            }),
          ),
          rpsSummary: t.Object({
            rpsId: t.Union([t.Integer(), t.Null()]),
            deskripsi: t.Union([t.String(), t.Null()]),
            topikCount: t.Integer(),
            evaluasiCount: t.Integer(),
            previewTopik: t.Array(t.String()),
          }),
        }),
      ),
    }),
    401: t.Object({ error: t.String() }),
    403: t.Object({ error: t.String() }),
    500: t.Object({ error: t.String() }),
  },
};
