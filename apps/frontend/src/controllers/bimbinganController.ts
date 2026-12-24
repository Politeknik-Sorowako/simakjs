import { fetchApi } from '../utils/api';
import { PaginatedResponse } from './prodiController';

export interface BimbinganAttachment {
  id: number;
  bimbinganId: number;
  bimbinganThreadId?: number | null;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  uploadedBy?: number | null;
  createdAt: string;
}

export interface BimbinganThread {
  id: number;
  bimbinganId: number;
  senderRole: 'mahasiswa' | 'dosen' | 'admin' | 'prodi';
  pesan: string;
  tipe: string;
  isReadByMahasiswa?: boolean;
  readAtMahasiswa?: string | null;
  createdAt: string;
}

export interface SesiBalasan {
  id: number;
  sesiId: number;
  senderRole: 'mahasiswa' | 'dosen' | 'admin' | 'prodi';
  pesan: string;
  isReadByMahasiswa: boolean;
  readAtMahasiswa?: string | null;
  isReadByDosen: boolean;
  readAtDosen?: string | null;
  createdAt: string;
}

export interface SesiBimbingan {
  id: number;
  bimbinganId: number;
  pertemuanKe: number;
  tanggalBimbingan: string;
  topikBimbingan?: string;
  permasalahan?: string;
  solusi: string;
  responsMahasiswa?: string | null;
  statusBkd: boolean;
  kategoriId?: number | null;
  dosenNama?: string | null;
  dosenPaNama?: string | null;
  isReadByMahasiswa?: boolean;
  readAtMahasiswa?: string | null;
  isReadByDosen?: boolean;
  readAtDosen?: string | null;
  balasan?: SesiBalasan[];
  createdAt: string;
  updatedAt: string;
}

export interface BimbinganDosen {
  id?: number;
  nama?: string;
  nip?: string | null;
  gelarDepan?: string | null;
  gelarBelakang?: string | null;
  namaGelar?: string | null;
}

export interface Bimbingan {
  id: number;
  mahasiswaId: number;
  dosenId: number | null;
  dosenNama?: string | null;
  dosenPaNama?: string | null;
  dosenNip?: string | null;
  dosenGelarDepan?: string | null;
  dosenGelarBelakang?: string | null;
  dosen?: BimbinganDosen | null;
  periodeId: string;
  ringkasan: string | null;
  isApproved: boolean;
  topikBimbingan?: string | null;
  permasalahan?: string | null;
  kategori?: string;
  isReadByMahasiswa?: boolean;
  readAtMahasiswa?: string | null;
  createdAt: string;
  updatedAt: string;
  thread: BimbinganThread[];
  sesi: SesiBimbingan[];
  attachments?: BimbinganAttachment[];
  availablePeriodes?: string[];
}

export interface BimbinganMonitoring {
  id: number;
  nim: string;
  nama: string;
  foto?: string | null;
  angkatan?: string;
  prodiId?: number;
  prodiNama?: string;
  dosenPaId: number | null;
  dosenPaNama: string | null;
  bimbinganId: number | null;
  ringkasan: string | null;
  isApproved: boolean;
  totalSesi?: number;
  topikBimbingan?: string | null;
  permasalahan?: string | null;
  kategori?: string;
  isReadByMahasiswa?: boolean;
  readAtMahasiswa?: string | null;
  createdAt: string | null;
}

export interface MonitoringBimbinganLengkapItem {
  mahasiswaId: number;
  nim: string;
  namaMahasiswa: string;
  foto?: string | null;
  prodiId: number | null;
  prodiNama: string | null;
  dosenPaId: number | null;
  dosenPaNama: string;
  periodeId: string;
  bimbinganId: number | null;
  totalSesi: number;
  isApproved: boolean;
  statusBkd: boolean;
  kategori?: string;
  isReadByMahasiswa?: boolean;
  readAtMahasiswa?: string | null;
  topikBimbingan?: string | null;
  permasalahan?: string | null;
  sesiList: SesiBimbingan[];
}

export interface Pelanggaran {
  id: number;
  mahasiswaId: number;
  nim?: string;
  namaMahasiswa?: string;
  foto?: string | null;
  prodiNama?: string | null;
  programStudiId?: number;
  jenjang?: string;
  dosenPaId?: number | null;
  tanggal: string;
  jenisPelanggaran: string;
  bobotPoin?: number;
  keterangan: string;
  pasalId?: number | null;
  jenisSanksi?: number;
  pelapor?: string | null;
  nomorPasal?: string | null;
  bunyiPasal?: string | null;
  periodeId?: string | null;
  semester?: number | null;
  dibuatOleh?: number | null;
  createdAt?: string;
}

export type StatusPelanggaranSemester = 'Skorsing' | 'Coaching' | 'Awas' | 'Waspada' | '-';
export type StatusPelanggaranAkumulatif = 'Darurat' | 'Gawat' | 'Awas' | 'Waspada' | 'Siaga';

export interface PoinSemesterItem {
  semester: number;
  periodeId: string;
  poin: number;
  lisan: number;
  tertulis: number;
  predikat: string;
  degradasi?: number;
  statusSemester?: StatusPelanggaranSemester;
  isBerjalan?: boolean;
  isSemesterLalu?: boolean;
}

export interface StatusSkorsing {
  isSkorsing: boolean;
  alasan: string | null;
  isMendekati: boolean;
}

export interface PelanggaranRekap {
  pelanggaranList: Pelanggaran[];
  totalPoin: number;
  predikat: string;
  degradasiNilaiSikap?: number;
  statusAkumulatif?: StatusPelanggaranAkumulatif;
  poinSemesterBerjalan?: number;
  predikatSemesterBerjalan?: string;
  statusSemesterBerjalan?: StatusPelanggaranSemester;
  poinSemesterLalu?: number;
  predikatSemesterLalu?: string;
  statusSemesterLalu?: StatusPelanggaranSemester;
  semesterAktif?: number | null;
  jenjang?: string | null;
  statusSkorsing?: StatusSkorsing;
  rekapPerSemester?: PoinSemesterItem[];
}

export interface RekapPelanggaran {
  totalPelanggaran: number;
  totalMahasiswa: number;
  perJenis: { jenis: string; jumlah: number; totalPoin: number }[];
  perProdi: { prodiId: number | null; prodiNama: string; totalPelanggaran: number; totalPoin: number }[];
  topPelanggar: {
    mahasiswaId: number;
    nim: string;
    nama: string;
    foto?: string | null;
    prodiNama: string;
    totalPoin: number;
    jumlahPelanggaran: number;
    predikat: string;
    degradasiNilaiSikap?: number;
  }[];
}

export interface MahasiswaTxlyItem {
  mahasiswaId: number;
  nim: string;
  nama: string;
  foto?: string | null;
  angkatan?: string | null;
  programStudiId?: number | null;
  prodiNama?: string | null;
  jenjang?: string | null;
  semester?: number | null;
  totalPoin: number;
  totalPoinKumulatif?: number;
  statusAkumulatif?: StatusPelanggaranAkumulatif;
  poinSemesterBerjalan?: number;
  predikatSemesterBerjalan?: string;
  statusSemesterBerjalan?: StatusPelanggaranSemester;
  jumlahPelanggaranSemesterBerjalan?: number;
  poinSemesterLalu?: number;
  predikatSemesterLalu?: string;
  statusSemesterLalu?: StatusPelanggaranSemester;
  jumlahPelanggaranSemesterLalu?: number;
  poinPerSemester?: PoinSemesterItem[];
  statusSkorsing?: StatusSkorsing;
  jumlahPelanggaran: number;
  predikat: string;
  degradasiNilaiSikap: number;
}

export const bimbinganController = {
  async getByMhsId(mhsId: number, periodeId?: string, kategori?: string): Promise<Bimbingan> {
    const params = new URLSearchParams();
    if (periodeId) params.append('periodeId', periodeId);
    if (kategori) params.append('kategori', kategori);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<Bimbingan>(`/bimbingan/mahasiswa/${mhsId}${query}`);
  },

  async sendThread(mhsId: number, pesan: string, tipe?: string): Promise<BimbinganThread> {
    return fetchApi<BimbinganThread>(`/bimbingan/mahasiswa/${mhsId}/thread`, {
      method: 'POST',
      body: JSON.stringify({ pesan, tipe }),
    });
  },

  async markAsRead(mhsId: number): Promise<{ success: boolean; readAt: string }> {
    return fetchApi<{ success: boolean; readAt: string }>(`/bimbingan/mahasiswa/${mhsId}/read`, {
      method: 'POST',
    });
  },

  async updateBimbingan(
    mhsId: number,
    data: {
      ringkasan?: string;
      isApproved?: boolean;
      topikBimbingan?: string;
      permasalahan?: string;
      solusi?: string;
      tanggalBimbingan?: string;
      statusBkd?: boolean;
      kategori?: string;
    },
  ): Promise<Bimbingan> {
    return fetchApi<Bimbingan>(`/bimbingan/mahasiswa/${mhsId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async getMonitoring(kategori?: string): Promise<BimbinganMonitoring[]> {
    const query = kategori ? `?kategori=${kategori}` : '';
    return fetchApi<BimbinganMonitoring[]>(`/bimbingan/monitoring${query}`);
  },

  async getRekapBkd(
    dosenId?: number,
    periodeId?: string,
    kategori?: string,
  ): Promise<{ data: (Bimbingan & { mahasiswa: { nim: string; nama: string } })[] }> {
    const params = new URLSearchParams();
    if (dosenId) params.append('dosenId', String(dosenId));
    if (periodeId) params.append('periodeId', periodeId);
    if (kategori) params.append('kategori', kategori);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<{ data: (Bimbingan & { mahasiswa: { nim: string; nama: string } })[] }>(
      `/bimbingan/rekap-bkd${query}`,
    );
  },

  async getAkademikSummary(mhsId: number): Promise<{
    sisaKompensasi: number;
    poinPelanggaran: number;
    pelanggaranPredikat?: string;
    degradasiNilaiSikap?: number;
    statusAkumulatif?: StatusPelanggaranAkumulatif;
    poinSemesterBerjalan?: number;
    predikatSemesterBerjalan?: string;
    statusSemesterBerjalan?: StatusPelanggaranSemester;
    ipk: number;
    ipsSemesterLalu: number;
  }> {
    return fetchApi<{
      sisaKompensasi: number;
      poinPelanggaran: number;
      pelanggaranPredikat?: string;
      degradasiNilaiSikap?: number;
      statusAkumulatif?: StatusPelanggaranAkumulatif;
      poinSemesterBerjalan?: number;
      predikatSemesterBerjalan?: string;
      statusSemesterBerjalan?: StatusPelanggaranSemester;
      ipk: number;
      ipsSemesterLalu: number;
    }>(`/bimbingan/mahasiswa/${mhsId}/akademik-summary`);
  },

  async addSesi(
    mhsId: number,
    data: {
      pertemuanKe: number;
      tanggalBimbingan: string;
      topikBimbingan?: string;
      permasalahan?: string;
      solusi: string;
      statusBkd?: boolean;
      kategoriId?: number | null;
    },
  ): Promise<SesiBimbingan> {
    return fetchApi<SesiBimbingan>(`/bimbingan/mahasiswa/${mhsId}/sesi`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateSesi(
    sesiId: number,
    data: {
      pertemuanKe?: number;
      tanggalBimbingan?: string;
      topikBimbingan?: string;
      permasalahan?: string;
      solusi?: string;
      statusBkd?: boolean;
      kategoriId?: number | null;
      responsMahasiswa?: string | null;
    },
  ): Promise<SesiBimbingan> {
    return fetchApi<SesiBimbingan>(`/bimbingan/sesi/${sesiId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async respondSesi(sesiId: number, responsMahasiswa: string): Promise<SesiBimbingan> {
    return fetchApi<SesiBimbingan>(`/bimbingan/sesi/${sesiId}`, {
      method: 'PUT',
      body: JSON.stringify({ responsMahasiswa }),
    });
  },

  async getSesiBalasan(sesiId: number): Promise<{ data: SesiBalasan[] }> {
    return fetchApi<{ data: SesiBalasan[] }>(`/bimbingan/sesi/${sesiId}/balasan`);
  },

  async sendSesiBalasan(sesiId: number, pesan: string): Promise<SesiBalasan> {
    return fetchApi<SesiBalasan>(`/bimbingan/sesi/${sesiId}/balasan`, {
      method: 'POST',
      body: JSON.stringify({ pesan }),
    });
  },

  async markSesiRead(sesiId: number): Promise<{ success: boolean; readAt: string }> {
    return fetchApi<{ success: boolean; readAt: string }>(`/bimbingan/sesi/${sesiId}/read`, {
      method: 'POST',
    });
  },

  async uploadAttachment(mhsId: number, file: File): Promise<BimbinganAttachment> {
    const formData = new FormData();
    formData.append('file', file);
    return fetchApi<BimbinganAttachment>(`/bimbingan/mahasiswa/${mhsId}/attachment`, {
      method: 'POST',
      body: formData,
    });
  },

  async deleteSesi(sesiId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/bimbingan/sesi/${sesiId}`, {
      method: 'DELETE',
    });
  },

  async clearChatThread(mhsId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/bimbingan/mahasiswa/${mhsId}/thread`, {
      method: 'DELETE',
    });
  },

  async createPelanggaran(
    data: Omit<Pelanggaran, 'id' | 'bobotPoin'> & { jenisPelanggaran?: string },
  ): Promise<Pelanggaran> {
    return fetchApi<Pelanggaran>('/pelanggaran', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getPelanggaranByMhsId(mhsId: number): Promise<PelanggaranRekap> {
    return fetchApi<PelanggaranRekap>(`/pelanggaran/mahasiswa/${mhsId}`);
  },

  async getAllPelanggaran(params?: {
    page?: number;
    limit?: number;
    search?: string;
    prodiId?: number;
    periodeId?: string;
    pasalId?: number;
    tanpaPasal?: boolean;
    jenisPelanggaran?: string;
    excludeTop10?: boolean;
  }): Promise<
    | {
        data: Pelanggaran[];
        pagination: { total: number; totalPoin?: number; page: number; totalPages: number; limit: number };
      }
    | Pelanggaran[]
  > {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.append('page', String(params.page));
    if (params?.limit) searchParams.append('limit', String(params.limit));
    if (params?.search) searchParams.append('search', params.search);
    if (params?.prodiId) searchParams.append('prodiId', String(params.prodiId));
    if (params?.periodeId) searchParams.append('periodeId', params.periodeId);
    if (params?.pasalId) searchParams.append('pasalId', String(params.pasalId));
    if (params?.tanpaPasal) searchParams.append('tanpaPasal', 'true');
    if (params?.jenisPelanggaran) searchParams.append('jenisPelanggaran', params.jenisPelanggaran);
    if (params?.excludeTop10) searchParams.append('excludeTop10', 'true');
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    return fetchApi<any>(`/pelanggaran${qs}`);
  },

  async getRekapPasal(
    prodiId?: number,
    periodeId?: string,
  ): Promise<{
    total: number;
    totalPoin: number;
    perPasal: Array<{
      pasalId: number | null;
      nomorPasal: string;
      bunyiPasal: string;
      jenisPelanggaran: string;
      jumlah: number;
      totalPoin: number;
    }>;
  }> {
    const params = new URLSearchParams();
    if (prodiId) params.append('programStudiId', String(prodiId));
    if (periodeId) params.append('periodeId', periodeId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchApi(`/pelanggaran/rekap-pasal${qs}`);
  },

  async getMahasiswaPredikat(filter?: {
    search?: string;
    programStudiId?: number;
    periodeId?: string;
    predikat?: string;
  }): Promise<MahasiswaTxlyItem[]> {
    const params = new URLSearchParams();
    if (filter?.search) params.append('search', filter.search);
    if (filter?.programStudiId) params.append('programStudiId', String(filter.programStudiId));
    if (filter?.periodeId) params.append('periodeId', filter.periodeId);
    if (filter?.predikat) params.append('predikat', filter.predikat);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<MahasiswaTxlyItem[]>(`/pelanggaran/mahasiswa-predikat${qs}`);
  },

  async getRekapPelanggaran(programStudiId?: number): Promise<RekapPelanggaran> {
    const params = new URLSearchParams();
    if (programStudiId) params.append('programStudiId', String(programStudiId));
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<RekapPelanggaran>(`/pelanggaran/rekap${query}`);
  },

  async updatePelanggaran(id: number, data: Partial<Omit<Pelanggaran, 'id'>>): Promise<Pelanggaran> {
    return fetchApi<Pelanggaran>(`/pelanggaran/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deletePelanggaran(id: number): Promise<{ message: string; id: number }> {
    return fetchApi<{ message: string; id: number }>(`/pelanggaran/${id}`, {
      method: 'DELETE',
    });
  },

  async getMonitoringLengkap(filter?: {
    periodeId?: string;
    prodiId?: number;
    dosenPaId?: number;
    kategori?: string;
    search?: string;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<PaginatedResponse<MonitoringBimbinganLengkapItem>> {
    const params = new URLSearchParams();
    if (filter?.periodeId) params.append('periodeId', filter.periodeId);
    if (filter?.prodiId) params.append('prodiId', String(filter.prodiId));
    if (filter?.dosenPaId) params.append('dosenPaId', String(filter.dosenPaId));
    if (filter?.kategori) params.append('kategori', filter.kategori);
    if (filter?.search) params.append('search', filter.search);
    if (filter?.page) params.append('page', String(filter.page));
    if (filter?.limit) params.append('limit', String(filter.limit));
    if (filter?.sortBy) params.append('sortBy', filter.sortBy);
    if (filter?.sortBy && filter?.sortOrder) params.append('sortOrder', filter.sortOrder);
    const query = params.toString() ? `?${params.toString()}` : '';
    const res = await fetchApi<PaginatedResponse<MonitoringBimbinganLengkapItem>>(
      `/bimbingan/monitoring-lengkap${query}`,
    );
    return res;
  },
};
