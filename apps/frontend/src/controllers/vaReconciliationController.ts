import { fetchApi } from '../utils/api';

export type PaymentKategori = 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';

export interface VaAllocationItem {
  id: number;
  vaNumber: string;
  mahasiswaId: number | null;
  applicationId: number | null;
  kategori: PaymentKategori;
  rekeningId: number | null;
  status: 'active' | 'released';
  createdAt: string;
  updatedAt: string;
  nim: string | null;
  namaMahasiswa: string | null;
  noPendaftar: string | null;
  namaPendaftar: string | null;
  namaRekening: string | null;
}

export interface VaAllocationImportRowResult {
  row: number;
  vaNumber: string | null;
  nim: string | null;
  noPendaftar: string | null;
  kategori: string | null;
  status: 'created' | 'reactivated' | 'error';
  message: string;
}

export interface VaAllocationImportSummary {
  totalRows: number;
  created: number;
  reactivated: number;
  failed: number;
  results: VaAllocationImportRowResult[];
}

export interface ReconciliationItem {
  id: number;
  rekeningId: number | null;
  tanggal: string;
  saldoAwal: number;
  totalMasuk: number;
  totalKeluar: number;
  totalSistem: number;
  selisih: number;
  matchedCount: number;
  unmatchedCount: number;
  mismatchCount: number;
  status: 'matched' | 'unmatched' | 'mismatch';
  catatan: string | null;
  createdAt: string;
  updatedAt: string;
  namaRekening: string | null;
  kategoriRekening: PaymentKategori | null;
  bankRekening: string | null;
}

export interface UnmatchedQueueItem {
  source: 'statement' | 'callback';
  id: number;
  rekeningId: number | null;
  tanggal: string | null;
  vaNumber: string | null;
  nominal: number | null;
  status: string;
  message: string | null;
  matchedOrderId: number | null;
  createdAt: string;
}

export const vaAllocationController = {
  async getAll(filter?: { search?: string; status?: string; kategori?: string }): Promise<{
    success: boolean;
    data: VaAllocationItem[];
  }> {
    const params = new URLSearchParams();
    if (filter?.search) params.set('search', filter.search);
    if (filter?.status && filter.status !== 'all') params.set('status', filter.status);
    if (filter?.kategori && filter.kategori !== 'all') params.set('kategori', filter.kategori);
    const qs = params.toString();
    return fetchApi<{ success: boolean; data: VaAllocationItem[] }>(`/keuangan/va-allocations${qs ? `?${qs}` : ''}`);
  },

  async create(input: {
    vaNumber: string;
    nim?: string | null;
    noPendaftar?: string | null;
    kategori?: PaymentKategori | null;
    rekeningId?: number | null;
  }): Promise<{ message: string; data: VaAllocationItem }> {
    return fetchApi<{ message: string; data: VaAllocationItem }>('/keuangan/va-allocations', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async importCsv(input: {
    content: string;
    fileName?: string;
    rekeningId?: number | null;
    kategori?: PaymentKategori | null;
  }): Promise<{ message: string; data: VaAllocationImportSummary }> {
    return fetchApi<{ message: string; data: VaAllocationImportSummary }>('/keuangan/va-allocations/import', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async release(id: number): Promise<{ message: string; data: VaAllocationItem }> {
    return fetchApi<{ message: string; data: VaAllocationItem }>(`/keuangan/va-allocations/${id}/release`, {
      method: 'POST',
    });
  },
};

export const reconciliationController = {
  async getAll(filter?: { tanggal?: string; rekeningId?: number; status?: string }): Promise<{
    success: boolean;
    data: ReconciliationItem[];
  }> {
    const params = new URLSearchParams();
    if (filter?.tanggal) params.set('tanggal', filter.tanggal);
    if (filter?.rekeningId) params.set('rekeningId', String(filter.rekeningId));
    if (filter?.status && filter.status !== 'all') params.set('status', filter.status);
    const qs = params.toString();
    return fetchApi<{ success: boolean; data: ReconciliationItem[] }>(`/keuangan/reconciliations${qs ? `?${qs}` : ''}`);
  },

  async run(input: { tanggal?: string; rekeningId?: number | null }): Promise<{
    message: string;
    data: ReconciliationItem[];
  }> {
    return fetchApi<{ message: string; data: ReconciliationItem[] }>('/keuangan/reconciliations/run', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getUnmatchedQueue(): Promise<{ success: boolean; data: UnmatchedQueueItem[] }> {
    return fetchApi<{ success: boolean; data: UnmatchedQueueItem[] }>('/keuangan/reconciliations/unmatched-queue');
  },

  async matchRow(id: number, orderId?: string): Promise<{ message: string; data: unknown }> {
    return fetchApi<{ message: string; data: unknown }>(`/keuangan/reconciliations/rows/${id}/match`, {
      method: 'POST',
      body: JSON.stringify(orderId ? { orderId } : {}),
    });
  },

  async unmatchRow(id: number): Promise<{ message: string; data: unknown }> {
    return fetchApi<{ message: string; data: unknown }>(`/keuangan/reconciliations/rows/${id}/unmatch`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
};
