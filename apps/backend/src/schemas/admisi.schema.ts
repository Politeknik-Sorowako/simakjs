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
    nik: t.Optional(t.String({ minLength: 16, maxLength: 16 })),
    namaLengkap: t.Optional(t.String({ minLength: 3 })),
    tempatLahir: t.Optional(t.String()),
    tanggalLahir: t.Optional(t.String()),
    jenisKelamin: t.Optional(t.Union([t.Literal('L'), t.Literal('P')])),
    idAgama: t.Optional(t.Number()),
    kewarganegaraan: t.Optional(t.String()),
    jalan: t.Optional(t.String()),
    rt: t.Optional(t.String()),
    rw: t.Optional(t.String()),
    kodePos: t.Optional(t.String()),
    telepon: t.Optional(t.String()),
    noHp: t.Optional(t.String()),
    alamat1: t.Optional(t.String()),
    alamat2: t.Optional(t.String()),
    kelurahan: t.Optional(t.String()),
    kecamatan: t.Optional(t.String()),
    kota: t.Optional(t.String()),
    namaIbuKandung: t.Optional(t.String()),
    asalSekolah: t.Optional(t.String()),
    jenisSmta: t.Optional(t.String()),
    jurusanSekolah: t.Optional(t.String()),
    tahunLulus: t.Optional(t.String()),
    nisn: t.Optional(t.String()),
    npsn: t.Optional(t.String()),
    kotaSmta: t.Optional(t.String()),
    propinsiSmta: t.Optional(t.String()),
    nilaiRaporMtk: t.Optional(t.Number()),
    nilaiRaporBing: t.Optional(t.Number()),
    nilaiRaporBind: t.Optional(t.Number()),
    nikAyah: t.Optional(t.String()),
    namaAyah: t.Optional(t.String()),
    pekerjaanAyah: t.Optional(t.String()),
    penghasilanAyah: t.Optional(t.String()),
    pendidikanAyah: t.Optional(t.String()),
    nikIbu: t.Optional(t.String()),
    namaIbu: t.Optional(t.String()),
    pekerjaanIbu: t.Optional(t.String()),
    penghasilanIbu: t.Optional(t.String()),
    pendidikanIbu: t.Optional(t.String()),
    alamatOrtu: t.Optional(t.String()),
    kotaOrtu: t.Optional(t.String()),
    noTelpOrtu: t.Optional(t.String()),
    penghasilanOrtu: t.Optional(t.String()),
    sumberInformasi: t.Optional(t.String()),
    sumberDana: t.Optional(t.String()),
    ukuranJas: t.Optional(t.String()),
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
      nik: t.Optional(t.String()),
      namaLengkap: t.Optional(t.String()),
      tempatLahir: t.Optional(t.String()),
      tanggalLahir: t.Optional(t.String()),
      jenisKelamin: t.Optional(t.Union([t.Literal('L'), t.Literal('P'), t.String()])),
      idAgama: t.Optional(t.Union([t.Number(), t.Null()])),
      kewarganegaraan: t.Optional(t.String()),
      jalan: t.Optional(t.String()),
      rt: t.Optional(t.String()),
      rw: t.Optional(t.String()),
      kodePos: t.Optional(t.String()),
      telepon: t.Optional(t.String()),
      noHp: t.Optional(t.String()),
      alamat1: t.Optional(t.String()),
      alamat2: t.Optional(t.String()),
      kelurahan: t.Optional(t.String()),
      kecamatan: t.Optional(t.String()),
      kota: t.Optional(t.String()),
      namaIbuKandung: t.Optional(t.String()),
      asalSekolah: t.Optional(t.String()),
      jenisSmta: t.Optional(t.String()),
      jurusanSekolah: t.Optional(t.String()),
      tahunLulus: t.Optional(t.String()),
      nisn: t.Optional(t.String()),
      npsn: t.Optional(t.String()),
      kotaSmta: t.Optional(t.String()),
      propinsiSmta: t.Optional(t.String()),
      nilaiRaporMtk: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nilaiRaporBing: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nilaiRaporBind: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
      nikAyah: t.Optional(t.String()),
      namaAyah: t.Optional(t.String()),
      pekerjaanAyah: t.Optional(t.String()),
      penghasilanAyah: t.Optional(t.String()),
      pendidikanAyah: t.Optional(t.String()),
      nikIbu: t.Optional(t.String()),
      namaIbu: t.Optional(t.String()),
      pekerjaanIbu: t.Optional(t.String()),
      penghasilanIbu: t.Optional(t.String()),
      pendidikanIbu: t.Optional(t.String()),
      alamatOrtu: t.Optional(t.String()),
      kotaOrtu: t.Optional(t.String()),
      noTelpOrtu: t.Optional(t.String()),
      penghasilanOrtu: t.Optional(t.String()),
      sumberInformasi: t.Optional(t.String()),
      sumberDana: t.Optional(t.String()),
      ukuranJas: t.Optional(t.String()),
    },
    { additionalProperties: true },
  ),
};
