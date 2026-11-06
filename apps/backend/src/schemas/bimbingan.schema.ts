import { t } from 'elysia';

export const bimbinganThreadBody = t.Object({
  pesan: t.String({
    minLength: 1,
    maxLength: 1000,
    default: 'Halo, saya ingin berkonsultasi mengenai rencana studi saya.',
  }),
  tipe: t.Optional(t.String({ default: 'uts' })),
});

export const bimbinganUpdateBody = t.Object({
  ringkasan: t.Optional(t.String({ maxLength: 2000 })),
  isApproved: t.Optional(t.Boolean({ default: true })),
  permasalahan: t.Optional(t.String()),
  solusi: t.Optional(t.String()),
  tanggalBimbingan: t.Optional(t.String()),
  statusBkd: t.Optional(t.Boolean({ default: false })),
  kategoriId: t.Optional(t.Union([t.Integer(), t.Null()])),
});

export const getBimbinganSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Ambil Data Bimbingan & Chat Thread',
    description: 'Mengambil data bimbingan aktif beserta riwayat thread chat antara Dosen PA dan Mahasiswa.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  response: {
    200: t.Object({
      id: t.Optional(t.Integer({ default: 1 })),
      mahasiswaId: t.Optional(t.Integer({ default: 1 })),
      dosenId: t.Optional(t.Union([t.Integer(), t.Null()], { default: 1 })),
      dosenNama: t.Optional(t.Union([t.String(), t.Null()])),
      dosenPaNama: t.Optional(t.Union([t.String(), t.Null()])),
      dosenNip: t.Optional(t.Union([t.String(), t.Null()])),
      dosenGelarDepan: t.Optional(t.Union([t.String(), t.Null()])),
      dosenGelarBelakang: t.Optional(t.Union([t.String(), t.Null()])),
      dosen: t.Optional(
        t.Union([
          t.Object({
            id: t.Optional(t.Integer()),
            nama: t.Optional(t.String()),
            nip: t.Optional(t.Union([t.String(), t.Null()])),
            gelarDepan: t.Optional(t.Union([t.String(), t.Null()])),
            gelarBelakang: t.Optional(t.Union([t.String(), t.Null()])),
            namaGelar: t.Optional(t.Union([t.String(), t.Null()])),
          }),
          t.Null(),
        ]),
      ),
      periodeId: t.Optional(t.Union([t.String(), t.Null()], { default: '20261' })),
      ringkasan: t.Optional(
        t.Union([t.String(), t.Null()], {
          default: 'Siswa aktif berkonsultasi mengenai pemilihan mata kuliah pilihan.',
        }),
      ),
      isApproved: t.Optional(t.Boolean({ default: true })),
      sesi: t.Optional(
        t.Array(
          t.Object({
            id: t.Optional(t.Integer()),
            bimbinganId: t.Optional(t.Integer()),
            pertemuanKe: t.Optional(t.Integer()),
            tanggalBimbingan: t.Optional(t.String()),
            permasalahan: t.Optional(t.String()),
            solusi: t.Optional(t.String()),
            statusBkd: t.Optional(t.Boolean()),
            dosenNama: t.Optional(t.Union([t.String(), t.Null()])),
            dosenPaNama: t.Optional(t.Union([t.String(), t.Null()])),
            responsMahasiswa: t.Optional(t.Union([t.String(), t.Null()])),
            isReadByMahasiswa: t.Optional(t.Boolean()),
            readAtMahasiswa: t.Optional(t.Union([t.Date(), t.Null()])),
            isReadByDosen: t.Optional(t.Boolean()),
            readAtDosen: t.Optional(t.Union([t.Date(), t.Null()])),
            balasan: t.Optional(
              t.Array(
                t.Object({
                  id: t.Optional(t.Integer()),
                  sesiId: t.Optional(t.Integer()),
                  senderRole: t.Optional(t.String()),
                  pesan: t.Optional(t.String()),
                  isReadByMahasiswa: t.Optional(t.Boolean()),
                  readAtMahasiswa: t.Optional(t.Union([t.Date(), t.Null()])),
                  isReadByDosen: t.Optional(t.Boolean()),
                  readAtDosen: t.Optional(t.Union([t.Date(), t.Null()])),
                  createdAt: t.Optional(t.Union([t.Date(), t.Null()])),
                }),
              ),
            ),
            createdAt: t.Optional(t.Union([t.Date(), t.Null()])),
            updatedAt: t.Optional(t.Union([t.Date(), t.Null()])),
          }),
        ),
      ),
      thread: t.Optional(
        t.Array(
          t.Object({
            id: t.Optional(t.Integer({ default: 1 })),
            senderRole: t.Optional(t.String({ default: 'mahasiswa' })),
            pesan: t.Optional(t.String({ default: 'Halo, saya ingin berkonsultasi mengenai rencana studi saya.' })),
            tipe: t.Optional(t.String({ default: 'uts' })),
            createdAt: t.Optional(t.Union([t.Date(), t.Null()])),
          }),
        ),
      ),
    }),
  },
};

export const createBimbinganThreadSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Kirim Pesan Bimbingan',
    description: 'Mengirimkan pesan konsultasi baru ke thread bimbingan mahasiswa.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  body: bimbinganThreadBody,
  response: {
    201: t.Object({
      id: t.Optional(t.Integer({ default: 1 })),
      bimbinganId: t.Optional(t.Integer({ default: 1 })),
      senderRole: t.Optional(t.String({ default: 'mahasiswa' })),
      pesan: t.Optional(t.String({ default: 'Halo, saya ingin berkonsultasi mengenai rencana studi saya.' })),
      tipe: t.Optional(t.String({ default: 'uts' })),
      createdAt: t.Optional(t.Union([t.Date(), t.Null()])),
    }),
  },
};

export const updateBimbinganSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Update Ringkasan & Persetujuan Bimbingan',
    description: 'Dosen PA memperbarui ringkasan bimbingan serta memberikan persetujuan kelayakan/progres bimbingan.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  body: bimbinganUpdateBody,
  response: {
    200: t.Object({
      id: t.Optional(t.Integer({ default: 1 })),
      mahasiswaId: t.Optional(t.Integer({ default: 1 })),
      dosenId: t.Optional(t.Union([t.Integer(), t.Null()], { default: 1 })),
      dosenNama: t.Optional(t.Union([t.String(), t.Null()])),
      dosenPaNama: t.Optional(t.Union([t.String(), t.Null()])),
      dosenNip: t.Optional(t.Union([t.String(), t.Null()])),
      dosenGelarDepan: t.Optional(t.Union([t.String(), t.Null()])),
      dosenGelarBelakang: t.Optional(t.Union([t.String(), t.Null()])),
      dosen: t.Optional(
        t.Union([
          t.Object({
            id: t.Optional(t.Integer()),
            nama: t.Optional(t.String()),
            nip: t.Optional(t.Union([t.String(), t.Null()])),
            gelarDepan: t.Optional(t.Union([t.String(), t.Null()])),
            gelarBelakang: t.Optional(t.Union([t.String(), t.Null()])),
            namaGelar: t.Optional(t.Union([t.String(), t.Null()])),
          }),
          t.Null(),
        ]),
      ),
      periodeId: t.Optional(t.Union([t.String(), t.Null()], { default: '20261' })),
      ringkasan: t.Optional(
        t.Union([t.String(), t.Null()], { default: 'Mahasiswa sudah melengkapi revisi draft TA.' }),
      ),
      isApproved: t.Optional(t.Boolean({ default: true })),
      permasalahan: t.Optional(t.Union([t.String(), t.Null()])),
      solusi: t.Optional(t.Union([t.String(), t.Null()])),
      tanggalBimbingan: t.Optional(t.Union([t.String(), t.Null()])),
      statusBkd: t.Optional(t.Boolean({ default: false })),
    }),
  },
};

export const getRekapBkdSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Rekap BKD Dosen PA',
    description: 'Mengambil rekapitulasi beban kerja dosen (BKD) untuk bimbingan akademik.',
  },
};

export const getAkademikSummarySchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Ringkasan Akademik Mahasiswa',
    description: 'Mengambil ringkasan akademik mahasiswa untuk keperluan monitoring oleh Dosen PA.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
};

export const clearChatSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Hapus Riwayat Chat Bimbingan',
    description: 'Menghapus seluruh riwayat thread chat bimbingan dengan mahasiswa.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
};

export const addSesiBody = t.Object({
  pertemuanKe: t.Optional(t.Integer({ default: 1 })),
  tanggalBimbingan: t.Optional(t.String({ default: '2026-07-09' })),
  permasalahan: t.Optional(t.String()),
  solusi: t.Optional(t.String()),
  statusBkd: t.Optional(t.Boolean({ default: false })),
  kategoriId: t.Optional(t.Union([t.Integer(), t.Null()])),
  responsMahasiswa: t.Optional(t.Union([t.String(), t.Null()])),
});

export const addSesiSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Tambah Sesi Bimbingan',
    description: 'Menambahkan sesi bimbingan baru untuk mahasiswa.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  body: addSesiBody,
};

export const updateSesiSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Perbarui Sesi Bimbingan',
    description: 'Memperbarui data sesi bimbingan berdasarkan ID sesi.',
  },
  params: t.Object({
    sesiId: t.Numeric(),
  }),
  body: t.Object({
    pertemuanKe: t.Optional(t.Integer()),
    tanggalBimbingan: t.Optional(t.String()),
    permasalahan: t.Optional(t.String()),
    solusi: t.Optional(t.String()),
    statusBkd: t.Optional(t.Boolean()),
    kategoriId: t.Optional(t.Union([t.Integer(), t.Null()])),
    responsMahasiswa: t.Optional(t.Union([t.String(), t.Null()])),
  }),
};

export const deleteSesiSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Hapus Sesi Bimbingan',
    description: 'Menghapus sesi bimbingan berdasarkan ID sesi.',
  },
  params: t.Object({
    sesiId: t.Numeric(),
  }),
};

export const sesiBalasanBody = t.Object({
  pesan: t.String({ minLength: 1, maxLength: 2000 }),
});

export const getSesiBalasanSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Ambil Thread Balasan Sesi',
    description: 'Mengambil seluruh balasan percakapan pada satu sesi bimbingan dan menandainya dibaca untuk viewer.',
  },
  params: t.Object({
    sesiId: t.Numeric(),
  }),
};

export const createSesiBalasanSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Kirim Balasan Sesi Bimbingan',
    description: 'Mengirim balasan percakapan pada sesi bimbingan (mahasiswa <-> dosen PA).',
  },
  params: t.Object({
    sesiId: t.Numeric(),
  }),
  body: sesiBalasanBody,
};

export const readSesiSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Tandai Sesi Sudah Dibaca',
    description: 'Menandai balasan sesi bimbingan sebagai sudah dibaca untuk viewer terkait.',
  },
  params: t.Object({
    sesiId: t.Numeric(),
  }),
};

export const uploadAttachmentSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Unggah Lampiran Bimbingan',
    description: 'Mengunggah lampiran PDF/gambar pada bimbingan dengan batas ukuran dinamis dari parameter sistem.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
};

export const getBimbinganMonitoringSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Monitoring Progres Bimbingan Akademik',
    description: 'Admin atau Kaprodi memantau seluruh status bimbingan mahasiswa pada periode aktif.',
  },
};

export const getMonitoringLengkapSchema = {
  detail: {
    tags: ['Bimbingan'],
    summary: 'Monitoring Bimbingan Lengkap (Filter & Sorting)',
    description:
      'Memantau pelaksanaan bimbingan lengkap dengan filter periode, prodi, dosen PA, pencarian, serta sorting server-side.',
  },
  query: t.Object({
    periodeId: t.Optional(t.String({ error: 'Periode tidak valid' })),
    prodiId: t.Optional(t.String({ error: 'Prodi ID tidak valid' })),
    programStudiId: t.Optional(t.String({ error: 'Program Studi ID tidak valid' })),
    dosenPaId: t.Optional(t.String({ error: 'Dosen PA ID tidak valid' })),
    kategori: t.Optional(t.String({ error: 'Kategori tidak valid' })),
    search: t.Optional(t.String({ error: 'Pencarian tidak valid' })),
    page: t.Optional(t.String({ error: 'Page tidak valid' })),
    limit: t.Optional(t.String({ error: 'Limit tidak valid' })),
    sortBy: t.Optional(t.String({ error: 'Kolom urut tidak valid' })),
    sortOrder: t.Optional(t.String({ error: 'Arah urut tidak valid' })),
  }),
};
