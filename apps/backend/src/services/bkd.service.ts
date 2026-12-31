import { and, asc, eq, inArray, isNull, notLike, or, type SQL, sql } from 'drizzle-orm';
import {
  bap,
  bapPraktikum,
  bkdDistribusiBap,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  presensi,
  presensiPraktikum,
  programStudi,
  rombelPraktikum,
  rombelPraktikumMahasiswa,
} from '../models/schema';
import { isCutiGlobal } from '../utils/cuti-guard';
import { db } from '../utils/db';
import { BimbinganService } from './bimbingan.service';
import { DosenPengajarService } from './dosen-pengajar.service';

/** Materi BAP hasil sinkronisasi praktikum -> kelas induk (lih. syncPresensiPraktikumToKelas). */
const MATERI_SYNC_PRAKTIKUM = '[Praktikum]%';

/**
 * SKS komponen teori sebuah MK. `sks_total` adalah total (teori + praktik), sehingga
 * komponen teori dihitung dari `sks_tatap_muka` (fallback: sks_total - sks_praktek)
 * agar `grandSks = teori + praktikum` tidak menghitung komponen praktik dua kali.
 */
function resolveSksTeori(mk: {
  sksTotal?: number | null;
  sksTatapMuka?: number | null;
  sksPraktek?: number | null;
}): number {
  if (mk.sksTatapMuka !== null && mk.sksTatapMuka !== undefined) return Math.max(0, mk.sksTatapMuka);
  return Math.max(0, (mk.sksTotal ?? 0) - (mk.sksPraktek ?? 0));
}

/** Agregat status presensi (teori & praktikum memakai parser status yang sama). */
function hitungStatusPresensi(entries: { status: string }[]) {
  const ringkasan = { hadir: 0, sakit: 0, izin: 0, alpa: 0, telat: 0, total: entries.length };
  for (const pr of entries) {
    // Status Telat (T) disamakan dengan Hadir (H) pada seluruh rekap kehadiran
    // (BKD & laporan presensi): tetap tercatat untuk riwayat kompensasi,
    // tetapi dianggap hadir dalam perhitungan persentase kehadiran.
    if (pr.status === 'hadir' || pr.status === 'telat' || pr.status === 'terlambat') ringkasan.hadir++;
    else if (pr.status === 'sakit') ringkasan.sakit++;
    else if (pr.status === 'izin') ringkasan.izin++;
    // Status unknown (?) yang belum diverifikasi admin sementara dianggap Alpa (A)
    // sampai status sebenarnya dikonfirmasi.
    else if (pr.status === 'alpa' || pr.status === 'unknown') ringkasan.alpa++;
  }
  return ringkasan;
}

/** Jumlahkan daftar ringkasan per sesi menjadi satu total. */
function jumlahRingkasan(
  list: { hadir: number; sakit: number; izin: number; alpa: number; telat: number; total: number }[],
) {
  const total = { hadir: 0, sakit: 0, izin: 0, alpa: 0, telat: 0, total: 0 };
  for (const r of list) {
    total.hadir += r.hadir;
    total.sakit += r.sakit;
    total.izin += r.izin;
    total.alpa += r.alpa;
    total.telat += r.telat;
    total.total += r.total;
  }
  return total;
}

export class BkdService {
  static async getRekap(dosenId: number, periodeId: string) {
    const dosenProfile = await db.query.dosen.findFirst({
      where: eq(dosen.id, dosenId),
      with: { programStudi: true },
    });
    if (!dosenProfile) {
      throw new Error('Profil Dosen tidak ditemukan.');
    }

    const periode = await db.query.periodeAkademik.findFirst({
      where: eq(periodeAkademik.id, periodeId),
    });
    if (!periode) {
      throw new Error('Periode akademik tidak ditemukan.');
    }

    // Seluruh kelas yang diampu dosen pada periode tersebut.
    const pengajar = await DosenPengajarService.getAll(1, 10000, undefined, dosenId, periodeId);

    // Batch: ambil semua BAP untuk semua kelas dalam satu query.
    const kelasIds = pengajar.data.map((p: { kelasKuliah: { id: number } }) => p.kelasKuliah.id);

    let allBap: (typeof bap.$inferSelect)[] = [];
    if (kelasIds.length > 0) {
      // Baris '[Praktikum]' adalah hasil sync praktikum -> kelas induk; dihitung pada
      // seksi praktikum, sehingga dikeluarkan dari rekap teori agar tidak dobel.
      allBap = await db
        .select()
        .from(bap)
        .where(
          and(
            inArray(bap.kelasKuliahId, kelasIds),
            eq(bap.dosenId, dosenId),
            notLike(bap.materi, MATERI_SYNC_PRAKTIKUM),
          ),
        )
        .orderBy(asc(bap.tanggal));
    }
    const bapByKelas = new Map<number, typeof allBap>();
    for (const b of allBap) {
      const arr = bapByKelas.get(b.kelasKuliahId) || [];
      arr.push(b);
      bapByKelas.set(b.kelasKuliahId, arr);
    }

    // Batch: ambil semua presensi untuk semua BAP dalam satu query.
    const allBapIds = allBap.map((b) => b.id);
    const presensiByBapId = new Map<number, { status: string }[]>();
    if (allBapIds.length > 0) {
      const presensiRows = await db
        .select({ bapId: presensi.bapId, status: presensi.status })
        .from(presensi)
        .where(inArray(presensi.bapId, allBapIds));
      for (const pr of presensiRows) {
        const arr = presensiByBapId.get(pr.bapId) || [];
        arr.push({ status: pr.status });
        presensiByBapId.set(pr.bapId, arr);
      }
    }

    // Ringkasan status per BAP (dipakai untuk cetak BAP bulk per sesi).
    const ringkasanPerBap = (bapId: number) => hitungStatusPresensi(presensiByBapId.get(bapId) || []);

    // Agregat rekap presensi per mahasiswa per kelas (batch, satu query).
    const rekapPresensiByKelas = new Map<
      number,
      {
        mahasiswaId: number;
        nim: string;
        nama: string;
        hadir: number;
        sakit: number;
        izin: number;
        alpa: number;
        telat: number;
      }[]
    >();
    if (kelasIds.length > 0) {
      const rekapRows = await db
        .select({
          kelasKuliahId: bap.kelasKuliahId,
          mahasiswaId: presensi.mahasiswaId,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
          hadir: sql<number>`COALESCE(SUM(CASE WHEN ${presensi.status} IN ('hadir', 'telat', 'terlambat') THEN 1 ELSE 0 END), 0)`,
          sakit: sql<number>`COALESCE(SUM(CASE WHEN ${presensi.status} = 'sakit' THEN 1 ELSE 0 END), 0)`,
          izin: sql<number>`COALESCE(SUM(CASE WHEN ${presensi.status} = 'izin' THEN 1 ELSE 0 END), 0)`,
          alpa: sql<number>`COALESCE(SUM(CASE WHEN ${presensi.status} IN ('alpa', 'unknown') THEN 1 ELSE 0 END), 0)`,
          telat: sql<number>`0`,
        })
        .from(presensi)
        .innerJoin(bap, eq(presensi.bapId, bap.id))
        .innerJoin(mahasiswa, eq(presensi.mahasiswaId, mahasiswa.id))
        .where(
          and(
            inArray(bap.kelasKuliahId, kelasIds),
            eq(bap.dosenId, dosenId),
            notLike(bap.materi, MATERI_SYNC_PRAKTIKUM),
          ),
        )
        .groupBy(bap.kelasKuliahId, presensi.mahasiswaId, mahasiswa.nim, mahasiswa.nama)
        .orderBy(bap.kelasKuliahId, asc(mahasiswa.nama));
      for (const row of rekapRows) {
        const arr = rekapPresensiByKelas.get(row.kelasKuliahId) || [];
        arr.push({
          mahasiswaId: row.mahasiswaId,
          nim: row.nim,
          nama: row.nama,
          hadir: Number(row.hadir),
          sakit: Number(row.sakit),
          izin: Number(row.izin),
          alpa: Number(row.alpa),
          telat: Number(row.telat),
        });
        rekapPresensiByKelas.set(row.kelasKuliahId, arr);
      }
    }

    let totalSks = 0;
    let totalPertemuan = 0;
    let totalMenit = 0;

    // SKS Diampu = total SKS unik per mata kuliah (tidak dobel walau mengampu >1 kelas/rombel).
    const sksDiampuMap = new Map<string, { teori: number; praktikum: number }>();

    const mengajar = [];
    const rekapPresensi = [];
    for (const p of pengajar.data as {
      kelasKuliah: {
        id: number;
        namaKelas: string;
        mataKuliah?: {
          id?: number;
          kode?: string;
          nama?: string;
          sksTotal?: number;
          sksTatapMuka?: number | null;
          sksPraktek?: number | null;
        };
      };
    }[]) {
      const kelas = p.kelasKuliah;
      const bapList = bapByKelas.get(kelas.id) || [];

      const pertemuan = bapList.map((b) => ({
        bapId: b.id,
        tanggal: b.tanggal,
        pertemuanKe: b.pertemuanKe,
        tema: b.tema,
        materi: b.materi,
        catatan: b.catatan,
        durasiMenit: b.durasiMenit,
        presensiRingkasan: ringkasanPerBap(b.id),
      }));
      const jumlahPertemuan = bapList.length;
      const totalMenitKelas = bapList.reduce((s, b) => s + (b.durasiMenit || 0), 0);
      const sksTeori = resolveSksTeori(kelas.mataKuliah ?? {});
      totalSks += sksTeori;
      totalPertemuan += jumlahPertemuan;
      totalMenit += totalMenitKelas;

      const mkKey = kelas.mataKuliah?.id ? `mk-${kelas.mataKuliah.id}` : kelas.mataKuliah?.kode || `kelas-${kelas.id}`;
      const prevSks = sksDiampuMap.get(mkKey) ?? { teori: 0, praktikum: 0 };
      prevSks.teori = Math.max(prevSks.teori, sksTeori);
      sksDiampuMap.set(mkKey, prevSks);

      // Agregasi presensi dari data yang sudah di-batch.
      let presensi = { hadir: 0, sakit: 0, izin: 0, alpa: 0, telat: 0, persen: 0 };
      const bapIds = bapList.map((b) => b.id);
      if (bapIds.length > 0) {
        const total = jumlahRingkasan(bapIds.map(ringkasanPerBap));
        presensi = {
          hadir: total.hadir,
          sakit: total.sakit,
          izin: total.izin,
          alpa: total.alpa,
          telat: total.telat,
          persen: total.total > 0 ? Math.round((total.hadir / total.total) * 100) : 0,
        };
      }

      const mhsRekap = (rekapPresensiByKelas.get(kelas.id) || []).map((m) => ({
        mahasiswaId: m.mahasiswaId,
        nim: m.nim,
        nama: m.nama,
        hadir: m.hadir,
        sakit: m.sakit,
        izin: m.izin,
        alpa: m.alpa,
        telat: m.telat,
        totalKehadiran: m.hadir,
        persentaseHadir: jumlahPertemuan > 0 ? Math.round((m.hadir / jumlahPertemuan) * 100) : 0,
      }));

      mengajar.push({
        kelasId: kelas.id,
        namaKelas: kelas.namaKelas,
        mataKuliah: {
          kode: kelas.mataKuliah?.kode || '-',
          nama: kelas.mataKuliah?.nama || '-',
          sks: sksTeori,
          sksTotal: kelas.mataKuliah?.sksTotal || 0,
          sksPraktek: kelas.mataKuliah?.sksPraktek ?? null,
        },
        jumlahPertemuan,
        totalMenit: totalMenitKelas,
        presensi,
        pertemuan,
      });

      rekapPresensi.push({
        kelasId: kelas.id,
        namaKelas: kelas.namaKelas,
        mataKuliah: {
          kode: kelas.mataKuliah?.kode || '-',
          nama: kelas.mataKuliah?.nama || '-',
          sks: sksTeori,
          sksTotal: kelas.mataKuliah?.sksTotal || 0,
          sksPraktek: kelas.mataKuliah?.sksPraktek ?? null,
        },
        jumlahPertemuan,
        totalMenit: totalMenitKelas,
        mahasiswa: mhsRekap,
      });
    }

    const bimbingan = await BimbinganService.getRekapBimbinganDosen(dosenId, periodeId);

    // Rekap praktikum (rombel & BAP praktikum) yang menjadi tanggung jawab dosen.
    const praktikum = await this.getPraktikumRekap(dosenId, periodeId);

    const totalPertemuanPraktikum = praktikum.mengajarPraktikum.reduce((s, m) => s + m.jumlahPertemuan, 0);
    const totalMenitPraktikum = praktikum.mengajarPraktikum.reduce((s, m) => s + m.totalMenit, 0);
    const totalRombelPraktikum = praktikum.mengajarPraktikum.length;
    const totalSksPraktikum = praktikum.mengajarPraktikum.reduce((s, m) => s + (m.mataKuliah.sksPraktek ?? 0), 0);

    // Gabungkan komponen praktikum ke peta SKS Diampu unik per MK.
    for (const m of praktikum.mengajarPraktikum) {
      const key = m.mataKuliah.id
        ? `mk-${m.mataKuliah.id}`
        : m.mataKuliah.kode && m.mataKuliah.kode !== '-'
          ? m.mataKuliah.kode
          : `rombel-${m.rombelId}`;
      const prev = sksDiampuMap.get(key) ?? { teori: 0, praktikum: 0 };
      prev.praktikum = Math.max(prev.praktikum, m.mataKuliah.sksPraktek ?? 0);
      sksDiampuMap.set(key, prev);
    }
    const sksDiampu = [...sksDiampuMap.values()].reduce<{
      teori: number;
      praktikum: number;
      total: number;
      jumlahMkUnik: number;
    }>(
      (acc, v) => {
        acc.teori += v.teori;
        acc.praktikum += v.praktikum;
        acc.total += v.teori + v.praktikum;
        return acc;
      },
      { teori: 0, praktikum: 0, total: 0, jumlahMkUnik: sksDiampuMap.size },
    );

    return {
      dosen: {
        id: dosenProfile.id,
        nip: dosenProfile.nip,
        nama: dosenProfile.nama,
        nidn: dosenProfile.nidn,
        nuptk: dosenProfile.nuptk,
        prodi: (dosenProfile.programStudi?.nama as string | undefined) || '-',
      },
      periode: { id: periode.id, nama: periode.nama },
      mengajar,
      rekapPresensi,
      mengajarPraktikum: praktikum.mengajarPraktikum,
      rekapPresensiPraktikum: praktikum.rekapPresensiPraktikum,
      bimbingan,
      ringkasan: {
        sksDiampu,
        totalSks,
        totalSksTeori: totalSks,
        totalSksPraktikum,
        grandSks: totalSks + totalSksPraktikum,
        totalPertemuan,
        totalMenit,
        totalBimbingan: bimbingan.length,
        totalMengajar: mengajar.length,
        totalRombelPraktikum,
        totalPertemuanPraktikum,
        totalMenitPraktikum,
        grandPertemuan: totalPertemuan + totalPertemuanPraktikum,
        grandMenit: totalMenit + totalMenitPraktikum,
      },
    };
  }

  /**
   * Rekap mengajar praktikum per rombel untuk satu dosen pada satu periode.
   * - Rombel dihitung bila dosen menjadi instruktur rombel ATAU mengisi BAP praktikum rombel tersebut.
   * - Sesi dihitung bila sesi diisi dosen tersebut, atau bila dosen adalah instruktur rombel
   *   (penanggung jawab rombel) sehingga seluruh sesi rombel dikreditkan kepadanya.
   */
  static async getPraktikumRekap(dosenId: number, periodeId: string) {
    // Rombel tempat dosen menjadi pengisi BAP, dibatasi pada periode yang sama agar
    // BAP dari periode lampau tidak bocor ke rekap periode aktif.
    const bapRombelIds = await db
      .select({ rombelPraktikumId: bapPraktikum.rombelPraktikumId })
      .from(bapPraktikum)
      .innerJoin(rombelPraktikum, eq(bapPraktikum.rombelPraktikumId, rombelPraktikum.id))
      .innerJoin(kelasKuliah, eq(rombelPraktikum.kelasKuliahId, kelasKuliah.id))
      .where(and(eq(bapPraktikum.instrukturId, dosenId), eq(kelasKuliah.periodeId, periodeId)));
    const bapRombelIdSet = new Set(bapRombelIds.map((r) => r.rombelPraktikumId));

    // Kelas induk yang diampu dosen pada periode ini (fallback jika instrukturId rombel/BAP kosong).
    const taughtKelasRows = await db
      .select({ kelasId: dosenPengajarKelas.kelasKuliahId })
      .from(dosenPengajarKelas)
      .innerJoin(kelasKuliah, eq(dosenPengajarKelas.kelasKuliahId, kelasKuliah.id))
      .where(and(eq(dosenPengajarKelas.dosenId, dosenId), eq(kelasKuliah.periodeId, periodeId)));
    const taughtKelasIdSet = new Set(taughtKelasRows.map((k) => k.kelasId));

    // Distribusi kredit BAP praktikum aktif pada periode ini (ditetapkan Prodi/Admin).
    // Mode PENUH mengalihkan seluruh kredit rombel ke dosen pengampu secara eksklusif.
    const distributions = await db
      .select({
        id: bkdDistribusiBap.id,
        rombelPraktikumId: bkdDistribusiBap.rombelPraktikumId,
        dosenPengampuId: bkdDistribusiBap.dosenPengampuId,
        mode: bkdDistribusiBap.mode,
        catatan: bkdDistribusiBap.catatan,
        ditetapkanAt: bkdDistribusiBap.ditetapkanAt,
      })
      .from(bkdDistribusiBap)
      .where(and(eq(bkdDistribusiBap.periodeId, periodeId), eq(bkdDistribusiBap.status, 'DITETAPKAN')));
    const distByRombel = new Map<number, (typeof distributions)[number]>();
    for (const d of distributions) distByRombel.set(d.rombelPraktikumId, d);
    const distributedForDosen = distributions
      .filter((d) => d.dosenPengampuId === dosenId)
      .map((d) => d.rombelPraktikumId);

    const ownershipFilters: SQL<unknown>[] = [eq(rombelPraktikum.instrukturId, dosenId)];
    if (bapRombelIdSet.size > 0) {
      ownershipFilters.push(inArray(rombelPraktikum.id, [...bapRombelIdSet]));
    }
    if (distributedForDosen.length > 0) {
      ownershipFilters.push(inArray(rombelPraktikum.id, distributedForDosen));
    }
    if (taughtKelasIdSet.size > 0) {
      const taughtCond = and(
        isNull(rombelPraktikum.instrukturId),
        inArray(rombelPraktikum.kelasKuliahId, [...taughtKelasIdSet]),
      );
      if (taughtCond) ownershipFilters.push(taughtCond);
    }

    const rombelRowsRaw = await db
      .select({
        rombelId: rombelPraktikum.id,
        namaGroup: rombelPraktikum.namaGroup,
        rombelInstrukturId: rombelPraktikum.instrukturId,
        kelasId: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        mkId: mataKuliah.id,
        kode: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        sksTotal: mataKuliah.sksTotal,
        sksPraktek: mataKuliah.sksPraktek,
      })
      .from(rombelPraktikum)
      .innerJoin(kelasKuliah, eq(rombelPraktikum.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(kelasKuliah.periodeId, periodeId), or(...ownershipFilters)))
      .orderBy(asc(kelasKuliah.namaKelas), asc(rombelPraktikum.namaGroup));

    // Bila rombel sudah didistribusikan ke dosen lain, kredit tidak lagi diberikan ke dosen ini.
    const rombelRows = rombelRowsRaw.filter((r) => {
      const dist = distByRombel.get(r.rombelId);
      return !dist || dist.dosenPengampuId === dosenId;
    });

    const rombelIds = rombelRows.map((r) => r.rombelId);
    const rombelMetaByRombel = new Map<number, { instrukturId: number | null; kelasId: number }>();
    for (const r of rombelRows) {
      rombelMetaByRombel.set(r.rombelId, { instrukturId: r.rombelInstrukturId, kelasId: r.kelasId });
    }

    const isBapAttributed = (
      b: typeof bapPraktikum.$inferSelect,
      rombelId: number,
      rombelInstrukturId: number | null,
      kelasId: number,
    ) => {
      const dist = distByRombel.get(rombelId);
      if (dist) return dist.dosenPengampuId === dosenId;
      return (
        b.instrukturId === dosenId ||
        rombelInstrukturId === dosenId ||
        (b.instrukturId === null && rombelInstrukturId === null && taughtKelasIdSet.has(kelasId))
      );
    };

    // Batch: semua BAP praktikum rombel dosen.
    let allBapPrak: (typeof bapPraktikum.$inferSelect)[] = [];
    if (rombelIds.length > 0) {
      allBapPrak = await db
        .select()
        .from(bapPraktikum)
        .where(inArray(bapPraktikum.rombelPraktikumId, rombelIds))
        .orderBy(asc(bapPraktikum.tanggal), asc(bapPraktikum.sesiKe), asc(bapPraktikum.id));
    }
    const bapPrakByRombel = new Map<number, typeof allBapPrak>();
    for (const b of allBapPrak) {
      const arr = bapPrakByRombel.get(b.rombelPraktikumId) || [];
      arr.push(b);
      bapPrakByRombel.set(b.rombelPraktikumId, arr);
    }

    // Batch: anggota aktif tiap rombel (non-cuti) sebagai dasar default hadir 100%.
    const activeMembersByRombel = new Map<number, { mahasiswaId: number; nim: string; nama: string }[]>();
    if (rombelIds.length > 0) {
      const memberRows = await db
        .select({
          rombelPraktikumId: rombelPraktikumMahasiswa.rombelPraktikumId,
          mahasiswaId: rombelPraktikumMahasiswa.mahasiswaId,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
          status: mahasiswa.status,
        })
        .from(rombelPraktikumMahasiswa)
        .innerJoin(mahasiswa, eq(rombelPraktikumMahasiswa.mahasiswaId, mahasiswa.id))
        .where(inArray(rombelPraktikumMahasiswa.rombelPraktikumId, rombelIds))
        .orderBy(asc(mahasiswa.nama), asc(mahasiswa.nim));

      for (const m of memberRows) {
        if (isCutiGlobal(m.status)) continue;
        const arr = activeMembersByRombel.get(m.rombelPraktikumId) || [];
        arr.push({ mahasiswaId: m.mahasiswaId, nim: m.nim, nama: m.nama });
        activeMembersByRombel.set(m.rombelPraktikumId, arr);
      }
    }

    // Sesi yang dikreditkan ke dosen (hindari klaim menit milik pengisi sesi lain).
    const attributedBapIds = allBapPrak
      .filter((b) => {
        const meta = rombelMetaByRombel.get(b.rombelPraktikumId);
        if (!meta) return false;
        return isBapAttributed(b, b.rombelPraktikumId, meta.instrukturId, meta.kelasId);
      })
      .map((b) => b.id);

    // Batch: presensi praktikum tercatat untuk sesi-sesi yang dikreditkan.
    const presensiByBapId = new Map<number, Map<number, string>>();
    const extraStudentMeta = new Map<number, { nim: string; nama: string }>();
    if (attributedBapIds.length > 0) {
      const presensiRows = await db
        .select({
          bapId: presensiPraktikum.bapPraktikumId,
          mahasiswaId: presensiPraktikum.mahasiswaId,
          status: presensiPraktikum.status,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
        })
        .from(presensiPraktikum)
        .innerJoin(mahasiswa, eq(presensiPraktikum.mahasiswaId, mahasiswa.id))
        .where(inArray(presensiPraktikum.bapPraktikumId, attributedBapIds));
      for (const pr of presensiRows) {
        let map = presensiByBapId.get(pr.bapId);
        if (!map) {
          map = new Map<number, string>();
          presensiByBapId.set(pr.bapId, map);
        }
        map.set(pr.mahasiswaId, pr.status);
        if (!extraStudentMeta.has(pr.mahasiswaId)) {
          extraStudentMeta.set(pr.mahasiswaId, { nim: pr.nim, nama: pr.nama });
        }
      }
    }

    const ringkasanPerBapPrak = (bapId: number, rombelId: number) => {
      const explicitMap = presensiByBapId.get(bapId);
      const entries: { status: string }[] = explicitMap ? [...explicitMap.values()].map((status) => ({ status })) : [];
      const activeMembers = activeMembersByRombel.get(rombelId) || [];
      for (const m of activeMembers) {
        if (!explicitMap?.has(m.mahasiswaId)) {
          entries.push({ status: 'hadir' });
        }
      }
      return hitungStatusPresensi(entries);
    };

    const mengajarPraktikum: {
      rombelId: number;
      namaGroup: string;
      kelasId: number;
      namaKelas: string;
      mataKuliah: {
        id: number;
        kode: string;
        nama: string;
        sks: number;
        sksTotal: number;
        sksPraktek: number | null;
      };
      distribusi: {
        id: number;
        mode: string;
        catatan: string | null;
        ditetapkanAt: Date;
        kreditKe: 'DOSEN_PENGAMPU' | 'INSTRUKTUR';
      } | null;
      jumlahPertemuan: number;
      totalMenit: number;
      presensi: { hadir: number; sakit: number; izin: number; alpa: number; telat: number; persen: number };
      pertemuan: {
        bapId: number;
        tanggal: string;
        sesiKe: number;
        tema?: string | null;
        materi: string;
        catatan?: string | null;
        durasiMenit: number;
        presensiRingkasan: { hadir: number; sakit: number; izin: number; alpa: number; telat: number; total: number };
      }[];
    }[] = [];
    const rekapPresensiPraktikum: {
      rombelId: number;
      namaGroup: string;
      kelasId: number;
      namaKelas: string;
      mataKuliah: {
        id: number;
        kode: string;
        nama: string;
        sks: number;
        sksTotal: number;
        sksPraktek: number | null;
      };
      distribusi: {
        id: number;
        mode: string;
        catatan: string | null;
        ditetapkanAt: Date;
        kreditKe: 'DOSEN_PENGAMPU' | 'INSTRUKTUR';
      } | null;
      jumlahPertemuan: number;
      totalMenit: number;
      mahasiswa: {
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
      }[];
    }[] = [];

    for (const r of rombelRows) {
      const allRombelBaps = bapPrakByRombel.get(r.rombelId) || [];
      const bapList = allRombelBaps.filter((b) => isBapAttributed(b, r.rombelId, r.rombelInstrukturId, r.kelasId));
      const dist = distByRombel.get(r.rombelId);
      if (bapList.length === 0 && r.rombelInstrukturId === null && allRombelBaps.length > 0 && !dist) {
        continue;
      }

      const pertemuan = bapList.map((b) => ({
        bapId: b.id,
        tanggal: b.tanggal,
        sesiKe: b.sesiKe,
        tema: b.tema,
        materi: b.materi,
        catatan: b.catatan,
        durasiMenit: b.durasiMenit,
        presensiRingkasan: ringkasanPerBapPrak(b.id, r.rombelId),
      }));
      const jumlahPertemuan = bapList.length;
      const totalMenitRombel = bapList.reduce((s, b) => s + (b.durasiMenit || 0), 0);

      const total = jumlahRingkasan(pertemuan.map((p) => p.presensiRingkasan));
      const presensi = {
        hadir: total.hadir,
        sakit: total.sakit,
        izin: total.izin,
        alpa: total.alpa,
        telat: total.telat,
        persen: total.total > 0 ? Math.round((total.hadir / total.total) * 100) : 0,
      };

      const activeMembers = activeMembersByRombel.get(r.rombelId) || [];
      const activeMemberIds = new Set(activeMembers.map((m) => m.mahasiswaId));
      const extraMhsIds = new Set<number>();
      for (const b of bapList) {
        const mMap = presensiByBapId.get(b.id);
        if (!mMap) continue;
        for (const mhsId of mMap.keys()) {
          if (!activeMemberIds.has(mhsId)) {
            extraMhsIds.add(mhsId);
          }
        }
      }
      const extraMembers = [...extraMhsIds]
        .map((id) => ({
          mahasiswaId: id,
          nim: extraStudentMeta.get(id)?.nim || '-',
          nama: extraStudentMeta.get(id)?.nama || '-',
          isActiveMember: false,
        }))
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

      const studentParticipants = [...activeMembers.map((m) => ({ ...m, isActiveMember: true })), ...extraMembers];

      const mhsRekap = studentParticipants.map((m) => {
        const entries: { status: string }[] = [];
        for (const b of bapList) {
          const explicit = presensiByBapId.get(b.id)?.get(m.mahasiswaId);
          if (explicit !== undefined) {
            entries.push({ status: explicit });
          } else if (m.isActiveMember) {
            entries.push({ status: 'hadir' });
          }
        }
        const stat = hitungStatusPresensi(entries);
        const totalKehadiran = stat.hadir;
        return {
          mahasiswaId: m.mahasiswaId,
          nim: m.nim,
          nama: m.nama,
          hadir: stat.hadir,
          sakit: stat.sakit,
          izin: stat.izin,
          alpa: stat.alpa,
          telat: stat.telat,
          totalKehadiran,
          persentaseHadir: jumlahPertemuan > 0 ? Math.round((totalKehadiran / jumlahPertemuan) * 100) : 0,
        };
      });

      const mataKuliahInfo = {
        id: r.mkId,
        kode: r.kode || '-',
        nama: r.namaMk || '-',
        sks: r.sksTotal || 0,
        sksTotal: r.sksTotal || 0,
        sksPraktek: r.sksPraktek ?? null,
      };
      const distribusiInfo = dist
        ? {
            id: dist.id,
            mode: dist.mode,
            catatan: dist.catatan ?? null,
            ditetapkanAt: dist.ditetapkanAt,
            kreditKe: 'DOSEN_PENGAMPU' as const,
          }
        : null;
      mengajarPraktikum.push({
        rombelId: r.rombelId,
        namaGroup: r.namaGroup,
        kelasId: r.kelasId,
        namaKelas: r.namaKelas,
        mataKuliah: mataKuliahInfo,
        distribusi: distribusiInfo,
        jumlahPertemuan,
        totalMenit: totalMenitRombel,
        presensi,
        pertemuan,
      });
      rekapPresensiPraktikum.push({
        rombelId: r.rombelId,
        namaGroup: r.namaGroup,
        kelasId: r.kelasId,
        namaKelas: r.namaKelas,
        mataKuliah: mataKuliahInfo,
        distribusi: distribusiInfo,
        jumlahPertemuan,
        totalMenit: totalMenitRombel,
        mahasiswa: mhsRekap,
      });
    }

    return { mengajarPraktikum, rekapPresensiPraktikum };
  }

  static async getDosenByEmail(email: string) {
    const [profile] = await db.select().from(dosen).where(eq(dosen.email, email)).limit(1);
    return profile || null;
  }

  static async getDosenProfileById(dosenId: number) {
    return (
      (await db.query.dosen.findFirst({
        where: eq(dosen.id, dosenId),
        with: { programStudi: true },
      })) || null
    );
  }
}
