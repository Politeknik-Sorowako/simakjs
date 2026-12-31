import { and, asc, count, eq, gte, inArray, isNotNull, lte, type SQL } from 'drizzle-orm';
import {
  bap,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mataKuliah,
  periodeAkademik,
  programStudi,
  rencanaEvaluasi,
  rombelPraktikum,
  rps,
  rpsTopik,
} from '../models/schema';
import { db } from '../utils/db';

export interface TeachingCoursesCatalogParams {
  dosenId?: number | null;
  scope?: 'mine' | 'catalog';
  periodeId?: string;
  programStudiId?: number;
  search?: string;
  rpsFilter?: 'all' | 'ready' | 'empty';
  isAdminEditor?: boolean;
  canUserEditRpsRole?: boolean;
}

export type TeachingPeran = 'pengajar' | 'instruktur_praktikum' | 'pengajar_dan_instruktur' | 'referensi';

export interface CreateDosenPengajarDto {
  dosenId: number;
  kelasKuliahId: number;
  sksBebanMengajar?: number;
  idPddikti?: string;
}

export class DosenPengajarService {
  static async getAll(
    page = 1,
    limit = 10,
    kelasKuliahId?: number,
    dosenId?: number,
    periodeId?: string,
    currentOnly = false,
  ) {
    const offset = (page - 1) * limit;

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const conditions: SQL<unknown>[] = [];
    if (kelasKuliahId) {
      conditions.push(eq(dosenPengajarKelas.kelasKuliahId, kelasKuliahId));
    }
    if (dosenId) {
      conditions.push(eq(dosenPengajarKelas.dosenId, dosenId));
    }
    if (periodeId) {
      conditions.push(eq(kelasKuliah.periodeId, periodeId));
    }
    if (currentOnly) {
      const currentClause = and(
        isNotNull(kelasKuliah.tanggalMulaiEfektif),
        isNotNull(kelasKuliah.tanggalAkhirEfektif),
        lte(kelasKuliah.tanggalMulaiEfektif, todayStr),
        gte(kelasKuliah.tanggalAkhirEfektif, todayStr),
      );
      conditions.push(currentClause!);
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const useKelasJoin = !!periodeId || currentOnly;
    const [totalResult] = useKelasJoin
      ? await db
          .select({ total: count() })
          .from(dosenPengajarKelas)
          .leftJoin(kelasKuliah, eq(dosenPengajarKelas.kelasKuliahId, kelasKuliah.id))
          .where(whereClause)
      : await db.select({ total: count() }).from(dosenPengajarKelas).where(whereClause);

    const total = totalResult?.total || 0;

    // biome-ignore lint/suspicious/noExplicitAny: Drizzle complex join query type inference
    const rows = await (db as any)
      .select({
        id: dosenPengajarKelas.id,
        dosenId: dosenPengajarKelas.dosenId,
        kelasKuliahId: dosenPengajarKelas.kelasKuliahId,
        sksBebanMengajar: dosenPengajarKelas.sksBebanMengajar,
        idPddikti: dosenPengajarKelas.idPddikti,
        createdAt: dosenPengajarKelas.createdAt,
        updatedAt: dosenPengajarKelas.updatedAt,
        dosen: {
          id: dosen.id,
          nip: dosen.nip,
          nama: dosen.nama,
          email: dosen.email,
        },
        kelasKuliah: {
          id: kelasKuliah.id,
          namaKelas: kelasKuliah.namaKelas,
          periodeId: kelasKuliah.periodeId,
          mataKuliah: {
            id: mataKuliah.id,
            kode: mataKuliah.kode,
            nama: mataKuliah.nama,
            sksTotal: mataKuliah.sksTotal,
            sksTatapMuka: mataKuliah.sksTatapMuka,
            sksPraktek: mataKuliah.sksPraktek,
          },
        },
      })
      .from(dosenPengajarKelas)
      .leftJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
      .leftJoin(kelasKuliah, eq(dosenPengajarKelas.kelasKuliahId, kelasKuliah.id))
      .leftJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(whereClause)
      .limit(limit)
      .offset(offset);

    const totalPages = Math.ceil(total / limit);

    return {
      data: rows,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  static async getKelasProdiId(kelasKuliahId: number): Promise<number | null | undefined> {
    const [row] = await db
      .select({ programStudiId: mataKuliah.programStudiId })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(kelasKuliah.id, kelasKuliahId))
      .limit(1);
    return row ? row.programStudiId : undefined;
  }

  static async getPlottingContext(
    id: number,
  ): Promise<{ id: number; dosenId: number; kelasKuliahId: number; programStudiId: number | null } | null> {
    const [row] = await db
      .select({
        id: dosenPengajarKelas.id,
        dosenId: dosenPengajarKelas.dosenId,
        kelasKuliahId: dosenPengajarKelas.kelasKuliahId,
        programStudiId: mataKuliah.programStudiId,
      })
      .from(dosenPengajarKelas)
      .innerJoin(kelasKuliah, eq(dosenPengajarKelas.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(dosenPengajarKelas.id, id))
      .limit(1);
    return row || null;
  }

  static async create(data: CreateDosenPengajarDto) {
    const existing = await db.query.dosenPengajarKelas.findFirst({
      where: and(
        eq(dosenPengajarKelas.dosenId, data.dosenId),
        eq(dosenPengajarKelas.kelasKuliahId, data.kelasKuliahId),
      ),
    });
    if (existing) {
      throw new Error('Dosen sudah di-plot pada kelas ini.');
    }

    const [kelasRow] = await db
      .select({ sksTotal: mataKuliah.sksTotal })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(kelasKuliah.id, data.kelasKuliahId))
      .limit(1);
    if (!kelasRow) {
      throw new Error('Kelas kuliah tidak ditemukan.');
    }

    let resolvedSks = data.sksBebanMengajar;
    if (resolvedSks === undefined) {
      resolvedSks = kelasRow.sksTotal;
    } else if (resolvedSks < 0 || resolvedSks > 24) {
      throw new Error('Beban mengajar (SKS) harus antara 0 sampai 24 SKS.');
    }

    const [newPlotting] = await db
      .insert(dosenPengajarKelas)
      .values({
        dosenId: data.dosenId,
        kelasKuliahId: data.kelasKuliahId,
        sksBebanMengajar: resolvedSks,
        idPddikti: data.idPddikti,
      })
      .returning();

    return newPlotting;
  }

  static async delete(id: number) {
    const [deletedPlotting] = await db.delete(dosenPengajarKelas).where(eq(dosenPengajarKelas.id, id)).returning();

    return deletedPlotting || null;
  }

  static async getTeachingCoursesCatalog(params: TeachingCoursesCatalogParams) {
    const scope = params.scope === 'catalog' ? 'catalog' : 'mine';
    const rpsFilter = params.rpsFilter ?? 'all';
    const searchNorm = (params.search || '').trim().toLowerCase();
    const targetDosenId = params.dosenId ?? null;
    const isAdminEditor = Boolean(params.isAdminEditor);
    const canUserEditRpsRole = params.canUserEditRpsRole ?? true;

    let homebaseProdiId: number | null = null;
    if (targetDosenId) {
      const [dsn] = await db
        .select({ programStudiId: dosen.programStudiId })
        .from(dosen)
        .where(eq(dosen.id, targetDosenId))
        .limit(1);
      homebaseProdiId = dsn?.programStudiId ?? null;
    }

    // 1. Collect all teaching assignments for targetDosenId (both class lecturer & lab rombel instructor)
    const myKelasRoleMap = new Map<
      number,
      { hasPengajar: boolean; hasInstruktur: boolean; sksBebanMengajar: number | null }
    >();

    if (targetDosenId) {
      const [pengajarRows, instrukturRows] = await Promise.all([
        db
          .select({
            kelasKuliahId: dosenPengajarKelas.kelasKuliahId,
            sksBebanMengajar: dosenPengajarKelas.sksBebanMengajar,
          })
          .from(dosenPengajarKelas)
          .where(eq(dosenPengajarKelas.dosenId, targetDosenId)),
        db
          .select({
            kelasKuliahId: rombelPraktikum.kelasKuliahId,
          })
          .from(rombelPraktikum)
          .where(eq(rombelPraktikum.instrukturId, targetDosenId)),
      ]);

      for (const row of pengajarRows) {
        const prev = myKelasRoleMap.get(row.kelasKuliahId);
        myKelasRoleMap.set(row.kelasKuliahId, {
          hasPengajar: true,
          hasInstruktur: prev?.hasInstruktur ?? false,
          sksBebanMengajar: row.sksBebanMengajar ?? prev?.sksBebanMengajar ?? null,
        });
      }
      for (const row of instrukturRows) {
        const prev = myKelasRoleMap.get(row.kelasKuliahId);
        myKelasRoleMap.set(row.kelasKuliahId, {
          hasPengajar: prev?.hasPengajar ?? false,
          hasInstruktur: true,
          sksBebanMengajar: prev?.sksBebanMengajar ?? null,
        });
      }
    }

    const myKelasIds = Array.from(myKelasRoleMap.keys());

    // Fetch full class rows for my teaching portfolio (unfiltered, so KPI summary & facets reflect full portfolio)
    const myKelasRows =
      myKelasIds.length > 0
        ? await db
            .select({
              kelasId: kelasKuliah.id,
              namaKelas: kelasKuliah.namaKelas,
              periodeId: kelasKuliah.periodeId,
              mataKuliahId: kelasKuliah.mataKuliahId,
              mkKode: mataKuliah.kode,
              mkNama: mataKuliah.nama,
              mkSksTotal: mataKuliah.sksTotal,
              mkSksTatapMuka: mataKuliah.sksTatapMuka,
              mkSksPraktek: mataKuliah.sksPraktek,
              prodiId: programStudi.id,
              prodiKode: programStudi.kode,
              prodiNama: programStudi.nama,
              prodiJenjang: programStudi.jenjang,
              periodeNama: periodeAkademik.nama,
              periodeAktif: periodeAkademik.aktif,
            })
            .from(kelasKuliah)
            .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
            .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
            .leftJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
            .where(inArray(kelasKuliah.id, myKelasIds))
        : [];

    // 2. If scope === 'catalog', also gather campus-wide classes & standalone RPS records
    let catalogKelasRows = myKelasRows;
    let standaloneRpsRows: Array<{
      rpsId: number;
      mataKuliahId: number;
      periodeId: string;
      mkKode: string;
      mkNama: string;
      mkSksTotal: number;
      mkSksTatapMuka: number | null;
      mkSksPraktek: number | null;
      prodiId: number | null;
      prodiKode: string | null;
      prodiNama: string | null;
      prodiJenjang: string | null;
      periodeNama: string | null;
      periodeAktif: boolean | null;
    }> = [];

    if (scope === 'catalog') {
      const kelasConds: SQL<unknown>[] = [];
      const rpsConds: SQL<unknown>[] = [];
      if (params.periodeId) {
        kelasConds.push(eq(kelasKuliah.periodeId, params.periodeId));
        rpsConds.push(eq(rps.periodeId, params.periodeId));
      }
      if (params.programStudiId) {
        kelasConds.push(eq(mataKuliah.programStudiId, params.programStudiId));
        rpsConds.push(eq(mataKuliah.programStudiId, params.programStudiId));
      }

      const [allKelas, allRps] = await Promise.all([
        db
          .select({
            kelasId: kelasKuliah.id,
            namaKelas: kelasKuliah.namaKelas,
            periodeId: kelasKuliah.periodeId,
            mataKuliahId: kelasKuliah.mataKuliahId,
            mkKode: mataKuliah.kode,
            mkNama: mataKuliah.nama,
            mkSksTotal: mataKuliah.sksTotal,
            mkSksTatapMuka: mataKuliah.sksTatapMuka,
            mkSksPraktek: mataKuliah.sksPraktek,
            prodiId: programStudi.id,
            prodiKode: programStudi.kode,
            prodiNama: programStudi.nama,
            prodiJenjang: programStudi.jenjang,
            periodeNama: periodeAkademik.nama,
            periodeAktif: periodeAkademik.aktif,
          })
          .from(kelasKuliah)
          .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
          .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
          .leftJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
          .where(kelasConds.length > 0 ? and(...kelasConds) : undefined),
        db
          .select({
            rpsId: rps.id,
            mataKuliahId: rps.mataKuliahId,
            periodeId: rps.periodeId,
            mkKode: mataKuliah.kode,
            mkNama: mataKuliah.nama,
            mkSksTotal: mataKuliah.sksTotal,
            mkSksTatapMuka: mataKuliah.sksTatapMuka,
            mkSksPraktek: mataKuliah.sksPraktek,
            prodiId: programStudi.id,
            prodiKode: programStudi.kode,
            prodiNama: programStudi.nama,
            prodiJenjang: programStudi.jenjang,
            periodeNama: periodeAkademik.nama,
            periodeAktif: periodeAkademik.aktif,
          })
          .from(rps)
          .innerJoin(mataKuliah, eq(rps.mataKuliahId, mataKuliah.id))
          .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
          .leftJoin(periodeAkademik, eq(rps.periodeId, periodeAkademik.id))
          .where(rpsConds.length > 0 ? and(...rpsConds) : undefined),
      ]);

      catalogKelasRows = allKelas;
      standaloneRpsRows = allRps;
    }

    // 3. Collect all relevant mataKuliahIds, periodeIds, and kelasIds for batch enrichment (no N+1)
    const allMkIdsSet = new Set<number>();
    const allPeriodeIdsSet = new Set<string>();
    const allKelasIdsSet = new Set<number>();
    for (const r of myKelasRows) {
      allMkIdsSet.add(r.mataKuliahId);
      allPeriodeIdsSet.add(r.periodeId);
      allKelasIdsSet.add(r.kelasId);
    }
    for (const r of catalogKelasRows) {
      allMkIdsSet.add(r.mataKuliahId);
      allPeriodeIdsSet.add(r.periodeId);
      allKelasIdsSet.add(r.kelasId);
    }
    for (const r of standaloneRpsRows) {
      allMkIdsSet.add(r.mataKuliahId);
      allPeriodeIdsSet.add(r.periodeId);
    }

    const allMkIds = Array.from(allMkIdsSet);
    const allPeriodeIds = Array.from(allPeriodeIdsSet);
    const allKelasIds = Array.from(allKelasIdsSet);

    const [rpsList, evalRows, bapCountRows, pengampuRows] = await Promise.all([
      allMkIds.length > 0 && allPeriodeIds.length > 0
        ? db
            .select({
              id: rps.id,
              mataKuliahId: rps.mataKuliahId,
              periodeId: rps.periodeId,
              deskripsi: rps.deskripsi,
            })
            .from(rps)
            .where(and(inArray(rps.mataKuliahId, allMkIds), inArray(rps.periodeId, allPeriodeIds)))
        : Promise.resolve([]),
      allMkIds.length > 0
        ? db
            .select({
              mataKuliahId: rencanaEvaluasi.mataKuliahId,
              total: count(),
            })
            .from(rencanaEvaluasi)
            .where(inArray(rencanaEvaluasi.mataKuliahId, allMkIds))
            .groupBy(rencanaEvaluasi.mataKuliahId)
        : Promise.resolve([]),
      allKelasIds.length > 0
        ? db
            .select({
              kelasKuliahId: bap.kelasKuliahId,
              total: count(),
            })
            .from(bap)
            .where(inArray(bap.kelasKuliahId, allKelasIds))
            .groupBy(bap.kelasKuliahId)
        : Promise.resolve([]),
      allKelasIds.length > 0
        ? db
            .select({
              kelasKuliahId: dosenPengajarKelas.kelasKuliahId,
              dosenNama: dosen.nama,
            })
            .from(dosenPengajarKelas)
            .innerJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
            .where(inArray(dosenPengajarKelas.kelasKuliahId, allKelasIds))
        : Promise.resolve([]),
    ]);

    const rpsIds = rpsList.map((r) => r.id);
    const topikRows =
      rpsIds.length > 0
        ? await db
            .select({
              rpsId: rpsTopik.rpsId,
              pertemuanKe: rpsTopik.pertemuanKe,
              topik: rpsTopik.topik,
              subTopik: rpsTopik.subTopik,
            })
            .from(rpsTopik)
            .where(inArray(rpsTopik.rpsId, rpsIds))
            .orderBy(asc(rpsTopik.pertemuanKe), asc(rpsTopik.id))
        : [];

    // Build lookup maps
    const rpsByKey = new Map<string, { id: number; deskripsi: string | null }>();
    for (const r of rpsList) {
      rpsByKey.set(`${r.mataKuliahId}:${r.periodeId}`, { id: r.id, deskripsi: r.deskripsi });
    }

    const topiksByRpsId = new Map<number, Array<{ pertemuanKe: number; topik: string; subTopik: string | null }>>();
    for (const t of topikRows) {
      const arr = topiksByRpsId.get(t.rpsId) || [];
      arr.push({ pertemuanKe: t.pertemuanKe, topik: t.topik, subTopik: t.subTopik });
      topiksByRpsId.set(t.rpsId, arr);
    }

    const evalCountByMkId = new Map<number, number>();
    for (const ev of evalRows) {
      evalCountByMkId.set(ev.mataKuliahId, Number(ev.total));
    }

    const bapCountByKelasId = new Map<number, number>();
    for (const b of bapCountRows) {
      bapCountByKelasId.set(b.kelasKuliahId, Number(b.total));
    }

    const pengampuByKelasId = new Map<number, string[]>();
    for (const p of pengampuRows) {
      const list = pengampuByKelasId.get(p.kelasKuliahId) || [];
      if (!list.includes(p.dosenNama)) list.push(p.dosenNama);
      pengampuByKelasId.set(p.kelasKuliahId, list);
    }

    // 4. Compute my teaching portfolio summary & facets (from myKelasRows across all prodi/periode)
    const myCourseKeys = new Set<string>();
    const myProdiIds = new Set<number>();
    const myPeriodeIds = new Set<string>();
    const facetPeriodesMap = new Map<string, { id: string; nama: string; aktif: boolean }>();
    const facetProdisMap = new Map<number, { id: number; kode: string; nama: string; jenjang: string }>();

    for (const row of myKelasRows) {
      const key = `${row.mataKuliahId}:${row.periodeId}`;
      myCourseKeys.add(key);
      myPeriodeIds.add(row.periodeId);
      if (row.prodiId) {
        myProdiIds.add(row.prodiId);
        facetProdisMap.set(row.prodiId, {
          id: row.prodiId,
          kode: row.prodiKode || '',
          nama: row.prodiNama || '',
          jenjang: row.prodiJenjang || '',
        });
      }
      facetPeriodesMap.set(row.periodeId, {
        id: row.periodeId,
        nama: row.periodeNama || row.periodeId,
        aktif: Boolean(row.periodeAktif),
      });
    }

    let myRpsReadyCount = 0;
    for (const key of myCourseKeys) {
      const rpsInfo = rpsByKey.get(key);
      if (rpsInfo) {
        myRpsReadyCount++;
      }
    }

    // Also include catalog facets when scope === 'catalog'
    if (scope === 'catalog') {
      for (const row of catalogKelasRows) {
        facetPeriodesMap.set(row.periodeId, {
          id: row.periodeId,
          nama: row.periodeNama || row.periodeId,
          aktif: Boolean(row.periodeAktif),
        });
        if (row.prodiId) {
          facetProdisMap.set(row.prodiId, {
            id: row.prodiId,
            kode: row.prodiKode || '',
            nama: row.prodiNama || '',
            jenjang: row.prodiJenjang || '',
          });
        }
      }
      for (const row of standaloneRpsRows) {
        facetPeriodesMap.set(row.periodeId, {
          id: row.periodeId,
          nama: row.periodeNama || row.periodeId,
          aktif: Boolean(row.periodeAktif),
        });
        if (row.prodiId) {
          facetProdisMap.set(row.prodiId, {
            id: row.prodiId,
            kode: row.prodiKode || '',
            nama: row.prodiNama || '',
            jenjang: row.prodiJenjang || '',
          });
        }
      }
    }

    // 5. Group candidate items by `${mataKuliahId}:${periodeId}`
    interface AggregatedItem {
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
      pengampuSet: Set<string>;
      kelasList: Array<{
        kelasKuliahId: number;
        namaKelas: string;
        peran: TeachingPeran;
        sksBebanMengajar: number | null;
        bapCount: number;
      }>;
    }

    const groupedMap = new Map<string, AggregatedItem>();
    const sourceKelasRows = scope === 'catalog' ? catalogKelasRows : myKelasRows;

    for (const row of sourceKelasRows) {
      if (params.periodeId && row.periodeId !== params.periodeId) continue;
      if (params.programStudiId && row.prodiId !== params.programStudiId) continue;

      const key = `${row.mataKuliahId}:${row.periodeId}`;
      const myRole = myKelasRoleMap.get(row.kelasId);
      const isMyClass = Boolean(myRole);

      if (scope === 'mine' && !isMyClass) continue;

      let group = groupedMap.get(key);
      if (!group) {
        const isTeachingMkPeriode = myCourseKeys.has(key);
        group = {
          key,
          mataKuliahId: row.mataKuliahId,
          periodeId: row.periodeId,
          isTeaching: isTeachingMkPeriode,
          canEditRps: canUserEditRpsRole && (isAdminEditor || isTeachingMkPeriode),
          isCrossProdi: homebaseProdiId !== null && row.prodiId !== null ? row.prodiId !== homebaseProdiId : false,
          mataKuliah: {
            id: row.mataKuliahId,
            kode: row.mkKode,
            nama: row.mkNama,
            sksTotal: row.mkSksTotal,
            sksTatapMuka: row.mkSksTatapMuka ?? null,
            sksPraktek: row.mkSksPraktek ?? null,
          },
          programStudi: row.prodiId
            ? {
                id: row.prodiId,
                kode: row.prodiKode || '',
                nama: row.prodiNama || '',
                jenjang: row.prodiJenjang || '',
              }
            : null,
          periode: {
            id: row.periodeId,
            nama: row.periodeNama || row.periodeId,
            aktif: Boolean(row.periodeAktif),
          },
          pengampuSet: new Set<string>(),
          kelasList: [],
        };
        groupedMap.set(key, group);
      }

      for (const dName of pengampuByKelasId.get(row.kelasId) || []) {
        group.pengampuSet.add(dName);
      }

      let peran: TeachingPeran = 'referensi';
      if (myRole) {
        if (myRole.hasPengajar && myRole.hasInstruktur) peran = 'pengajar_dan_instruktur';
        else if (myRole.hasPengajar) peran = 'pengajar';
        else peran = 'instruktur_praktikum';
      }

      if (scope === 'mine' || isMyClass || group.kelasList.length < 6) {
        if (!group.kelasList.some((kl) => kl.kelasKuliahId === row.kelasId)) {
          group.kelasList.push({
            kelasKuliahId: row.kelasId,
            namaKelas: row.namaKelas,
            peran,
            sksBebanMengajar: myRole?.sksBebanMengajar ?? null,
            bapCount: bapCountByKelasId.get(row.kelasId) ?? 0,
          });
        }
      }
    }

    if (scope === 'catalog') {
      for (const row of standaloneRpsRows) {
        if (params.periodeId && row.periodeId !== params.periodeId) continue;
        if (params.programStudiId && row.prodiId !== params.programStudiId) continue;

        const key = `${row.mataKuliahId}:${row.periodeId}`;
        if (!groupedMap.has(key)) {
          const isTeachingMkPeriode = myCourseKeys.has(key);
          groupedMap.set(key, {
            key,
            mataKuliahId: row.mataKuliahId,
            periodeId: row.periodeId,
            isTeaching: isTeachingMkPeriode,
            canEditRps: isAdminEditor || isTeachingMkPeriode,
            isCrossProdi: homebaseProdiId !== null && row.prodiId !== null ? row.prodiId !== homebaseProdiId : false,
            mataKuliah: {
              id: row.mataKuliahId,
              kode: row.mkKode,
              nama: row.mkNama,
              sksTotal: row.mkSksTotal,
              sksTatapMuka: row.mkSksTatapMuka ?? null,
              sksPraktek: row.mkSksPraktek ?? null,
            },
            programStudi: row.prodiId
              ? {
                  id: row.prodiId,
                  kode: row.prodiKode || '',
                  nama: row.prodiNama || '',
                  jenjang: row.prodiJenjang || '',
                }
              : null,
            periode: {
              id: row.periodeId,
              nama: row.periodeNama || row.periodeId,
              aktif: Boolean(row.periodeAktif),
            },
            pengampuSet: new Set<string>(),
            kelasList: [],
          });
        }
      }
    }

    // 6. Finalize items with RPS summary, apply rpsFilter & search (including RPS topics)
    const items = [];
    for (const group of groupedMap.values()) {
      const rpsInfo = rpsByKey.get(group.key) ?? null;
      const rpsTopiks = rpsInfo ? topiksByRpsId.get(rpsInfo.id) || [] : [];
      const hasRps = Boolean(rpsInfo);

      if (rpsFilter === 'ready' && !hasRps) continue;
      if (rpsFilter === 'empty' && hasRps) continue;

      const pengampuNames = Array.from(group.pengampuSet);

      if (searchNorm) {
        const matchHeader =
          group.mataKuliah.kode.toLowerCase().includes(searchNorm) ||
          group.mataKuliah.nama.toLowerCase().includes(searchNorm) ||
          (group.programStudi?.nama.toLowerCase().includes(searchNorm) ?? false) ||
          (group.programStudi?.kode.toLowerCase().includes(searchNorm) ?? false) ||
          (rpsInfo?.deskripsi?.toLowerCase().includes(searchNorm) ?? false) ||
          pengampuNames.some((n) => n.toLowerCase().includes(searchNorm));

        const matchTopik = rpsTopiks.some(
          (t) =>
            t.topik.toLowerCase().includes(searchNorm) ||
            (t.subTopik ? t.subTopik.toLowerCase().includes(searchNorm) : false),
        );

        if (!matchHeader && !matchTopik) continue;
      }

      group.kelasList.sort((a, b) => a.namaKelas.localeCompare(b.namaKelas, 'id'));

      items.push({
        key: group.key,
        mataKuliahId: group.mataKuliahId,
        periodeId: group.periodeId,
        isTeaching: group.isTeaching,
        canEditRps: group.canEditRps,
        isCrossProdi: group.isCrossProdi,
        mataKuliah: group.mataKuliah,
        programStudi: group.programStudi,
        periode: group.periode,
        pengampuNames,
        kelasList: group.kelasList,
        rpsSummary: {
          rpsId: rpsInfo?.id ?? null,
          deskripsi: rpsInfo?.deskripsi ?? null,
          topikCount: rpsTopiks.length,
          evaluasiCount: evalCountByMkId.get(group.mataKuliahId) ?? 0,
          previewTopik: rpsTopiks.slice(0, 3).map((t) => `#${t.pertemuanKe} ${t.topik}`),
        },
      });
    }

    items.sort((a, b) => {
      const periodeCmp = b.periodeId.localeCompare(a.periodeId);
      if (periodeCmp !== 0) return periodeCmp;
      if (a.isTeaching !== b.isTeaching) return a.isTeaching ? -1 : 1;
      return a.mataKuliah.nama.localeCompare(b.mataKuliah.nama, 'id');
    });

    const periodesFacet = Array.from(facetPeriodesMap.values()).sort((a, b) => b.id.localeCompare(a.id));
    const prodisFacet = Array.from(facetProdisMap.values()).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    return {
      summary: {
        totalMyCourses: myCourseKeys.size,
        uniqueProdiCount: myProdiIds.size,
        uniquePeriodeCount: myPeriodeIds.size,
        myRpsReadyCount,
      },
      facets: {
        periodes: periodesFacet,
        prodis: prodisFacet,
      },
      items,
    };
  }
}
