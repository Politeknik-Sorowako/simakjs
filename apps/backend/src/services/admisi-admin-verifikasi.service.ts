import { and, desc, eq, sql } from 'drizzle-orm';
import {
  admissionSessions,
  applicantDocuments,
  applicationLogs,
  applicationProdiChoices,
  applicationReportGrades,
  applications,
  applicationTransferRequests,
  documentRequirements,
  programStudi,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import { AdmisiStageService } from './admisi-stage.service';

export class AdmisiAdminVerifikasiService {
  /**
   * Mengambil daftar pendaftar untuk menu Verifikasi Administrasi & UKT
   */
  static async getVerifikasiList(filters: {
    sessionId?: number;
    status?: string;
    uktKategori?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const conditions = [];

    if (filters.sessionId) conditions.push(eq(applications.sessionId, filters.sessionId));
    // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
    if (filters.status) conditions.push(eq(applications.status, filters.status as any));
    if (filters.uktKategori) conditions.push(eq(applications.uktKategori, filters.uktKategori));
    if (filters.search) {
      conditions.push(
        sql`(${applications.namaLengkap} ILIKE ${`%${filters.search}%`} OR ${applications.noPendaftar} ILIKE ${`%${filters.search}%`} OR ${applications.nik} ILIKE ${`%${filters.search}%`})`,
      );
    }

    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 20, 100);
    const offset = (page - 1) * limit;

    const data = await db
      .select({
        id: applications.id,
        noPendaftar: applications.noPendaftar,
        namaLengkap: applications.namaLengkap,
        nik: applications.nik,
        email: users.email,
        telepon: applications.telepon,
        noHp: applications.noHp,
        status: applications.status,
        prodiPilihan1: applications.prodiPilihan1,
        prodiPilihan2: applications.prodiPilihan2,
        uktKategori: applications.uktKategori,
        uktNominal: applications.uktNominal,
        catatanUkt: applications.catatanUkt,
        catatanAdmin: applications.catatanAdmin,
        adminPjId: applications.adminPjId,
        createdAt: applications.createdAt,
      })
      .from(applications)
      .innerJoin(users, eq(applications.userId, users.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(applications.createdAt))
      .offset(offset)
      .limit(limit);

    const [countResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(applications)
      .where(conditions.length ? and(...conditions) : undefined);

    return {
      data,
      meta: {
        total: Number(countResult.count),
        page,
        limit,
        totalPages: Math.ceil(Number(countResult.count) / limit),
      },
    };
  }

  /**
   * Verifikasi Administrasi & Penetapan UKT oleh Admin
   */
  static async verifyAdministrasiDanUkt(
    applicationId: number,
    adminId: number,
    data: {
      status?: string;
      uktKategori?: string;
      uktNominal?: number;
      catatanUkt?: string;
      catatanAdmin?: string;
    },
  ) {
    const [app] = await db.select().from(applications).where(eq(applications.id, applicationId)).limit(1);

    if (!app) throw new Error('Pendaftaran tidak ditemukan');

    const patch: Record<string, unknown> = {
      adminPjId: adminId,
    };

    if (data.status) patch.status = data.status;
    if (data.uktKategori !== undefined) patch.uktKategori = data.uktKategori;
    if (data.uktNominal !== undefined) {
      patch.uktNominal = data.uktNominal !== null ? String(data.uktNominal) : null;
    }
    if (data.catatanUkt !== undefined) patch.catatanUkt = data.catatanUkt;
    if (data.catatanAdmin !== undefined) patch.catatanAdmin = data.catatanAdmin;

    const [updated] = await db.update(applications).set(patch).where(eq(applications.id, applicationId)).returning();

    await db.insert(applicationLogs).values({
      applicationId,
      // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
      statusFrom: app.status as any,
      // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
      statusTo: (data.status || app.status) as any,
      message: `Verifikasi Administrasi & UKT diupdate oleh Admin (UKT: ${data.uktKategori || '-'}). ${data.catatanAdmin || ''}`,
      createdBy: adminId,
    });

    return updated;
  }

  /**
   * Mengambil daftar nilai rapor yang diinput admin
   */
  static async getApplicationReportGrades(applicationId: number) {
    return db
      .select()
      .from(applicationReportGrades)
      .where(eq(applicationReportGrades.applicationId, applicationId))
      .orderBy(applicationReportGrades.id);
  }

  /**
   * Menyimpan / memperbarui daftar nilai rapor oleh admin
   */
  static async saveApplicationReportGrades(
    applicationId: number,
    adminId: number,
    grades: Array<{
      namaMapel: string;
      semester?: number;
      nilai: number;
      catatan?: string;
    }>,
  ) {
    const [app] = await db.select().from(applications).where(eq(applications.id, applicationId)).limit(1);
    if (!app) throw new Error('Pendaftaran tidak ditemukan');

    return db.transaction(async (tx) => {
      // Hapus nilai rapor lama untuk pendaftaran ini
      await tx.delete(applicationReportGrades).where(eq(applicationReportGrades.applicationId, applicationId));

      if (grades.length > 0) {
        await tx.insert(applicationReportGrades).values(
          grades.map((g) => ({
            applicationId,
            namaMapel: g.namaMapel.trim(),
            semester: g.semester || 1,
            nilai: String(g.nilai),
            catatan: g.catatan || null,
          })),
        );

        // Update juga nilai ringkasan legacy bila ada mapel standar
        const patchApp: Record<string, unknown> = {};
        for (const g of grades) {
          const mapelLower = g.namaMapel.toLowerCase();
          if (mapelLower.includes('matematika') || mapelLower.includes('mtk')) {
            patchApp.nilaiRaporMtk = String(g.nilai);
          } else if (mapelLower.includes('inggris')) {
            patchApp.nilaiRaporBing = String(g.nilai);
          } else if (mapelLower.includes('indonesia')) {
            patchApp.nilaiRaporBind = String(g.nilai);
          }
        }
        if (Object.keys(patchApp).length > 0) {
          await tx.update(applications).set(patchApp).where(eq(applications.id, applicationId));
        }
      }

      await tx.insert(applicationLogs).values({
        applicationId,
        // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
        statusFrom: app.status as any,
        // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
        statusTo: app.status as any,
        message: `Admin memperbarui ${grades.length} nilai rapor berkas.`,
        createdBy: adminId,
      });

      return tx
        .select()
        .from(applicationReportGrades)
        .where(eq(applicationReportGrades.applicationId, applicationId))
        .orderBy(applicationReportGrades.id);
    });
  }

  /**
   * Pengajuan Pindah Prodi / Pindah Jalur oleh Peserta
   */
  static async submitTransferRequest(
    applicationId: number,
    userId: number,
    data: {
      jenisTransfer: 'PINDAH_PRODI' | 'PINDAH_JALUR';
      toSessionId?: number;
      toProdiId?: number;
      alasan: string;
    },
  ) {
    const [app] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)))
      .limit(1);

    if (!app) throw new Error('Pendaftaran tidak ditemukan');

    const [req] = await db
      .insert(applicationTransferRequests)
      .values({
        applicationId,
        jenisTransfer: data.jenisTransfer,
        fromSessionId: app.sessionId,
        toSessionId: data.toSessionId || null,
        fromProdiId: app.prodiPilihan1,
        toProdiId: data.toProdiId || null,
        alasan: data.alasan,
        status: 'MENUNGGU',
      })
      .returning();

    return req;
  }

  /**
   * Mengambil daftar permohonan mutasi / transfer prodi & jalur
   */
  static async getTransferRequests(filters?: { sessionId?: number; status?: string }) {
    const conditions = [];
    if (filters?.sessionId) conditions.push(eq(applications.sessionId, filters.sessionId));
    if (filters?.status) conditions.push(eq(applicationTransferRequests.status, filters.status));

    return db
      .select({
        id: applicationTransferRequests.id,
        applicationId: applicationTransferRequests.applicationId,
        noPendaftar: applications.noPendaftar,
        namaLengkap: applications.namaLengkap,
        jenisTransfer: applicationTransferRequests.jenisTransfer,
        fromSessionId: applicationTransferRequests.fromSessionId,
        toSessionId: applicationTransferRequests.toSessionId,
        fromProdiId: applicationTransferRequests.fromProdiId,
        toProdiId: applicationTransferRequests.toProdiId,
        alasan: applicationTransferRequests.alasan,
        status: applicationTransferRequests.status,
        catatanAdmin: applicationTransferRequests.catatanAdmin,
        createdAt: applicationTransferRequests.createdAt,
      })
      .from(applicationTransferRequests)
      .innerJoin(applications, eq(applicationTransferRequests.applicationId, applications.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(applicationTransferRequests.createdAt));
  }

  /**
   * Persetujuan / Penolakan Pindah Prodi / Pindah Jalur oleh Admin
   */
  static async processTransferRequest(
    requestId: number,
    adminId: number,
    data: { action: 'SETUJU' | 'TOLAK'; catatanAdmin?: string },
  ) {
    const [req] = await db
      .select()
      .from(applicationTransferRequests)
      .where(eq(applicationTransferRequests.id, requestId))
      .limit(1);

    if (!req) throw new Error('Permohonan tidak ditemukan');
    if (req.status !== 'MENUNGGU') {
      throw new Error(`Permohonan sudah berstatus ${req.status}`);
    }

    const nextStatus = data.action === 'SETUJU' ? 'DISETUJUI' : 'DITOLAK';

    return db.transaction(async (tx) => {
      // 1. Update status permohonan
      const [updatedReq] = await tx
        .update(applicationTransferRequests)
        .set({
          status: nextStatus,
          approvedBy: adminId,
          catatanAdmin: data.catatanAdmin || null,
          decidedAt: new Date(),
        })
        .where(eq(applicationTransferRequests.id, requestId))
        .returning();

      // 2. Jika disetujui, update pendaftaran
      if (data.action === 'SETUJU') {
        if (req.jenisTransfer === 'PINDAH_PRODI' && req.toProdiId) {
          await tx
            .update(applications)
            .set({ prodiPilihan1: req.toProdiId })
            .where(eq(applications.id, req.applicationId));

          // Update application_prodi_choices urutan 1
          await tx
            .update(applicationProdiChoices)
            .set({ prodiId: req.toProdiId })
            .where(
              and(
                eq(applicationProdiChoices.applicationId, req.applicationId),
                eq(applicationProdiChoices.urutanPilihan, 1),
              ),
            );

          await tx.insert(applicationLogs).values({
            applicationId: req.applicationId,
            message: `Pindah Prodi disetujui ke Prodi ID ${req.toProdiId}`,
            createdBy: adminId,
            // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
            statusTo: 'submitted' as any,
          });
        } else if (req.jenisTransfer === 'PINDAH_JALUR' && req.toSessionId) {
          await tx
            .update(applications)
            .set({ sessionId: req.toSessionId })
            .where(eq(applications.id, req.applicationId));

          await tx.insert(applicationLogs).values({
            applicationId: req.applicationId,
            message: `Pindah Jalur disetujui ke Sesi ID ${req.toSessionId}`,
            createdBy: adminId,
            // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
            statusTo: 'submitted' as any,
          });
        }
      }

      return updatedReq;
    });
  }

  /**
   * Eksekusi langsung pemindahan prodi / jalur oleh admin (direct override)
   */
  static async directTransfer(
    applicationId: number,
    adminId: number,
    data: {
      jenisTransfer: 'PINDAH_PRODI' | 'PINDAH_JALUR';
      toSessionId?: number;
      toProdiId?: number;
      alasan: string;
    },
  ) {
    const [app] = await db.select().from(applications).where(eq(applications.id, applicationId)).limit(1);

    if (!app) throw new Error('Pendaftaran tidak ditemukan');

    return db.transaction(async (tx) => {
      // Record transfer history
      await tx.insert(applicationTransferRequests).values({
        applicationId,
        jenisTransfer: data.jenisTransfer,
        fromSessionId: app.sessionId,
        toSessionId: data.toSessionId || null,
        fromProdiId: app.prodiPilihan1,
        toProdiId: data.toProdiId || null,
        alasan: data.alasan,
        status: 'DISETUJUI',
        approvedBy: adminId,
        catatanAdmin: 'Pemindahan langsung oleh admin',
        decidedAt: new Date(),
      });

      if (data.jenisTransfer === 'PINDAH_PRODI' && data.toProdiId) {
        await tx.update(applications).set({ prodiPilihan1: data.toProdiId }).where(eq(applications.id, applicationId));

        await tx
          .update(applicationProdiChoices)
          .set({ prodiId: data.toProdiId })
          .where(
            and(eq(applicationProdiChoices.applicationId, applicationId), eq(applicationProdiChoices.urutanPilihan, 1)),
          );
      } else if (data.jenisTransfer === 'PINDAH_JALUR' && data.toSessionId) {
        await tx.update(applications).set({ sessionId: data.toSessionId }).where(eq(applications.id, applicationId));
      }

      await tx.insert(applicationLogs).values({
        applicationId,
        message: `Admin memindahkan ${data.jenisTransfer}: ${data.alasan}`,
        createdBy: adminId,
        // biome-ignore lint/suspicious/noExplicitAny: Drizzle enum mismatch
        statusTo: app.status as any,
      });

      return { success: true };
    });
  }
}
