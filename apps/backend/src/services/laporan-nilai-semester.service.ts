import { and, eq, ilike, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import {
  kelasKuliah,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  pengajuanYudisium,
  periodeAkademik,
  programStudi,
  skalaPredikatKelulusan,
} from '../models/schema';
import { db } from '../utils/db';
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

export interface LaporanNilaiSemesterTingkat {
  tingkat: number;
  angkatan: string;
  programStudiKode: string;
  programStudiNama: string;
  label: string;
  mataKuliah: LaporanNilaiSemesterMk[];
  mahasiswa: LaporanNilaiSemesterMahasiswa[];
  rekapIps: LaporanNilaiSemesterRekapIps;
}

export interface LaporanNilaiSemesterWarning {
  tipe: 'HURUF_TIDAK_DIKENAL' | 'NILAI_KOSONG' | 'KRS_GANDA' | 'KRS_BELUM_DISETUJUI' | 'TANPA_KRS';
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
    generatedAt: string;
  };
  tingkat: LaporanNilaiSemesterTingkat[];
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
}

interface PeriodeInfo {
  term: number;
  tahun: number;
  semesterNama: string;
  tahunAkademik: string;
}

const IPS_BUCKETS: Array<{ label: string; min: number; max: number }> = [
  { label: '< 2,0', min: 0, max: 1.9999 },
  { label: '2,0 – 2,4', min: 2, max: 2.4999 },
  { label: '2,5 – 2,9', min: 2.5, max: 2.9999 },
  { label: '3,0 – 3,4', min: 3, max: 3.4999 },
  { label: '3,5 – 4,0', min: 3.5, max: 4.0001 },
];

function parsePeriodeInfo(periodeId: string): PeriodeInfo {
  const tahun = Number.parseInt(periodeId.slice(0, 4), 10) || new Date().getFullYear();
  const term = Number.parseInt(periodeId.slice(4, 5), 10) || 1;
  const semesterNama = term === 2 ? 'GENAP' : 'GANJIL';
  const tahunAkademik = term === 2 ? `${tahun - 1}/${tahun}` : `${tahun}/${tahun + 1}`;
  return { term, tahun, semesterNama, tahunAkademik };
}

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

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function resolveJenisMk(sksTatapMuka: number | null, sksPraktek: number | null): JenisMataKuliah {
  const tatapMuka = sksTatapMuka ?? 0;
  const praktek = sksPraktek ?? 0;
  return tatapMuka === 0 && praktek > 0 ? 'praktik' : 'teori';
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
export class LaporanNilaiSemesterService {
  static async getLaporan(params: {
    periodeId: string;
    programStudiId?: number;
    programStudiIds?: number[];
    angkatan?: string;
    search?: string;
    includeTanpaKrs?: boolean;
  }): Promise<LaporanNilaiSemesterResult> {
    const { periodeId, programStudiId, programStudiIds, angkatan, search, includeTanpaKrs = false } = params;

    const [periode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.id, periodeId));
    if (!periode) throw new Error('Periode akademik tidak ditemukan.');

    const info = parsePeriodeInfo(periodeId);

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
        semesterNama: info.semesterNama,
        tahunAkademik: info.tahunAkademik,
        programStudi: prodiInfo ? [prodiInfo] : null,
        daftarHuruf,
        generatedAt: new Date().toISOString(),
      },
      tingkat: [],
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
        ),
      )
      .groupBy(krs.mahasiswaId);

    const kumulatifMap = new Map<number, { sks: number; mutu: number }>();
    for (const row of kumulatifRows) {
      kumulatifMap.set(row.mahasiswaId, {
        sks: Number.parseInt(row.totalSks, 10) || 0,
        mutu: Number.parseFloat(row.totalMutu) || 0,
      });
    }

    // ---------- 5. Tren IPS antar periode ----------
    const trenRows = await db
      .select({
        periodeId: kelasKuliah.periodeId,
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
        ),
      )
      .groupBy(kelasKuliah.periodeId)
      .orderBy(kelasKuliah.periodeId);

    const periodeNames = await db.select({ id: periodeAkademik.id, nama: periodeAkademik.nama }).from(periodeAkademik);
    const periodeNameMap = new Map(periodeNames.map((p) => [p.id, p.nama]));

    // ---------- 6. Status yudisium & nomor semester ----------
    const yudisiumRows = await db
      .select({ mahasiswaId: pengajuanYudisium.mahasiswaId, status: pengajuanYudisium.status })
      .from(pengajuanYudisium)
      .where(inArray(pengajuanYudisium.mahasiswaId, studentIds));
    const yudisiumMap = new Map(yudisiumRows.map((row) => [row.mahasiswaId, row.status]));

    const angkatanMap = new Map(baseStudents.map((s) => [s.id, s.angkatan]));
    const semesterMap = await KhsService.hitungSemesterBatch(studentIds, periodeId, angkatanMap);

    // ---------- 7. Kelompokkan KRS per mahasiswa & MK ----------
    const warnings: LaporanNilaiSemesterWarning[] = [];

    const rowsByStudent = new Map<number, typeof krsRows>();
    for (const row of krsRows) {
      const list = rowsByStudent.get(row.mahasiswaId);
      if (list) list.push(row);
      else rowsByStudent.set(row.mahasiswaId, [row]);
    }

    const selectedKrsByStudent = new Map<number, Map<number, (typeof krsRows)[number]>>();
    for (const student of baseStudents) {
      const rows = rowsByStudent.get(student.id) ?? [];
      const perMk = new Map<number, (typeof krsRows)[number]>();
      const duplicates = new Map<number, number>();

      for (const row of rows) {
        if (!row.isApproved) {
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
      let mutuSemester = 0;
      for (const row of allRows) {
        if (!row.isApproved || !row.useInGpa) continue;
        sksSemester += row.sksTotal;
        const indeks = toNumber(row.nilaiIndeks);
        if (indeks !== null) mutuSemester += indeks * row.sksTotal;
      }

      let jumlahMkGagal = 0;
      let jumlahMkNilaiKosong = 0;
      let jumlahMkNilai = 0;
      const sebaranCounter = new Map<string, number>();

      for (const row of rows) {
        const huruf = normalisasiHuruf(row.nilaiHuruf);
        const indeks = toNumber(row.nilaiIndeks);
        if (indeks !== null) jumlahMkNilai++;
        if (!huruf) {
          jumlahMkNilaiKosong++;
          warnings.push({
            tipe: 'NILAI_KOSONG',
            nim: student.nim,
            nama: student.nama,
            mataKuliah: row.kodeMk,
            pesan: 'Mata kuliah belum memiliki nilai huruf.',
          });
          continue;
        }
        if (!hurufMap.has(huruf)) {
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

      const ips = sksSemester > 0 ? round2(mutuSemester / sksSemester) : 0;
      const kumulatif = kumulatifMap.get(student.id) ?? { sks: 0, mutu: 0 };
      const ipk = kumulatif.sks > 0 ? round2(kumulatif.mutu / kumulatif.sks) : 0;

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
        if (student.status !== 'cuti') {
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

      return {
        mahasiswaId: student.id,
        nim: student.nim,
        nama: student.nama,
        kelas: modeOf(rows.map((r) => r.namaKelas)),
        tingkat,
        semester: semester ?? 1,
        angkatan: student.angkatan ?? '-',
        programStudiKode: student.programStudiKode,
        programStudiNama: student.programStudiNama,
        nilai: rows.map((row) => ({
          mkKey: String(row.mataKuliahId),
          angka: toNumber(row.nilaiAngka),
          huruf: normalisasiHuruf(row.nilaiHuruf),
          indeks: toNumber(row.nilaiIndeks),
        })),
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

    // ---------- 9. Kelompokkan per prodi + tingkat/angkatan ----------
    const groupMap = new Map<string, LaporanNilaiSemesterMahasiswa[]>();
    for (const student of students) {
      const key = `${student.programStudiKode}#${student.angkatan}#${student.tingkat}`;
      const list = groupMap.get(key);
      if (list) list.push(student);
      else groupMap.set(key, [student]);
    }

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
      });
    }

    const tingkatList: LaporanNilaiSemesterTingkat[] = [];
    for (const groupStudents of groupMap.values()) {
      const angkatanValue = groupStudents[0].angkatan;
      const tingkat = groupStudents[0].tingkat;
      const prodiKode = groupStudents[0].programStudiKode;
      const prodiNama = groupStudents[0].programStudiNama;

      const usedMkIds = new Set<number>();
      for (const student of groupStudents) {
        for (const nilai of student.nilai) usedMkIds.add(Number(nilai.mkKey));
      }
      const mataKuliahList = [...usedMkIds]
        .map((id) => mkMetaById.get(id))
        .filter((mk): mk is LaporanNilaiSemesterMk => Boolean(mk))
        .sort((a, b) => {
          if (a.jenis !== b.jenis) return a.jenis === 'teori' ? -1 : 1;
          return a.kode.localeCompare(b.kode);
        });

      // Normalisasi: pastikan setiap mahasiswa punya baris untuk seluruh MK kelompok.
      for (const student of groupStudents) {
        const byKey = new Map(student.nilai.map((n) => [n.mkKey, n]));
        student.nilai = mataKuliahList.map(
          (mk) => byKey.get(mk.key) ?? { mkKey: mk.key, angka: null, huruf: null, indeks: null },
        );
      }

      // Hanya mahasiswa yang benar-benar punya nilai masuk distribusi IPS.
      const denganNilai = groupStudents.filter((s) => s.jumlahMkNilai > 0);
      const rataIps =
        denganNilai.length > 0 ? round2(denganNilai.reduce((sum, s) => sum + s.ips, 0) / denganNilai.length) : 0;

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

      tingkatList.push({
        tingkat,
        angkatan: angkatanValue,
        programStudiKode: prodiKode,
        programStudiNama: prodiNama,
        label: `TK ${tingkat} · Angkatan ${angkatanValue} · ${prodiKode}`,
        mataKuliah: mataKuliahList,
        mahasiswa: groupStudents.sort((a, b) => a.nim.localeCompare(b.nim)),
        rekapIps: {
          jumlahMahasiswa: groupStudents.length,
          rataIps,
          belumAdaNilai: groupStudents.length - denganNilai.length,
          buckets,
        },
      });
    }

    tingkatList.sort(
      (a, b) =>
        a.programStudiKode.localeCompare(b.programStudiKode) ||
        a.tingkat - b.tingkat ||
        a.angkatan.localeCompare(b.angkatan),
    );

    // ---------- 10. Ringkasan & grafik ----------
    const countStatus = (status: StatusSemesterNilai) => students.filter((s) => s.statusSemester === status).length;

    const totalMahasiswa = students.length;
    const rataRataIps = totalMahasiswa > 0 ? round2(students.reduce((sum, s) => sum + s.ips, 0) / totalMahasiswa) : 0;
    const rataRataIpk = totalMahasiswa > 0 ? round2(students.reduce((sum, s) => sum + s.ipk, 0) / totalMahasiswa) : 0;

    const sebaranTotal = daftarHuruf.map((h) => ({
      huruf: h.huruf,
      jumlah: students.reduce((sum, s) => sum + (s.sebaran.find((item) => item.huruf === h.huruf)?.jumlah ?? 0), 0),
    }));

    const warningsFinal = warnings.slice(0, 300);

    return {
      meta: {
        periodeId,
        periodeNama: periode.nama,
        semesterNama: info.semesterNama,
        tahunAkademik: info.tahunAkademik,
        programStudi: prodiInfo ? [prodiInfo] : null,
        daftarHuruf,
        generatedAt: new Date().toISOString(),
      },
      tingkat: tingkatList,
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
        distribusiIps: tingkatList.map((t) => ({
          label: t.label,
          buckets: t.rekapIps.buckets.map((b) => ({ label: b.label, jumlah: b.jumlah })),
        })),
        trenIps: trenRows.map((row) => {
          const sks = Number.parseInt(row.totalSks, 10) || 0;
          const mutu = Number.parseFloat(row.totalMutu) || 0;
          return {
            periodeId: row.periodeId,
            periodeNama: periodeNameMap.get(row.periodeId) ?? row.periodeId,
            ips: sks > 0 ? round2(mutu / sks) : 0,
            sks,
          };
        }),
      },
      warnings: warningsFinal,
    };
  }
}
