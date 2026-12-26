import { fetchApi } from '../utils/api';

export type PaymentKategori = 'ukt' | 'pmb_pendaftaran' | 'pmb_daftar_ulang';
export type JenisTransaksiRefType = 'tagihan' | 'application' | 'mahasiswa' | 'none';
export type JenisTransaksiKelompok = 'ukt' | 'pmb' | 'lainnya';

export interface RekeningPembayaran {
  id: number;
  kategori: PaymentKategori;
  namaRekening: string;
  nomorRekening: string;
  bank: string;
  merchantId: string | null;
  vaPrefix: string | null;
  providerId: number | null;
  provider?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RekeningPembayaranInput {
  kategori: PaymentKategori;
  namaRekening: string;
  nomorRekening: string;
  bank: string;
  merchantId?: string | null;
  vaPrefix?: string | null;
  providerId?: number | null;
  isActive?: boolean;
}

export interface JenisTransaksi {
  id: number;
  kode: string;
  nama: string;
  refType: JenisTransaksiRefType;
  kelompok: JenisTransaksiKelompok;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface JenisTransaksiInput {
  kode?: string;
  nama: string;
  refType?: JenisTransaksiRefType;
  kelompok?: JenisTransaksiKelompok;
  isActive?: boolean;
}

export interface StatementImportRowResult {
  row: number;
  tanggal: string | null;
  vaNumber: string | null;
  nominal: number | null;
  direction: string | null;
  status: string | null;
  berita: string | null;
  classification: 'matched' | 'unmatched' | 'mismatch' | 'error';
  message: string;
  matchedOrderId: number | null;
}

export interface StatementImportSummary {
  importId: number;
  rekeningId: number;
  fileName: string | null;
  totalRows: number;
  matched: number;
  unmatched: number;
  mismatch: number;
  error: number;
  results: StatementImportRowResult[];
}

export interface StatementImportHistoryItem {
  id: number;
  rekeningId: number | null;
  fileName: string | null;
  totalRows: number;
  matchedCount: number;
  unmatchedCount: number;
  mismatchCount: number;
  errorCount: number;
  importedBy: number | null;
  createdAt: string;
}

export const rekeningController = {
  async getAll(): Promise<{ success: boolean; data: RekeningPembayaran[] }> {
    return fetchApi<{ success: boolean; data: RekeningPembayaran[] }>('/keuangan/rekening');
  },

  async create(input: RekeningPembayaranInput): Promise<{ message: string; data: RekeningPembayaran }> {
    return fetchApi<{ message: string; data: RekeningPembayaran }>('/keuangan/rekening', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async update(
    id: number,
    input: Partial<RekeningPembayaranInput>,
  ): Promise<{ message: string; data: RekeningPembayaran }> {
    return fetchApi<{ message: string; data: RekeningPembayaran }>(`/keuangan/rekening/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async delete(id: number): Promise<{ message: string; data: RekeningPembayaran }> {
    return fetchApi<{ message: string; data: RekeningPembayaran }>(`/keuangan/rekening/${id}`, {
      method: 'DELETE',
    });
  },
};

export const statementImportController = {
  async import(input: {
    rekeningId: number;
    fileName?: string;
    content: string;
  }): Promise<{ message: string; data: StatementImportSummary }> {
    return fetchApi<{ message: string; data: StatementImportSummary }>('/keuangan/statement-import', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getHistory(rekeningId?: number): Promise<{ success: boolean; data: StatementImportHistoryItem[] }> {
    const qs = rekeningId ? `?rekeningId=${rekeningId}` : '';
    return fetchApi<{ success: boolean; data: StatementImportHistoryItem[] }>(`/keuangan/statement-imports${qs}`);
  },
};

export const jenisTransaksiController = {
  async getAll(): Promise<{ success: boolean; data: JenisTransaksi[] }> {
    return fetchApi<{ success: boolean; data: JenisTransaksi[] }>('/keuangan/jenis-transaksi');
  },

  async create(input: JenisTransaksiInput): Promise<{ message: string; data: JenisTransaksi }> {
    return fetchApi<{ message: string; data: JenisTransaksi }>('/keuangan/jenis-transaksi', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async update(id: number, input: Partial<JenisTransaksiInput>): Promise<{ message: string; data: JenisTransaksi }> {
    return fetchApi<{ message: string; data: JenisTransaksi }>(`/keuangan/jenis-transaksi/${id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async delete(id: number): Promise<{ message: string; data: JenisTransaksi }> {
    return fetchApi<{ message: string; data: JenisTransaksi }>(`/keuangan/jenis-transaksi/${id}`, {
      method: 'DELETE',
    });
  },
};
