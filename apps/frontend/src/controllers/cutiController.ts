import { fetchApi } from '../utils/api';
import { Mahasiswa } from './mahasiswaController';
import { PaginatedResponse } from './prodiController';

export interface LampiranStatus {
  id: number;
  jenis: 'sk' | 'pendukung';
  fileName: string;
  fileSize: number;
  fileType: string;
  keterangan?: string | null;
  createdAt: string;
}

export interface CutiRequest {
  id: number;
  mahasiswaId: number;
  periodeId: string;
  alasan: string;
  status: 'pending' | 'disetujui_pa' | 'disetujui_keuangan' | 'disetujui_prodi' | 'ditolak' | 'kembali_aktif';
  semesterMulaiCuti?: string | null;
  semesterBerakhirCuti?: string | null;
  catatan?: string | null;
  noSuratIzin?: string | null;
  tanggalSuratIzin?: string | null;
  mahasiswa?: Mahasiswa;
  periodeAkademik?: { id: string; nama: string };
  lampiran?: LampiranStatus[];
  createdAt: string;
}

export interface MahasiswaCuti extends Mahasiswa {
  pengajuanCuti?: CutiRequest[];
}

export interface SemesterOption {
  id: string;
  label: string;
}

export function formatSemesterLabel(kode: string, existingName?: string): string {
  if (existingName) return `${existingName} (${kode})`;
  if (!/^\d{4}[12]$/.test(kode)) return kode;
  const tahun = parseInt(kode.slice(0, 4), 10);
  const sem = kode.slice(4) === '1' ? 'Ganjil' : 'Genap';
  return `${tahun}/${tahun + 1} ${sem} (${kode})`;
}

export function nextSemesterCode(kode: string): string {
  if (!kode || !/^\d{4}[12]$/.test(kode)) return '';
  const tahun = parseInt(kode.slice(0, 4), 10);
  const semester = parseInt(kode.slice(4), 10);
  return semester === 1 ? `${tahun}2` : `${tahun + 1}1`;
}

export function hitungDurasiSemester(mulai?: string | null, berakhir?: string | null): number {
  if (!mulai || !/^\d{4}[12]$/.test(mulai)) return 1;
  const end = berakhir && /^\d{4}[12]$/.test(berakhir) ? berakhir : mulai;
  const idx = (p: string) => parseInt(p.slice(0, 4), 10) * 2 + parseInt(p.slice(4), 10);
  return Math.max(1, idx(end) - idx(mulai) + 1);
}

export function buildSemesterOptions(
  masterPeriods: Array<{ id: string; nama: string }> | undefined,
  extraCodes: Array<string | null | undefined> = [],
): SemesterOption[] {
  const map = new Map<string, string>();
  for (const p of masterPeriods || []) {
    if (/^\d{4}[12]$/.test(p.id)) {
      map.set(p.id, formatSemesterLabel(p.id, p.nama));
    }
  }
  const seedCodes = [...map.keys(), ...extraCodes.filter((c): c is string => !!c && /^\d{4}[12]$/.test(c))];
  if (seedCodes.length > 0) {
    const highest = [...seedCodes].sort().at(-1)!;
    let cursor = highest;
    for (let i = 0; i < 5; i++) {
      cursor = nextSemesterCode(cursor);
      if (cursor && !map.has(cursor)) {
        map.set(cursor, formatSemesterLabel(cursor));
      }
    }
  }
  for (const code of extraCodes) {
    if (code && /^\d{4}[12]$/.test(code) && !map.has(code)) {
      map.set(code, formatSemesterLabel(code));
    }
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([id, label]) => ({ id, label }));
}

export const cutiController = {
  async getAll(
    page?: number,
    limit?: number,
    periodeId?: string,
    status?: string,
  ): Promise<PaginatedResponse<CutiRequest>> {
    const params = new URLSearchParams();
    if (page) params.append('page', String(page));
    if (limit) params.append('limit', String(limit));
    if (periodeId) params.append('periodeId', periodeId);
    if (status) params.append('status', status);
    const queryString = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<PaginatedResponse<CutiRequest>>(`/cuti${queryString}`);
  },

  async getById(id: number): Promise<CutiRequest> {
    return fetchApi<CutiRequest>(`/cuti/${id}`);
  },

  async create(data: {
    periodeId: string;
    alasan: string;
    semesterMulaiCuti?: string;
    semesterBerakhirCuti?: string;
  }): Promise<CutiRequest> {
    return fetchApi<CutiRequest>('/cuti', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async inputByAdmin(data: {
    mahasiswaId: number;
    periodeId: string;
    alasan: string;
    semesterMulaiCuti?: string;
    semesterBerakhirCuti?: string;
    noSuratIzin?: string;
    tanggalSuratIzin?: string;
  }): Promise<CutiRequest> {
    return fetchApi<CutiRequest>('/cuti/input', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async update(
    id: number,
    data: {
      periodeId?: string;
      alasan?: string;
      semesterMulaiCuti?: string | null;
      semesterBerakhirCuti?: string | null;
      noSuratIzin?: string | null;
      tanggalSuratIzin?: string | null;
      catatan?: string | null;
    },
  ): Promise<CutiRequest> {
    return fetchApi<CutiRequest>(`/cuti/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async listLampiran(id: number): Promise<LampiranStatus[]> {
    return fetchApi<LampiranStatus[]>(`/cuti/${id}/lampiran`);
  },

  async uploadLampiran(
    id: number,
    file: File,
    jenis: 'sk' | 'pendukung',
    keterangan?: string,
  ): Promise<LampiranStatus> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('jenis', jenis);
    if (keterangan) formData.append('keterangan', keterangan);
    return fetchApi<LampiranStatus>(`/cuti/${id}/lampiran`, {
      method: 'POST',
      body: formData,
    });
  },

  async deleteLampiran(id: number, lampiranId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/cuti/${id}/lampiran/${lampiranId}`, {
      method: 'DELETE',
    });
  },

  async openLampiran(id: number, lampiranId: number): Promise<void> {
    const { API_URL } = await import('../utils/api');
    const res = await fetch(`${API_URL}/cuti/${id}/lampiran/${lampiranId}/file`, {
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error('Gagal mengunduh atau membuka lampiran');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    // Lepaskan object URL setelah tab baru sempat memuat berkas.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },

  async approve(
    id: number,
    data: {
      action: 'approve' | 'reject';
      catatan?: string;
      noSuratIzin?: string;
      tanggalSuratIzin?: string;
      semesterMulaiCuti?: string;
      semesterBerakhirCuti?: string;
    },
  ): Promise<CutiRequest> {
    return fetchApi<CutiRequest>(`/cuti/${id}/approve`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async perpanjang(
    id: number,
    data: {
      semesterBerakhirBaru: string;
      noSuratIzin?: string | null;
      tanggalSuratIzin?: string | null;
      catatan?: string | null;
    },
  ): Promise<{ message: string; data: CutiRequest }> {
    return fetchApi<{ message: string; data: CutiRequest }>(`/cuti/${id}/perpanjang`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async aktifKembali(id: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/cuti/${id}/aktif-kembali`, {
      method: 'PUT',
    });
  },

  async getMahasiswaCuti(
    page?: number,
    limit?: number,
    search?: string,
    periodeId?: string,
  ): Promise<PaginatedResponse<MahasiswaCuti>> {
    const params = new URLSearchParams();
    if (page) params.append('page', String(page));
    if (limit) params.append('limit', String(limit));
    if (search) params.append('search', search);
    if (periodeId) params.append('periodeId', periodeId);
    const queryString = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<PaginatedResponse<MahasiswaCuti>>(`/cuti/mahasiswa-cuti${queryString}`);
  },

  async delete(id: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/cuti/${id}`, {
      method: 'DELETE',
    });
  },
};
