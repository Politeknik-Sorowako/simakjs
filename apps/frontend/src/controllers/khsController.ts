import { fetchApi } from '../utils/api';

export interface KhsKrsItem {
  id: number;
  nilaiAngka: string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: string | null;
  isApproved: boolean;
  useInGpa?: boolean;
  isRetake?: boolean;
  isLocked?: boolean;
  isFinal?: boolean;
  kelasKuliah: { id: number; namaKelas: string; isLocked?: boolean };
  mataKuliah: { id: number; kode: string; nama: string; sksTotal: number };
}

export interface RiwayatAttemptItem {
  id: number;
  periodeId: string;
  namaKelas: string;
  nilaiAngka: string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: string | null;
  useInGpa: boolean;
  isApproved: boolean;
  isLocked: boolean;
  mataKuliahKode: string;
  mataKuliahNama: string;
  mataKuliahSks: number;
}

export interface RiwayatNilaiMkResponse {
  mataKuliah: {
    id: number;
    kode: string;
    nama: string;
    sksTotal: number;
  } | null;
  attempts: RiwayatAttemptItem[];
}

export interface TranskripItem {
  id: number;
  nilaiAngka: string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: string | null;
  useInGpa?: boolean;
  isRetake?: boolean;
  periodeId: string;
  semester?: number;
  ips?: string | null;
  mataKuliah: { kode: string; nama: string; sksTotal: number };
}

/** Urutkan transkrip: semester naik (kosong di akhir), lalu kode mata kuliah. */
export function sortTranskripItems(items: TranskripItem[] | undefined): TranskripItem[] {
  return [...(items ?? [])].sort((a, b) => {
    const sa = a.semester ?? Number.MAX_SAFE_INTEGER;
    const sb = b.semester ?? Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    const kodeCmp = (a.mataKuliah?.kode || '').localeCompare(b.mataKuliah?.kode || '');
    if (kodeCmp !== 0) return kodeCmp;
    return (a.periodeId || '').localeCompare(b.periodeId || '');
  });
}

export interface KonversiNilai {
  id?: number;
  programStudiId: number | null;
  programStudi?: { nama: string };
  nilaiHuruf: string;
  bobotIndeks: number | string;
  nilaiMin: number | string;
  nilaiMax: number | string;
  predikat: string;
}

export interface KonversiRekapRule {
  id: number;
  nilaiHuruf: string;
  bobotIndeks: number | string;
  nilaiMin: number;
  nilaiMax: number;
  predikat: string;
  usulanMin: number;
  usulanMax: number;
}

export interface KonversiRekap {
  currentEnvelope: { min: number; max: number };
  targetMax: number;
  rules: KonversiRekapRule[];
  jumlahNilaiDiLuarRentang: number;
  contohNilaiDiLuarRentang: Array<{ id: number; nilaiAngka: string | null; nilaiHuruf: string | null }>;
}

export interface PredikatKelulusan {
  id: number;
  predikat: string;
  ipkMin: number;
  ipkMax: number;
  keterangan?: string;
}

export interface KhsResponse {
  blocked: boolean;
  reason?: string;
  detail?: string;
  semester?: number | null;
  nilaiSikap?: {
    am: number;
    degradasi: number;
    sebutan: string;
    huruf?: string;
    narasi: string;
    lisan: number;
    tertulis: number;
    totalPoin: number;
  };
  warningTunggakan?: { reason: string | null; detail: string | null };
  krsList?: KhsKrsItem[];
  summary?: {
    totalSks: number;
    ipSemester: number;
    ipk: number;
    totalSksKumulatif: number;
  };
}

export interface TranskripSemesterSummary {
  periodeId: string;
  namaPeriode: string;
  semester: number | null;
  sksSemester: number;
  ips: number;
  sksKumulatif: number;
  ipk: number;
}

export interface TranskripResponse {
  mahasiswa?: {
    id?: number;
    nim?: string;
    nama?: string;
    prodi?: string;
    programStudiId?: number | null;
    jenjang?: string | null;
    angkatan?: string | null;
  };
  transkripList: TranskripItem[];
  riwayatSemester?: TranskripSemesterSummary[];
  summary?: {
    totalSks: number;
    ipk: number;
  };
  ipk?: number;
  totalSksLulus?: number;
  predikatKelulusan?: string;
}

export interface KhsPeriodeItem {
  id: string;
  nama: string;
  aktif: boolean;
}

export interface LaporanIpkItem {
  mahasiswaId: number;
  nim: string;
  nama: string;
  programStudiId: number;
  programStudiNama: string;
  programStudiKode: string;
  angkatan: number;
  semester: number;
  sksSemester: number;
  ips: number;
  sksKumulatif: number;
  ipk: number;
  predikat?: string;
}

export interface LaporanIpkResponse {
  data: LaporanIpkItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: {
    totalMahasiswa: number;
    rataRataIps: number;
    rataRataIpk: number;
    ipkTertinggi: number;
    ipkTerendah: number;
    distribusiIpk: {
      sangatMemuaskan: number;
      memuaskan: number;
      cukup: number;
      kurang: number;
    };
  };
}

export interface DetailNilaiMk {
  mataKuliah: { id: number; kode: string; nama: string; sksTotal: number; prodiNama: string };
  dosenPengampu: string[];
  bapList: Array<{
    id: number;
    pertemuanKe: number;
    tanggal: string;
    materi: string;
    durasiMenit: number;
    dosenNama: string;
  }>;
  peserta: Array<{
    mahasiswaId: number;
    nim: string;
    nama: string;
    nilaiAngka: string | null;
    nilaiHuruf: string | null;
    nilaiIndeks: string | null;
  }>;
}

export interface MatriksNilaiMkItem {
  mataKuliahId: number;
  kodeMk: string;
  namaMk: string;
  sks: number;
  prodiId?: number | null;
  prodiNama: string;
  totalPeserta: number;
  /** Jumlah mahasiswa per huruf mutu, mis. { 'A': 3, 'B+': 1, ... } */
  gradeCounts: Record<string, number>;
  gradeLainnya: number;
  gradeNull: number;
  persenLulus: number;
}

export interface LaporanNilaiSemesterMk {
  key: string;
  mataKuliahId: number;
  kode: string;
  nama: string;
  sks: number;
  jenis: 'teori' | 'praktik';
  /** Nama dosen pengampu pada kelas-kelas MK ini. */
  dosen?: string[];
}

export interface LaporanNilaiSemesterNilai {
  mkKey: string;
  angka: number | null;
  huruf: string | null;
  indeks: number | null;
}

export interface LaporanNilaiSemesterMahasiswa {
  mahasiswaId: number;
  nim: string;
  nama: string;
  kelas: string;
  tingkat: number;
  semester: number;
  angkatan: string;
  programStudiKode: string;
  programStudiNama: string;
  nilai: LaporanNilaiSemesterNilai[];
  sksSemester: number;
  ips: number;
  sksKumulatif: number;
  ipk: number;
  predikat: string;
  sebaran: Array<{ huruf: string; jumlah: number }>;
  statusSemester: 'LULUS' | 'TUNDA' | 'BELUM_LENGKAP' | 'TANPA_KRS' | 'CUTI';
  statusYudisium: string | null;
  jumlahMkGagal: number;
  jumlahMkNilaiKosong: number;
  jumlahMkNilai: number;
}

export interface LaporanNilaiSemesterKelompok {
  /** Semester mata kuliah dari kurikulum; null bila tidak terpetakan. */
  semesterMk: number | null;
  programStudiKode: string;
  programStudiNama: string;
  label: string;
  mataKuliah: LaporanNilaiSemesterMk[];
  mahasiswa: LaporanNilaiSemesterMahasiswa[];
  rekapIps: {
    jumlahMahasiswa: number;
    rataIps: number;
    belumAdaNilai: number;
    buckets: Array<{ label: string; min: number; max: number; jumlah: number; persentase: number }>;
  };
}

export interface LaporanNilaiSemesterWarning {
  tipe:
    | 'HURUF_TIDAK_DIKENAL'
    | 'NILAI_KOSONG'
    | 'NILAI_BELUM_DIRILIS'
    | 'KRS_GANDA'
    | 'KRS_BELUM_DISETUJUI'
    | 'TANPA_KRS'
    | 'SEMESTER_MK_TIDAK_DIKETAHUI'
    | 'KELAS_MAHASISWA_TIDAK_TERDEFINISI'
    | 'PERIODE_BELUM_DIMULAI';
  pesan: string;
  nim?: string;
  nama?: string;
  mataKuliah?: string;
  detail?: string;
}

export interface LaporanNilaiSemesterResponse {
  meta: {
    periodeId: string;
    periodeNama: string;
    semesterNama: string;
    tahunAkademik: string;
    programStudi: Array<{ id: number; kode: string; nama: string; jenjang: string }> | null;
    daftarHuruf: Array<{ huruf: string; indeks: number }>;
    daftarSemesterMk: number[];
    adaSemesterTidakDiketahui: boolean;
    periodeBelumDimulai: boolean;
    generatedAt: string;
  };
  kelompok: LaporanNilaiSemesterKelompok[];
  summary: {
    totalMahasiswa: number;
    rataRataIps: number;
    rataRataIpk: number;
    jumlahLulus: number;
    jumlahTunda: number;
    jumlahBelumLengkap: number;
    jumlahCuti: number;
    jumlahTanpaKrs: number;
    sebaranHuruf: Array<{ huruf: string; jumlah: number }>;
  };
  grafik: {
    distribusiIps: Array<{ label: string; buckets: Array<{ label: string; jumlah: number }> }>;
    trenIps: Array<{ periodeId: string; periodeNama: string; ips: number; sks: number }>;
  };
  warnings: LaporanNilaiSemesterWarning[];
  warningCounts: Record<string, number>;
}

export interface PengajuanYudisium {
  id?: number;
  mahasiswaId: number;
  bebasPerpustakaan: boolean;
  bebasLab: boolean;
  buktiPembayaranWisuda: boolean;
  skorToefl: number;
  judulTa: string;
  status: 'diajukan' | 'diverifikasi' | 'disetujui' | 'ditolak';
  catatan?: string | null;
  createdAt?: string;
  mahasiswa?: {
    nim: string;
    nama: string;
    status: string;
  };
  prodi?: {
    nama: string;
  };
}

export type MetodeAgregasiKomponen = 'BOBOT' | 'TERTINGGI';

export interface KomponenNilai {
  id?: number;
  kelasKuliahId: number;
  nama: string;
  bobot: number;
  /** BOBOT = rata-rata berbobot (default), TERTINGGI = nilai sub tertinggi. */
  metodeAgregasi?: MetodeAgregasiKomponen;
  subCpmkId?: number | null;
  rencanaEvaluasiId?: number | null;
}

export interface SubKomponenNilai {
  id?: number;
  komponenNilaiId: number;
  nama: string;
  bobot: number;
  urutan?: number;
}

export interface NilaiSubMahasiswa {
  id: number;
  krsId: number;
  subKomponenNilaiId: number;
  nilai: string;
}

export interface NilaiAkhirInput {
  krsId: number;
  nilai: number;
}

export interface SaveNilaiResult {
  id?: number;
  mahasiswaId?: number;
  kelasKuliahId?: number;
  nilaiAngka?: string | null;
  nilaiHuruf?: string | null;
  nilaiIndeks?: string | null;
}

export interface NilaiMahasiswa {
  krsId: number;
  mahasiswaId: number;
  nim: string;
  nama: string;
  foto?: string | null;
  nilaiAngka: string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: string | null;
  isWithheld?: boolean;
  nilaiKomponen: Array<{
    id: number;
    komponenNilaiId: number;
    nilai: string;
  }>;
  nilaiSub?: NilaiSubMahasiswa[];
}

export interface RekapPerProdi {
  periode: { id: string } | null;
  prodi: { prodiId: number; prodiNama: string; totalMahasiswa: number; rataIP: number }[];
}

export interface RekapNilai {
  mahasiswa: { id: number; nim: string; nama: string; prodi: string };
  periode: { id: string } | null;
  mataKuliah: {
    krsId: number;
    mataKuliahId: number;
    kodeMk: string;
    namaMk: string;
    sks: number;
    nilaiAngka: string | null;
    nilaiHuruf: string | null;
    nilaiIndeks: string | null;
    isApproved: boolean;
  }[];
  summary: { totalSks: number; ip: number; totalMk: number };
}

export interface YudisiumStats {
  totalPengajuan: number;
  statusBreakdown: Record<string, number>;
  perProdi: { prodiId: number; prodiNama: string; total: number }[];
}

export interface MahasiswaKeluarStats {
  total: number;
  perStatus: { status: string; jumlah: number }[];
  perProdi: { prodiId: number; prodiNama: string; total: number }[];
}

export interface RincianKomponenItem {
  nama: string;
  bobot: number;
  /** BOBOT = rata-rata berbobot, TERTINGGI = nilai sub tertinggi. */
  metodeAgregasi?: MetodeAgregasiKomponen;
  nilai: number | null;
}

export interface RincianKomponenMahasiswa {
  krsId: number;
  nilaiAngka: string | null;
  nilaiHuruf: string | null;
  nilaiIndeks: string | null;
  isReleased?: boolean;
  komponen: RincianKomponenItem[];
}

export interface LegacyImportResult {
  successCount: number;
  skippedCount: number;
  errors: { line: number; error: string }[];
}

export type PullEntityKey =
  | 'semester'
  | 'prodi'
  | 'matkul'
  | 'dosen'
  | 'mahasiswa'
  | 'kelas'
  | 'krs-nilai'
  | 'dosen-pengajar'
  | 'transkrip'
  | 'aktivitas-mahasiswa'
  | 'anggota-aktivitas'
  | 'pembimbing-aktivitas'
  | 'konversi-aktivitas';
/**
 * `isi` → baris lokal sudah ada tetapi field target masih kosong (nilai diisi dari Feeder).
 * `link_id`` → hanya menautkan id_pddikti, nilai lokal dipertahankan.
 */
export type PullDiffStatus = 'baru' | 'isi' | 'link_id' | 'konflik' | 'sama';
export type ConflictResolution = 'feeder' | 'lokal';

export interface PullEntityMeta {
  key: PullEntityKey;
  label: string;
  category: 'referensi' | 'master' | 'transaksional';
  feederAct: string;
  description: string;
  /** true = entitas hanya pratinjau (tidak ada tabel lokal untuk diterapkan). */
  previewOnly?: boolean;
}

export interface PullPreviewItem {
  feederId: string;
  naturalKey: string;
  label: string;
  status: PullDiffStatus;
  localId: string | number | null;
  localIdPddikti: string | null;
  feederData: Record<string, string | number | boolean | null>;
  localData: Record<string, string | number | boolean | null> | null;
  diffs: Array<{
    field: string;
    feederValue: string | number | boolean | null;
    localValue: string | number | boolean | null;
  }>;
  canApply: boolean;
  note?: string;
}

export interface PullPreviewResult {
  entity: PullEntityKey;
  feederAct: string;
  writeGuard: boolean;
  summary: {
    totalFeeder: number;
    baru: number;
    isi: number;
    linkId: number;
    konflik: number;
    sama: number;
  };
  items: PullPreviewItem[];
  fetchedAt: string;
}

export interface PullApplyResult {
  entity: PullEntityKey;
  conflictResolution: ConflictResolution;
  inserted: number;
  updated: number;
  linkedOnly: number;
  skipped: number;
  errors: Array<{ feederId: string; error: string }>;
}

export const khsController = {
  async importNilaiLegacy(file: File, periodeId?: string, namaKelas?: string): Promise<LegacyImportResult> {
    const formData = new FormData();
    formData.append('file', file);
    if (periodeId && periodeId.trim() && periodeId.trim().toUpperCase() !== 'AUTO') {
      formData.append('periodeId', periodeId.trim());
    }
    if (namaKelas) formData.append('namaKelas', namaKelas);
    return fetchApi<LegacyImportResult>('/yudisium/import-nilai-legacy', {
      method: 'POST',
      body: formData,
    });
  },

  async getByMhsIdAndPeriode(mhsId: number, periodeId: string): Promise<KhsResponse> {
    return fetchApi<KhsResponse>(`/khs/mahasiswa/${mhsId}/periode/${periodeId}`);
  },

  async pilihNilai(krsId: number, mahasiswaId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/khs/pilih-nilai/${krsId}`, {
      method: 'POST',
      body: JSON.stringify({ mahasiswaId }),
    });
  },

  async autoSetBestGrades(mahasiswaId: number): Promise<{ message: string; updatedCount?: number }> {
    return fetchApi<{ message: string; updatedCount?: number }>(`/khs/mahasiswa/${mahasiswaId}/auto-set-best-grades`, {
      method: 'POST',
    });
  },

  async getRiwayatNilaiMk(mahasiswaId: number, mataKuliahId: number): Promise<RiwayatNilaiMkResponse> {
    return fetchApi<RiwayatNilaiMkResponse>(`/khs/mahasiswa/${mahasiswaId}/mata-kuliah/${mataKuliahId}/riwayat`);
  },

  async getByNim(nim: string, periodeId: string): Promise<KhsResponse> {
    const params = new URLSearchParams({ nim, periodeId });
    return fetchApi<KhsResponse>(`/khs/by-nim?${params.toString()}`);
  },

  async getTranskrip(mhsId: number): Promise<TranskripResponse> {
    return fetchApi<TranskripResponse>(`/khs/mahasiswa/${mhsId}/transkrip`);
  },

  async getPeriodeList(mhsId: number): Promise<{ data: KhsPeriodeItem[] }> {
    return fetchApi<{ data: KhsPeriodeItem[] }>(`/khs/mahasiswa/${mhsId}/periode-list`);
  },

  async getRincianKomponen(kelasKuliahId: number, mahasiswaId?: number): Promise<RincianKomponenMahasiswa> {
    const params = new URLSearchParams({ kelasKuliahId: String(kelasKuliahId) });
    if (mahasiswaId) params.append('mahasiswaId', String(mahasiswaId));
    return fetchApi<RincianKomponenMahasiswa>(`/khs/rincian-komponen?${params.toString()}`);
  },

  async getPengajuanYudisium(mhsId: number): Promise<PengajuanYudisium | null> {
    try {
      return await fetchApi<PengajuanYudisium | null>(`/yudisium/mahasiswa/${mhsId}`);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unknown error';
      if (message.includes('tidak ditemukan') || message.includes('Not Found')) {
        return null;
      }
      throw e;
    }
  },

  async submitPengajuanYudisium(
    mhsId: number,
    data: Omit<PengajuanYudisium, 'mahasiswaId' | 'status'>,
  ): Promise<PengajuanYudisium> {
    return fetchApi<PengajuanYudisium>(`/yudisium/mahasiswa/${mhsId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateYudisiumStatus(mhsId: number, data: { status: string; catatan?: string }): Promise<PengajuanYudisium> {
    return fetchApi<PengajuanYudisium>(`/yudisium/mahasiswa/${mhsId}/status`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async getAllYudisium(): Promise<PengajuanYudisium[]> {
    return fetchApi<PengajuanYudisium[]>('/yudisium');
  },

  async getKomponen(kelasKuliahId: number): Promise<KomponenNilai[]> {
    return fetchApi<KomponenNilai[]>(`/yudisium/kelas/${kelasKuliahId}/komponen`);
  },

  async saveKomponen(
    kelasKuliahId: number,
    komponenList: Array<{
      id?: number;
      nama: string;
      bobot: number;
      metodeAgregasi?: MetodeAgregasiKomponen;
      subCpmkId?: number | null;
      rencanaEvaluasiId?: number | null;
    }>,
  ): Promise<KomponenNilai[]> {
    return fetchApi<KomponenNilai[]>('/yudisium/kelas/komponen', {
      method: 'POST',
      body: JSON.stringify({ kelasKuliahId, komponenList }),
    });
  },

  async getNilaiMahasiswa(kelasKuliahId: number): Promise<NilaiMahasiswa[]> {
    return fetchApi<NilaiMahasiswa[]>(`/yudisium/kelas/${kelasKuliahId}/nilai`);
  },

  async getSubKomponen(kelasKuliahId: number): Promise<SubKomponenNilai[]> {
    return fetchApi<SubKomponenNilai[]>(`/yudisium/kelas/${kelasKuliahId}/sub-komponen`);
  },

  async saveSubKomponen(
    kelasKuliahId: number,
    komponenNilaiId: number,
    subKomponenList: Array<{ id?: number; nama: string; bobot: number; urutan?: number }>,
  ): Promise<SubKomponenNilai[]> {
    return fetchApi<SubKomponenNilai[]>('/yudisium/kelas/sub-komponen', {
      method: 'POST',
      body: JSON.stringify({ kelasKuliahId, komponenNilaiId, subKomponenList }),
    });
  },

  async saveNilaiSub(
    kelasKuliahId: number,
    nilaiSubList: Array<{
      krsId: number;
      subNilaiList: Array<{ subKomponenNilaiId: number; nilai: number }>;
    }>,
  ): Promise<SaveNilaiResult[]> {
    return fetchApi<SaveNilaiResult[]>('/yudisium/kelas/nilai-sub', {
      method: 'POST',
      body: JSON.stringify({ kelasKuliahId, nilaiSubList }),
    });
  },

  async saveNilaiAkhir(
    kelasKuliahId: number,
    nilaiAkhirList: Array<{ krsId: number; nilai: number }>,
  ): Promise<SaveNilaiResult[]> {
    return fetchApi<SaveNilaiResult[]>('/yudisium/kelas/nilai-akhir', {
      method: 'POST',
      body: JSON.stringify({ kelasKuliahId, nilaiAkhirList }),
    });
  },

  async saveNilaiMahasiswa(
    kelasKuliahId: number,
    nilaiList: Array<{
      krsId: number;
      nilaiKomponenList: Array<{ komponenNilaiId: number; nilai: number }>;
    }>,
  ): Promise<SaveNilaiResult[]> {
    return fetchApi<SaveNilaiResult[]>('/yudisium/kelas/nilai', {
      method: 'POST',
      body: JSON.stringify({ kelasKuliahId, nilaiList }),
    });
  },

  async previewPrecisionRecalc(params: {
    periodeId?: string;
    prodiId?: number;
    kelasKuliahId?: number;
  }): Promise<RecalcPreviewResponse> {
    const query = new URLSearchParams();
    if (params.periodeId) query.set('periodeId', params.periodeId);
    if (params.prodiId) query.set('prodiId', String(params.prodiId));
    if (params.kelasKuliahId) query.set('kelasKuliahId', String(params.kelasKuliahId));
    return fetchApi<RecalcPreviewResponse>(`/yudisium/nilai/recalc-preview?${query.toString()}`);
  },

  async applyPrecisionRecalc(
    payload: {
      krsIds: number[];
      batches?: number[][];
      allowLocked: boolean;
      reason: string;
      notifyDosen: boolean;
    },
    onProgress?: (done: number, total: number) => void,
  ): Promise<RecalcApplyResponse> {
    const chunkSize = 50;
    const batches: number[][] = [];
    if (payload.batches && payload.batches.length > 0) {
      for (const b of payload.batches) {
        const clean = [...new Set(b)];
        if (clean.length > 0) batches.push(clean);
      }
    } else {
      const uniqueIds = [...new Set(payload.krsIds)];
      for (let i = 0; i < uniqueIds.length; i += chunkSize) {
        batches.push(uniqueIds.slice(i, i + chunkSize));
      }
    }

    const total = batches.reduce((acc, b) => acc + b.length, 0);
    let done = 0;

    const aggregated: RecalcApplyResponse = {
      batchId: '',
      updatedCount: 0,
      kelasCount: 0,
      hurufChangedCount: 0,
      skippedCount: 0,
      notifiedDosenCount: 0,
      notifiedUserIds: [],
      logs: [],
    };
    const seenKelas = new Set<number>();
    const seenNotified = new Set<number>();

    for (const chunk of batches) {
      const res = await fetchApi<RecalcApplyResponse>('/yudisium/nilai/recalc-apply', {
        method: 'POST',
        body: JSON.stringify({
          krsIds: chunk,
          allowLocked: payload.allowLocked,
          reason: payload.reason,
          notifyDosen: payload.notifyDosen,
        }),
      });
      if (!aggregated.batchId) aggregated.batchId = res.batchId;
      aggregated.updatedCount += res.updatedCount;
      aggregated.hurufChangedCount += res.hurufChangedCount;
      aggregated.skippedCount += res.skippedCount;
      if (Array.isArray(res.notifiedUserIds)) {
        for (const uid of res.notifiedUserIds) seenNotified.add(uid);
      } else {
        aggregated.notifiedDosenCount += res.notifiedDosenCount;
      }
      for (const l of res.logs) {
        seenKelas.add(l.kelasKuliahId);
        aggregated.logs.push(l);
      }
      done = Math.min(total, done + chunk.length);
      onProgress?.(done, total);
    }

    if (seenNotified.size > 0) {
      aggregated.notifiedDosenCount = seenNotified.size;
      aggregated.notifiedUserIds = [...seenNotified];
    }
    aggregated.kelasCount = seenKelas.size;
    return aggregated;
  },

  async getKelasRecalcHistory(kelasKuliahId: number): Promise<KelasRecalcHistoryResponse> {
    return fetchApi<KelasRecalcHistoryResponse>(`/yudisium/kelas/${kelasKuliahId}/recalc-history`);
  },

  async acknowledgeKelasRecalc(
    kelasKuliahId: number,
    recalcLogId: string,
  ): Promise<{ alreadyAcknowledged: boolean; recalcLogId: string }> {
    return fetchApi<{ alreadyAcknowledged: boolean; recalcLogId: string }>(
      `/yudisium/kelas/${kelasKuliahId}/recalc-ack`,
      {
        method: 'POST',
        body: JSON.stringify({ recalcLogId }),
      },
    );
  },

  async getExamEligibility(
    mhsId: number,
    periodeId: string,
  ): Promise<{
    bimbingan: { eligible: boolean };
    classes: {
      mataKuliahKode: string;
      mataKuliahNama: string;
      namaKelas: string;
      attendanceRate: number;
      presentMeetings: number;
      totalMeetings: number;
      eligible: boolean;
    }[];
  }> {
    return fetchApi(`/khs/mahasiswa/${mhsId}/periode/${periodeId}/eligibility`);
  },

  async lockKelas(kelasKuliahId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/yudisium/kelas/${kelasKuliahId}/lock`, {
      method: 'POST',
    });
  },

  async unlockKelas(kelasKuliahId: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/yudisium/kelas/${kelasKuliahId}/unlock`, {
      method: 'POST',
    });
  },

  async setNilaiWithheld(
    kelasKuliahId: number,
    krsIds: number[],
    withheld: boolean,
  ): Promise<{ success: boolean; updatedCount: number; krsIds: number[]; withheld: boolean }> {
    return fetchApi<{ success: boolean; updatedCount: number; krsIds: number[]; withheld: boolean }>(
      `/yudisium/kelas/${kelasKuliahId}/withhold`,
      {
        method: 'POST',
        body: JSON.stringify({ krsIds, withheld }),
      },
    );
  },

  async getPddiktiStats(): Promise<{
    mahasiswa: { total: number; synced: number; unsynced: number };
    kelasKuliah: { total: number; synced: number; unsynced: number };
    krs: { total: number; synced: number; unsynced: number };
  }> {
    return fetchApi('/pddikti/stats');
  },

  async syncPddikti(): Promise<{
    message: string;
    details: {
      prodiSynced: number;
      mataKuliahSynced: number;
      mahasiswaSynced: number;
      kelasSynced: number;
      krsSynced: number;
    };
  }> {
    return fetchApi('/pddikti/sync', {
      method: 'POST',
    });
  },

  async getPullEntities(): Promise<{
    writeGuard: boolean;
    entities: PullEntityMeta[];
  }> {
    return fetchApi('/pddikti/pull/entities');
  },

  async getPullPreview(entity: PullEntityKey, filter?: string): Promise<PullPreviewResult> {
    const params = new URLSearchParams({ entity });
    if (filter?.trim()) params.set('filter', filter.trim());
    return fetchApi(`/pddikti/pull/preview?${params.toString()}`);
  },

  async applyPull(payload: {
    entity: PullEntityKey;
    feederIds: string[];
    conflictResolution?: ConflictResolution;
    filter?: string;
  }): Promise<PullApplyResult> {
    return fetchApi('/pddikti/pull/apply', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // --- LAPORAN ---
  async getRekapNilai(mahasiswaId: number, periodeId?: string) {
    const url = periodeId
      ? `/khs/rekap-nilai/${mahasiswaId}?periodeId=${periodeId}`
      : `/khs/rekap-nilai/${mahasiswaId}`;
    return fetchApi<RekapNilai>(url);
  },

  async getRekapPerProdi(periodeId?: string) {
    const url = periodeId ? `/khs/rekap-per-prodi?periodeId=${periodeId}` : '/khs/rekap-per-prodi';
    return fetchApi<RekapPerProdi>(url);
  },

  async getMatriksNilaiMK(periodeId?: string, prodiId?: number, search?: string, page = 1, limit = 20) {
    const params = new URLSearchParams();
    if (periodeId) params.append('periodeId', periodeId);
    if (prodiId) params.append('prodiId', String(prodiId));
    if (search) params.append('search', search);
    params.append('page', String(page));
    params.append('limit', String(limit));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return fetchApi<
      | MatriksNilaiMkItem[]
      | {
          data: MatriksNilaiMkItem[];
          pagination: { total: number; page: number; limit: number; totalPages: number };
        }
    >(`/khs/matriks-nilai${qs}`);
  },

  async getDetailNilaiMK(mataKuliahId: number, periodeId?: string) {
    const qs = periodeId ? `?periodeId=${periodeId}` : '';
    return fetchApi<DetailNilaiMk>(`/khs/mata-kuliah/${mataKuliahId}/detail-nilai${qs}`);
  },

  async getYudisiumStats(periodeId?: string) {
    const qs = periodeId ? `?periodeId=${periodeId}` : '';
    return fetchApi<YudisiumStats>(`/yudisium/stats${qs}`);
  },

  async getMahasiswaKeluarStats(periodeId?: string) {
    const qs = periodeId ? `?periodeId=${periodeId}` : '';
    return fetchApi<MahasiswaKeluarStats>(`/mahasiswa-keluar/stats${qs}`);
  },

  // --- KONVERSI NILAI ---
  async getAllKonversi(programStudiId?: number): Promise<KonversiNilai[]> {
    const url = programStudiId ? `/khs/konversi?programStudiId=${programStudiId}` : '/khs/konversi';
    return fetchApi<KonversiNilai[]>(url);
  },

  async saveKonversi(data: KonversiNilai): Promise<KonversiNilai> {
    return fetchApi<KonversiNilai>('/khs/konversi', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async deleteKonversi(id: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/khs/konversi/${id}`, {
      method: 'DELETE',
    });
  },

  async getKonversiRekap(targetMax?: number): Promise<KonversiRekap> {
    const qs = targetMax ? `?targetMax=${targetMax}` : '';
    return fetchApi<KonversiRekap>(`/khs/konversi/rekap${qs}`);
  },

  async bulkSaveKonversi(payload: {
    targetMax?: number;
    rules: Array<{
      id: number;
      nilaiHuruf?: string;
      bobotIndeks?: string | number;
      nilaiMin: string | number;
      nilaiMax: string | number;
      predikat?: string;
    }>;
  }): Promise<{ updated: number; failed: number; results: { id: number; status: string; error?: string }[] }> {
    return fetchApi<{ updated: number; failed: number; results: { id: number; status: string; error?: string }[] }>(
      '/khs/konversi/bulk',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  // --- SKALA PREDIKAT KELULUSAN ---
  async getAllPredikat(): Promise<PredikatKelulusan[]> {
    return fetchApi<PredikatKelulusan[]>('/khs/predikat');
  },

  async savePredikat(data: PredikatKelulusan): Promise<PredikatKelulusan> {
    return fetchApi<PredikatKelulusan>('/khs/predikat', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async deletePredikat(id: number): Promise<{ message: string }> {
    return fetchApi<{ message: string }>(`/khs/predikat/${id}`, {
      method: 'DELETE',
    });
  },

  // --- LAPORAN IP SEMESTER & IPK ---
  async getLaporanIpk(params: {
    periodeId: string;
    programStudiId?: string;
    angkatan?: string;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
    exportAll?: boolean;
  }): Promise<LaporanIpkResponse> {
    const q = new URLSearchParams();
    q.set('periodeId', params.periodeId);
    if (params.programStudiId) q.set('programStudiId', params.programStudiId);
    if (params.angkatan) q.set('angkatan', params.angkatan);
    if (params.search) q.set('search', params.search);
    if (params.sortBy) q.set('sortBy', params.sortBy);
    if (params.sortOrder) q.set('sortOrder', params.sortOrder);
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    if (params.exportAll) q.set('exportAll', 'true');
    return fetchApi<LaporanIpkResponse>(`/khs/laporan-ipk?${q.toString()}`);
  },

  // --- LAPORAN PEROLEHAN NILAI SEMESTER (RAPAT KELULUSAN) ---
  async getLaporanNilaiSemester(params: {
    periodeId: string;
    programStudiId?: string;
    angkatan?: string;
    semesterMk?: number;
    tanpaSemester?: boolean;
    search?: string;
    includeTanpaKrs?: boolean;
    hanyaDirilis?: boolean;
  }): Promise<LaporanNilaiSemesterResponse> {
    const q = new URLSearchParams();
    q.set('periodeId', params.periodeId);
    if (params.programStudiId) q.set('programStudiId', params.programStudiId);
    if (params.angkatan) q.set('angkatan', params.angkatan);
    if (params.semesterMk !== undefined) q.set('semesterMk', String(params.semesterMk));
    if (params.tanpaSemester) q.set('tanpaSemester', 'true');
    if (params.search) q.set('search', params.search);
    if (params.includeTanpaKrs) q.set('includeTanpaKrs', 'true');
    if (params.hanyaDirilis !== undefined) q.set('hanyaDirilis', params.hanyaDirilis ? 'true' : 'false');
    return fetchApi<LaporanNilaiSemesterResponse>(`/khs/laporan-nilai-semester?${q.toString()}`);
  },

  async getLaporanNilaiSemesterDetailMk(params: {
    periodeId: string;
    programStudiId: string;
    mataKuliahId: number;
    search?: string;
    hanyaDirilis?: boolean;
  }): Promise<LaporanNilaiSemesterDetailMkResponse> {
    const q = new URLSearchParams();
    q.set('periodeId', params.periodeId);
    q.set('programStudiId', params.programStudiId);
    q.set('mataKuliahId', String(params.mataKuliahId));
    if (params.search) q.set('search', params.search);
    if (params.hanyaDirilis !== undefined) q.set('hanyaDirilis', params.hanyaDirilis ? 'true' : 'false');
    return fetchApi<LaporanNilaiSemesterDetailMkResponse>(`/khs/laporan-nilai-semester/detail-mk?${q.toString()}`);
  },
};

export interface LaporanNilaiSemesterDetailSub {
  nama: string;
  bobot: number;
  nilai: number | null;
}

export interface LaporanNilaiSemesterDetailKomponen {
  nama: string;
  bobot: number;
  nilai: number | null;
  /** `true` bila `nilai` sah dipakai (nilai langsung atau agregasi sub yang lengkap). */
  isComplete: boolean;
  /** `true` bila `nilai` berasal dari agregasi sub-komponen (tidak ada nilai langsung). */
  isAggregated: boolean;
  subKomponen: LaporanNilaiSemesterDetailSub[];
}

export interface LaporanNilaiSemesterDetailMahasiswa {
  nim: string;
  nama: string;
  /** Kelas administratif mahasiswa (`1A` / `1A · Spesialisasi`). */
  kelas: string;
  /** Kelas kuliah MK ini (`kelas_kuliah.nama_kelas`) untuk attempt tersebut. */
  kelasKuliah: string;
  isReleased: boolean;
  nilaiAngka: number | null;
  nilaiHuruf: string | null;
  nilaiIndeks: number | null;
  komponen: LaporanNilaiSemesterDetailKomponen[];
}

export interface LaporanNilaiSemesterDetailMkResponse {
  meta: {
    periodeId: string;
    mataKuliahId: number;
    kode: string;
    nama: string;
    sks: number;
    dosen: string[];
  };
  mahasiswa: LaporanNilaiSemesterDetailMahasiswa[];
}

export type RecalcDiffCategory = 'PRESISI_FLOAT' | 'NON_PRESISI_OVERRIDE';

export interface RecalcPreviewItem {
  krsId: number;
  kelasKuliahId: number;
  periodeId: string;
  programStudiId: number;
  prodiKode: string;
  prodiNama: string;
  kodeMk: string;
  namaMk: string;
  namaKelas: string;
  isLocked: boolean;
  dosenPengampu: string[];
  nim: string;
  namaMahasiswa: string;
  nilaiLama: string;
  nilaiBaru: string;
  selisih: string;
  hurufLama: string;
  hurufBaru: string;
  berubahHuruf: boolean;
  indeksBaru: string;
  kategori: RecalcDiffCategory;
}

export interface RecalcPreviewSummary {
  totalAudited: number;
  totalDiff: number;
  precisionFloatCount: number;
  overrideCount: number;
  hurufChangedCount: number;
  lockedCount: number;
  unlockedCount: number;
}

export interface RecalcPreviewResponse {
  summary: RecalcPreviewSummary;
  items: RecalcPreviewItem[];
}

export interface RecalcChangeRecord {
  krsId: number;
  nim: string;
  namaMahasiswa: string;
  nilaiLama: string;
  nilaiBaru: string;
  selisih: string;
  hurufLama: string;
  hurufBaru: string;
  berubahHuruf: boolean;
}

export interface RecalcApplyLogSummary {
  kelasKuliahId: number;
  auditLogId: string | null;
  updatedCount: number;
  hurufChangedCount: number;
}

export interface RecalcApplyResponse {
  batchId: string;
  updatedCount: number;
  kelasCount: number;
  hurufChangedCount: number;
  skippedCount: number;
  notifiedDosenCount: number;
  notifiedUserIds?: number[];
  logs: RecalcApplyLogSummary[];
}

export interface RecalcAcknowledgement {
  userId: number;
  userName: string;
  acknowledgedAt: string;
}

export interface KelasRecalcLatestLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  reason: string;
  allowLocked: boolean;
  totalUpdated: number;
  hurufChangedCount: number;
  changes: RecalcChangeRecord[];
  acknowledgedByCurrentUser: boolean;
  acknowledgements: RecalcAcknowledgement[];
}

export interface KelasRecalcHistoryResponse {
  latest: KelasRecalcLatestLog | null;
}
