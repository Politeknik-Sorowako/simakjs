import { fetchApi } from '../utils/api';
import { PaginatedResponse } from './prodiController';

export interface PaymentOrder {
  id: number;
  orderId: string;
  kategori: 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  nominal: number;
  metodePembayaran: 'qris' | 'va' | 'transfer_manual' | 'kasir';
  channelKode?: string | null;
  status: 'pending' | 'paid' | 'expired' | 'failed' | 'rejected';
  qrString?: string | null;
  vaNumber?: string | null;
  buktiBayarUrl?: string | null;
  catatanPembayar?: string | null;
  catatanVerifikasi?: string | null;
  verifiedAt?: string | null;
  paidAt?: string | null;
  expiredAt?: string | null;
  createdAt: string;
  tagihanId?: number | null;
  applicationId?: number | null;
  mahasiswa?: {
    id: number;
    nim: string;
    nama: string;
  } | null;
  application?: {
    id: number;
    noPendaftar: string;
    namaLengkap: string;
  } | null;
  verifier?: {
    id: number;
    nama: string;
  } | null;
}

export interface CreateOrderInput {
  kategori: 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
  nominal: number;
  metodePembayaran: 'qris' | 'va' | 'transfer_manual' | 'kasir';
  channelKode?: string;
  tagihanId?: number;
  terminKe?: number;
  applicationId?: number;
  catatanPembayar?: string;
  buktiBayarUrl?: string;
}

export interface CashFlowSummary {
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;
  totalTransaksi: number;
  avgTransaksi: number;
  breakdownKategori: Array<{
    kategori: string;
    nominal: number;
    count: number;
  }>;
  breakdownMetode: Array<{
    metode: string;
    channel: string;
    nominal: number;
    count: number;
  }>;
}

export interface CashFlowTrendItem {
  tanggal: string;
  nominal: number;
  count: number;
}

export const paymentController = {
  async createOrder(input: CreateOrderInput): Promise<{ message: string; data: PaymentOrder }> {
    return fetchApi<{ message: string; data: PaymentOrder }>('/payments/orders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getStatus(orderId: string): Promise<{ data: PaymentOrder }> {
    return fetchApi<{ data: PaymentOrder }>(`/payments/orders/${orderId}`);
  },

  async submitManualProof(
    orderId: string,
    buktiBayarUrl: string,
    catatan?: string,
  ): Promise<{ message: string; data: PaymentOrder }> {
    return fetchApi<{ message: string; data: PaymentOrder }>(`/payments/orders/${orderId}/manual-proof`, {
      method: 'POST',
      body: JSON.stringify({ buktiBayarUrl, catatan }),
    });
  },

  async simulateSuccess(orderId: string): Promise<{ message: string; data: PaymentOrder }> {
    return fetchApi<{ message: string; data: PaymentOrder }>(`/payments/orders/${orderId}/simulate-success`, {
      method: 'POST',
    });
  },

  // ─── ADMIN VERIFICATION ───────────────────────────────────────────────

  async getVerificationQueue(params?: {
    page?: number;
    limit?: number;
    search?: string;
    kategori?: string;
    status?: string;
  }): Promise<PaginatedResponse<PaymentOrder>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.append('page', String(params.page));
    if (params?.limit) qs.append('limit', String(params.limit));
    if (params?.search) qs.append('search', params.search);
    if (params?.kategori) qs.append('kategori', params.kategori);
    if (params?.status) qs.append('status', params.status);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApi<PaginatedResponse<PaymentOrder>>(`/keuangan/verification-queue${queryStr}`);
  },

  async approveVerification(orderId: string, catatan?: string): Promise<{ message: string; data: PaymentOrder }> {
    return fetchApi<{ message: string; data: PaymentOrder }>(`/keuangan/verification/${orderId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ catatan }),
    });
  },

  async rejectVerification(orderId: string, alasan: string): Promise<{ message: string; data: PaymentOrder }> {
    return fetchApi<{ message: string; data: PaymentOrder }>(`/keuangan/verification/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ alasan }),
    });
  },

  // ─── CASH FLOW REPORT ─────────────────────────────────────────────────

  async getCashFlowSummary(params?: {
    startDate?: string;
    endDate?: string;
    kategori?: string;
    metode?: string;
  }): Promise<CashFlowSummary> {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.append('startDate', params.startDate);
    if (params?.endDate) qs.append('endDate', params.endDate);
    if (params?.kategori) qs.append('kategori', params.kategori);
    if (params?.metode) qs.append('metode', params.metode);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApi<CashFlowSummary>(`/keuangan/cash-flow/summary${queryStr}`);
  },

  async getCashFlowTrend(params?: {
    startDate?: string;
    endDate?: string;
    kategori?: string;
  }): Promise<CashFlowTrendItem[]> {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.append('startDate', params.startDate);
    if (params?.endDate) qs.append('endDate', params.endDate);
    if (params?.kategori) qs.append('kategori', params.kategori);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApi<CashFlowTrendItem[]>(`/keuangan/cash-flow/trend${queryStr}`);
  },

  async getCashFlowLedger(params?: {
    startDate?: string;
    endDate?: string;
    kategori?: string;
    metode?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<PaymentOrder>> {
    const qs = new URLSearchParams();
    if (params?.startDate) qs.append('startDate', params.startDate);
    if (params?.endDate) qs.append('endDate', params.endDate);
    if (params?.kategori) qs.append('kategori', params.kategori);
    if (params?.metode) qs.append('metode', params.metode);
    if (params?.search) qs.append('search', params.search);
    if (params?.page) qs.append('page', String(params.page));
    if (params?.limit) qs.append('limit', String(params.limit));
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return fetchApi<PaginatedResponse<PaymentOrder>>(`/keuangan/cash-flow/ledger${queryStr}`);
  },
};
