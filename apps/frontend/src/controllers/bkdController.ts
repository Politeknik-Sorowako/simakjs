import { fetchApi } from '../utils/api';

export interface BkdMataKuliah {
  id?: number;
  kode: string;
  nama: string;
  sks: number;
  sksTotal?: number;
  sksPraktek?: number | null;
}

export interface BkdDistribusiInfo {
  id: number;
  mode: string;
  catatan: string | null;
  ditetapkanAt: string;
  kreditKe: 'DOSEN_PENGAMPU' | 'INSTRUKTUR';
}

export interface BkdPresensi {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  telat: number;
  persen: number;
}

export interface BkdPertemuan {
  bapId: number;
  tanggal: string;
  pertemuanKe: number;
  tema?: string | null;
  materi: string;
  catatan?: string | null;
  durasiMenit: number;
  presensiRingkasan: {
    hadir: number;
    sakit: number;
    izin: number;
    alpa: number;
    telat: number;
    total: number;
  };
}

export interface BkdRekapMahasiswa {
  mahasiswaId: number;
  nim: string;
  nama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  telat: number;
  totalKehadiran: number;
  persentaseHadir: number;
}

export interface BkdRekapPresensiKelas {
  kelasId: number;
  namaKelas: string;
  mataKuliah: BkdMataKuliah;
  jumlahPertemuan: number;
  totalMenit: number;
  mahasiswa: BkdRekapMahasiswa[];
}

export interface BkdMengajar {
  kelasId: number;
  namaKelas: string;
  mataKuliah: BkdMataKuliah;
  jumlahPertemuan: number;
  totalMenit: number;
  presensi: BkdPresensi;
  pertemuan: BkdPertemuan[];
}

export interface BkdPertemuanPraktikum {
  bapId: number;
  tanggal: string;
  sesiKe: number;
  tema?: string | null;
  materi: string;
  catatan?: string | null;
  durasiMenit: number;
  presensiRingkasan: {
    hadir: number;
    sakit: number;
    izin: number;
    alpa: number;
    telat: number;
    total: number;
  };
}

export interface BkdMengajarPraktikum {
  rombelId: number;
  namaGroup: string;
  kelasId: number;
  namaKelas: string;
  mataKuliah: BkdMataKuliah;
  distribusi?: BkdDistribusiInfo | null;
  jumlahPertemuan: number;
  totalMenit: number;
  presensi: BkdPresensi;
  pertemuan: BkdPertemuanPraktikum[];
}

export interface BkdRekapPresensiRombel {
  rombelId: number;
  namaGroup: string;
  kelasId: number;
  namaKelas: string;
  mataKuliah: BkdMataKuliah;
  jumlahPertemuan: number;
  totalMenit: number;
  mahasiswa: BkdRekapMahasiswa[];
}

/** Satu baris riwayat pertemuan praktikum (dipakai LaporanBKD & BkdCetak). */
export interface BkdRiwayatPraktikumRow {
  namaGroup: string;
  namaKelas: string;
  kode: string;
  namaMk: string;
  sesiKe: number;
  tanggal: string;
  materi: string;
  durasiMenit: number;
  presensiRingkasan: BkdPertemuanPraktikum['presensiRingkasan'];
}

/** Satu baris rekap presensi praktikum per mahasiswa per rombel (dipakai LaporanBKD & BkdCetak). */
export interface BkdRekapMahasiswaPraktikumRow {
  namaGroup: string;
  namaKelas: string;
  kode: string;
  namaMk: string;
  nim: string;
  nama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  telat: number;
  totalKehadiran: number;
  persentaseHadir: number;
}

export interface BkdSksDiampu {
  teori: number;
  praktikum: number;
  total: number;
  jumlahMkUnik: number;
}

export interface BkdRingkasan {
  sksDiampu?: BkdSksDiampu;
  totalSks: number;
  totalSksTeori?: number;
  totalSksPraktikum?: number;
  grandSks?: number;
  totalPertemuan: number;
  totalMenit: number;
  totalBimbingan: number;
  totalMengajar: number;
  totalRombelPraktikum?: number;
  totalPertemuanPraktikum?: number;
  totalMenitPraktikum?: number;
  grandPertemuan?: number;
  grandMenit?: number;
}

export interface BkdRekap {
  dosen: { id: number; nip: string; nama: string; nidn?: string | null; nuptk?: string | null; prodi: string };
  periode: { id: string; nama: string };
  mengajar: BkdMengajar[];
  rekapPresensi: BkdRekapPresensiKelas[];
  mengajarPraktikum?: BkdMengajarPraktikum[];
  rekapPresensiPraktikum?: BkdRekapPresensiRombel[];
  bimbingan: {
    mahasiswa?: { nim: string; nama: string };
    isApproved: boolean;
    statusBkd: boolean;
    sesi?: { statusBkd: boolean; tanggalBimbingan?: string | null; topikBimbingan?: string | null }[];
  }[];
  ringkasan: BkdRingkasan;
}

export type BkdApprovalStatus = 'BELUM_DITANDATANGANI' | 'DITANDATANGANI' | 'DISETUJUI' | 'DICABUT';

export interface BkdSignatureDetail {
  dosenId: number;
  periodeId: string;
  status: BkdApprovalStatus;
  isStale: boolean;
  dosenNama: string | null;
  dosenJabatan: string | null;
  dosenNip: string | null;
  dosenSignedAt: string | null;
  dosenSignedAtWITA: string | null;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiNip: string | null;
  kaprodiApprovedAt: string | null;
  kaprodiApprovedAtWITA: string | null;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signedAtWITA: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  qrDataUrl: string;
}

export interface BkdDistribusiItem {
  rombelId: number;
  namaGroup: string;
  kelasId: number;
  namaKelas: string;
  kode: string;
  namaMk: string;
  programStudiId: number;
  programStudiNama: string | null;
  instrukturId: number | null;
  instrukturNama: string | null;
  pengampu: { dosenId: number; nama: string; nip: string | null }[];
  distribusi: {
    id: number;
    mode: string;
    catatan: string | null;
    dosenPengampuId: number;
    dosenPengampuNama: string | null;
    ditetapkanAt: string;
  } | null;
}

export const bkdController = {
  async getRekap(dosenId: number, periodeId: string): Promise<{ data: BkdRekap }> {
    const params = new URLSearchParams();
    params.append('dosenId', String(dosenId));
    params.append('periodeId', periodeId);
    return fetchApi<{ data: BkdRekap }>(`/bkd/rekap?${params.toString()}`);
  },
  async getSignature(dosenId: number, periodeId: string): Promise<{ data: BkdSignatureDetail }> {
    const params = new URLSearchParams();
    params.append('dosenId', String(dosenId));
    params.append('periodeId', periodeId);
    return fetchApi<{ data: BkdSignatureDetail }>(`/bkd/signature?${params.toString()}`);
  },
  async signDosen(dosenId: number, periodeId: string): Promise<{ data: BkdSignatureDetail }> {
    const body: Record<string, unknown> = { periodeId };
    if (dosenId > 0) body.dosenId = dosenId;
    return fetchApi<{ data: BkdSignatureDetail }>('/bkd/signature/dosen-sign', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async approveKaprodi(dosenId: number, periodeId: string): Promise<{ data: BkdSignatureDetail }> {
    return fetchApi<{ data: BkdSignatureDetail }>('/bkd/signature/kaprodi-approve', {
      method: 'POST',
      body: JSON.stringify({ dosenId, periodeId }),
    });
  },
  async cancelSignature(dosenId: number, periodeId: string, reason: string): Promise<{ data: BkdSignatureDetail }> {
    const body: Record<string, unknown> = { periodeId, reason };
    if (dosenId > 0) body.dosenId = dosenId;
    return fetchApi<{ data: BkdSignatureDetail }>('/bkd/signature/cancel', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  async listDistribusi(periodeId: string): Promise<{ data: BkdDistribusiItem[] }> {
    const params = new URLSearchParams({ periodeId });
    return fetchApi<{ data: BkdDistribusiItem[] }>(`/bkd/distribusi-bap?${params.toString()}`);
  },
  async setDistribusi(payload: {
    rombelPraktikumId: number;
    periodeId: string;
    dosenPengampuId: number;
    catatan?: string | null;
  }): Promise<{ data: BkdDistribusiItem[] }> {
    return fetchApi<{ data: BkdDistribusiItem[] }>('/bkd/distribusi-bap', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async revokeDistribusi(id: number): Promise<{ data: BkdDistribusiItem[] }> {
    return fetchApi<{ data: BkdDistribusiItem[] }>(`/bkd/distribusi-bap/${id}/cabut`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
};
