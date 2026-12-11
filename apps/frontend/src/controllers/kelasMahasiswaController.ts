import { fetchApi } from '../utils/api';

export interface KelasMahasiswa {
  id: number;
  periodeId: string;
  programStudiId: number;
  tingkat: number;
  huruf: string;
  spesialisasi: string;
  label: string;
  isActive: boolean;
  jumlahAnggota: number;
  createdAt: string;
  updatedAt: string;
}

export interface KelasMahasiswaAnggota {
  id: number;
  kelasMahasiswaId: number;
  mahasiswaId: number;
  nim: string;
  nama: string;
  angkatan: string | null;
}

export interface KelasMahasiswaImportResult {
  success: number;
  skipped: number;
  failed: number;
  errors: { row: number; pesan: string }[];
}

export interface KelasMahasiswaDefinisiInput {
  tingkat: number | string;
  huruf: string;
  spesialisasi?: string | null;
}

export interface KelasMahasiswaAnggotaInput {
  nim: string;
  tingkat: number | string;
  huruf: string;
  spesialisasi?: string | null;
}

export const kelasMahasiswaController = {
  async getAll(params: {
    periodeId: string;
    programStudiId: number;
    search?: string;
    includeInactive?: boolean;
  }): Promise<{ success: boolean; data: KelasMahasiswa[]; meta: { total: number } }> {
    const q = new URLSearchParams();
    q.set('periodeId', params.periodeId);
    q.set('programStudiId', String(params.programStudiId));
    if (params.search) q.set('search', params.search);
    if (params.includeInactive) q.set('includeInactive', 'true');
    return fetchApi(`/kelas-mahasiswa?${q.toString()}`);
  },

  async getAnggota(id: number): Promise<{ success: boolean; data: KelasMahasiswaAnggota[] }> {
    return fetchApi(`/kelas-mahasiswa/${id}/anggota`);
  },

  async create(data: {
    periodeId: string;
    programStudiId: number;
    tingkat: number | string;
    huruf: string;
    spesialisasi?: string | null;
  }): Promise<{ success: boolean; data: KelasMahasiswa }> {
    return fetchApi('/kelas-mahasiswa', { method: 'POST', body: JSON.stringify(data) });
  },

  async update(
    id: number,
    data: { tingkat?: number | string; huruf?: string; spesialisasi?: string | null; isActive?: boolean },
  ): Promise<{ success: boolean; data: KelasMahasiswa }> {
    return fetchApi(`/kelas-mahasiswa/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  },

  async delete(id: number): Promise<{ success: boolean; message: string }> {
    return fetchApi(`/kelas-mahasiswa/${id}`, { method: 'DELETE' });
  },

  async importDefinisi(
    periodeId: string,
    programStudiId: number,
    items: KelasMahasiswaDefinisiInput[],
  ): Promise<KelasMahasiswaImportResult> {
    return fetchApi('/kelas-mahasiswa/import-definisi', {
      method: 'POST',
      body: JSON.stringify({ periodeId, programStudiId, items }),
    });
  },

  async importAnggota(
    periodeId: string,
    programStudiId: number,
    items: KelasMahasiswaAnggotaInput[],
  ): Promise<KelasMahasiswaImportResult> {
    return fetchApi('/kelas-mahasiswa/import-anggota', {
      method: 'POST',
      body: JSON.stringify({ periodeId, programStudiId, items }),
    });
  },

  async copy(data: {
    sourcePeriodeId: string;
    targetPeriodeId: string;
    programStudiId: number;
    tingkatOffset?: number;
    includeAnggota?: boolean;
    mode?: 'merge' | 'replace';
  }): Promise<{
    success: boolean;
    data: {
      kelasDibuat: number;
      kelasDilewati: number;
      anggotaDibuat: number;
      anggotaDilewati: number;
    };
  }> {
    return fetchApi('/kelas-mahasiswa/copy', { method: 'POST', body: JSON.stringify(data) });
  },

  async removeAnggota(periodeId: string, mahasiswaId: number): Promise<{ success: boolean }> {
    const q = new URLSearchParams();
    q.set('periodeId', periodeId);
    q.set('mahasiswaId', String(mahasiswaId));
    return fetchApi(`/kelas-mahasiswa/anggota?${q.toString()}`, { method: 'DELETE' });
  },
};
