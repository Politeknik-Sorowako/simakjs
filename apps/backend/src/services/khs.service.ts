import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import {
  bap,
  bimbingan,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  komponenNilai,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  pengajuanCuti,
  periodeAkademik,
  presensi,
  programStudi,
  skalaPredikatKelulusan,
  subKomponenNilai,
  tagihan,
} from '../models/schema';
import { db } from '../utils/db';
import {
  addRational,
  computeAverage,
  computeWeightedAverage,
  divRational,
  isValidNumericValue,
  mulRational,
  roundHalfUp,
  roundRatioHalfUp,
  roundRationalHalfUp,
  toRational,
  type WeightedEntry,
  ZERO_RATIONAL,
} from '../utils/decimal-math';
import {
  computeKomponenScore,
  type KonversiRule,
  resolveAggregationMode,
  resolveNilaiEnvelope,
} from '../utils/grade-calc';
import { isNilaiReleased } from '../utils/nilai-release';
import { PelanggaranService } from './pelanggaran.service';
import { PresensiService } from './presensi.service';
import { SystemParameterService } from './system-parameter.service';

export interface KhsSummary {
  totalSks: number;
  ipSemester: number;
  ipk: number;
}

/**
 * Huruf mutu standar SIMAK (urut indeks menurun).
 * Dipakai laporan sebaran nilai agar kolom A s.d. E konsisten.
 */
export const HURUF_MUTU = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D+', 'D', 'E'] as const;

export class KhsService {
  static async checkBebasTanggungan(mahasiswaId: number, activePeriodeId: string) {
    // 1. Check SPP Tagihan for active semester
    const unpaidBill = await db.query.tagihan.findFirst({
      where: and(
        eq(tagihan.mahasiswaId, mahasiswaId),
        eq(tagihan.periodeId, activePeriodeId),
        eq(tagihan.status, 'belum_bayar'),
      ),
    });

    if (unpaidBill) {
      return {
        bebas: false,
        reason: 'SPP Belum Lunas',
        detail: `Terdapat tunggakan SPP sebesar Rp ${unpaidBill.nominal.toLocaleString('id-ID')} untuk periode ${activePeriodeId}.`,
      };
    }

    // 2. Check remaining Jam Kompensasi
    try {
      const komDetail = await PresensiService.getKompensasiDetail(mahasiswaId);
      if (komDetail.summary.sisaKompensasi > 0) {
        return {
          bebas: false,
          reason: 'Tunggakan Kompensasi',
          detail: `Anda memiliki sisa kewajiban jam kompensasi sebanyak ${komDetail.summary.sisaKompensasi} menit.`,
        };
      }
    } catch (e) {
      // Ignore if student not found or no attendance recorded yet
    }

    return { bebas: true, reason: null, detail: null };
  }

  /**
   * Rincian nilai per komponen untuk mahasiswa (read-only).
   * Mengembalikan NA + daftar komponen (nama, bobot, nilai L1 agregat).
   * TIDAK pernah menyertakan nilai/definisi sub-komponen.
   * Bila diakses mahasiswa dan kelas belum berstatus final (isLocked=false), nilai komponen disembunyikan.
   */
  static async getRincianKomponen(mahasiswaId: number, kelasKuliahId: number, isMahasiswaRole: boolean = false) {
    const [krsRecord] = await db
      .select({
        id: krs.id,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.kelasKuliahId, kelasKuliahId)));

    if (!krsRecord) {
      throw new Error('KRS mahasiswa tidak ditemukan pada kelas ini.');
    }

    const isReleased = isNilaiReleased(krsRecord.isLocked, krsRecord.isWithheld);

    const components = await db
      .select({
        id: komponenNilai.id,
        nama: komponenNilai.nama,
        bobot: komponenNilai.bobot,
        metodeAgregasi: komponenNilai.metodeAgregasi,
      })
      .from(komponenNilai)
      .where(eq(komponenNilai.kelasKuliahId, kelasKuliahId))
      .orderBy(asc(komponenNilai.id));

    const componentIds = components.map((c) => c.id);
    const subDefs =
      componentIds.length > 0
        ? await db
            .select({
              id: subKomponenNilai.id,
              komponenNilaiId: subKomponenNilai.komponenNilaiId,
              bobot: subKomponenNilai.bobot,
            })
            .from(subKomponenNilai)
            .where(inArray(subKomponenNilai.komponenNilaiId, componentIds))
        : [];

    const subDefsByKomponen = new Map<number, Array<{ id: number; bobot: number }>>();
    for (const s of subDefs) {
      const arr = subDefsByKomponen.get(s.komponenNilaiId) ?? [];
      arr.push({ id: s.id, bobot: s.bobot });
      subDefsByKomponen.set(s.komponenNilaiId, arr);
    }

    const directRows = await db
      .select()
      .from(nilaiKomponenMahasiswa)
      .where(eq(nilaiKomponenMahasiswa.krsId, krsRecord.id));
    const subRows = await db
      .select()
      .from(nilaiSubKomponenMahasiswa)
      .where(eq(nilaiSubKomponenMahasiswa.krsId, krsRecord.id));

    const directGrades = new Map(directRows.map((g) => [g.komponenNilaiId, g.nilai]));
    const subGrades = new Map(subRows.map((g) => [g.subKomponenNilaiId, g.nilai]));

    const komponen = components.map((c) => {
      // Jika diakses mahasiswa dan nilai belum dirilis (draft), sembunyikan nilai komponen
      if (isMahasiswaRole && !isReleased) {
        return { nama: c.nama, bobot: c.bobot, metodeAgregasi: c.metodeAgregasi, nilai: null };
      }

      const subs = subDefsByKomponen.get(c.id) ?? [];
      let nilai: number | null = null;
      if (subs.length > 0) {
        const direct = directGrades.get(c.id);
        if (direct !== undefined) {
          // Selaras buildFinalScore: override langsung menang atas agregasi sub.
          nilai = roundHalfUp(direct, 2);
        } else {
          const result = computeKomponenScore(subGrades, subs, resolveAggregationMode(c.metodeAgregasi));
          nilai = result.complete && result.score !== null ? result.score : null;
        }
      } else {
        const direct = directGrades.get(c.id);
        nilai = direct !== undefined ? roundHalfUp(direct, 2) : null;
      }
      return { nama: c.nama, bobot: c.bobot, metodeAgregasi: c.metodeAgregasi, nilai };
    });

    return {
      krsId: krsRecord.id,
      nilaiAngka: isMahasiswaRole && !isReleased ? null : krsRecord.nilaiAngka,
      nilaiHuruf: isMahasiswaRole && !isReleased ? null : krsRecord.nilaiHuruf,
      nilaiIndeks: isMahasiswaRole && !isReleased ? null : krsRecord.nilaiIndeks,
      isReleased,
      komponen,
    };
  }

  static async getKhs(mahasiswaId: number, periodeId: string, isMahasiswaRole: boolean = false) {
    // Fetch KHS list
    const rawKrsList = await db
      .select({
        id: krs.id,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        isApproved: krs.isApproved,
        useInGpa: krs.useInGpa,
        isWithheld: krs.isWithheld,
        kelasKuliah: {
          id: kelasKuliah.id,
          namaKelas: kelasKuliah.namaKelas,
          isLocked: kelasKuliah.isLocked,
        },
        mataKuliah: {
          id: mataKuliah.id,
          kode: mataKuliah.kode,
          nama: mataKuliah.nama,
          sksTotal: mataKuliah.sksTotal,
        },
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(kelasKuliah.periodeId, periodeId), eq(krs.isApproved, true)));

    // Bila pemanggil adalah mahasiswa dan kelas belum dikunci (Draft),
    // sembunyikan nilai (tampilkan status draft) dan jangan sertakan dalam kalkulasi IP semester.
    const krsList = rawKrsList.map((item) => {
      const isClassFinal = isNilaiReleased(item.kelasKuliah.isLocked, item.isWithheld);
      const maskGrade = isMahasiswaRole && !isClassFinal;
      return {
        ...item,
        isLocked: item.kelasKuliah.isLocked,
        isFinal: isClassFinal,
        nilaiAngka: maskGrade ? null : item.nilaiAngka,
        nilaiHuruf: maskGrade ? null : item.nilaiHuruf,
        nilaiIndeks: maskGrade ? null : item.nilaiIndeks,
      };
    });

    // Calculate Semester Stats (pakai hanya attempt yang dihitung ke GPA, `useInGpa`, dan tidak dimask).
    let totalSks = 0;
    const semEntries: WeightedEntry[] = [];

    for (const item of krsList) {
      if (!item.useInGpa) continue;
      const sks = item.mataKuliah.sksTotal;
      if (isValidNumericValue(item.nilaiIndeks)) {
        totalSks += sks;
        semEntries.push({ value: item.nilaiIndeks, weight: sks });
      }
    }

    const ipSemester = totalSks > 0 ? computeWeightedAverage(semEntries, totalSks, 2) : 0.0;

    // Calculate Cumulative GPA (IPK) — hanya attempt yang `useInGpa=true`.
    // Untuk mahasiswa, hanya kelas yang sudah berstatus final (isLocked=true) yang dihitung ke IPK.
    const allApprovedKrs = await db
      .select({
        nilaiIndeks: krs.nilaiIndeks,
        sksTotal: mataKuliah.sksTotal,
        useInGpa: krs.useInGpa,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.isApproved, true), isNotNull(krs.nilaiIndeks)));

    let totalSksKumulatif = 0;
    const kumEntries: WeightedEntry[] = [];

    for (const item of allApprovedKrs) {
      if (!item.useInGpa) continue;
      // Jangan masukkan draft kelas atau rilis yang ditahan ke IPK mahasiswa
      if (isMahasiswaRole && !isNilaiReleased(item.isLocked, item.isWithheld)) continue;
      const sks = item.sksTotal;
      if (isValidNumericValue(item.nilaiIndeks)) {
        totalSksKumulatif += sks;
        kumEntries.push({ value: item.nilaiIndeks, weight: sks });
      }
    }

    const ipk = totalSksKumulatif > 0 ? computeWeightedAverage(kumEntries, totalSksKumulatif, 2) : 0.0;

    // Tandai attempt sebagai mengulang bila MK yang sama pernah diambil di periode lebih baru.
    const laterAttempt = new Set<number>();
    if (krsList.length > 0) {
      const ids = krsList.map((k) => k.mataKuliah.id);
      const dupMk = await db
        .selectDistinct({ mataKuliahId: mataKuliah.id, periodeId: kelasKuliah.periodeId })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.isApproved, true), inArray(mataKuliah.id, ids)));
      const mkMaxPeriode = new Map<number, string>();
      for (const d of dupMk) {
        const cur = mkMaxPeriode.get(d.mataKuliahId);
        if (!cur || d.periodeId > cur) mkMaxPeriode.set(d.mataKuliahId, d.periodeId);
      }
      for (const item of krsList) {
        if (mkMaxPeriode.get(item.mataKuliah.id) !== periodeId) {
          laterAttempt.add(item.id);
        }
      }
    }

    return {
      krsList: krsList.map((k) => ({ ...k, isRetake: laterAttempt.has(k.id) })),
      summary: {
        totalSks,
        ipSemester,
        ipk,
        totalSksKumulatif,
      },
    };
  }

  static async getTranskrip(mahasiswaId: number, isMahasiswaRole: boolean = false) {
    const list = await db
      .select({
        id: krs.id,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        useInGpa: krs.useInGpa,
        periodeId: kelasKuliah.periodeId,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
        mataKuliah: {
          id: mataKuliah.id,
          kode: mataKuliah.kode,
          nama: mataKuliah.nama,
          sksTotal: mataKuliah.sksTotal,
        },
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.isApproved, true), isNotNull(krs.nilaiIndeks)))
      .orderBy(asc(kelasKuliah.periodeId), asc(mataKuliah.kode));

    // Jika mahasiswa, hanya masukkan nilai yang kelasnya sudah final & rilis tidak ditahan
    const filteredList = isMahasiswaRole
      ? list.filter((item) => isNilaiReleased(item.isLocked, item.isWithheld))
      : list;

    // IPK hanya menghitung attempt yang `useInGpa=true`.
    let totalSks = 0;
    const gpaEntries: WeightedEntry[] = [];

    for (const item of filteredList) {
      if (!item.useInGpa) continue;
      const sks = item.mataKuliah.sksTotal;
      if (isValidNumericValue(item.nilaiIndeks)) {
        totalSks += sks;
        gpaEntries.push({ value: item.nilaiIndeks, weight: sks });
      }
    }

    const ipk = totalSks > 0 ? computeWeightedAverage(gpaEntries, totalSks, 2) : 0.0;

    // Get dynamic predikat
    let predikatKelulusan = '-';
    const predikats = await db.select().from(skalaPredikatKelulusan);
    for (const p of predikats) {
      const min = parseFloat(p.ipkMin);
      const max = parseFloat(p.ipkMax);
      if (ipk >= min && ipk <= max) {
        predikatKelulusan = p.predikat;
        break;
      }
    }

    const mhsDetail = await db.query.mahasiswa.findFirst({
      where: eq(mahasiswa.id, mahasiswaId),
      with: {
        programStudi: true,
      },
    });

    // Tandai attempt sebagai mengulang bila MK yang sama pernah diambil di periode lebih baru.
    const laterAttempt = new Set<number>();
    if (filteredList.length > 0) {
      const mkIds = filteredList.map((k) => k.mataKuliah.id);
      const dupMk = await db
        .selectDistinct({ mataKuliahId: mataKuliah.id, periodeId: kelasKuliah.periodeId })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.isApproved, true), inArray(mataKuliah.id, mkIds)));
      const mkMaxPeriode = new Map<number, string>();
      for (const d of dupMk) {
        const cur = mkMaxPeriode.get(d.mataKuliahId);
        if (!cur || d.periodeId > cur) mkMaxPeriode.set(d.mataKuliahId, d.periodeId);
      }
      for (const item of filteredList) {
        if (mkMaxPeriode.get(item.mataKuliah.id) !== item.periodeId) {
          laterAttempt.add(item.id);
        }
      }
    }

    // Format list ke bentuk nested sesuai kontrak TranskripItem frontend,
    // lengkap dengan periodeId, semester aktif, dan seluruh nilai.
    // Semester dihitung sekali per periodeId unik (memoize) agar tidak
    // memicu query DB redundan per mata kuliah (N+1).
    const semesterCache = new Map<string, number | null>();
    for (const item of filteredList) {
      if (!semesterCache.has(item.periodeId)) {
        semesterCache.set(
          item.periodeId,
          await this.hitungSemester(mahasiswaId, item.periodeId, mhsDetail?.angkatan ?? null),
        );
      }
    }

    const formattedList = filteredList
      .map((item) => ({
        id: item.id,
        nilaiAngka: item.nilaiAngka,
        nilaiHuruf: item.nilaiHuruf,
        nilaiIndeks: item.nilaiIndeks,
        useInGpa: item.useInGpa,
        isRetake: laterAttempt.has(item.id),
        periodeId: item.periodeId,
        semester: semesterCache.get(item.periodeId),
        mataKuliah: {
          kode: item.mataKuliah.kode,
          nama: item.mataKuliah.nama,
          sksTotal: item.mataKuliah.sksTotal,
        },
      }))
      // Urutan transkrip: semester (kosong di akhir) lalu kode mata kuliah.
      .sort((a, b) => {
        const sa = a.semester ?? Number.MAX_SAFE_INTEGER;
        const sb = b.semester ?? Number.MAX_SAFE_INTEGER;
        if (sa !== sb) return sa - sb;
        const kodeCmp = (a.mataKuliah.kode || '').localeCompare(b.mataKuliah.kode || '');
        if (kodeCmp !== 0) return kodeCmp;
        return (a.periodeId || '').localeCompare(b.periodeId || '');
      });

    // Hitung ringkasan per semester (riwayatSemester) untuk grafik tren IP semester & IPK
    // Ambil semua periodeId unik yang ada di filteredList secara kronologis
    const uniquePeriodeIds = Array.from(semesterCache.keys()).sort();
    const periodeMetaList =
      uniquePeriodeIds.length > 0
        ? await db
            .select({ id: periodeAkademik.id, nama: periodeAkademik.nama })
            .from(periodeAkademik)
            .where(inArray(periodeAkademik.id, uniquePeriodeIds))
        : [];
    const periodeNameMap = new Map<string, string>();
    for (const p of periodeMetaList) {
      periodeNameMap.set(p.id, p.nama);
    }

    let runningCumulativeSks = 0;
    let runningCumulativeWeightedPoints = ZERO_RATIONAL;
    const riwayatSemester: Array<{
      periodeId: string;
      namaPeriode: string;
      semester: number | null;
      sksSemester: number;
      ips: number;
      sksKumulatif: number;
      ipk: number;
    }> = [];

    for (const pId of uniquePeriodeIds) {
      const itemsInPeriod = filteredList.filter((item) => item.periodeId === pId);
      let sksSemester = 0;
      let weightedPointsSemester = ZERO_RATIONAL;

      for (const item of itemsInPeriod) {
        if (!item.useInGpa) continue;
        const sks = item.mataKuliah.sksTotal;
        if (isValidNumericValue(item.nilaiIndeks)) {
          const pts = mulRational(toRational(item.nilaiIndeks), toRational(sks));
          sksSemester += sks;
          weightedPointsSemester = addRational(weightedPointsSemester, pts);
          runningCumulativeSks += sks;
          runningCumulativeWeightedPoints = addRational(runningCumulativeWeightedPoints, pts);
        }
      }

      const ips =
        sksSemester > 0 ? roundRationalHalfUp(divRational(weightedPointsSemester, toRational(sksSemester)), 2) : 0.0;
      const currentCumulativeIpk =
        runningCumulativeSks > 0
          ? roundRationalHalfUp(divRational(runningCumulativeWeightedPoints, toRational(runningCumulativeSks)), 2)
          : 0.0;

      riwayatSemester.push({
        periodeId: pId,
        namaPeriode: periodeNameMap.get(pId) || pId,
        semester: semesterCache.get(pId) ?? null,
        sksSemester,
        ips,
        sksKumulatif: runningCumulativeSks,
        ipk: currentCumulativeIpk,
      });
    }

    return {
      mahasiswa: mhsDetail
        ? {
            id: mhsDetail.id,
            nim: mhsDetail.nim,
            nama: mhsDetail.nama,
            prodi: mhsDetail.programStudi?.nama || '-',
            programStudiId: mhsDetail.programStudiId ?? null,
            jenjang: mhsDetail.programStudi?.jenjang ?? null,
            angkatan: mhsDetail.angkatan ?? null,
          }
        : undefined,
      transkripList: formattedList,
      riwayatSemester,
      totalSksLulus: totalSks,
      ipk,
      predikatKelulusan,
    };
  }

  static async getExamEligibility(mahasiswaId: number, activePeriodeId: string) {
    const bimb = await db.query.bimbingan.findFirst({
      where: and(eq(bimbingan.mahasiswaId, mahasiswaId), eq(bimbingan.periodeId, activePeriodeId)),
      with: {
        thread: true,
      },
    });

    const hasBimbinganApproved = bimb?.isApproved === true;
    const thread = bimb?.thread || [];
    const utsThreadCount = thread.filter((t) => t.tipe === 'uts').length;
    const uasThreadCount = thread.filter((t) => t.tipe === 'uas').length;

    const utsEligible = hasBimbinganApproved || utsThreadCount >= 1;
    const uasEligible = hasBimbinganApproved || uasThreadCount >= 3;
    const bimbinganEligible = utsEligible && uasEligible;

    const studentKrs = await db
      .select({
        krsId: krs.id,
        kelasKuliahId: krs.kelasKuliahId,
        namaKelas: kelasKuliah.namaKelas,
        mataKuliahNama: mataKuliah.nama,
        mataKuliahKode: mataKuliah.kode,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(
        and(eq(krs.mahasiswaId, mahasiswaId), eq(kelasKuliah.periodeId, activePeriodeId), eq(krs.isApproved, true)),
      );

    const classIds = studentKrs.map((k) => k.kelasKuliahId);
    const classEligibility = [];

    if (classIds.length > 0) {
      // Fetch all BAP records for these classes
      const allBaps = await db.select().from(bap).where(inArray(bap.kelasKuliahId, classIds));

      // Group BAPs by class ID
      const bapsByClass = new Map<number, (typeof bap.$inferSelect)[]>();
      for (const b of allBaps) {
        const arr = bapsByClass.get(b.kelasKuliahId) || [];
        arr.push(b);
        bapsByClass.set(b.kelasKuliahId, arr);
      }

      // Fetch all presensi records for these BAP records of the student
      const bapIds = allBaps.map((b) => b.id);
      const presentBapIds = new Set<number>();

      if (bapIds.length > 0) {
        const studentPresensi = await db
          .select()
          .from(presensi)
          .where(and(eq(presensi.mahasiswaId, mahasiswaId), inArray(presensi.bapId, bapIds)));

        for (const p of studentPresensi) {
          if (p.status === 'hadir' || p.status === 'telat') {
            presentBapIds.add(p.bapId);
          }
        }
      }

      for (const item of studentKrs) {
        const meetings = bapsByClass.get(item.kelasKuliahId) || [];
        const totalMeetings = meetings.length;
        let presentMeetings = 0;

        for (const m of meetings) {
          if (presentBapIds.has(m.id)) {
            presentMeetings++;
          }
        }

        const attendanceRate = totalMeetings > 0 ? (presentMeetings / totalMeetings) * 100 : 100;
        const attendanceEligible = attendanceRate >= 80;

        classEligibility.push({
          kelasKuliahId: item.kelasKuliahId,
          namaKelas: item.namaKelas,
          mataKuliahNama: item.mataKuliahNama,
          mataKuliahKode: item.mataKuliahKode,
          totalMeetings,
          presentMeetings,
          attendanceRate: parseFloat(attendanceRate.toFixed(2)),
          eligible: attendanceEligible && bimbinganEligible,
          reasons: {
            attendance: attendanceEligible
              ? 'Lolos (>= 80%)'
              : `Kehadiran kurang (${attendanceRate.toFixed(1)}% < 80%)`,
            bimbingan: bimbinganEligible ? 'Lolos' : 'Bimbingan PA belum terpenuhi (min. 3 interaksi)',
          },
        });
      }
    }

    const overallEligible = classEligibility.every((c) => c.eligible);

    return {
      mahasiswaId,
      periodeId: activePeriodeId,
      bimbingan: {
        isApproved: bimb?.isApproved || false,
        utsInteractionsCount: utsThreadCount,
        uasInteractionsCount: uasThreadCount,
        utsEligible,
        uasEligible,
        eligible: bimbinganEligible,
      },
      classes: classEligibility,
      overallEligible,
    };
  }

  // --- KONVERSI NILAI ---

  static async getAllKonversi(programStudiId?: number) {
    let whereClause = undefined;
    if (programStudiId !== undefined) {
      whereClause = eq(konversiNilai.programStudiId, programStudiId);
    }
    return await db.query.konversiNilai.findMany({
      where: whereClause,
      with: {
        programStudi: true,
      },
    });
  }

  static async saveKonversi(data: {
    id?: number;
    programStudiId?: number | null;
    nilaiHuruf: string;
    bobotIndeks: string | number;
    nilaiMin: string | number;
    nilaiMax: string | number;
    predikat: string;
  }) {
    const nMin = parseFloat(String(data.nilaiMin));
    const nMax = parseFloat(String(data.nilaiMax));

    if (isNaN(nMin) || isNaN(nMax) || nMin >= nMax) {
      throw new Error('Nilai minimum harus lebih kecil dari nilai maksimum.');
    }

    const prodiId = data.programStudiId || null;
    const existingRules = await db.query.konversiNilai.findMany({
      where: prodiId ? eq(konversiNilai.programStudiId, prodiId) : isNull(konversiNilai.programStudiId),
    });

    for (const rule of existingRules) {
      if (data.id && rule.id === data.id) continue;
      const rMin = parseFloat(String(rule.nilaiMin));
      const rMax = parseFloat(String(rule.nilaiMax));
      if (Math.max(nMin, rMin) <= Math.min(nMax, rMax)) {
        throw new Error(
          `Rentang nilai (${nMin} - ${nMax}) beririsan / bertabrakan titik batas dengan nilai ${rule.nilaiHuruf} (${rMin} - ${rMax}).`,
        );
      }
    }

    const payload = {
      programStudiId: prodiId,
      nilaiHuruf: data.nilaiHuruf,
      bobotIndeks: String(data.bobotIndeks),
      nilaiMin: String(nMin),
      nilaiMax: String(nMax),
      predikat: data.predikat,
    };

    if (data.id) {
      const [updated] = await db.update(konversiNilai).set(payload).where(eq(konversiNilai.id, data.id)).returning();
      return updated;
    } else {
      const [created] = await db.insert(konversiNilai).values(payload).returning();
      return created;
    }
  }

  static async deleteKonversi(id: number) {
    await db.delete(konversiNilai).where(eq(konversiNilai.id, id));
  }

  /**
   * Rekap aturan konversi global + usulan rentang baru saat skala dibagi (mis. 100 -> 10).
   * `targetMax` menentukan skala tujuan (100 atau 10). Usulan dihitung proporsional dari
   * envelope saat ini; admin dapat mengubahnya sebelum konfirmasi massal.
   */
  static async getKonversiRekap(targetMax?: number) {
    const rules = (await db.query.konversiNilai.findMany({
      where: isNull(konversiNilai.programStudiId),
      orderBy: [asc(konversiNilai.nilaiMin)],
    })) as unknown as Array<{
      id: number;
      nilaiHuruf: string;
      bobotIndeks: string;
      nilaiMin: string;
      nilaiMax: string;
      predikat: string;
    }>;

    const envelope = resolveNilaiEnvelope(rules as KonversiRule[]);
    const target = targetMax && targetMax > 0 ? targetMax : envelope.max;
    const ratio = envelope.max > 0 ? target / envelope.max : 1;

    const rekapRules = rules.map((r) => ({
      id: r.id,
      nilaiHuruf: r.nilaiHuruf,
      bobotIndeks: r.bobotIndeks,
      nilaiMin: parseFloat(String(r.nilaiMin)),
      nilaiMax: parseFloat(String(r.nilaiMax)),
      predikat: r.predikat,
      usulanMin: Math.round(parseFloat(String(r.nilaiMin)) * ratio * 100) / 100,
      usulanMax: Math.round(parseFloat(String(r.nilaiMax)) * ratio * 100) / 100,
    }));

    const targetEnvelope = { min: envelope.min * ratio, max: target };
    const outside = await db
      .select({ id: krs.id, nilaiAngka: krs.nilaiAngka, nilaiHuruf: krs.nilaiHuruf })
      .from(krs)
      .where(
        sql`${krs.nilaiAngka} IS NOT NULL AND (CAST(${krs.nilaiAngka} AS NUMERIC) < ${targetEnvelope.min} OR CAST(${krs.nilaiAngka} AS NUMERIC) > ${targetEnvelope.max})`,
      );

    return {
      currentEnvelope: envelope,
      targetMax: target,
      rules: rekapRules,
      jumlahNilaiDiLuarRentang: outside.length,
      contohNilaiDiLuarRentang: outside.slice(0, 50),
    };
  }

  /**
   * Konfirmasi massal perubahan aturan konversi nilai. Setiap baris diproses
   * individual sehingga satu kegagalan tidak membatalkan baris lain.
   */
  static async bulkSaveKonversi(
    rules: Array<{
      id: number;
      nilaiHuruf?: string;
      bobotIndeks?: string | number;
      nilaiMin: string | number;
      nilaiMax: string | number;
      predikat?: string;
    }>,
    updatedBy?: number,
    targetMax?: number,
  ) {
    const results: Array<{ id: number; status: 'updated' | 'failed'; error?: string }> = [];
    let updated = 0;

    for (const row of rules) {
      try {
        const existing = await db.query.konversiNilai.findFirst({ where: eq(konversiNilai.id, row.id) });
        if (!existing) {
          results.push({ id: row.id, status: 'failed', error: 'Aturan tidak ditemukan.' });
          continue;
        }
        const nMin = parseFloat(String(row.nilaiMin));
        const nMax = parseFloat(String(row.nilaiMax));
        if (!Number.isFinite(nMin) || !Number.isFinite(nMax) || nMin >= nMax) {
          results.push({ id: row.id, status: 'failed', error: 'Nilai minimum harus lebih kecil dari maksimum.' });
          continue;
        }
        await db
          .update(konversiNilai)
          .set({
            nilaiHuruf: row.nilaiHuruf ?? existing.nilaiHuruf,
            bobotIndeks: row.bobotIndeks !== undefined ? String(row.bobotIndeks) : existing.bobotIndeks,
            nilaiMin: String(nMin),
            nilaiMax: String(nMax),
            predikat: row.predikat ?? existing.predikat,
          })
          .where(eq(konversiNilai.id, row.id));
        updated += 1;
        results.push({ id: row.id, status: 'updated' });
      } catch (err: unknown) {
        results.push({ id: row.id, status: 'failed', error: err instanceof Error ? err.message : 'Gagal menyimpan.' });
      }
    }

    if (targetMax && targetMax > 0) {
      await SystemParameterService.set('NILAI_SKALA_MAX', String(targetMax), updatedBy);
    }

    return {
      updated,
      failed: results.filter((r) => r.status === 'failed').length,
      results,
    };
  }

  // --- SKALA PREDIKAT KELULUSAN ---

  static async getAllPredikat() {
    return await db.select().from(skalaPredikatKelulusan);
  }

  static async savePredikat(data: { id?: number; ipkMin: string | number; ipkMax: string | number; predikat: string }) {
    const payload = {
      ipkMin: String(data.ipkMin),
      ipkMax: String(data.ipkMax),
      predikat: data.predikat,
    };

    if (data.id) {
      const [updated] = await db
        .update(skalaPredikatKelulusan)
        .set(payload)
        .where(eq(skalaPredikatKelulusan.id, data.id))
        .returning();
      return updated;
    } else {
      const [created] = await db.insert(skalaPredikatKelulusan).values(payload).returning();
      return created;
    }
  }

  static async deletePredikat(id: number) {
    await db.delete(skalaPredikatKelulusan).where(eq(skalaPredikatKelulusan.id, id));
  }

  // --- REKAP NILAI ---

  static async getRekapNilai(mahasiswaId: number, periodeId?: string, isMahasiswaRole: boolean = false) {
    const mhs = await db.query.mahasiswa.findFirst({
      where: eq(mahasiswa.id, mahasiswaId),
      with: { programStudi: true },
    });
    if (!mhs) throw new Error('Mahasiswa tidak ditemukan');

    const whereClause = periodeId
      ? and(eq(krs.mahasiswaId, mahasiswaId), eq(kelasKuliah.periodeId, periodeId))
      : eq(krs.mahasiswaId, mahasiswaId);

    const rawKrsList = await db
      .select({
        krsId: krs.id,
        mataKuliahId: kelasKuliah.mataKuliahId,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        sks: mataKuliah.sksTotal,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        isApproved: krs.isApproved,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(whereClause);

    const krsList = rawKrsList.map((row) => {
      const maskGrade = isMahasiswaRole && !isNilaiReleased(row.isLocked, row.isWithheld);
      return {
        ...row,
        nilaiAngka: maskGrade ? null : row.nilaiAngka,
        nilaiHuruf: maskGrade ? null : row.nilaiHuruf,
        nilaiIndeks: maskGrade ? null : row.nilaiIndeks,
      };
    });

    let totalSks = 0;
    const rekapEntries: WeightedEntry[] = [];
    for (const r of krsList) {
      if (isValidNumericValue(r.nilaiIndeks) && r.sks) {
        totalSks += r.sks;
        rekapEntries.push({ value: r.nilaiIndeks, weight: r.sks });
      }
    }
    const ip = totalSks > 0 ? computeWeightedAverage(rekapEntries, totalSks, 2) : 0;

    return {
      mahasiswa: { id: mhs.id, nim: mhs.nim, nama: mhs.nama, prodi: mhs.programStudi?.nama || '' },
      periode: periodeId ? { id: periodeId } : null,
      mataKuliah: krsList,
      summary: { totalSks, ip, totalMk: krsList.length },
    };
  }

  static async getRekapPerProdi(periodeId?: string) {
    const prodiStats = await db
      .select({
        prodiId: programStudi.id,
        prodiNama: programStudi.nama,
        totalMahasiswa: sql<number>`(SELECT COUNT(DISTINCT ${mahasiswa.id}) FROM ${mahasiswa} WHERE ${mahasiswa.programStudiId} = ${programStudi.id})`,
        avgIp: sql<number>`COALESCE((
          SELECT AVG(mhs_gpa.ip) FROM (
            SELECT 
              ${mahasiswa.id} AS mhs_id,
              SUM(CAST(${krs.nilaiIndeks} AS NUMERIC) * ${mataKuliah.sksTotal}) / NULLIF(SUM(${mataKuliah.sksTotal}), 0) AS ip
            FROM ${mahasiswa}
            INNER JOIN ${krs} ON ${krs.mahasiswaId} = ${mahasiswa.id}
            INNER JOIN ${kelasKuliah} ON ${krs.kelasKuliahId} = ${kelasKuliah.id}
            INNER JOIN ${mataKuliah} ON ${kelasKuliah.mataKuliahId} = ${mataKuliah.id}
            WHERE ${mahasiswa.programStudiId} = ${programStudi.id}
              ${periodeId ? sql`AND ${kelasKuliah.periodeId} = ${periodeId}` : sql``}
              AND ${krs.nilaiIndeks} IS NOT NULL
            GROUP BY ${mahasiswa.id}
          ) mhs_gpa
        ), 0)`,
      })
      .from(programStudi)
      .orderBy(programStudi.nama);

    const result = prodiStats.map((p) => ({
      prodiId: p.prodiId,
      prodiNama: p.prodiNama,
      totalMahasiswa: Number(p.totalMahasiswa),
      rataIP: roundHalfUp(String(p.avgIp ?? 0), 2),
    }));

    return { periode: periodeId ? { id: periodeId } : null, prodi: result };
  }

  static async getMatriksNilaiMataKuliah(options: {
    periodeId?: string;
    prodiId?: number;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const conditions = [];
    if (options.periodeId) {
      conditions.push(eq(kelasKuliah.periodeId, options.periodeId));
    }
    if (options.prodiId) {
      conditions.push(eq(mataKuliah.programStudiId, options.prodiId));
    }
    if (options.search && options.search.trim()) {
      const s = `%${options.search.trim()}%`;
      conditions.push(or(ilike(mataKuliah.kode, s), ilike(mataKuliah.nama, s)));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Metadata MK + total peserta. Sebaran huruf diambil dari query terpisah
    // agar daftar huruf dinamis tanpa SUM(CASE ...) yang di-hardcode.
    const rows = await db
      .select({
        mataKuliahId: mataKuliah.id,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        sks: mataKuliah.sksTotal,
        prodiId: mataKuliah.programStudiId,
        prodiNama: programStudi.nama,
        totalPeserta: count(krs.id),
      })
      .from(mataKuliah)
      .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
      .innerJoin(kelasKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(krs, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(whereClause)
      .groupBy(
        mataKuliah.id,
        mataKuliah.kode,
        mataKuliah.nama,
        mataKuliah.sksTotal,
        mataKuliah.programStudiId,
        programStudi.nama,
      )
      .orderBy(mataKuliah.kode);

    const hurufRows = await db
      .select({
        mataKuliahId: mataKuliah.id,
        huruf: sql<string | null>`UPPER(TRIM(${krs.nilaiHuruf}))`,
        jumlah: sql<number>`COUNT(*)`,
      })
      .from(mataKuliah)
      .innerJoin(kelasKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(krs, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(whereClause)
      .groupBy(mataKuliah.id, sql`UPPER(TRIM(${krs.nilaiHuruf}))`);

    const hurufValid = new Set<string>(HURUF_MUTU);
    const sebaranMap = new Map<number, { counts: Record<string, number>; nullCount: number; lainnyaCount: number }>();
    for (const row of hurufRows) {
      const entry = sebaranMap.get(row.mataKuliahId) ?? {
        counts: Object.fromEntries(HURUF_MUTU.map((h) => [h, 0])),
        nullCount: 0,
        lainnyaCount: 0,
      };
      const jumlah = Number(row.jumlah);
      if (!row.huruf) entry.nullCount += jumlah;
      else if (hurufValid.has(row.huruf)) entry.counts[row.huruf] += jumlah;
      else entry.lainnyaCount += jumlah;
      sebaranMap.set(row.mataKuliahId, entry);
    }

    const data = rows.map((r) => {
      const total = Number(r.totalPeserta);
      const sebaran = sebaranMap.get(r.mataKuliahId) ?? {
        counts: Object.fromEntries(HURUF_MUTU.map((h) => [h, 0])),
        nullCount: 0,
        lainnyaCount: 0,
      };
      const gradeCounts = Object.fromEntries(HURUF_MUTU.map((h) => [h, sebaran.counts[h] ?? 0]));
      // E, nilai kosong, dan huruf di luar daftar tidak dihitung lulus.
      const tidakLulus = (gradeCounts.E ?? 0) + sebaran.nullCount + sebaran.lainnyaCount;
      const persenLulus = total > 0 ? Math.round(((total - tidakLulus) / total) * 100) : 0;

      return {
        mataKuliahId: r.mataKuliahId,
        kodeMk: r.kodeMk,
        namaMk: r.namaMk,
        sks: r.sks,
        prodiId: r.prodiId,
        prodiNama: r.prodiNama || '-',
        totalPeserta: total,
        gradeCounts,
        gradeLainnya: sebaran.lainnyaCount,
        gradeNull: sebaran.nullCount,
        persenLulus,
      };
    });

    if (options.page && options.limit) {
      const page = options.page;
      const limit = options.limit;
      const total = data.length;
      const offset = (page - 1) * limit;
      const paginatedData = data.slice(offset, offset + limit);

      return {
        data: paginatedData,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    }

    return data;
  }

  static async getDetailNilaiMataKuliah(mataKuliahId: number, periodeId?: string) {
    const mk = await db.query.mataKuliah.findFirst({
      where: eq(mataKuliah.id, mataKuliahId),
      with: { programStudi: true },
    });
    if (!mk) throw new Error('Mata kuliah tidak ditemukan');

    const kelasConditions = [eq(kelasKuliah.mataKuliahId, mataKuliahId)];
    if (periodeId) kelasConditions.push(eq(kelasKuliah.periodeId, periodeId));

    const kelasList = await db
      .select({
        id: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        periodeId: kelasKuliah.periodeId,
      })
      .from(kelasKuliah)
      .where(and(...kelasConditions));

    const kelasIds = kelasList.map((k) => k.id);
    const mkData = {
      id: mk.id,
      kode: mk.kode,
      nama: mk.nama,
      sksTotal: mk.sksTotal,
      prodiNama: mk.programStudi?.nama || '-',
    };

    if (kelasIds.length === 0) {
      return {
        mataKuliah: mkData,
        dosenPengajar: [],
        dosenPengampu: [],
        mahasiswa: [],
        peserta: [],
        bapList: [],
      };
    }

    const dosenList = await db
      .select({
        dosenId: dosen.id,
        nama: dosen.nama,
        nip: dosen.nip,
      })
      .from(dosenPengajarKelas)
      .leftJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
      .where(inArray(dosenPengajarKelas.kelasKuliahId, kelasIds));

    const mhsList = await db
      .select({
        krsId: krs.id,
        mahasiswaId: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        foto: mahasiswa.foto,
        namaKelas: kelasKuliah.namaKelas,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        isApproved: krs.isApproved,
      })
      .from(krs)
      .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(inArray(krs.kelasKuliahId, kelasIds))
      .orderBy(mahasiswa.nim);

    const bapRows = await db
      .select({
        id: bap.id,
        kelasKuliahId: bap.kelasKuliahId,
        pertemuanKe: bap.pertemuanKe,
        tanggal: bap.tanggal,
        materi: bap.materi,
        tema: bap.tema,
        durasiMenit: bap.durasiMenit,
        dosenNama: dosen.nama,
      })
      .from(bap)
      .leftJoin(dosen, eq(bap.dosenId, dosen.id))
      .where(inArray(bap.kelasKuliahId, kelasIds))
      .orderBy(bap.pertemuanKe);

    const dosenPengampu = Array.from(new Set(dosenList.map((d) => d.nama).filter((n): n is string => Boolean(n))));

    return {
      mataKuliah: mkData,
      dosenPengajar: dosenList,
      dosenPengampu,
      mahasiswa: mhsList,
      peserta: mhsList,
      bapList: bapRows,
    };
  }

  static async getPeriodeList(mahasiswaId: number) {
    const rows = await db
      .select({
        id: periodeAkademik.id,
        nama: periodeAkademik.nama,
        aktif: periodeAkademik.aktif,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
      .where(eq(krs.mahasiswaId, mahasiswaId))
      .orderBy(desc(periodeAkademik.id));

    const unique = new Map<string, { id: string; nama: string; aktif: boolean }>();
    for (const r of rows) {
      if (!unique.has(r.id)) unique.set(r.id, r);
    }
    return { data: Array.from(unique.values()) };
  }

  /**
   * Menghitung nomor semester aktif mahasiswa pada periode tertentu, independen
   * dari kelengkapan KRS. Berbasis angkatan (tahun masuk) + periode berjalan,
   * dikurangi jumlah semester cuti yang sudah diambil sebelum periode ini.
   * Periode ID berformat "YYYYT" (T = 1 Ganjil, 2 Genap).
   */
  static async hitungSemester(
    mahasiswaId: number,
    periodeId: string,
    angkatanOverride?: string | null,
    cutiRowsOverride?: Array<{ mulai: string | null; berakhir: string | null }>,
  ): Promise<number | null> {
    const angkatanRaw =
      angkatanOverride ??
      (await db
        .select({ angkatan: mahasiswa.angkatan })
        .from(mahasiswa)
        .where(eq(mahasiswa.id, mahasiswaId))
        .then((r) => r[0]?.angkatan));
    if (!angkatanRaw) return null;

    const angkatanTahun = parseInt(angkatanRaw, 10);
    if (isNaN(angkatanTahun)) return null;

    const periodeTahun = parseInt(periodeId.slice(0, 4), 10);
    const term = parseInt(periodeId.slice(4, 5), 10) || 1;
    if (isNaN(periodeTahun)) return null;

    // Semester kalender tanpa memperhitungkan cuti.
    let semester = (periodeTahun - angkatanTahun) * 2 + term;

    // Kurangi semester cuti yang sudah dilalui sebelum periode ini.
    // Deduplikasi rentang cuti: hitung set unik index semester yang di-cover
    // agar cuti berlapis (overlap/duplikat) tidak mengurangi dua kali.
    // `cutiRowsOverride` dipakai jalur batch (hitungSemesterBatch) agar tidak
    // mengulang query per mahasiswa; bila tersedia, lewati query.
    const cutis =
      cutiRowsOverride ??
      (await db
        .select({ mulai: pengajuanCuti.semesterMulaiCuti, berakhir: pengajuanCuti.semesterBerakhirCuti })
        .from(pengajuanCuti)
        .where(
          and(
            eq(pengajuanCuti.mahasiswaId, mahasiswaId),
            inArray(pengajuanCuti.status, ['disetujui_pa', 'disetujui_keuangan', 'disetujui_prodi', 'kembali_aktif']),
          ),
        ));

    const currentIdx = periodeTahun * 2 + term;
    const idxOf = (pid: string | null) => {
      if (!pid || pid.length < 5) return null;
      const t = parseInt(pid.slice(0, 4), 10);
      const tr = parseInt(pid.slice(4, 5), 10) || 1;
      if (isNaN(t)) return null;
      return t * 2 + tr;
    };

    const cutiSemesters = new Set<number>();
    for (const c of cutis) {
      const lo = idxOf(c.mulai) ?? idxOf(c.berakhir) ?? null;
      const hi = idxOf(c.berakhir) ?? idxOf(c.mulai) ?? null;
      if (lo === null || hi === null) continue;
      const from = Math.min(lo, hi);
      const to = Math.min(Math.max(lo, hi), currentIdx - 1); // hanya sebelum periode berjalan
      for (let i = from; i <= to; i++) cutiSemesters.add(i);
    }
    semester -= cutiSemesters.size;

    return Math.max(1, semester);
  }

  /**
   * Versi batch `hitungSemester` untuk daftar mahasiswa besar.
   * Menjalankan SATU query `pengajuanCuti` untuk seluruh `mahasiswaIds`
   * (menggantikan N query dalam loop), lalu memetakan tiap mahasiswa ke
   * `hitungSemester` dengan baris cuti yang sudah di-fetch (override).
   *
   * Matematika semester tetap berada di `hitungSemester` (satu sumber).
   */
  static async hitungSemesterBatch(
    mahasiswaIds: number[],
    periodeId: string,
    angkatanById: Map<number, string | null>,
  ): Promise<Map<number, number | null>> {
    const result = new Map<number, number | null>();
    if (mahasiswaIds.length === 0) return result;

    const cutiRows = await db
      .select({
        mahasiswaId: pengajuanCuti.mahasiswaId,
        mulai: pengajuanCuti.semesterMulaiCuti,
        berakhir: pengajuanCuti.semesterBerakhirCuti,
      })
      .from(pengajuanCuti)
      .where(
        and(
          inArray(pengajuanCuti.mahasiswaId, mahasiswaIds),
          inArray(pengajuanCuti.status, ['disetujui_pa', 'disetujui_keuangan', 'disetujui_prodi', 'kembali_aktif']),
        ),
      );

    const cutiByMahasiswa = new Map<number, Array<{ mulai: string | null; berakhir: string | null }>>();
    for (const row of cutiRows) {
      const list = cutiByMahasiswa.get(row.mahasiswaId);
      if (list) list.push(row);
      else cutiByMahasiswa.set(row.mahasiswaId, [row]);
    }

    for (const id of mahasiswaIds) {
      const semester = await this.hitungSemester(id, periodeId, angkatanById.get(id), cutiByMahasiswa.get(id) ?? []);
      result.set(id, semester);
    }

    return result;
  }

  /**
   * Menentukan attempt KRS mana yang dihitung ke IPK untuk suatu MK.
   * Saat sebuah attempt dipilih (useInGpa=true), semua attempt lain untuk
   * MK yang sama milik mahasiswa di-set false (hanya satu yang aktif).
   */
  static async pilihNilaiUntukGpa(krsId: number, mahasiswaId: number) {
    const [target] = await db
      .select({
        id: krs.id,
        mataKuliahId: mataKuliah.id,
        mahasiswaId: krs.mahasiswaId,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(krs.id, krsId));

    if (!target) throw new Error('Data nilai tidak ditemukan.');
    if (target.mahasiswaId !== mahasiswaId) {
      throw new Error('Akses ditolak. Data nilai bukan milik mahasiswa ini.');
    }

    await db.transaction(async (tx) => {
      // Nonaktifkan attempt lain untuk MK yang sama milik mahasiswa.
      const siblingIds = await tx
        .select({ id: krs.id })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(mataKuliah.id, target.mataKuliahId), ne(krs.id, krsId)));
      if (siblingIds.length > 0) {
        await tx
          .update(krs)
          .set({ useInGpa: false, updatedAt: new Date() })
          .where(
            inArray(
              krs.id,
              siblingIds.map((s) => s.id),
            ),
          );
      }
      await tx.update(krs).set({ useInGpa: true, updatedAt: new Date() }).where(eq(krs.id, krsId));
    });

    return { message: 'Nilai yang dipakai untuk IPK berhasil diperbarui.' };
  }

  static async autoSetBestGrades(mahasiswaId: number) {
    const allKrs = await db
      .select({
        id: krs.id,
        mataKuliahId: mataKuliah.id,
        nilaiIndeks: krs.nilaiIndeks,
        periodeId: kelasKuliah.periodeId,
        useInGpa: krs.useInGpa,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(krs.isApproved, true), isNotNull(krs.nilaiIndeks)));

    const mkMap = new Map<number, typeof allKrs>();
    for (const item of allKrs) {
      const list = mkMap.get(item.mataKuliahId) || [];
      list.push(item);
      mkMap.set(item.mataKuliahId, list);
    }

    const toEnable: number[] = [];
    const toDisable: number[] = [];

    for (const [_, attempts] of mkMap.entries()) {
      if (attempts.length <= 1) {
        if (!attempts[0].useInGpa) toEnable.push(attempts[0].id);
        continue;
      }

      let best = attempts[0];
      for (let i = 1; i < attempts.length; i++) {
        const current = attempts[i];
        const bestScore = parseFloat(best.nilaiIndeks || '0');
        const currScore = parseFloat(current.nilaiIndeks || '0');

        if (currScore > bestScore) {
          best = current;
        } else if (currScore === bestScore) {
          if (current.periodeId > best.periodeId) {
            best = current;
          }
        }
      }

      for (const att of attempts) {
        if (att.id === best.id) {
          if (!att.useInGpa) toEnable.push(att.id);
        } else {
          if (att.useInGpa) toDisable.push(att.id);
        }
      }
    }

    let updatedCount = 0;
    await db.transaction(async (tx) => {
      if (toDisable.length > 0) {
        await tx.update(krs).set({ useInGpa: false, updatedAt: new Date() }).where(inArray(krs.id, toDisable));
        updatedCount += toDisable.length;
      }
      if (toEnable.length > 0) {
        await tx.update(krs).set({ useInGpa: true, updatedAt: new Date() }).where(inArray(krs.id, toEnable));
        updatedCount += toEnable.length;
      }
    });

    return {
      message: `Sinkronisasi nilai terbaik selesai. ${updatedCount} entri diperbarui.`,
      updatedCount,
    };
  }

  static async getRiwayatNilaiMk(mataKuliahId: number, mahasiswaId: number, isMahasiswaRole: boolean = false) {
    const attempts = await db
      .select({
        id: krs.id,
        periodeId: kelasKuliah.periodeId,
        namaKelas: kelasKuliah.namaKelas,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
        nilaiIndeks: krs.nilaiIndeks,
        useInGpa: krs.useInGpa,
        isApproved: krs.isApproved,
        isLocked: kelasKuliah.isLocked,
        isWithheld: krs.isWithheld,
        mataKuliahKode: mataKuliah.kode,
        mataKuliahNama: mataKuliah.nama,
        mataKuliahSks: mataKuliah.sksTotal,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(krs.mahasiswaId, mahasiswaId), eq(mataKuliah.id, mataKuliahId), eq(krs.isApproved, true)))
      .orderBy(asc(kelasKuliah.periodeId));

    const visibleAttempts = attempts.map((item) => {
      const maskGrade = isMahasiswaRole && !isNilaiReleased(item.isLocked, item.isWithheld);
      return {
        ...item,
        nilaiAngka: maskGrade ? null : item.nilaiAngka,
        nilaiHuruf: maskGrade ? null : item.nilaiHuruf,
        nilaiIndeks: maskGrade ? null : item.nilaiIndeks,
      };
    });

    return {
      mataKuliah: attempts[0]
        ? {
            id: mataKuliahId,
            kode: attempts[0].mataKuliahKode,
            nama: attempts[0].mataKuliahNama,
            sksTotal: attempts[0].mataKuliahSks,
          }
        : null,
      attempts: visibleAttempts,
    };
  }

  /**
   * Laporan Perolehan IP Semester & IPK Tiap Mahasiswa Tiap Periode Semester.
   * Agregasi SQL efisien per mahasiswa dengan filter prodi, sorting multi-kolom,
   * dan statistik ringkasan distribusi nilai.
   */
  static async getLaporanIpk(params: {
    periodeId: string;
    programStudiId?: number;
    programStudiIds?: number[];
    angkatan?: string;
    search?: string;
    sortBy?: 'ips' | 'ipk' | 'nim' | 'nama' | 'sksSemester' | 'sksKumulatif';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
    exportAll?: boolean;
  }) {
    const {
      periodeId,
      programStudiId,
      programStudiIds,
      angkatan,
      search,
      sortBy = 'ips',
      sortOrder = 'desc',
      page = 1,
      limit = 20,
      exportAll = false,
    } = params;

    // 1. Dapatkan daftar predikat kelulusan untuk mapping predikat berdasarkan IPK
    const predikats = await db.select().from(skalaPredikatKelulusan);

    // 2. Query mahasiswa yang relevan (memiliki KRS di periode tersebut atau terdaftar aktif)
    // Filter prodi
    const prodiConditions = [];
    if (programStudiId) {
      prodiConditions.push(eq(mahasiswa.programStudiId, programStudiId));
    } else if (programStudiIds && programStudiIds.length > 0) {
      prodiConditions.push(inArray(mahasiswa.programStudiId, programStudiIds));
    }

    if (angkatan) {
      prodiConditions.push(eq(mahasiswa.angkatan, angkatan));
    }

    if (search) {
      const s = `%${search.trim()}%`;
      prodiConditions.push(or(ilike(mahasiswa.nim, s), ilike(mahasiswa.nama, s)));
    }

    // Hanya mahasiswa yang memiliki KRS disetujui pada periode ini
    // (atau terdaftar dalam KRS periode ini)
    const mhsWithKrsInPeriod = db
      .selectDistinct({ mahasiswaId: krs.mahasiswaId })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .where(and(eq(kelasKuliah.periodeId, periodeId), eq(krs.isApproved, true)))
      .as('mhs_krs_period');

    const baseStudents = await db
      .select({
        id: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        angkatan: mahasiswa.angkatan,
        programStudiId: mahasiswa.programStudiId,
        programStudiNama: programStudi.nama,
        programStudiKode: programStudi.kode,
      })
      .from(mahasiswa)
      .innerJoin(programStudi, eq(mahasiswa.programStudiId, programStudi.id))
      .innerJoin(mhsWithKrsInPeriod, eq(mahasiswa.id, mhsWithKrsInPeriod.mahasiswaId))
      .where(and(...prodiConditions));

    if (baseStudents.length === 0) {
      return {
        data: [],
        pagination: {
          page: 1,
          limit: exportAll ? 0 : limit,
          total: 0,
          totalPages: 0,
        },
        summary: {
          totalMahasiswa: 0,
          rataRataIps: 0,
          rataRataIpk: 0,
          ipkTertinggi: 0,
          ipkTerendah: 0,
          distribusiIpk: {
            sangatMemuaskan: 0,
            memuaskan: 0,
            cukup: 0,
            kurang: 0,
          },
        },
      };
    }

    const studentIds = baseStudents.map((s) => s.id);

    // 3. Agregasi KRS Semester Terpilih: SKS & Mutu (hanya yang useInGpa = true dan isApproved = true)
    const semesterKrsData = await db
      .select({
        mahasiswaId: krs.mahasiswaId,
        totalSks:
          sql<string>`COALESCE(SUM(CASE WHEN ${krs.useInGpa} = true THEN ${mataKuliah.sksTotal} ELSE 0 END), 0)`.as(
            'total_sks',
          ),
        weightedPoints:
          sql<string>`COALESCE(SUM(CASE WHEN ${krs.useInGpa} = true AND ${krs.nilaiIndeks} IS NOT NULL THEN CAST(${krs.nilaiIndeks} AS numeric) * ${mataKuliah.sksTotal} ELSE 0 END), 0)`.as(
            'weighted_points',
          ),
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(inArray(krs.mahasiswaId, studentIds), eq(kelasKuliah.periodeId, periodeId), eq(krs.isApproved, true)))
      .groupBy(krs.mahasiswaId);

    const semMap = new Map<number, { sks: number; mutuRaw: string }>();
    for (const r of semesterKrsData) {
      semMap.set(r.mahasiswaId, {
        sks: parseInt(r.totalSks, 10) || 0,
        mutuRaw: String(r.weightedPoints ?? '0'),
      });
    }

    // 4. Agregasi KRS Kumulatif (semua periode <= periodeId yang disetujui, useInGpa=true, nilaiIndeks not null)
    const kumulatifKrsData = await db
      .select({
        mahasiswaId: krs.mahasiswaId,
        totalSksKum: sql<string>`COALESCE(SUM(${mataKuliah.sksTotal}), 0)`.as('total_sks_kum'),
        weightedPointsKum:
          sql<string>`COALESCE(SUM(CAST(${krs.nilaiIndeks} AS numeric) * ${mataKuliah.sksTotal}), 0)`.as(
            'weighted_points_kum',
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

    const kumMap = new Map<number, { sks: number; mutuRaw: string }>();
    for (const r of kumulatifKrsData) {
      kumMap.set(r.mahasiswaId, {
        sks: parseInt(r.totalSksKum, 10) || 0,
        mutuRaw: String(r.weightedPointsKum ?? '0'),
      });
    }

    // 5. Hitung nomor semester secara batch
    const angkatanMap = new Map(baseStudents.map((s) => [s.id, s.angkatan]));
    const semesterMap = await this.hitungSemesterBatch(studentIds, periodeId, angkatanMap);

    // 6. Satukan dan hitung IPS & IPK tiap mahasiswa
    const resolvedData = baseStudents.map((s) => {
      const sem = semMap.get(s.id) || { sks: 0, mutuRaw: '0' };
      const kum = kumMap.get(s.id) || { sks: 0, mutuRaw: '0' };

      const ips = sem.sks > 0 ? roundRatioHalfUp(sem.mutuRaw, sem.sks, 2) : 0.0;
      const ipk = kum.sks > 0 ? roundRatioHalfUp(kum.mutuRaw, kum.sks, 2) : 0.0;

      let predikat = '-';
      for (const p of predikats) {
        const min = parseFloat(p.ipkMin);
        const max = parseFloat(p.ipkMax);
        if (ipk >= min && ipk <= max) {
          predikat = p.predikat;
          break;
        }
      }

      return {
        mahasiswaId: s.id,
        nim: s.nim,
        nama: s.nama,
        programStudiId: s.programStudiId,
        programStudiNama: s.programStudiNama,
        programStudiKode: s.programStudiKode,
        angkatan: s.angkatan ? parseInt(s.angkatan, 10) : 0,
        semester: semesterMap.get(s.id) ?? 1,
        sksSemester: sem.sks,
        ips,
        sksKumulatif: kum.sks,
        ipk,
        predikat,
      };
    });

    // 7. Pengurutan data (Sorting)
    resolvedData.sort((a, b) => {
      let comp = 0;
      if (sortBy === 'ips') comp = a.ips - b.ips;
      else if (sortBy === 'ipk') comp = a.ipk - b.ipk;
      else if (sortBy === 'nim') comp = a.nim.localeCompare(b.nim);
      else if (sortBy === 'nama') comp = a.nama.localeCompare(b.nama);
      else if (sortBy === 'sksSemester') comp = a.sksSemester - b.sksSemester;
      else if (sortBy === 'sksKumulatif') comp = a.sksKumulatif - b.sksKumulatif;
      else comp = a.ips - b.ips;

      if (comp === 0) {
        // Fallback secondary sort ke NIM ascending
        return a.nim.localeCompare(b.nim);
      }
      return sortOrder === 'asc' ? comp : -comp;
    });

    // 8. Statistik summary
    const totalMahasiswa = resolvedData.length;
    let maxIpk = 0;
    let minIpk = totalMahasiswa > 0 ? resolvedData[0].ipk : 0;
    let sangatMemuaskan = 0;
    let memuaskan = 0;
    let cukup = 0;
    let kurang = 0;

    for (const d of resolvedData) {
      if (d.ipk > maxIpk) maxIpk = d.ipk;
      if (d.ipk < minIpk) minIpk = d.ipk;

      if (d.ipk >= 3.5) sangatMemuaskan++;
      else if (d.ipk >= 3.0) memuaskan++;
      else if (d.ipk >= 2.5) cukup++;
      else kurang++;
    }

    const rataRataIps =
      totalMahasiswa > 0
        ? computeAverage(
            resolvedData.map((d) => d.ips),
            2,
          )
        : 0;
    const rataRataIpk =
      totalMahasiswa > 0
        ? computeAverage(
            resolvedData.map((d) => d.ipk),
            2,
          )
        : 0;

    // 9. Paginasi
    const total = resolvedData.length;
    let paginatedData = resolvedData;
    let totalPages = 1;

    if (!exportAll) {
      const pageNum = Math.max(1, page);
      const limitNum = Math.max(1, limit);
      totalPages = Math.ceil(total / limitNum);
      const start = (pageNum - 1) * limitNum;
      paginatedData = resolvedData.slice(start, start + limitNum);
    }

    return {
      data: paginatedData,
      pagination: {
        page: exportAll ? 1 : page,
        limit: exportAll ? total : limit,
        total,
        totalPages,
      },
      summary: {
        totalMahasiswa,
        rataRataIps,
        rataRataIpk,
        ipkTertinggi: maxIpk,
        ipkTerendah: minIpk,
        distribusiIpk: {
          sangatMemuaskan,
          memuaskan,
          cukup,
          kurang,
        },
      },
    };
  }
}
