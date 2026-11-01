import { fetchApi } from '../utils/api';

interface AdmisiSession {
  id: number;
  nama: string;
  kode: string;
  periodeId?: string | null;
  periodeNama?: string | null;
  tahun: string;
  tanggalMulai: string;
  tanggalTutup: string;
  tanggalVerif?: string;
  tanggalUjian?: string;
  tanggalPengumuman?: string;
  kuota?: number;
  deskripsi?: string;
  isActive: boolean;
  createdAt?: string;
}

interface AdmisiSessionDetail extends AdmisiSession {
  prodis: AdmisiSessionProdi[];
  requirements: AdmisiDocumentRequirement[];
}

interface AdmisiSessionProdi {
  id: number;
  sessionId: number;
  prodiId: number;
  kuota: number | null;
  passingGrade: number | null;
  biayaDaftar: number | null;
  isActive: boolean;
  namaProdi: string;
  jenjang: string;
  kodeProdi?: string;
}

interface AdmisiApplication {
  id: number;
  noPendaftar: string;
  sessionId: number;
  userId: number;
  prodiPilihan1: number;
  prodiPilihan2?: number | null;
  status: string;
  namaLengkap?: string;
  nik?: string;
  tempatLahir?: string;
  tanggalLahir?: string;
  jenisKelamin?: string;
  asalSekolah?: string;
  telepon?: string;
  namaIbuKandung?: string;
  jurusanSekolah?: string;
  tahunLulus?: string;
  jalan?: string;
  rt?: string;
  rw?: string;
  kodePos?: string;
  createdAt?: string;
}

interface AdmisiDocument {
  id: number;
  applicationId: number;
  requirementId: number;
  fileLink?: string;
  filePath?: string;
  originalName?: string;
  isVerified: boolean;
  rejectionNote?: string;
  createdAt?: string;
}

interface AdmisiDocumentRequirement {
  id: number;
  sessionId: number;
  prodiId?: number | null;
  namaDokumen: string;
  deskripsi?: string;
  isWajib: boolean;
  formatFile?: string;
  maxSizeKb: number;
  urutan?: number;
  createdAt?: string;
}

interface AdmisiSelectionComponent {
  id: number;
  sessionId: number;
  prodiId?: number | null;
  namaKomponen: string;
  bobot: number;
  tipePenilai: string;
  deskripsi?: string;
  urutan?: number;
  createdAt?: string;
}

interface AdmisiScore {
  id: number;
  applicationId: number;
  componentId: number;
  score: number;
  notes?: string;
  createdAt?: string;
}

interface AdmisiExamSchedule {
  id: number;
  sessionId: number;
  applicationId: number;
  tipeUjian: string;
  tanggal: string;
  waktuMulai: string;
  waktuSelesai?: string;
  lokasiType: string;
  lokasiDetail?: string;
  isCompleted: boolean;
  createdAt?: string;
}

interface AdmisiPayment {
  id: number;
  applicationId: number;
  bankId?: number;
  nominal: number;
  status: string;
  isVerified: boolean;
  buktiLink?: string;
  createdAt?: string;
}

interface AdmisiBank {
  id: number;
  kode: string;
  nama: string;
  isMidtrans: boolean;
  isActive: boolean;
}

export interface AdmisiAdminStage {
  id: number;
  sessionId: number;
  kode: string;
  namaTahap: string;
  deskripsi?: string | null;
  urutan: number;
  isBypass: boolean;
  isScorePublished: boolean;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
  tanggalPengumuman?: string | null;
  komiteApprovedAt?: string | null;
  komiteApprovedBy?: number | null;
  wadir1ApprovedAt?: string | null;
  wadir1ApprovedBy?: number | null;
  direkturApprovedAt?: string | null;
  direkturApprovedBy?: number | null;
  statusApproval: 'DRAFT' | 'APPROVED_KOMITE' | 'APPROVED_WADIR1' | 'APPROVED_DIREKTUR' | 'REJECTED';
  catatanApproval?: string | null;
  approvals?: Array<{
    id: number;
    stageRole: 'KOMITE' | 'WADIR1' | 'DIREKTUR';
    decision: 'APPROVED' | 'REJECTED';
    approvedAt: string;
    catatan?: string | null;
  }>;
}

export interface AdmisiStageParticipant {
  progressId?: number;
  applicationId: number;
  noPendaftar: string;
  namaLengkap: string;
  statusPendaftaran: string;
  prodiPilihan1Nama?: string;
  prodiPilihan2Nama?: string;
  status: string;
  score: number | null;
  catatan: string | null;
  evaluatedAt: string | null;
  evaluatedByName?: string | null;
}

export interface AdmisiVerifikasiItem {
  id: number;
  noPendaftar: string;
  sessionId: number;
  sessionNama: string;
  status: string;
  namaLengkap?: string;
  nik?: string;
  asalSekolah?: string;
  prodiPilihan1Nama?: string;
  prodiPilihan2Nama?: string;
  prodiChoices?: Array<{
    prodiId: number;
    namaProdi: string;
    urutanPilihan: number;
  }>;
  uktKategori?: string | null;
  uktNominal?: number | string | null;
  catatanUkt?: string | null;
  catatanAdmin?: string | null;
  adminPjUserId?: number | null;
  biayaPendaftaranNominal?: number | string | null;
  isBiayaPendaftaranLunas?: boolean;
  submittedAt?: string | null;
  createdAt?: string;
  documents: Array<{
    id: number;
    requirementId: number;
    namaDokumen?: string;
    fileLink?: string;
    filePath?: string;
    originalName?: string;
    isVerified: boolean;
    rejectionNote?: string | null;
  }>;
}

export interface AdmisiTransferRequestItem {
  id: number;
  applicationId: number;
  noPendaftar: string;
  namaLengkap: string;
  tipe: 'PINDAH_PRODI' | 'PINDAH_JALUR' | 'PINDAH_KEDUANYA';
  sourceSessionId: number;
  sourceSessionNama: string;
  targetSessionId?: number | null;
  targetSessionNama?: string | null;
  alasan: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNotes?: string | null;
  createdAt: string;
  processedAt?: string | null;
  processedByName?: string | null;
  sourceProdiChoices?: Array<{ prodiId: number; namaProdi: string; urutanPilihan: number }>;
  targetProdiChoices?: Array<{ prodiId: number; namaProdi: string; urutanPilihan: number }>;
}

interface AdmisiNIM {
  nim: string;
  applicationId: number;
  mahasiswaId: number;
  noPendaftar: string;
  nama: string;
  createdAt?: string;
}

interface AdmisiAnnouncement {
  id: number;
  sessionId: number;
  judul: string;
  isi: string;
  fileName?: string;
  isPinned: boolean;
  createdAt: string;
}

interface AdmisiStats {
  totalPendaftar: number;
  todayPendaftar: number;
  statusCounts: { status: string; count: number }[];
  perSession: { sessionId: number; nama: string; count: number }[];
  perProdi: { prodiId: number; nama: string; count: number }[];
}

interface PaginatedData<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export const admisiAdminController = {
  // Sesi
  getSessions() {
    return fetchApi<{ data: AdmisiSession[] }>('/admisi/admin/sessions');
  },

  getSessionDetail(id: number) {
    return fetchApi<{ data: AdmisiSessionDetail }>(`/admisi/admin/sessions/${id}`);
  },

  createSession(data: {
    kode?: string;
    nama: string;
    periodeId?: string | null;
    deskripsi?: string;
    tanggalMulai: string;
    tanggalTutup: string;
    tanggalAkhir: string;
    tanggalVerif?: string;
    tanggalUjian?: string;
    tanggalPengumuman?: string;
    kuota?: number;
  }) {
    return fetchApi<{ message: string; sessionId: number }>('/admisi/admin/sessions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateSession(
    id: number,
    data: {
      kode?: string;
      nama?: string;
      periodeId?: string | null;
      deskripsi?: string;
      tanggalMulai?: string;
      tanggalTutup?: string;
      tanggalAkhir?: string;
      tanggalVerif?: string;
      tanggalUjian?: string;
      tanggalPengumuman?: string;
      kuota?: number;
      maxPilihanProdi?: number;
      isJalurBypassBiaya?: boolean;
      isActive?: boolean;
    },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/sessions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  // Sesi Prodi
  addProdiToSession(
    sessionId: number,
    data: { prodiId: number; kuota?: number; passingGrade?: number; biayaDaftar?: number },
  ) {
    return fetchApi<{ message: string; sesiProdiId: number }>(`/admisi/admin/sessions/${sessionId}/prodis`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateSesiProdi(
    sessionId: number,
    prodiId: number,
    data: { kuota?: number; passingGrade?: number; biayaDaftar?: number; isActive?: boolean },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/sessions/${sessionId}/prodis/${prodiId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  removeProdiFromSession(sessionId: number, prodiId: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/sessions/${sessionId}/prodis/${prodiId}`, {
      method: 'DELETE',
    });
  },

  toggleProdiActive(sessionId: number, prodiId: number) {
    return fetchApi<{ message: string; isActive: boolean }>(
      `/admisi/admin/sessions/${sessionId}/prodis/${prodiId}/toggle`,
      {
        method: 'PUT',
      },
    );
  },

  // Dokumen Requirements
  createDocumentRequirement(data: {
    sessionId: number;
    namaDokumen: string;
    isWajib?: boolean;
    formatFile?: string;
    maxSizeKb?: number;
    deskripsi?: string;
    urutan?: number;
  }) {
    return fetchApi<{ message: string; requirementId: number }>('/admisi/admin/document-requirements', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateDocumentRequirement(
    id: number,
    data: { namaDokumen?: string; isWajib?: boolean; formatFile?: string; maxSizeKb?: number; deskripsi?: string },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/document-requirements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteDocumentRequirement(id: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/document-requirements/${id}`, { method: 'DELETE' });
  },

  // Aplikasi
  getApplications(params?: {
    sessionId?: number;
    prodiId?: number;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const query = new URLSearchParams();
    if (params?.sessionId) query.set('sessionId', String(params.sessionId));
    if (params?.prodiId) query.set('prodiId', String(params.prodiId));
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return fetchApi<PaginatedData<AdmisiApplication>>(`/admisi/admin/applications${qs ? `?${qs}` : ''}`);
  },

  // Verifikasi
  verifyDocument(documentId: number, isVerified: boolean, rejectionNote?: string) {
    return fetchApi<{ message: string }>('/admisi/admin/documents/verify', {
      method: 'PUT',
      body: JSON.stringify({ documentId, isVerified, rejectionNote }),
    });
  },

  updateAppBiodata(id: number, data: Record<string, unknown>) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${id}/biodata`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  updateAppProdi(id: number, prodiPilihan1: number, prodiPilihan2?: number | null) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${id}/update-prodi`, {
      method: 'PUT',
      body: JSON.stringify({ prodiPilihan1, prodiPilihan2 }),
    });
  },

  updateApplicationStatus(id: number, status: string, notes?: string) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, notes }),
    });
  },

  verifyAllDocuments(applicationId: number) {
    return fetchApi<{ message: string; verifiedCount: number }>(
      `/admisi/admin/applications/${applicationId}/verify-all-docs`,
      {
        method: 'POST',
      },
    );
  },

  markDocsVerified(applicationId: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${applicationId}/mark-verified`, {
      method: 'POST',
    });
  },

  adminUploadDocument(applicationId: number, formData: FormData) {
    return fetchApi<{ message: string; documentId: number }>(
      `/admisi/admin/applications/${applicationId}/upload-document`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },

  reopenApplication(id: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${id}/reopen`, { method: 'POST' });
  },

  // Komponen Penilaian
  getSelectionComponents(sessionId: number) {
    return fetchApi<{ data: AdmisiSelectionComponent[] }>(`/admisi/admin/sessions/${sessionId}/components`);
  },

  createSelectionComponent(data: {
    sessionId: number;
    namaKomponen: string;
    bobot: number;
    tipePenilai?: string;
    deskripsi?: string;
    urutan?: number;
  }) {
    return fetchApi<{ message: string; componentId: number }>('/admisi/admin/components', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  deleteSelectionComponent(id: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/components/${id}`, { method: 'DELETE' });
  },

  // Nilai
  inputScore(data: { applicationId: number; componentId: number; score: number; notes?: string }) {
    return fetchApi<{ message: string; scoreId: number }>('/admisi/admin/scores', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Jadwal
  getExamSchedules(sessionId: number) {
    return fetchApi<{ data: AdmisiExamSchedule[] }>(`/admisi/admin/sessions/${sessionId}/exam-schedules`);
  },

  createExamSchedule(data: {
    applicationId?: number;
    sessionId: number;
    tipeUjian: string;
    tanggal: string;
    waktuMulai: string;
    waktuSelesai?: string;
    lokasiType: string;
    lokasiDetail?: string;
    reviewerId?: number;
  }) {
    return fetchApi<{ message: string; scheduleId: number }>('/admisi/admin/exam-schedules', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Pembayaran
  getPayments() {
    return fetchApi<{ data: AdmisiPayment[] }>('/admisi/admin/payments');
  },

  verifyPayment(paymentId: number, isVerified: boolean, rejectionNote?: string) {
    return fetchApi<{ message: string }>('/admisi/admin/payments/verify', {
      method: 'PUT',
      body: JSON.stringify({ paymentId, isVerified, rejectionNote }),
    });
  },

  // NIM
  generateNIMBulk(sessionId: number, prodiId: number) {
    return fetchApi<{ data: AdmisiNIM[] }>(`/admisi/admin/sessions/${sessionId}/prodis/${prodiId}/generate-nim`);
  },

  validateNIM(nim: string) {
    return fetchApi<{ available: boolean }>(`/admisi/admin/validate-nim?nim=${encodeURIComponent(nim)}`);
  },

  issueNIM(applicationId: number, nim: string) {
    return fetchApi<{ message: string; nim: string }>(`/admisi/admin/applications/${applicationId}/issue-nim`, {
      method: 'POST',
      body: JSON.stringify({ nim }),
    });
  },

  editNIM(applicationId: number, nim: string) {
    return fetchApi<{ message: string; nim: string }>(`/admisi/admin/applications/${applicationId}/edit-nim`, {
      method: 'PUT',
      body: JSON.stringify({ nim }),
    });
  },

  // Pengumuman
  getPassedCandidates(sessionId: number) {
    return fetchApi<{ passed: AdmisiApplication[]; failed: AdmisiApplication[] }>(
      `/admisi/admin/sessions/${sessionId}/candidates`,
    );
  },

  announceResults(sessionId: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/sessions/${sessionId}/announce`, {
      method: 'POST',
    });
  },

  // Stats & Export
  getStats() {
    return fetchApi<AdmisiStats>('/admisi/admin/stats');
  },

  exportApplications(params?: { sessionId?: number; prodiId?: number; status?: string }) {
    const query = new URLSearchParams();
    if (params?.sessionId) query.set('sessionId', String(params.sessionId));
    if (params?.prodiId) query.set('prodiId', String(params.prodiId));
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return fetchApi<{ data: AdmisiApplication[] }>(`/admisi/admin/export${qs ? `?${qs}` : ''}`);
  },

  // All Prodi
  getAllProdi() {
    return fetchApi<{ data: { id: number; nama: string; jenjang: string }[] }>('/admisi/admin/prodis');
  },

  // VA Banks
  getAllVABanks() {
    return fetchApi<{ data: AdmisiBank[] }>('/admisi/admin/va-banks');
  },

  createVABank(data: { kode: string; nama: string; isMidtrans?: boolean }) {
    return fetchApi<{ message: string; bankId: number }>('/admisi/admin/va-banks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateVABank(id: number, data: { kode?: string; nama?: string; isMidtrans?: boolean; isActive?: boolean }) {
    return fetchApi<{ message: string }>(`/admisi/admin/va-banks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteVABank(id: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/va-banks/${id}`, { method: 'DELETE' });
  },

  getPendingPayments() {
    return fetchApi<{ data: AdmisiPayment[] }>('/admisi/admin/pending-payments');
  },

  verifyPaymentVA(vaId: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/payments/${vaId}/verify`, { method: 'POST' });
  },

  // Announcements
  getAnnouncements(sessionId?: number) {
    const qs = sessionId ? `?sessionId=${sessionId}` : '';
    return fetchApi<{ data: AdmisiAnnouncement[] }>(`/admisi/admin/announcements${qs}`);
  },

  createAnnouncement(data: { judul: string; isi: string; sessionId?: number }) {
    return fetchApi<{ message: string; announcementId: number }>('/admisi/admin/announcements', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  createAnnouncementForm(formData: FormData) {
    return fetchApi<{ message: string; announcementId: number }>('/admisi/admin/announcements', {
      method: 'POST',
      body: formData,
    });
  },

  updateAnnouncement(id: number, data: { judul?: string; isi?: string; isPinned?: boolean }) {
    return fetchApi<{ message: string }>(`/admisi/admin/announcements/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  updateAnnouncementForm(id: number, formData: FormData) {
    return fetchApi<{ message: string }>(`/admisi/admin/announcements/${id}`, {
      method: 'PUT',
      body: formData,
    });
  },

  deleteAnnouncement(id: number) {
    return fetchApi<{ message: string }>(`/admisi/admin/announcements/${id}`, { method: 'DELETE' });
  },

  // ─── TAHAPAN DINAMIS & APPROVAL ───────────────────────────────────
  getStages(sessionId: number) {
    return fetchApi<{ data: AdmisiAdminStage[] }>(`/admisi/admin/sessions/${sessionId}/stages`);
  },

  createStage(
    sessionId: number,
    data: {
      kode: string;
      namaTahap: string;
      deskripsi?: string;
      urutan?: number;
      isBypass?: boolean;
      isScorePublished?: boolean;
      tanggalMulai?: string;
      tanggalSelesai?: string;
      tanggalPengumuman?: string;
    },
  ) {
    return fetchApi<{ message: string; stageId: number }>(`/admisi/admin/sessions/${sessionId}/stages`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateStage(
    stageId: number,
    data: {
      namaTahap?: string;
      deskripsi?: string;
      urutan?: number;
      isBypass?: boolean;
      isScorePublished?: boolean;
      tanggalMulai?: string;
      tanggalSelesai?: string;
      tanggalPengumuman?: string;
    },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/stages/${stageId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  reorderStages(sessionId: number, stageIds: number[]) {
    return fetchApi<{ message: string }>(`/admisi/admin/sessions/${sessionId}/stages/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ stageIds }),
    });
  },

  getStageParticipants(stageId: number, query?: { status?: string; search?: string }) {
    const params = new URLSearchParams();
    if (query?.status) params.append('status', query.status);
    if (query?.search) params.append('search', query.search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<{ data: AdmisiStageParticipant[] }>(`/admisi/admin/stages/${stageId}/participants${qs}`);
  },

  evaluateStageParticipant(
    stageId: number,
    data: {
      applicationId: number;
      status: 'LULUS' | 'TIDAK_LULUS' | 'BYPASS' | 'MENUNGGU';
      score?: number;
      catatan?: string;
    },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/stages/${stageId}/evaluate`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  bulkEvaluateStage(
    stageId: number,
    evaluations: Array<{
      applicationId: number;
      status: 'LULUS' | 'TIDAK_LULUS' | 'BYPASS' | 'MENUNGGU';
      score?: number;
      catatan?: string;
    }>,
  ) {
    return fetchApi<{ message: string; count: number }>(`/admisi/admin/stages/${stageId}/bulk-evaluate`, {
      method: 'POST',
      body: JSON.stringify({ evaluations }),
    });
  },

  approveStagePleno(
    stageId: number,
    data: {
      stageRole: 'KOMITE' | 'WADIR1' | 'DIREKTUR';
      decision: 'APPROVED' | 'REJECTED';
      catatan?: string;
    },
  ) {
    return fetchApi<{ message: string; statusApproval: string }>(`/admisi/admin/stages/${stageId}/approve`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // ─── VERIFIKASI ADMINISTRASI & UKT ────────────────────────────────
  getVerifikasiList(query?: {
    sessionId?: number;
    status?: string;
    uktKategori?: string;
    isBiayaLunas?: boolean;
    search?: string;
  }) {
    const params = new URLSearchParams();
    if (query?.sessionId) params.append('sessionId', String(query.sessionId));
    if (query?.status) params.append('status', query.status);
    if (query?.uktKategori) params.append('uktKategori', query.uktKategori);
    if (query?.isBiayaLunas !== undefined) params.append('isBiayaLunas', String(query.isBiayaLunas));
    if (query?.search) params.append('search', query.search);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<{ data: AdmisiVerifikasiItem[] }>(`/admisi/admin/verifikasi-list${qs}`);
  },

  verifyAdministrasiDanUkt(
    applicationId: number,
    data: {
      status?: 'TERVERIFIKASI' | 'DITOLAK' | 'MENUNGGU_VERIFIKASI';
      uktKategori?: string;
      uktNominal?: number;
      catatanUkt?: string;
      catatanAdmin?: string;
      isBiayaPendaftaranLunas?: boolean;
    },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${applicationId}/verifikasi-ukt`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getApplicationReportGrades(applicationId: number) {
    return fetchApi<{
      data: Array<{
        id: number;
        applicationId: number;
        namaMapel: string;
        semester: number;
        nilai: string;
        catatan?: string | null;
      }>;
    }>(`/admisi/admin/applications/${applicationId}/grades`);
  },

  saveApplicationReportGrades(
    applicationId: number,
    grades: Array<{
      namaMapel: string;
      semester?: number;
      nilai: number;
      catatan?: string;
    }>,
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/applications/${applicationId}/grades`, {
      method: 'POST',
      body: JSON.stringify({ grades }),
    });
  },

  // ─── MUTASI / TRANSFER PRODI & JALUR ──────────────────────────────
  getTransferRequests(query?: { status?: string }) {
    const qs = query?.status ? `?status=${query.status}` : '';
    return fetchApi<{ data: AdmisiTransferRequestItem[] }>(`/admisi/admin/transfer-requests${qs}`);
  },

  processTransferRequest(
    requestId: number,
    data: {
      decision: 'APPROVED' | 'REJECTED';
      adminNotes?: string;
    },
  ) {
    return fetchApi<{ message: string }>(`/admisi/admin/transfer-requests/${requestId}/process`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  directTransfer(data: {
    applicationId: number;
    targetSessionId?: number;
    targetProdiIds?: number[];
    catatan?: string;
  }) {
    return fetchApi<{ message: string }>(`/admisi/admin/transfer-direct`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};
