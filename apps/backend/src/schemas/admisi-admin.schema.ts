import { t } from 'elysia';

export const createSessionSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Buat sesi admisi baru',
  },
  body: t.Object({
    kode: t.String({ minLength: 2, maxLength: 20 }),
    nama: t.String({ minLength: 3, maxLength: 255 }),
    periodeId: t.Optional(t.Union([t.String({ maxLength: 5 }), t.Null()])),
    deskripsi: t.Optional(t.String()),
    tanggalMulai: t.String({ description: 'YYYY-MM-DD' }),
    tanggalTutup: t.String({ description: 'YYYY-MM-DD' }),
    tanggalVerif: t.Optional(t.String()),
    tanggalUjian: t.Optional(t.String()),
    tanggalPengumuman: t.Optional(t.String()),
    kuota: t.Optional(t.Number()),
    maxPilihanProdi: t.Optional(t.Number()),
    isJalurBypassBiaya: t.Optional(t.Boolean()),
  }),
  response: {
    201: t.Object({ message: t.String(), sessionId: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const updateSessionSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Update sesi admisi',
  },
  body: t.Object({
    kode: t.Optional(t.String({ minLength: 2, maxLength: 20 })),
    nama: t.Optional(t.String({ minLength: 3, maxLength: 255 })),
    periodeId: t.Optional(t.Union([t.String({ maxLength: 5 }), t.Null()])),
    deskripsi: t.Optional(t.String()),
    tanggalMulai: t.Optional(t.String()),
    tanggalTutup: t.Optional(t.String()),
    tanggalVerif: t.Optional(t.String()),
    tanggalUjian: t.Optional(t.String()),
    tanggalPengumuman: t.Optional(t.String()),
    kuota: t.Optional(t.Number()),
    maxPilihanProdi: t.Optional(t.Number()),
    isJalurBypassBiaya: t.Optional(t.Boolean()),
    isActive: t.Optional(t.Boolean()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const addSessionProdiSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Tambah prodi ke sesi admisi',
  },
  body: t.Object({
    prodiId: t.Number(),
    kuota: t.Optional(t.Number()),
    passingGrade: t.Optional(t.Number()),
    biayaDaftar: t.Optional(t.Number()),
  }),
  response: {
    201: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const createDocumentRequirementSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Buat syarat dokumen',
  },
  body: t.Object({
    sessionId: t.Number(),
    prodiId: t.Optional(t.Number()),
    namaDokumen: t.String({ minLength: 3 }),
    deskripsi: t.Optional(t.String()),
    isWajib: t.Optional(t.Boolean()),
    formatFile: t.Optional(t.String()),
    maxSizeKb: t.Optional(t.Number()),
    urutan: t.Optional(t.Number()),
  }),
  response: {
    201: t.Object({ message: t.String(), requirementId: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const verifyDocumentSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Verifikasi dokumen',
  },
  body: t.Object({
    documentId: t.Number(),
    isVerified: t.Boolean(),
    rejectionNote: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const createSelectionComponentSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Buat komponen penilaian',
  },
  body: t.Object({
    sessionId: t.Number(),
    prodiId: t.Optional(t.Number()),
    namaKomponen: t.String(),
    bobot: t.Number({ description: 'Persentase bobot (0-100)' }),
    tipePenilai: t.Optional(t.String()),
    urutan: t.Optional(t.Number()),
  }),
  response: {
    201: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const inputScoreSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Input nilai peserta',
  },
  body: t.Object({
    applicationId: t.Number(),
    componentId: t.Number(),
    score: t.Number({ description: 'Nilai 0-100' }),
    notes: t.Optional(t.String()),
  }),
  response: {
    201: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const createExamScheduleSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Buat jadwal ujian',
  },
  body: t.Object({
    applicationId: t.Number(),
    sessionId: t.Number(),
    reviewerId: t.Optional(t.Number()),
    tipeUjian: t.String(),
    tanggal: t.String(),
    waktuMulai: t.String(),
    waktuSelesai: t.Optional(t.String()),
    lokasiType: t.Optional(t.String()),
    lokasiDetail: t.Optional(t.String()),
    catatan: t.Optional(t.String()),
  }),
  response: {
    201: t.Object({ message: t.String(), scheduleId: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const verifyPaymentSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Verifikasi pembayaran daftar ulang',
  },
  body: t.Object({
    paymentId: t.Number(),
    isVerified: t.Boolean(),
    rejectionNote: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const issueNimSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Terbitkan NIM untuk peserta',
  },
  body: t.Object({
    applicationId: t.Number(),
    nim: t.String({ minLength: 5, maxLength: 50 }),
  }),
  response: {
    200: t.Object({ message: t.String(), nim: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const updateApplicationStatusSchema = {
  detail: {
    tags: ['Admisi - Admin'],
    summary: 'Update status aplikasi (manual)',
  },
  body: t.Object({
    status: t.String(),
    notes: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

// ─── TAHAPAN DINAMIS SCHEMAS ───────────────────────────────────

export const createStageSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Buat tahapan seleksi baru',
  },
  body: t.Object({
    kode: t.String({ minLength: 2, maxLength: 50 }),
    namaTahap: t.String({ minLength: 3, maxLength: 255 }),
    urutan: t.Optional(t.Number()),
    isBypass: t.Optional(t.Boolean()),
    isScorePublished: t.Optional(t.Boolean()),
    tanggalMulai: t.Optional(t.String()),
    tanggalSelesai: t.Optional(t.String()),
    tanggalPengumuman: t.Optional(t.String()),
    passingGrade: t.Optional(t.Number()),
  }),
  response: {
    201: t.Object({ message: t.String(), stageId: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const updateStageSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Update tahapan seleksi',
  },
  body: t.Object({
    namaTahap: t.Optional(t.String({ minLength: 3, maxLength: 255 })),
    urutan: t.Optional(t.Number()),
    isBypass: t.Optional(t.Boolean()),
    isScorePublished: t.Optional(t.Boolean()),
    tanggalMulai: t.Optional(t.String()),
    tanggalSelesai: t.Optional(t.String()),
    tanggalPengumuman: t.Optional(t.String()),
    passingGrade: t.Optional(t.Number()),
    isActive: t.Optional(t.Boolean()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const reorderStagesSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Ubah urutan tahapan seleksi',
  },
  body: t.Object({
    stageIds: t.Array(t.Number(), { minItems: 1 }),
  }),
  response: {
    200: t.Object({ message: t.String(), count: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const evaluateStageSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Input evaluasi / nilai peserta di tahapan',
  },
  body: t.Object({
    applicationId: t.Number(),
    status: t.String({ description: 'MENUNGGU, PROSES, LULUS, TIDAK_LULUS, BYPASS' }),
    score: t.Optional(t.Number()),
    catatan: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const bulkEvaluateStageSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Input massal nilai peserta di tahapan',
  },
  body: t.Object({
    evaluations: t.Array(
      t.Object({
        applicationId: t.Number(),
        status: t.String(),
        score: t.Optional(t.Number()),
        catatan: t.Optional(t.String()),
      }),
    ),
  }),
  response: {
    200: t.Object({ message: t.String(), count: t.Number() }),
    400: t.Object({ error: t.String() }),
  },
};

export const approveStagePlenoSchema = {
  detail: {
    tags: ['Admisi - Admin Stages'],
    summary: 'Persetujuan pleno berjenjang tahapan (Komite / Wadir 1 / Direktur)',
  },
  body: t.Object({
    approverRole: t.Union([t.Literal('komite_pmb'), t.Literal('wadir1'), t.Literal('direktur')]),
    action: t.Union([t.Literal('SETUJU'), t.Literal('TOLAK')]),
    notes: t.Optional(t.String()),
    signatureUuid: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

// ─── VERIFIKASI ADMINISTRASI & UKT SCHEMAS ────────────────────

export const verifyAdministrasiDanUktSchema = {
  detail: {
    tags: ['Admisi - Admin Verifikasi'],
    summary: 'Verifikasi administrasi, penetapan UKT, dan catatan admin',
  },
  body: t.Object({
    status: t.Optional(t.String()),
    uktKategori: t.Optional(t.String()),
    uktNominal: t.Optional(t.Number()),
    catatanUkt: t.Optional(t.String()),
    catatanAdmin: t.Optional(t.String()),
    isBiayaPendaftaranLunas: t.Optional(t.Boolean()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

// ─── MUTASI / PINDAH PRODI & JALUR SCHEMAS ────────────────────

export const processTransferRequestSchema = {
  detail: {
    tags: ['Admisi - Admin Mutasi'],
    summary: 'Proses permohonan pindah prodi / jalur (Setuju / Tolak)',
  },
  body: t.Object({
    action: t.Union([t.Literal('SETUJU'), t.Literal('TOLAK')]),
    catatanAdmin: t.Optional(t.String()),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};

export const directTransferSchema = {
  detail: {
    tags: ['Admisi - Admin Mutasi'],
    summary: 'Pemindahan langsung prodi / jalur oleh admin',
  },
  body: t.Object({
    applicationId: t.Number(),
    jenisTransfer: t.Union([t.Literal('PINDAH_PRODI'), t.Literal('PINDAH_JALUR')]),
    toSessionId: t.Optional(t.Number()),
    toProdiId: t.Optional(t.Number()),
    alasan: t.String({ minLength: 3 }),
  }),
  response: {
    200: t.Object({ message: t.String() }),
    400: t.Object({ error: t.String() }),
  },
};
