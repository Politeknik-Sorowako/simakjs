/**
 * Audit read-only (dry-run): membandingkan nilai akhir KRS & sidang Tugas Akhir
 * yang tersimpan di database terhadap hasil perhitungan ulang menggunakan
 * aritmetika desimal eksak BigInt dengan pembulatan Round Half Up (2 desimal,
 * selaras Excel ROUND).
 *
 * TIDAK menulis apa pun ke database (hanya SELECT).
 *
 * Contoh penggunaan:
 *   bun run src/scripts/audit-presisi-nilai.ts
 *   bun run src/scripts/audit-presisi-nilai.ts --periode 20251
 *   bun run src/scripts/audit-presisi-nilai.ts --periode 20242,20251 --csv /tmp/audit-presisi.csv
 *   bun run src/scripts/audit-presisi-nilai.ts --all-periods --csv /tmp/audit-presisi-all.csv
 */
import { writeFile } from 'node:fs/promises';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  kelasKuliah,
  komponenNilai,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  periodeAkademik,
  programStudi,
  subKomponenNilai,
  tugasAkhir,
  tugasAkhirNilaiDetail,
  tugasAkhirPenguji,
  tugasAkhirRubrikKriteria,
  tugasAkhirSidang,
} from '../models/schema';
import {
  computePengujiNilaiTotal,
  type RubrikKriteriaRef,
  TugasAkhirSidangService,
} from '../services/tugas-akhir-sidang.service';
import { db } from '../utils/db';
import {
  formatAverageHalfUp,
  formatHalfUp,
  formatRationalHalfUp,
  roundHalfUp,
  subRational,
  toRational,
} from '../utils/decimal-math';
import {
  buildFinalScore,
  type KomponenDef,
  type KonversiRule,
  resolveAggregationMode,
  resolveGradeFromRules,
  type SubKomponenDef,
} from '../utils/grade-calc';

const CHUNK_SIZE = 500;

type DiffCategory = 'PRESISI_FLOAT' | 'NON_PRESISI_OVERRIDE';

interface CliOptions {
  allPeriods: boolean;
  periodeIds: string[];
  csvPath: string | null;
}

interface DiffRow {
  sumber: 'KRS' | 'TA_SIDANG' | 'TA_PENGUJI';
  kategori: DiffCategory;
  periodeId: string;
  prodiKode: string;
  kodeMk: string;
  namaKelas: string;
  nim: string;
  namaMahasiswa: string;
  isLocked: boolean;
  nilaiLama: string;
  nilaiBaru: string;
  selisih: string;
  hurufLama: string;
  hurufBaru: string;
  berubahHuruf: boolean;
}

function formatSignedDiff(nilaiBaru: number | string, nilaiLama: number | string): string {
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

function computeLegacyFloatKomponenScore(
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

function computeLegacyFloatFinalScore(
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

function computeLegacyFloatPengujiTotal(
  nilaiList: Array<{ kriteriaId: number; nilai: number | string }>,
  kriteriaMap: Map<number, RubrikKriteriaRef>,
): string {
  const hasCategories = Array.from(kriteriaMap.values()).some(
    (k) => k.kategori === 'pembimbingan' || k.kategori === 'alat_mesin' || k.kategori === 'laporan',
  );
  if (hasCategories) {
    let subtotalA = 0;
    let bobotA = 0;
    let subtotalB = 0;
    let bobotB = 0;
    let subtotalC = 0;
    let bobotC = 0;
    for (const item of nilaiList) {
      const krit = kriteriaMap.get(item.kriteriaId);
      if (!krit) continue;
      const val = Number(item.nilai);
      const weight = Number(krit.bobot) || 0;
      if (krit.kategori === 'pembimbingan') {
        subtotalA += (val * weight) / 100;
        bobotA += weight;
      } else if (krit.kategori === 'alat_mesin') {
        subtotalB += (val * weight) / 100;
        bobotB += weight;
      } else if (krit.kategori === 'laporan') {
        subtotalC += (val * weight) / 100;
        bobotC += weight;
      }
    }
    const normA = bobotA > 0 ? (subtotalA / bobotA) * 100 : 0;
    const normB = bobotB > 0 ? (subtotalB / bobotB) * 100 : 0;
    const normC = bobotC > 0 ? (subtotalC / bobotC) * 100 : 0;
    let calculated = 0;
    if (bobotA > 0 && (bobotB > 0 || bobotC > 0)) {
      calculated = 0.3 * normA + 0.35 * normB + 0.35 * normC;
    } else if (bobotB > 0 || bobotC > 0) {
      const sumWeightBC = (bobotB > 0 ? 0.35 : 0) + (bobotC > 0 ? 0.35 : 0);
      calculated = sumWeightBC > 0 ? (0.35 * normB + 0.35 * normC) / sumWeightBC : 0;
    } else if (bobotA > 0) {
      calculated = normA;
    }
    return calculated.toFixed(2);
  }
  let sumNilai = 0;
  let totalBobot = 0;
  for (const item of nilaiList) {
    const krit = kriteriaMap.get(item.kriteriaId);
    const weight = krit ? Number(krit.bobot) || 1 : 1;
    sumNilai += Number(item.nilai) * weight;
    totalBobot += weight;
  }
  return totalBobot > 0 ? (sumNilai / totalBobot).toFixed(2) : '0.00';
}

function parseArgs(argv: string[]): CliOptions {
  let allPeriods = false;
  const periodeSet = new Set<string>();
  let csvPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all-periods') {
      allPeriods = true;
    } else if (arg === '--periode' && argv[i + 1]) {
      for (const part of argv[i + 1].split(',')) {
        const trimmed = part.trim();
        if (trimmed) periodeSet.add(trimmed);
      }
      i++;
    } else if (arg.startsWith('--periode=')) {
      for (const part of arg.slice('--periode='.length).split(',')) {
        const trimmed = part.trim();
        if (trimmed) periodeSet.add(trimmed);
      }
    } else if (arg === '--csv' && argv[i + 1]) {
      csvPath = argv[i + 1].trim() || null;
      i++;
    } else if (arg.startsWith('--csv=')) {
      csvPath = arg.slice('--csv='.length).trim() || null;
    }
  }

  return {
    allPeriods,
    periodeIds: [...periodeSet].sort(),
    csvPath,
  };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(rows: DiffRow[]): string {
  const headers: Array<keyof DiffRow> = [
    'sumber',
    'kategori',
    'periodeId',
    'prodiKode',
    'kodeMk',
    'namaKelas',
    'nim',
    'namaMahasiswa',
    'isLocked',
    'nilaiLama',
    'nilaiBaru',
    'selisih',
    'hurufLama',
    'hurufBaru',
    'berubahHuruf',
  ];
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((key) => escapeCsvCell(row[key])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

async function resolveTargetPeriodes(opts: CliOptions): Promise<string[] | null> {
  if (opts.allPeriods) {
    return null; // null berarti semua periode
  }
  if (opts.periodeIds.length > 0) {
    return opts.periodeIds;
  }
  const active = await db
    .select({ id: periodeAkademik.id, nama: periodeAkademik.nama })
    .from(periodeAkademik)
    .where(eq(periodeAkademik.aktif, true));
  if (active.length === 0) {
    console.log('Tidak ada periode akademik yang ditandai aktif (aktif = true).');
    console.log('Gunakan --periode <id> atau --all-periods untuk menentukan cakupan audit.');
    return [];
  }
  return active.map((p) => p.id);
}

async function auditKrs(targetPeriodes: string[] | null): Promise<{ audited: number; diffs: DiffRow[] }> {
  const activeRules = (await db
    .select()
    .from(konversiNilai)
    .where(isNull(konversiNilai.programStudiId))) as KonversiRule[];

  const baseQuery = db
    .select({
      krsId: krs.id,
      kelasKuliahId: krs.kelasKuliahId,
      periodeId: kelasKuliah.periodeId,
      prodiKode: programStudi.kode,
      kodeMk: mataKuliah.kode,
      namaKelas: kelasKuliah.namaKelas,
      nim: mahasiswa.nim,
      namaMahasiswa: mahasiswa.nama,
      isLocked: kelasKuliah.isLocked,
      nilaiAngka: krs.nilaiAngka,
      nilaiHuruf: krs.nilaiHuruf,
    })
    .from(krs)
    .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
    .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
    .innerJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
    .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id));

  const krsRows =
    targetPeriodes === null
      ? await baseQuery.where(isNotNull(krs.nilaiAngka))
      : await baseQuery.where(and(inArray(kelasKuliah.periodeId, targetPeriodes), isNotNull(krs.nilaiAngka)));

  if (krsRows.length === 0) {
    return { audited: 0, diffs: [] };
  }

  const classIds = [...new Set(krsRows.map((r) => r.kelasKuliahId))];
  const krsIds = krsRows.map((r) => r.krsId);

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

  let audited = 0;
  const diffs: DiffRow[] = [];

  for (const row of krsRows) {
    if (row.nilaiAngka === null) continue;
    const comps = compByKelas.get(row.kelasKuliahId) ?? [];
    if (comps.length === 0) continue;

    const directGrades = directByKrs.get(row.krsId) ?? new Map<number, string>();
    const subGrades = subByKrs.get(row.krsId) ?? new Map<number, string>();
    const calc = buildFinalScore(comps, subDefsByKomponen, directGrades, subGrades);

    if (!calc.isComplete || calc.registeredWeight !== 100) continue;
    audited++;

    const storedAngka = roundHalfUp(row.nilaiAngka, 2);
    const legacyAngka = computeLegacyFloatFinalScore(comps, subDefsByKomponen, directGrades, subGrades);
    const newConversion = resolveGradeFromRules(activeRules, calc.finalScore);
    const hurufLama = (row.nilaiHuruf ?? '').trim();
    const berubahHuruf = hurufLama !== '' && hurufLama !== newConversion.huruf;

    if (calc.finalScore !== storedAngka || berubahHuruf) {
      const kategori: DiffCategory =
        storedAngka === legacyAngka && legacyAngka !== calc.finalScore ? 'PRESISI_FLOAT' : 'NON_PRESISI_OVERRIDE';
      diffs.push({
        sumber: 'KRS',
        kategori,
        periodeId: row.periodeId,
        prodiKode: row.prodiKode,
        kodeMk: row.kodeMk,
        namaKelas: row.namaKelas,
        nim: row.nim,
        namaMahasiswa: row.namaMahasiswa,
        isLocked: row.isLocked,
        nilaiLama: formatHalfUp(storedAngka, 2),
        nilaiBaru: formatHalfUp(calc.finalScore, 2),
        selisih: formatSignedDiff(calc.finalScore, storedAngka),
        hurufLama: hurufLama || '-',
        hurufBaru: newConversion.huruf,
        berubahHuruf,
      });
    }
  }

  return { audited, diffs };
}

async function auditTugasAkhir(targetPeriodes: string[] | null): Promise<{ audited: number; diffs: DiffRow[] }> {
  const sidangQuery = db
    .select({
      sidangId: tugasAkhirSidang.id,
      kodeTa: tugasAkhir.kodeTa,
      jenisSidang: tugasAkhirSidang.jenisSidang,
      periodeId: sql<string>`COALESCE(${tugasAkhirSidang.periodeId}, ${tugasAkhir.periodeId}, '-')`.as('periode_id'),
      prodiKode: programStudi.kode,
      nilaiAkhirAngka: tugasAkhirSidang.nilaiAkhirAngka,
      nilaiAkhirHuruf: tugasAkhirSidang.nilaiAkhirHuruf,
      status: tugasAkhirSidang.status,
    })
    .from(tugasAkhirSidang)
    .innerJoin(tugasAkhir, eq(tugasAkhirSidang.tugasAkhirId, tugasAkhir.id))
    .innerJoin(programStudi, eq(tugasAkhir.programStudiId, programStudi.id));

  const sidangs =
    targetPeriodes === null
      ? await sidangQuery.where(isNotNull(tugasAkhirSidang.nilaiAkhirAngka))
      : await sidangQuery.where(
          and(
            isNotNull(tugasAkhirSidang.nilaiAkhirAngka),
            inArray(sql<string>`COALESCE(${tugasAkhirSidang.periodeId}, ${tugasAkhir.periodeId})`, targetPeriodes),
          ),
        );

  if (sidangs.length === 0) {
    return { audited: 0, diffs: [] };
  }

  const sidangIds = sidangs.map((s) => s.sidangId);
  const pengujiBySidang = new Map<number, Array<{ id: number; nilaiTotal: string | null }>>();
  const pengujiIds: number[] = [];

  for (const chunk of chunkArray(sidangIds, CHUNK_SIZE)) {
    const rows = await db
      .select({
        id: tugasAkhirPenguji.id,
        sidangId: tugasAkhirPenguji.sidangId,
        nilaiTotal: tugasAkhirPenguji.nilaiTotal,
      })
      .from(tugasAkhirPenguji)
      .where(inArray(tugasAkhirPenguji.sidangId, chunk));
    for (const p of rows) {
      const list = pengujiBySidang.get(p.sidangId) ?? [];
      list.push({ id: p.id, nilaiTotal: p.nilaiTotal });
      pengujiBySidang.set(p.sidangId, list);
      pengujiIds.push(p.id);
    }
  }

  const detailByPenguji = new Map<number, Array<{ kriteriaId: number; nilai: string }>>();
  const kriteriaIds = new Set<number>();
  for (const chunk of chunkArray(pengujiIds, CHUNK_SIZE)) {
    const rows = await db
      .select({
        pengujiId: tugasAkhirNilaiDetail.pengujiId,
        kriteriaId: tugasAkhirNilaiDetail.kriteriaId,
        nilai: tugasAkhirNilaiDetail.nilai,
      })
      .from(tugasAkhirNilaiDetail)
      .where(inArray(tugasAkhirNilaiDetail.pengujiId, chunk));
    for (const d of rows) {
      const list = detailByPenguji.get(d.pengujiId) ?? [];
      list.push({ kriteriaId: d.kriteriaId, nilai: d.nilai });
      detailByPenguji.set(d.pengujiId, list);
      kriteriaIds.add(d.kriteriaId);
    }
  }

  const kriteriaMap = new Map<number, RubrikKriteriaRef>();
  for (const chunk of chunkArray([...kriteriaIds], CHUNK_SIZE)) {
    const rows = await db
      .select({
        id: tugasAkhirRubrikKriteria.id,
        kategori: tugasAkhirRubrikKriteria.kategori,
        bobot: tugasAkhirRubrikKriteria.bobot,
      })
      .from(tugasAkhirRubrikKriteria)
      .where(inArray(tugasAkhirRubrikKriteria.id, chunk));
    for (const k of rows) {
      kriteriaMap.set(k.id, k);
    }
  }

  let audited = 0;
  const diffs: DiffRow[] = [];

  for (const s of sidangs) {
    if (s.nilaiAkhirAngka === null) continue;
    const pengujiList = pengujiBySidang.get(s.sidangId) ?? [];
    if (pengujiList.length === 0) continue;

    audited++;
    const recomputedTotals: string[] = [];
    const legacyTotals: string[] = [];

    for (const p of pengujiList) {
      const details = detailByPenguji.get(p.id) ?? [];
      if (details.length > 0) {
        const newPengujiTotal = computePengujiNilaiTotal(details, kriteriaMap);
        const legacyPengujiTotal = computeLegacyFloatPengujiTotal(details, kriteriaMap);
        recomputedTotals.push(newPengujiTotal);
        legacyTotals.push(legacyPengujiTotal);

        if (p.nilaiTotal !== null) {
          const oldPengujiStr = formatHalfUp(p.nilaiTotal, 2);
          if (oldPengujiStr !== newPengujiTotal) {
            const oldMutu = TugasAkhirSidangService.konversiNilaiBpa(Number(oldPengujiStr));
            const newMutu = TugasAkhirSidangService.konversiNilaiBpa(Number(newPengujiTotal));
            const kategori: DiffCategory =
              oldPengujiStr === legacyPengujiTotal && legacyPengujiTotal !== newPengujiTotal
                ? 'PRESISI_FLOAT'
                : 'NON_PRESISI_OVERRIDE';
            diffs.push({
              sumber: 'TA_PENGUJI',
              kategori,
              periodeId: s.periodeId,
              prodiKode: s.prodiKode,
              kodeMk: s.kodeTa,
              namaKelas: `${s.jenisSidang} (penguji#${p.id})`,
              nim: '-',
              namaMahasiswa: `Sidang #${s.sidangId}`,
              isLocked: s.status === 'selesai',
              nilaiLama: oldPengujiStr,
              nilaiBaru: newPengujiTotal,
              selisih: formatSignedDiff(newPengujiTotal, oldPengujiStr),
              hurufLama: oldMutu.huruf,
              hurufBaru: newMutu.huruf,
              berubahHuruf: oldMutu.huruf !== newMutu.huruf,
            });
          }
        }
      } else if (p.nilaiTotal !== null) {
        recomputedTotals.push(String(p.nilaiTotal));
        legacyTotals.push(String(p.nilaiTotal));
      }
    }

    if (recomputedTotals.length === 0) continue;

    const oldSidangStr = formatHalfUp(s.nilaiAkhirAngka, 2);
    const newSidangStr = formatAverageHalfUp(recomputedTotals, 2);
    const legacySidangStr = (legacyTotals.reduce((acc, v) => acc + Number(v), 0) / legacyTotals.length).toFixed(2);
    const oldHuruf = (s.nilaiAkhirHuruf ?? TugasAkhirSidangService.konversiNilaiBpa(Number(oldSidangStr)).huruf).trim();
    const newHuruf = TugasAkhirSidangService.konversiNilaiBpa(Number(newSidangStr)).huruf;
    const berubahHuruf = oldHuruf !== newHuruf;

    if (oldSidangStr !== newSidangStr || berubahHuruf) {
      const kategori: DiffCategory =
        oldSidangStr === legacySidangStr && legacySidangStr !== newSidangStr ? 'PRESISI_FLOAT' : 'NON_PRESISI_OVERRIDE';
      diffs.push({
        sumber: 'TA_SIDANG',
        kategori,
        periodeId: s.periodeId,
        prodiKode: s.prodiKode,
        kodeMk: s.kodeTa,
        namaKelas: s.jenisSidang,
        nim: '-',
        namaMahasiswa: `Sidang #${s.sidangId}`,
        isLocked: s.status === 'selesai',
        nilaiLama: oldSidangStr,
        nilaiBaru: newSidangStr,
        selisih: formatSignedDiff(newSidangStr, oldSidangStr),
        hurufLama: oldHuruf,
        hurufBaru: newHuruf,
        berubahHuruf,
      });
    }
  }

  return { audited, diffs };
}

function printReport(
  targetPeriodes: string[] | null,
  krsResult: { audited: number; diffs: DiffRow[] },
  taResult: { audited: number; diffs: DiffRow[] },
) {
  const allDiffs = [...krsResult.diffs, ...taResult.diffs];
  const floatDiffCount = allDiffs.filter((d) => d.kategori === 'PRESISI_FLOAT').length;
  const overrideDiffCount = allDiffs.length - floatDiffCount;
  const berubahHurufCount = allDiffs.filter((d) => d.berubahHuruf).length;
  const lockedCount = allDiffs.filter((d) => d.isLocked).length;
  const unlockedCount = allDiffs.length - lockedCount;

  console.log('=== AUDIT PRESISI PERHITUNGAN NILAI (ROUND HALF UP) ===');
  console.log('MODE   : READ-ONLY DRY-RUN (tidak ada perubahan database)');
  console.log(`CAKUPAN: ${targetPeriodes === null ? 'SEMUA PERIODE' : targetPeriodes.join(', ')}\n`);

  console.log(`KRS diaudit          : ${krsResult.audited} baris (dengan komponen lengkap 100%)`);
  console.log(`KRS berbeda          : ${krsResult.diffs.length} baris`);
  console.log(`Sidang TA diaudit    : ${taResult.audited} sidang`);
  console.log(`TA berbeda           : ${taResult.diffs.length} baris (sidang + penguji)`);
  console.log(`Total perbedaan      : ${allDiffs.length} baris`);
  console.log(`  - Presisi Float IEEE 754 : ${floatDiffCount} baris`);
  console.log(`  - Non-Presisi / Override : ${overrideDiffCount} baris`);
  console.log(`  - Berubah huruf          : ${berubahHurufCount} baris`);
  console.log(`  - Terkunci/Selesai       : ${lockedCount} baris`);
  console.log(`  - Belum terkunci         : ${unlockedCount} baris\n`);

  if (allDiffs.length === 0) {
    console.log('Tidak ditemukan selisih antara nilai tersimpan dan perhitungan eksak Round Half Up.');
    return;
  }

  const perGroup = new Map<string, { total: number; hurufBerubah: number }>();
  for (const d of allDiffs) {
    const key = `[${d.sumber}] ${d.periodeId} ${d.prodiKode} ${d.kodeMk}`;
    const entry = perGroup.get(key) ?? { total: 0, hurufBerubah: 0 };
    entry.total++;
    if (d.berubahHuruf) entry.hurufBerubah++;
    perGroup.set(key, entry);
  }

  console.log('Ringkasan per Periode & Mata Kuliah / TA:');
  for (const [key, stat] of [...perGroup.entries()].sort()) {
    console.log(`  ${key}: ${stat.total} baris berbeda (${stat.hurufBerubah} berubah huruf)`);
  }

  const previewLimit = 50;
  console.log(`\nContoh detail (${Math.min(previewLimit, allDiffs.length)} dari ${allDiffs.length} baris):`);
  for (const d of allDiffs.slice(0, previewLimit)) {
    const lockTag = d.isLocked ? 'LOCKED' : 'OPEN';
    const hurufTag = d.berubahHuruf ? ` [HURUF: ${d.hurufLama} -> ${d.hurufBaru}]` : ` (${d.hurufLama})`;
    console.log(
      `  [${d.sumber}] [${d.kategori}] ${d.periodeId} ${d.prodiKode}:${d.kodeMk} ${d.namaKelas} | ${d.nim} ${d.namaMahasiswa} | ${d.nilaiLama} -> ${d.nilaiBaru} (${d.selisih})${hurufTag} | ${lockTag}`,
    );
  }
  if (allDiffs.length > previewLimit) {
    console.log(`  ... ${allDiffs.length - previewLimit} baris lainnya. Gunakan --csv <path> untuk daftar lengkap.`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const targetPeriodes = await resolveTargetPeriodes(opts);
  if (targetPeriodes !== null && targetPeriodes.length === 0) {
    process.exit(0);
  }

  const krsResult = await auditKrs(targetPeriodes);
  const taResult = await auditTugasAkhir(targetPeriodes);
  const allDiffs = [...krsResult.diffs, ...taResult.diffs];

  printReport(targetPeriodes, krsResult, taResult);

  if (opts.csvPath) {
    await writeFile(opts.csvPath, toCsv(allDiffs), 'utf8');
    console.log(`\nCSV lengkap (${allDiffs.length} baris) ditulis ke: ${opts.csvPath}`);
  }

  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('Gagal menjalankan audit presisi nilai:', err instanceof Error ? err.message : err);
  process.exit(1);
});
