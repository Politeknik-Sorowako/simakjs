import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  cbtAttemptAnswers,
  cbtAttempts,
  cbtCheatLogs,
  cbtExams,
  cbtParticipants,
  cbtScheduleProctors,
  cbtSchedules,
} from '../models/cbt-schema';
import { cbtDb } from '../utils/cbt-db';
import { CbtExamPortalService } from './cbt-portal.service';

export interface ProctorParticipantItem {
  participantId: number;
  nomorPeserta: string;
  namaLengkap: string;
  tipePeserta: string;
  email: string | null;
  instansiAtauProdi: string | null;
  attempt: {
    id: number;
    status: string;
    startedAt: string | null;
    expiresAt: string | null;
    submittedAt: string | null;
    remainingSeconds: number;
    cheatViolationCount: number;
    lockReason: string | null;
    answeredCount: number;
    totalQuestions: number;
    objectiveScore: number | null;
    essayScore: number | null;
    finalScore: number | null;
    isPassed: boolean | null;
    ipAddress: string | null;
    deviceFingerprint: string | null;
  } | null;
}

export class CbtProctorService {
  /**
   * Mengambil ikhtisar ruang pengawasan ujian (Proctor Dashboard)
   */
  static async getProctorRoomOverview(scheduleId: number) {
    const [scheduleRow] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!scheduleRow) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    const { schedule, exam } = scheduleRow;

    // Ambil daftar pengawas terdaftar
    const proctors = await cbtDb
      .select()
      .from(cbtScheduleProctors)
      .where(eq(cbtScheduleProctors.scheduleId, scheduleId));

    // Ambil daftar seluruh peserta di jadwal ini
    const participants = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.scheduleId, scheduleId));

    // Ambil seluruh attempt untuk jadwal ini
    const attempts = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));

    // Ambil jumlah soal per attempt dari attemptAnswers
    const attemptIds = attempts.map((a) => a.id);
    const answeredMap = new Map<number, number>();

    if (attemptIds.length > 0) {
      const answerCounts = await cbtDb
        .select({
          attemptId: cbtAttemptAnswers.attemptId,
          count: sql<number>`count(*)::int`,
        })
        .from(cbtAttemptAnswers)
        .where(
          and(
            inArray(cbtAttemptAnswers.attemptId, attemptIds),
            or(
              sql`${cbtAttemptAnswers.selectedOptionIds} IS NOT NULL`,
              sql`${cbtAttemptAnswers.answerText} IS NOT NULL`,
            ),
          ),
        )
        .groupBy(cbtAttemptAnswers.attemptId);

      for (const row of answerCounts) {
        answeredMap.set(row.attemptId, row.count);
      }
    }

    const attemptByParticipantId = new Map<number, (typeof attempts)[0]>();
    for (const att of attempts) {
      attemptByParticipantId.set(att.participantId, att);
    }

    const now = new Date();
    let countNotStarted = 0;
    let countInProgress = 0;
    let countLocked = 0;
    let countSubmitted = 0;

    const participantItems: ProctorParticipantItem[] = participants.map((p) => {
      const att = attemptByParticipantId.get(p.id);

      if (!att) {
        countNotStarted++;
        return {
          participantId: p.id,
          nomorPeserta: p.nomorPeserta,
          namaLengkap: p.namaLengkap,
          tipePeserta: p.participantType,
          email: p.email,
          instansiAtauProdi: p.instansiAtauProdi,
          attempt: null,
        };
      }

      if (att.status === 'LOCKED') {
        countLocked++;
      } else if (att.status === 'IN_PROGRESS') {
        countInProgress++;
      } else if (att.status === 'SUBMITTED' || att.status === 'GRADED') {
        countSubmitted++;
      }

      const remainingSeconds = Math.max(0, Math.floor((att.expiresAt.getTime() - now.getTime()) / 1000));
      const qOrders = (att.questionOrderJson as number[]) || [];
      const totalQuestions = qOrders.length;
      const answeredCount = answeredMap.get(att.id) || 0;

      return {
        participantId: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        tipePeserta: p.participantType,
        email: p.email,
        instansiAtauProdi: p.instansiAtauProdi,
        attempt: {
          id: att.id,
          status: att.status,
          startedAt: att.startedAt?.toISOString() || null,
          expiresAt: att.expiresAt?.toISOString() || null,
          submittedAt: att.submittedAt?.toISOString() || null,
          remainingSeconds,
          cheatViolationCount: att.cheatViolationCount,
          lockReason: att.lockReason,
          answeredCount,
          totalQuestions,
          objectiveScore: att.objectiveScore ? Number.parseFloat(att.objectiveScore) : null,
          essayScore: att.essayScore ? Number.parseFloat(att.essayScore) : null,
          finalScore: att.finalScore ? Number.parseFloat(att.finalScore) : null,
          isPassed: att.isPassed,
          ipAddress: att.ipAddress,
          deviceFingerprint: att.deviceFingerprint,
        },
      };
    });

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
        waktuMulai: schedule.waktuMulai.toISOString(),
        waktuSelesai: schedule.waktuSelesai.toISOString(),
        tokenRuang: schedule.tokenRuang,
        tokenUpdatedAt: schedule.tokenUpdatedAt.toISOString(),
        statusSesi: schedule.statusSesi,
        examJudul: exam.judul,
        examKode: exam.kodeUjian,
        durasiMenit: exam.durasiMenit,
        maxCheatViolations: exam.maxCheatViolations,
      },
      proctors: proctors.map((pr) => ({
        id: pr.id,
        userId: pr.userId,
        namaPengawasSnapshot: pr.namaPengawasSnapshot,
        isKoordinator: pr.isKoordinator,
      })),
      statistics: {
        totalParticipants: participants.length,
        notStarted: countNotStarted,
        inProgress: countInProgress,
        locked: countLocked,
        submitted: countSubmitted,
      },
      participants: participantItems,
    };
  }

  /**
   * Buka Kunci Peserta yang Terkunci Akibat Pelanggaran Anti-Cheat
   */
  static async unlockParticipant(
    scheduleId: number,
    attemptId: number,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
  ) {
    const [attempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
      .limit(1);

    if (!attempt) {
      throw new Error('Data sesi pengerjaan ujian tidak ditemukan.');
    }

    const now = new Date();

    // Catat log pembukaan kunci oleh pengawas
    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_UNLOCK',
      keterangan: `Kunci layar dibuka oleh Pengawas: ${proctorName}. Alasan: ${reason || 'Verifikasi pengawas OK'}.`,
      metadataJson: {
        proctorUserId,
        proctorName,
        reason: reason || null,
        unlockedAt: now.toISOString(),
      },
      createdAt: now,
    });

    // Reset status attempt kembali ke IN_PROGRESS
    await cbtDb
      .update(cbtAttempts)
      .set({
        status: 'IN_PROGRESS',
        lockReason: null,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      attemptId,
      status: 'IN_PROGRESS',
      message: `Layar peserta berhasil dibuka kunci oleh pengawas ${proctorName}.`,
    };
  }

  /**
   * Tambah Waktu Ujian (Kompensasi Kendala Jaringan / Pemadaman)
   */
  static async addExtraTime(
    scheduleId: number,
    attemptId: number | undefined,
    extraMinutes: number,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
  ) {
    const now = new Date();
    const addedMs = extraMinutes * 60 * 1000;

    if (attemptId) {
      const [attempt] = await cbtDb
        .select()
        .from(cbtAttempts)
        .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
        .limit(1);

      if (!attempt) {
        throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
      }

      const newExpiresAt = new Date(attempt.expiresAt.getTime() + addedMs);

      await cbtDb
        .update(cbtAttempts)
        .set({
          expiresAt: newExpiresAt,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, attemptId));

      await cbtDb.insert(cbtCheatLogs).values({
        attemptId,
        eventType: 'TAB_SWITCH',
        keterangan: `Pengawas ${proctorName} menambahkan waktu +${extraMinutes} menit. Alasan: ${reason || 'Kompensasi teknis'}.`,
        metadataJson: {
          proctorUserId,
          proctorName,
          extraMinutes,
          newExpiresAt: newExpiresAt.toISOString(),
        },
        createdAt: now,
      });

      return {
        success: true,
        extraMinutes,
        affectedAttemptsCount: 1,
        newExpiresAt: newExpiresAt.toISOString(),
      };
    }

    // Tambah waktu massal untuk seluruh peserta yang sedang aktif/mengerjakan di jadwal ini
    const activeAttempts = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED'])));

    for (const att of activeAttempts) {
      const newExpiresAt = new Date(att.expiresAt.getTime() + addedMs);
      await cbtDb
        .update(cbtAttempts)
        .set({
          expiresAt: newExpiresAt,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, att.id));
    }

    return {
      success: true,
      extraMinutes,
      affectedAttemptsCount: activeAttempts.length,
      message: `Berhasil menambahkan waktu ${extraMinutes} menit untuk ${activeAttempts.length} peserta aktif.`,
    };
  }

  /**
   * Pengawas Mengumpulkan Ujian Secara Paksa (Force Submit)
   */
  static async forceSubmitAttempt(
    scheduleId: number,
    attemptId: number,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
  ) {
    const [attempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
      .limit(1);

    if (!attempt) {
      throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
    }

    const now = new Date();

    // Catat ke cheat log bahwa ini force submit
    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_FORCE_SUBMIT',
      keterangan: `Ujian dikumpulkan paksa oleh Pengawas: ${proctorName}. Alasan: ${reason || 'Waktu ruang ujian telah berakhir'}.`,
      metadataJson: {
        proctorUserId,
        proctorName,
        reason: reason || null,
        forceSubmittedAt: now.toISOString(),
      },
      createdAt: now,
    });

    // Panggil grading engine untuk menyelesaikan attempt
    const result = await CbtExamPortalService.finishExamAttempt(attemptId);

    return {
      success: true,
      attemptId,
      status: 'SUBMITTED',
      finalScore: result.finalScore,
      message: `Ujian peserta berhasil dikumpulkan secara paksa oleh ${proctorName}.`,
    };
  }

  /**
   * Reset Sesi Pengerjaan Peserta (Jika terjadi kendala hardware fatal dan diizinkan mengulang)
   */
  static async resetAttempt(
    scheduleId: number,
    attemptId: number,
    proctorUserId: number,
    proctorName: string,
    reason: string,
  ) {
    const [attempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
      .limit(1);

    if (!attempt) {
      throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
    }

    // Hapus jawaban dan attempt agar peserta dapat login/start ulang dari awal
    await cbtDb.delete(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, attemptId));
    await cbtDb.delete(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attemptId));
    await cbtDb.delete(cbtAttempts).where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      attemptId,
      message: `Sesi ujian berhasil di-reset oleh ${proctorName}. Peserta dapat memulai kembali dari awal.`,
    };
  }

  /**
   * Mengambil riwayat pelanggaran (Cheat Audit Log)
   */
  static async getCheatLogs(scheduleId: number, attemptId: number) {
    const logs = await cbtDb
      .select()
      .from(cbtCheatLogs)
      .where(eq(cbtCheatLogs.attemptId, attemptId))
      .orderBy(desc(cbtCheatLogs.createdAt));

    return logs.map((l) => ({
      id: l.id,
      eventType: l.eventType,
      keterangan: l.keterangan,
      metadata: l.metadataJson,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  /**
   * Regenerate Token Ruangan Ujian (6 Karakter Random Alfanumerik)
   */
  static async regenerateRoomToken(scheduleId: number) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let newToken = '';
    for (let i = 0; i < 6; i++) {
      newToken += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    const now = new Date();

    await cbtDb
      .update(cbtSchedules)
      .set({
        tokenRuang: newToken,
        tokenUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(cbtSchedules.id, scheduleId));

    return {
      success: true,
      scheduleId,
      newToken,
      updatedAt: now.toISOString(),
    };
  }

  /**
   * Mengambil daftar seluruh jadwal sesi ujian CBT untuk Manajemen
   */
  static async getAllSchedules() {
    const schedules = await cbtDb
      .select({
        id: cbtSchedules.id,
        namaSesi: cbtSchedules.namaSesi,
        ruangan: cbtSchedules.ruangan,
        waktuMulai: cbtSchedules.waktuMulai,
        waktuSelesai: cbtSchedules.waktuSelesai,
        tokenRuang: cbtSchedules.tokenRuang,
        tokenUpdatedAt: cbtSchedules.tokenUpdatedAt,
        statusSesi: cbtSchedules.statusSesi,
        kelasKuliahId: cbtSchedules.kelasKuliahId,
        komponenNilaiId: cbtSchedules.komponenNilaiId,
        examId: cbtExams.id,
        examJudul: cbtExams.judul,
        examKode: cbtExams.kodeUjian,
        durasiMenit: cbtExams.durasiMenit,
        passingGrade: sql<number>`${cbtExams.passingGrade}::float`,
        resultVisibility: cbtExams.resultVisibility,
        contextType: cbtExams.contextType,
        totalPeserta: sql<number>`count(${cbtParticipants.id})::int`,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .leftJoin(cbtParticipants, eq(cbtSchedules.id, cbtParticipants.scheduleId))
      .groupBy(cbtSchedules.id, cbtExams.id)
      .orderBy(desc(cbtSchedules.id));

    return schedules;
  }

  /**
   * Memperbarui konfigurasi visibilitas nilai & passing grade sesi ujian
   */
  static async updateScheduleSettings(
    scheduleId: number,
    settings: {
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      passingGrade?: number;
    },
  ) {
    const [schedule] = await cbtDb
      .select({ examId: cbtSchedules.examId })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    const updateData: {
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      passingGrade?: string;
    } = {};

    if (settings.resultVisibility) {
      updateData.resultVisibility = settings.resultVisibility;
    }
    if (settings.passingGrade !== undefined) {
      updateData.passingGrade = settings.passingGrade.toFixed(2);
    }

    if (Object.keys(updateData).length > 0) {
      await cbtDb.update(cbtExams).set(updateData).where(eq(cbtExams.id, schedule.examId));
    }

    return {
      success: true,
      message: 'Pengaturan hasil ujian dan passing grade berhasil diperbarui.',
      data: {
        scheduleId,
        ...settings,
      },
    };
  }
}
