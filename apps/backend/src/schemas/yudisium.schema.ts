import { t } from 'elysia';

export const pengajuanYudisiumBody = t.Object({
  judulTa: t.String({ minLength: 5, maxLength: 500, default: 'Rancang Bangun Sistem Informasi Vokasi' }),
  skorToefl: t.Integer({ minimum: 0, maximum: 677, default: 450 }),
  bebasPerpustakaan: t.Boolean({ default: false }),
  bebasLab: t.Boolean({ default: false }),
  buktiPembayaranWisuda: t.Boolean({ default: false }),
});

export const updateYudisiumStatusBody = t.Object({
  status: t.Union([t.Literal('diajukan'), t.Literal('diverifikasi'), t.Literal('disetujui'), t.Literal('ditolak')]),
  catatan: t.Optional(t.String({ maxLength: 1000 })),
});

export const saveKomponenBody = t.Object({
  kelasKuliahId: t.Integer(),
  komponenList: t.Array(
    t.Object({
      id: t.Optional(t.Integer()),
      nama: t.String({ minLength: 1, maxLength: 100 }),
      bobot: t.Integer({ minimum: 0, maximum: 100 }),
      metodeAgregasi: t.Optional(t.Union([t.Literal('BOBOT'), t.Literal('TERTINGGI')])),
    }),
  ),
});

export const saveNilaiMahasiswaBody = t.Object({
  kelasKuliahId: t.Integer(),
  nilaiList: t.Array(
    t.Object({
      krsId: t.Integer(),
      nilaiKomponenList: t.Array(
        t.Object({
          komponenNilaiId: t.Integer(),
          nilai: t.Number({ minimum: 0, maximum: 100 }),
        }),
      ),
    }),
  ),
});

export const saveSubKomponenBody = t.Object({
  kelasKuliahId: t.Integer(),
  komponenNilaiId: t.Integer(),
  subKomponenList: t.Array(
    t.Object({
      id: t.Optional(t.Integer()),
      nama: t.String({ minLength: 1, maxLength: 100 }),
      bobot: t.Integer({ minimum: 0, maximum: 100 }),
      urutan: t.Optional(t.Integer({ minimum: 0 })),
    }),
  ),
});

export const saveNilaiSubBody = t.Object({
  kelasKuliahId: t.Integer(),
  nilaiSubList: t.Array(
    t.Object({
      krsId: t.Integer(),
      subNilaiList: t.Array(
        t.Object({
          subKomponenNilaiId: t.Integer(),
          nilai: t.Number({ minimum: 0, maximum: 100 }),
        }),
      ),
    }),
  ),
});

export const saveNilaiAkhirBody = t.Object({
  kelasKuliahId: t.Integer(),
  nilaiAkhirList: t.Array(
    t.Object({
      krsId: t.Integer(),
      nilai: t.Number({ minimum: 0, maximum: 100 }),
    }),
  ),
});

export const getYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Ambil Detail Pengajuan Yudisium Mahasiswa',
    description: 'Mengambil status dan kelengkapan berkas pengajuan yudisium mahasiswa.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  response: {
    200: t.Object({
      id: t.Integer({ default: 1 }),
      mahasiswaId: t.Integer({ default: 1 }),
      judulTa: t.String({ default: 'Rancang Bangun Sistem Informasi Vokasi' }),
      skorToefl: t.Integer({ default: 450 }),
      bebasPerpustakaan: t.Boolean({ default: true }),
      bebasLab: t.Boolean({ default: true }),
      buktiPembayaranWisuda: t.Boolean({ default: true }),
      status: t.String({ default: 'diajukan' }),
      catatan: t.Union([t.String(), t.Null()], { default: null }),
      mahasiswa: t.Optional(
        t.Object({
          nim: t.String({ default: '202301001' }),
          nama: t.String({ default: 'Andi Pratama' }),
          status: t.String({ default: 'aktif' }),
        }),
      ),
      prodi: t.Optional(
        t.Union([
          t.Object({
            nama: t.Union([t.String(), t.Null()]),
          }),
          t.Null(),
        ]),
      ),
    }),
    404: t.Object({
      error: t.String({ default: 'Pengajuan yudisium tidak ditemukan' }),
    }),
  },
};

export const getAllYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Daftar Pengajuan Yudisium',
    description: 'Mengambil daftar semua pengajuan yudisium mahasiswa.',
  },
  response: {
    200: t.Array(
      t.Object({
        id: t.Integer({ default: 1 }),
        mahasiswaId: t.Integer({ default: 1 }),
        judulTa: t.String({ default: 'Rancang Bangun Sistem Informasi Vokasi' }),
        skorToefl: t.Integer({ default: 450 }),
        bebasPerpustakaan: t.Boolean({ default: true }),
        bebasLab: t.Boolean({ default: true }),
        buktiPembayaranWisuda: t.Boolean({ default: true }),
        status: t.String({ default: 'diajukan' }),
        catatan: t.Union([t.String(), t.Null()], { default: null }),
        mahasiswa: t.Optional(
          t.Object({
            nim: t.String({ default: '202301001' }),
            nama: t.String({ default: 'Andi Pratama' }),
            status: t.String({ default: 'aktif' }),
          }),
        ),
        prodi: t.Optional(
          t.Union([
            t.Object({
              nama: t.Union([t.String(), t.Null()]),
            }),
            t.Null(),
          ]),
        ),
      }),
    ),
  },
};

export const submitPengajuanYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Ajukan Yudisium',
    description: 'Mengajukan yudisium bagi mahasiswa dengan menyertakan kelengkapan berkas.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  body: pengajuanYudisiumBody,
  response: {
    201: t.Object({
      id: t.Integer({ default: 1 }),
      mahasiswaId: t.Integer({ default: 1 }),
      judulTa: t.String({ default: 'Rancang Bangun Sistem Informasi Vokasi' }),
      skorToefl: t.Integer({ default: 450 }),
      bebasPerpustakaan: t.Boolean({ default: true }),
      bebasLab: t.Boolean({ default: true }),
      buktiPembayaranWisuda: t.Boolean({ default: true }),
      status: t.String({ default: 'diajukan' }),
    }),
  },
};

export const updateYudisiumStatusSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Update Status Yudisium',
    description: 'Memperbarui status verifikasi/persetujuan pengajuan yudisium mahasiswa oleh kaprodi/admin.',
  },
  params: t.Object({
    mhsId: t.Numeric(),
  }),
  body: updateYudisiumStatusBody,
  response: {
    200: t.Object({
      id: t.Integer({ default: 1 }),
      mahasiswaId: t.Integer({ default: 1 }),
      status: t.String({ default: 'diverifikasi' }),
      catatan: t.Union([t.String(), t.Null()], { default: 'Berkas lengkap dan sesuai' }),
    }),
  },
};

export const getYudisiumStatsSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Statistik Yudisium',
    description: 'Mengambil statistik jumlah pengajuan yudisium per status, per prodi.',
  },
};

export const getKomponenYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Daftar Komponen Nilai Kelas',
    description: 'Mengambil daftar komponen nilai (uts, uas, tugas, dll) untuk suatu Kelas Kuliah.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  response: {
    200: t.Array(
      t.Object({
        id: t.Integer({ default: 1 }),
        kelasKuliahId: t.Integer({ default: 1 }),
        nama: t.String({ default: 'UTS' }),
        bobot: t.Integer({ default: 30 }),
        metodeAgregasi: t.Optional(t.String({ default: 'BOBOT' })),
      }),
    ),
  },
};

export const saveKomponenYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Simpan Komponen Nilai Kelas',
    description: 'Menyimpan komponen nilai beserta bobotnya untuk suatu Kelas Kuliah.',
  },
  body: saveKomponenBody,
  response: {
    200: t.Array(
      t.Object({
        id: t.Optional(t.Integer({ default: 1 })),
        kelasKuliahId: t.Optional(t.Integer({ default: 1 })),
        nama: t.Optional(t.String({ default: 'UTS' })),
        bobot: t.Optional(t.Integer({ default: 30 })),
        metodeAgregasi: t.Optional(t.String({ default: 'BOBOT' })),
      }),
    ),
  },
};

export const getNilaiMahasiswaYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Daftar Nilai Mahasiswa Kelas',
    description: 'Mengambil daftar nilai mahasiswa beserta nilainya per komponen di suatu Kelas Kuliah.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  response: {
    200: t.Array(
      t.Object({
        krsId: t.Optional(t.Integer({ default: 1 })),
        mahasiswaId: t.Optional(t.Integer({ default: 1 })),
        nim: t.Optional(t.String({ default: '202301001' })),
        nama: t.Optional(t.String({ default: 'Andi Pratama' })),
        foto: t.Optional(t.Union([t.String(), t.Null()])),
        nilaiAngka: t.Optional(t.Union([t.String(), t.Null()], { default: '85.5' })),
        nilaiHuruf: t.Optional(t.Union([t.String(), t.Null()], { default: 'A' })),
        nilaiIndeks: t.Optional(t.Union([t.String(), t.Null()], { default: '4.0' })),
        isWithheld: t.Optional(t.Boolean({ default: false })),
        nilaiKomponen: t.Optional(
          t.Array(
            t.Object({
              id: t.Optional(t.Integer()),
              krsId: t.Optional(t.Integer()),
              komponenNilaiId: t.Optional(t.Integer()),
              nilai: t.Optional(t.Union([t.String(), t.Number()])),
            }),
          ),
        ),
        nilaiSub: t.Optional(
          t.Array(
            t.Object({
              id: t.Optional(t.Integer()),
              krsId: t.Optional(t.Integer()),
              subKomponenNilaiId: t.Optional(t.Integer()),
              nilai: t.Optional(t.Union([t.String(), t.Number()])),
            }),
          ),
        ),
      }),
    ),
  },
};

export const getSubKomponenYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Daftar Sub-Komponen Nilai Kelas',
    description: 'Mengambil daftar sub-komponen nilai untuk seluruh komponen pada suatu Kelas Kuliah.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  response: {
    200: t.Array(
      t.Object({
        id: t.Integer({ default: 1 }),
        komponenNilaiId: t.Integer({ default: 1 }),
        nama: t.String({ default: 'Pengambilan 1' }),
        bobot: t.Integer({ default: 20 }),
        urutan: t.Integer({ default: 0 }),
      }),
    ),
  },
};

export const saveSubKomponenYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Simpan Sub-Komponen Nilai',
    description:
      'Menyimpan (diff-upsert) definisi sub-komponen beserta bobot internalnya untuk satu komponen nilai tanpa mereset nilai.',
  },
  body: saveSubKomponenBody,
  response: {
    200: t.Array(
      t.Object({
        id: t.Optional(t.Integer({ default: 1 })),
        komponenNilaiId: t.Optional(t.Integer({ default: 1 })),
        nama: t.Optional(t.String({ default: 'Pengambilan 1' })),
        bobot: t.Optional(t.Integer({ default: 20 })),
        urutan: t.Optional(t.Integer({ default: 0 })),
      }),
    ),
  },
};

export const saveNilaiSubYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Simpan Nilai Sub-Komponen Mahasiswa',
    description: 'Menyimpan nilai sub-komponen mahasiswa dan menghitung ulang nilai akhir (NA) kelas.',
  },
  body: saveNilaiSubBody,
  response: {
    200: t.Array(
      t.Object({
        id: t.Optional(t.Integer({ default: 1 })),
        mahasiswaId: t.Optional(t.Integer({ default: 1 })),
        kelasKuliahId: t.Optional(t.Integer({ default: 1 })),
        nilaiAngka: t.Optional(t.Union([t.String(), t.Null()], { default: '85.5' })),
        nilaiHuruf: t.Optional(t.Union([t.String(), t.Null()], { default: 'A' })),
        nilaiIndeks: t.Optional(t.Union([t.String(), t.Null()], { default: '4.0' })),
      }),
    ),
  },
};

export const saveNilaiMahasiswaYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Simpan Nilai Mahasiswa Kelas',
    description: 'Menginput/menyimpan nilai mahasiswa untuk setiap komponen nilai di suatu Kelas Kuliah.',
  },
  body: saveNilaiMahasiswaBody,
  response: {
    200: t.Array(
      t.Object({
        id: t.Optional(t.Integer({ default: 1 })),
        mahasiswaId: t.Optional(t.Integer({ default: 1 })),
        kelasKuliahId: t.Optional(t.Integer({ default: 1 })),
        nilaiAngka: t.Optional(t.Union([t.String(), t.Null()], { default: '85.5' })),
        nilaiHuruf: t.Optional(t.Union([t.String(), t.Null()], { default: 'A' })),
        nilaiIndeks: t.Optional(t.Union([t.String(), t.Null()], { default: '4.0' })),
      }),
    ),
  },
};

export const setNilaiWithheldYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Tarik / Rilis Ulang Nilai per Mahasiswa',
    description:
      'Menahan (`withheld=true`) atau merilis ulang (`withheld=false`) nilai mahasiswa tertentu pada satu kelas: nilai disembunyikan dari mahasiswa dan dikecualikan dari IPS/IPK selama ditahan.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  body: t.Object({
    krsIds: t.Array(t.Numeric(), { minItems: 1 }),
    withheld: t.Boolean(),
  }),
  response: {
    200: t.Object({
      success: t.Boolean(),
      updatedCount: t.Integer(),
      krsIds: t.Array(t.Integer()),
      withheld: t.Boolean(),
    }),
  },
};

export const lockKelasYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Kunci Nilai Kelas',
    description: 'Mengunci nilai suatu Kelas Kuliah agar tidak dapat diubah lagi dan nilai diproses ke KHS.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  response: {
    200: t.Object({
      id: t.Optional(t.Integer({ default: 1 })),
      mataKuliahId: t.Optional(t.Integer({ default: 1 })),
      periodeId: t.Optional(t.String({ default: '20261' })),
      nama: t.Optional(t.String({ default: 'Kelas A' })),
      isLocked: t.Optional(t.Boolean({ default: true })),
    }),
  },
};

export const unlockKelasYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Buka Kunci Nilai Kelas',
    description: 'Membuka kunci nilai suatu Kelas Kuliah agar dapat diubah kembali.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  response: {
    200: t.Object({
      id: t.Optional(t.Integer({ default: 1 })),
      mataKuliahId: t.Optional(t.Integer({ default: 1 })),
      periodeId: t.Optional(t.String({ default: '20261' })),
      nama: t.Optional(t.String({ default: 'Kelas A' })),
      isLocked: t.Optional(t.Boolean({ default: false })),
    }),
  },
};

export const importNilaiLegacySchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Impor Nilai Legacy (Huruf Mutu)',
    description:
      'Mengimpor nilai legacy via CSV dengan kolom: NIM,KodeMatakuliah,Nilai (huruf mutu). Wajib multipart/form-data berisi file, periodeId, dan opsional namaKelas.',
  },
  response: {
    200: t.Object({
      successCount: t.Integer({ default: 10 }),
      skippedCount: t.Integer({ default: 0 }),
      errors: t.Array(
        t.Object({
          line: t.Integer({ default: 2 }),
          error: t.String({ default: 'Mahasiswa dengan NIM "22401001" tidak ditemukan.' }),
        }),
      ),
    }),
  },
};

export const saveNilaiAkhirYudisiumSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Simpan Nilai Akhir Langsung',
    description: 'Menyimpan nilai akhir (NA) mahasiswa secara langsung tanpa menghapus nilai komponen/sub di bawahnya.',
  },
  body: saveNilaiAkhirBody,
  response: {
    200: t.Array(
      t.Object({
        id: t.Optional(t.Integer({ default: 1 })),
        mahasiswaId: t.Optional(t.Integer({ default: 1 })),
        kelasKuliahId: t.Optional(t.Integer({ default: 1 })),
        nilaiAngka: t.Optional(t.Union([t.String(), t.Null()], { default: '85.5' })),
        nilaiHuruf: t.Optional(t.Union([t.String(), t.Null()], { default: 'A' })),
        nilaiIndeks: t.Optional(t.Union([t.String(), t.Null()], { default: '4.0' })),
      }),
    ),
  },
};

export const previewPrecisionRecalcSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Preview Hitung Ulang Presisi Nilai (Dry-Run)',
    description:
      'Menghitung ulang nilai akhir secara read-only menggunakan aritmetika eksak Round Half Up dan mengklasifikasikan PRESISI_FLOAT vs NON_PRESISI_OVERRIDE.',
  },
  query: t.Object({
    periodeId: t.Optional(t.String({ maxLength: 10 })),
    prodiId: t.Optional(t.Numeric()),
    kelasKuliahId: t.Optional(t.Numeric()),
  }),
};

export const applyPrecisionRecalcSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Terapkan Hitung Ulang Presisi Nilai',
    description:
      'Menerapkan koreksi PRESISI_FLOAT yang terverifikasi di server untuk Admin/Pengelola Prodi, mencatat audit log, dan mengirim notifikasi ke dosen pengampu.',
  },
  body: t.Object({
    krsIds: t.Array(t.Integer({ minimum: 1 }), { minItems: 1, maxItems: 500 }),
    allowLocked: t.Optional(t.Boolean({ default: false })),
    reason: t.Optional(t.String({ maxLength: 500 })),
    notifyDosen: t.Optional(t.Boolean({ default: true })),
  }),
};

export const getKelasRecalcHistorySchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Riwayat Hitung Ulang Presisi Kelas',
    description: 'Mengambil log hitung ulang presisi terbaru pada suatu kelas beserta status tinjauan (acknowledge).',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
};

export const acknowledgeKelasRecalcSchema = {
  detail: {
    tags: ['Yudisium & Komponen Nilai'],
    summary: 'Tandai Tinjauan Hitung Ulang Presisi Selesai',
    description: 'Mencatat audit log RECALC_ACK secara idempoten untuk dosen pengampu atau pengelola.',
  },
  params: t.Object({
    kelasKuliahId: t.Numeric(),
  }),
  body: t.Object({
    recalcLogId: t.String({ minLength: 10, maxLength: 64 }),
  }),
};
