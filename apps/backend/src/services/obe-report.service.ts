import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  bahanKajian,
  bahanKajianCpl,
  capaianCpl,
  capaianCpmk,
  cpl,
  cplMataKuliah,
  cplProfilLulusan,
  cpmk,
  cpmkCpl,
  evaluasiKurikulum,
  kurikulum,
  kurikulumMataKuliah,
  mataKuliah,
  mataKuliahBahanKajian,
  periodeAkademik,
  profilLulusan,
  programStudi,
  rps,
  subCpmk,
} from '../models/schema';
import { db } from '../utils/db';

/** Normalisasi bobot per baris sumber: bobot kosong dianggap merata. Total 1.0. */
function normalizeWeights(items: { bobot: string | number | null }[]): number[] {
  const raw = items.map((i) => (i.bobot === null || i.bobot === undefined ? 0 : Number(i.bobot)));
  const hasAny = raw.some((v) => v > 0);
  if (!hasAny) {
    const n = items.length;
    return items.map(() => (n > 0 ? 1 / n : 0));
  }
  const sum = raw.reduce((s, v) => s + v, 0);
  if (sum <= 0) {
    const n = items.length;
    return items.map(() => (n > 0 ? 1 / n : 0));
  }
  return raw.map((v) => v / sum);
}

export class ObeReportService {
  static async getCplCpmkCoverage(kurikulumId: number) {
    const kur = await db.query.kurikulum.findFirst({
      where: eq(kurikulum.id, kurikulumId),
    });
    if (!kur) throw new Error('Kurikulum tidak ditemukan');

    const allCpl = await db.query.cpl.findMany({
      where: eq(cpl.programStudiId, kur.programStudiId),
    });

    const mkInKurikulum = await db.query.kurikulumMataKuliah.findMany({
      where: eq(kurikulumMataKuliah.kurikulumId, kurikulumId),
    });
    const mkIds = mkInKurikulum.map((kmk) => kmk.mataKuliahId);

    const cpmkInKurikulum = await db.query.cpmk.findMany({
      where: inArray(cpmk.mataKuliahId, mkIds),
    });
    const cpmkIdsInKurikulum = new Set(cpmkInKurikulum.map((c) => c.id));

    const allCpmkCplMappings = await db.query.cpmkCpl.findMany({
      where: inArray(cpmkCpl.cpmkId, Array.from(cpmkIdsInKurikulum)),
    });

    const cplWithCpmk = new Set<number>();
    const cpmkCountPerCpl = new Map<number, number>();

    for (const mapping of allCpmkCplMappings) {
      if (cpmkIdsInKurikulum.has(mapping.cpmkId)) {
        cplWithCpmk.add(mapping.cplId);
        cpmkCountPerCpl.set(mapping.cplId, (cpmkCountPerCpl.get(mapping.cplId) || 0) + 1);
      }
    }

    const coverage = allCpl.map((c) => ({
      cpl: { id: c.id, kode: c.kode, deskripsi: c.deskripsi },
      hasCpmk: cplWithCpmk.has(c.id),
      cpmkCount: cpmkCountPerCpl.get(c.id) || 0,
    }));

    const coveredCount = coverage.filter((c) => c.hasCpmk).length;
    const uncovered = coverage.filter((c) => !c.hasCpmk);

    return {
      kurikulum: { id: kur.id, kode: kur.kode, nama: kur.nama },
      totalCpl: allCpl.length,
      coveredCpl: coveredCount,
      uncoveredCpl: uncovered.length,
      coveragePercent: allCpl.length > 0 ? (coveredCount / allCpl.length) * 100 : 0,
      uncovered: uncovered.map((c) => c.cpl),
    };
  }

  static async getBkMkCoverage(kurikulumId: number) {
    const kur = await db.query.kurikulum.findFirst({
      where: eq(kurikulum.id, kurikulumId),
    });
    if (!kur) throw new Error('Kurikulum tidak ditemukan');

    const allBk = await db.query.bahanKajian.findMany({
      where: eq(bahanKajian.programStudiId, kur.programStudiId),
    });

    const mkInKurikulum = await db.query.kurikulumMataKuliah.findMany({
      where: eq(kurikulumMataKuliah.kurikulumId, kurikulumId),
    });
    const mkIds = mkInKurikulum.map((kmk) => kmk.mataKuliahId);

    const mkIdsSet = new Set(mkIds);
    const allMkBkMappings = await db.query.mataKuliahBahanKajian.findMany({
      where: inArray(mataKuliahBahanKajian.mataKuliahId, mkIds),
    });

    const bkWithMk = new Set<number>();
    for (const mapping of allMkBkMappings) {
      if (mkIdsSet.has(mapping.mataKuliahId)) {
        bkWithMk.add(mapping.bahanKajianId);
      }
    }

    const coverage = allBk.map((bk) => ({
      bk: { id: bk.id, kode: bk.kode, nama: bk.nama },
      hasMk: bkWithMk.has(bk.id),
    }));

    const coveredCount = coverage.filter((c) => c.hasMk).length;
    const uncovered = coverage.filter((c) => !c.hasMk);

    return {
      kurikulum: { id: kur.id, kode: kur.kode, nama: kur.nama },
      totalBk: allBk.length,
      coveredBk: coveredCount,
      uncoveredBk: uncovered.length,
      coveragePercent: allBk.length > 0 ? (coveredCount / allBk.length) * 100 : 0,
      uncovered: uncovered.map((c) => c.bk),
    };
  }

  static async getObeSummary(prodiId: number) {
    const prodi = await db.query.programStudi.findFirst({
      where: eq(programStudi.id, prodiId),
    });
    if (!prodi) throw new Error('Program Studi tidak ditemukan');

    const totalPl = await db.query.profilLulusan.findMany({
      where: eq(profilLulusan.programStudiId, prodiId),
    });

    const totalCpl = await db.query.cpl.findMany({
      where: eq(cpl.programStudiId, prodiId),
    });

    const totalBk = await db.query.bahanKajian.findMany({
      where: eq(bahanKajian.programStudiId, prodiId),
    });

    const cplIds = totalCpl.map((c) => c.id);
    const bkIds = totalBk.map((bk) => bk.id);

    let plCplMappingsCount = 0;
    let bkCplMappingsCount = 0;

    if (cplIds.length > 0) {
      const plCplMappings = await db.query.cplProfilLulusan.findMany({
        where: inArray(cplProfilLulusan.cplId, cplIds),
      });
      plCplMappingsCount = plCplMappings.length;
    }

    if (bkIds.length > 0) {
      const bkCplMappings = await db.query.bahanKajianCpl.findMany({
        where: inArray(bahanKajianCpl.bahanKajianId, bkIds),
      });
      bkCplMappingsCount = bkCplMappings.length;
    }

    return {
      programStudi: { id: prodi.id, kode: prodi.kode, nama: prodi.nama },
      profilLulusan: totalPl.length,
      cpl: totalCpl.length,
      bahanKajian: totalBk.length,
      plCplMappings: plCplMappingsCount,
      bkCplMappings: bkCplMappingsCount,
    };
  }

  static async getCpmkAchievement(kelasKuliahId: number) {
    const capaian = await db.query.capaianCpmk.findMany({
      where: eq(capaianCpmk.kelasKuliahId, kelasKuliahId),
      with: {
        cpmk: {
          columns: { id: true, kode: true, deskripsi: true },
          with: { mataKuliah: { columns: { id: true, kode: true, nama: true } } },
        },
        mahasiswa: { columns: { id: true, nim: true, nama: true } },
      },
    });

    const cpmkMap = new Map<
      number,
      { cpmk: Record<string, unknown>; mataKuliah: Record<string, unknown>; scores: number[] }
    >();
    for (const c of capaian) {
      const key = c.cpmkId;
      if (!cpmkMap.has(key)) {
        cpmkMap.set(key, { cpmk: c.cpmk, mataKuliah: c.cpmk.mataKuliah, scores: [] });
      }
      cpmkMap.get(key)!.scores.push(parseFloat(c.nilai));
    }

    const rekap = [];
    for (const [cpmkId, data] of cpmkMap) {
      const avg = data.scores.reduce((s, v) => s + v, 0) / data.scores.length;
      rekap.push({
        cpmkId,
        kode: data.cpmk.kode,
        deskripsi: data.cpmk.deskripsi,
        mataKuliah: data.mataKuliah,
        rataRata: parseFloat(avg.toFixed(2)),
        min: Math.min(...data.scores),
        max: Math.max(...data.scores),
        jumlahMahasiswa: data.scores.length,
      });
    }

    return rekap;
  }

  static async getCplAchievement(kurikulumId?: number, periodeId?: string) {
    if (!kurikulumId && !periodeId) {
      throw new Error('Minimal salah satu dari kurikulumId atau periodeId harus disediakan.');
    }

    const conditions = [];
    if (kurikulumId) conditions.push(eq(capaianCpl.kurikulumId, kurikulumId));
    if (periodeId) conditions.push(eq(capaianCpl.periodeId, periodeId));

    const capaian = await db.query.capaianCpl.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      with: {
        cpl: { columns: { id: true, kode: true, deskripsi: true } },
      },
    });

    const cplMap = new Map<number, { cpl: Record<string, unknown>; scores: number[] }>();
    for (const c of capaian) {
      const key = c.cplId;
      if (!cplMap.has(key)) {
        cplMap.set(key, { cpl: c.cpl, scores: [] });
      }
      cplMap.get(key)!.scores.push(parseFloat(c.nilai));
    }

    const rekap = [];
    for (const [cplId, data] of cplMap) {
      const avg = data.scores.reduce((s, v) => s + v, 0) / data.scores.length;
      const predikat = avg >= 85 ? 'SB' : avg >= 70 ? 'B' : avg >= 55 ? 'C' : avg >= 40 ? 'K' : 'SK';
      rekap.push({
        cplId,
        kode: data.cpl.kode,
        deskripsi: data.cpl.deskripsi,
        rataRata: parseFloat(avg.toFixed(2)),
        predikat,
        min: Math.min(...data.scores),
        max: Math.max(...data.scores),
        jumlahMahasiswa: data.scores.length,
      });
    }

    return rekap;
  }

  static async getEvaluasiRekap(kurikulumId: number) {
    const evaluasi = await db.query.evaluasiKurikulum.findMany({
      where: eq(evaluasiKurikulum.kurikulumId, kurikulumId),
      orderBy: (e, { desc }) => [desc(e.createdAt)],
      with: {
        periode: { columns: { id: true, nama: true } },
      },
    });

    const statusCount = { open: 0, in_progress: 0, closed: 0 };
    for (const e of evaluasi) {
      if (e.status && e.status in statusCount) {
        statusCount[e.status as keyof typeof statusCount]++;
      }
    }

    return {
      total: evaluasi.length,
      statusCount,
      evaluasi,
    };
  }

  /**
   * Peta OBE terhubung untuk review Prodi & Wadir 1:
   * RPS (topik) -> CPMK -> CPL -> Profil Lulusan, lengkap dengan bobot ternormalisasi.
   */
  static async getObeMap(prodiId: number, periodeId?: string) {
    const prodi = await db.query.programStudi.findFirst({ where: eq(programStudi.id, prodiId) });
    if (!prodi) throw new Error('Program Studi tidak ditemukan');

    let periode: { id: string; nama: string } | null = null;
    if (periodeId) {
      const p = await db.query.periodeAkademik.findFirst({ where: eq(periodeAkademik.id, periodeId) });
      if (p) periode = { id: p.id, nama: p.nama };
    }

    // Resolve kurikulum aktif prodi (utamakan yang semesterMulai = periode, lalu isAktif).
    const prodiKurikulums = await db.query.kurikulum.findMany({
      where: eq(kurikulum.programStudiId, prodiId),
      orderBy: [asc(kurikulum.id)],
    });
    let activeKur =
      (periodeId ? prodiKurikulums.find((k) => k.semesterMulai === periodeId) : undefined) ??
      [...prodiKurikulums].sort((a, b) => Number(b.isAktif) - Number(a.isAktif) || b.id - a.id)[0] ??
      null;

    const allPl = await db.query.profilLulusan.findMany({
      where: eq(profilLulusan.programStudiId, prodiId),
      orderBy: [asc(profilLulusan.urutan), asc(profilLulusan.id)],
    });
    const allCpl = await db.query.cpl.findMany({
      where: eq(cpl.programStudiId, prodiId),
      orderBy: [asc(cpl.urutan), asc(cpl.id)],
    });
    const cplIds = allCpl.map((c) => c.id);
    const plIds = allPl.map((p) => p.id);

    const cplPlMappings =
      cplIds.length > 0 && plIds.length > 0
        ? await db.query.cplProfilLulusan.findMany({ where: inArray(cplProfilLulusan.cplId, cplIds) })
        : [];

    // CPMK untuk MK prodi (jika kurikulum tersedia, batasi pada MK kurikulum tsb).
    let mkIds: number[] = [];
    if (activeKur) {
      const kmk = await db.query.kurikulumMataKuliah.findMany({
        where: eq(kurikulumMataKuliah.kurikulumId, activeKur.id),
      });
      mkIds = kmk.map((k) => k.mataKuliahId);
    } else {
      const mks = await db.query.mataKuliah.findMany({ where: eq(mataKuliah.programStudiId, prodiId) });
      mkIds = mks.map((m) => m.id);
    }

    const mks = mkIds.length > 0 ? await db.query.mataKuliah.findMany({ where: inArray(mataKuliah.id, mkIds) }) : [];
    const mkMap = new Map(mks.map((m) => [m.id, m]));
    const cpmks =
      mkIds.length > 0
        ? await db.query.cpmk.findMany({
            where: inArray(cpmk.mataKuliahId, mkIds),
            orderBy: [asc(cpmk.id)],
          })
        : [];
    const cpmkIds = cpmks.map((c) => c.id);

    const cpmkCplMappings =
      cpmkIds.length > 0 && cplIds.length > 0
        ? await db.query.cpmkCpl.findMany({ where: inArray(cpmkCpl.cpmkId, cpmkIds) })
        : [];

    // RPS: bila periode dipilih, ambil RPS periode itu; selain itu seluruh RPS MK prodi.
    const rpsRows =
      periodeId && mkIds.length > 0
        ? await db.query.rps.findMany({
            where: and(eq(rps.periodeId, periodeId), inArray(rps.mataKuliahId, mkIds)),
            with: {
              topik: {
                with: { cpmkMappings: true },
                orderBy: (t, { asc }) => [asc(t.pertemuanKe), asc(t.id)],
              },
            },
          })
        : mkIds.length > 0
          ? await db.query.rps.findMany({
              where: inArray(rps.mataKuliahId, mkIds),
              with: {
                topik: {
                  with: { cpmkMappings: true },
                  orderBy: (t, { asc }) => [asc(t.pertemuanKe), asc(t.id)],
                },
              },
            })
          : [];

    // Bangun matriks bobot ternormalisasi.
    const cplToPl = new Map<number, { plId: number; bobot: number; normalized: number }[]>();
    for (const c of allCpl) {
      const rows = cplPlMappings.filter((m) => m.cplId === c.id);
      const norm = normalizeWeights(rows);
      cplToPl.set(
        c.id,
        rows.map((m, i) => ({
          plId: m.profilLulusanId,
          bobot: m.bobot === null ? 0 : Number(m.bobot),
          normalized: norm[i],
        })),
      );
    }

    const cpmkToCpl = new Map<number, { cplId: number; bobot: number; normalized: number }[]>();
    for (const c of cpmks) {
      const rows = cpmkCplMappings.filter((m) => m.cpmkId === c.id);
      const norm = normalizeWeights(rows);
      cpmkToCpl.set(
        c.id,
        rows.map((m, i) => ({
          cplId: m.cplId,
          bobot: m.bobot === null ? 0 : Number(m.bobot),
          normalized: norm[i],
        })),
      );
    }

    return {
      prodi: { id: prodi.id, kode: prodi.kode, nama: prodi.nama, jenjang: prodi.jenjang },
      periode,
      kurikulum: activeKur
        ? {
            id: activeKur.id,
            kode: activeKur.kode,
            nama: activeKur.nama,
            semesterMulai: activeKur.semesterMulai,
            isAktif: activeKur.isAktif,
            isLocked: activeKur.isLocked,
          }
        : null,
      profilLulusan: allPl.map((p) => ({ id: p.id, kode: p.kode, deskripsi: p.deskripsi, urutan: p.urutan })),
      cpl: allCpl.map((c) => ({
        id: c.id,
        kode: c.kode,
        deskripsi: c.deskripsi,
        aspek: c.aspek,
        sumber: c.sumber,
        cplBakuId: c.cplBakuId,
        urutan: c.urutan,
        bobotKePl: cplToPl.get(c.id) ?? [],
      })),
      cpmk: cpmks.map((c) => {
        const mk = mkMap.get(c.mataKuliahId);
        return {
          id: c.id,
          kode: c.kode,
          deskripsi: c.deskripsi,
          mataKuliahId: c.mataKuliahId,
          mkKode: mk?.kode ?? null,
          mkNama: mk?.nama ?? null,
          bobotMk: c.bobotMk === null ? null : Number(c.bobotMk),
          bobotKeCpl: cpmkToCpl.get(c.id) ?? [],
        };
      }),
      rps: rpsRows.map((r) => {
        const mk = mkMap.get(r.mataKuliahId);
        return {
          id: r.id,
          mataKuliahId: r.mataKuliahId,
          mkKode: mk?.kode ?? null,
          mkNama: mk?.nama ?? null,
          periodeId: r.periodeId,
          topik: r.topik.map((t) => {
            const mappings = t.cpmkMappings ?? [];
            // Kontribusi materi RPS → CPMK selalu merata (bobot tidak lagi diinput manual).
            const equalWeight = mappings.length > 0 ? 1 / mappings.length : 0;
            return {
              id: t.id,
              pertemuanKe: t.pertemuanKe,
              topik: t.topik,
              subTopik: t.subTopik,
              bobotKeCpmk: mappings.map((m) => ({
                cpmkId: m.cpmkId,
                bobot: 0,
                normalized: equalWeight,
              })),
            };
          }),
        };
      }),
    };
  }
}
