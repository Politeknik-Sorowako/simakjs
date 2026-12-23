import { and, desc, eq, ilike, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import {
  angkatanKurikulum,
  auditLogs,
  capaianCpmk,
  cpmk,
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
  programStudi,
  subCpmk,
  subKomponenNilai,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import {
  computeAverage,
  formatHalfUp,
  formatRationalHalfUp,
  roundHalfUp,
  subRational,
  toRational,
} from '../utils/decimal-math';
import {
  buildFinalScore,
  computeKomponenScore,
  type KomponenDef,
  type KonversiRule,
  resolveAggregationMode,
  resolveGradeFromRules,
  type SubKomponenDef,
} from '../utils/grade-calc';
import type { UserPayload } from '../utils/types';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';

const CHUNK_SIZE = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  notifiedUserIds: number[];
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

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function formatSignedDiff(nilaiBaru: number | string, nilaiLama: number | string): string {
  const diff = subRational(toRational(nilaiBaru), toRational(nilaiLama));
  const formatted = formatRationalHalfUp(diff, 2);
  if (diff.num > 0n && formatted !== '0.00') {
    return `+${formatted}`;
  }
  return formatted;
}

function legacyRound2(value: number): number {
  return Number.parseFloat(value.toFixed(2));
}

export function computeLegacyFloatKomponenScore(
  subGrades: ReadonlyMap<number, number | string>,
  subDefs: SubKomponenDef[],
  mode: string | null | undefined,
): { score: number | null; complete: boolean } {
  if (subDefs.length === 0) return { score: null, complete: false };
  if (resolveAggregationMode(mode) === 'TERTINGGI') {
    let highest: number | null = null;
    for (const def of subDefs) {
      const raw = subGrades.get(def.id);
      if (raw === undefined) continue;
      const num = Number.parseFloat(String(raw));
      if (highest === null || num > highest) highest = num;
    }
    if (highest === null) return { score: null, complete: false };
    return { score: legacyRound2(highest), complete: true };
  }

  let total = 0;
  let weight = 0;
  let missing = 0;
  for (const def of subDefs) {
    const raw = subGrades.get(def.id);
    if (raw === undefined) {
      if (def.bobot > 0) missing += 1;
      continue;
    }
    total += Number.parseFloat(String(raw)) * (def.bobot / 100);
    weight += def.bobot;
  }
  if (weight === 0) return { score: null, complete: false };
  return { score: legacyRound2(total), complete: missing === 0 && weight === 100 };
}

export function computeLegacyFloatFinalScore(
  components: KomponenDef[],
  subDefsByKomponen: Map<number, SubKomponenDef[]>,
  directGrades: ReadonlyMap<number, number | string>,
  subGrades: ReadonlyMap<number, number | string>,
): number {
  let finalScore = 0;
  for (const comp of components) {
    const subs = subDefsByKomponen.get(comp.id) ?? [];
    const direct = directGrades.get(comp.id);
    let score: number | null = null;
    let complete = false;

    if (direct !== undefined) {
      score = Number.parseFloat(String(direct));
      complete = true;
    } else if (subs.length > 0) {
      const subResult = computeLegacyFloatKomponenScore(subGrades, subs, comp.metodeAgregasi);
      score = subResult.score;
      complete = subResult.complete;
    }

    if (!complete || score === null) continue;
    finalScore += score * (comp.bobot / 100);
  }
  return legacyRound2(finalScore);
}

interface LoadedClassGradeContext {
  compByKelas: Map<number, KomponenDef[]>;
  subDefsByKomponen: Map<number, SubKomponenDef[]>;
  directByKrs: Map<number, Map<number, string>>;
  subByKrs: Map<number, Map<number, string>>;
  dosenByKelas: Map<number, Array<{ name: string; email: string | null }>>;
  activeRules: KonversiRule[];
}

async function loadClassGradeContext(classIds: number[], krsIds: number[]): Promise<LoadedClassGradeContext> {
  const activeRules = (await db
    .select()
    .from(konversiNilai)
    .where(isNull(konversiNilai.programStudiId))) as KonversiRule[];

  const compByKelas = new Map<number, KomponenDef[]>();
  const allCompIds: number[] = [];
  for (const chunk of chunkArray(classIds, CHUNK_SIZE)) {
    const comps = await db
      .select({
        id: komponenNilai.id,
        kelasKuliahId: komponenNilai.kelasKuliahId,
        bobot: komponenNilai.bobot,
        metodeAgregasi: komponenNilai.metodeAgregasi,
      })
      .from(komponenNilai)
      .where(inArray(komponenNilai.kelasKuliahId, chunk));
    for (const c of comps) {
      const list = compByKelas.get(c.kelasKuliahId) ?? [];
      list.push({ id: c.id, bobot: c.bobot, metodeAgregasi: c.metodeAgregasi });
      compByKelas.set(c.kelasKuliahId, list);
      allCompIds.push(c.id);
    }
  }

  const subDefsByKomponen = new Map<number, SubKomponenDef[]>();
  for (const chunk of chunkArray(allCompIds, CHUNK_SIZE)) {
    const subs = await db
      .select({
        id: subKomponenNilai.id,
        komponenNilaiId: subKomponenNilai.komponenNilaiId,
        bobot: subKomponenNilai.bobot,
      })
      .from(subKomponenNilai)
      .where(inArray(subKomponenNilai.komponenNilaiId, chunk));
    for (const s of subs) {
      const list = subDefsByKomponen.get(s.komponenNilaiId) ?? [];
      list.push({ id: s.id, bobot: s.bobot });
      subDefsByKomponen.set(s.komponenNilaiId, list);
    }
  }

  const directByKrs = new Map<number, Map<number, string>>();
  for (const chunk of chunkArray(krsIds, CHUNK_SIZE)) {
    const directRows = await db
      .select({
        krsId: nilaiKomponenMahasiswa.krsId,
        komponenNilaiId: nilaiKomponenMahasiswa.komponenNilaiId,
        nilai: nilaiKomponenMahasiswa.nilai,
      })
      .from(nilaiKomponenMahasiswa)
      .where(inArray(nilaiKomponenMahasiswa.krsId, chunk));
    for (const g of directRows) {
      const map = directByKrs.get(g.krsId) ?? new Map<number, string>();
      map.set(g.komponenNilaiId, g.nilai);
      directByKrs.set(g.krsId, map);
    }
  }

  const subByKrs = new Map<number, Map<number, string>>();
  for (const chunk of chunkArray(krsIds, CHUNK_SIZE)) {
    const subRows = await db
      .select({
        krsId: nilaiSubKomponenMahasiswa.krsId,
        subKomponenNilaiId: nilaiSubKomponenMahasiswa.subKomponenNilaiId,
        nilai: nilaiSubKomponenMahasiswa.nilai,
      })
      .from(nilaiSubKomponenMahasiswa)
      .where(inArray(nilaiSubKomponenMahasiswa.krsId, chunk));
    for (const g of subRows) {
      const map = subByKrs.get(g.krsId) ?? new Map<number, string>();
      map.set(g.subKomponenNilaiId, g.nilai);
      subByKrs.set(g.krsId, map);
    }
  }

  const dosenByKelas = new Map<number, Array<{ name: string; email: string | null }>>();
  for (const chunk of chunkArray(classIds, CHUNK_SIZE)) {
    const dosenRows = await db
      .select({
        kelasKuliahId: dosenPengajarKelas.kelasKuliahId,
        nama: dosen.nama,
        email: dosen.email,
      })
      .from(dosenPengajarKelas)
      .innerJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
      .where(inArray(dosenPengajarKelas.kelasKuliahId, chunk));
    for (const d of dosenRows) {
      const list = dosenByKelas.get(d.kelasKuliahId) ?? [];
      if (!list.some((existing) => existing.name === d.nama && existing.email === d.email)) {
        list.push({ name: d.nama, email: d.email });
      }
      dosenByKelas.set(d.kelasKuliahId, list);
    }
  }

  return { compByKelas, subDefsByKomponen, directByKrs, subByKrs, dosenByKelas, activeRules };
}

function emptyPreview(): RecalcPreviewResponse {
  return {
    summary: {
      totalAudited: 0,
      totalDiff: 0,
      precisionFloatCount: 0,
      overrideCount: 0,
      hurufChangedCount: 0,
      lockedCount: 0,
      unlockedCount: 0,
    },
    items: [],
  };
}

function isRecalcChangeRecord(value: unknown): value is RecalcChangeRecord {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.krsId === 'number' &&
    typeof v.nim === 'string' &&
    typeof v.namaMahasiswa === 'string' &&
    typeof v.nilaiLama === 'string' &&
    typeof v.nilaiBaru === 'string' &&
    typeof v.selisih === 'string' &&
    typeof v.hurufLama === 'string' &&
    typeof v.hurufBaru === 'string' &&
    typeof v.berubahHuruf === 'boolean'
  );
}

async function resyncCapaianCpmkForUpdatedStudents(
  tx: DbTx,
  kelasKuliahId: number,
  mataKuliahId: number,
  updatedStudents: Array<{ krsId: number; mahasiswaId: number }>,
  comps: KomponenDef[],
  subDefsByKomponen: Map<number, SubKomponenDef[]>,
  directByKrs: Map<number, Map<number, string>>,
  subByKrs: Map<number, Map<number, string>>,
): Promise<void> {
  if (updatedStudents.length === 0) return;

  const cpmkInMk = await tx.query.cpmk.findMany({
    where: eq(cpmk.mataKuliahId, mataKuliahId),
  });
  if (cpmkInMk.length === 0) return;

  const komponenWithSubCpmk = await tx.query.komponenNilai.findMany({
    where: eq(komponenNilai.kelasKuliahId, kelasKuliahId),
  });
  const subCpmkIds = komponenWithSubCpmk.map((k) => k.subCpmkId).filter((id): id is number => id !== null);
  if (subCpmkIds.length === 0) return;

  const subCpmkList = await tx.query.subCpmk.findMany({
    where: inArray(subCpmk.id, subCpmkIds),
  });
  const subCpmkMap = new Map<number, number>();
  for (const sc of subCpmkList) {
    subCpmkMap.set(sc.id, sc.cpmkId);
  }

  const mhsIds = [...new Set(updatedStudents.map((s) => s.mahasiswaId))];
  await tx
    .delete(capaianCpmk)
    .where(and(eq(capaianCpmk.kelasKuliahId, kelasKuliahId), inArray(capaianCpmk.mahasiswaId, mhsIds)));

  const mhsRows = await tx.query.mahasiswa.findMany({
    where: inArray(mahasiswa.id, mhsIds),
  });
  const kurikulumPerMhs = new Map<number, number | null>();
  for (const mhs of mhsRows) {
    if (!mhs.angkatan || !mhs.programStudiId) {
      kurikulumPerMhs.set(mhs.id, null);
      continue;
    }
    const angkatanKur = await tx.query.angkatanKurikulum.findFirst({
      where: and(
        eq(angkatanKurikulum.angkatan, mhs.angkatan),
        eq(angkatanKurikulum.programStudiId, mhs.programStudiId),
      ),
    });
    kurikulumPerMhs.set(mhs.id, angkatanKur?.kurikulumId ?? null);
  }

  for (const student of updatedStudents) {
    const directGrades = directByKrs.get(student.krsId) ?? new Map<number, string>();
    const subGrades = subByKrs.get(student.krsId) ?? new Map<number, string>();
    const l1Map = new Map<number, number>();

    for (const comp of comps) {
      const subs = subDefsByKomponen.get(comp.id) ?? [];
      const rawDirect = directGrades.get(comp.id);
      let l1: number | undefined = rawDirect !== undefined ? roundHalfUp(rawDirect, 2) : undefined;
      if (l1 === undefined && subs.length > 0) {
        const subResult = computeKomponenScore(subGrades, subs, resolveAggregationMode(comp.metodeAgregasi));
        if (subResult.complete && subResult.score !== null) {
          l1 = subResult.score;
        }
      }
      if (l1 !== undefined) l1Map.set(comp.id, l1);
    }

    const kurikulumId = kurikulumPerMhs.get(student.mahasiswaId) ?? null;
    for (const cpmkItem of cpmkInMk) {
      const relevantKomponen = komponenWithSubCpmk.filter(
        (k) => k.subCpmkId && subCpmkMap.get(k.subCpmkId) === cpmkItem.id,
      );
      if (relevantKomponen.length === 0) continue;

      const scores: number[] = [];
      for (const komp of relevantKomponen) {
        const score = l1Map.get(komp.id);
        if (score !== undefined) scores.push(score);
      }
      if (scores.length === 0) continue;

      const nilaiCpmk = computeAverage(scores, 2);
      await tx.insert(capaianCpmk).values({
        mahasiswaId: student.mahasiswaId,
        cpmkId: cpmkItem.id,
        kelasKuliahId,
        kurikulumId,
        nilai: nilaiCpmk.toString(),
      });
    }
  }
}

export class GradeRecalcService {
  static async previewPrecisionRecalc(params: {
    periodeId?: string;
    prodiIds?: number[] | null;
    kelasKuliahId?: number;
  }): Promise<RecalcPreviewResponse> {
    if (params.prodiIds !== null && params.prodiIds !== undefined && params.prodiIds.length === 0) {
      return emptyPreview();
    }

    const conditions = [isNotNull(krs.nilaiAngka)];
    if (params.kelasKuliahId) {
      conditions.push(eq(krs.kelasKuliahId, params.kelasKuliahId));
    } else if (params.periodeId) {
      conditions.push(eq(kelasKuliah.periodeId, params.periodeId));
    } else {
      throw new Error('Parameter periodeId atau kelasKuliahId wajib diisi.');
    }

    if (params.prodiIds && params.prodiIds.length > 0) {
      conditions.push(inArray(mataKuliah.programStudiId, params.prodiIds));
    }

    const krsRows = await db
      .select({
        krsId: krs.id,
        kelasKuliahId: krs.kelasKuliahId,
        periodeId: kelasKuliah.periodeId,
        programStudiId: programStudi.id,
        prodiKode: programStudi.kode,
        prodiNama: programStudi.nama,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        namaKelas: kelasKuliah.namaKelas,
        isLocked: kelasKuliah.isLocked,
        nim: mahasiswa.nim,
        namaMahasiswa: mahasiswa.nama,
        nilaiAngka: krs.nilaiAngka,
        nilaiHuruf: krs.nilaiHuruf,
      })
      .from(krs)
      .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
      .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
      .where(and(...conditions));

    if (krsRows.length === 0) {
      return emptyPreview();
    }

    const classIds = [...new Set(krsRows.map((r) => r.kelasKuliahId))];
    const krsIds = krsRows.map((r) => r.krsId);
    const ctx = await loadClassGradeContext(classIds, krsIds);

    let totalAudited = 0;
    let precisionFloatCount = 0;
    let overrideCount = 0;
    let hurufChangedCount = 0;
    let lockedCount = 0;
    let unlockedCount = 0;
    const items: RecalcPreviewItem[] = [];

    for (const row of krsRows) {
      if (row.nilaiAngka === null) continue;
      const comps = ctx.compByKelas.get(row.kelasKuliahId) ?? [];
      if (comps.length === 0) continue;

      const directGrades = ctx.directByKrs.get(row.krsId) ?? new Map<number, string>();
      const subGrades = ctx.subByKrs.get(row.krsId) ?? new Map<number, string>();
      const calc = buildFinalScore(comps, ctx.subDefsByKomponen, directGrades, subGrades);

      if (!calc.isComplete || calc.registeredWeight !== 100) continue;
      totalAudited++;

      const storedAngka = roundHalfUp(row.nilaiAngka, 2);
      const legacyAngka = computeLegacyFloatFinalScore(comps, ctx.subDefsByKomponen, directGrades, subGrades);
      const newConversion = resolveGradeFromRules(ctx.activeRules, calc.finalScore);
      const hurufLama = (row.nilaiHuruf ?? '').trim();
      const berubahHuruf = hurufLama !== '' && hurufLama !== newConversion.huruf;

      if (calc.finalScore !== storedAngka || berubahHuruf) {
        const kategori: RecalcDiffCategory =
          storedAngka === legacyAngka && legacyAngka !== calc.finalScore ? 'PRESISI_FLOAT' : 'NON_PRESISI_OVERRIDE';

        if (kategori === 'PRESISI_FLOAT') {
          precisionFloatCount++;
          if (berubahHuruf) hurufChangedCount++;
          if (row.isLocked) lockedCount++;
          else unlockedCount++;
        } else {
          overrideCount++;
        }

        const dosenList = ctx.dosenByKelas.get(row.kelasKuliahId) ?? [];
        items.push({
          krsId: row.krsId,
          kelasKuliahId: row.kelasKuliahId,
          periodeId: row.periodeId,
          programStudiId: row.programStudiId,
          prodiKode: row.prodiKode,
          prodiNama: row.prodiNama,
          kodeMk: row.kodeMk,
          namaMk: row.namaMk,
          namaKelas: row.namaKelas,
          isLocked: row.isLocked,
          dosenPengampu: dosenList.map((d) => d.name),
          nim: row.nim,
          namaMahasiswa: row.namaMahasiswa,
          nilaiLama: formatHalfUp(storedAngka, 2),
          nilaiBaru: formatHalfUp(calc.finalScore, 2),
          selisih: formatSignedDiff(calc.finalScore, storedAngka),
          hurufLama: hurufLama || '-',
          hurufBaru: newConversion.huruf,
          berubahHuruf,
          indeksBaru: formatHalfUp(newConversion.indeks, 2),
          kategori,
        });
      }
    }

    items.sort(
      (a, b) =>
        a.prodiKode.localeCompare(b.prodiKode) ||
        a.kodeMk.localeCompare(b.kodeMk) ||
        a.namaKelas.localeCompare(b.namaKelas) ||
        a.nim.localeCompare(b.nim),
    );

    return {
      summary: {
        totalAudited,
        totalDiff: items.length,
        precisionFloatCount,
        overrideCount,
        hurufChangedCount,
        lockedCount,
        unlockedCount,
      },
      items,
    };
  }

  static async applyPrecisionRecalc(params: {
    krsIds: number[];
    allowLocked: boolean;
    reason: string;
    notifyDosen: boolean;
    actor: UserPayload;
    allowedProdiIds?: number[] | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }): Promise<RecalcApplyResponse> {
    const uniqueKrsIds = [...new Set(params.krsIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (uniqueKrsIds.length === 0) {
      throw new Error('Pilih minimal satu baris mahasiswa untuk dihitung ulang.');
    }

    const reasonTrimmed = params.reason.trim();
    const rows = [];
    for (const chunk of chunkArray(uniqueKrsIds, CHUNK_SIZE)) {
      const part = await db
        .select({
          krsId: krs.id,
          mahasiswaId: krs.mahasiswaId,
          kelasKuliahId: krs.kelasKuliahId,
          periodeId: kelasKuliah.periodeId,
          mataKuliahId: kelasKuliah.mataKuliahId,
          programStudiId: mataKuliah.programStudiId,
          kodeMk: mataKuliah.kode,
          namaMk: mataKuliah.nama,
          namaKelas: kelasKuliah.namaKelas,
          isLocked: kelasKuliah.isLocked,
          nim: mahasiswa.nim,
          namaMahasiswa: mahasiswa.nama,
          nilaiAngka: krs.nilaiAngka,
          nilaiHuruf: krs.nilaiHuruf,
        })
        .from(krs)
        .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
        .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
        .where(inArray(krs.id, chunk));
      rows.push(...part);
    }

    if (rows.length === 0) {
      throw new Error('Data KRS tidak ditemukan.');
    }

    if (params.allowedProdiIds !== null && params.allowedProdiIds !== undefined) {
      const allowedSet = new Set(params.allowedProdiIds);
      const unauthorized = rows.some((r) => !allowedSet.has(r.programStudiId));
      if (unauthorized) {
        throw new Error('Akses ditolak: terdapat kelas di luar cakupan program studi Anda.');
      }
    }

    const hasLocked = rows.some((r) => r.isLocked);
    if (hasLocked) {
      if (!params.allowLocked) {
        throw new Error('Terdapat kelas terkunci (FINAL). Aktifkan opsi sertakan kelas terkunci untuk melanjutkan.');
      }
      if (reasonTrimmed.length < 5) {
        throw new Error('Alasan koreksi wajib diisi (minimal 5 karakter) untuk kelas yang sudah terkunci.');
      }
    }

    const classIds = [...new Set(rows.map((r) => r.kelasKuliahId))];
    const loadedKrsIds = rows.map((r) => r.krsId);
    const ctx = await loadClassGradeContext(classIds, loadedKrsIds);

    interface VerifiedUpdate {
      krsId: number;
      mahasiswaId: number;
      nilaiBaruNum: number;
      hurufBaru: string;
      indeksBaruNum: number;
      change: RecalcChangeRecord;
    }

    const updatesByKelas = new Map<
      number,
      {
        meta: {
          kelasKuliahId: number;
          mataKuliahId: number;
          periodeId: string;
          kodeMk: string;
          namaMk: string;
          namaKelas: string;
          isLocked: boolean;
        };
        updates: VerifiedUpdate[];
      }
    >();

    let skippedCount = 0;

    for (const row of rows) {
      if (row.nilaiAngka === null) {
        skippedCount++;
        continue;
      }
      const comps = ctx.compByKelas.get(row.kelasKuliahId) ?? [];
      if (comps.length === 0) {
        skippedCount++;
        continue;
      }

      const directGrades = ctx.directByKrs.get(row.krsId) ?? new Map<number, string>();
      const subGrades = ctx.subByKrs.get(row.krsId) ?? new Map<number, string>();
      const calc = buildFinalScore(comps, ctx.subDefsByKomponen, directGrades, subGrades);

      if (!calc.isComplete || calc.registeredWeight !== 100) {
        skippedCount++;
        continue;
      }

      const storedAngka = roundHalfUp(row.nilaiAngka, 2);
      const legacyAngka = computeLegacyFloatFinalScore(comps, ctx.subDefsByKomponen, directGrades, subGrades);
      const isPrecisionFloat = storedAngka === legacyAngka && legacyAngka !== calc.finalScore;

      // Hanya terapkan baris yang terverifikasi PRESISI_FLOAT (lindungi override M1 & baris yang sudah sama)
      if (!isPrecisionFloat) {
        skippedCount++;
        continue;
      }

      const conversion = resolveGradeFromRules(ctx.activeRules, calc.finalScore);
      const hurufLama = (row.nilaiHuruf ?? '').trim();
      const berubahHuruf = hurufLama !== '' && hurufLama !== conversion.huruf;

      const entry = updatesByKelas.get(row.kelasKuliahId) ?? {
        meta: {
          kelasKuliahId: row.kelasKuliahId,
          mataKuliahId: row.mataKuliahId,
          periodeId: row.periodeId,
          kodeMk: row.kodeMk,
          namaMk: row.namaMk,
          namaKelas: row.namaKelas,
          isLocked: row.isLocked,
        },
        updates: [],
      };
      entry.updates.push({
        krsId: row.krsId,
        mahasiswaId: row.mahasiswaId,
        nilaiBaruNum: calc.finalScore,
        hurufBaru: conversion.huruf,
        indeksBaruNum: conversion.indeks,
        change: {
          krsId: row.krsId,
          nim: row.nim,
          namaMahasiswa: row.namaMahasiswa,
          nilaiLama: formatHalfUp(storedAngka, 2),
          nilaiBaru: formatHalfUp(calc.finalScore, 2),
          selisih: formatSignedDiff(calc.finalScore, storedAngka),
          hurufLama: hurufLama || '-',
          hurufBaru: conversion.huruf,
          berubahHuruf,
        },
      });
      updatesByKelas.set(row.kelasKuliahId, entry);
    }

    const batchId = crypto.randomUUID();
    const effectiveReason = reasonTrimmed || 'Penyesuaian presisi pembulatan Round Half Up';
    const actorLabel = params.actor.nama?.trim() || params.actor.email;
    let totalUpdated = 0;
    let totalHurufChanged = 0;
    const notifiedUserIdsTotal = new Set<number>();
    const logs: RecalcApplyLogSummary[] = [];

    for (const [kelasKuliahId, group] of updatesByKelas) {
      const comps = ctx.compByKelas.get(kelasKuliahId) ?? [];

      await db.transaction(async (tx) => {
        for (const u of group.updates) {
          await tx
            .update(krs)
            .set({
              nilaiAngka: formatHalfUp(u.nilaiBaruNum, 2),
              nilaiHuruf: u.hurufBaru,
              nilaiIndeks: formatHalfUp(u.indeksBaruNum, 2),
              updatedAt: new Date(),
            })
            .where(eq(krs.id, u.krsId));
        }

        if (group.meta.isLocked) {
          await resyncCapaianCpmkForUpdatedStudents(
            tx,
            kelasKuliahId,
            group.meta.mataKuliahId,
            group.updates.map((u) => ({ krsId: u.krsId, mahasiswaId: u.mahasiswaId })),
            comps,
            ctx.subDefsByKomponen,
            ctx.directByKrs,
            ctx.subByKrs,
          );
        }
      });

      const changes = group.updates.map((u) => u.change);
      const hurufChangedCount = changes.filter((c) => c.berubahHuruf).length;
      totalUpdated += changes.length;
      totalHurufChanged += hurufChangedCount;

      const auditEntry = await AuditService.log({
        userId: params.actor.id,
        userName: actorLabel,
        userRole: params.actor.role,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        actionType: 'RECALC_PRECISION',
        module: 'nilai',
        tableName: 'krs',
        entityId: String(kelasKuliahId),
        entityName: `${group.meta.kodeMk} - ${group.meta.namaKelas} (${group.meta.periodeId})`,
        description: `Hitung ulang presisi nilai (${changes.length} mahasiswa, ${hurufChangedCount} berubah huruf)`,
        detail: effectiveReason,
        metadata: {
          batchId,
          kelasKuliahId,
          periodeId: group.meta.periodeId,
          kodeMk: group.meta.kodeMk,
          namaMk: group.meta.namaMk,
          namaKelas: group.meta.namaKelas,
          isLocked: group.meta.isLocked,
          allowLocked: params.allowLocked,
          reason: effectiveReason,
          totalUpdated: changes.length,
          hurufChangedCount,
          changes,
        },
      });

      logs.push({
        kelasKuliahId,
        auditLogId: auditEntry?.id ?? null,
        updatedCount: changes.length,
        hurufChangedCount,
      });

      if (params.notifyDosen && auditEntry) {
        const dosenEmails = (ctx.dosenByKelas.get(kelasKuliahId) ?? [])
          .map((d) => d.email?.trim())
          .filter((email): email is string => Boolean(email));
        if (dosenEmails.length > 0) {
          const userRows = await db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.isActive, true), or(...dosenEmails.map((email) => ilike(users.email, email)))));
          const targetIds = userRows.map((u) => u.id).filter((id) => id !== params.actor.id);
          if (targetIds.length > 0) {
            await NotificationService.notify(targetIds, {
              title: `Nilai ${group.meta.kodeMk} (${group.meta.namaKelas}) Dihitung Ulang`,
              message: `${actorLabel} menerapkan hitung ulang presisi Round Half Up pada ${changes.length} mahasiswa${
                hurufChangedCount > 0 ? ` (${hurufChangedCount} berubah huruf mutu)` : ''
              }. Alasan: "${effectiveReason}". Klik untuk meninjau perubahan.`,
              link: `/input-nilai?kelasId=${kelasKuliahId}&recalcLogId=${auditEntry.id}`,
            });
            for (const uid of targetIds) notifiedUserIdsTotal.add(uid);
          }
        }
      }
    }

    return {
      batchId,
      updatedCount: totalUpdated,
      kelasCount: updatesByKelas.size,
      hurufChangedCount: totalHurufChanged,
      skippedCount,
      notifiedDosenCount: notifiedUserIdsTotal.size,
      notifiedUserIds: [...notifiedUserIdsTotal],
      logs,
    };
  }

  static async getLatestRecalcHistoryForKelas(
    kelasKuliahId: number,
    currentUserId: number,
  ): Promise<KelasRecalcHistoryResponse> {
    const [latest] = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.module, 'nilai'),
          eq(auditLogs.actionType, 'RECALC_PRECISION'),
          eq(auditLogs.entityId, String(kelasKuliahId)),
        ),
      )
      .orderBy(desc(auditLogs.timestamp))
      .limit(1);

    if (!latest) {
      return { latest: null };
    }

    const ackRows = await db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.module, 'nilai'),
          eq(auditLogs.actionType, 'RECALC_ACK'),
          eq(auditLogs.entityId, String(kelasKuliahId)),
        ),
      )
      .orderBy(desc(auditLogs.timestamp))
      .limit(100);

    const matchingAcks: RecalcAcknowledgement[] = [];
    const seenUsers = new Set<number>();
    for (const ack of ackRows) {
      const meta = (ack.metadata ?? {}) as Record<string, unknown>;
      if (meta.recalcLogId !== latest.id || ack.userId === null) continue;
      if (seenUsers.has(ack.userId)) continue;
      seenUsers.add(ack.userId);
      matchingAcks.push({
        userId: ack.userId,
        userName: ack.userName ?? 'Pengguna',
        acknowledgedAt: typeof meta.acknowledgedAt === 'string' ? meta.acknowledgedAt : ack.timestamp.toISOString(),
      });
    }

    const latestMeta = (latest.metadata ?? {}) as Record<string, unknown>;
    const rawChanges = Array.isArray(latestMeta.changes) ? latestMeta.changes : [];
    const changes = rawChanges.filter(isRecalcChangeRecord);

    return {
      latest: {
        id: latest.id,
        timestamp: latest.timestamp.toISOString(),
        actorName: latest.userName ?? 'Admin/Prodi',
        actorRole: latest.userRole ?? '',
        reason:
          typeof latestMeta.reason === 'string'
            ? latestMeta.reason
            : (latest.detail ?? 'Penyesuaian presisi pembulatan Round Half Up'),
        allowLocked: Boolean(latestMeta.allowLocked),
        totalUpdated: typeof latestMeta.totalUpdated === 'number' ? latestMeta.totalUpdated : changes.length,
        hurufChangedCount:
          typeof latestMeta.hurufChangedCount === 'number'
            ? latestMeta.hurufChangedCount
            : changes.filter((c) => c.berubahHuruf).length,
        changes,
        acknowledgedByCurrentUser: seenUsers.has(currentUserId),
        acknowledgements: matchingAcks,
      },
    };
  }

  static async acknowledgeRecalc(
    kelasKuliahId: number,
    recalcLogId: string,
    actor: UserPayload,
  ): Promise<{ alreadyAcknowledged: boolean; recalcLogId: string }> {
    if (!UUID_RE.test(recalcLogId)) {
      throw new Error('Format recalcLogId tidak valid.');
    }

    const [target] = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.id, recalcLogId),
          eq(auditLogs.module, 'nilai'),
          eq(auditLogs.actionType, 'RECALC_PRECISION'),
          eq(auditLogs.entityId, String(kelasKuliahId)),
        ),
      )
      .limit(1);

    if (!target) {
      throw new Error('Riwayat hitung ulang tidak ditemukan pada kelas ini.');
    }

    const existingAcks = await db
      .select({ id: auditLogs.id, metadata: auditLogs.metadata })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.module, 'nilai'),
          eq(auditLogs.actionType, 'RECALC_ACK'),
          eq(auditLogs.entityId, String(kelasKuliahId)),
          eq(auditLogs.userId, actor.id),
        ),
      )
      .limit(50);

    const alreadyAck = existingAcks.some((row) => {
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      return meta.recalcLogId === recalcLogId;
    });

    if (alreadyAck) {
      return { alreadyAcknowledged: true, recalcLogId };
    }

    await AuditService.log({
      userId: actor.id,
      userName: actor.nama?.trim() || actor.email,
      userRole: actor.role,
      actionType: 'RECALC_ACK',
      module: 'nilai',
      tableName: 'krs',
      entityId: String(kelasKuliahId),
      description: 'Menandai tinjauan hitung ulang presisi nilai selesai',
      metadata: {
        recalcLogId,
        kelasKuliahId,
        acknowledgedAt: new Date().toISOString(),
      },
    });

    return { alreadyAcknowledged: false, recalcLogId };
  }
}
