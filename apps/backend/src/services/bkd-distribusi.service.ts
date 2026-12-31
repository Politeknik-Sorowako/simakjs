import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  bkdDistribusiBap,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mataKuliah,
  programStudi,
  rombelPraktikum,
} from '../models/schema';
import { db } from '../utils/db';
import type { UserPayload } from '../utils/types';
import { BkdSignatureService } from './bkd-signature.service';
import { ProdiScopeService } from './prodi-scope.service';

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
    ditetapkanAt: Date;
  } | null;
}

export class BkdDistribusiService {
  static async list(periodeId: string, user: UserPayload): Promise<BkdDistribusiItem[]> {
    const allowedProdi = await ProdiScopeService.getUserAccessibleProdiIds(user);
    if (allowedProdi !== null && allowedProdi.length === 0) return [];

    const rows = await db
      .select({
        rombelId: rombelPraktikum.id,
        namaGroup: rombelPraktikum.namaGroup,
        instrukturId: rombelPraktikum.instrukturId,
        kelasId: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        kode: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        programStudiId: mataKuliah.programStudiId,
        programStudiNama: programStudi.nama,
      })
      .from(rombelPraktikum)
      .innerJoin(kelasKuliah, eq(rombelPraktikum.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
      .where(eq(kelasKuliah.periodeId, periodeId))
      .orderBy(asc(kelasKuliah.namaKelas), asc(rombelPraktikum.namaGroup));

    const scoped = allowedProdi === null ? rows : rows.filter((r) => allowedProdi.includes(r.programStudiId));
    if (scoped.length === 0) return [];

    const kelasIds = [...new Set(scoped.map((r) => r.kelasId))];
    const rombelIds = scoped.map((r) => r.rombelId);

    const [pengampuRows, distribusiRows, instrukturRows] = await Promise.all([
      db
        .select({
          kelasId: dosenPengajarKelas.kelasKuliahId,
          dosenId: dosen.id,
          nama: dosen.nama,
          gelarDepan: dosen.gelarDepan,
          gelarBelakang: dosen.gelarBelakang,
          nip: dosen.nip,
        })
        .from(dosenPengajarKelas)
        .innerJoin(dosen, eq(dosenPengajarKelas.dosenId, dosen.id))
        .where(inArray(dosenPengajarKelas.kelasKuliahId, kelasIds)),
      db
        .select({
          id: bkdDistribusiBap.id,
          rombelPraktikumId: bkdDistribusiBap.rombelPraktikumId,
          mode: bkdDistribusiBap.mode,
          catatan: bkdDistribusiBap.catatan,
          dosenPengampuId: bkdDistribusiBap.dosenPengampuId,
          ditetapkanAt: bkdDistribusiBap.ditetapkanAt,
        })
        .from(bkdDistribusiBap)
        .where(and(eq(bkdDistribusiBap.periodeId, periodeId), eq(bkdDistribusiBap.status, 'DITETAPKAN'))),
      db
        .select({
          id: dosen.id,
          nama: dosen.nama,
          gelarDepan: dosen.gelarDepan,
          gelarBelakang: dosen.gelarBelakang,
        })
        .from(dosen)
        .where(
          inArray(
            dosen.id,
            scoped.map((r) => r.instrukturId).filter((v): v is number => typeof v === 'number'),
          ),
        ),
    ]);

    const pengampuByKelas = new Map<number, { dosenId: number; nama: string; nip: string | null }[]>();
    for (const p of pengampuRows) {
      const base = [p.gelarDepan?.trim(), p.nama.trim()].filter(Boolean).join(' ');
      const nama = p.gelarBelakang?.trim() ? `${base}, ${p.gelarBelakang.trim()}` : base;
      const list = pengampuByKelas.get(p.kelasId) || [];
      list.push({ dosenId: p.dosenId, nama, nip: p.nip || null });
      pengampuByKelas.set(p.kelasId, list);
    }

    const distribusiByRombel = new Map<number, (typeof distribusiRows)[number]>();
    for (const d of distribusiRows) {
      if (rombelIds.includes(d.rombelPraktikumId)) distribusiByRombel.set(d.rombelPraktikumId, d);
    }

    // Nama dosen pengampu dapat berasal dari pengampu kelas atau dosen lain yang tercatat.
    const namaDosenById = new Map<number, string>();
    for (const p of pengampuRows) namaDosenById.set(p.dosenId, p.nama);
    const distribusiDosenIds = distribusiRows.map((d) => d.dosenPengampuId);
    if (distribusiDosenIds.length > 0) {
      const extraDosen = await db
        .select({ id: dosen.id, nama: dosen.nama })
        .from(dosen)
        .where(inArray(dosen.id, distribusiDosenIds));
      for (const d of extraDosen) {
        if (!namaDosenById.has(d.id)) namaDosenById.set(d.id, d.nama);
      }
    }

    const instrukturById = new Map<number, string>();
    for (const d of instrukturRows) {
      const base = [d.gelarDepan?.trim(), d.nama.trim()].filter(Boolean).join(' ');
      instrukturById.set(d.id, d.gelarBelakang?.trim() ? `${base}, ${d.gelarBelakang.trim()}` : base);
    }

    return scoped.map((r) => {
      const dist = distribusiByRombel.get(r.rombelId);
      return {
        rombelId: r.rombelId,
        namaGroup: r.namaGroup,
        kelasId: r.kelasId,
        namaKelas: r.namaKelas,
        kode: r.kode,
        namaMk: r.namaMk,
        programStudiId: r.programStudiId,
        programStudiNama: r.programStudiNama ?? null,
        instrukturId: r.instrukturId ?? null,
        instrukturNama: r.instrukturId ? (instrukturById.get(r.instrukturId) ?? null) : null,
        pengampu: pengampuByKelas.get(r.kelasId) ?? [],
        distribusi: dist
          ? {
              id: dist.id,
              mode: dist.mode,
              catatan: dist.catatan ?? null,
              dosenPengampuId: dist.dosenPengampuId,
              dosenPengampuNama: namaDosenById.get(dist.dosenPengampuId) ?? null,
              ditetapkanAt: dist.ditetapkanAt,
            }
          : null,
      };
    });
  }

  private static async loadRombelContext(rombelPraktikumId: number, periodeId: string) {
    const [row] = await db
      .select({
        rombelId: rombelPraktikum.id,
        kelasId: rombelPraktikum.kelasKuliahId,
        instrukturId: rombelPraktikum.instrukturId,
        periodeId: kelasKuliah.periodeId,
        programStudiId: mataKuliah.programStudiId,
      })
      .from(rombelPraktikum)
      .innerJoin(kelasKuliah, eq(rombelPraktikum.kelasKuliahId, kelasKuliah.id))
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(and(eq(rombelPraktikum.id, rombelPraktikumId), eq(kelasKuliah.periodeId, periodeId)))
      .limit(1);
    return row ?? null;
  }

  static async set(opts: {
    rombelPraktikumId: number;
    periodeId: string;
    dosenPengampuId: number;
    catatan?: string | null;
    actorUserId: number;
    user: UserPayload;
  }): Promise<BkdDistribusiItem[]> {
    const { rombelPraktikumId, periodeId, dosenPengampuId, catatan, actorUserId, user } = opts;
    const ctx = await BkdDistribusiService.loadRombelContext(rombelPraktikumId, periodeId);
    if (!ctx) throw new Error('Rombel praktikum tidak ditemukan pada periode ini.');

    const allowed = await ProdiScopeService.canAccessProdi(user, ctx.programStudiId);
    if (!allowed) throw new Error('Akses ditolak. Rombel berada di luar lingkup prodi Anda.');

    const [plotting] = await db
      .select({ id: dosenPengajarKelas.id })
      .from(dosenPengajarKelas)
      .where(and(eq(dosenPengajarKelas.kelasKuliahId, ctx.kelasId), eq(dosenPengajarKelas.dosenId, dosenPengampuId)))
      .limit(1);
    if (!plotting) {
      throw new Error('Dosen yang dipilih bukan pengampu kelas induk rombel ini.');
    }

    const [active] = await db
      .select()
      .from(bkdDistribusiBap)
      .where(
        and(
          eq(bkdDistribusiBap.rombelPraktikumId, rombelPraktikumId),
          eq(bkdDistribusiBap.periodeId, periodeId),
          eq(bkdDistribusiBap.status, 'DITETAPKAN'),
        ),
      )
      .limit(1);

    if (active && active.dosenPengampuId === dosenPengampuId) {
      if ((active.catatan ?? null) !== (catatan ?? null)) {
        await db
          .update(bkdDistribusiBap)
          .set({ catatan: catatan ?? null, updatedAt: new Date() })
          .where(eq(bkdDistribusiBap.id, active.id));
        const affected = new Set<number>([dosenPengampuId]);
        if (ctx.instrukturId) affected.add(ctx.instrukturId);
        for (const dosenId of affected) {
          await BkdSignatureService.invalidate(
            dosenId,
            periodeId,
            actorUserId,
            'Catatan distribusi kredit BAP praktikum berubah. BKD perlu ditandatangani ulang.',
          );
        }
      }
      return BkdDistribusiService.list(periodeId, user);
    }

    const now = new Date();
    if (active) {
      await db
        .update(bkdDistribusiBap)
        .set({
          status: 'DICABUT',
          dicabutBy: actorUserId,
          dicabutAt: now,
          updatedAt: now,
        })
        .where(eq(bkdDistribusiBap.id, active.id));
    }

    await db.insert(bkdDistribusiBap).values({
      rombelPraktikumId,
      kelasKuliahId: ctx.kelasId,
      periodeId,
      dosenPengampuId,
      instrukturId: ctx.instrukturId ?? null,
      mode: 'PENUH',
      catatan: catatan ?? null,
      status: 'DITETAPKAN',
      ditetapkanBy: actorUserId,
      ditetapkanAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Perubahan distribusi mengubah isi BKD dosen terkait → invalidasi TTE aktif.
    const affected = new Set<number>([dosenPengampuId]);
    if (active?.dosenPengampuId) affected.add(active.dosenPengampuId);
    if (ctx.instrukturId) affected.add(ctx.instrukturId);
    if (active?.instrukturId) affected.add(active.instrukturId);
    const reason = 'Distribusi kredit BAP praktikum berubah. BKD perlu ditandatangani ulang.';
    for (const dosenId of affected) {
      await BkdSignatureService.invalidate(dosenId, periodeId, actorUserId, reason);
    }

    return BkdDistribusiService.list(periodeId, user);
  }

  static async revoke(opts: {
    distribusiId: number;
    actorUserId: number;
    user: UserPayload;
  }): Promise<BkdDistribusiItem[]> {
    const { distribusiId, actorUserId, user } = opts;
    const [row] = await db
      .select({
        id: bkdDistribusiBap.id,
        periodeId: bkdDistribusiBap.periodeId,
        rombelPraktikumId: bkdDistribusiBap.rombelPraktikumId,
        dosenPengampuId: bkdDistribusiBap.dosenPengampuId,
        instrukturId: bkdDistribusiBap.instrukturId,
        status: bkdDistribusiBap.status,
        kelasId: bkdDistribusiBap.kelasKuliahId,
      })
      .from(bkdDistribusiBap)
      .where(eq(bkdDistribusiBap.id, distribusiId))
      .limit(1);
    if (!row) throw new Error('Distribusi BAP tidak ditemukan.');
    if (row.status === 'DICABUT') return BkdDistribusiService.list(row.periodeId, user);

    const [kelasMk] = await db
      .select({ programStudiId: mataKuliah.programStudiId })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .where(eq(kelasKuliah.id, row.kelasId))
      .limit(1);
    const allowed = await ProdiScopeService.canAccessProdi(user, kelasMk?.programStudiId ?? null);
    if (!allowed) throw new Error('Akses ditolak. Distribusi berada di luar lingkup prodi Anda.');

    const now = new Date();
    await db
      .update(bkdDistribusiBap)
      .set({ status: 'DICABUT', dicabutBy: actorUserId, dicabutAt: now, updatedAt: now })
      .where(eq(bkdDistribusiBap.id, distribusiId));

    const affected = new Set<number>([row.dosenPengampuId]);
    if (row.instrukturId) affected.add(row.instrukturId);
    const reason = 'Distribusi kredit BAP praktikum dicabut. BKD perlu ditandatangani ulang.';
    for (const dosenId of affected) {
      await BkdSignatureService.invalidate(dosenId, row.periodeId, actorUserId, reason);
    }

    return BkdDistribusiService.list(row.periodeId, user);
  }
}
