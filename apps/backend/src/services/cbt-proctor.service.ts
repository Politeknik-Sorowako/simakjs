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
import { krs, mahasiswa } from '../models/schema';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';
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

    // Kompensasi timer jika attempt sebelumnya dijeda karena kendala teknis / pembekuan timer
    let newExpiresAt = attempt.expiresAt;
    let timeCompensatedSeconds = 0;

    const blurLogs = await cbtDb
      .select()
      .from(cbtCheatLogs)
      .where(and(eq(cbtCheatLogs.attemptId, attemptId), eq(cbtCheatLogs.eventType, 'WINDOW_BLUR')))
      .orderBy(desc(cbtCheatLogs.id))
      .limit(5);

    const lastPauseLog = blurLogs.find((l) => (l.metadataJson as Record<string, unknown>)?.isPause === true);

    if (lastPauseLog?.metadataJson) {
      const meta = lastPauseLog.metadataJson as Record<string, unknown>;
      if (meta?.pausedAt && meta.freezeTimer !== false) {
        const pauseTime = new Date(meta.pausedAt as string).getTime();
        const pauseDurationMs = now.getTime() - pauseTime;
        if (pauseDurationMs > 0) {
          timeCompensatedSeconds = Math.round(pauseDurationMs / 1000);
          newExpiresAt = new Date(attempt.expiresAt.getTime() + pauseDurationMs);
        }
      }
    }

    // Catat log pembukaan kunci oleh pengawas
    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_UNLOCK',
      keterangan: `Kunci layar dibuka / ujian dilanjutkan oleh Pengawas: ${proctorName}.${timeCompensatedSeconds > 0 ? ` Timer dibekukan selama ${timeCompensatedSeconds} detik dan dikompensasikan penuh.` : ''} Alasan: ${reason || 'Verifikasi pengawas OK'}.`,
      metadataJson: {
        proctorUserId,
        proctorName,
        reason: reason || null,
        unlockedAt: now.toISOString(),
        timeCompensatedSeconds,
        newExpiresAt: newExpiresAt.toISOString(),
      },
      createdAt: now,
    });

    // Reset status attempt kembali ke IN_PROGRESS dengan timer yang diperpanjang
    await cbtDb
      .update(cbtAttempts)
      .set({
        status: 'IN_PROGRESS',
        lockReason: null,
        expiresAt: newExpiresAt,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      attemptId,
      status: 'IN_PROGRESS',
      newExpiresAt: newExpiresAt.toISOString(),
      timeCompensatedSeconds,
      message: `Layar peserta berhasil dibuka kunci oleh pengawas ${proctorName}.${timeCompensatedSeconds > 0 ? ` Kompensasi waktu kendala teknis: +${timeCompensatedSeconds} detik.` : ''}`,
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
   * Pengawas Mengumpulkan Ujian Secara Paksa (Force Submit - Per Peserta atau Serentak Seluruh Peserta)
   */
  static async forceSubmitAttempt(
    scheduleId: number,
    attemptId: number | undefined,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
  ) {
    const now = new Date();

    if (attemptId) {
      const [attempt] = await cbtDb
        .select()
        .from(cbtAttempts)
        .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
        .limit(1);

      if (!attempt) {
        throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
      }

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

    // Kumpulkan serentak seluruh peserta yang masih aktif
    const activeAttempts = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED'])));

    for (const att of activeAttempts) {
      await cbtDb.insert(cbtCheatLogs).values({
        attemptId: att.id,
        eventType: 'PROCTOR_FORCE_SUBMIT',
        keterangan: `Ujian dikumpulkan serentak oleh Pengawas: ${proctorName}. Alasan: ${reason || 'Instruksi akhir ujian serentak'}.`,
        metadataJson: {
          proctorUserId,
          proctorName,
          reason: reason || null,
          forceSubmittedAt: now.toISOString(),
        },
        createdAt: now,
      });

      await CbtExamPortalService.finishExamAttempt(att.id);
    }

    return {
      success: true,
      affectedAttemptsCount: activeAttempts.length,
      message: `Seluruh ujian (${activeAttempts.length} peserta aktif) berhasil dikumpulkan secara serentak.`,
    };
  }

  /**
   * Menjeda Ujian (Per Peserta atau Serentak Seluruh Peserta)
   */
  static async pauseExam(
    scheduleId: number,
    attemptId: number | undefined,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
    freezeTimer = true,
  ) {
    const now = new Date();
    const pauseReason =
      reason ||
      (freezeTimer ? 'Ujian dijeda sementara oleh Pengawas (Timer Dibekukan)' : 'Ujian dijeda sementara oleh Pengawas');

    if (attemptId) {
      const [attempt] = await cbtDb
        .select()
        .from(cbtAttempts)
        .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
        .limit(1);

      if (!attempt) {
        throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
      }

      await cbtDb
        .update(cbtAttempts)
        .set({
          status: 'LOCKED',
          lockReason: pauseReason,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, attemptId));

      await cbtDb.insert(cbtCheatLogs).values({
        attemptId,
        eventType: 'WINDOW_BLUR',
        keterangan: `Ujian dijeda oleh Pengawas: ${proctorName}. Alasan: ${pauseReason}.`,
        metadataJson: { proctorUserId, proctorName, pausedAt: now.toISOString(), isPause: true, freezeTimer },
        createdAt: now,
      });

      return {
        success: true,
        attemptId,
        status: 'LOCKED',
        freezeTimer,
        message: 'Ujian peserta berhasil dijeda (timer dibekukan).',
      };
    }

    // Jeda serentak seluruh peserta yang sedang mengerjakan
    const activeAttempts = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.status, 'IN_PROGRESS')));

    for (const att of activeAttempts) {
      await cbtDb
        .update(cbtAttempts)
        .set({
          status: 'LOCKED',
          lockReason: pauseReason,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, att.id));

      await cbtDb.insert(cbtCheatLogs).values({
        attemptId: att.id,
        eventType: 'WINDOW_BLUR',
        keterangan: `Ujian dijeda serentak oleh Pengawas: ${proctorName}. Alasan: ${pauseReason}.`,
        metadataJson: { proctorUserId, proctorName, pausedAt: now.toISOString(), isPause: true, freezeTimer },
        createdAt: now,
      });
    }

    return {
      success: true,
      affectedAttemptsCount: activeAttempts.length,
      freezeTimer,
      message: `Ujian berhasil dijeda serentak untuk ${activeAttempts.length} peserta aktif (timer dibekukan).`,
    };
  }

  /**
   * Melanjutkan Ujian (Per Peserta atau Serentak Seluruh Peserta yang Terjeda/Terkunci)
   */
  static async resumeExam(
    scheduleId: number,
    attemptId: number | undefined,
    proctorUserId: number,
    proctorName: string,
    reason?: string,
  ) {
    if (attemptId) {
      return this.unlockParticipant(
        scheduleId,
        attemptId,
        proctorUserId,
        proctorName,
        reason || 'Ujian dilanjutkan kembali oleh Pengawas',
      );
    }

    // Lanjutkan serentak seluruh peserta yang berstatus LOCKED
    const lockedAttempts = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.status, 'LOCKED')));

    for (const att of lockedAttempts) {
      await this.unlockParticipant(
        scheduleId,
        att.id,
        proctorUserId,
        proctorName,
        reason || 'Ujian dilanjutkan serentak oleh Pengawas',
      );
    }

    return {
      success: true,
      affectedAttemptsCount: lockedAttempts.length,
      message: `Ujian berhasil dilanjutkan kembali untuk ${lockedAttempts.length} peserta.`,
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
   * Regenerate Token Ruangan Ujian (Otomatis Random atau Manual Input Pengawas)
   */
  static async regenerateRoomToken(scheduleId: number, customToken?: string) {
    let newToken = (customToken || '').trim().toUpperCase();
    if (!newToken) {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (let i = 0; i < 6; i++) {
        newToken += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    } else {
      if (newToken.length < 4 || newToken.length > 10) {
        throw new Error('Token ruangan harus terdiri dari 4 sampai 10 karakter.');
      }
      if (!/^[A-Z0-9_-]+$/.test(newToken)) {
        throw new Error('Token hanya boleh berisi huruf kapital, angka, garis bawah, atau strip.');
      }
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
      message: customToken ? 'Token manual berhasil disimpan.' : 'Token otomatis berhasil digenerate.',
    };
  }

  /**
   * Menambahkan Peserta Baru ke Sesi Ujian CBT
   */
  static async addParticipant(
    scheduleId: number,
    data: {
      nomorPeserta: string;
      namaLengkap: string;
      participantType?: 'MAHASISWA' | 'PMB' | 'EXTERNAL';
      email?: string;
      instansiAtauProdi?: string;
      mahasiswaId?: number;
    },
  ) {
    const nomor = data.nomorPeserta.trim();
    const nama = data.namaLengkap.trim();
    if (!nomor || !nama) {
      throw new Error('Nomor peserta dan nama lengkap wajib diisi.');
    }

    const [existing] = await cbtDb
      .select({ id: cbtParticipants.id })
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.scheduleId, scheduleId), eq(cbtParticipants.nomorPeserta, nomor)))
      .limit(1);

    if (existing) {
      throw new Error(`Peserta dengan nomor "${nomor}" sudah terdaftar pada sesi ujian ini.`);
    }

    const now = new Date();
    const [inserted] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId,
        nomorPeserta: nomor,
        namaLengkap: nama,
        participantType: data.participantType || 'MAHASISWA',
        email: data.email?.trim() || null,
        instansiAtauProdi: data.instansiAtauProdi?.trim() || null,
        mahasiswaId: data.mahasiswaId ? Number(data.mahasiswaId) : null,
        createdAt: now,
      })
      .returning();

    return {
      success: true,
      message: `Peserta ${nama} (${nomor}) berhasil didaftarkan ke ruang ujian.`,
      participant: inserted,
    };
  }

  /**
   * Menambahkan Peserta Secara Massal ke Sesi Ujian CBT (Impor Rombel Kelas / Paste List NIM / CSV)
   */
  static async addParticipantsBulk(
    scheduleId: number,
    params: {
      sourceType?: 'MANUAL_LIST' | 'KELAS_KULIAH' | 'RAW_TEXT';
      kelasKuliahId?: number;
      rawText?: string;
      participants?: Array<{
        nomorPeserta: string;
        namaLengkap?: string;
        email?: string;
        instansiAtauProdi?: string;
        participantType?: 'MAHASISWA' | 'PMB' | 'EXTERNAL';
      }>;
    },
  ) {
    const [schedule] = await cbtDb
      .select({ id: cbtSchedules.id, kelasKuliahId: cbtSchedules.kelasKuliahId })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    const candidateList: Array<{
      nomorPeserta: string;
      namaLengkap: string;
      email?: string;
      instansiAtauProdi?: string;
      participantType: 'MAHASISWA' | 'PMB' | 'EXTERNAL';
      mahasiswaId?: number;
    }> = [];

    // 1. Sumber dari Kelas Kuliah SIMAK
    const targetKelasId = params.kelasKuliahId || schedule.kelasKuliahId;
    if (params.sourceType === 'KELAS_KULIAH' || (!params.rawText && !params.participants?.length && targetKelasId)) {
      if (!targetKelasId) {
        throw new Error('Sesi ujian ini tidak terhubung dengan kelas kuliah manapun.');
      }
      const enrolled = await db
        .select({
          mahasiswaId: mahasiswa.id,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
          email: mahasiswa.email,
        })
        .from(krs)
        .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
        .where(eq(krs.kelasKuliahId, targetKelasId));

      for (const e of enrolled) {
        candidateList.push({
          nomorPeserta: e.nim,
          namaLengkap: e.nama,
          email: e.email,
          participantType: 'MAHASISWA',
          mahasiswaId: e.mahasiswaId,
        });
      }
    }

    // 2. Sumber dari Raw Text (Multi-line paste: CSV / list NIM)
    if (params.rawText && params.rawText.trim().length > 0) {
      const lines = params.rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      for (const line of lines) {
        if (line.toLowerCase().startsWith('nim') || line.toLowerCase().startsWith('nomor')) continue;

        const parts = line.split(/[,;\t]/).map((p) => p.trim());
        const nomor = parts[0];
        if (!nomor) continue;

        let nama = parts[1];
        let email = parts[2];

        let mId: number | undefined;
        if (!nama) {
          const [m] = await db
            .select({ id: mahasiswa.id, nama: mahasiswa.nama, email: mahasiswa.email })
            .from(mahasiswa)
            .where(eq(mahasiswa.nim, nomor))
            .limit(1);
          if (m) {
            nama = m.nama;
            email = m.email;
            mId = m.id;
          } else {
            nama = `Peserta ${nomor}`;
          }
        }

        candidateList.push({
          nomorPeserta: nomor,
          namaLengkap: nama,
          email: email || undefined,
          participantType: 'MAHASISWA',
          mahasiswaId: mId,
        });
      }
    }

    // 3. Sumber dari Structured Array
    if (params.participants && params.participants.length > 0) {
      for (const p of params.participants) {
        if (!p.nomorPeserta) continue;
        candidateList.push({
          nomorPeserta: p.nomorPeserta.trim(),
          namaLengkap: p.namaLengkap?.trim() || `Peserta ${p.nomorPeserta}`,
          email: p.email?.trim(),
          instansiAtauProdi: p.instansiAtauProdi?.trim(),
          participantType: p.participantType || 'MAHASISWA',
        });
      }
    }

    if (candidateList.length === 0) {
      throw new Error('Tidak ada data peserta valid yang dapat diproses.');
    }

    // Ambil daftar peserta yang sudah terdaftar untuk sesi ini (deduplikasi)
    const existingParticipants = await cbtDb
      .select({ nomorPeserta: cbtParticipants.nomorPeserta })
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId));

    const existingSet = new Set(existingParticipants.map((p) => p.nomorPeserta.toUpperCase()));

    let addedCount = 0;
    let skippedCount = 0;
    const now = new Date();

    for (const c of candidateList) {
      const upperNomor = c.nomorPeserta.toUpperCase();
      if (existingSet.has(upperNomor)) {
        skippedCount++;
        continue;
      }

      await cbtDb.insert(cbtParticipants).values({
        scheduleId,
        nomorPeserta: c.nomorPeserta,
        namaLengkap: c.namaLengkap,
        participantType: c.participantType,
        email: c.email || null,
        instansiAtauProdi: c.instansiAtauProdi || null,
        mahasiswaId: c.mahasiswaId || null,
        createdAt: now,
      });

      existingSet.add(upperNomor);
      addedCount++;
    }

    return {
      success: true,
      message: `Berhasil mendaftarkan ${addedCount} peserta baru (${skippedCount} peserta dilewati karena sudah terdaftar).`,
      data: {
        addedCount,
        skippedCount,
        totalSubmitted: candidateList.length,
      },
    };
  }

  /**
   * Mengeluarkan / Menghapus Peserta dari Sesi Ujian CBT
   */
  static async removeParticipant(scheduleId: number, participantId: number) {
    const [participant] = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.id, participantId), eq(cbtParticipants.scheduleId, scheduleId)))
      .limit(1);

    if (!participant) {
      throw new Error('Data peserta tidak ditemukan pada sesi ujian ini.');
    }

    // Periksa apakah peserta sudah memiliki attempt pengerjaan
    const [att] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.participantId, participantId)))
      .limit(1);

    if (att) {
      // Hapus data pengerjaan & log pelanggaran terkait
      await cbtDb.delete(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, att.id));
      await cbtDb.delete(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, att.id));
      await cbtDb.delete(cbtAttempts).where(eq(cbtAttempts.id, att.id));
    }

    await cbtDb.delete(cbtParticipants).where(eq(cbtParticipants.id, participantId));

    return {
      success: true,
      message: `Peserta ${participant.namaLengkap} (${participant.nomorPeserta}) berhasil dikeluarkan dari sesi ujian.`,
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
   * Memperbarui konfigurasi jadwal sesi, durasi, batas bergabung, visibilitas nilai & passing grade
   */
  static async updateScheduleSettings(
    scheduleId: number,
    settings: {
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      passingGrade?: number;
      waktuMulai?: string;
      waktuSelesai?: string;
      durasiMenit?: number;
      batasGabungMenit?: number;
    },
  ) {
    const [schedule] = await cbtDb
      .select({ examId: cbtSchedules.examId, catatanPengawas: cbtSchedules.catatanPengawas })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    const examUpdate: {
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      passingGrade?: string;
      durasiMenit?: number;
    } = {};

    if (settings.resultVisibility) {
      examUpdate.resultVisibility = settings.resultVisibility;
    }
    if (settings.passingGrade !== undefined) {
      examUpdate.passingGrade = settings.passingGrade.toFixed(2);
    }
    if (settings.durasiMenit !== undefined) {
      examUpdate.durasiMenit = Number(settings.durasiMenit);
    }

    if (Object.keys(examUpdate).length > 0) {
      await cbtDb.update(cbtExams).set(examUpdate).where(eq(cbtExams.id, schedule.examId));
    }

    const schedUpdate: {
      waktuMulai?: Date;
      waktuSelesai?: Date;
      catatanPengawas?: string;
    } = {};

    if (settings.waktuMulai) {
      schedUpdate.waktuMulai = new Date(settings.waktuMulai);
    }
    if (settings.waktuSelesai) {
      schedUpdate.waktuSelesai = new Date(settings.waktuSelesai);
    }
    if (settings.batasGabungMenit !== undefined) {
      let notesObj: Record<string, unknown> = {};
      try {
        if (schedule.catatanPengawas) {
          notesObj = JSON.parse(schedule.catatanPengawas);
        }
      } catch {
        notesObj = { note: schedule.catatanPengawas };
      }
      notesObj.batasGabungMenit = Number(settings.batasGabungMenit);
      schedUpdate.catatanPengawas = JSON.stringify(notesObj);
    }

    if (Object.keys(schedUpdate).length > 0) {
      await cbtDb.update(cbtSchedules).set(schedUpdate).where(eq(cbtSchedules.id, scheduleId));
    }

    return {
      success: true,
      message: 'Pengaturan jadwal sesi, durasi pengerjaan, dan visibilitas nilai berhasil diperbarui.',
      data: {
        scheduleId,
        ...settings,
      },
    };
  }
}
