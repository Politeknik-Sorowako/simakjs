import { and, count, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import { mahasiswa, pengajuanCuti, periodeAkademik } from '../models/schema';
import { db } from '../utils/db';
import { LampiranStatusService } from './lampiran-status.service';

const lampiranMeta = {
  columns: { id: true, jenis: true, fileName: true, fileSize: true, fileType: true, keterangan: true, createdAt: true },
} as const;

export interface UpdateCutiDto {
  periodeId?: string;
  alasan?: string;
  semesterMulaiCuti?: string | null;
  semesterBerakhirCuti?: string | null;
  noSuratIzin?: string | null;
  tanggalSuratIzin?: string | null;
  catatan?: string | null;
}

export interface CreateCutiDto {
  mahasiswaId: number;
  periodeId: string;
  alasan: string;
  semesterMulaiCuti?: string;
  semesterBerakhirCuti?: string;
}

export class CutiService {
  static hitungSemesterBerakhir(mulai: string): string {
    const tahun = parseInt(mulai.slice(0, 4), 10);
    const semester = parseInt(mulai.slice(4), 10);
    if (semester === 1) return `${tahun}2`;
    return `${tahun + 1}1`;
  }

  static hitungSemesterBerikutnya(kode: string): string {
    return CutiService.hitungSemesterBerakhir(kode);
  }

  private static async ensurePeriodeExists(periodeId: string) {
    if (!/^\d{4}[12]$/.test(periodeId)) return;
    const found = await db.query.periodeAkademik.findFirst({ where: eq(periodeAkademik.id, periodeId) });
    if (found) return;
    const tahun = parseInt(periodeId.slice(0, 4), 10);
    const currentYear = new Date().getFullYear();
    // Batasi auto-create maksimal rentang wajar [2015 .. currentYear + 5] agar input kode tahun ekstrem tidak mengotori master periode.
    if (tahun < 2015 || tahun > currentYear + 5) {
      throw new Error(
        `Periode akademik ${periodeId} belum terdaftar atau berada di luar rentang tahun akademik aktif.`,
      );
    }
    const semLabel = periodeId.slice(4) === '1' ? 'Ganjil' : 'Genap';
    await db
      .insert(periodeAkademik)
      .values({ id: periodeId, nama: `${tahun}/${tahun + 1} ${semLabel}`, aktif: false })
      .onConflictDoNothing();
  }

  static async create(data: CreateCutiDto) {
    await CutiService.ensurePeriodeExists(data.periodeId);
    const existing = await db.query.pengajuanCuti.findFirst({
      where: and(eq(pengajuanCuti.mahasiswaId, data.mahasiswaId), eq(pengajuanCuti.periodeId, data.periodeId)),
    });

    if (existing) {
      throw new Error('Anda sudah mengajukan cuti pada periode akademik ini.');
    }

    const semesterMulai = data.semesterMulaiCuti || data.periodeId;
    const semesterBerakhir = data.semesterBerakhirCuti || CutiService.hitungSemesterBerakhir(semesterMulai);
    if (semesterBerakhir < semesterMulai) {
      throw new Error('Semester berakhir tidak boleh sebelum semester mulai.');
    }

    const [newCuti] = await db
      .insert(pengajuanCuti)
      .values({
        mahasiswaId: data.mahasiswaId,
        periodeId: data.periodeId,
        alasan: data.alasan,
        status: 'pending',
        semesterMulaiCuti: semesterMulai,
        semesterBerakhirCuti: semesterBerakhir,
      })
      .returning();

    return newCuti;
  }

  static async update(id: number, data: UpdateCutiDto) {
    const cuti = await db.query.pengajuanCuti.findFirst({ where: eq(pengajuanCuti.id, id) });
    if (!cuti) throw new Error('Pengajuan cuti tidak ditemukan.');

    if (data.periodeId && data.periodeId !== cuti.periodeId) {
      const dup = await db.query.pengajuanCuti.findFirst({
        where: and(eq(pengajuanCuti.mahasiswaId, cuti.mahasiswaId), eq(pengajuanCuti.periodeId, data.periodeId)),
      });
      if (dup) throw new Error('Mahasiswa sudah memiliki catatan cuti pada periode tersebut.');
    }

    const mulai = data.semesterMulaiCuti === undefined ? cuti.semesterMulaiCuti : data.semesterMulaiCuti;
    let berakhir = data.semesterBerakhirCuti === undefined ? cuti.semesterBerakhirCuti : data.semesterBerakhirCuti;
    if (mulai && !berakhir) berakhir = CutiService.hitungSemesterBerakhir(mulai);
    if (mulai && berakhir && berakhir < mulai) {
      throw new Error('Semester berakhir tidak boleh sebelum semester mulai.');
    }

    const [updated] = await db
      .update(pengajuanCuti)
      .set({
        periodeId: data.periodeId ?? cuti.periodeId,
        alasan: data.alasan ?? cuti.alasan,
        semesterMulaiCuti: mulai,
        semesterBerakhirCuti: berakhir,
        noSuratIzin: data.noSuratIzin === undefined ? cuti.noSuratIzin : data.noSuratIzin,
        tanggalSuratIzin: data.tanggalSuratIzin === undefined ? cuti.tanggalSuratIzin : data.tanggalSuratIzin,
        catatan: data.catatan === undefined ? cuti.catatan : data.catatan,
        updatedAt: new Date(),
      })
      .where(eq(pengajuanCuti.id, id))
      .returning();
    return updated;
  }

  static async inputByAdmin(data: {
    mahasiswaId: number;
    periodeId: string;
    alasan: string;
    semesterMulaiCuti?: string;
    semesterBerakhirCuti?: string;
    noSuratIzin?: string;
    tanggalSuratIzin?: string;
  }) {
    await CutiService.ensurePeriodeExists(data.periodeId);
    const existing = await db.query.pengajuanCuti.findFirst({
      where: and(eq(pengajuanCuti.mahasiswaId, data.mahasiswaId), eq(pengajuanCuti.periodeId, data.periodeId)),
    });

    if (existing) {
      throw new Error('Mahasiswa sudah memiliki catatan cuti pada periode ini.');
    }

    const semesterMulai = data.semesterMulaiCuti || data.periodeId;
    const semesterBerakhir = data.semesterBerakhirCuti || CutiService.hitungSemesterBerakhir(semesterMulai);
    if (semesterBerakhir < semesterMulai) {
      throw new Error('Semester berakhir tidak boleh sebelum semester mulai.');
    }

    return await db.transaction(async (tx) => {
      // Tutup catatan cuti lama yang masih berstatus disetujui_prodi agar hanya 1 cuti aktif pada satu waktu
      await tx
        .update(pengajuanCuti)
        .set({ status: 'kembali_aktif', updatedAt: new Date() })
        .where(and(eq(pengajuanCuti.mahasiswaId, data.mahasiswaId), eq(pengajuanCuti.status, 'disetujui_prodi')));

      const [newCuti] = await tx
        .insert(pengajuanCuti)
        .values({
          mahasiswaId: data.mahasiswaId,
          periodeId: data.periodeId,
          alasan: data.alasan,
          status: 'disetujui_prodi',
          semesterMulaiCuti: semesterMulai,
          semesterBerakhirCuti: semesterBerakhir,
          noSuratIzin: data.noSuratIzin,
          tanggalSuratIzin: data.tanggalSuratIzin,
        })
        .returning();

      await tx.update(mahasiswa).set({ status: 'cuti' }).where(eq(mahasiswa.id, data.mahasiswaId));

      return newCuti;
    });
  }

  static async getAll(params: {
    page?: number;
    limit?: number;
    periodeId?: string;
    status?: string;
    mahasiswaId?: number;
    dosenPaId?: number;
  }) {
    const page = params.page || 1;
    const limit = params.limit || 10;
    const offset = (page - 1) * limit;

    const data = await db.query.pengajuanCuti.findMany({
      where: (table, { eq, and: andFn }) => {
        const conds = [];
        if (params.periodeId) conds.push(eq(table.periodeId, params.periodeId));
        if (params.status) conds.push(eq(table.status, params.status));
        if (params.mahasiswaId) conds.push(eq(table.mahasiswaId, params.mahasiswaId));
        return conds.length > 0 ? andFn(...conds) : undefined;
      },
      limit,
      offset,
      orderBy: [desc(pengajuanCuti.createdAt)],
      with: {
        mahasiswa: {
          with: {
            programStudi: true,
            dosenPa: true,
          },
        },
        periodeAkademik: true,
        lampiran: lampiranMeta,
      },
    });

    let filteredData = data;
    if (params.dosenPaId) {
      filteredData = data.filter((d) => d.mahasiswa?.dosenPaId === params.dosenPaId);
    }

    const total = filteredData.length;
    const totalPages = Math.ceil(total / limit);

    return {
      data: filteredData,
      meta: { total, page, limit, totalPages },
    };
  }

  static async getMahasiswaCuti(params: {
    page?: number;
    limit?: number;
    search?: string;
    periodeId?: string;
    dosenPaId?: number;
    prodiIds?: number[];
  }) {
    const page = params.page || 1;
    const limit = params.limit || 10;
    const offset = (page - 1) * limit;

    const conditions = [eq(mahasiswa.status, 'cuti')];

    if (params.search) {
      conditions.push(or(like(mahasiswa.nama, `%${params.search}%`), like(mahasiswa.nim, `%${params.search}%`))!);
    }
    if (params.dosenPaId !== undefined) {
      conditions.push(eq(mahasiswa.dosenPaId, params.dosenPaId));
    }
    if (params.prodiIds && params.prodiIds.length > 0) {
      conditions.push(inArray(mahasiswa.programStudiId, params.prodiIds));
    }

    if (params.periodeId) {
      // Evaluasi terhadap catatan cuti aktif terbaru (disetujui_prodi) milik mahasiswa:
      // hanya tampilkan pada periode mulai cuti dan sesudahnya (termasuk semester masuk kembali),
      // dan sembunyikan pada semester sebelum masa mulai cuti aktif tersebut.
      conditions.push(
        sql`(
          NOT EXISTS (
            SELECT 1 FROM pengajuan_cuti pc_any
            WHERE pc_any.mahasiswa_id = ${mahasiswa.id}
              AND pc_any.status = 'disetujui_prodi'
          )
          OR COALESCE(
            (
              SELECT COALESCE(pc.semester_mulai_cuti, pc.periode_id)
              FROM pengajuan_cuti pc
              WHERE pc.mahasiswa_id = ${mahasiswa.id}
                AND pc.status = 'disetujui_prodi'
              ORDER BY pc.created_at DESC, pc.id DESC
              LIMIT 1
            ),
            ''
          ) <= ${params.periodeId}
        )`,
      );
    }

    const mahasiswaData = await db.query.mahasiswa.findMany({
      where: and(...conditions),
      limit,
      offset,
      orderBy: [desc(mahasiswa.updatedAt)],
      with: {
        programStudi: true,
        dosenPa: true,
        pengajuanCuti: {
          with: {
            periodeAkademik: true,
            lampiran: lampiranMeta,
          },
          orderBy: [
            sql`CASE WHEN ${pengajuanCuti.status} = 'disetujui_prodi' THEN 0 ELSE 1 END`,
            desc(pengajuanCuti.createdAt),
          ],
          limit: 1,
        },
      },
    });

    const [{ count: total }] = await db
      .select({ count: count() })
      .from(mahasiswa)
      .where(and(...conditions));

    const totalPages = Math.ceil(total / limit);

    return {
      data: mahasiswaData,
      meta: { total, page, limit, totalPages },
    };
  }

  static async getById(id: number) {
    return (
      (await db.query.pengajuanCuti.findFirst({
        where: eq(pengajuanCuti.id, id),
        with: {
          mahasiswa: {
            with: {
              programStudi: true,
              dosenPa: true,
            },
          },
          periodeAkademik: true,
          lampiran: lampiranMeta,
        },
      })) || null
    );
  }

  static async approve(
    id: number,
    roles: string | string[],
    userRefId: number | null,
    payload: {
      action: 'approve' | 'reject';
      catatan?: string;
      noSuratIzin?: string;
      tanggalSuratIzin?: string;
      semesterMulaiCuti?: string;
      semesterBerakhirCuti?: string;
    },
  ) {
    const cuti = await this.getById(id);
    if (!cuti) {
      throw new Error('Pengajuan cuti tidak ditemukan.');
    }

    const roleSet = new Set(Array.isArray(roles) ? roles : [roles]);
    const isFinalApprover =
      roleSet.has('super_admin') || roleSet.has('admin') || roleSet.has('prodi') || roleSet.has('kaprodi');
    const isFinanceApprover = roleSet.has('keuangan');
    const isPaApprover = roleSet.has('dosen');

    let nextStatus = cuti.status;
    let nextMulai = cuti.semesterMulaiCuti;
    let nextBerakhir = cuti.semesterBerakhirCuti;

    if (payload.action === 'reject') {
      nextStatus = 'ditolak';
    } else if (cuti.status === 'pending' && isPaApprover) {
      if (userRefId && cuti.mahasiswa?.dosenPaId && cuti.mahasiswa.dosenPaId !== userRefId && !isFinalApprover) {
        throw new Error('Anda bukan Dosen PA dari mahasiswa ini.');
      }
      nextStatus = 'disetujui_pa';
    } else if (cuti.status === 'disetujui_pa' && isFinanceApprover) {
      nextStatus = 'disetujui_keuangan';
    } else if (cuti.status === 'disetujui_keuangan' && isFinalApprover) {
      if (!payload.noSuratIzin || !payload.tanggalSuratIzin) {
        throw new Error('Nomor surat dan tanggal surat izin cuti wajib diisi.');
      }
      nextMulai = payload.semesterMulaiCuti || cuti.semesterMulaiCuti || cuti.periodeId;
      nextBerakhir =
        payload.semesterBerakhirCuti || cuti.semesterBerakhirCuti || CutiService.hitungSemesterBerakhir(nextMulai);
      if (nextBerakhir < nextMulai) {
        throw new Error('Semester berakhir tidak boleh sebelum semester mulai.');
      }
      nextStatus = 'disetujui_prodi';
    } else if (isPaApprover && !isFinanceApprover && !isFinalApprover) {
      throw new Error('Hanya pengajuan berstatus PENDING yang dapat disetujui Dosen PA.');
    } else if (isFinanceApprover && !isFinalApprover) {
      throw new Error('Hanya pengajuan berstatus DISETUJUI DOSEN PA yang dapat diverifikasi Keuangan.');
    } else if (isFinalApprover) {
      throw new Error('Hanya pengajuan berstatus DISETUJUI KEUANGAN yang dapat disetujui Prodi/Admin.');
    } else {
      throw new Error('Role Anda tidak memiliki akses untuk persetujuan ini.');
    }

    return await db.transaction(async (tx) => {
      if (nextStatus === 'disetujui_prodi') {
        await tx
          .update(pengajuanCuti)
          .set({ status: 'kembali_aktif', updatedAt: new Date() })
          .where(
            and(
              eq(pengajuanCuti.mahasiswaId, cuti.mahasiswaId),
              eq(pengajuanCuti.status, 'disetujui_prodi'),
              sql`${pengajuanCuti.id} <> ${id}`,
            ),
          );
      }

      const [updated] = await tx
        .update(pengajuanCuti)
        .set({
          status: nextStatus,
          catatan: payload.catatan || cuti.catatan,
          noSuratIzin: payload.noSuratIzin || cuti.noSuratIzin,
          tanggalSuratIzin: payload.tanggalSuratIzin ? payload.tanggalSuratIzin : cuti.tanggalSuratIzin,
          semesterMulaiCuti: nextMulai,
          semesterBerakhirCuti: nextBerakhir,
          updatedAt: new Date(),
        })
        .where(eq(pengajuanCuti.id, id))
        .returning();

      if (nextStatus === 'disetujui_prodi') {
        await tx.update(mahasiswa).set({ status: 'cuti' }).where(eq(mahasiswa.id, cuti.mahasiswaId));
      }

      return updated;
    });
  }

  static async perpanjang(
    id: number,
    payload: {
      semesterBerakhirBaru: string;
      noSuratIzin?: string | null;
      tanggalSuratIzin?: string | null;
      catatan?: string | null;
    },
  ) {
    const cuti = await this.getById(id);
    if (!cuti) {
      throw new Error('Pengajuan cuti tidak ditemukan.');
    }

    if (cuti.status !== 'disetujui_prodi') {
      throw new Error('Hanya cuti yang sedang aktif (disetujui final) yang dapat diperpanjang.');
    }

    const mulaiEfektif = cuti.semesterMulaiCuti || cuti.periodeId;
    const berakhirSaatIni = cuti.semesterBerakhirCuti || mulaiEfektif;

    if (payload.semesterBerakhirBaru <= berakhirSaatIni) {
      throw new Error(
        `Semester berakhir baru (${payload.semesterBerakhirBaru}) harus setelah semester berakhir saat ini (${berakhirSaatIni}).`,
      );
    }

    const catatanGabungan = payload.catatan?.trim()
      ? cuti.catatan
        ? `${cuti.catatan}\n[Perpanjangan ${berakhirSaatIni} → ${payload.semesterBerakhirBaru}]: ${payload.catatan.trim()}`
        : `[Perpanjangan ${berakhirSaatIni} → ${payload.semesterBerakhirBaru}]: ${payload.catatan.trim()}`
      : cuti.catatan;

    const [updated] = await db
      .update(pengajuanCuti)
      .set({
        semesterMulaiCuti: mulaiEfektif,
        semesterBerakhirCuti: payload.semesterBerakhirBaru,
        noSuratIzin:
          payload.noSuratIzin !== undefined && payload.noSuratIzin !== null ? payload.noSuratIzin : cuti.noSuratIzin,
        tanggalSuratIzin:
          payload.tanggalSuratIzin !== undefined && payload.tanggalSuratIzin !== null
            ? payload.tanggalSuratIzin
            : cuti.tanggalSuratIzin,
        catatan: catatanGabungan,
        updatedAt: new Date(),
      })
      .where(eq(pengajuanCuti.id, id))
      .returning();

    await db.update(mahasiswa).set({ status: 'cuti' }).where(eq(mahasiswa.id, cuti.mahasiswaId));

    return updated;
  }

  static async aktifKembali(id: number) {
    const cuti = await this.getById(id);
    if (!cuti) {
      throw new Error('Pengajuan cuti tidak ditemukan.');
    }

    if (cuti.status !== 'disetujui_prodi') {
      throw new Error('Hanya pengajuan cuti yang sudah disetujui final yang dapat diaktifkan kembali.');
    }

    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(pengajuanCuti)
        .set({
          status: 'kembali_aktif',
          updatedAt: new Date(),
        })
        .where(eq(pengajuanCuti.id, id))
        .returning();

      await tx.update(mahasiswa).set({ status: 'aktif' }).where(eq(mahasiswa.id, cuti.mahasiswaId));

      return updated;
    });
  }

  static async delete(id: number, mahasiswaId?: number, isAdmin?: boolean) {
    const cuti = await this.getById(id);
    if (!cuti) {
      throw new Error('Pengajuan cuti tidak ditemukan.');
    }

    if (mahasiswaId && cuti.mahasiswaId !== mahasiswaId && !isAdmin) {
      throw new Error('Anda tidak memiliki akses untuk menghapus pengajuan ini.');
    }

    if (!isAdmin && cuti.status !== 'pending') {
      throw new Error('Hanya pengajuan berstatus PENDING yang dapat dihapus.');
    }

    if (cuti.status === 'disetujui_prodi') {
      await db.update(mahasiswa).set({ status: 'aktif' }).where(eq(mahasiswa.id, cuti.mahasiswaId));
    }

    const cleanupFiles = await LampiranStatusService.removeFilesForParent({ type: 'cuti', id });
    const [deleted] = await db.delete(pengajuanCuti).where(eq(pengajuanCuti.id, id)).returning();
    await cleanupFiles();

    return deleted;
  }
}
