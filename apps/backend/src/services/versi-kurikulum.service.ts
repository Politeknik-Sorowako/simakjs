import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { kurikulum, programStudi, users, versiKurikulum, versiKurikulumStatusLog } from '../models/schema';
import { db } from '../utils/db';
import { DocumentSignatureService } from './document-signature.service';
import { ObeReportService } from './obe-report.service';

export type VersiStatus = 'draft' | 'diajukan' | 'diperiksa' | 'disetujui' | 'ditolak' | 'dibatalkan';

export class VersiKurikulumService {
  static async getList(kurikulumId?: number, prodiId?: number) {
    const conditions = [];
    if (kurikulumId) conditions.push(eq(versiKurikulum.kurikulumId, kurikulumId));
    if (prodiId) conditions.push(eq(versiKurikulum.programStudiId, prodiId));
    return db.query.versiKurikulum.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      orderBy: (v, { desc }) => [desc(v.createdAt)],
      columns: {
        snapshotJson: false,
      },
    });
  }

  static async getById(id: number) {
    return db.query.versiKurikulum.findFirst({
      where: eq(versiKurikulum.id, id),
      with: {
        statusLog: {
          orderBy: (l, { desc }) => [desc(l.createdAt)],
        },
      },
    });
  }

  static async getKurikulumProdiId(kurikulumId: number): Promise<number | null> {
    const row = await db.query.kurikulum.findFirst({
      where: eq(kurikulum.id, kurikulumId),
      columns: { programStudiId: true },
    });
    return row?.programStudiId ?? null;
  }

  static async getVersiProdiId(versiId: number): Promise<number | null> {
    const row = await db.query.versiKurikulum.findFirst({
      where: eq(versiKurikulum.id, versiId),
      columns: { programStudiId: true },
    });
    return row?.programStudiId ?? null;
  }

  static async createDraft(data: { kurikulumId: number; nomor?: string; catatanPengajuan?: string }, userId?: number) {
    const kur = await db.query.kurikulum.findFirst({ where: eq(kurikulum.id, data.kurikulumId) });
    if (!kur) throw new Error('Kurikulum tidak ditemukan');

    const existingActive = await db.query.versiKurikulum.findFirst({
      where: and(
        eq(versiKurikulum.kurikulumId, data.kurikulumId),
        inArray(versiKurikulum.status, ['draft', 'diajukan', 'diperiksa']),
      ),
    });
    if (existingActive) throw new Error('Masih ada versi draft/diajukan aktif untuk kurikulum ini');

    let nomor = data.nomor?.trim();
    if (!nomor) {
      const existing = await db.query.versiKurikulum.findMany({
        where: eq(versiKurikulum.kurikulumId, data.kurikulumId),
      });
      nomor = `${kur.kode}-R${existing.length + 1}`;
    }

    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(versiKurikulum)
        .values({
          kurikulumId: data.kurikulumId,
          programStudiId: kur.programStudiId,
          nomor,
          status: 'draft',
          catatanPengajuan: data.catatanPengajuan,
          diajukanOleh: userId ?? null,
        })
        .returning();

      await tx.insert(versiKurikulumStatusLog).values({
        versiKurikulumId: created.id,
        dariStatus: null,
        keStatus: 'draft',
        alasan: data.catatanPengajuan,
        olehUserId: userId ?? null,
      });

      return created;
    });
  }

  static async ajukan(id: number, userId?: number, catatan?: string) {
    const versi = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, id) });
    if (!versi) throw new Error('Versi kurikulum tidak ditemukan');
    if (versi.status !== 'draft') throw new Error('Hanya versi berstatus draft yang dapat diajukan');

    const kur = await db.query.kurikulum.findFirst({ where: eq(kurikulum.id, versi.kurikulumId) });
    const snapshot = await ObeReportService.getObeMap(versi.programStudiId, kur?.semesterMulai);

    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(versiKurikulum)
        .set({
          status: 'diajukan',
          snapshotJson: snapshot,
          catatanPengajuan: catatan ?? versi.catatanPengajuan,
          diajukanOleh: userId ?? versi.diajukanOleh,
          diajukanAt: new Date(),
        })
        .where(and(eq(versiKurikulum.id, id), eq(versiKurikulum.status, 'draft')))
        .returning();
      if (!updated) throw new Error('Versi kurikulum sudah berubah status');

      await tx.insert(versiKurikulumStatusLog).values({
        versiKurikulumId: id,
        dariStatus: versi.status,
        keStatus: 'diajukan',
        alasan: catatan,
        olehUserId: userId ?? null,
      });

      return updated;
    });
  }

  static async setujui(id: number, userId?: number, catatan?: string) {
    const versi = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, id) });
    if (!versi) throw new Error('Versi kurikulum tidak ditemukan');
    if (versi.status !== 'diajukan' && versi.status !== 'diperiksa') {
      throw new Error('Hanya versi berstatus diajukan/diperiksa yang dapat disetujui');
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(versiKurikulum)
        .set({
          status: 'disetujui',
          disetujuiOleh: userId ?? null,
          disetujuiAt: new Date(),
        })
        .where(and(eq(versiKurikulum.id, id), inArray(versiKurikulum.status, ['diajukan', 'diperiksa'])))
        .returning();
      if (!row) throw new Error('Versi kurikulum sudah berubah status');

      // Versi disetujui mengunci kurikulum sebagai acuan resmi.
      await tx.update(kurikulum).set({ isAktif: true, isLocked: true }).where(eq(kurikulum.id, versi.kurikulumId));

      await tx.insert(versiKurikulumStatusLog).values({
        versiKurikulumId: id,
        dariStatus: versi.status,
        keStatus: 'disetujui',
        alasan: catatan,
        olehUserId: userId ?? null,
      });

      return row;
    });

    // Paraf TTE QR (opsional/best-effort) setelah commit transaksi status.
    if (userId) {
      try {
        const [kurRow, prodiRow, signerRow] = await Promise.all([
          db.query.kurikulum.findFirst({ where: eq(kurikulum.id, versi.kurikulumId) }),
          db.query.programStudi.findFirst({ where: eq(programStudi.id, versi.programStudiId) }),
          db.select().from(users).where(eq(users.id, userId)).limit(1),
        ]);
        const signer = signerRow[0];
        if (kurRow && prodiRow && signer) {
          const snapshot = versi.snapshotJson as {
            cpl?: unknown[];
            cpmk?: unknown[];
            profilLulusan?: unknown[];
            rps?: unknown[];
          } | null;
          const signed = await DocumentSignatureService.signVersiKurikulum(
            id,
            {
              nomor: versi.nomor,
              kurikulumId: kurRow.id,
              kurikulumKode: kurRow.kode,
              kurikulumNama: kurRow.nama,
              prodiId: prodiRow.id,
              prodiNama: prodiRow.nama,
              snapshotSummary: snapshot
                ? {
                    jumlahCpl: snapshot.cpl?.length ?? 0,
                    jumlahCpmk: snapshot.cpmk?.length ?? 0,
                    jumlahProfilLulusan: snapshot.profilLulusan?.length ?? 0,
                    jumlahRps: snapshot.rps?.length ?? 0,
                  }
                : undefined,
            },
            {
              userId: signer.id,
              nama: signer.nama || signer.email,
              jabatan: 'Wakil Direktur I Bidang Akademik',
            },
          );
          if (signed.verifyUuid) {
            const [signedRow] = await db
              .update(versiKurikulum)
              .set({ tteUuid: signed.verifyUuid })
              .where(eq(versiKurikulum.id, id))
              .returning();
            if (signedRow) return signedRow;
          }
        }
      } catch (err: unknown) {
        console.warn('[versi-kurikulum] Paraf TTE dilewati:', err instanceof Error ? err.message : String(err));
      }
    }

    return updated;
  }

  static async tolak(id: number, userId: number | undefined, alasan: string) {
    const reason = alasan?.trim();
    if (!reason || reason.length < 5) throw new Error('Alasan penolakan wajib diisi (minimal 5 karakter)');
    const versi = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, id) });
    if (!versi) throw new Error('Versi kurikulum tidak ditemukan');
    if (versi.status !== 'diajukan' && versi.status !== 'diperiksa') {
      throw new Error('Hanya versi berstatus diajukan/diperiksa yang dapat ditolak');
    }

    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(versiKurikulum)
        .set({ status: 'ditolak', alasanTolak: reason })
        .where(and(eq(versiKurikulum.id, id), inArray(versiKurikulum.status, ['diajukan', 'diperiksa'])))
        .returning();
      if (!updated) throw new Error('Versi kurikulum sudah berubah status');

      await tx.insert(versiKurikulumStatusLog).values({
        versiKurikulumId: id,
        dariStatus: versi.status,
        keStatus: 'ditolak',
        alasan: reason,
        olehUserId: userId ?? null,
      });

      return updated;
    });
  }

  static async batalkan(id: number, userId?: number, alasan?: string) {
    const versi = await db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, id) });
    if (!versi) throw new Error('Versi kurikulum tidak ditemukan');
    if (versi.status === 'disetujui' || versi.status === 'dibatalkan') {
      throw new Error('Versi disetujui/dibatalkan tidak dapat dibatalkan');
    }

    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(versiKurikulum)
        .set({ status: 'dibatalkan', alasanTolak: alasan?.trim() || versi.alasanTolak })
        .where(and(eq(versiKurikulum.id, id), notInArray(versiKurikulum.status, ['disetujui', 'dibatalkan'])))
        .returning();
      if (!updated) throw new Error('Versi kurikulum sudah berubah status');

      await tx.insert(versiKurikulumStatusLog).values({
        versiKurikulumId: id,
        dariStatus: versi.status,
        keStatus: 'dibatalkan',
        alasan,
        olehUserId: userId ?? null,
      });

      return updated;
    });
  }

  static async compare(idA: number, idB: number) {
    const [a, b] = await Promise.all([
      db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, idA) }),
      db.query.versiKurikulum.findFirst({ where: eq(versiKurikulum.id, idB) }),
    ]);
    if (!a || !b) throw new Error('Versi kurikulum tidak ditemukan');

    type SnapshotItem = { id: number; kode?: string; mkKode?: string | null };
    type Snapshot = Partial<Record<'profilLulusan' | 'cpl' | 'cpmk' | 'rps', SnapshotItem[]>>;
    const sa = (a.snapshotJson ?? null) as Snapshot | null;
    const sb = (b.snapshotJson ?? null) as Snapshot | null;
    if (!sa || !sb) throw new Error('Bandingkan hanya berlaku untuk versi yang sudah memiliki snapshot');

    const diffLevel = (key: 'profilLulusan' | 'cpl' | 'cpmk' | 'rps') => {
      const listA = sa[key] ?? [];
      const listB = sb[key] ?? [];
      const mapA = new Map(listA.map((x) => [x.id, x]));
      const label = (x: SnapshotItem) => x.kode ?? x.mkKode ?? String(x.id);
      return {
        added: listB.filter((x) => !mapA.has(x.id)).map(label),
        removed: listA.filter((x) => !listB.some((y) => y.id === x.id)).map(label),
        changed: listB
          .filter((x) => {
            const prev = mapA.get(x.id);
            return prev && JSON.stringify(prev) !== JSON.stringify(x);
          })
          .map(label),
      };
    };

    return {
      a: { id: a.id, nomor: a.nomor, status: a.status },
      b: { id: b.id, nomor: b.nomor, status: b.status },
      diff: {
        profilLulusan: diffLevel('profilLulusan'),
        cpl: diffLevel('cpl'),
        cpmk: diffLevel('cpmk'),
        rps: diffLevel('rps'),
      },
    };
  }
}
