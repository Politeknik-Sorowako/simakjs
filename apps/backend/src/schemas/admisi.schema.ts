import { t } from 'elysia';

export const registerCalonSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Registrasi akun calon mahasiswa',
    description: 'Mendaftarkan akun baru dengan role calon_mahasiswa',
  },
  body: t.Object({
    email: t.String({ format: 'email', description: 'Email aktif' }),
    password: t.String({ minLength: 6, description: 'Password minimal 6 karakter' }),
    nama: t.String({ minLength: 3, description: 'Nama lengkap' }),
    turnstileToken: t.Optional(t.String({ description: 'Token Cloudflare Turnstile' })),
    hpField: t.Optional(t.String({ description: 'Honeypot protection' })),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      userId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
    429: t.Object({
      error: t.String(),
    }),
  },
};

export const verifyEmailSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Verifikasi email',
    description: 'Verifikasi email menggunakan token dari email',
  },
  body: t.Object({
    token: t.String({ description: 'Token verifikasi dari email' }),
  }),
  response: {
    200: t.Object({
      message: t.String(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const createApplicationSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Buat pendaftaran baru',
    description: 'Membuat pendaftaran baru untuk sesi admisi aktif',
  },
  body: t.Object({
    sessionId: t.Number({ description: 'ID sesi admisi' }),
    prodiPilihan1: t.Optional(t.Number({ description: 'ID program studi pilihan 1' })),
    prodiPilihan2: t.Optional(t.Number({ description: 'ID program studi pilihan 2' })),
    prodiIds: t.Optional(t.Array(t.Number(), { description: 'Daftar ID program studi pilihan (1 atau lebih)' })),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      applicationId: t.Number(),
      noPendaftar: t.String(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const updateApplicationSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Update biodata pendaftaran',
    description: 'Memperbarui biodata pendaftaran',
  },
  body: t.Object({
    nik: t.Optional(t.Union([t.String({ minLength: 16, maxLength: 16 }), t.Null()])),
    namaLengkap: t.Optional(t.Union([t.String({ minLength: 3 }), t.Null()])),
    tempatLahir: t.Optional(t.Union([t.String(), t.Null()])),
    tanggalLahir: t.Optional(t.Union([t.String(), t.Null()])),
    jenisKelamin: t.Optional(t.Union([t.Literal('L'), t.Literal('P'), t.String(), t.Null()])),
    idAgama: t.Optional(t.Union([t.Number(), t.Null()])),
    kewarganegaraan: t.Optional(t.Union([t.String(), t.Null()])),
    jalan: t.Optional(t.Union([t.String(), t.Null()])),
    rt: t.Optional(t.Union([t.String(), t.Null()])),
    rw: t.Optional(t.Union([t.String(), t.Null()])),
    kodePos: t.Optional(t.Union([t.String(), t.Null()])),
    telepon: t.Optional(t.Union([t.String(), t.Null()])),
    noHp: t.Optional(t.Union([t.String(), t.Null()])),
    alamat1: t.Optional(t.Union([t.String(), t.Null()])),
    alamat2: t.Optional(t.Union([t.String(), t.Null()])),
    kelurahan: t.Optional(t.Union([t.String(), t.Null()])),
    kecamatan: t.Optional(t.Union([t.String(), t.Null()])),
    kota: t.Optional(t.Union([t.String(), t.Null()])),
    namaIbuKandung: t.Optional(t.Union([t.String(), t.Null()])),
    asalSekolah: t.Optional(t.Union([t.String(), t.Null()])),
    jenisSmta: t.Optional(t.Union([t.String(), t.Null()])),
    jurusanSekolah: t.Optional(t.Union([t.String(), t.Null()])),
    tahunLulus: t.Optional(t.Union([t.String(), t.Null()])),
    nisn: t.Optional(t.Union([t.String(), t.Null()])),
    npsn: t.Optional(t.Union([t.String(), t.Null()])),
    kotaSmta: t.Optional(t.Union([t.String(), t.Null()])),
    propinsiSmta: t.Optional(t.Union([t.String(), t.Null()])),
    nilaiRaporMtk: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
    nilaiRaporBing: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
    nilaiRaporBind: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
    nikAyah: t.Optional(t.Union([t.String(), t.Null()])),
    namaAyah: t.Optional(t.Union([t.String(), t.Null()])),
    pekerjaanAyah: t.Optional(t.Union([t.String(), t.Null()])),
    penghasilanAyah: t.Optional(t.Union([t.String(), t.Null()])),
    pendidikanAyah: t.Optional(t.Union([t.String(), t.Null()])),
    nikIbu: t.Optional(t.Union([t.String(), t.Null()])),
    namaIbu: t.Optional(t.Union([t.String(), t.Null()])),
    pekerjaanIbu: t.Optional(t.Union([t.String(), t.Null()])),
    penghasilanIbu: t.Optional(t.Union([t.String(), t.Null()])),
    pendidikanIbu: t.Optional(t.Union([t.String(), t.Null()])),
    alamatOrtu: t.Optional(t.Union([t.String(), t.Null()])),
    kotaOrtu: t.Optional(t.Union([t.String(), t.Null()])),
    noTelpOrtu: t.Optional(t.Union([t.String(), t.Null()])),
    penghasilanOrtu: t.Optional(t.Union([t.String(), t.Null()])),
    sumberInformasi: t.Optional(t.Union([t.String(), t.Null()])),
    sumberDana: t.Optional(t.Union([t.String(), t.Null()])),
    ukuranJas: t.Optional(t.Union([t.String(), t.Null()])),
  }),
  response: {
    200: t.Object({
      message: t.String(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const submitApplicationSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Submit pendaftaran',
    description: 'Mengubah status pendaftaran dari draft menjadi submitted',
  },
  params: t.Object({
    id: t.String({ description: 'ID pendaftaran' }),
  }),
  response: {
    200: t.Object({
      message: t.String(),
      status: t.String(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const uploadDocumentSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Upload dokumen',
    description: 'Upload file dokumen persyaratan',
  },
  body: t.Object({
    requirementId: t.Number({ description: 'ID requirement dokumen' }),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      documentId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const submitDocumentLinkSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Submit link dokumen',
    description: 'Mengirimkan link Google Drive sebagai dokumen',
  },
  body: t.Object({
    requirementId: t.Number(),
    fileLink: t.String({ description: 'URL Google Drive' }),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      documentId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const submitPaymentProofSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Upload bukti pembayaran daftar ulang',
    description: 'Upload bukti transfer biaya daftar ulang',
  },
  body: t.Object({
    nominal: t.Number({ description: 'Jumlah pembayaran' }),
    bankAsal: t.Optional(t.String()),
    namaPengirim: t.Optional(t.String()),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      paymentId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const submitTransferRequestSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Pengajuan pindah prodi atau pindah jalur',
  },
  body: t.Object({
    jenisTransfer: t.Union([t.Literal('PINDAH_PRODI'), t.Literal('PINDAH_JALUR')]),
    toSessionId: t.Optional(t.Number({ description: 'ID sesi target jika pindah jalur' })),
    toProdiId: t.Optional(t.Number({ description: 'ID prodi target jika pindah prodi' })),
    alasan: t.String({ minLength: 5, description: 'Alasan permohonan' }),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      requestId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
  },
};

export const updateProfileSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Simpan profil biodata calon mahasiswa',
    description: 'Menyimpan atau memperbarui profil biodata terpusat calon mahasiswa',
  },
  body: t.Object(
    {
      nik: t.Optional(t.Union([t.String(), t.Null()])),
      namaLengkap: t.Optional(t.Union([t.String(), t.Null()])),
      tempatLahir: t.Optional(t.Union([t.String(), t.Null()])),
      tanggalLahir: t.Optional(t.Union([t.String(), t.Null()])),
      jenisKelamin: t.Optional(t.Union([t.Literal('L'), t.Literal('P'), t.String(), t.Null()])),
      idAgama: t.Optional(t.Union([t.Number(), t.Null()])),
      kewarganegaraan: t.Optional(t.Union([t.String(), t.Null()])),
      jalan: t.Optional(t.Union([t.String(), t.Null()])),
      rt: t.Optional(t.Union([t.String(), t.Null()])),
      rw: t.Optional(t.Union([t.String(), t.Null()])),
      kodePos: t.Optional(t.Union([t.String(), t.Null()])),
      telepon: t.Optional(t.Union([t.String(), t.Null()])),
      noHp: t.Optional(t.Union([t.String(), t.Null()])),
      alamat1: t.Optional(t.Union([t.String(), t.Null()])),
      alamat2: t.Optional(t.Union([t.String(), t.Null()])),
      kelurahan: t.Optional(t.Union([t.String(), t.Null()])),
      kecamatan: t.Optional(t.Union([t.String(), t.Null()])),
      kota: t.Optional(t.Union([t.String(), t.Null()])),
      namaIbuKandung: t.Optional(t.Union([t.String(), t.Null()])),
      asalSekolah: t.Optional(t.Union([t.String(), t.Null()])),
      jenisSmta: t.Optional(t.Union([t.String(), t.Null()])),
      jurusanSekolah: t.Optional(t.Union([t.String(), t.Null()])),
      tahunLulus: t.Optional(t.Union([t.String(), t.Null()])),
      nisn: t.Optional(t.Union([t.String(), t.Null()])),
      npsn: t.Optional(t.Union([t.String(), t.Null()])),
      kotaSmta: t.Optional(t.Union([t.String(), t.Null()])),
      propinsiSmta: t.Optional(t.Union([t.String(), t.Null()])),
      nilaiRaporMtk: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nilaiRaporBing: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nilaiRaporBind: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nikAyah: t.Optional(t.Union([t.String(), t.Null()])),
      namaAyah: t.Optional(t.Union([t.String(), t.Null()])),
      pekerjaanAyah: t.Optional(t.Union([t.String(), t.Null()])),
      penghasilanAyah: t.Optional(t.Union([t.String(), t.Null()])),
      pendidikanAyah: t.Optional(t.Union([t.String(), t.Null()])),
      nikIbu: t.Optional(t.Union([t.String(), t.Null()])),
      namaIbu: t.Optional(t.Union([t.String(), t.Null()])),
      pekerjaanIbu: t.Optional(t.Union([t.String(), t.Null()])),
      penghasilanIbu: t.Optional(t.Union([t.String(), t.Null()])),
      pendidikanIbu: t.Optional(t.Union([t.String(), t.Null()])),
      alamatOrtu: t.Optional(t.Union([t.String(), t.Null()])),
      kotaOrtu: t.Optional(t.Union([t.String(), t.Null()])),
      noTelpOrtu: t.Optional(t.Union([t.String(), t.Null()])),
      penghasilanOrtu: t.Optional(t.Union([t.String(), t.Null()])),
      sumberInformasi: t.Optional(t.Union([t.String(), t.Null()])),
      sumberDana: t.Optional(t.Union([t.String(), t.Null()])),
      ukuranJas: t.Optional(t.Union([t.String(), t.Null()])),
    },
    { additionalProperties: true },
  ),
};

export const generateVASchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Generate VA untuk pembayaran formulir PMB',
  },
  params: t.Object({
    id: t.String({ description: 'ID pendaftaran' }),
  }),
  body: t.Object({
    vaBankId: t.Numeric({ description: 'ID bank tujuan tiket VA' }),
  }),
  response: {
    201: t.Object({
      message: t.String(),
      data: t.Any(),
    }),
    400: t.Object({
      error: t.String(),
    }),
    401: t.Object({
      error: t.String(),
    }),
  },
};

export const submitReRegistrationPaymentSchema = {
  detail: {
    tags: ['Admisi - Calon Mahasiswa'],
    summary: 'Kirim bukti bayar daftar ulang',
  },
  params: t.Object({
    id: t.String({ description: 'ID pendaftaran' }),
  }),
  body: t.Object({
    nominal: t.Numeric(),
    bankAsal: t.Optional(t.String()),
    namaPengirim: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({
      message: t.String(),
      paymentId: t.Number(),
    }),
    400: t.Object({
      error: t.String(),
    }),
    401: t.Object({
      error: t.String(),
    }),
  },
};
