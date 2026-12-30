import { fetchApi } from '../utils/api';
import { Dosen } from './dosenController';
import { KelasKuliah } from './kelasKuliahController';
import { PaginatedResponse } from './prodiController';

export interface DosenPengajar {
  id: number;
  dosenId: number;
  kelasKuliahId: number;
  sksBebanMengajar?: number | null;
  idPddikti?: string | null;
  isSynced?: boolean;
  dosen?: Dosen | null;
  kelasKuliah?: KelasKuliah | null;
}

export type TeachingCoursePeran = 'pengajar' | 'instruktur_praktikum' | 'pengajar_dan_instruktur' | 'referensi';

export interface TeachingCourseKelasItem {
  kelasKuliahId: number;
  namaKelas: string;
  peran: TeachingCoursePeran;
  sksBebanMengajar: number | null;
  bapCount: number;
}

export interface TeachingCourseRpsSummary {
  rpsId: number | null;
  deskripsi: string | null;
  topikCount: number;
  evaluasiCount: number;
  previewTopik: string[];
}

export interface TeachingCourseCatalogItem {
  key: string;
  mataKuliahId: number;
  periodeId: string;
  isTeaching: boolean;
  canEditRps: boolean;
  isCrossProdi: boolean;
  mataKuliah: {
    id: number;
    kode: string;
    nama: string;
    sksTotal: number;
    sksTatapMuka: number | null;
    sksPraktek: number | null;
  };
  programStudi: {
    id: number;
    kode: string;
    nama: string;
    jenjang: string;
  } | null;
  periode: {
    id: string;
    nama: string;
    aktif: boolean;
  } | null;
  pengampuNames: string[];
  kelasList: TeachingCourseKelasItem[];
  rpsSummary: TeachingCourseRpsSummary;
}

export interface TeachingCourseCatalogResponse {
  summary: {
    totalMyCourses: number;
    uniqueProdiCount: number;
    uniquePeriodeCount: number;
    myRpsReadyCount: number;
  };
  facets: {
    periodes: Array<{ id: string; nama: string; aktif: boolean }>;
    prodis: Array<{ id: number; kode: string; nama: string; jenjang: string }>;
  };
  items: TeachingCourseCatalogItem[];
}

export const dosenPengajarController = {
  async getAll(
    kelasKuliahId?: number,
    dosenId?: number,
    page?: number,
    limit?: number,
    periodeId?: string,
    currentOnly?: boolean,
  ): Promise<PaginatedResponse<DosenPengajar>> {
    const params = new URLSearchParams();
    if (kelasKuliahId) params.append('kelasKuliahId', String(kelasKuliahId));
    if (dosenId) params.append('dosenId', String(dosenId));
    if (page) params.append('page', String(page));
    if (limit) params.append('limit', String(limit));
    if (periodeId) params.append('periodeId', periodeId);
    if (currentOnly) params.append('currentOnly', 'true');
    const queryString = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<PaginatedResponse<DosenPengajar>>(`/dosen-pengajar${queryString}`);
  },

  async create(data: { dosenId: number; kelasKuliahId: number; sksBebanMengajar?: number }): Promise<DosenPengajar> {
    return fetchApi<DosenPengajar>('/dosen-pengajar', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async delete(id: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/dosen-pengajar/${id}`, {
      method: 'DELETE',
    });
  },

  async getMyCourses(params?: {
    scope?: 'mine' | 'catalog';
    periodeId?: string;
    programStudiId?: number;
    search?: string;
    rpsFilter?: 'all' | 'ready' | 'empty';
    dosenId?: number;
  }): Promise<TeachingCourseCatalogResponse> {
    const sp = new URLSearchParams();
    if (params?.scope) sp.append('scope', params.scope);
    if (params?.periodeId) sp.append('periodeId', params.periodeId);
    if (params?.programStudiId) sp.append('programStudiId', String(params.programStudiId));
    if (params?.search) sp.append('search', params.search);
    if (params?.rpsFilter) sp.append('rpsFilter', params.rpsFilter);
    if (params?.dosenId) sp.append('dosenId', String(params.dosenId));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return fetchApi<TeachingCourseCatalogResponse>(`/dosen-pengajar/my-courses${qs}`);
  },
};
