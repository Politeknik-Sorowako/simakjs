import { and, eq, ilike, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import {
  angkatanKurikulum,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  komponenNilai,
  konversiNilai,
  krs,
  kurikulum,
  kurikulumMataKuliah,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  pengajuanYudisium,
  periodeAkademik,
  programStudi,
  skalaPredikatKelulusan,
  subKomponenNilai,
} from '../models/schema';
import { db } from '../utils/db';
import {
  addRational,
  computeAverage,
  divRational,
  isValidNumericValue,
  mulRational,
  roundHalfUp,
  roundRatioHalfUp,
  roundRationalHalfUp,
  toRational,
  ZERO_RATIONAL,
} from '../utils/decimal-math';
import { computeKomponenScore, resolveAggregationMode } from '../utils/grade-calc';
import { formatKelasLabel, parseKelasLabel } from '../utils/kelas-label';
import { isNilaiReleased } from '../utils/nilai-release';
import { isPeriodeStarted, parsePeriodeId } from '../utils/periode-akademik';
import { buildSemesterMkMaps, resolveSemesterMk } from '../utils/semester-mk';
import { KelasMahasiswaService } from './kelas-mahasiswa.service';
import { KhsService } from './khs.service';

export type StatusSemesterNilai = 'LULUS' | 'TUNDA' | 'BELUM_LENGKAP' | 'TANPA_KRS' | 'CUTI';

export type JenisMataKuliah = 'teori' | 'praktik';

export interface LaporanNilaiSemesterMk {
  key: string;
  mataKuliahId: number;
  kode: string;
  nama: string;
  sks: number;
  jenis: JenisMataKuliah;
  /** Nama dosen pengampu pada kelas-kelas MK ini (periode terpilih). */
  dosen: string[];
}

export interface LaporanNilaiSemesterNilai {
  mkKey: string;
  angka: number | null;
  huruf: string | null;
  indeks: number | null;
}

export interface LaporanNilaiSemesterSebaran {
  huruf: string;
  jumlah: number;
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
  sebaran: LaporanNilaiSemesterSebaran[];
  statusSemester: StatusSemesterNilai;
  statusYudisium: string | null;
  jumlahMkGagal: number;
  jumlahMkNilaiKosong: number;
  jumlahMkNilai: number;
}

export interface LaporanNilaiSemesterRekapIps {
  jumlahMahasiswa: number;
  rataIps: number;
  belumAdaNilai: number;
  buckets: Array<{
    label: string;
    min: number;
    max: number;
    jumlah: number;
    persentase: number;
  }>;
}

export interface LaporanNilaiSemesterKelompok {
  /** Semester mata kuliah (dari kurikulum), null bila tidak terpetakan. */
  semesterMk: number | null;
  programStudiKode: string;
  programStudiNama: string;
  label: string;
  mataKuliah: LaporanNilaiSemesterMk[];
  mahasiswa: LaporanNilaiSemesterMahasiswa[];
  rekapIps: LaporanNilaiSemesterRekapIps;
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

export interface LaporanNilaiSemesterResult {
  meta: {
    periodeId: string;
    periodeNama: string;
    semesterNama: string;
    tahunAkademik: string;
    programStudi: Array<{ id: number; kode: string; nama: string; jenjang: string }> | null;
    daftarHuruf: Array<{ huruf: string; indeks: number }>;
    /** Semester mata kuliah yang tersedia pada periode ini (untuk filter). */
    daftarSemesterMk: number[];
    /** Ada MK yang semesternya tidak dapat dipetakan (opsi filter "Tanpa semester"). */
    adaSemesterTidakDiketahui: boolean;
    /** Periode belum memasuki tanggal mulai; nilai di dalamnya perlu ditinjau. */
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
    sebaranHuruf: LaporanNilaiSemesterSebaran[];
  };
  grafik: {
    distribusiIps: Array<{
      label: string;
      buckets: Array<{ label: string; jumlah: number }>;
    }>;
    trenIps: Array<{ periodeId: string; periodeNama: string; ips: number; sks: number }>;
  };
  warnings: LaporanNilaiSemesterWarning[];
  /** Jumlah warning per tipe dari SELURUH hasil (tidak terpotong). */
  warningCounts: Record<string, number>;
}

const IPS_BUCKETS: Array<{ label: string; min: number; max: number }> = [
  { label: '< 2,0', min: 0, max: 1.9999 },
  { label: '2,0 – 2,4', min: 2, max: 2.4999 },
  { label: '2,5 – 2,9', min: 2.5, max: 2.9999 },
  { label: '3,0 – 3,4', min: 3, max: 3.4999 },
  { label: '3,5 – 4,0', min: 3.5, max: 4.0001 },
];

function normalisasiHuruf(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

function toNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveJenisMk(sksTatapMuka: number | null, sksPraktek: number | null): JenisMataKuliah {
  const tatapMuka = sksTatapMuka ?? 0;
  const praktek = sksPraktek ?? 0;
  return tatapMuka === 0 && praktek > 0 ? 'praktik' : 'teori';
}

/**
 * Fallback label kelas dari `kelas_kuliah.nama_kelas` lama saat mahasiswa belum
 * terdaftar pada referensi `kelas_mahasiswa`. Hanya bentuk `XY` yang dipakai;
 * nilai lain (mis. `LEGACY`) dikembalikan apa adanya sebagai penanda.
 */
function deriveKelasLabel(names: string[]): string {
  if (names.length === 0) return '-';
  const parsed = names
    .map((name) => parseKelasLabel(name))
    .filter((parts): parts is NonNullable<ReturnType<typeof parseKelasLabel>> => parts !== null)
    .map((parts) => formatKelasLabel(parts.tingkat, parts.huruf, parts.spesialisasi));
  if (parsed.length > 0) return modeOf(parsed);
  return modeOf(names);
}

/**
 * True bila minimal satu `nama_kelas` lama bisa diurai menjadi `XY`/huruf.
 * Dipakai untuk membedakan fallback sah dari penanda mentah (mis. `LEGACY`)
 * yang tidak boleh dianggap sebagai kelas terdefinisi.
 */
function hasParsableKelasName(names: string[]): boolean {
  return names.some((name) => parseKelasLabel(name) !== null);
}

function modeOf(values: string[]): string {
  if (values.length === 0) return '-';
  const counter = new Map<string, number>();
  for (const value of values) {
    if (!value) continue;
    counter.set(value, (counter.get(value) ?? 0) + 1);
  }
  let best = '-';
  let bestCount = 0;
  for (const [value, total] of counter) {
    if (total > bestCount) {
      best = value;
      bestCount = total;
    }
  }
  return best;
}

/**
 * Laporan perolehan nilai semester untuk rapat kelulusan.
 * Sumber angka IPS/IPK WAJIB konsisten dengan KHS (`getLaporanIpk` / `getKhs`):
 * - IPS & IPK hanya menghitung attempt `useInGpa = true` dan `isApproved = true`.
 * - Nomor semester memakai `KhsService.hitungSemesterBatch` (satu sumber matematika).
 */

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

export interface LaporanNilaiSemesterDetailMkResult {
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

export class LaporanNilaiSemesterService {
  static async getLaporan(params: {
    periodeId: string;
    programStudiId?: number;
    programStudiIds?: number[];
    angkatan?: string;
    /** Filter semester mata kuliah (dari kurikulum), bukan semester mahasiswa. */
    semesterMk?: number;
    /** Filter khusus kelompok "Semester tidak diketahui". */
    tanpaSemester?: boolean;
    search?: string;
    includeTanpaKrs?: boolean;
    /** Hanya tampilkan nilai dari kelas yang sudah dikunci/dirilis dosen. */
    hanyaDirilis?: boolean;
  }): Promise<LaporanNilaiSemesterResult> {
    const {
      periodeId,
      programStudiId,
      programStudiIds,
      angkatan,
      semesterMk,
      tanpaSemester = false,
      search,
      includeTanpaKrs = false,
      hanyaDirilis = false,
    } = params;

    const [periode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.id, periodeId));
    if (!periode) throw new Error('Periode akademik tidak ditemukan.');

    const info = parsePeriodeId(periodeId);
    const semesterNama = info?.semesterNama ?? 'GANJIL';
    const tahunAkademik = info?.tahunAkademik ?? periodeId;
    const periodeBelumDimulai = !isPeriodeStarted(periodeId);

    // Program studi wajib dipilih (divalidasi controller). Dipakai untuk header
    // laporan dan nama berkas ekspor, termasuk saat belum ada mahasiswa.
    const prodiLookupIds = programStudiId !== undefined ? [programStudiId] : (programStudiIds ?? []);
    const prodiRows =
      prodiLookupIds.length > 0
        ? await db
            .select({
              id: programStudi.id,
              kode: programStudi.kode,
              nama: programStudi.nama,
              jenjang: programStudi.jenjang,
            })
            .from(programStudi)
            .where(inArray(programStudi.id, prodiLookupIds))
        : [];
    const prodiInfo = prodiRows.find((p) => p.id === programStudiId) ?? prodiRows[0] ?? null;
    if (programStudiId !== undefined && !prodiInfo) {
      throw new Error('Program studi tidak ditemukan.');
    }

    // ---------- 1. Referensi nilai & predikat ----------
    const predikats = await db.select().from(skalaPredikatKelulusan);

    const konversiConditions = [];
    if (programStudiId) {
      konversiConditions.push(
        or(isNull(konversiNilai.programStudiId), eq(konversiNilai.programStudiId, programStudiId)),
      );
    } else if (programStudiIds && programStudiIds.length > 0) {
      konversiConditions.push(
        or(isNull(konversiNilai.programStudiId), inArray(konversiNilai.programStudiId, programStudiIds)),
      );
    } else {
      konversiConditions.push(isNull(konversiNilai.programStudiId));
    }
    const konversiRows = await db
      .select()
      .from(konversiNilai)
      .where(and(...konversiConditions));

    const hurufMap = new Map<string, number>();
    for (const row of konversiRows) {
      const huruf = normalisasiHuruf(row.nilaiHuruf);
      if (!huruf) continue;
      const indeks = toNumber(row.bobotIndeks) ?? 0;
      const existing = hurufMap.get(huruf);
      if (existing === undefined || indeks > existing) hurufMap.set(huruf, indeks);
    }
    // Fallback agar laporan tetap berjalan saat konfigurasi konversi kosong.
    if (hurufMap.size === 0) {
      for (const [huruf, indeks] of [
        ['A', 4],
        ['A-', 3.75],
        ['B+', 3.5],
        ['B', 3],
        ['B-', 2.75],
        ['C+', 2.5],
        ['C', 2],
        ['D', 1],
        ['E', 0],
      ] as Array<[string, number]>) {
        hurufMap.set(huruf, indeks);
      }
    }

    const daftarHuruf = [...hurufMap.entries()]
      .map(([huruf, indeks]) => ({ huruf, indeks }))
      .sort((a, b) => b.indeks - a.indeks || a.huruf.localeCompare(b.huruf));

    const hurufGagal = new Set(daftarHuruf.filter((h) => h.indeks < 2).map((h) => h.huruf));

    // ---------- 2. Populasi mahasiswa ----------
    const studentConditions: SQL[] = [];
    if (programStudiId) {
      studentConditions.push(eq(mahasiswa.programStudiId, programStudiId));
    } else if (programStudiIds && programStudiIds.length > 0) {
      studentConditions.push(inArray(mahasiswa.programStudiId, programStudiIds));
    }
    if (angkatan) studentConditions.push(eq(mahasiswa.angkatan, angkatan));
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      const searchCondition = or(ilike(mahasiswa.nim, term), ilike(mahasiswa.nama, term));
      if (searchCondition) studentConditions.push(searchCondition);
    }

    const mhsWithKrs = db
      .selectDistinct({ mahasiswaId: krs.mahasiswaId })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(eq(kelasKuliah.periodeId, periodeId))
      .as('mhs_krs_period');

    if (includeTanpaKrs) {
      const fallback = or(isNotNull(mhsWithKrs.mahasiswaId), inArray(mahasiswa.status, ['aktif', 'cuti']));
      if (fallback) studentConditions.push(fallback);
    } else {
      studentConditions.push(isNotNull(mhsWithKrs.mahasiswaId));
    }

    const baseStudents = await db
      .select({
        id: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        angkatan: mahasiswa.angkatan,
        status: mahasiswa.status,
        programStudiKode: programStudi.kode,
        programStudiNama: programStudi.nama,
        programStudiJenjang: programStudi.jenjang,
        programStudiId: programStudi.id,
      })
      .from(mahasiswa)
      .innerJoin(programStudi, eq(mahasiswa.programStudiId, programStudi.id))
      .leftJoin(mhsWithKrs, eq(mahasiswa.id, mhsWithKrs.mahasiswaId))
      .where(and(...studentConditions))
      .orderBy(mahasiswa.nim);

    const emptyResult = (): LaporanNilaiSemesterResult => ({
      meta: {
        periodeId,
        periodeNama: periode.nama,
        semesterNama,
        tahunAkademik,
        programStudi: prodiInfo ? [prodiInfo] : null,
        daftarHuruf,
        daftarSemesterMk: [],
        adaSemesterTidakDiketahui: false,
        periodeBelumDimulai,
        generatedAt: new Date().toISOString(),
      },
      kelompok: [],
      summary: {
        totalMahasiswa: 0,
        rataRataIps: 0,
        rataRataIpk: 0,
        jumlahLulus: 0,
        jumlahTunda: 0,
        jumlahBelumLengkap: 0,
        jumlahCuti: 0,
        jumlahTanpaKrs: 0,
        sebaranHuruf: daftarHuruf.map((h) => ({ huruf: h.huruf, jumlah: 0 })),
      },
      grafik: { distribusiIps: [], trenIps: [] },
      warnings: [],
      warningCounts: {},
    });

    if (baseStudents.length === 0) return emptyResult();

    const studentIds = baseStudents.map((s) => s.id);

    // ---------- 3. Baris KRS periode terpilih ----------
    const krsRows = await db
      .select({
        krsId: krs.id,
        mahasiswaId: krs.mahasiswaId,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        useInGpa: krs.useInGpa,
        isApproved: krs.isApproved,
        namaKelas: kelasKuliah.namaKelas,
        kelasKuliahId: kelasKuliah.id,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
        mataKuliahId: mataKuliah.id,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        sksTotal: mataKuliah.sksTotal,
        sksTatapMuka: mataKuliah.sksTatapMuka,
        sksPraktek: mataKuliah.sksPraktek,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(inArray(krs.mahasiswaId, studentIds), eq(kelasKuliah.periodeId, periodeId)))
      .orderBy(mataKuliah.kode);

    // ---------- 3a. Peta dosen pengampu per mata kuliah ----------
    const kelasIdsForDosen = [...new Set(krsRows.map((row) => row.kelasKuliahId))];
    const kelasToMkId = new Map(krsRows.map((row) => [row.kelasKuliahId, row.mataKuliahId] as const));
    const dosenNamesByMk = new Map<number, Set<string>>();
    if (kelasIdsForDosen.length > 0) {
      const dosenRows = await db
        .select({ kelasKuliahId: dosenPengajarKelas.kelasKuliahId, nama: dosen.nama })
        .from(dosenPengajarKelas)
        .innerJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
        .where(inArray(dosenPengajarKelas.kelasKuliahId, kelasIdsForDosen));
      for (const row of dosenRows) {
        const mkId = kelasToMkId.get(row.kelasKuliahId);
        if (mkId === undefined) continue;
        const set = dosenNamesByMk.get(mkId) ?? new Set<string>();
        if (row.nama?.trim()) set.add(row.nama.trim());
        dosenNamesByMk.set(mkId, set);
      }
    }

    // ---------- 3b. Peta semester mata kuliah (kurikulum) ----------
    // Semester MK diambil dari `kurikulum_mata_kuliah` lewat kurikulum yang
    // terikat pada angkatan mahasiswa, BUKAN dari semester mahasiswa. Ini
    // menangani mahasiswa cuti/aktif kembali yang mengambil MK semester lama.
    const prodiAngkatanPairs = new Map<number, Set<string>>();
    for (const student of baseStudents) {
      if (!student.angkatan) continue;
      const set = prodiAngkatanPairs.get(student.programStudiId) ?? new Set<string>();
      set.add(student.angkatan);
      prodiAngkatanPairs.set(student.programStudiId, set);
    }

    const bindings = await db
      .select({
        programStudiId: angkatanKurikulum.programStudiId,
        angkatan: angkatanKurikulum.angkatan,
        kurikulumId: angkatanKurikulum.kurikulumId,
      })
      .from(angkatanKurikulum)
      .where(
        and(
          inArray(angkatanKurikulum.programStudiId, [...prodiAngkatanPairs.keys()]),
          eq(angkatanKurikulum.isActive, true),
        ),
      );

    const kurikulumByAngkatan = new Map<string, number>();
    for (const binding of bindings) {
      if (!prodiAngkatanPairs.get(binding.programStudiId)?.has(binding.angkatan)) continue;
      kurikulumByAngkatan.set(`${binding.programStudiId}:${binding.angkatan}`, binding.kurikulumId);
    }

    const kurikulumIds = [...new Set(kurikulumByAngkatan.values())];
    const semesterMkByKurikulum = new Map<string, number>();
    if (kurikulumIds.length > 0) {
      const rows = await db
        .select({
          kurikulumId: kurikulumMataKuliah.kurikulumId,
          mataKuliahId: kurikulumMataKuliah.mataKuliahId,
          semester: kurikulumMataKuliah.semester,
        })
        .from(kurikulumMataKuliah)
        .where(inArray(kurikulumMataKuliah.kurikulumId, kurikulumIds));
      for (const row of rows) {
        semesterMkByKurikulum.set(`${row.kurikulumId}:${row.mataKuliahId}`, row.semester);
      }
    }

    // Fallback prodi (mis. binding angkatan belum diatur): pakai pemetaan MK
    // dari kurikulum prodi mana pun, semester terkecil agar deterministik.
    const semesterMkByProdi = new Map<string, number>();
    const prodiIdsForSemester = [...new Set(baseStudents.map((s) => s.programStudiId))];
    if (prodiIdsForSemester.length > 0) {
      const rows = await db
        .select({
          programStudiId: kurikulum.programStudiId,
          mataKuliahId: kurikulumMataKuliah.mataKuliahId,
          semester: kurikulumMataKuliah.semester,
        })
        .from(kurikulumMataKuliah)
        .innerJoin(kurikulum, eq(kurikulumMataKuliah.kurikulumId, kurikulum.id))
        .where(inArray(kurikulum.programStudiId, prodiIdsForSemester));
      for (const row of rows) {
        const key = `${row.programStudiId}:${row.mataKuliahId}`;
        const existing = semesterMkByProdi.get(key);
        if (existing === undefined || row.semester < existing) semesterMkByProdi.set(key, row.semester);
      }
    }

    // Resolver bersama (kurikulum angkatan → kurikulum prodi → digit kode MK →
    // tidak diketahui). Fallback digit kode menutup MK legacy yang belum
    // dipetakan ke kurikulum sehingga tidak menumpuk di "Semester tidak diketahui".
    const semesterMaps = buildSemesterMkMaps(
      bindings,
      [...semesterMkByKurikulum.entries()].map(([key, semester]) => {
        const [kurikulumId, mataKuliahId] = key.split(':').map((v) => Number.parseInt(v, 10));
        return { kurikulumId, mataKuliahId, semester };
      }),
      [...semesterMkByProdi.entries()].map(([key, semester]) => {
        const [programStudiId, mataKuliahId] = key.split(':').map((v) => Number.parseInt(v, 10));
        return { programStudiId, mataKuliahId, semester };
      }),
      prodiAngkatanPairs,
    );

    // ---------- 4. IPK kumulatif ----------
    const kumulatifRows = await db
      .select({
        mahasiswaId: krs.mahasiswaId,
        totalSks: sql<string>`COALESCE(SUM(${mataKuliah.sksTotal}), 0)`.as('total_sks'),
        totalMutu: sql<string>`COALESCE(SUM(CAST(${krs.nilaiIndeks} AS numeric) * ${mataKuliah.sksTotal}), 0)`.as(
          'total_mutu',
        ),
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(
        and(
          inArray(krs.mahasiswaId, studentIds),
          sql`${kelasKuliah.periodeId} <= ${periodeId}`,
          eq(krs.isApproved, true),
          eq(krs.useInGpa, true),
          isNotNull(krs.nilaiIndeks),
          hanyaDirilis ? and(eq(kelasKuliah.isLocked, true), eq(krs.isWithheld, false)) : undefined,
        ),
      )
      .groupBy(krs.mahasiswaId);

    const kumulatifMap = new Map<number, { sks: number; mutuRaw: string }>();
    for (const row of kumulatifRows) {
      kumulatifMap.set(row.mahasiswaId, {
        sks: Number.parseInt(row.totalSks, 10) || 0,
        mutuRaw: String(row.totalMutu ?? '0'),
      });
    }

    // ---------- 5. Tren IPS antar periode ----------
    const isSemesterFiltered = semesterMk !== undefined || tanpaSemester;
    const matchesSemesterFilter = (sem: number | null) =>
      tanpaSemester ? sem === null : semesterMk === undefined || sem === semesterMk;

    const periodeNames = await db.select({ id: periodeAkademik.id, nama: periodeAkademik.nama }).from(periodeAkademik);
    const periodeNameMap = new Map(periodeNames.map((p) => [p.id, p.nama]));

    let trenIpsList: Array<{ periodeId: string; periodeNama: string; ips: number; sks: number }> = [];
    if (!isSemesterFiltered) {
      const trenRows = await db
        .select({
          periodeId: kelasKuliah.periodeId,
          totalSks: sql<string>`COALESCE(SUM(${mataKuliah.sksTotal}), 0)`.as('total_sks'),
          totalMutu:
            sql<string>`COALESCE(SUM(CASE WHEN ${krs.nilaiIndeks} IS NOT NULL THEN CAST(${krs.nilaiIndeks} AS numeric) * ${mataKuliah.sksTotal} ELSE 0 END), 0)`.as(
              'total_mutu',
            ),
        })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .where(
          and(
            inArray(krs.mahasiswaId, studentIds),
            sql`${kelasKuliah.periodeId} <= ${periodeId}`,
            eq(krs.isApproved, true),
            eq(krs.useInGpa, true),
            hanyaDirilis ? and(eq(kelasKuliah.isLocked, true), eq(krs.isWithheld, false)) : undefined,
          ),
        )
        .groupBy(kelasKuliah.periodeId)
        .orderBy(kelasKuliah.periodeId);

      trenIpsList = trenRows.map((row) => {
        const sks = Number.parseInt(row.totalSks, 10) || 0;
        const mutuRaw = String(row.totalMutu ?? '0');
        return {
          periodeId: row.periodeId,
          periodeNama: periodeNameMap.get(row.periodeId) ?? row.periodeId,
          ips: sks > 0 ? roundRatioHalfUp(mutuRaw, sks, 2) : 0,
          sks,
        };
      });
    } else {
      // Saat filter semester MK aktif, tren antar-periode dihitung khusus dari
      // perolehan nilai MK pada semester MK tersebut lintas kohort prodi.
      const histStudentConditions: SQL[] = [];
      if (programStudiId) {
        histStudentConditions.push(eq(mahasiswa.programStudiId, programStudiId));
      } else if (programStudiIds && programStudiIds.length > 0) {
        histStudentConditions.push(inArray(mahasiswa.programStudiId, programStudiIds));
      }
      if (angkatan) histStudentConditions.push(eq(mahasiswa.angkatan, angkatan));
      if (search && search.trim()) {
        const term = `%${search.trim()}%`;
        const searchCond = or(ilike(mahasiswa.nim, term), ilike(mahasiswa.nama, term));
        if (searchCond) histStudentConditions.push(searchCond);
      }

      const histRows = await db
        .select({
          periodeId: kelasKuliah.periodeId,
          programStudiId: mahasiswa.programStudiId,
          angkatan: mahasiswa.angkatan,
          mataKuliahId: mataKuliah.id,
          kodeMk: mataKuliah.kode,
          sksTotal: mataKuliah.sksTotal,
          nilaiIndeks: krs.nilaiIndeks,
        })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
        .where(
          and(
            sql`${kelasKuliah.periodeId} <= ${periodeId}`,
            eq(krs.isApproved, true),
            eq(krs.useInGpa, true),
            histStudentConditions.length > 0 ? and(...histStudentConditions) : undefined,
            hanyaDirilis ? and(eq(kelasKuliah.isLocked, true), eq(krs.isWithheld, false)) : undefined,
          ),
        )
        .orderBy(kelasKuliah.periodeId);

      // Lengkapi peta kurikulum angkatan historis yang belum ada di baseStudents.
      const histProdiIds = [
        ...new Set(histRows.map((r) => r.programStudiId).filter((id): id is number => id !== null)),
      ];
      const allBindings =
        histProdiIds.length > 0
          ? await db
              .select({
                programStudiId: angkatanKurikulum.programStudiId,
                angkatan: angkatanKurikulum.angkatan,
                kurikulumId: angkatanKurikulum.kurikulumId,
              })
              .from(angkatanKurikulum)
              .where(and(inArray(angkatanKurikulum.programStudiId, histProdiIds), eq(angkatanKurikulum.isActive, true)))
          : bindings;

      const allKurikulumIds = [...new Set(allBindings.map((b) => b.kurikulumId))];
      const missingKurikulumIds = allKurikulumIds.filter((kid) => !kurikulumIds.includes(kid));
      if (missingKurikulumIds.length > 0) {
        const extraRows = await db
          .select({
            kurikulumId: kurikulumMataKuliah.kurikulumId,
            mataKuliahId: kurikulumMataKuliah.mataKuliahId,
            semester: kurikulumMataKuliah.semester,
          })
          .from(kurikulumMataKuliah)
          .where(inArray(kurikulumMataKuliah.kurikulumId, missingKurikulumIds));
        for (const row of extraRows) {
          semesterMkByKurikulum.set(`${row.kurikulumId}:${row.mataKuliahId}`, row.semester);
        }
      }

      const histSemesterMaps = buildSemesterMkMaps(
        allBindings,
        [...semesterMkByKurikulum.entries()].map(([key, semester]) => {
          const [kurikulumId, mataKuliahId] = key.split(':').map((v) => Number.parseInt(v, 10));
          return { kurikulumId, mataKuliahId, semester };
        }),
        [...semesterMkByProdi.entries()].map(([key, semester]) => {
          const [pId, mataKuliahId] = key.split(':').map((v) => Number.parseInt(v, 10));
          return { programStudiId: pId, mataKuliahId, semester };
        }),
      );

      const aggByPeriode = new Map<string, { sks: number; mutuRat: typeof ZERO_RATIONAL }>();
      for (const row of histRows) {
        if (row.programStudiId === null) continue;
        const resolved = resolveSemesterMk(
          {
            programStudiId: row.programStudiId,
            angkatan: row.angkatan,
            mataKuliahId: row.mataKuliahId,
            kodeMk: row.kodeMk,
          },
          histSemesterMaps,
        );
        if (!matchesSemesterFilter(resolved.semester)) continue;
        const current = aggByPeriode.get(row.periodeId) ?? { sks: 0, mutuRat: ZERO_RATIONAL };
        current.sks += row.sksTotal;
        if (isValidNumericValue(row.nilaiIndeks)) {
          current.mutuRat = addRational(
            current.mutuRat,
            mulRational(toRational(row.nilaiIndeks), toRational(row.sksTotal)),
          );
        }
        aggByPeriode.set(row.periodeId, current);
      }

      trenIpsList = [...aggByPeriode.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([pId, agg]) => ({
          periodeId: pId,
          periodeNama: periodeNameMap.get(pId) ?? pId,
          ips: agg.sks > 0 ? roundRationalHalfUp(divRational(agg.mutuRat, toRational(agg.sks)), 2) : 0,
          sks: agg.sks,
        }));
    }

    // ---------- 6. Status yudisium & nomor semester ----------
    const yudisiumRows = await db
      .select({ mahasiswaId: pengajuanYudisium.mahasiswaId, status: pengajuanYudisium.status })
      .from(pengajuanYudisium)
      .where(inArray(pengajuanYudisium.mahasiswaId, studentIds));
    const yudisiumMap = new Map(yudisiumRows.map((row) => [row.mahasiswaId, row.status]));

    const angkatanMap = new Map(baseStudents.map((s) => [s.id, s.angkatan]));
    const semesterMap = await KhsService.hitungSemesterBatch(studentIds, periodeId, angkatanMap);

    // Label kelas dari referensi `kelas_mahasiswa`. Jika tabel belum tersedia
    // (deploy lama), laporan tetap berjalan dengan fallback parse nama kelas.
    const kelasRefMap = await KelasMahasiswaService.getLabelMap(periodeId, studentIds).catch(
      () => new Map<number, string>(),
    );
    const warnings: LaporanNilaiSemesterWarning[] = [];

    if (periodeBelumDimulai) {
      warnings.push({
        tipe: 'PERIODE_BELUM_DIMULAI',
        pesan: `Periode ${periode.nama} belum memasuki tanggal mulai; nilai pada periode ini perlu ditinjau.`,
        detail: periodeId,
      });
    }

    const rowsByStudent = new Map<number, typeof krsRows>();
    for (const row of krsRows) {
      const list = rowsByStudent.get(row.mahasiswaId);
      if (list) list.push(row);
      else rowsByStudent.set(row.mahasiswaId, [row]);
    }

    const selectedKrsByStudent = new Map<number, Map<number, (typeof krsRows)[number]>>();
    const semesterMkByKrsId = new Map<number, number | null>();
    const daftarSemesterMkSet = new Set<number>();
    const semesterTidakDiketahuiMk = new Map<number, string>();
    const studentById = new Map(baseStudents.map((s) => [s.id, s]));

    for (const row of krsRows) {
      const student = studentById.get(row.mahasiswaId);
      const resolved = student
        ? resolveSemesterMk(
            {
              programStudiId: student.programStudiId,
              angkatan: student.angkatan,
              mataKuliahId: row.mataKuliahId,
              kodeMk: row.kodeMk,
            },
            semesterMaps,
          )
        : { semester: null, sumber: 'tidak-diketahui' as const };

      semesterMkByKrsId.set(row.krsId, resolved.semester);
      if (resolved.semester !== null) daftarSemesterMkSet.add(resolved.semester);
      else if (!semesterTidakDiketahuiMk.has(row.mataKuliahId)) {
        semesterTidakDiketahuiMk.set(row.mataKuliahId, row.kodeMk);
      }
    }

    for (const [mataKuliahId, kode] of semesterTidakDiketahuiMk) {
      warnings.push({
        tipe: 'SEMESTER_MK_TIDAK_DIKETAHUI',
        mataKuliah: kode,
        detail: `MK ID ${mataKuliahId}`,
        pesan: 'Semester mata kuliah tidak dapat dipetakan dari kurikulum maupun kode MK.',
      });
    }

    // Warnings mengikuti filter semester agar panel catatan data konsisten.
    const rowVisible = (row: (typeof krsRows)[number]) => {
      if (tanpaSemester) return semesterMkByKrsId.get(row.krsId) === null;
      return semesterMk === undefined || semesterMkByKrsId.get(row.krsId) === semesterMk;
    };

    for (const student of baseStudents) {
      const rows = rowsByStudent.get(student.id) ?? [];
      const perMk = new Map<number, (typeof krsRows)[number]>();
      const duplicates = new Map<number, number>();

      for (const row of rows) {
        if (!row.isApproved && rowVisible(row)) {
          warnings.push({
            tipe: 'KRS_BELUM_DISETUJUI',
            nim: student.nim,
            nama: student.nama,
            mataKuliah: row.kodeMk,
            pesan: 'KRS belum disetujui; nilai tidak dihitung ke IPS.',
          });
        }
        const existing = perMk.get(row.mataKuliahId);
        if (!existing) {
          perMk.set(row.mataKuliahId, row);
          continue;
        }
        duplicates.set(row.mataKuliahId, (duplicates.get(row.mataKuliahId) ?? 1) + 1);
        // Utamakan attempt yang masuk GPA, lalu yang punya nilai.
        const score = (r: typeof row) =>
          (r.useInGpa ? 4 : 0) + (toNumber(r.nilaiIndeks) !== null ? 2 : 0) + (r.isApproved ? 1 : 0);
        if (score(row) > score(existing)) perMk.set(row.mataKuliahId, row);
      }

      if (duplicates.size > 0) {
        for (const [mkId, jumlah] of duplicates) {
          const mk = rows.find((r) => r.mataKuliahId === mkId);
          if (!mk || !rowVisible(mk)) continue;
          warnings.push({
            tipe: 'KRS_GANDA',
            nim: student.nim,
            nama: student.nama,
            mataKuliah: mk?.kodeMk,
            detail: `${jumlah} KRS untuk MK yang sama pada periode ini.`,
            pesan: 'Terdapat lebih dari satu KRS untuk mata kuliah yang sama; hanya satu yang dipakai.',
          });
        }
      }

      selectedKrsByStudent.set(student.id, perMk);
    }

    // ---------- 8. Bangun data mahasiswa ----------
    const students: LaporanNilaiSemesterMahasiswa[] = baseStudents.map((student) => {
      const perMk = selectedKrsByStudent.get(student.id) ?? new Map();
      const rows = [...perMk.values()];
      const allRows = rowsByStudent.get(student.id) ?? [];

      // IPS harus identik dengan KHS (`getLaporanIpk`): SEMUA attempt
      // `isApproved && useInGpa` masuk penyebut SKS, sedangkan pembilang
      // mutu hanya diisi attempt yang sudah punya `nilaiIndeks`.
      let sksSemester = 0;
      let mutuSemesterRat = ZERO_RATIONAL;
      for (const row of allRows) {
        if (!row.isApproved || !row.useInGpa) continue;
        if (hanyaDirilis && !isNilaiReleased(row.isLocked, row.isWithheld)) continue;
        sksSemester += row.sksTotal;
        if (isValidNumericValue(row.nilaiIndeks)) {
          mutuSemesterRat = addRational(
            mutuSemesterRat,
            mulRational(toRational(row.nilaiIndeks), toRational(row.sksTotal)),
          );
        }
      }

      let jumlahMkGagal = 0;
      let jumlahMkNilaiKosong = 0;
      let jumlahMkNilai = 0;
      const sebaranCounter = new Map<string, number>();

      for (const row of rows) {
        // Nilai dari kelas yang belum dikunci/dirilis atau rilis mahasiswa yang ditahan dianggap pending.
        if (hanyaDirilis && !isNilaiReleased(row.isLocked, row.isWithheld)) {
          jumlahMkNilaiKosong++;
          if (rowVisible(row)) {
            warnings.push({
              tipe: 'NILAI_BELUM_DIRILIS',
              nim: student.nim,
              nama: student.nama,
              mataKuliah: row.kodeMk,
              pesan: 'Nilai belum dirilis/dikunci oleh dosen pengampu.',
            });
          }
          continue;
        }

        const huruf = normalisasiHuruf(row.nilaiHuruf);
        const indeks = toNumber(row.nilaiIndeks);
        if (indeks !== null) jumlahMkNilai++;
        if (!huruf) {
          jumlahMkNilaiKosong++;
          if (rowVisible(row))
            warnings.push({
              tipe: 'NILAI_KOSONG',
              nim: student.nim,
              nama: student.nama,
              mataKuliah: row.kodeMk,
              pesan: 'Mata kuliah belum memiliki nilai huruf.',
            });
          continue;
        }
        if (!hurufMap.has(huruf) && rowVisible(row)) {
          warnings.push({
            tipe: 'HURUF_TIDAK_DIKENAL',
            nim: student.nim,
            nama: student.nama,
            mataKuliah: row.kodeMk,
            detail: huruf,
            pesan: 'Nilai huruf tidak terdaftar pada aturan konversi nilai.',
          });
        }
        sebaranCounter.set(huruf, (sebaranCounter.get(huruf) ?? 0) + 1);
        if (hurufGagal.has(huruf)) jumlahMkGagal++;
      }

      const ips = sksSemester > 0 ? roundRationalHalfUp(divRational(mutuSemesterRat, toRational(sksSemester)), 2) : 0;
      const kumulatif = kumulatifMap.get(student.id) ?? { sks: 0, mutuRaw: '0' };
      const ipk = kumulatif.sks > 0 ? roundRatioHalfUp(kumulatif.mutuRaw, kumulatif.sks, 2) : 0;

      let predikat = '-';
      for (const p of predikats) {
        const min = toNumber(p.ipkMin) ?? 0;
        const max = toNumber(p.ipkMax) ?? 4;
        if (ipk >= min && ipk <= max) {
          predikat = p.predikat;
          break;
        }
      }

      const semester = semesterMap.get(student.id) ?? 1;
      const tingkat = Math.max(1, Math.ceil((semester ?? 1) / 2));

      let statusSemester: StatusSemesterNilai;
      if (rows.length === 0) {
        statusSemester = student.status === 'cuti' ? 'CUTI' : 'TANPA_KRS';
        if (student.status !== 'cuti' && semesterMk === undefined) {
          warnings.push({
            tipe: 'TANPA_KRS',
            nim: student.nim,
            nama: student.nama,
            pesan: 'Mahasiswa tidak memiliki KRS pada periode ini.',
          });
        }
      } else if (jumlahMkNilaiKosong > 0) {
        statusSemester = 'BELUM_LENGKAP';
      } else if (jumlahMkGagal > 0) {
        statusSemester = 'TUNDA';
      } else {
        statusSemester = 'LULUS';
      }

      const sebaran = daftarHuruf.map((h) => ({
        huruf: h.huruf,
        jumlah: sebaranCounter.get(h.huruf) ?? 0,
      }));
      for (const [huruf, jumlah] of sebaranCounter) {
        if (!sebaran.some((s) => s.huruf === huruf)) sebaran.push({ huruf, jumlah });
      }

      const kelasRef = kelasRefMap.get(student.id);
      const namaKelasRows = rows.map((r) => r.namaKelas);
      const kelasFallback = deriveKelasLabel(namaKelasRows);
      // Penanda mentah (mis. `LEGACY`) tetap ditampilkan, tetapi mahasiswa tetap
      // ditandai belum punya kelas terdefinisi agar bisa dilengkapi referensinya.
      if (!kelasRef && !hasParsableKelasName(namaKelasRows)) {
        warnings.push({
          tipe: 'KELAS_MAHASISWA_TIDAK_TERDEFINISI',
          nim: student.nim,
          nama: student.nama,
          pesan: 'Mahasiswa belum terdaftar pada referensi kelas mahasiswa periode ini.',
        });
      }

      return {
        mahasiswaId: student.id,
        nim: student.nim,
        nama: student.nama,
        kelas: kelasRef ?? kelasFallback,
        tingkat,
        semester: semester ?? 1,
        angkatan: student.angkatan ?? '-',
        programStudiKode: student.programStudiKode,
        programStudiNama: student.programStudiNama,
        nilai: rows.map((row) => {
          const released = !hanyaDirilis || isNilaiReleased(Boolean(row.isLocked), row.isWithheld);
          return {
            mkKey: String(row.mataKuliahId),
            angka: released ? toNumber(row.nilaiAngka) : null,
            huruf: released ? normalisasiHuruf(row.nilaiHuruf) : null,
            indeks: released ? toNumber(row.nilaiIndeks) : null,
          };
        }),
        sksSemester,
        ips,
        sksKumulatif: kumulatif.sks,
        ipk,
        predikat,
        sebaran,
        statusSemester,
        statusYudisium: yudisiumMap.get(student.id) ?? null,
        jumlahMkGagal,
        jumlahMkNilaiKosong,
        jumlahMkNilai,
      };
    });

    // ---------- 9. Kelompokkan per prodi + SEMESTER MATA KULIAH ----------
    // Mahasiswa dikelompokkan berdasarkan semester MK yang diambil, bukan
    // angkatan, sehingga mahasiswa cuti/aktif kembali muncul di kelompok MK
    // yang benar. Satu mahasiswa bisa tampil pada beberapa semester.
    const mkMetaById = new Map<number, LaporanNilaiSemesterMk>();
    for (const row of krsRows) {
      if (mkMetaById.has(row.mataKuliahId)) continue;
      mkMetaById.set(row.mataKuliahId, {
        key: String(row.mataKuliahId),
        mataKuliahId: row.mataKuliahId,
        kode: row.kodeMk,
        nama: row.namaMk,
        sks: row.sksTotal,
        jenis: resolveJenisMk(row.sksTatapMuka, row.sksPraktek),
        dosen: [...(dosenNamesByMk.get(row.mataKuliahId) ?? [])].sort((a, b) => a.localeCompare(b)),
      });
    }

    const studentByIdForGroup = new Map(students.map((s) => [s.mahasiswaId, s]));
    const groupMap = new Map<
      string,
      {
        semesterMk: number | null;
        programStudiKode: string;
        programStudiNama: string;
        mahasiswa: LaporanNilaiSemesterMahasiswa[];
        mahasiswaIds: Set<number>;
        mkIds: Set<number>;
      }
    >();

    for (const row of krsRows) {
      const semester = semesterMkByKrsId.get(row.krsId) ?? null;
      if (tanpaSemester) {
        if (semester !== null) continue;
      } else if (semesterMk !== undefined && semester !== semesterMk) {
        continue;
      }

      const student = studentByIdForGroup.get(row.mahasiswaId);
      if (!student) continue;

      const key = `${student.programStudiKode}#${semester ?? 'unknown'}`;
      const group = groupMap.get(key) ?? {
        semesterMk: semester,
        programStudiKode: student.programStudiKode,
        programStudiNama: student.programStudiNama,
        mahasiswa: [],
        mahasiswaIds: new Set<number>(),
        mkIds: new Set<number>(),
      };
      if (!group.mahasiswaIds.has(student.mahasiswaId)) {
        group.mahasiswaIds.add(student.mahasiswaId);
        group.mahasiswa.push(student);
      }
      group.mkIds.add(row.mataKuliahId);
      groupMap.set(key, group);
    }

    // Mahasiswa tanpa KRS (mode `includeTanpaKrs`) tetap ditampilkan pada
    // kelompok "Semester tidak diketahui" agar tidak hilang dari laporan.
    if (semesterMk === undefined && !tanpaSemester) {
      for (const student of students) {
        if (rowsByStudent.has(student.mahasiswaId)) continue;
        const key = `${student.programStudiKode}#unknown`;
        const group = groupMap.get(key) ?? {
          semesterMk: null,
          programStudiKode: student.programStudiKode,
          programStudiNama: student.programStudiNama,
          mahasiswa: [],
          mahasiswaIds: new Set<number>(),
          mkIds: new Set<number>(),
        };
        if (!group.mahasiswaIds.has(student.mahasiswaId)) {
          group.mahasiswaIds.add(student.mahasiswaId);
          group.mahasiswa.push(student);
        }
        groupMap.set(key, group);
      }
    }

    const kelompokList: LaporanNilaiSemesterKelompok[] = [];
    for (const group of groupMap.values()) {
      const mataKuliahList = [...group.mkIds]
        .map((id) => mkMetaById.get(id))
        .filter((mk): mk is LaporanNilaiSemesterMk => Boolean(mk))
        .sort((a, b) => {
          if (a.jenis !== b.jenis) return a.jenis === 'teori' ? -1 : 1;
          return a.kode.localeCompare(b.kode);
        });

      const groupStudents = group.mahasiswa
        .map((student) => {
          const byKey = new Map(student.nilai.map((n) => [n.mkKey, n]));
          // Kolom kelas dihitung dari MK milik kelompok ini saja, sehingga kelas
          // MK lain (mis. mahasiswa mengulang MK semester lain) tidak bocor.
          const groupRows = (rowsByStudent.get(student.mahasiswaId) ?? []).filter(
            (row) => (semesterMkByKrsId.get(row.krsId) ?? null) === group.semesterMk,
          );
          const kelasRef = kelasRefMap.get(student.mahasiswaId);
          const kelasGroup =
            kelasRef ?? (groupRows.length > 0 ? deriveKelasLabel(groupRows.map((r) => r.namaKelas)) : student.kelas);
          const groupNilai = mataKuliahList.map(
            (mk) => byKey.get(mk.key) ?? { mkKey: mk.key, angka: null, huruf: null, indeks: null },
          );
          const groupSebaranCounter = new Map<string, number>();
          for (const item of groupNilai) {
            if (!item.huruf) continue;
            groupSebaranCounter.set(item.huruf, (groupSebaranCounter.get(item.huruf) ?? 0) + 1);
          }
          const groupSebaran = daftarHuruf.map((h) => ({
            huruf: h.huruf,
            jumlah: groupSebaranCounter.get(h.huruf) ?? 0,
          }));
          for (const [huruf, jumlah] of groupSebaranCounter) {
            if (!groupSebaran.some((s) => s.huruf === huruf)) groupSebaran.push({ huruf, jumlah });
          }

          return {
            ...student,
            kelas: kelasGroup,
            // Hanya MK & sebaran huruf milik kelompok ini agar matriks dan ekspor per semester akurat.
            nilai: groupNilai,
            sebaran: groupSebaran,
          };
        })
        .sort((a, b) => a.nim.localeCompare(b.nim));

      // Hanya mahasiswa yang benar-benar punya nilai masuk distribusi IPS.
      const denganNilai = groupStudents.filter((s) => s.jumlahMkNilai > 0);
      const rataIps =
        denganNilai.length > 0
          ? computeAverage(
              denganNilai.map((s) => s.ips),
              2,
            )
          : 0;

      const buckets = IPS_BUCKETS.map((bucket) => ({
        label: bucket.label,
        min: bucket.min,
        max: bucket.max,
        jumlah: denganNilai.filter((s) => s.ips >= bucket.min && s.ips <= bucket.max).length,
        persentase:
          denganNilai.length > 0
            ? Math.round(
                (denganNilai.filter((s) => s.ips >= bucket.min && s.ips <= bucket.max).length / denganNilai.length) *
                  100,
              )
            : 0,
      }));

      const label =
        group.semesterMk === null
          ? `Semester tidak diketahui · ${group.programStudiKode}`
          : `Semester ${group.semesterMk} · ${group.programStudiKode}`;

      kelompokList.push({
        semesterMk: group.semesterMk,
        programStudiKode: group.programStudiKode,
        programStudiNama: group.programStudiNama,
        label,
        mataKuliah: mataKuliahList,
        mahasiswa: groupStudents,
        rekapIps: {
          jumlahMahasiswa: groupStudents.length,
          rataIps,
          belumAdaNilai: groupStudents.length - denganNilai.length,
          buckets,
        },
      });
    }

    kelompokList.sort((a, b) => {
      const semA = a.semesterMk ?? Number.MAX_SAFE_INTEGER;
      const semB = b.semesterMk ?? Number.MAX_SAFE_INTEGER;
      return a.programStudiKode.localeCompare(b.programStudiKode) || semA - semB;
    });

    // ---------- 10. Ringkasan & grafik ----------
    const visibleStudentIds = isSemesterFiltered
      ? new Set(kelompokList.flatMap((k) => k.mahasiswa.map((m) => m.mahasiswaId)))
      : null;
    const summaryStudents = visibleStudentIds ? students.filter((s) => visibleStudentIds.has(s.mahasiswaId)) : students;

    const countStatus = (status: StatusSemesterNilai) =>
      summaryStudents.filter((s) => s.statusSemester === status).length;

    const totalMahasiswa = summaryStudents.length;
    const rataRataIps =
      totalMahasiswa > 0
        ? computeAverage(
            summaryStudents.map((s) => s.ips),
            2,
          )
        : 0;
    const rataRataIpk =
      totalMahasiswa > 0
        ? computeAverage(
            summaryStudents.map((s) => s.ipk),
            2,
          )
        : 0;

    // Sebaran huruf mutu dihitung khusus dari perolehan nilai MK yang lolos filter
    // semester MK aktif agar sinkron 100% dengan tabel kelompok & modal drill-down.
    const filteredSebaranCounter = new Map<string, number>();
    for (const student of baseStudents) {
      const perMk = selectedKrsByStudent.get(student.id);
      if (!perMk) continue;
      for (const row of perMk.values()) {
        if (!rowVisible(row)) continue;
        if (hanyaDirilis && !isNilaiReleased(row.isLocked, row.isWithheld)) continue;
        const huruf = normalisasiHuruf(row.nilaiHuruf);
        if (!huruf) continue;
        filteredSebaranCounter.set(huruf, (filteredSebaranCounter.get(huruf) ?? 0) + 1);
      }
    }

    const sebaranTotal = daftarHuruf.map((h) => ({
      huruf: h.huruf,
      jumlah: filteredSebaranCounter.get(h.huruf) ?? 0,
    }));
    for (const [huruf, jumlah] of filteredSebaranCounter) {
      if (!sebaranTotal.some((s) => s.huruf === huruf)) sebaranTotal.push({ huruf, jumlah });
    }

    // Ringkasan dihitung dari seluruh warning sebelum dipotong, agar badge UI
    // tidak undercount saat hasil melebihi batas payload.
    const warningCounts: Record<string, number> = {};
    for (const warning of warnings) {
      warningCounts[warning.tipe] = (warningCounts[warning.tipe] ?? 0) + 1;
    }
    const warningsFinal = warnings.slice(0, 300);

    return {
      meta: {
        periodeId,
        periodeNama: periode.nama,
        semesterNama,
        tahunAkademik,
        programStudi: prodiInfo ? [prodiInfo] : null,
        daftarHuruf,
        daftarSemesterMk: [...daftarSemesterMkSet].sort((a, b) => a - b),
        adaSemesterTidakDiketahui: semesterTidakDiketahuiMk.size > 0,
        periodeBelumDimulai,
        generatedAt: new Date().toISOString(),
      },
      kelompok: kelompokList,
      summary: {
        totalMahasiswa,
        rataRataIps,
        rataRataIpk,
        jumlahLulus: countStatus('LULUS'),
        jumlahTunda: countStatus('TUNDA'),
        jumlahBelumLengkap: countStatus('BELUM_LENGKAP'),
        jumlahCuti: countStatus('CUTI'),
        jumlahTanpaKrs: countStatus('TANPA_KRS'),
        sebaranHuruf: sebaranTotal,
      },
      grafik: {
        distribusiIps: kelompokList.map((t) => ({
          label: t.label,
          buckets: t.rekapIps.buckets.map((b) => ({ label: b.label, jumlah: b.jumlah })),
        })),
        trenIps: trenIpsList,
      },
      warnings: warningsFinal,
      warningCounts,
    };
  }
  /**
   * Detail perolehan nilai satu mata kuliah (komponen & sub-komponen) untuk
   * laporan nilai semester. Hanya memuat kelas yang sudah dikunci/dirilis;
   * scope prodi mengikuti pemanggil.
   */
  static async getDetailMk(params: {
    periodeId: string;
    programStudiIds?: number[];
    mataKuliahId: number;
    search?: string;
    hanyaDirilis?: boolean;
  }): Promise<LaporanNilaiSemesterDetailMkResult> {
    const { periodeId, programStudiIds, mataKuliahId, search, hanyaDirilis = true } = params;

    const [mkRow] = await db.select().from(mataKuliah).where(eq(mataKuliah.id, mataKuliahId)).limit(1);
    if (!mkRow) throw new Error('Mata kuliah tidak ditemukan.');

    const studentConditions: SQL[] = [];
    if (programStudiIds && programStudiIds.length > 0) {
      studentConditions.push(inArray(mahasiswa.programStudiId, programStudiIds));
    }
    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      const cond = or(ilike(mahasiswa.nim, term), ilike(mahasiswa.nama, term));
      if (cond) studentConditions.push(cond);
    }

    const rows = await db
      .select({
        krsId: krs.id,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        kelasKuliahId: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
        mahasiswaId: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
      .where(
        and(
          eq(kelasKuliah.periodeId, periodeId),
          eq(mataKuliah.id, mataKuliahId),
          studentConditions.length > 0 ? and(...studentConditions) : undefined,
          hanyaDirilis ? and(eq(kelasKuliah.isLocked, true), eq(krs.isWithheld, false)) : undefined,
        ),
      )
      .orderBy(mahasiswa.nim);

    const kelasIds = [...new Set(rows.map((row) => row.kelasKuliahId))];
    // Label kelas mengikuti referensi `kelas_mahasiswa` (sama seperti tabel
    // laporan), dengan fallback parse `nama_kelas` lama.
    const kelasRefMap = await KelasMahasiswaService.getLabelMap(periodeId, [
      ...new Set(rows.map((row) => row.mahasiswaId)),
    ]).catch(() => new Map<number, string>());
    const dosenNames = new Set<string>();
    if (kelasIds.length > 0) {
      const dosenRows = await db
        .select({ nama: dosen.nama })
        .from(dosenPengajarKelas)
        .innerJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
        .where(inArray(dosenPengajarKelas.kelasKuliahId, kelasIds));
      for (const row of dosenRows) if (row.nama?.trim()) dosenNames.add(row.nama.trim());
    }

    const komponenRows =
      kelasIds.length > 0
        ? await db
            .select({
              id: komponenNilai.id,
              kelasKuliahId: komponenNilai.kelasKuliahId,
              nama: komponenNilai.nama,
              bobot: komponenNilai.bobot,
              metodeAgregasi: komponenNilai.metodeAgregasi,
            })
            .from(komponenNilai)
            .where(inArray(komponenNilai.kelasKuliahId, kelasIds))
            .orderBy(komponenNilai.id)
        : [];
    const komponenIds = komponenRows.map((row) => row.id);
    const subRows =
      komponenIds.length > 0
        ? await db
            .select({
              id: subKomponenNilai.id,
              komponenNilaiId: subKomponenNilai.komponenNilaiId,
              nama: subKomponenNilai.nama,
              bobot: subKomponenNilai.bobot,
            })
            .from(subKomponenNilai)
            .where(inArray(subKomponenNilai.komponenNilaiId, komponenIds))
            .orderBy(subKomponenNilai.urutan, subKomponenNilai.id)
        : [];

    const krsIds = rows.map((row) => row.krsId);
    const nilaiKomponenRows =
      krsIds.length > 0
        ? await db.select().from(nilaiKomponenMahasiswa).where(inArray(nilaiKomponenMahasiswa.krsId, krsIds))
        : [];
    const nilaiSubRows =
      krsIds.length > 0
        ? await db.select().from(nilaiSubKomponenMahasiswa).where(inArray(nilaiSubKomponenMahasiswa.krsId, krsIds))
        : [];

    const directByKrs = new Map<number, Map<number, string>>();
    for (const row of nilaiKomponenRows) {
      const map = directByKrs.get(row.krsId) ?? new Map<number, string>();
      map.set(row.komponenNilaiId, row.nilai);
      directByKrs.set(row.krsId, map);
    }
    const subByKrs = new Map<number, Map<number, string>>();
    for (const row of nilaiSubRows) {
      const map = subByKrs.get(row.krsId) ?? new Map<number, string>();
      map.set(row.subKomponenNilaiId, row.nilai);
      subByKrs.set(row.krsId, map);
    }

    const subsByKomponen = new Map<number, typeof subRows>();
    for (const row of subRows) {
      const list = subsByKomponen.get(row.komponenNilaiId) ?? [];
      list.push(row);
      subsByKomponen.set(row.komponenNilaiId, list);
    }
    const komponenByKelas = new Map<number, typeof komponenRows>();
    for (const row of komponenRows) {
      const list = komponenByKelas.get(row.kelasKuliahId) ?? [];
      list.push(row);
      komponenByKelas.set(row.kelasKuliahId, list);
    }

    return {
      meta: {
        periodeId,
        mataKuliahId,
        kode: mkRow.kode,
        nama: mkRow.nama,
        sks: mkRow.sksTotal,
        dosen: [...dosenNames].sort((a, b) => a.localeCompare(b)),
      },
      mahasiswa: rows.map((row) => {
        const direct = directByKrs.get(row.krsId) ?? new Map<number, string>();
        const subGrades = subByKrs.get(row.krsId) ?? new Map<number, string>();
        const komponen = (komponenByKelas.get(row.kelasKuliahId) ?? []).map((komponen) => {
          const subs = subsByKomponen.get(komponen.id) ?? [];
          const subKomponen = subs.map((sub) => {
            const rawSub = subGrades.get(sub.id);
            return {
              nama: sub.nama,
              bobot: sub.bobot,
              nilai: rawSub !== undefined ? roundHalfUp(rawSub, 2) : null,
            };
          });

          // Preseden sama dengan KHS (`buildFinalScore`): nilai langsung menang,
          // selain itu agregasi sub-komponen yang lengkap (bobot 100% / TERTINGGI).
          const directNilai = direct.get(komponen.id);
          let nilai: number | null = null;
          let isComplete = false;
          let isAggregated = false;

          if (directNilai !== undefined) {
            nilai = roundHalfUp(directNilai, 2);
            isComplete = true;
          } else if (subs.length > 0) {
            const result = computeKomponenScore(
              subGrades,
              subs.map((sub) => ({ id: sub.id, bobot: sub.bobot })),
              resolveAggregationMode(komponen.metodeAgregasi),
            );
            if (result.complete && result.score !== null) {
              nilai = result.score;
              isComplete = true;
              isAggregated = true;
            }
          }

          return {
            nama: komponen.nama,
            bobot: komponen.bobot,
            nilai,
            isComplete,
            isAggregated,
            subKomponen,
          };
        });

        return {
          nim: row.nim,
          nama: row.nama,
          kelas: kelasRefMap.get(row.mahasiswaId) ?? deriveKelasLabel([row.namaKelas]),
          kelasKuliah: row.namaKelas,
          isReleased: isNilaiReleased(Boolean(row.isLocked), row.isWithheld),
          nilaiAngka: toNumber(row.nilaiAngka),
          nilaiHuruf: normalisasiHuruf(row.nilaiHuruf),
          nilaiIndeks: toNumber(row.nilaiIndeks),
          komponen,
        };
      }),
    };
  }
}
