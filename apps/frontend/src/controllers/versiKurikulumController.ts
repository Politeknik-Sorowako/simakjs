import { fetchApi } from '../utils/api';

export type VersiStatus = 'draft' | 'diajukan' | 'diperiksa' | 'disetujui' | 'ditolak' | 'dibatalkan';

export interface VersiKurikulum {
  id: number;
  kurikulumId: number;
  programStudiId: number;
  nomor: string;
  status: VersiStatus;
  catatanPengajuan?: string | null;
  alasanTolak?: string | null;
  snapshotJson?: unknown;
  tteUuid?: string | null;
  diajukanOleh?: number | null;
  diajukanAt?: string | null;
  disetujuiOleh?: number | null;
  disetujuiAt?: string | null;
  createdAt: string;
  statusLog?: {
    id: number;
    dariStatus: VersiStatus | null;
    keStatus: VersiStatus;
    alasan?: string | null;
    createdAt: string;
  }[];
}

export interface VersiCompareResult {
  a: { id: number; nomor: string; status: VersiStatus };
  b: { id: number; nomor: string; status: VersiStatus };
  diff: Record<'profilLulusan' | 'cpl' | 'cpmk' | 'rps', { added: string[]; removed: string[]; changed: string[] }>;
}

export const versiKurikulumController = {
  async getList(params: { kurikulumId?: number; prodiId?: number }): Promise<VersiKurikulum[]> {
    const q = new URLSearchParams();
    if (params.kurikulumId) q.append('kurikulumId', String(params.kurikulumId));
    if (params.prodiId) q.append('prodiId', String(params.prodiId));
    return fetchApi<VersiKurikulum[]>(`/versi-kurikulum?${q.toString()}`);
  },

  async getById(id: number): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>(`/versi-kurikulum/${id}`);
  },

  async createDraft(data: { kurikulumId: number; nomor?: string; catatanPengajuan?: string }): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>('/versi-kurikulum', { method: 'POST', body: JSON.stringify(data) });
  },

  async ajukan(id: number, catatan?: string): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>(`/versi-kurikulum/${id}/ajukan`, {
      method: 'POST',
      body: JSON.stringify({ catatan }),
    });
  },

  async setujui(id: number, catatan?: string): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>(`/versi-kurikulum/${id}/setujui`, {
      method: 'POST',
      body: JSON.stringify({ catatan }),
    });
  },

  async tolak(id: number, alasan: string): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>(`/versi-kurikulum/${id}/tolak`, {
      method: 'POST',
      body: JSON.stringify({ alasan }),
    });
  },

  async batalkan(id: number, alasan?: string): Promise<VersiKurikulum> {
    return fetchApi<VersiKurikulum>(`/versi-kurikulum/${id}/batalkan`, {
      method: 'POST',
      body: JSON.stringify({ alasan }),
    });
  },

  async compare(idA: number, idB: number): Promise<VersiCompareResult> {
    return fetchApi<VersiCompareResult>(`/versi-kurikulum/compare?idA=${idA}&idB=${idB}`);
  },
};
