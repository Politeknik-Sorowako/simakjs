import { API_URL, fetchApi } from '../utils/api';
import type { KopSurat } from './systemController';

export type KhsApprovalStatus = 'BELUM_DISETUJUI' | 'MENUNGGU_WADIR1' | 'DISAHKAN' | 'DICABUT';
export type KhsApprovalStage = 'kaprodi' | 'wadir1' | 'override_full';
export type KhsStatusFilter = 'all' | 'unsigned' | 'pending_wadir1' | 'signed' | 'revoked';

export interface ApprovalTrackingStep {
  stage: 'kaprodi' | 'wadir1';
  label: string;
  nama: string | null;
  jabatan: string | null;
  nuptk?: string | null;
  nip: string | null;
  approvedAtWITA: string | null;
  status: 'APPROVED' | 'PENDING' | 'REVOKED';
}

export interface SignatureInfo {
  status: 'VALID' | 'REVOKED' | 'TAMPERED' | 'NOT_FOUND';
  tenant?: string;
  docType?: string;
  verifyUuid?: string;
  namaMask?: string;
  nimMask?: string;
  prodi?: string;
  periodeNama?: string;
  signerNama?: string;
  signerJabatan?: string | null;
  signedAtWITA?: string;
  docHash?: string;
  docHashShort?: string;
  canDownloadSealedPdf?: boolean;
  approvalTracking?: ApprovalTrackingStep[];
  error?: string;
}

export interface KhsApprovalDetail {
  mahasiswaId: number;
  periodeId: string;
  status: KhsApprovalStatus;
  approvalStatus: KhsApprovalStatus;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiNuptk?: string | null;
  kaprodiNip: string | null;
  kaprodiApprovedAt: string | null;
  kaprodiApprovedAtWITA: string | null;
  wadir1Nama: string | null;
  wadir1Jabatan: string | null;
  wadir1Nuptk?: string | null;
  wadir1Nip: string | null;
  wadir1ApprovedAt: string | null;
  wadir1ApprovedAtWITA: string | null;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  isStale: boolean;
}

export interface SignKhsResult {
  status?: KhsApprovalStatus;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  /** QR hanya disertakan endpoint approval Tahap 2 / override; `getByRef` tidak mengembalikannya. */
  qrDataUrl?: string;
  approval?: KhsApprovalDetail;
}

export interface SealedKhsSnapshotResult {
  verifyUuid: string;
  verifyUrl: string;
  docHash: string;
  kid: string;
  signedAt: string;
  signedAtWITA: string;
  signerNama: string;
  signerJabatan: string | null;
  payloadSnapshot: Record<string, unknown>;
  kop: KopSurat;
  kopLogoDataUrl: string | null;
  pejabatFallback?: {
    kaprodi?: { nama: string; jabatan: string; nuptk?: string | null; nip: string | null };
    wadir1?: { nama: string; jabatan: string; nuptk?: string | null; nip: string | null };
  };
}

export interface SealedDocumentSnapshotResult extends SealedKhsSnapshotResult {
  docType: string;
}

export interface KhsSignStatusItem {
  mahasiswaId: number;
  nim: string;
  nama: string;
  programStudiId: number | null;
  prodiNama: string;
  approvalStatus: KhsApprovalStatus;
  signed: boolean;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiApprovedAt: string | null;
  wadir1Nama: string | null;
  wadir1Jabatan: string | null;
  wadir1ApprovedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  signedAt: string | null;
  verifyUuid: string | null;
}

export interface KhsSignStatusSummaryCounts {
  unsigned: number;
  pendingWadir1: number;
  signed: number;
  revoked: number;
}

export interface KhsSignStatusPage {
  data: KhsSignStatusItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  summaryCounts: KhsSignStatusSummaryCounts;
}

export interface BulkSignKhsResult {
  total: number;
  signedCount: number;
  approvedCount: number;
  stage: KhsApprovalStage;
  failedCount: number;
  failed: { mahasiswaId: number; error: string }[];
}

export interface BulkRevokeResult {
  total: number;
  revokedCount: number;
  failedCount: number;
  failed: { uuid: string; error: string }[];
}

export const documentSignatureController = {
  /**
   * Verifikasi publik (POST + token Turnstile sebagai antibot).
   * Membaca body langsung karena backend mengembalikan 404/410 dengan status JSON.
   */
  verifyPublic: async (uuid: string, turnstileToken = ''): Promise<SignatureInfo> => {
    const res = await fetch(`${API_URL}/document-signatures/verify`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, turnstileToken }),
    });
    const data = (await res.json().catch(() => null)) as SignatureInfo | null;
    if (data && typeof data.status === 'string') return data;
    return { status: 'NOT_FOUND', error: data?.error };
  },
  /**
   * Membuka snapshot KHS tersegel dari luar sistem (tanpa login) dengan konfirmasi NIM.
   */
  unlockPublicKhsSnapshot: async (uuid: string, nim: string, turnstileToken = ''): Promise<SealedKhsSnapshotResult> => {
    const res = await fetch(`${API_URL}/document-signatures/verify/khs-snapshot`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, nim, turnstileToken }),
    });
    const data = (await res.json().catch(() => null)) as (SealedKhsSnapshotResult & { error?: string }) | null;
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal membuka rincian KHS tersegel.');
    }
    if (!data) {
      throw new Error('Respons server kosong.');
    }
    return data;
  },
  /** Membuka snapshot dokumen tersegel generik (semua jenis) dengan konfirmasi identitas. */
  unlockPublicSnapshot: async (
    uuid: string,
    confirmValue: string,
    turnstileToken = '',
  ): Promise<SealedDocumentSnapshotResult> => {
    const res = await fetch(`${API_URL}/document-signatures/verify/snapshot`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, confirmValue, turnstileToken }),
    });
    const data = (await res.json().catch(() => null)) as (SealedDocumentSnapshotResult & { error?: string }) | null;
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal membuka rincian dokumen tersegel.');
    }
    if (!data) {
      throw new Error('Respons server kosong.');
    }
    return data;
  },
  approveKhs: (mhsId: number, periodeId: string, stage?: KhsApprovalStage) =>
    fetchApi<SignKhsResult>(`/document-signatures/khs/${mhsId}/${periodeId}/sign`, {
      method: 'POST',
      body: stage ? JSON.stringify({ stage }) : undefined,
    }),
  signKhs: (mhsId: number, periodeId: string, stage?: KhsApprovalStage) =>
    documentSignatureController.approveKhs(mhsId, periodeId, stage),
  getByRef: (mhsId: number, periodeId: string) =>
    fetchApi<KhsApprovalDetail | null>(`/document-signatures/khs/${mhsId}/${periodeId}`),
  listSignStatus: (params: {
    periodeId: string;
    programStudiId?: number;
    search?: string;
    status?: KhsStatusFilter;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams({ periodeId: params.periodeId });
    if (params.programStudiId) qs.set('programStudiId', String(params.programStudiId));
    if (params.search) qs.set('search', params.search);
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return fetchApi<KhsSignStatusPage>(`/document-signatures/khs/sign-status?${qs}`);
  },
  approveBulkKhs: (periodeId: string, mahasiswaIds: number[], stage?: KhsApprovalStage) =>
    fetchApi<BulkSignKhsResult>('/document-signatures/khs/bulk-sign', {
      method: 'POST',
      body: JSON.stringify({ periodeId, mahasiswaIds, ...(stage ? { stage } : {}) }),
    }),
  signBulkKhs: (periodeId: string, mahasiswaIds: number[], stage?: KhsApprovalStage) =>
    documentSignatureController.approveBulkKhs(periodeId, mahasiswaIds, stage),
  bulkRevokeSignatures: (uuids: string[], reason: string) =>
    fetchApi<BulkRevokeResult>('/document-signatures/bulk-revoke', {
      method: 'POST',
      body: JSON.stringify({ uuids, reason }),
    }),
};
