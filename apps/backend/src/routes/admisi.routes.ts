import { Elysia } from 'elysia';
import { AdmisiController } from '../controllers/admisi.controller';
import { AdmisiAdminController } from '../controllers/admisi-admin.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  createApplicationSchema,
  registerCalonSchema,
  submitApplicationSchema,
  submitDocumentLinkSchema,
  submitTransferRequestSchema,
  updateApplicationSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../schemas/admisi.schema';

export const admisiRoutes = new Elysia({ prefix: '/admisi' })
  .use(authMiddleware)
  // ─── PUBLIC ROUTES ───────────────────────────────────────────────
  .post('/register', AdmisiController.register, registerCalonSchema)
  .post('/verify-email', AdmisiController.verifyEmail, verifyEmailSchema)

  // ─── CALON MAHASISWA ROUTES ──────────────────────────────────────
  .get('/profile', AdmisiController.getProfile, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat profil biodata calon mahasiswa' },
  })
  .put('/profile', AdmisiController.updateProfile, updateProfileSchema)
  // ─── WILAYAH & KODE POS SUGGESTION ──────────────────────────────
  .get('/wilayah/provinsi', AdmisiController.getProvinces, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Daftar provinsi resmi Indonesia' },
  })
  .get('/wilayah/kabupaten', AdmisiController.getRegencies, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Daftar kabupaten/kota resmi Indonesia' },
  })
  .get('/wilayah/kecamatan', AdmisiController.getDistricts, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Daftar kecamatan berdasarkan kabupaten/kota' },
  })
  .get('/wilayah/kelurahan', AdmisiController.getVillages, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Daftar kelurahan/desa dan kode pos berdasarkan kecamatan' },
  })
  .get('/wilayah/search', AdmisiController.searchWilayah, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Pencarian omni-search alamat & kode pos' },
  })
  .get('/sekolah/search', AdmisiController.searchSekolah, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Pencarian nama sekolah & NPSN resmi Kemendikbud' },
  })
  .get('/sessions', AdmisiController.getActiveSessions, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat sesi admisi aktif' },
  })
  .get('/sessions/:id/prodis', AdmisiController.getSessionProdis, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat prodi dalam sesi' },
  })
  .post('/apply', AdmisiController.createApplication, createApplicationSchema)
  .get('/applications', AdmisiController.getMyApplications, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat daftar pendaftaran' },
  })
  .get('/applications/:id', AdmisiController.getApplicationDetail, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Detail pendaftaran + dokumen + log' },
  })
  .put('/applications/:id', AdmisiController.updateApplication, updateApplicationSchema)
  .post('/applications/:id/submit', AdmisiController.submitApplication, submitApplicationSchema)

  // ─── DOKUMEN (multipart — type:none agar Elysia tidak parse body) ──
  .post('/applications/:id/documents', AdmisiController.uploadDocument, {
    type: 'none',
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Upload file dokumen' },
    // biome-ignore lint/suspicious/noExplicitAny: Elysia route schema type inference
  } as any)
  .post('/applications/:id/documents/link', AdmisiController.submitDocumentLink, submitDocumentLinkSchema)
  .get('/applications/:id/documents', AdmisiController.getDocuments, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat dokumen pendaftaran' },
  })
  .delete('/documents/:id', AdmisiController.deleteDocument, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Hapus dokumen' },
  })

  // ─── DAFTAR ULANG (JSON) ──────────────────────────────────────────
  .post('/applications/:id/re-registration/payment', AdmisiController.submitPayment, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Kirim bukti bayar daftar ulang' },
  })

  // ─── DOKUMEN REQUIREMENTS ────────────────────────────────────────
  .get('/document-requirements', AdmisiController.getDocumentRequirements, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat syarat dokumen' },
  })
  .get('/documents/:id/file', AdmisiController.downloadFile, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Download file dokumen' },
  })
  .get('/announcements', AdmisiAdminController.getAnnouncements, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Lihat pengumuman' },
  })
  .get('/announcements/:id/file', AdmisiController.downloadAnnouncementFile, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Download file pengumuman' },
  })
  .get('/payment/banks', AdmisiController.getActiveBanks, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Daftar bank VA aktif' },
  })
  .post('/applications/:id/payment/generate-va', AdmisiController.generateVA, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Generate VA untuk pembayaran' },
  })
  .get('/applications/:id/payment/status', AdmisiController.getPaymentStatus, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Status pembayaran' },
  })
  .get('/applications/:id/stages', AdmisiController.getTimeline, {
    detail: { tags: ['Admisi - Calon Mahasiswa'], summary: 'Timeline tahapan seleksi & kelulusan' },
  })
  .post('/applications/:id/transfer-request', AdmisiController.submitTransferRequest, submitTransferRequestSchema);
