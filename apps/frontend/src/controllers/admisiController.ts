import { User } from '../contexts/AuthContext';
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
  npsn?: string;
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

export interface AdmisiStageTimelineItem {
  stageId: number;
  kode: string;
  namaTahap: string;
  urutan: number;
  isBypass: boolean;
  status: string;
  score: number | null;
  catatan: string | null;
  tanggalMulai?: string | null;
  tanggalSelesai?: string | null;
  tanggalPengumuman?: string | null;
  isPublished: boolean;
  isDirekturApproved: boolean;
  isAnnounceTime: boolean;
}

export interface AdmisiProdiChoice {
  id: number;
  prodiId: number;
  urutanPilihan: number;
  namaProdi: string;
  kodeProdi?: string;
  jenjang?: string;
}

interface AdmisiApplicationDetail extends AdmisiApplication {
  session: {
    nama: string;
    kode: string;
    periodeId?: string | null;
    periodeNama?: string | null;
    tanggalMulai: string;
    tanggalTutup: string;
    tanggalVerif?: string;
    tanggalUjian?: string;
    tanggalPengumuman?: string;
  } | null;
  prodiPilihan1Data: { nama: string; jenjang?: string } | null;
  prodiPilihan2Data: { nama: string; jenjang?: string } | null;
  prodiChoices?: AdmisiProdiChoice[];
  uktKategori?: string;
  uktNominal?: number | string;
  catatanUkt?: string;
  catatanAdmin?: string;
  isFree: boolean;
  documents: AdmisiDocument[];
  finalScore?: number;
  nimDiterbitkan?: string;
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

interface AdmisiBank {
  id: number;
  kode: string;
  nama: string;
  isMidtrans: boolean;
}

interface AdmisiPayment {
  id: number;
  applicationId: number;
  bankId?: number;
  nominal: number;
  status: string;
  isPaid?: boolean;
  vaNumber?: string;
  nama?: string;
  vaBankId?: number;
  buktiLink?: string;
  createdAt?: string;
}

interface AdmisiVAResponse {
  isPaid: boolean;
  vaNumber: string;
  nama?: string;
  vaBankId: number;
  nominal: number;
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

export const admisiController = {
  // Calon Mahasiswa - Auth
  register(email: string, password: string, nama: string, turnstileToken?: string, hpField?: string) {
    return fetchApi<User>('/admisi/register', {
      method: 'POST',
      requireAuth: false,
      body: JSON.stringify({
        email,
        password,
        nama,
        ...(turnstileToken ? { turnstileToken } : {}),
        ...(hpField ? { hpField } : {}),
      }),
    });
  },

  // Profil Biodata Terpusat (Reusable across sessions)
  getProfile() {
    return fetchApi<{ data: Record<string, unknown> }>('/admisi/profile');
  },

  updateProfile(data: Record<string, unknown>) {
    return fetchApi<{ message: string; data: Record<string, unknown> }>('/admisi/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  // Sesi
  getActiveSessions() {
    return fetchApi<{ data: AdmisiSession[] }>('/admisi/sessions', { requireAuth: false });
  },

  getSessionProdis(sessionId: number) {
    return fetchApi<{ data: AdmisiSessionProdi[] }>(`/admisi/sessions/${sessionId}/prodis`, { requireAuth: false });
  },

  // Aplikasi
  createApplication(data: { sessionId: number; prodiPilihan1?: number; prodiPilihan2?: number; prodiIds?: number[] }) {
    return fetchApi<{ message: string; applicationId: number; noPendaftar: string }>('/admisi/apply', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getMyApplications() {
    return fetchApi<{ data: AdmisiApplication[] }>('/admisi/applications');
  },

  getApplicationDetail(id: number) {
    return fetchApi<{ data: AdmisiApplicationDetail }>(`/admisi/applications/${id}`);
  },

  updateApplication(id: number, data: Record<string, unknown>) {
    return fetchApi<{ message: string }>(`/admisi/applications/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  submitApplication(id: number) {
    return fetchApi<{ message: string; status: string }>(`/admisi/applications/${id}/submit`, {
      method: 'POST',
    });
  },

  // Dokumen
  getDocuments(applicationId: number) {
    return fetchApi<{ data: AdmisiDocument[] }>(`/admisi/applications/${applicationId}/documents`);
  },

  uploadDocument(applicationId: number, formData: FormData) {
    return fetchApi<{ message: string; documentId: number }>(`/admisi/applications/${applicationId}/documents`, {
      method: 'POST',
      body: formData,
    });
  },

  submitDocumentLink(applicationId: number, data: { requirementId: number; fileLink: string }) {
    return fetchApi<{ message: string; documentId: number }>(`/admisi/applications/${applicationId}/documents/link`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  deleteDocument(documentId: number) {
    return fetchApi<{ message: string }>(`/admisi/documents/${documentId}`, { method: 'DELETE' });
  },

  getDocumentRequirements(sessionId?: number) {
    const qs = sessionId ? `?sessionId=${sessionId}` : '';
    return fetchApi<{ data: AdmisiDocumentRequirement[] }>(`/admisi/document-requirements${qs}`);
  },

  // Daftar Ulang
  submitPayment(applicationId: number, data: { nominal: number; bankAsal?: string; namaPengirim?: string }) {
    return fetchApi<{ message: string; paymentId: number }>(
      `/admisi/applications/${applicationId}/re-registration/payment`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
    );
  },

  getAnnouncements(sessionId?: number) {
    const qs = sessionId ? `?sessionId=${sessionId}` : '';
    return fetchApi<{ data: AdmisiAnnouncement[] }>(`/admisi/announcements${qs}`);
  },

  getActiveBanks() {
    return fetchApi<{ data: AdmisiBank[] }>('/admisi/payment/banks');
  },

  generateVA(applicationId: number, vaBankId: number) {
    return fetchApi<{ message: string; data: AdmisiVAResponse }>(
      `/admisi/applications/${applicationId}/payment/generate-va`,
      {
        method: 'POST',
        body: JSON.stringify({ vaBankId }),
      },
    );
  },

  getPaymentStatus(applicationId: number) {
    return fetchApi<{ data: AdmisiPayment[] }>(`/admisi/applications/${applicationId}/payment/status`);
  },

  getTimeline(applicationId: number) {
    return fetchApi<{ data: AdmisiStageTimelineItem[] }>(`/admisi/applications/${applicationId}/stages`);
  },

  submitTransferRequest(
    applicationId: number,
    data: {
      tipe: 'PINDAH_PRODI' | 'PINDAH_JALUR' | 'PINDAH_KEDUANYA';
      targetSessionId?: number;
      targetProdiIds?: number[];
      alasan: string;
    },
  ) {
    return fetchApi<{ message: string; requestId: number }>(`/admisi/applications/${applicationId}/transfer-request`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // ─── WILAYAH & KODE POS SUGGESTION ──────────────────────────────
  getWilayahProvinces() {
    return fetchApi<{ data: { id: string; name: string }[] }>('/admisi/wilayah/provinsi');
  },

  getWilayahRegencies(query?: string, provinceId?: string) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (provinceId) params.set('provinceId', provinceId);
    return fetchApi<{ data: { id: string; name: string; provinceId: string; provinceName: string }[] }>(
      `/admisi/wilayah/kabupaten?${params.toString()}`,
    );
  },

  getWilayahDistricts(kabupaten: string) {
    const params = new URLSearchParams({ kabupaten });
    return fetchApi<{ data: { id: string; name: string }[] }>(`/admisi/wilayah/kecamatan?${params.toString()}`);
  },

  getWilayahVillages(kabupaten: string, kecamatan: string) {
    const params = new URLSearchParams({ kabupaten, kecamatan });
    return fetchApi<{ data: { id: string; name: string; postalCode?: string }[] }>(
      `/admisi/wilayah/kelurahan?${params.toString()}`,
    );
  },

  searchWilayahQuick(query: string) {
    const params = new URLSearchParams({ q: query });
    return fetchApi<{
      data: { kelurahan: string; kecamatan: string; kabupaten: string; provinsi: string; kodePos?: string }[];
    }>(`/admisi/wilayah/search?${params.toString()}`);
  },

  // ─── SEKOLAH & NPSN SUGGESTION (KEMENDIKBUD) ──────────────────────
  searchSekolah(query: string) {
    const params = new URLSearchParams({ q: query });
    return fetchApi<{
      data: {
        npsn: string;
        nama: string;
        bentuk: string;
        status: 'Negeri' | 'Swasta';
        alamat?: string;
        kecamatan?: string;
        kabupatenKota: string;
        provinsi: string;
      }[];
    }>(`/admisi/sekolah/search?${params.toString()}`);
  },
};
