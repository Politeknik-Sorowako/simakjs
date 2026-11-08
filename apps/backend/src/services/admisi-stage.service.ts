import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  admissionStageApprovals,
  admissionStages,
  applicantStageProgress,
  applicationLogs,
  applications,
  users,
} from '../models/schema';
import { db } from '../utils/db';

export const DEFAULT_ADMISSION_STAGES = [
  {
    kode: 'BIAYA_DAFTAR',
    namaTahap: 'Pembayaran Biaya Pendaftaran',
    urutan: 1,
    isBypass: false,
    isScorePublished: false,
  },
  {
    kode: 'VERIFIKASI_BERKAS',
    namaTahap: 'Verifikasi Berkas Administrasi',
    urutan: 2,
    isBypass: false,
    isScorePublished: false,
  },
  {
    kode: 'TES_TEORI',
    namaTahap: 'Ujian Teori / CBT',
    urutan: 3,
    isBypass: false,
    isScorePublished: false,
  },
  {
    kode: 'TES_FISIK_WAWANCARA',
    namaTahap: 'Tes Fisik & Wawancara',
    urutan: 4,
    isBypass: false,
    isScorePublished: false,
  },
  {
    kode: 'TES_KESEHATAN',
    namaTahap: 'Pemeriksaan Kesehatan (MCU)',
    urutan: 5,
    isBypass: false,
    isScorePublished: false,
  },
  {
    kode: 'DAFTAR_ULANG_UKT',
    namaTahap: 'Registrasi Ulang & Pembayaran UKT',
    urutan: 6,
    isBypass: false,
    isScorePublished: false,
  },
];

export class AdmisiStageService {
  /**
   * Menginisialisasi 6 tahapan seleksi default untuk sesi baru jika belum ada
   */
  static async createDefaultStagesForSession(sessionId: number) {
    const existing = await db
      .select()
      .from(admissionStages)
      .where(eq(admissionStages.sessionId, sessionId))
      .orderBy(asc(admissionStages.urutan));

    if (existing.length > 0) return existing;

    const insertedStages = await db
      .insert(admissionStages)
      .values(
        DEFAULT_ADMISSION_STAGES.map((s) => ({
          sessionId,
          kode: s.kode,
          namaTahap: s.namaTahap,
          urutan: s.urutan,
          isBypass: s.isBypass,
          isScorePublished: s.isScorePublished,
          isActive: true,
        })),
      )
      .returning();

    // Inisialisasi 3-tier approvals (Komite -> Wadir 1 -> Direktur) untuk setiap tahap
    for (const st of insertedStages) {
      await this.initStageApprovals(st.id);
    }

    return insertedStages;
  }

  /**
   * Inisialisasi urutan approval berjenjang untuk suatu tahap
   */
  static async initStageApprovals(stageId: number) {
    const existing = await db
      .select({ id: admissionStageApprovals.id })
      .from(admissionStageApprovals)
      .where(eq(admissionStageApprovals.stageId, stageId));

    if (existing.length > 0) return existing;

    return db
      .insert(admissionStageApprovals)
      .values([
        {
          stageId,
          approverRole: 'komite_pmb',
          urutan: 1,
          status: 'MENUNGGU',
        },
        {
          stageId,
          approverRole: 'wadir1',
          urutan: 2,
          status: 'MENUNGGU',
        },
        {
          stageId,
          approverRole: 'direktur',
          urutan: 3,
          status: 'MENUNGGU',
        },
      ])
      .returning();
  }

  /**
   * Mengambil seluruh tahapan dalam sesi
   */
  static async getStagesBySession(sessionId: number) {
    let stages = await db
      .select()
      .from(admissionStages)
      .where(eq(admissionStages.sessionId, sessionId))
      .orderBy(asc(admissionStages.urutan));

    if (!stages.length) {
      stages = await this.createDefaultStagesForSession(sessionId);
    }

    // Ambil data approval untuk masing-masing tahap
    const stageIds = stages.map((s) => s.id);
    const approvals = stageIds.length
      ? await db
          .select()
          .from(admissionStageApprovals)
          .where(inArray(admissionStageApprovals.stageId, stageIds))
          .orderBy(asc(admissionStageApprovals.urutan))
      : [];

    const approvalMap = new Map<number, typeof approvals>();
    for (const a of approvals) {
      const list = approvalMap.get(a.stageId) || [];
      list.push(a);
      approvalMap.set(a.stageId, list);
    }

    return stages.map((s) => ({
      ...s,
      approvals: approvalMap.get(s.id) || [],
    }));
  }

  /**
   * Membuat tahapan kustom baru
   */
  static async createCustomStage(
    sessionId: number,
    data: {
      kode: string;
      namaTahap: string;
      urutan?: number;
      isBypass?: boolean;
      isScorePublished?: boolean;
      tanggalMulai?: string;
      tanggalSelesai?: string;
      tanggalPengumuman?: string;
      passingGrade?: number;
    },
  ) {
    let urutan = data.urutan;
    if (!urutan) {
      const [highest] = await db
        .select({ maxU: sql<number>`COALESCE(MAX(${admissionStages.urutan}), 0)` })
        .from(admissionStages)
        .where(eq(admissionStages.sessionId, sessionId));
      urutan = (highest?.maxU || 0) + 1;
    }

    const [stage] = await db
      .insert(admissionStages)
      .values({
        sessionId,
        kode: data.kode,
        namaTahap: data.namaTahap,
        urutan,
        isBypass: data.isBypass || false,
        isScorePublished: data.isScorePublished || false,
        tanggalMulai: data.tanggalMulai || null,
        tanggalSelesai: data.tanggalSelesai || null,
        tanggalPengumuman: data.tanggalPengumuman ? new Date(data.tanggalPengumuman) : null,
        passingGrade: data.passingGrade !== undefined ? String(data.passingGrade) : null,
        isActive: true,
      })
      .returning();

    await this.initStageApprovals(stage.id);
    return stage;
  }

  /**
   * Update konfigurasi tahapan
   */
  static async updateStage(
    stageId: number,
    data: {
      namaTahap?: string;
      urutan?: number;
      isBypass?: boolean;
      isScorePublished?: boolean;
      tanggalMulai?: string;
      tanggalSelesai?: string;
      tanggalPengumuman?: string;
      passingGrade?: number;
      isActive?: boolean;
    },
  ) {
    const patch: Record<string, unknown> = {};
    if (data.namaTahap !== undefined) patch.namaTahap = data.namaTahap;
    if (data.urutan !== undefined) patch.urutan = data.urutan;
    if (data.isBypass !== undefined) patch.isBypass = data.isBypass;
    if (data.isScorePublished !== undefined) patch.isScorePublished = data.isScorePublished;
    if (data.tanggalMulai !== undefined) patch.tanggalMulai = data.tanggalMulai;
    if (data.tanggalSelesai !== undefined) patch.tanggalSelesai = data.tanggalSelesai;
    if (data.tanggalPengumuman !== undefined) {
      patch.tanggalPengumuman = data.tanggalPengumuman ? new Date(data.tanggalPengumuman) : null;
    }
    if (data.passingGrade !== undefined) {
      patch.passingGrade = data.passingGrade !== null ? String(data.passingGrade) : null;
    }
    if (data.isActive !== undefined) patch.isActive = data.isActive;

    const [updated] = await db.update(admissionStages).set(patch).where(eq(admissionStages.id, stageId)).returning();

    if (!updated) throw new Error('Tahap seleksi tidak ditemukan');
    return updated;
  }

  /**
   * Mengatur ulang urutan tahapan
   */
  static async reorderStages(sessionId: number, stageIds: number[]) {
    return db.transaction(async (tx) => {
      for (let i = 0; i < stageIds.length; i++) {
        await tx
          .update(admissionStages)
          .set({ urutan: i + 1 })
          .where(and(eq(admissionStages.id, stageIds[i]), eq(admissionStages.sessionId, sessionId)));
      }
      return { success: true, count: stageIds.length };
    });
  }

  /**
   * Inisialisasi progress tahapan peserta untuk semua tahap aktif sesi
   */
  static async initApplicantStages(applicationId: number, sessionId: number) {
    const stages = await this.getStagesBySession(sessionId);
    for (const st of stages) {
      const initialStatus = st.isBypass ? 'BYPASS' : 'MENUNGGU';
      await db
        .insert(applicantStageProgress)
        .values({
          applicationId,
          stageId: st.id,
          status: initialStatus,
        })
        .onConflictDoNothing();
    }
  }

  /**
   * Evaluasi / Input nilai peserta pada tahapan tertentu
   */
  static async evaluateApplicantStage(
    applicationId: number,
    stageId: number,
    evaluatorId: number,
    data: { status: string; score?: number; catatan?: string },
  ) {
    const [existing] = await db
      .select()
      .from(applicantStageProgress)
      .where(and(eq(applicantStageProgress.applicationId, applicationId), eq(applicantStageProgress.stageId, stageId)))
      .limit(1);

    const values = {
      status: data.status,
      score: data.score !== undefined ? String(data.score) : null,
      catatan: data.catatan || null,
      evaluatedBy: evaluatorId,
      evaluatedAt: new Date(),
    };

    if (existing) {
      const [updated] = await db
        .update(applicantStageProgress)
        .set(values)
        .where(eq(applicantStageProgress.id, existing.id))
        .returning();
      return updated;
    }

    const [inserted] = await db
      .insert(applicantStageProgress)
      .values({
        applicationId,
        stageId,
        ...values,
      })
      .returning();

    return inserted;
  }

  /**
   * Evaluasi massal / bulk input hasil seleksi tahapan
   */
  static async bulkEvaluateStage(
    stageId: number,
    evaluatorId: number,
    evaluations: Array<{ applicationId: number; status: string; score?: number; catatan?: string }>,
  ) {
    const results = [];
    for (const item of evaluations) {
      const res = await this.evaluateApplicantStage(item.applicationId, stageId, evaluatorId, {
        status: item.status,
        score: item.score,
        catatan: item.catatan,
      });
      results.push(res);
    }
    return { count: results.length };
  }

  /**
   * Persetujuan Pleno Berjenjang Tahapan Seleksi (Komite -> Wadir 1 -> Direktur)
   */
  static async approveStagePleno(
    stageId: number,
    approverRole: 'komite_pmb' | 'wadir1' | 'direktur',
    userId: number,
    userName: string,
    action: 'SETUJU' | 'TOLAK',
    notes?: string,
    signatureUuid?: string,
  ) {
    const approvals = await db
      .select()
      .from(admissionStageApprovals)
      .where(eq(admissionStageApprovals.stageId, stageId))
      .orderBy(asc(admissionStageApprovals.urutan));

    if (!approvals.length) {
      await this.initStageApprovals(stageId);
    }

    const currentApproval = approvals.find((a) => a.approverRole === approverRole);
    if (!currentApproval) {
      throw new Error(`Role approver '${approverRole}' tidak terdaftar pada tahap ini`);
    }

    // Validasi hierarki: pastikan tier sebelumnya sudah DISETUJUI
    if (currentApproval.urutan > 1) {
      const previousApproval = approvals.find((a) => a.urutan === currentApproval.urutan - 1);
      if (!previousApproval || previousApproval.status !== 'DISETUJUI') {
        throw new Error(
          `Persetujuan belum dapat dilakukan karena tingkat sebelumnya (${previousApproval?.approverRole}) belum menyetujui.`,
        );
      }
    }

    const nextStatus = action === 'SETUJU' ? 'DISETUJUI' : 'DITOLAK';

    const [updated] = await db
      .update(admissionStageApprovals)
      .set({
        status: nextStatus,
        approverUserId: userId,
        approverNama: userName,
        catatan: notes || null,
        signatureUuid: signatureUuid || null,
        decidedAt: new Date(),
      })
      .where(eq(admissionStageApprovals.id, currentApproval.id))
      .returning();

    return updated;
  }

  /**
   * Mengambil progres timeline tahapan untuk Calon Mahasiswa
   * Logika masking jadwal pengumuman & skor diterapkan di sini!
   */
  static async getApplicantTimeline(applicationId: number, userId: number) {
    const [app] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, applicationId), eq(applications.userId, userId)))
      .limit(1);

    if (!app) throw new Error('Pendaftaran tidak ditemukan');

    const stages = await db
      .select()
      .from(admissionStages)
      .where(and(eq(admissionStages.sessionId, app.sessionId), eq(admissionStages.isActive, true)))
      .orderBy(asc(admissionStages.urutan));

    const progressList = await db
      .select()
      .from(applicantStageProgress)
      .where(eq(applicantStageProgress.applicationId, applicationId));

    const progressMap = new Map<number, (typeof progressList)[0]>();
    for (const p of progressList) {
      progressMap.set(p.stageId, p);
    }

    // Cek approval direktur per tahap
    const stageIds = stages.map((s) => s.id);
    const direkturApprovals = stageIds.length
      ? await db
          .select()
          .from(admissionStageApprovals)
          .where(
            and(
              inArray(admissionStageApprovals.stageId, stageIds),
              eq(admissionStageApprovals.approverRole, 'direktur'),
            ),
          )
      : [];

    const direkturApprovedSet = new Set(
      direkturApprovals.filter((a) => a.status === 'DISETUJUI').map((a) => a.stageId),
    );

    const now = new Date();

    return stages.map((st) => {
      const prog = progressMap.get(st.id);
      const isDirekturApproved = direkturApprovedSet.has(st.id);
      const isAnnounceTime = !st.tanggalPengumuman || now >= new Date(st.tanggalPengumuman);

      const isPublished = isDirekturApproved && isAnnounceTime;

      // Status kelulusan yang ditampilkan ke peserta
      let displayStatus = 'MENUNGGU';
      let displayScore: number | null = null;

      if (st.isBypass) {
        displayStatus = 'BYPASS';
      } else if (prog) {
        if (!isPublished) {
          // Jika belum tiba jadwal pengumuman atau belum disahkan direktur
          displayStatus = prog.status === 'MENUNGGU' ? 'MENUNGGU' : 'MENUNGGU_PENGUMUMAN';
          displayScore = null;
        } else {
          // Hasil sudah resmi diumumkan
          displayStatus = prog.status;
          if (st.isScorePublished && prog.score !== null) {
            displayScore = Number(prog.score);
          }
        }
      }

      return {
        stageId: st.id,
        kode: st.kode,
        namaTahap: st.namaTahap,
        urutan: st.urutan,
        isBypass: st.isBypass,
        status: displayStatus,
        score: displayScore,
        catatan: isPublished ? prog?.catatan || null : null,
        tanggalMulai: st.tanggalMulai,
        tanggalSelesai: st.tanggalSelesai,
        tanggalPengumuman: st.tanggalPengumuman,
        isPublished,
        isDirekturApproved,
        isAnnounceTime,
      };
    });
  }

  /**
   * Mengambil daftar peserta di suatu tahapan untuk input evaluasi admin
   */
  static async getStageParticipants(stageId: number, filters?: { status?: string; search?: string }) {
    const [stage] = await db.select().from(admissionStages).where(eq(admissionStages.id, stageId)).limit(1);

    if (!stage) throw new Error('Tahap seleksi tidak ditemukan');

    const conditions = [eq(applications.sessionId, stage.sessionId)];

    if (filters?.search) {
      conditions.push(
        sql`(${applications.namaLengkap} ILIKE ${`%${filters.search}%`} OR ${applications.noPendaftar} ILIKE ${`%${filters.search}%`})`,
      );
    }

    const apps = await db
      .select({
        applicationId: applications.id,
        noPendaftar: applications.noPendaftar,
        namaLengkap: applications.namaLengkap,
        nik: applications.nik,
        telepon: applications.telepon,
        noHp: applications.noHp,
        prodiPilihan1: applications.prodiPilihan1,
        prodiPilihan2: applications.prodiPilihan2,
        statusAplikasi: applications.status,
      })
      .from(applications)
      .where(and(...conditions))
      .orderBy(asc(applications.namaLengkap));

    const appIds = apps.map((a) => a.applicationId);
    const progressList = appIds.length
      ? await db
          .select()
          .from(applicantStageProgress)
          .where(
            and(inArray(applicantStageProgress.applicationId, appIds), eq(applicantStageProgress.stageId, stageId)),
          )
      : [];

    const progMap = new Map(progressList.map((p) => [p.applicationId, p]));

    let results = apps.map((a) => {
      const p = progMap.get(a.applicationId);
      return {
        ...a,
        stageProgressId: p?.id || null,
        statusTahap: p?.status || (stage.isBypass ? 'BYPASS' : 'MENUNGGU'),
        score: p?.score ? Number(p.score) : null,
        catatan: p?.catatan || null,
        evaluatedAt: p?.evaluatedAt || null,
      };
    });

    if (filters?.status) {
      results = results.filter((r) => r.statusTahap === filters.status);
    }

    return results;
  }
}
