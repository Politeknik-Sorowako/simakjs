import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, desc, eq, gte, inArray, isNotNull, isNull, notInArray, or, type SQL, sql } from 'drizzle-orm';
import {
  type CbtParticipantProctorOverride,
  type CbtProctorSettings,
  cbtAttemptAnswers,
  cbtAttemptSections,
  cbtAttempts,
  cbtCheatLogs,
  cbtContentChanges,
  cbtExamQuestions,
  cbtExamSections,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtQuestionTopics,
  cbtScheduleEssayGraders,
  cbtScheduleExams,
  cbtScheduleExclusions,
  cbtScheduleProctors,
  cbtSchedules,
  DEFAULT_CBT_PROCTOR_SETTINGS,
  resolveCbtProctorSettings,
} from '../models/cbt-schema';
import {
  kelasKuliah,
  krs,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  programStudi,
  userRoles,
  users,
} from '../models/schema';
import { getCbtClosingGraceEndsAt, getCbtClosingGraceMs, isCbtClosingGraceActive } from '../utils/cbt-closing';
import { cbtDb } from '../utils/cbt-db';
import { type CbtSchedulePackageRow, defaultPackageLabel, resolveEffectiveExamId } from '../utils/cbt-exam-resolve';
import { scaleRawScoreToNilaiMax } from '../utils/cbt-scoring';
import { buildSectionedQuestionOrder, normalizeSectionDuration, resolveSectionKey } from '../utils/cbt-sections';
import { buildGroupedQuestionOrder, SHUFFLEABLE_OPTION_TYPES } from '../utils/cbt-shuffle';
import {
  CBT_CONTENT_UPLOAD_MIME_TYPES,
  cbtMimeExtension,
  detectCbtFileMime,
  isCbtImageMime,
} from '../utils/cbt-upload';
import { db } from '../utils/db';
import { buildCbtDeviceInfo, type CbtClientDeviceInfo } from '../utils/device-info';
import { isSuperAdminOrAdmin } from '../utils/role';
import type { UserPayload } from '../utils/types';
import { CbtGradingService } from './cbt-grading.service';
import { CbtExamPortalService } from './cbt-portal.service';

/**
 * Event pelanggaran yang dihitung sebagai alarm pengawas. Event prosedural
 * pengawas (unlock, force submit) dan event kembali mengerjakan dikecualikan.
 */
const CBT_PROCTOR_VIOLATION_EVENT_TYPES = [
  'TAB_SWITCH',
  'WINDOW_BLUR',
  'EXIT_FULLSCREEN',
  'COPY_PASTE',
  'DEVTOOLS',
  'MULTI_DEVICE_ATTEMPT',
] as const;

/** Daftar aksi massal yang didukung endpoint Live Proctor. */
export type CbtBulkParticipantAction =
  | 'UNLOCK'
  | 'RESUME'
  | 'PAUSE'
  | 'FORCE_SUBMIT'
  | 'EXTRA_TIME'
  | 'RESET_DEVICE'
  | 'RESET_ATTEMPT'
  | 'RESUME_SUBMITTED'
  | 'REMOVE_PARTICIPANT';

export interface CbtBulkParticipantActionResult {
  success: true;
  action: CbtBulkParticipantAction;
  requested: number;
  succeeded: number;
  failed: Array<{
    attemptId?: number;
    participantId?: number;
    nama: string;
    error: string;
  }>;
  message: string;
}

/**
 * Identitas peserta CBT untuk pencocokan lintas tabel (peserta, attempt,
 * pengecualian, KRS).
 */
export interface CbtParticipantIdentity {
  nomorPeserta?: string | null;
  mahasiswaId?: number | null;
  userId?: number | null;
  email?: string | null;
}

export interface ProctorParticipantItem {
  participantId: number;
  nomorPeserta: string;
  namaLengkap: string;
  tipePeserta: string;
  /** Paket soal yang dipetakan untuk peserta ini (NULL = paket utama). */
  examId: number | null;
  examLabel: string | null;
  email: string | null;
  instansiAtauProdi: string | null;
  accessPin?: string | null;
  isEligibleOverride?: boolean;
  overrideReason?: string | null;
  proctorOverride?: CbtParticipantProctorOverride | null;
  attempt: {
    id: number;
    status: string;
    /** Snapshot paket yang dikerjakan attempt (NULL untuk data lama). */
    examId?: number | null;
    examLabel?: string | null;
    startedAt: string | null;
    expiresAt: string | null;
    submittedAt: string | null;
    remainingSeconds: number;
    idleSeconds?: number;
    isIdle?: boolean;
    isPaused?: boolean;
    cheatViolationCount: number;
    lockReason: string | null;
    answeredCount: number;
    totalQuestions: number;
    objectiveScore: number | null;
    essayScore: number | null;
    finalScore: number | null;
    isPassed: boolean | null;
    isSyncedToTarget?: boolean;
    remainingAtSubmitSeconds?: number | null;
    ipAddress: string | null;
    deviceFingerprint: string | null;
    userAgent: string | null;
    deviceInfo: CbtClientDeviceInfo;
    lastHeartbeatAt: string | null;
    /** Waktu pelanggaran terakhir (alarm & triase pengawasan). */
    lastViolationAt?: string | null;
    /** Jenis event pelanggaran terakhir. */
    lastViolationType?: string | null;
    lastWebcamSnapshot?: string | null;
    lastWebcamCapturedAt?: string | null;
    currentSectionKey?: string | null;
    currentSectionName?: string | null;
    sectionRemainingSeconds?: number | null;
    sectionStatus?: string | null;
  } | null;
}

export class CbtProctorService {
  /**
   * Memvalidasi hak akses paket soal CBT
   * Admin / Super Admin: Bebas mengelola semua paket soal
   * Dosen: Hanya boleh mengelola paket soal miliknya sendiri
   */
  static async verifyExamAccess(examId: number, user?: UserPayload): Promise<typeof cbtExams.$inferSelect> {
    const [exam] = await cbtDb.select().from(cbtExams).where(eq(cbtExams.id, examId)).limit(1);
    if (!exam) {
      throw new Error('Paket soal tidak ditemukan.');
    }

    if (user && !isSuperAdminOrAdmin(user) && exam.ownerUserId !== user.id) {
      throw new Error('Akses ditolak: Dosen hanya dapat mengelola paket soal yang dibuat sendiri.');
    }

    return exam;
  }

  /**
   * Menolak perubahan konten (teks/opsi/kunci/urutan) saat masih ada peserta
   * yang mengerjakan atau menunggu unlock. Snapshot attempt melindungi peserta
   * yang sudah mulai, tetapi guard ini mencegah kebingungan pengawas.
   */
  private static async assertExamContentEditable(examId: number): Promise<void> {
    const [active] = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .where(
        and(
          CbtProctorService.attemptBelongsToExamCondition(examId),
          inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED']),
        ),
      )
      .limit(1);

    if (active) {
      throw new Error(
        'Konten ujian tidak dapat diubah karena masih ada peserta yang mengerjakan atau menunggu unlock. Selesaikan/buka kunci seluruh attempt terlebih dahulu.',
      );
    }
  }

  /**
   * Attempt dianggap milik paket tertentu bila snapshot `exam_id` cocok, atau
   * (untuk data lama) belum punya snapshot dan sesinya memakai paket tersebut.
   */
  private static attemptBelongsToExamCondition(examId: number): SQL<unknown> {
    return or(
      eq(cbtAttempts.examId, examId),
      and(isNull(cbtAttempts.examId), eq(cbtSchedules.examId, examId)),
    ) as SQL<unknown>;
  }

  /**
   * Sesi mana pun yang memakai paket soal ini, baik sebagai paket utama maupun
   * paket tambahan pada sesi multi-paket.
   */
  private static async findScheduleUsingExam(examId: number): Promise<{ id: number; namaSesi: string } | null> {
    const [primary] = await cbtDb
      .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.examId, examId))
      .limit(1);
    if (primary) return primary;

    const [pkg] = await cbtDb
      .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
      .from(cbtScheduleExams)
      .innerJoin(cbtSchedules, eq(cbtScheduleExams.scheduleId, cbtSchedules.id))
      .where(eq(cbtScheduleExams.examId, examId))
      .limit(1);
    return pkg ?? null;
  }

  private static async hasExamAttempts(examId: number): Promise<boolean> {
    const [row] = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .where(CbtProctorService.attemptBelongsToExamCondition(examId))
      .limit(1);
    return Boolean(row);
  }

  // ==================== Paket Soal per Sesi (Multi-Paket) ====================

  /**
   * Daftar paket soal yang terdaftar pada sebuah sesi. Untuk data lama yang
   * belum punya baris join, paket utama sesi dikembalikan sebagai fallback.
   */
  static async getSchedulePackages(scheduleId: number): Promise<CbtSchedulePackageRow[]> {
    const rows = await cbtDb
      .select({
        id: cbtScheduleExams.id,
        scheduleId: cbtScheduleExams.scheduleId,
        examId: cbtScheduleExams.examId,
        label: cbtScheduleExams.label,
        urutan: cbtScheduleExams.urutan,
        durasiMenit: cbtScheduleExams.durasiMenit,
        passingGrade: cbtScheduleExams.passingGrade,
        resultVisibility: cbtScheduleExams.resultVisibility,
        shuffleQuestions: cbtScheduleExams.shuffleQuestions,
        shuffleOptions: cbtScheduleExams.shuffleOptions,
      })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, scheduleId))
      .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id);

    if (rows.length > 0) return rows;

    const [schedule] = await cbtDb
      .select({ examId: cbtSchedules.examId })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!schedule) return [];

    return [
      {
        id: 0,
        scheduleId,
        examId: schedule.examId,
        label: 'Utama',
        urutan: 0,
        durasiMenit: null,
        passingGrade: null,
        resultVisibility: null,
        shuffleQuestions: null,
        shuffleOptions: null,
      },
    ];
  }

  /**
   * Menyinkronkan daftar paket sesi. Paket yang sudah dipakai attempt tidak
   * boleh dihapus atau diganti paket soalnya; label boleh diubah.
   *
   * `options.inheritedExamIds` dipakai saat menyalin paket dari sesi induk
   * (susulan/remedial): paket tersebut diwarisi tanpa cek kepemilikan ulang
   * karena akses ke sesi induk sudah diverifikasi.
   */
  static async syncSchedulePackages(
    scheduleId: number,
    packages: Array<{
      examId: number;
      label?: string | null;
      durasiMenit?: number | null;
      passingGrade?: number | string | null;
      resultVisibility?: string | null;
      shuffleQuestions?: boolean | null;
      shuffleOptions?: boolean | null;
    }>,
    user?: UserPayload,
    options?: { inheritedExamIds?: number[] },
  ): Promise<CbtSchedulePackageRow[]> {
    if (packages.length === 0) {
      throw new Error('Sesi ujian minimal memiliki satu paket soal.');
    }

    const inheritedExamIds = new Set((options?.inheritedExamIds ?? []).map(Number));
    const existing = await CbtProctorService.getSchedulePackages(scheduleId);
    const existingByExam = new Map(existing.map((pkg) => [pkg.examId, pkg]));

    const uniqueExamIds = new Set<number>();
    for (const pkg of packages) {
      const examId = Number(pkg.examId);
      if (!Number.isFinite(examId)) {
        throw new Error('Paket soal tidak valid.');
      }
      if (uniqueExamIds.has(examId)) {
        throw new Error('Paket soal yang sama tidak boleh dipilih dua kali dalam satu sesi.');
      }
      uniqueExamIds.add(examId);

      // Hanya paket baru yang dicek kepemilikannya. Paket yang sudah terpasang
      // tetap boleh dipertahankan walau dibuat oleh dosen lain (mis. admin).
      const isExisting = existingByExam.has(examId);
      if (!isExisting && !inheritedExamIds.has(examId)) {
        await CbtProctorService.verifyExamAccess(examId, user);
      }
    }

    // Label final harus unik; beri pesan jelas sebelum menyentuh unique index DB.
    const plannedLabels = packages.map((pkg, index) => {
      const existingRow = existingByExam.get(Number(pkg.examId));
      return (pkg.label?.trim() || existingRow?.label || defaultPackageLabel(index)).toUpperCase();
    });
    const seenLabels = new Set<string>();
    for (const label of plannedLabels) {
      if (seenLabels.has(label)) {
        throw new Error(`Label paket "${label}" dipakai lebih dari satu kali pada sesi ini.`);
      }
      seenLabels.add(label);
    }

    // Paket yang dibuang tidak boleh masih punya peserta/attempt.
    for (const pkg of existing) {
      if (!uniqueExamIds.has(pkg.examId)) {
        const [participantRef] = await cbtDb
          .select({ id: cbtParticipants.id })
          .from(cbtParticipants)
          .where(and(eq(cbtParticipants.scheduleId, scheduleId), eq(cbtParticipants.examId, pkg.examId)))
          .limit(1);
        if (participantRef) {
          throw new Error(
            `Paket "${pkg.label}" masih memiliki peserta. Pindahkan peserta ke paket lain sebelum menghapusnya.`,
          );
        }

        const [attemptRef] = await cbtDb
          .select({ id: cbtAttempts.id })
          .from(cbtAttempts)
          .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.examId, pkg.examId)))
          .limit(1);
        if (attemptRef) {
          throw new Error(`Paket "${pkg.label}" sudah dipakai peserta dan tidak dapat dihapus dari sesi ini.`);
        }

        await cbtDb
          .delete(cbtScheduleExams)
          .where(and(eq(cbtScheduleExams.scheduleId, scheduleId), eq(cbtScheduleExams.examId, pkg.examId)));
      }
    }

    // Hindari tabrakan unique (schedule_id, label) saat label dua paket ditukar:
    // pakai label sementara dulu, lalu tulis nilai final.
    for (const [i, pkg] of packages.entries()) {
      const existingRow = existingByExam.get(Number(pkg.examId));
      if (existingRow && existingRow.id > 0 && plannedLabels[i] !== existingRow.label) {
        await cbtDb
          .update(cbtScheduleExams)
          .set({ label: `__tmp_${existingRow.id}` })
          .where(eq(cbtScheduleExams.id, existingRow.id));
      }
    }

    for (let i = 0; i < packages.length; i++) {
      const pkg = packages[i];
      const examId = Number(pkg.examId);
      const existingRow = existingByExam.get(examId);
      const label = plannedLabels[i];

      // Field override yang tidak dikirim (undefined) mempertahankan nilai lama;
      // null eksplisit berarti kembali mewarisi paket soal.
      const durasiMenit =
        pkg.durasiMenit === undefined
          ? (existingRow?.durasiMenit ?? null)
          : pkg.durasiMenit === null
            ? null
            : Number(pkg.durasiMenit);
      const passingGrade =
        pkg.passingGrade === undefined
          ? (existingRow?.passingGrade ?? null)
          : pkg.passingGrade === null || pkg.passingGrade === ''
            ? null
            : Number(pkg.passingGrade).toFixed(2);
      const resultVisibility =
        pkg.resultVisibility === undefined ? (existingRow?.resultVisibility ?? null) : pkg.resultVisibility || null;
      const shuffleQuestions =
        pkg.shuffleQuestions === undefined ? (existingRow?.shuffleQuestions ?? null) : pkg.shuffleQuestions;
      const shuffleOptions =
        pkg.shuffleOptions === undefined ? (existingRow?.shuffleOptions ?? null) : pkg.shuffleOptions;

      const values = {
        scheduleId,
        examId,
        label,
        urutan: i,
        durasiMenit,
        passingGrade,
        resultVisibility,
        shuffleQuestions,
        shuffleOptions,
      };

      if (existingRow && existingRow.id > 0) {
        await cbtDb.update(cbtScheduleExams).set(values).where(eq(cbtScheduleExams.id, existingRow.id));
      } else {
        await cbtDb
          .insert(cbtScheduleExams)
          .values(values)
          .onConflictDoUpdate({
            target: [cbtScheduleExams.scheduleId, cbtScheduleExams.examId],
            set: {
              label,
              urutan: i,
              durasiMenit,
              passingGrade,
              resultVisibility,
              shuffleQuestions,
              shuffleOptions,
            },
          });
      }
    }

    return CbtProctorService.getSchedulePackages(scheduleId);
  }

  /**
   * Pastikan paket tergabung dalam sesi, lalu kembalikan baris paketnya.
   */
  static async resolveSchedulePackageOrThrow(scheduleId: number, examId: number): Promise<CbtSchedulePackageRow> {
    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    const pkg = packages.find((item) => item.examId === examId);
    if (!pkg) {
      throw new Error('Paket soal tidak terdaftar pada sesi ujian ini.');
    }
    return pkg;
  }

  /**
   * Memetakan peserta ke satu paket sesi. Ditolak bila attempt peserta sudah
   * berjalan agar paket pengerjaan tidak berubah di tengah ujian.
   */
  static async assignParticipantsExam(
    scheduleId: number,
    participantIds: number[],
    examId: number | null,
    user?: UserPayload,
  ): Promise<{ success: true; updated: number; examId: number | null }> {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const ids = Array.from(new Set(participantIds.map((id) => Number(id)).filter((id) => Number.isFinite(id))));
    if (ids.length === 0) {
      throw new Error('Pilih minimal satu peserta.');
    }
    if (ids.length > 500) {
      throw new Error('Maksimal 500 peserta per permintaan.');
    }

    let targetExamId: number | null = null;
    if (examId !== null && examId !== undefined) {
      const pkg = await CbtProctorService.resolveSchedulePackageOrThrow(scheduleId, Number(examId));
      targetExamId = pkg.examId;
    }

    const participants = await cbtDb
      .select({ id: cbtParticipants.id })
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.scheduleId, scheduleId), inArray(cbtParticipants.id, ids)));

    if (participants.length === 0) {
      throw new Error('Peserta tidak ditemukan pada sesi ini.');
    }

    const lockedAttempts = await cbtDb
      .select({ participantId: cbtAttempts.participantId })
      .from(cbtAttempts)
      .where(
        and(
          eq(cbtAttempts.scheduleId, scheduleId),
          inArray(
            cbtAttempts.participantId,
            participants.map((p) => p.id),
          ),
          inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED']),
        ),
      );
    const lockedIds = new Set(lockedAttempts.map((row) => row.participantId));
    if (lockedIds.size > 0) {
      throw new Error(
        `${lockedIds.size} peserta sedang mengerjakan ujian sehingga paketnya tidak dapat diubah. Selesaikan atau reset attempt mereka terlebih dahulu.`,
      );
    }

    let updated = 0;
    for (const participant of participants) {
      await cbtDb.update(cbtParticipants).set({ examId: targetExamId }).where(eq(cbtParticipants.id, participant.id));
      updated++;
    }

    return { success: true, updated, examId: targetExamId };
  }

  /**
   * Pemetaan paket berdasarkan nomor peserta (paste daftar NIM).
   */
  static async assignParticipantsExamByNomor(
    scheduleId: number,
    nomorPeserta: string[],
    examId: number | null,
    user?: UserPayload,
  ): Promise<{ success: true; updated: number; notFound: string[] }> {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const wanted = Array.from(
      new Set(
        nomorPeserta
          .flatMap((value) => String(value).split(/[\s,;]+/))
          .map((value) => value.trim().toUpperCase())
          .filter(Boolean),
      ),
    );
    if (wanted.length === 0) {
      throw new Error('Daftar nomor peserta kosong.');
    }

    const rows = await cbtDb
      .select({ id: cbtParticipants.id, nomorPeserta: cbtParticipants.nomorPeserta })
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId));

    const byNomor = new Map(rows.map((row) => [row.nomorPeserta.trim().toUpperCase(), row.id]));
    const foundIds: number[] = [];
    const notFound: string[] = [];
    for (const nomor of wanted) {
      const id = byNomor.get(nomor);
      if (id) foundIds.push(id);
      else notFound.push(nomor);
    }

    if (foundIds.length === 0) {
      throw new Error('Tidak ada nomor peserta yang cocok pada sesi ini.');
    }

    const result = await CbtProctorService.assignParticipantsExam(scheduleId, foundIds, examId, user);
    return { success: true, updated: result.updated, notFound };
  }

  /** Potret konten butir soal untuk jejak audit perubahan. */
  private static async captureQuestionContent(questionId: number) {
    const [question] = await cbtDb
      .select({
        id: cbtQuestions.id,
        tipeSoal: cbtQuestions.tipeSoal,
        pertanyaanMarkdown: cbtQuestions.pertanyaanMarkdown,
        scoringMode: cbtQuestions.scoringMode,
      })
      .from(cbtQuestions)
      .where(eq(cbtQuestions.id, questionId))
      .limit(1);

    if (!question) return null;

    const options = await cbtDb
      .select({
        id: cbtQuestionOptions.id,
        label: cbtQuestionOptions.label,
        teksMarkdown: cbtQuestionOptions.teksMarkdown,
        isCorrect: cbtQuestionOptions.isCorrect,
        scoreWeight: cbtQuestionOptions.scoreWeight,
        urutan: cbtQuestionOptions.urutan,
        isActive: cbtQuestionOptions.isActive,
      })
      .from(cbtQuestionOptions)
      .where(eq(cbtQuestionOptions.questionId, questionId))
      .orderBy(cbtQuestionOptions.urutan, cbtQuestionOptions.id);

    return { question, options };
  }

  /**
   * Catat perubahan konten/konfigurasi ujian untuk peringatan Live Proctor.
   * Hanya ditulis bila paket sudah pernah dipakai pada attempt.
   */
  private static async logExamContentChange(params: {
    examId: number;
    actorUserId?: number | null;
    action: string;
    beforeJson?: unknown;
    afterJson?: unknown;
  }): Promise<void> {
    try {
      const hasAttempts = await CbtProctorService.hasExamAttempts(params.examId);
      if (!hasAttempts) return;
      await cbtDb.insert(cbtContentChanges).values({
        examId: params.examId,
        questionId: null,
        actorUserId: params.actorUserId ?? null,
        action: params.action,
        beforeJson: params.beforeJson ?? null,
        afterJson: params.afterJson ?? null,
      });
    } catch (err) {
      console.error('Gagal mencatat perubahan konten CBT:', err);
    }
  }

  /**
   * Memvalidasi hak akses sesi jadwal ujian CBT
   * Admin / Super Admin: Bebas mengelola semua sesi ujian
   * Dosen: Hanya boleh mengelola sesi ujian yang dibuat sendiri
   */
  static async verifyScheduleAccess(
    scheduleId: number,
    user?: UserPayload,
    options?: { requireOwnerOrAdmin?: boolean; proctorPasscode?: string },
  ): Promise<{
    schedule: typeof cbtSchedules.$inferSelect;
    exam: typeof cbtExams.$inferSelect;
    accessRole: 'ADMIN' | 'OWNER' | 'PROCTOR';
  }> {
    const [row] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!row) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    let accessRole: 'ADMIN' | 'OWNER' | 'PROCTOR' = 'PROCTOR';

    if (!user || isSuperAdminOrAdmin(user)) {
      accessRole = 'ADMIN';
    } else if (row.schedule.createdBy === user.id || row.exam.ownerUserId === user.id) {
      accessRole = 'OWNER';
    } else {
      // Check if assigned as proctor
      const [proctor] = await cbtDb
        .select()
        .from(cbtScheduleProctors)
        .where(and(eq(cbtScheduleProctors.scheduleId, scheduleId), eq(cbtScheduleProctors.userId, user.id)))
        .limit(1);

      if (proctor) {
        accessRole = 'PROCTOR';
      } else if (
        options?.proctorPasscode &&
        row.schedule.proctorSettings?.proctorPasscode &&
        options.proctorPasscode.trim().toUpperCase() ===
          row.schedule.proctorSettings.proctorPasscode.trim().toUpperCase()
      ) {
        // Auto-register as proctor via emergency passcode
        const [existing] = await cbtDb
          .select({ id: cbtScheduleProctors.id })
          .from(cbtScheduleProctors)
          .where(and(eq(cbtScheduleProctors.scheduleId, scheduleId), eq(cbtScheduleProctors.userId, user.id)))
          .limit(1);

        if (!existing) {
          await cbtDb.insert(cbtScheduleProctors).values({
            scheduleId,
            userId: user.id,
            namaPengawasSnapshot: user.nama || user.email || 'Pengawas Ruang',
            isKoordinator: false,
          });
        }
        accessRole = 'PROCTOR';
      } else {
        throw new Error('Akses ditolak: Anda tidak memiliki izin untuk mengakses sesi ujian ini.');
      }
    }

    if (options?.requireOwnerOrAdmin && accessRole === 'PROCTOR') {
      throw new Error('Akses ditolak: Tindakan ini hanya dapat dilakukan oleh Pemilik Sesi atau Administrator.');
    }

    return {
      ...row,
      accessRole,
    };
  }

  /**
   * Validasi akses khusus halaman penilaian/koreksi esai. Menambahkan peran
   * GRADER untuk dosen yang ditugaskan admin, tanpa memberi akses ke Live
   * Proctor atau aksi pengelolaan sesi.
   */
  static async verifyScheduleGradingAccess(
    scheduleId: number,
    user?: UserPayload,
  ): Promise<{
    schedule: typeof cbtSchedules.$inferSelect;
    exam: typeof cbtExams.$inferSelect;
    accessRole: 'ADMIN' | 'OWNER' | 'PROCTOR' | 'GRADER';
  }> {
    const [row] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!row) throw new Error('Jadwal sesi ujian tidak ditemukan.');
    if (!user) throw new Error('Sesi pengguna tidak valid.');

    if (isSuperAdminOrAdmin(user)) {
      return { ...row, accessRole: 'ADMIN' };
    }
    if (row.schedule.createdBy === user.id || row.exam.ownerUserId === user.id) {
      return { ...row, accessRole: 'OWNER' };
    }

    const [proctor] = await cbtDb
      .select({ id: cbtScheduleProctors.id })
      .from(cbtScheduleProctors)
      .where(and(eq(cbtScheduleProctors.scheduleId, scheduleId), eq(cbtScheduleProctors.userId, user.id)))
      .limit(1);
    if (proctor) return { ...row, accessRole: 'PROCTOR' };

    const [grader] = await cbtDb
      .select({ id: cbtScheduleEssayGraders.id })
      .from(cbtScheduleEssayGraders)
      .where(and(eq(cbtScheduleEssayGraders.scheduleId, scheduleId), eq(cbtScheduleEssayGraders.userId, user.id)))
      .limit(1);
    if (grader) return { ...row, accessRole: 'GRADER' };

    throw new Error('Akses ditolak: Anda tidak memiliki izin untuk menilai sesi ujian ini.');
  }

  /**
   * Daftar dosen pemeriksa esai + kandidat dosen aktif (admin only).
   */
  static async getEssayGraderAssignments(scheduleId: number, user?: UserPayload) {
    if (!isSuperAdminOrAdmin(user)) {
      throw new Error('Akses ditolak: hanya admin yang dapat mengelola pemeriksa esai.');
    }

    const [schedule] = await cbtDb
      .select({ id: cbtSchedules.id })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);
    if (!schedule) throw new Error('Jadwal sesi ujian tidak ditemukan.');

    const assignedRows = await cbtDb
      .select({
        userId: cbtScheduleEssayGraders.userId,
        nama: users.nama,
        email: users.email,
        namaSnapshot: cbtScheduleEssayGraders.namaDosenSnapshot,
      })
      .from(cbtScheduleEssayGraders)
      .leftJoin(users, eq(cbtScheduleEssayGraders.userId, users.id))
      .where(eq(cbtScheduleEssayGraders.scheduleId, scheduleId))
      .orderBy(cbtScheduleEssayGraders.id);

    const candidateRows = await db
      .selectDistinct({
        userId: users.id,
        nama: users.nama,
        email: users.email,
      })
      .from(users)
      .leftJoin(userRoles, eq(userRoles.userId, users.id))
      .where(and(eq(users.isActive, true), or(eq(users.role, 'dosen'), eq(userRoles.role, 'dosen'))))
      .orderBy(users.nama);

    return {
      assigned: assignedRows.map((row) => ({
        userId: row.userId,
        nama: row.nama || row.namaSnapshot || `Pengguna #${row.userId}`,
        email: row.email || null,
      })),
      candidates: candidateRows,
    };
  }

  /**
   * Simpan daftar dosen pemeriksa esai (replace) — admin only.
   */
  static async setEssayGraderAssignments(scheduleId: number, userIds: number[], user?: UserPayload) {
    if (!isSuperAdminOrAdmin(user)) {
      throw new Error('Akses ditolak: hanya admin yang dapat mengelola pemeriksa esai.');
    }

    const [schedule] = await cbtDb
      .select({ id: cbtSchedules.id })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);
    if (!schedule) throw new Error('Jadwal sesi ujian tidak ditemukan.');

    const uniqueIds = [...new Set(userIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    let selectedUsers: Array<{ id: number; nama: string }> = [];
    if (uniqueIds.length > 0) {
      selectedUsers = await db
        .selectDistinct({ id: users.id, nama: users.nama })
        .from(users)
        .leftJoin(userRoles, eq(userRoles.userId, users.id))
        .where(
          and(
            inArray(users.id, uniqueIds),
            eq(users.isActive, true),
            or(eq(users.role, 'dosen'), eq(userRoles.role, 'dosen')),
          ),
        );
      if (selectedUsers.length !== uniqueIds.length) {
        throw new Error('Beberapa pengguna yang dipilih bukan dosen aktif.');
      }
    }

    await cbtDb.transaction(async (tx) => {
      await tx.delete(cbtScheduleEssayGraders).where(eq(cbtScheduleEssayGraders.scheduleId, scheduleId));
      if (selectedUsers.length > 0) {
        await tx.insert(cbtScheduleEssayGraders).values(
          selectedUsers.map((row) => ({
            scheduleId,
            userId: row.id,
            namaDosenSnapshot: row.nama,
            assignedByUserId: user?.id ?? null,
          })),
        );
      }
    });

    return CbtProctorService.getEssayGraderAssignments(scheduleId, user);
  }

  /**
   * Mengambil ikhtisar ruang pengawasan ujian (Proctor Dashboard)
   */
  static async getProctorRoomOverview(scheduleId: number, user?: UserPayload) {
    const { schedule, exam, accessRole } = await CbtProctorService.verifyScheduleAccess(scheduleId, user);
    const finalization = await CbtProctorService.finalizeClosingSchedulesIfDue(scheduleId);
    if (finalization.finalizedCount > 0) {
      const [refreshed] = await cbtDb
        .select({ finalizedAt: cbtSchedules.finalizedAt })
        .from(cbtSchedules)
        .where(eq(cbtSchedules.id, scheduleId))
        .limit(1);
      schedule.finalizedAt = refreshed?.finalizedAt ?? schedule.finalizedAt;
    }

    // Ambil daftar pengawas terdaftar
    const proctors = await cbtDb
      .select()
      .from(cbtScheduleProctors)
      .where(eq(cbtScheduleProctors.scheduleId, scheduleId));

    // Informasi kelas kuliah yang terhubung (jika ada).
    let kelasInfo: {
      id: number;
      namaKelas: string;
      periodeId: string;
      mataKuliahKode: string | null;
      mataKuliahNama: string | null;
    } | null = null;
    if (schedule.kelasKuliahId) {
      const [row] = await db
        .select({
          id: kelasKuliah.id,
          namaKelas: kelasKuliah.namaKelas,
          periodeId: kelasKuliah.periodeId,
          mataKuliahKode: mataKuliah.kode,
          mataKuliahNama: mataKuliah.nama,
        })
        .from(kelasKuliah)
        .leftJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
        .where(eq(kelasKuliah.id, schedule.kelasKuliahId))
        .limit(1);
      kelasInfo = row || null;
    }

    // Ambil daftar seluruh peserta di jadwal ini
    const participants = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.scheduleId, scheduleId));

    // Daftar paket sesi + peta label untuk ditampilkan di Live Proctor.
    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    const packageLabelByExamId = new Map(packages.map((pkg) => [pkg.examId, pkg.label] as const));
    const resolveParticipantExam = (participantExamId: number | null) =>
      resolveEffectiveExamId({
        participantExamId,
        scheduleExamId: schedule.examId,
      });

    // Ambil seluruh attempt untuk jadwal ini (kolom eksplisit: jangan memuat
    // `question_snapshot_json` karena endpoint ini dipolling tiap beberapa detik).
    const attempts = await cbtDb
      .select({
        id: cbtAttempts.id,
        participantId: cbtAttempts.participantId,
        status: cbtAttempts.status,
        startedAt: cbtAttempts.startedAt,
        expiresAt: cbtAttempts.expiresAt,
        submittedAt: cbtAttempts.submittedAt,
        lastHeartbeatAt: cbtAttempts.lastHeartbeatAt,
        heartbeatGapCount: cbtAttempts.heartbeatGapCount,
        lastHeartbeatGapSeconds: cbtAttempts.lastHeartbeatGapSeconds,
        lockedAt: cbtAttempts.lockedAt,
        questionOrderJson: cbtAttempts.questionOrderJson,
        cheatViolationCount: cbtAttempts.cheatViolationCount,
        lockReason: cbtAttempts.lockReason,
        ipAddress: cbtAttempts.ipAddress,
        deviceFingerprint: cbtAttempts.deviceFingerprint,
        userAgent: cbtAttempts.userAgent,
        deviceInfo: cbtAttempts.deviceInfo,
        objectiveScore: cbtAttempts.objectiveScore,
        essayScore: cbtAttempts.essayScore,
        finalScore: cbtAttempts.finalScore,
        isPassed: cbtAttempts.isPassed,
        isSyncedToTarget: cbtAttempts.isSyncedToTarget,
        lastWebcamSnapshot: cbtAttempts.lastWebcamSnapshot,
        lastWebcamCapturedAt: cbtAttempts.lastWebcamCapturedAt,
        currentSectionKey: cbtAttempts.currentSectionKey,
        examId: cbtAttempts.examId,
        examLabelSnapshot: cbtAttempts.examLabelSnapshot,
      })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.scheduleId, scheduleId));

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
              sql`(${cbtAttemptAnswers.attachmentsJson} IS NOT NULL AND jsonb_array_length(${cbtAttemptAnswers.attachmentsJson}) > 0)`,
            ),
          ),
        )
        .groupBy(cbtAttemptAnswers.attemptId);

      for (const row of answerCounts) {
        answeredMap.set(row.attemptId, row.count);
      }
    }

    // Pelanggaran terakhir per attempt (untuk alarm & triase pengawasan).
    const lastViolationByAttempt = new Map<number, { eventType: string; createdAt: Date }>();
    if (attemptIds.length > 0) {
      const violationRows = await cbtDb
        .select({
          attemptId: cbtCheatLogs.attemptId,
          eventType: cbtCheatLogs.eventType,
          createdAt: cbtCheatLogs.createdAt,
        })
        .from(cbtCheatLogs)
        .where(
          and(
            inArray(cbtCheatLogs.attemptId, attemptIds),
            inArray(cbtCheatLogs.eventType, [...CBT_PROCTOR_VIOLATION_EVENT_TYPES]),
          ),
        )
        .orderBy(desc(cbtCheatLogs.createdAt));

      for (const row of violationRows) {
        if (!lastViolationByAttempt.has(row.attemptId)) {
          lastViolationByAttempt.set(row.attemptId, { eventType: row.eventType, createdAt: row.createdAt });
        }
      }
    }

    const attemptByParticipantId = new Map<number, (typeof attempts)[0]>();
    for (const att of attempts) {
      attemptByParticipantId.set(att.participantId, att);
    }

    // State kelompok soal per attempt (ringan, hanya untuk peserta yang punya attempt).
    const sectionByAttempt = new Map<number, Array<typeof cbtAttemptSections.$inferSelect>>();
    if (attemptIds.length > 0) {
      const sectionRows = await cbtDb
        .select()
        .from(cbtAttemptSections)
        .where(inArray(cbtAttemptSections.attemptId, attemptIds))
        .orderBy(cbtAttemptSections.attemptId, cbtAttemptSections.urutan);
      for (const section of sectionRows) {
        const list = sectionByAttempt.get(section.attemptId) || [];
        list.push(section);
        sectionByAttempt.set(section.attemptId, list);
      }
    }

    const now = new Date();
    let countNotStarted = 0;
    let countInProgress = 0;
    let countLocked = 0;
    let countSubmitted = 0;
    let countIdle = 0;
    let countPaused = 0;

    // Ambil log jeda (pause) untuk attempt berstatus LOCKED
    const lockedAttemptIds = attempts.filter((a) => a.status === 'LOCKED').map((a) => a.id);
    const pauseMetaByAttempt = new Map<number, { pausedAt: Date; freezeTimer: boolean }>();
    if (lockedAttemptIds.length > 0) {
      const pauseLogs = await cbtDb
        .select()
        .from(cbtCheatLogs)
        .where(and(inArray(cbtCheatLogs.attemptId, lockedAttemptIds), eq(cbtCheatLogs.eventType, 'WINDOW_BLUR')))
        .orderBy(desc(cbtCheatLogs.id));

      for (const log of pauseLogs) {
        if (!pauseMetaByAttempt.has(log.attemptId)) {
          const meta = log.metadataJson as Record<string, unknown> | null;
          if (meta?.isPause === true && meta?.pausedAt) {
            pauseMetaByAttempt.set(log.attemptId, {
              pausedAt: new Date(meta.pausedAt as string),
              freezeTimer: meta.freezeTimer !== false,
            });
          }
        }
      }
    }

    const participantItems: ProctorParticipantItem[] = participants.map((p) => {
      const att = attemptByParticipantId.get(p.id);
      const overrideObj = schedule.proctorSettings?.participantOverrides?.[p.id] || null;
      const mappedExamId = resolveParticipantExam(p.examId);
      const mappedExamLabel = packageLabelByExamId.get(mappedExamId) ?? null;

      if (!att) {
        countNotStarted++;
        return {
          participantId: p.id,
          nomorPeserta: p.nomorPeserta,
          namaLengkap: p.namaLengkap,
          tipePeserta: p.participantType,
          examId: p.examId,
          examLabel: mappedExamLabel,
          email: p.email,
          instansiAtauProdi: p.instansiAtauProdi,
          accessPin: p.accessPinEncrypted || null,
          isEligibleOverride: p.isEligibleOverride,
          overrideReason: p.overrideReason,
          proctorOverride: overrideObj,
          attempt: null,
        };
      }

      let isPaused = false;
      let remainingSeconds = Math.max(0, Math.floor((att.expiresAt.getTime() - now.getTime()) / 1000));

      if (att.status === 'LOCKED') {
        countLocked++;
        const pauseInfo = pauseMetaByAttempt.get(att.id);
        if (pauseInfo) {
          isPaused = true;
          countPaused++;
          if (pauseInfo.freezeTimer) {
            remainingSeconds = Math.max(0, Math.floor((att.expiresAt.getTime() - pauseInfo.pausedAt.getTime()) / 1000));
          }
        }
      } else if (att.status === 'IN_PROGRESS') {
        countInProgress++;
      } else if (att.status === 'SUBMITTED' || att.status === 'GRADED') {
        countSubmitted++;
      }

      const lastHeartbeat = att.lastHeartbeatAt
        ? att.lastHeartbeatAt.getTime()
        : att.startedAt
          ? att.startedAt.getTime()
          : now.getTime();
      const idleSeconds = Math.max(0, Math.floor((now.getTime() - lastHeartbeat) / 1000));
      const idleThreshold = schedule.proctorSettings?.idleThresholdSeconds || 120;
      const isIdle = att.status === 'IN_PROGRESS' && idleSeconds >= idleThreshold;
      if (isIdle) {
        countIdle++;
      }

      const qOrders = (att.questionOrderJson as number[]) || [];
      const totalQuestions = qOrders.length;
      const answeredCount = answeredMap.get(att.id) || 0;
      const sections = sectionByAttempt.get(att.id) || [];
      const activeSection =
        sections.find((section) => section.sectionKey === att.currentSectionKey) ||
        sections.find((section) => section.status === 'ACTIVE') ||
        null;
      const sectionRemainingSeconds =
        activeSection?.status === 'ACTIVE' && activeSection.expiresAt
          ? Math.max(0, Math.floor((activeSection.expiresAt.getTime() - now.getTime()) / 1000))
          : activeSection
            ? 0
            : null;

      return {
        participantId: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        tipePeserta: p.participantType,
        examId: p.examId,
        examLabel: mappedExamLabel,
        email: p.email,
        instansiAtauProdi: p.instansiAtauProdi,
        accessPin: p.accessPinEncrypted || null,
        isEligibleOverride: p.isEligibleOverride,
        overrideReason: p.overrideReason,
        proctorOverride: overrideObj,
        attempt: {
          id: att.id,
          status: att.status,
          examId: att.examId,
          examLabel: att.examLabelSnapshot ?? packageLabelByExamId.get(att.examId ?? mappedExamId) ?? null,
          startedAt: att.startedAt?.toISOString() || null,
          expiresAt: att.expiresAt?.toISOString() || null,
          submittedAt: att.submittedAt?.toISOString() || null,
          remainingSeconds,
          idleSeconds,
          isIdle,
          isPaused,
          cheatViolationCount: att.cheatViolationCount,
          lockReason: att.lockReason,
          answeredCount,
          totalQuestions,
          objectiveScore: att.objectiveScore ? Number.parseFloat(att.objectiveScore) : null,
          essayScore: att.essayScore ? Number.parseFloat(att.essayScore) : null,
          finalScore: att.finalScore ? Number.parseFloat(att.finalScore) : null,
          isPassed: att.isPassed,
          isSyncedToTarget: att.isSyncedToTarget,
          remainingAtSubmitSeconds:
            att.status === 'SUBMITTED' && att.submittedAt && att.expiresAt
              ? Math.max(0, Math.floor((att.expiresAt.getTime() - att.submittedAt.getTime()) / 1000))
              : null,
          ipAddress: att.ipAddress,
          deviceFingerprint: att.deviceFingerprint,
          userAgent: att.userAgent,
          deviceInfo: att.deviceInfo || buildCbtDeviceInfo(att.userAgent),
          lastHeartbeatAt: att.lastHeartbeatAt?.toISOString() || null,
          heartbeatGapCount: att.heartbeatGapCount,
          lastHeartbeatGapSeconds: att.lastHeartbeatGapSeconds,
          lockedAt: att.lockedAt?.toISOString() || null,
          needsReview: att.heartbeatGapCount > 0,
          lastViolationAt: lastViolationByAttempt.get(att.id)?.createdAt.toISOString() ?? null,
          lastViolationType: lastViolationByAttempt.get(att.id)?.eventType ?? null,
          lastWebcamSnapshot: att.lastWebcamSnapshot,
          lastWebcamCapturedAt: att.lastWebcamCapturedAt?.toISOString() || null,
          currentSectionKey: att.currentSectionKey || null,
          currentSectionName: activeSection?.nama || null,
          sectionRemainingSeconds,
          sectionStatus: activeSection?.status || null,
        },
      };
    });

    const contentChanges = await cbtDb
      .select({
        id: cbtContentChanges.id,
        questionId: cbtContentChanges.questionId,
        action: cbtContentChanges.action,
        actorUserId: cbtContentChanges.actorUserId,
        createdAt: cbtContentChanges.createdAt,
      })
      .from(cbtContentChanges)
      .where(
        and(
          eq(cbtContentChanges.examId, exam.id),
          // Hanya perubahan sejak sesi ini dimulai; perubahan lama tidak relevan.
          gte(cbtContentChanges.createdAt, schedule.waktuMulai),
        ),
      )
      .orderBy(desc(cbtContentChanges.createdAt))
      .limit(5);

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
        waktuMulai: schedule.waktuMulai.toISOString(),
        waktuSelesai: schedule.waktuSelesai?.toISOString() ?? null,
        tokenRuang: schedule.tokenRuang,
        tokenUpdatedAt: schedule.tokenUpdatedAt.toISOString(),
        statusSesi: schedule.statusSesi,
        closingAt: schedule.closingAt?.toISOString() ?? null,
        finalizedAt: schedule.finalizedAt?.toISOString() ?? null,
        closingGraceEndsAt: getCbtClosingGraceEndsAt(schedule)?.toISOString() ?? null,
        examId: schedule.examId,
        examJudul: exam.judul,
        examKode: exam.kodeUjian,
        durasiMenit: exam.durasiMenit,
        kelasKuliahId: schedule.kelasKuliahId,
        kelasNama: kelasInfo?.namaKelas ?? null,
        mataKuliahKode: kelasInfo?.mataKuliahKode ?? null,
        mataKuliahNama: kelasInfo?.mataKuliahNama ?? null,
        periodeId: kelasInfo?.periodeId ?? null,
        maxCheatViolations: schedule.proctorSettings?.maxCheatViolations ?? 3,
        examOwnerNamaSnapshot: exam.ownerNamaSnapshot ?? null,
        passingGrade: exam.passingGrade,
        resultVisibility: exam.resultVisibility,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleOptions: exam.shuffleOptions,
        sessionType: schedule.proctorSettings?.sessionType ?? 'REGULAR',
        parentScheduleName: schedule.proctorSettings?.parentScheduleName ?? null,
        isAssignmentMode: Boolean(schedule.proctorSettings?.isAssignmentMode),
        proctorSettings: resolveCbtProctorSettings(schedule.proctorSettings),
        accessRole,
        proctorPasscode: schedule.proctorSettings?.proctorPasscode,
      },
      proctors: proctors.map((pr) => ({
        id: pr.id,
        userId: pr.userId,
        namaPengawasSnapshot: pr.namaPengawasSnapshot,
        isKoordinator: pr.isKoordinator,
      })),
      packages: packages.map((pkg) => ({
        examId: pkg.examId,
        label: pkg.label,
        urutan: pkg.urutan,
        durasiMenit: pkg.durasiMenit,
        passingGrade: pkg.passingGrade,
        resultVisibility: pkg.resultVisibility,
        shuffleQuestions: pkg.shuffleQuestions,
        shuffleOptions: pkg.shuffleOptions,
        jumlahPeserta: participants.filter((p) => resolveParticipantExam(p.examId) === pkg.examId).length,
      })),
      statistics: {
        totalParticipants: participants.length,
        notStarted: countNotStarted,
        inProgress: countInProgress,
        locked: countLocked,
        submitted: countSubmitted,
        idle: countIdle,
        paused: countPaused,
      },
      participants: participantItems,
      contentChanges: contentChanges.map((change) => ({
        id: change.id,
        questionId: change.questionId,
        action: change.action,
        actorUserId: change.actorUserId,
        createdAt: change.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Melanjutkan peserta yang tidak sengaja submit. Jawaban dipertahankan dan
   * timer memakai sisa waktu saat submit (bukan durasi penuh baru).
   */
  static async resumeSubmittedAttempt(params: {
    scheduleId: number;
    attemptId: number;
    proctorUserId: number;
    proctorName: string;
    reason?: string;
  }): Promise<{
    success: true;
    attemptId: number;
    status: 'IN_PROGRESS';
    remainingSeconds: number;
    newExpiresAt: string;
    message: string;
  }> {
    const { scheduleId, attemptId, proctorUserId, proctorName, reason } = params;
    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        schedule: cbtSchedules,
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
      .limit(1);

    if (!row) throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
    const { attempt, schedule } = row;

    if (attempt.status !== 'SUBMITTED') {
      throw new Error(
        attempt.status === 'GRADED'
          ? 'Peserta tidak dapat dilanjutkan karena nilainya sudah selesai dinilai (GRADED).'
          : `Hanya peserta berstatus SUBMITTED yang dapat dilanjutkan (status saat ini: ${attempt.status}).`,
      );
    }
    if (attempt.isSyncedToTarget) {
      throw new Error(
        'Peserta tidak dapat dilanjutkan karena nilainya sudah disinkronkan ke KHS. Batalkan sinkronisasi terlebih dahulu.',
      );
    }
    if (schedule.statusSesi !== 'BERLANGSUNG') {
      throw new Error('Peserta hanya dapat dilanjutkan saat sesi ujian sedang berlangsung.');
    }

    const now = new Date();
    if (schedule.waktuSelesai && now.getTime() >= schedule.waktuSelesai.getTime()) {
      throw new Error('Sesi ujian telah melewati batas waktu selesai.');
    }
    if (!attempt.submittedAt) {
      throw new Error('Waktu submit peserta tidak tercatat; sisa waktu tidak dapat dihitung.');
    }

    const remainingAtSubmitMs = Math.max(0, attempt.expiresAt.getTime() - attempt.submittedAt.getTime());
    if (remainingAtSubmitMs <= 0) {
      throw new Error('Sisa waktu peserta saat submit sudah habis; peserta tidak dapat dilanjutkan.');
    }

    let newExpiresAtMs = now.getTime() + remainingAtSubmitMs;
    if (schedule.waktuSelesai) {
      newExpiresAtMs = Math.min(newExpiresAtMs, schedule.waktuSelesai.getTime());
    }
    const newExpiresAt = new Date(newExpiresAtMs);

    // Kembalikan timer kelompok aktif dengan sisa waktu saat submit.
    if (attempt.currentSectionKey) {
      const [activeSection] = await cbtDb
        .select()
        .from(cbtAttemptSections)
        .where(
          and(
            eq(cbtAttemptSections.attemptId, attempt.id),
            eq(cbtAttemptSections.sectionKey, attempt.currentSectionKey),
          ),
        )
        .limit(1);
      if (!activeSection) {
        throw new Error('Kelompok soal aktif peserta tidak ditemukan.');
      }
      if (activeSection.status !== 'ACTIVE') {
        throw new Error('Waktu kelompok soal peserta sudah berakhir; peserta tidak dapat dilanjutkan.');
      }
      const remainingSectionMs =
        activeSection.expiresAt != null
          ? Math.max(0, activeSection.expiresAt.getTime() - attempt.submittedAt.getTime())
          : remainingAtSubmitMs;
      if (remainingSectionMs <= 0) {
        throw new Error('Sisa waktu kelompok soal peserta saat submit sudah habis.');
      }
      await cbtDb
        .update(cbtAttemptSections)
        .set({
          expiresAt: new Date(Math.min(now.getTime() + remainingSectionMs, newExpiresAtMs)),
          completedAt: null,
        })
        .where(eq(cbtAttemptSections.id, activeSection.id));
    }

    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_UNLOCK',
      keterangan: `Peserta dilanjutkan setelah submit tidak sengaja oleh ${proctorName}. Sisa waktu ${Math.floor(
        remainingAtSubmitMs / 60_000,
      )} menit ${Math.floor((remainingAtSubmitMs % 60_000) / 1000)} detik dipertahankan. Alasan: ${reason || 'Submit tidak sengaja'}.`,
      metadataJson: {
        proctorUserId,
        proctorName,
        reason: reason || null,
        resumeAfterSubmit: true,
        previousSubmittedAt: attempt.submittedAt.toISOString(),
        remainingSecondsAtSubmit: Math.floor(remainingAtSubmitMs / 1000),
        newExpiresAt: newExpiresAt.toISOString(),
      },
      createdAt: now,
    });

    await cbtDb
      .update(cbtAttempts)
      .set({
        status: 'IN_PROGRESS',
        submittedAt: null,
        expiresAt: newExpiresAt,
        lastHeartbeatAt: now,
        lockReason: null,
        lockedAt: null,
        objectiveScore: '0.00',
        essayScore: '0.00',
        finalScore: '0.00',
        isPassed: false,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      attemptId,
      status: 'IN_PROGRESS',
      remainingSeconds: Math.floor(remainingAtSubmitMs / 1000),
      newExpiresAt: newExpiresAt.toISOString(),
      message: `Peserta berhasil dilanjutkan oleh ${proctorName} dengan sisa waktu ${Math.floor(
        remainingAtSubmitMs / 60_000,
      )} menit.`,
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
          await CbtProctorService.extendActiveSectionTimer(attemptId, pauseDurationMs);
        }
      }
    }

    // Catat log pembukaan kunci oleh pengawas
    // Durasi terblokir dihitung dari saat attempt terkunci sampai dibuka kembali,
    // termasuk ketika peserta hanya menunggu pengawas (tanpa event kembali).
    let lockedStartedAt: Date | null = attempt.status === 'LOCKED' ? attempt.lockedAt : null;
    if (attempt.status === 'LOCKED' && !lockedStartedAt) {
      const [lastViolationLog] = await cbtDb
        .select({ createdAt: cbtCheatLogs.createdAt })
        .from(cbtCheatLogs)
        .where(
          and(
            eq(cbtCheatLogs.attemptId, attemptId),
            notInArray(cbtCheatLogs.eventType, ['RETURN_TO_EXAM', 'PROCTOR_UNLOCK']),
          ),
        )
        .orderBy(desc(cbtCheatLogs.id))
        .limit(1);
      lockedStartedAt = lastViolationLog?.createdAt ?? null;
    }
    const lockedDurationMs = lockedStartedAt ? Math.max(0, now.getTime() - lockedStartedAt.getTime()) : null;
    const lockedDurationText =
      lockedDurationMs !== null
        ? `${Math.floor(lockedDurationMs / 60_000)} menit ${Math.floor((lockedDurationMs % 60_000) / 1000)} detik`
        : null;

    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_UNLOCK',
      keterangan: `Kunci layar dibuka / ujian dilanjutkan oleh Pengawas: ${proctorName}.${timeCompensatedSeconds > 0 ? ` Timer dibekukan selama ${timeCompensatedSeconds} detik dan dikompensasikan penuh.` : ''}${lockedDurationText ? ` Terkunci selama ${lockedDurationText} menunggu pengawas.` : ''} Alasan: ${reason || 'Verifikasi pengawas OK'}.`,
      metadataJson: {
        proctorUserId,
        proctorName,
        reason: reason || null,
        unlockedAt: now.toISOString(),
        lockedAt: lockedStartedAt?.toISOString() ?? null,
        lockedDurationMs,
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
        lockedAt: null,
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
   * Menambah waktu pada section aktif (jika paket memakai timer kelompok).
   */
  private static async extendActiveSectionTimer(attemptId: number, addedMs: number): Promise<void> {
    if (addedMs <= 0) return;
    const [active] = await cbtDb
      .select({
        id: cbtAttemptSections.id,
        expiresAt: cbtAttemptSections.expiresAt,
      })
      .from(cbtAttemptSections)
      .where(and(eq(cbtAttemptSections.attemptId, attemptId), eq(cbtAttemptSections.status, 'ACTIVE')))
      .limit(1);
    if (!active?.expiresAt) return;
    await cbtDb
      .update(cbtAttemptSections)
      .set({ expiresAt: new Date(active.expiresAt.getTime() + addedMs) })
      .where(eq(cbtAttemptSections.id, active.id));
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
    const minutes = Number(extraMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      throw new Error('Durasi tambahan wajib diisi (1-180 menit).');
    }
    const now = new Date();
    const addedMs = minutes * 60 * 1000;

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

      await CbtProctorService.extendActiveSectionTimer(attemptId, addedMs);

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
      await CbtProctorService.extendActiveSectionTimer(att.id, addedMs);
    }

    return {
      success: true,
      extraMinutes,
      affectedAttemptsCount: activeAttempts.length,
      message: `Berhasil menambahkan waktu ${extraMinutes} menit untuk ${activeAttempts.length} peserta aktif.`,
    };
  }

  /**
   * Mengumpulkan seluruh attempt aktif pada satu jadwal dengan penanganan
   * error per peserta. Dipakai saat pengawas menutup sesi.
   */
  private static async finalizeScheduleAttempts(
    scheduleId: number,
    proctorUserId: number,
    proctorName: string,
    reason: string,
  ): Promise<{ total: number; submitted: number; failed: number; errors: string[] }> {
    const activeAttempts = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED'])));

    let submitted = 0;
    const errors: string[] = [];
    const batchSize = 5;

    for (let i = 0; i < activeAttempts.length; i += batchSize) {
      const batch = activeAttempts.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (attempt) => {
          try {
            await cbtDb.insert(cbtCheatLogs).values({
              attemptId: attempt.id,
              eventType: 'PROCTOR_FORCE_SUBMIT',
              keterangan: `Sesi ujian ditutup oleh ${proctorName}. Seluruh progres jawaban dikumpulkan otomatis. Alasan: ${reason}.`,
              metadataJson: {
                proctorUserId,
                proctorName,
                reason,
                sessionClosed: true,
                forceSubmittedAt: new Date().toISOString(),
              },
            });
            await CbtExamPortalService.finishExamAttempt(attempt.id);
            submitted += 1;
          } catch (error) {
            errors.push(`Attempt ${attempt.id}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }),
      );
    }

    return {
      total: activeAttempts.length,
      submitted,
      failed: errors.length,
      errors,
    };
  }

  /**
   * Finalisasi sesi yang grace period-nya sudah habis. Idempoten dan dapat
   * dipanggil dari timer maupun secara lazy saat ada akses berikutnya.
   */
  static async finalizeClosingSchedulesIfDue(scheduleId?: number): Promise<{
    finalizedCount: number;
    submitted: number;
    failed: number;
  }> {
    const now = new Date();
    const conditions = [isNotNull(cbtSchedules.closingAt), isNull(cbtSchedules.finalizedAt)];
    if (scheduleId) conditions.push(eq(cbtSchedules.id, scheduleId));

    const candidates = await cbtDb
      .select({
        id: cbtSchedules.id,
        closingAt: cbtSchedules.closingAt,
      })
      .from(cbtSchedules)
      .where(and(...conditions));

    const due = candidates.filter(
      (row) => row.closingAt != null && now.getTime() >= row.closingAt.getTime() + getCbtClosingGraceMs(),
    );
    if (due.length === 0) return { finalizedCount: 0, submitted: 0, failed: 0 };

    let finalizedCount = 0;
    let submitted = 0;
    let failed = 0;
    for (const row of due) {
      const summary = await CbtProctorService.finalizeScheduleAttempts(
        row.id,
        0,
        'Sistem',
        'Grace period penutupan sesi berakhir',
      );
      await cbtDb
        .update(cbtSchedules)
        .set({ finalizedAt: new Date() })
        .where(and(eq(cbtSchedules.id, row.id), isNull(cbtSchedules.finalizedAt)));
      finalizedCount += 1;
      submitted += summary.submitted;
      failed += summary.failed;
    }

    return { finalizedCount, submitted, failed };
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
          lockedAt: sql`COALESCE(${cbtAttempts.lockedAt}, ${now})`,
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
          lockedAt: sql`COALESCE(${cbtAttempts.lockedAt}, ${now})`,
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
   * Menjeda timer khusus seluruh peserta yang sedang idle / kehilangan koneksi
   */
  static async pauseIdleParticipants(
    scheduleId: number,
    proctorUserId: number,
    proctorName: string,
    thresholdSeconds = 120,
    reason?: string,
  ) {
    const now = new Date();
    const thresholdMs = thresholdSeconds * 1000;
    const idleCutoff = new Date(now.getTime() - thresholdMs);

    // Ambil peserta IN_PROGRESS yang lastHeartbeatAt <= idleCutoff
    const idleAttempts = await cbtDb
      .select({ id: cbtAttempts.id, participantId: cbtAttempts.participantId })
      .from(cbtAttempts)
      .where(
        and(
          eq(cbtAttempts.scheduleId, scheduleId),
          eq(cbtAttempts.status, 'IN_PROGRESS'),
          sql`${cbtAttempts.lastHeartbeatAt} <= ${idleCutoff}`,
        ),
      );

    if (idleAttempts.length === 0) {
      return {
        success: true,
        pausedCount: 0,
        message: 'Tidak ada peserta yang terdeteksi idle / terputus koneksi saat ini.',
      };
    }

    const pauseReason =
      reason || 'Ujian dijeda otomatis oleh Pengawas karena terdeteksi Idle / Terputus Koneksi (Timer Dibekukan)';

    for (const att of idleAttempts) {
      await cbtDb
        .update(cbtAttempts)
        .set({
          status: 'LOCKED',
          lockReason: pauseReason,
          lockedAt: sql`COALESCE(${cbtAttempts.lockedAt}, ${now})`,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, att.id));

      await cbtDb.insert(cbtCheatLogs).values({
        attemptId: att.id,
        eventType: 'WINDOW_BLUR',
        keterangan: `Ujian dijeda oleh Pengawas: ${proctorName}. Alasan: ${pauseReason}.`,
        metadataJson: {
          proctorUserId,
          proctorName,
          pausedAt: now.toISOString(),
          isPause: true,
          freezeTimer: true,
          isIdlePause: true,
          idleThresholdSeconds: thresholdSeconds,
        },
        createdAt: now,
      });
    }

    return {
      success: true,
      pausedCount: idleAttempts.length,
      message: `Berhasil membekukan timer untuk ${idleAttempts.length} peserta yang idle/terputus koneksi.`,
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

    if (attempt.status === 'GRADED') {
      throw new Error('Sesi tidak dapat di-reset karena nilainya sudah selesai dinilai (GRADED).');
    }
    if (attempt.isSyncedToTarget) {
      throw new Error(
        'Sesi tidak dapat di-reset karena nilainya sudah disinkronkan ke KHS. Batalkan sinkronisasi terlebih dahulu.',
      );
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
   * Mengizinkan Peserta Berpindah Perangkat (Reset Device Binding oleh Pengawas)
   */
  static async resetParticipantDevice(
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

    if (attempt.status !== 'IN_PROGRESS' && attempt.status !== 'LOCKED') {
      throw new Error(
        `Izin pindah perangkat hanya berlaku untuk sesi aktif atau terkunci (status: ${attempt.status}).`,
      );
    }

    const now = new Date();
    const revokedToken = `revoked_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    await cbtDb
      .update(cbtAttempts)
      .set({
        deviceFingerprint: null,
        activeSessionToken: revokedToken,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    await cbtDb.insert(cbtCheatLogs).values({
      attemptId,
      eventType: 'PROCTOR_UNLOCK',
      keterangan: `Pengawas ${proctorName} mengizinkan peserta berpindah perangkat.${reason ? ` Alasan: ${reason}.` : ''}`,
      metadataJson: {
        isDeviceReset: true,
        previousDeviceFingerprint: attempt.deviceFingerprint || null,
        proctorUserId,
        proctorName,
        reason: reason || null,
        resetAt: now.toISOString(),
      },
      createdAt: now,
    });

    return {
      success: true,
      attemptId,
      message: `Izin pindah perangkat untuk peserta telah dibuka oleh ${proctorName}. Perangkat lama otomatis diputus dan perangkat baru akan terikat saat login.`,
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
   * Helper untuk mencocokkan identitas mahasiswa ke tabel mahasiswa dan users
   */
  static async resolveMahasiswaIdentity(identifier: string, mahasiswaId?: number) {
    const cleanId = (identifier || '').trim();
    if (!cleanId && !mahasiswaId) return null;

    let targetMhs: typeof mahasiswa.$inferSelect | undefined;

    if (mahasiswaId) {
      const [m] = await db
        .select()
        .from(mahasiswa)
        .where(eq(mahasiswa.id, Number(mahasiswaId)))
        .limit(1);
      targetMhs = m;
    }

    if (!targetMhs && cleanId) {
      const isEmail = cleanId.includes('@');
      const [m] = await db
        .select()
        .from(mahasiswa)
        .where(
          isEmail
            ? sql`LOWER(TRIM(${mahasiswa.email})) = LOWER(TRIM(${cleanId}))`
            : sql`UPPER(TRIM(${mahasiswa.nim})) = UPPER(TRIM(${cleanId}))`,
        )
        .limit(1);
      targetMhs = m;
    }

    let userId: number | null = null;
    if (targetMhs?.email) {
      const [u] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${targetMhs.email}))`)
        .limit(1);
      if (u) userId = u.id;
    } else if (cleanId.includes('@')) {
      const [u] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${cleanId}))`)
        .limit(1);
      if (u) userId = u.id;
    }

    if (targetMhs) {
      return {
        mahasiswaId: targetMhs.id,
        userId,
        nim: targetMhs.nim.trim().toUpperCase(),
        nama: targetMhs.nama.trim(),
        email: targetMhs.email?.trim() || null,
      };
    }

    return {
      mahasiswaId: null,
      userId,
      nim: cleanId,
      nama: null,
      email: cleanId.includes('@') ? cleanId : null,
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
      /** Paket soal sesi untuk peserta ini (NULL/undefined = paket utama). */
      examId?: number | null;
    },
  ) {
    const rawNomor = data.nomorPeserta.trim();
    const rawNama = data.namaLengkap.trim();
    if (!rawNomor || !rawNama) {
      throw new Error('Nomor peserta dan nama lengkap wajib diisi.');
    }

    const resolvedExamId =
      data.examId === null || data.examId === undefined
        ? null
        : (await CbtProctorService.resolveSchedulePackageOrThrow(scheduleId, Number(data.examId))).examId;

    const pType = data.participantType || 'MAHASISWA';
    let resolvedNomor = rawNomor;
    let resolvedMahasiswaId = data.mahasiswaId ? Number(data.mahasiswaId) : null;
    let resolvedUserId: number | null = null;
    let resolvedEmail = data.email?.trim() || null;
    let resolvedNama = rawNama;

    if (pType === 'MAHASISWA') {
      const resolved = await CbtProctorService.resolveMahasiswaIdentity(rawNomor, resolvedMahasiswaId || undefined);
      if (resolved) {
        resolvedNomor = resolved.nim;
        resolvedMahasiswaId = resolved.mahasiswaId;
        resolvedUserId = resolved.userId;
        if (!resolvedEmail && resolved.email) resolvedEmail = resolved.email;
        if (resolved.nama && (!rawNama || rawNama.startsWith('Peserta '))) resolvedNama = resolved.nama;
      }
    }

    const upperNomor = resolvedNomor.toUpperCase();
    const existingConds = [sql`UPPER(TRIM(${cbtParticipants.nomorPeserta})) = ${upperNomor}`];
    if (resolvedMahasiswaId) {
      existingConds.push(eq(cbtParticipants.mahasiswaId, resolvedMahasiswaId));
    }
    if (resolvedUserId) {
      existingConds.push(eq(cbtParticipants.userId, resolvedUserId));
    }

    const [existing] = await cbtDb
      .select({ id: cbtParticipants.id, nomorPeserta: cbtParticipants.nomorPeserta })
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.scheduleId, scheduleId), or(...existingConds)))
      .limit(1);

    if (existing) {
      throw new Error(`Peserta "${resolvedNomor}" sudah terdaftar pada sesi ujian ini.`);
    }

    const isNonSimak = pType === 'PMB' || pType === 'EXTERNAL';
    let pinPlain: string | null = null;
    let pinHash: string | null = null;
    if (isNonSimak) {
      pinPlain = CbtProctorService.generateRandomPin(6);
      pinHash = await Bun.password.hash(pinPlain);
    }

    const now = new Date();
    const [inserted] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId,
        nomorPeserta: resolvedNomor,
        namaLengkap: resolvedNama,
        participantType: pType,
        email: resolvedEmail,
        instansiAtauProdi: data.instansiAtauProdi?.trim() || null,
        mahasiswaId: resolvedMahasiswaId,
        userId: resolvedUserId,
        examId: resolvedExamId,
        accessPinEncrypted: pinPlain,
        accessPinHash: pinHash,
        createdAt: now,
      })
      .returning();

    // Tambah ulang peserta = batalkan pengecualian sesi ini.
    await CbtProctorService.clearScheduleExclusions(scheduleId, {
      nomorPeserta: resolvedNomor,
      mahasiswaId: resolvedMahasiswaId,
      userId: resolvedUserId,
      email: resolvedEmail,
    });

    return {
      success: true,
      message: `Peserta ${resolvedNama} (${resolvedNomor}) berhasil didaftarkan ke ruang ujian.`,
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
      /** Paket soal sesi untuk seluruh peserta yang ditambahkan. */
      examId?: number | null;
      participants?: Array<{
        nomorPeserta: string;
        namaLengkap?: string;
        email?: string;
        instansiAtauProdi?: string;
        participantType?: 'MAHASISWA' | 'PMB' | 'EXTERNAL';
        mahasiswaId?: number;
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

    const bulkExamId =
      params.examId === null || params.examId === undefined
        ? null
        : (await CbtProctorService.resolveSchedulePackageOrThrow(scheduleId, Number(params.examId))).examId;

    const candidateList: Array<{
      nomorPeserta: string;
      namaLengkap: string;
      email?: string;
      instansiAtauProdi?: string;
      participantType: 'MAHASISWA' | 'PMB' | 'EXTERNAL';
      mahasiswaId?: number;
      userId?: number;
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
          userId: users.id,
        })
        .from(krs)
        .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
        .leftJoin(users, sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${mahasiswa.email}))`)
        .where(eq(krs.kelasKuliahId, targetKelasId));

      for (const e of enrolled) {
        candidateList.push({
          nomorPeserta: e.nim.trim().toUpperCase(),
          namaLengkap: e.nama.trim(),
          email: e.email || undefined,
          participantType: 'MAHASISWA',
          mahasiswaId: e.mahasiswaId,
          userId: e.userId || undefined,
        });
      }
    }

    // 2. Sumber dari Raw Text (Multi-line paste: CSV / list NIM)
    const rawItems: Array<{ nomor: string; nama?: string; email?: string; prodi?: string }> = [];
    if (params.rawText && params.rawText.trim().length > 0) {
      const lines = params.rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      const HEADER_TOKEN_REGEX =
        /^(nim|no\.?|no\.?\s*peserta|nomor|nomor[\s_-]*peserta|id[\s_-]*peserta|email|identifier)$/i;

      for (const line of lines) {
        const parts = line.split(/[,;\t]/).map((p) => p.trim());
        const nomor = parts[0];
        if (!nomor) continue;
        if (HEADER_TOKEN_REGEX.test(nomor)) continue;

        rawItems.push({
          nomor,
          nama: parts[1] || undefined,
          email: parts[2] || undefined,
          prodi: parts[3] || undefined,
        });
      }
    }

    // Batch resolve mahasiswa & users untuk RAW_TEXT dan MANUAL_LIST
    const manualItems = params.participants || [];
    const allPendingNims: string[] = [];
    const allPendingEmails: string[] = [];

    for (const r of rawItems) {
      if (r.nomor.includes('@')) {
        allPendingEmails.push(r.nomor.toLowerCase());
      } else {
        allPendingNims.push(r.nomor.toUpperCase());
      }
      if (r.email) allPendingEmails.push(r.email.toLowerCase());
    }

    for (const p of manualItems) {
      const pNomor = p.nomorPeserta.trim();
      if (pNomor.includes('@')) {
        allPendingEmails.push(pNomor.toLowerCase());
      } else {
        allPendingNims.push(pNomor.toUpperCase());
      }
      if (p.email) allPendingEmails.push(p.email.trim().toLowerCase());
    }

    const mhsConditions = [];
    if (allPendingNims.length > 0) {
      mhsConditions.push(inArray(sql`UPPER(TRIM(${mahasiswa.nim}))`, allPendingNims));
    }
    if (allPendingEmails.length > 0) {
      mhsConditions.push(inArray(sql`LOWER(TRIM(${mahasiswa.email}))`, allPendingEmails));
    }

    const mhsList =
      mhsConditions.length > 0
        ? await db
            .select({
              id: mahasiswa.id,
              nim: mahasiswa.nim,
              nama: mahasiswa.nama,
              email: mahasiswa.email,
            })
            .from(mahasiswa)
            .where(or(...mhsConditions))
        : [];

    const mhsByNim = new Map(mhsList.map((m) => [m.nim.trim().toUpperCase(), m]));
    const mhsByEmail = new Map(mhsList.filter((m) => m.email).map((m) => [m.email!.trim().toLowerCase(), m]));

    // Resolve user IDs dari email
    const allEmailsToResolve = Array.from(
      new Set([...allPendingEmails, ...mhsList.map((m) => m.email?.trim().toLowerCase()).filter(Boolean)] as string[]),
    );

    const userList =
      allEmailsToResolve.length > 0
        ? await db
            .select({ id: users.id, email: users.email })
            .from(users)
            .where(inArray(sql`LOWER(TRIM(${users.email}))`, allEmailsToResolve))
        : [];

    const userByEmail = new Map(userList.map((u) => [u.email.toLowerCase(), u.id]));

    // Proses RAW_TEXT
    for (const item of rawItems) {
      const upperNomor = item.nomor.toUpperCase();
      const lowerNomor = item.nomor.toLowerCase();
      const matchedMhs =
        mhsByNim.get(upperNomor) ||
        (item.nomor.includes('@') ? mhsByEmail.get(lowerNomor) : undefined) ||
        (item.email ? mhsByEmail.get(item.email.toLowerCase()) : undefined);

      const mId = matchedMhs?.id;
      const canonicalNim = matchedMhs ? matchedMhs.nim.trim().toUpperCase() : item.nomor;
      const resolvedNama = matchedMhs?.nama || item.nama || `Peserta ${canonicalNim}`;
      const resolvedEmail = item.email || matchedMhs?.email || (item.nomor.includes('@') ? item.nomor : undefined);
      const resolvedUserId = resolvedEmail ? userByEmail.get(resolvedEmail.toLowerCase()) : undefined;

      candidateList.push({
        nomorPeserta: canonicalNim,
        namaLengkap: resolvedNama,
        email: resolvedEmail,
        participantType: 'MAHASISWA',
        mahasiswaId: mId,
        userId: resolvedUserId,
        instansiAtauProdi: item.prodi,
      });
    }

    // 3. Sumber dari Structured Array
    for (const p of manualItems) {
      if (!p.nomorPeserta) continue;
      const cleanNomor = p.nomorPeserta.trim();
      const upperNomor = cleanNomor.toUpperCase();
      const lowerNomor = cleanNomor.toLowerCase();
      const pType = p.participantType || 'MAHASISWA';

      let mId = p.mahasiswaId ? Number(p.mahasiswaId) : undefined;
      let canonicalNim = cleanNomor;
      let resolvedNama = p.namaLengkap?.trim() || `Peserta ${cleanNomor}`;
      let resolvedEmail = p.email?.trim();
      let resolvedUserId: number | undefined;

      if (pType === 'MAHASISWA') {
        const matchedMhs =
          (mId ? mhsList.find((m) => m.id === mId) : undefined) ||
          mhsByNim.get(upperNomor) ||
          (cleanNomor.includes('@') ? mhsByEmail.get(lowerNomor) : undefined) ||
          (p.email ? mhsByEmail.get(p.email.toLowerCase()) : undefined);

        if (matchedMhs) {
          mId = matchedMhs.id;
          canonicalNim = matchedMhs.nim.trim().toUpperCase();
          resolvedNama = p.namaLengkap?.trim() || matchedMhs.nama;
          resolvedEmail = resolvedEmail || matchedMhs.email || undefined;
        }
        if (resolvedEmail) {
          resolvedUserId = userByEmail.get(resolvedEmail.toLowerCase());
        }
      }

      candidateList.push({
        nomorPeserta: canonicalNim,
        namaLengkap: resolvedNama,
        email: resolvedEmail,
        instansiAtauProdi: p.instansiAtauProdi?.trim(),
        participantType: pType,
        mahasiswaId: mId,
        userId: resolvedUserId,
      });
    }

    if (candidateList.length === 0) {
      throw new Error('Tidak ada data peserta valid yang dapat diproses.');
    }

    // Ambil daftar peserta yang sudah terdaftar untuk sesi ini (deduplikasi)
    const existingParticipants = await cbtDb
      .select({
        nomorPeserta: cbtParticipants.nomorPeserta,
        mahasiswaId: cbtParticipants.mahasiswaId,
        userId: cbtParticipants.userId,
      })
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId));

    const existingNomorSet = new Set(existingParticipants.map((p) => p.nomorPeserta.trim().toUpperCase()));
    const existingMahasiswaIdSet = new Set(existingParticipants.map((p) => p.mahasiswaId).filter(Boolean) as number[]);
    const existingUserIdSet = new Set(existingParticipants.map((p) => p.userId).filter(Boolean) as number[]);

    let addedCount = 0;
    let skippedCount = 0;
    const now = new Date();

    for (const c of candidateList) {
      const upperNomor = c.nomorPeserta.trim().toUpperCase();
      if (
        existingNomorSet.has(upperNomor) ||
        (c.mahasiswaId && existingMahasiswaIdSet.has(c.mahasiswaId)) ||
        (c.userId && existingUserIdSet.has(c.userId))
      ) {
        skippedCount++;
        continue;
      }

      const isNonSimak = c.participantType === 'PMB' || c.participantType === 'EXTERNAL';
      let pinPlain: string | null = null;
      let pinHash: string | null = null;
      if (isNonSimak) {
        pinPlain = CbtProctorService.generateRandomPin(6);
        pinHash = await Bun.password.hash(pinPlain);
      }

      await cbtDb.insert(cbtParticipants).values({
        scheduleId,
        nomorPeserta: c.nomorPeserta,
        namaLengkap: c.namaLengkap,
        participantType: c.participantType,
        email: c.email || null,
        instansiAtauProdi: c.instansiAtauProdi || null,
        mahasiswaId: c.mahasiswaId || null,
        userId: c.userId || null,
        examId: bulkExamId,
        accessPinEncrypted: pinPlain,
        accessPinHash: pinHash,
        createdAt: now,
      });

      // Peserta yang ditambahkan ulang tidak lagi dikecualikan dari sesi ini.
      await CbtProctorService.clearScheduleExclusions(scheduleId, {
        nomorPeserta: c.nomorPeserta,
        mahasiswaId: c.mahasiswaId,
        userId: c.userId,
        email: c.email,
      });

      existingNomorSet.add(upperNomor);
      if (c.mahasiswaId) existingMahasiswaIdSet.add(c.mahasiswaId);
      if (c.userId) existingUserIdSet.add(c.userId);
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
   * Identitas minimum untuk mencocokkan peserta CBT lintas tabel.
   */
  static buildExclusionIdentityConditions(identity: CbtParticipantIdentity): SQL<unknown>[] {
    const conditions: SQL<unknown>[] = [];
    const nomor = identity.nomorPeserta?.trim().toUpperCase();
    if (nomor) {
      conditions.push(sql`UPPER(TRIM(${cbtScheduleExclusions.nomorPeserta})) = ${nomor}`);
    }
    if (identity.mahasiswaId) {
      conditions.push(eq(cbtScheduleExclusions.mahasiswaId, identity.mahasiswaId));
    }
    if (identity.userId) {
      conditions.push(eq(cbtScheduleExclusions.userId, identity.userId));
    }
    if (identity.email) {
      conditions.push(sql`LOWER(TRIM(${cbtScheduleExclusions.email})) = LOWER(TRIM(${identity.email}))`);
    }
    return conditions;
  }

  /**
   * Mencatat bahwa peserta sengaja dikeluarkan dari sesi. Baris ini membuat
   * jadwal tidak lagi muncul di portal mahasiswa (fallback KRS) dan memblokir
   * auto-enroll saat login.
   */
  static async recordScheduleExclusion(
    scheduleId: number,
    identity: CbtParticipantIdentity,
    opts?: { alasan?: string; namaSnapshot?: string; createdBy?: number },
  ): Promise<void> {
    const nomor = identity.nomorPeserta?.trim().toUpperCase();
    if (!nomor) return;

    // Hindari duplikat identitas (mis. nomor lama vs NIM kanonik).
    await CbtProctorService.clearScheduleExclusions(scheduleId, identity);

    await cbtDb
      .insert(cbtScheduleExclusions)
      .values({
        scheduleId,
        nomorPeserta: nomor,
        userId: identity.userId || null,
        mahasiswaId: identity.mahasiswaId || null,
        email: identity.email?.trim() || null,
        namaSnapshot: opts?.namaSnapshot?.trim() || null,
        alasan: opts?.alasan?.trim() || null,
        createdBy: opts?.createdBy || null,
      })
      .onConflictDoNothing();
  }

  /**
   * Menghapus pengecualian saat peserta ditambahkan kembali ke sesi.
   */
  static async clearScheduleExclusions(scheduleId: number, identity: CbtParticipantIdentity): Promise<void> {
    const conditions = CbtProctorService.buildExclusionIdentityConditions(identity);
    if (conditions.length === 0) return;

    await cbtDb
      .delete(cbtScheduleExclusions)
      .where(and(eq(cbtScheduleExclusions.scheduleId, scheduleId), or(...conditions)));
  }

  /**
   * Apakah identitas ini sedang dikecualikan dari sesi tertentu.
   */
  static async isScheduleExcludedForIdentity(scheduleId: number, identity: CbtParticipantIdentity): Promise<boolean> {
    const conditions = CbtProctorService.buildExclusionIdentityConditions(identity);
    if (conditions.length === 0) return false;

    const [row] = await cbtDb
      .select({ id: cbtScheduleExclusions.id })
      .from(cbtScheduleExclusions)
      .where(and(eq(cbtScheduleExclusions.scheduleId, scheduleId), or(...conditions)))
      .limit(1);
    return Boolean(row);
  }

  /**
   * Seluruh sesi yang dikecualikan untuk identitas ini (filter portal mahasiswa).
   */
  static async getExcludedScheduleIdsForIdentity(identity: CbtParticipantIdentity): Promise<Set<number>> {
    const conditions = CbtProctorService.buildExclusionIdentityConditions(identity);
    if (conditions.length === 0) return new Set<number>();

    const rows = await cbtDb
      .select({ scheduleId: cbtScheduleExclusions.scheduleId })
      .from(cbtScheduleExclusions)
      .where(or(...conditions));
    return new Set(rows.map((row) => row.scheduleId));
  }

  /**
   * Mengeluarkan / Menghapus Peserta dari Sesi Ujian CBT.
   *
   * Selain menghapus baris peserta & attempt, identitas dicatat ke
   * `cbt_schedule_exclusions` agar sesi tidak muncul lagi di portal mahasiswa
   * (fallback KRS) dan login dengan token ruang ini ditolak.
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

    // Catat pengecualian agar jadwal tidak muncul lagi di portal mahasiswa
    // (fallback KRS) dan login dengan token ruang ini ditolak.
    await CbtProctorService.recordScheduleExclusion(
      scheduleId,
      {
        nomorPeserta: participant.nomorPeserta,
        mahasiswaId: participant.mahasiswaId,
        userId: participant.userId,
        email: participant.email,
      },
      {
        alasan: 'Dikeluarkan dari sesi oleh pengawas',
        namaSnapshot: participant.namaLengkap,
      },
    );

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
   * Aksi massal pengawas terhadap peserta terpilih. Setiap item diproses
   * individual agar kegagalan satu peserta tidak membatalkan peserta lain.
   */
  static async bulkParticipantAction(
    scheduleId: number,
    params: {
      action: CbtBulkParticipantAction;
      attemptIds?: number[];
      participantIds?: number[];
      extraMinutes?: number;
      freezeTimer?: boolean;
      reason?: string;
    },
    proctorUserId: number,
    proctorName: string,
  ): Promise<CbtBulkParticipantActionResult> {
    const action = params.action;
    const normalizeIds = (ids?: number[]) =>
      Array.from(new Set((ids ?? []).map(Number).filter((id) => Number.isInteger(id) && id > 0)));

    const reason = params.reason?.trim() || undefined;
    const failed: CbtBulkParticipantActionResult['failed'] = [];
    let succeeded = 0;

    if (action === 'REMOVE_PARTICIPANT') {
      const ids = normalizeIds(params.participantIds);
      if (ids.length === 0) throw new Error('Pilih minimal satu peserta untuk dikeluarkan.');
      if (ids.length > 50) throw new Error('Maksimal 50 peserta per permintaan aksi massal.');

      const rows = await cbtDb
        .select({
          id: cbtParticipants.id,
          namaLengkap: cbtParticipants.namaLengkap,
        })
        .from(cbtParticipants)
        .where(and(eq(cbtParticipants.scheduleId, scheduleId), inArray(cbtParticipants.id, ids)));
      const participantMap = new Map(rows.map((row) => [row.id, row]));

      for (const participantId of ids) {
        const participant = participantMap.get(participantId);
        if (!participant) {
          failed.push({
            participantId,
            nama: `Peserta #${participantId}`,
            error: 'Peserta bukan bagian dari sesi ujian ini.',
          });
          continue;
        }
        try {
          await CbtProctorService.removeParticipant(scheduleId, participantId);
          succeeded++;
        } catch (e: unknown) {
          failed.push({
            participantId,
            nama: participant.namaLengkap,
            error: e instanceof Error ? e.message : 'Gagal mengeluarkan peserta.',
          });
        }
      }

      return {
        success: true,
        action,
        requested: ids.length,
        succeeded,
        failed,
        message: `${succeeded} dari ${ids.length} peserta berhasil dikeluarkan.`,
      };
    }

    const ids = normalizeIds(params.attemptIds);
    if (ids.length === 0) throw new Error('Pilih minimal satu peserta untuk diproses.');
    if (ids.length > 50) throw new Error('Maksimal 50 peserta per permintaan aksi massal.');
    if (action === 'EXTRA_TIME') {
      const minutes = Number(params.extraMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
        throw new Error('Durasi tambahan wajib diisi (1-180 menit).');
      }
    }
    if (action === 'RESET_ATTEMPT' && (!reason || reason.length < 3)) {
      throw new Error('Alasan reset sesi wajib diisi minimal 3 karakter.');
    }

    const rows = await cbtDb
      .select({
        attemptId: cbtAttempts.id,
        participantId: cbtAttempts.participantId,
        status: cbtAttempts.status,
        namaLengkap: cbtParticipants.namaLengkap,
        nomorPeserta: cbtParticipants.nomorPeserta,
      })
      .from(cbtAttempts)
      .innerJoin(cbtParticipants, eq(cbtAttempts.participantId, cbtParticipants.id))
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.id, ids)));
    const attemptMap = new Map(rows.map((row) => [row.attemptId, row]));

    const isEligible = (status: string): boolean => {
      if (action === 'UNLOCK' || action === 'RESUME') return status === 'LOCKED';
      if (action === 'PAUSE') return status === 'IN_PROGRESS';
      if (action === 'FORCE_SUBMIT' || action === 'EXTRA_TIME' || action === 'RESET_DEVICE') {
        return status === 'IN_PROGRESS' || status === 'LOCKED';
      }
      if (action === 'RESUME_SUBMITTED') return status === 'SUBMITTED';
      return true;
    };

    const ineligibleMessage = (status: string): string => {
      if (action === 'UNLOCK' || action === 'RESUME') {
        return status === 'IN_PROGRESS'
          ? 'Peserta sedang mengerjakan (tidak terkunci).'
          : `Peserta berstatus ${status} tidak dapat dibuka kuncinya.`;
      }
      if (action === 'PAUSE') return `Peserta berstatus ${status} tidak dapat dijeda.`;
      if (action === 'FORCE_SUBMIT') return `Peserta berstatus ${status} tidak dapat dikumpulkan paksa.`;
      if (action === 'EXTRA_TIME') return `Peserta berstatus ${status} tidak dapat ditambah waktu.`;
      if (action === 'RESET_DEVICE') return `Peserta berstatus ${status} tidak dapat dipindah perangkat.`;
      if (action === 'RESUME_SUBMITTED')
        return `Peserta berstatus ${status} bukan hasil submit yang dapat dilanjutkan.`;
      return `Aksi tidak tersedia untuk status ${status}.`;
    };

    for (const attemptId of ids) {
      const attempt = attemptMap.get(attemptId);
      if (!attempt) {
        failed.push({
          attemptId,
          nama: `Sesi #${attemptId}`,
          error: 'Data pengerjaan bukan bagian dari sesi ujian ini.',
        });
        continue;
      }

      if (!isEligible(attempt.status)) {
        failed.push({
          attemptId,
          participantId: attempt.participantId,
          nama: attempt.namaLengkap,
          error: ineligibleMessage(attempt.status),
        });
        continue;
      }

      try {
        switch (action) {
          case 'UNLOCK':
            await CbtProctorService.unlockParticipant(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Verifikasi pengawas OK (aksi massal)',
            );
            break;
          case 'RESUME':
            await CbtProctorService.resumeExam(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Dilanjutkan oleh pengawas (aksi massal)',
            );
            break;
          case 'PAUSE':
            await CbtProctorService.pauseExam(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Ujian dijeda oleh pengawas (aksi massal)',
              params.freezeTimer !== false,
            );
            break;
          case 'FORCE_SUBMIT':
            await CbtProctorService.forceSubmitAttempt(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Dikumpulkan paksa oleh pengawas (aksi massal)',
            );
            break;
          case 'EXTRA_TIME':
            await CbtProctorService.addExtraTime(
              scheduleId,
              attemptId,
              Number(params.extraMinutes),
              proctorUserId,
              proctorName,
              reason || 'Kompensasi waktu oleh pengawas (aksi massal)',
            );
            break;
          case 'RESET_DEVICE':
            await CbtProctorService.resetParticipantDevice(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Pindah perangkat disetujui pengawas (aksi massal)',
            );
            break;
          case 'RESET_ATTEMPT':
            await CbtProctorService.resetAttempt(
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason || 'Reset sesi oleh pengawas (aksi massal)',
            );
            break;
          case 'RESUME_SUBMITTED':
            await CbtProctorService.resumeSubmittedAttempt({
              scheduleId,
              attemptId,
              proctorUserId,
              proctorName,
              reason: reason || 'Dilanjutkan oleh pengawas (aksi massal)',
            });
            break;
        }
        succeeded++;
      } catch (e: unknown) {
        failed.push({
          attemptId,
          participantId: attempt.participantId,
          nama: attempt.namaLengkap,
          error: e instanceof Error ? e.message : 'Aksi gagal diproses.',
        });
      }
    }

    return {
      success: true,
      action,
      requested: ids.length,
      succeeded,
      failed,
      message: `${succeeded} dari ${ids.length} peserta berhasil diproses${failed.length > 0 ? `, ${failed.length} gagal` : ''}.`,
    };
  }

  /**
   * Helper untuk membuat PIN acak yang mudah dibaca (uppercase alphanumeric, tanpa karakter ambigu)
   */
  static generateRandomPin(length = 6): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    let pin = '';
    for (let i = 0; i < length; i++) {
      pin += chars[bytes[i] % chars.length];
    }
    return pin;
  }

  /**
   * Men-generate PIN acak untuk peserta ujian (terutama peserta Non-SIMAK)
   */
  static async generateParticipantPins(
    scheduleId: number,
    params: {
      target?: 'NON_SIMAK' | 'ALL' | 'UNASSIGNED_ONLY';
      overwriteExisting?: boolean;
      pinLength?: number;
    } = {},
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const pinLen = params.pinLength || 6;
    const target = params.target || 'NON_SIMAK';
    const overwrite = params.overwriteExisting ?? false;

    const allParticipants = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId));

    const eligible = allParticipants.filter((p) => {
      if (target === 'NON_SIMAK') {
        const isNonSimak =
          p.participantType === 'PMB' || p.participantType === 'EXTERNAL' || (!p.userId && !p.mahasiswaId);
        if (!isNonSimak) return false;
      }
      if (!overwrite && p.accessPinEncrypted && p.accessPinEncrypted.trim().length > 0) {
        return false;
      }
      return true;
    });

    if (eligible.length === 0) {
      return {
        success: true,
        count: 0,
        message:
          'Tidak ada peserta yang memenuhi kriteria untuk digenerate PIN (semua sudah memiliki PIN atau bukan non-SIMAK).',
        data: { generatedCount: 0 },
      };
    }

    const generated: Array<{ id: number; nomorPeserta: string; pin: string }> = [];
    for (const p of eligible) {
      const pin = CbtProctorService.generateRandomPin(pinLen);
      const hash = await Bun.password.hash(pin);

      await cbtDb
        .update(cbtParticipants)
        .set({
          accessPinHash: hash,
          accessPinEncrypted: pin,
        })
        .where(eq(cbtParticipants.id, p.id));

      generated.push({ id: p.id, nomorPeserta: p.nomorPeserta, pin });
    }

    return {
      success: true,
      count: generated.length,
      message: `Berhasil meng-generate ${generated.length} PIN acak untuk peserta ujian.`,
      data: {
        generatedCount: generated.length,
        items: generated,
      },
    };
  }

  /**
   * Mengunduh file CSV daftar PIN peserta untuk sesi ujian
   */
  static async exportParticipantPinsCsv(scheduleId: number, user?: UserPayload): Promise<string> {
    const { schedule, exam } = await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const participants = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId))
      .orderBy(cbtParticipants.nomorPeserta);

    const escapeCsv = (str: string | number | null | undefined) => {
      if (str === null || str === undefined) return '""';
      const clean = String(str).replace(/"/g, '""');
      return `"${clean}"`;
    };

    const lines: string[] = [];
    lines.push(
      [
        escapeCsv('No.'),
        escapeCsv('Nomor Peserta (NIM/ID)'),
        escapeCsv('Nama Lengkap'),
        escapeCsv('Tipe Peserta'),
        escapeCsv('Instansi / Prodi'),
        escapeCsv('PIN Akses'),
        escapeCsv('Paket Soal'),
        escapeCsv('Sesi Ujian'),
        escapeCsv('Ruangan'),
        escapeCsv('Token Ruangan (Dibagikan di Ruangan)'),
        escapeCsv('Catatan Akses'),
      ].join(','),
    );

    let no = 1;
    for (const p of participants) {
      const isSimak = p.participantType === 'MAHASISWA' && (Boolean(p.userId) || Boolean(p.mahasiswaId));
      const pin = p.accessPinEncrypted || (isSimak ? 'Gunakan Akun SIMAK' : 'Belum di-generate');
      const catatan = isSimak
        ? 'Login via Akun SIMAK (SSO Google / Username & Password SIMAK)'
        : 'Masukkan Nomor Peserta & PIN Akses ini saat masuk ke Portal CBT';

      lines.push(
        [
          escapeCsv(no++),
          escapeCsv(p.nomorPeserta),
          escapeCsv(p.namaLengkap),
          escapeCsv(p.participantType),
          escapeCsv(p.instansiAtauProdi || '-'),
          escapeCsv(pin),
          escapeCsv(`[${exam.kodeUjian}] ${exam.judul}`),
          escapeCsv(schedule.namaSesi),
          escapeCsv(schedule.ruangan || 'Online / Lab CBT'),
          escapeCsv(schedule.tokenRuang),
          escapeCsv(catatan),
        ].join(','),
      );
    }

    return `\uFEFF${lines.join('\r\n')}`;
  }

  /**
   * Mengambil data untuk cetak kartu peserta ujian CBT
   */
  static async getParticipantCards(scheduleId: number, user?: UserPayload) {
    const { schedule, exam } = await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const participants = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, scheduleId))
      .orderBy(cbtParticipants.nomorPeserta);

    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    const packageLabelByExamId = new Map(packages.map((pkg) => [pkg.examId, pkg.label] as const));

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
        waktuMulai: schedule.waktuMulai.toISOString(),
        waktuSelesai: schedule.waktuSelesai?.toISOString() ?? null,
        tokenRuang: schedule.tokenRuang,
        durasiMenit: exam.durasiMenit,
        contextType: exam.contextType,
      },
      exam: {
        id: exam.id,
        kode: exam.kodeUjian,
        judul: exam.judul,
        passingGrade: exam.passingGrade,
      },
      participants: participants.map((p) => {
        const isSimak = p.participantType === 'MAHASISWA' && (Boolean(p.userId) || Boolean(p.mahasiswaId));
        const effectiveExamId = resolveEffectiveExamId({
          participantExamId: p.examId,
          scheduleExamId: schedule.examId,
        });
        return {
          id: p.id,
          nomorPeserta: p.nomorPeserta,
          namaLengkap: p.namaLengkap,
          participantType: p.participantType,
          instansiAtauProdi: p.instansiAtauProdi,
          email: p.email,
          accessPin: p.accessPinEncrypted || null,
          examId: effectiveExamId,
          examLabel: packageLabelByExamId.get(effectiveExamId) ?? null,
          isSimak,
        };
      }),
    };
  }

  /**
   * Mengambil daftar seluruh jadwal sesi ujian CBT untuk Manajemen
   */
  static async getAllSchedules(user?: UserPayload) {
    let assignedScheduleIds: number[] = [];
    let assignedGraderScheduleIds: number[] = [];
    if (user && !isSuperAdminOrAdmin(user)) {
      const [assigned, graderAssigned] = await Promise.all([
        cbtDb
          .select({ scheduleId: cbtScheduleProctors.scheduleId })
          .from(cbtScheduleProctors)
          .where(eq(cbtScheduleProctors.userId, user.id)),
        cbtDb
          .select({ scheduleId: cbtScheduleEssayGraders.scheduleId })
          .from(cbtScheduleEssayGraders)
          .where(eq(cbtScheduleEssayGraders.userId, user.id)),
      ]);
      assignedScheduleIds = assigned.map((a) => a.scheduleId);
      assignedGraderScheduleIds = graderAssigned.map((a) => a.scheduleId);
    }

    let query = cbtDb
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
        subKomponenNilaiId: cbtSchedules.subKomponenNilaiId,
        nilaiMax: sql<number | null>`${cbtSchedules.nilaiMax}::float`,
        createdBy: cbtSchedules.createdBy,
        examId: cbtExams.id,
        examJudul: cbtExams.judul,
        examKode: cbtExams.kodeUjian,
        examOwnerUserId: cbtExams.ownerUserId,
        examOwnerNamaSnapshot: cbtExams.ownerNamaSnapshot,
        durasiMenit: cbtExams.durasiMenit,
        passingGrade: sql<number>`${cbtExams.passingGrade}::float`,
        shuffleQuestions: cbtExams.shuffleQuestions,
        shuffleOptions: cbtExams.shuffleOptions,
        resultVisibility: cbtExams.resultVisibility,
        contextType: cbtExams.contextType,
        proctorSettings: cbtSchedules.proctorSettings,
        totalPeserta: sql<number>`count(${cbtParticipants.id})::int`,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .leftJoin(cbtParticipants, eq(cbtSchedules.id, cbtParticipants.scheduleId));

    if (user && !isSuperAdminOrAdmin(user)) {
      const accessScheduleIds = [...assignedScheduleIds, ...assignedGraderScheduleIds];
      if (accessScheduleIds.length > 0) {
        query = query.where(
          or(
            eq(cbtSchedules.createdBy, user.id),
            eq(cbtExams.ownerUserId, user.id),
            inArray(cbtSchedules.id, accessScheduleIds),
          ),
        ) as typeof query;
      } else {
        query = query.where(or(eq(cbtSchedules.createdBy, user.id), eq(cbtExams.ownerUserId, user.id))) as typeof query;
      }
    }

    const schedules = await query.groupBy(cbtSchedules.id, cbtExams.id).orderBy(desc(cbtSchedules.id));

    if (schedules.length === 0) return [];

    const scheduleIds = schedules.map((s) => s.id);
    const allProctors = await cbtDb
      .select({
        id: cbtScheduleProctors.id,
        scheduleId: cbtScheduleProctors.scheduleId,
        userId: cbtScheduleProctors.userId,
        namaPengawasSnapshot: cbtScheduleProctors.namaPengawasSnapshot,
        isKoordinator: cbtScheduleProctors.isKoordinator,
      })
      .from(cbtScheduleProctors)
      .where(inArray(cbtScheduleProctors.scheduleId, scheduleIds));

    const proctorsBySchedule = new Map<
      number,
      Array<{ id: number; userId: number; namaPengawas: string; isKoordinator: boolean }>
    >();
    for (const pr of allProctors) {
      const list = proctorsBySchedule.get(pr.scheduleId) || [];
      list.push({
        id: pr.id,
        userId: pr.userId,
        namaPengawas: pr.namaPengawasSnapshot || 'Pengawas Ruang',
        isKoordinator: pr.isKoordinator,
      });
      proctorsBySchedule.set(pr.scheduleId, list);
    }

    // Pemeriksa esai per sesi (ditampilkan di daftar sesi agar staf tahu siapa yang bertugas).
    const allEssayGraders = await cbtDb
      .select({
        scheduleId: cbtScheduleEssayGraders.scheduleId,
        userId: cbtScheduleEssayGraders.userId,
        namaDosenSnapshot: cbtScheduleEssayGraders.namaDosenSnapshot,
        namaUser: users.nama,
      })
      .from(cbtScheduleEssayGraders)
      .leftJoin(users, eq(cbtScheduleEssayGraders.userId, users.id))
      .where(inArray(cbtScheduleEssayGraders.scheduleId, scheduleIds))
      .orderBy(cbtScheduleEssayGraders.id);

    const essayGradersBySchedule = new Map<number, Array<{ userId: number; nama: string }>>();
    for (const gr of allEssayGraders) {
      const list = essayGradersBySchedule.get(gr.scheduleId) || [];
      list.push({
        userId: gr.userId,
        nama: gr.namaUser || gr.namaDosenSnapshot || `Pengguna #${gr.userId}`,
      });
      essayGradersBySchedule.set(gr.scheduleId, list);
    }

    // Daftar paket soal per sesi + jumlah peserta pemetaannya.
    const allPackages = await cbtDb
      .select({
        id: cbtScheduleExams.id,
        scheduleId: cbtScheduleExams.scheduleId,
        examId: cbtScheduleExams.examId,
        label: cbtScheduleExams.label,
        urutan: cbtScheduleExams.urutan,
        durasiMenit: cbtScheduleExams.durasiMenit,
        passingGrade: cbtScheduleExams.passingGrade,
        resultVisibility: cbtScheduleExams.resultVisibility,
        shuffleQuestions: cbtScheduleExams.shuffleQuestions,
        shuffleOptions: cbtScheduleExams.shuffleOptions,
        examJudul: cbtExams.judul,
        examKode: cbtExams.kodeUjian,
      })
      .from(cbtScheduleExams)
      .innerJoin(cbtExams, eq(cbtScheduleExams.examId, cbtExams.id))
      .where(inArray(cbtScheduleExams.scheduleId, scheduleIds))
      .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id);

    const participantPackageCounts = await cbtDb
      .select({
        scheduleId: cbtParticipants.scheduleId,
        examId: cbtParticipants.examId,
        jumlah: sql<number>`count(*)::int`,
      })
      .from(cbtParticipants)
      .where(inArray(cbtParticipants.scheduleId, scheduleIds))
      .groupBy(cbtParticipants.scheduleId, cbtParticipants.examId);

    const packagesBySchedule = new Map<
      number,
      Array<{
        examId: number;
        label: string;
        examJudul: string;
        examKode: string;
        jumlahPeserta: number;
        durasiMenit: number | null;
        passingGrade: string | null;
        resultVisibility: string | null;
        shuffleQuestions: boolean | null;
        shuffleOptions: boolean | null;
      }>
    >();
    for (const pkg of allPackages) {
      const list = packagesBySchedule.get(pkg.scheduleId) || [];
      let jumlahPeserta = participantPackageCounts.find(
        (row) => row.scheduleId === pkg.scheduleId && row.examId === pkg.examId,
      )?.jumlah;
      if (jumlahPeserta === undefined && pkg.examId === schedules.find((s) => s.id === pkg.scheduleId)?.examId) {
        // Peserta lama tanpa pemetaan dihitung pada paket utama.
        jumlahPeserta = participantPackageCounts.find(
          (row) => row.scheduleId === pkg.scheduleId && row.examId === null,
        )?.jumlah;
      }
      list.push({
        examId: pkg.examId,
        label: pkg.label,
        examJudul: pkg.examJudul,
        examKode: pkg.examKode,
        jumlahPeserta: jumlahPeserta ?? 0,
        durasiMenit: pkg.durasiMenit,
        passingGrade: pkg.passingGrade,
        resultVisibility: pkg.resultVisibility,
        shuffleQuestions: pkg.shuffleQuestions,
        shuffleOptions: pkg.shuffleOptions,
      });
      packagesBySchedule.set(pkg.scheduleId, list);
    }

    return schedules.map((s) => {
      let accessRole: 'ADMIN' | 'OWNER' | 'PROCTOR' | 'GRADER' = 'PROCTOR';
      const isProctorAssigned = assignedScheduleIds.includes(s.id);
      const isGraderAssigned = assignedGraderScheduleIds.includes(s.id);
      if (user && isSuperAdminOrAdmin(user)) {
        accessRole = 'ADMIN';
      } else if (user && (s.createdBy === user.id || s.examOwnerUserId === user.id)) {
        accessRole = 'OWNER';
      } else if (isProctorAssigned) {
        accessRole = 'PROCTOR';
      } else if (isGraderAssigned) {
        accessRole = 'GRADER';
      }

      const assignedProctors = proctorsBySchedule.get(s.id) || [];
      return {
        ...s,
        accessRole,
        proctors: assignedProctors,
        essayGraders: essayGradersBySchedule.get(s.id) || [],
        packages: packagesBySchedule.get(s.id) || [
          {
            examId: s.examId,
            label: 'Utama',
            examJudul: s.examJudul,
            examKode: s.examKode,
            jumlahPeserta: s.totalPeserta,
            durasiMenit: null,
            passingGrade: null,
            resultVisibility: null,
            shuffleQuestions: null,
            shuffleOptions: null,
          },
        ],
        proctorPasscode: s.proctorSettings?.proctorPasscode,
      };
    });
  }

  /**
   * Memperbarui konfigurasi jadwal sesi, durasi, batas bergabung, visibilitas nilai & passing grade
   */

  /**
   * Hitung ulang status kelulusan (is_passed) seluruh attempt sesi setelah
   * `nilai_max` berubah. Skor mentah dan total nilai tetap dipertahankan.
   */
  static async recalculateSchedulePassedStatus(scheduleId: number) {
    const [scheduleRow] = await cbtDb
      .select({ schedule: cbtSchedules, exam: cbtExams })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);
    if (!scheduleRow) return { updated: 0 };

    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    const packagePassingByExam = new Map(packages.map((pkg) => [pkg.examId, pkg.passingGrade] as const));

    const attempts = await cbtDb
      .select({
        id: cbtAttempts.id,
        examId: cbtAttempts.examId,
        finalScore: cbtAttempts.finalScore,
        questionOrderJson: cbtAttempts.questionOrderJson,
      })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['SUBMITTED', 'GRADED'])));

    if (attempts.length === 0) return { updated: 0 };

    const examIds = Array.from(
      new Set<number>([scheduleRow.exam.id, ...attempts.map((attempt) => attempt.examId ?? scheduleRow.exam.id)]),
    );
    const weightRows = await cbtDb
      .select({
        examId: cbtExamQuestions.examId,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.examId, examIds));

    const weightByExam = new Map<number, Map<number, number>>();
    for (const row of weightRows) {
      if (row.scoringMode === 'VOID') continue;
      const map = weightByExam.get(row.examId) ?? new Map<number, number>();
      map.set(row.questionId, Number.parseFloat(row.bobot) || 0);
      weightByExam.set(row.examId, map);
    }

    const examRows = await cbtDb
      .select({ id: cbtExams.id, passingGrade: cbtExams.passingGrade })
      .from(cbtExams)
      .where(inArray(cbtExams.id, examIds));
    const examPassingById = new Map(examRows.map((row) => [row.id, row.passingGrade] as const));

    let updated = 0;
    for (const attempt of attempts) {
      const effectiveExamId = attempt.examId ?? scheduleRow.exam.id;
      const weightMap = weightByExam.get(effectiveExamId) ?? new Map<number, number>();
      const questionOrders = (attempt.questionOrderJson as number[]) || [];

      let maxScore = 0;
      if (questionOrders.length > 0 && weightMap.size > 0) {
        for (const questionId of questionOrders) maxScore += weightMap.get(questionId) ?? 0;
      } else {
        for (const weight of weightMap.values()) maxScore += weight;
      }
      if (maxScore <= 0) maxScore = 100;

      const rawFinal = attempt.finalScore ? Number.parseFloat(attempt.finalScore) : 0;
      const scaledScore = scaleRawScoreToNilaiMax(rawFinal, maxScore, scheduleRow.schedule.nilaiMax);
      const packagePassing = packagePassingByExam.get(effectiveExamId);
      const passingGrade = Number.parseFloat(packagePassing || examPassingById.get(effectiveExamId) || '60');

      await cbtDb
        .update(cbtAttempts)
        .set({ isPassed: scaledScore >= passingGrade, updatedAt: new Date() })
        .where(eq(cbtAttempts.id, attempt.id));
      updated++;
    }

    return { updated };
  }

  static async updateScheduleSettings(
    scheduleId: number,
    settings: {
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      passingGrade?: number;
      waktuMulai?: string;
      waktuSelesai?: string | null;
      durasiMenit?: number;
      /** Nilai maksimal sesi (0-100). null = kembali ke 100. */
      nilaiMax?: number | null;
      /** Rilis hasil: null = otomatis, true = tampil, false = sembunyikan. */
      hasilDirilis?: boolean | null;
      batasGabungMenit?: number;
      proctorSettings?: CbtProctorSettings;
    },
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user);
    const [schedule] = await cbtDb
      .select({
        examId: cbtSchedules.examId,
        waktuMulai: cbtSchedules.waktuMulai,
        catatanPengawas: cbtSchedules.catatanPengawas,
        proctorSettings: cbtSchedules.proctorSettings,
      })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    // Override hasil seleksi/durasi disimpan pada SEMUA paket sesi yang belum
    // punya override sendiri, agar sesi multi-paket tetap konsisten satu aturan
    // dan paket soal milik dosen lain tidak ikut berubah.
    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    if (packages.length > 0) {
      await CbtProctorService.syncSchedulePackages(
        scheduleId,
        packages.map((pkg) => ({
          examId: pkg.examId,
          label: pkg.label,
          durasiMenit: settings.durasiMenit !== undefined ? Number(settings.durasiMenit) : pkg.durasiMenit,
          passingGrade: settings.passingGrade !== undefined ? settings.passingGrade.toFixed(2) : pkg.passingGrade,
          resultVisibility: settings.resultVisibility ?? pkg.resultVisibility,
          shuffleQuestions: pkg.shuffleQuestions,
          shuffleOptions: pkg.shuffleOptions,
        })),
        user,
      );
    }

    // `maxCheatViolations` & `requireFullscreen` tetap level paket soal karena
    // dipakai lintas sesi pada portal peserta.
    const examUpdate: {
      maxCheatViolations?: number;
      requireFullscreen?: boolean;
    } = {};
    if (settings.proctorSettings?.maxCheatViolations !== undefined) {
      examUpdate.maxCheatViolations = Number(settings.proctorSettings.maxCheatViolations);
    }
    if (settings.proctorSettings?.requireFullscreen !== undefined) {
      examUpdate.requireFullscreen = Boolean(settings.proctorSettings.requireFullscreen);
    }

    if (Object.keys(examUpdate).length > 0) {
      await cbtDb.update(cbtExams).set(examUpdate).where(eq(cbtExams.id, schedule.examId));
    }

    const schedUpdate: {
      waktuMulai?: Date;
      waktuSelesai?: Date | null;
      catatanPengawas?: string;
      nilaiMax?: string | null;
      hasilDirilis?: boolean | null;
      proctorSettings?: CbtProctorSettings;
    } = {};

    if (settings.hasilDirilis !== undefined) {
      schedUpdate.hasilDirilis = settings.hasilDirilis;
    }

    if (settings.nilaiMax !== undefined) {
      schedUpdate.nilaiMax =
        settings.nilaiMax !== null && Number.isFinite(Number(settings.nilaiMax))
          ? Number(settings.nilaiMax).toFixed(2)
          : null;
    }

    if (settings.waktuMulai) {
      schedUpdate.waktuMulai = new Date(settings.waktuMulai);
    }
    if (settings.waktuSelesai !== undefined) {
      schedUpdate.waktuSelesai = settings.waktuSelesai ? new Date(settings.waktuSelesai) : null;
    }
    const effectiveStart = schedUpdate.waktuMulai || schedule.waktuMulai;
    if (schedUpdate.waktuSelesai && schedUpdate.waktuSelesai.getTime() <= effectiveStart.getTime()) {
      throw new Error('Waktu selesai harus setelah waktu mulai.');
    }
    if (settings.proctorSettings) {
      schedUpdate.proctorSettings = {
        ...(schedule.proctorSettings || {}),
        ...settings.proctorSettings,
      };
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

    if (settings.nilaiMax !== undefined) {
      await CbtProctorService.recalculateSchedulePassedStatus(scheduleId);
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

  /**
   * Mengambil daftar seluruh paket soal CBT
   */
  static async getAllExams(user?: UserPayload) {
    let query = cbtDb
      .select({
        id: cbtExams.id,
        kode: cbtExams.kodeUjian,
        kodeUjian: cbtExams.kodeUjian,
        judul: cbtExams.judul,
        deskripsi: cbtExams.deskripsi,
        kategori: cbtExams.contextType,
        contextType: cbtExams.contextType,
        visibilityScope: cbtExams.visibilityScope,
        ownerUserId: cbtExams.ownerUserId,
        ownerNamaSnapshot: cbtExams.ownerNamaSnapshot,
        durasiMenit: cbtExams.durasiMenit,
        passingGrade: sql<number>`${cbtExams.passingGrade}::float`,
        shuffleQuestions: cbtExams.shuffleQuestions,
        shuffleOptions: cbtExams.shuffleOptions,
        maxCheatViolations: cbtExams.maxCheatViolations,
        resultVisibility: cbtExams.resultVisibility,
        bankId: cbtExams.bankId,
        totalQuestions: sql<number>`(select count(*)::int from ${cbtExamQuestions} where ${cbtExamQuestions.examId} = cbt_exams.id)`,
        totalSoal: sql<number>`(select count(*)::int from ${cbtExamQuestions} where ${cbtExamQuestions.examId} = cbt_exams.id)`,
        totalPg: sql<number>`coalesce((select count(*)::int from ${cbtExamQuestions} ceq inner join ${cbtQuestions} cq on ceq.question_id = cq.id where ceq.exam_id = cbt_exams.id and cq.tipe_soal in ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'WEIGHTED_CHOICE')), 0)`,
        totalEssay: sql<number>`coalesce((select count(*)::int from ${cbtExamQuestions} ceq inner join ${cbtQuestions} cq on ceq.question_id = cq.id where ceq.exam_id = cbt_exams.id and cq.tipe_soal = 'ESSAY'), 0)`,
        totalShortAnswer: sql<number>`coalesce((select count(*)::int from ${cbtExamQuestions} ceq inner join ${cbtQuestions} cq on ceq.question_id = cq.id where ceq.exam_id = cbt_exams.id and cq.tipe_soal = 'SHORT_ANSWER'), 0)`,
        totalBobot: sql<number>`coalesce((select sum(ceq.bobot)::float from ${cbtExamQuestions} ceq where ceq.exam_id = cbt_exams.id and ceq.scoring_mode != 'VOID'), 0)`,
        totalSesi: sql<number>`(select count(*)::int from ${cbtSchedules} where ${cbtSchedules.examId} = cbt_exams.id)`,
        isUsed: sql<boolean>`((select count(*) from ${cbtSchedules} where ${cbtSchedules.examId} = cbt_exams.id) > 0)`,
        createdAt: cbtExams.createdAt,
        updatedAt: cbtExams.updatedAt,
      })
      .from(cbtExams);

    if (user && !isSuperAdminOrAdmin(user)) {
      query = query.where(eq(cbtExams.ownerUserId, user.id)) as typeof query;
    }

    const exams = await query.orderBy(desc(cbtExams.id));
    return exams;
  }

  /**
   * Membuat paket soal CBT baru beserta bank soal induknya
   */
  static async createExam(
    params: {
      kodeUjian: string;
      judul: string;
      deskripsi?: string;
      contextType?: 'AKADEMIK' | 'PMB' | 'PELATIHAN' | 'REKRUTMEN';
      durasiMenit?: number;
      passingGrade?: number;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      maxCheatViolations?: number;
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      mataKuliahId?: number;
      programStudiId?: number;
    },
    user: { id: number; nama?: string; email?: string },
  ) {
    const cleanKode = params.kodeUjian.trim().toUpperCase();

    // Pastikan kode belum dipakai
    const [existing] = await cbtDb.select().from(cbtExams).where(eq(cbtExams.kodeUjian, cleanKode)).limit(1);
    if (existing) {
      throw new Error(`Kode paket ujian '${cleanKode}' sudah digunakan.`);
    }

    // 1. Buat Bank Soal Induk
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_${cleanKode}_${Date.now()}`,
        judul: `Bank Soal: ${params.judul.trim()}`,
        deskripsi: params.deskripsi,
        contextType: params.contextType || 'AKADEMIK',
        ownerUserId: user.id,
        ownerNamaSnapshot: user.nama || user.email || 'Pengampu CBT',
        programStudiId: params.programStudiId,
        mataKuliahId: params.mataKuliahId,
      })
      .returning();

    // 2. Buat Paket Ujian
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: cleanKode,
        judul: params.judul.trim(),
        deskripsi: params.deskripsi,
        contextType: params.contextType || 'AKADEMIK',
        ownerUserId: user.id,
        ownerNamaSnapshot: user.nama || user.email || 'Pengampu CBT',
        bankId: bank.id,
        durasiMenit: Number(params.durasiMenit) || 90,
        passingGrade: (params.passingGrade !== undefined ? Number(params.passingGrade) : 60).toFixed(2),
        shuffleQuestions: params.shuffleQuestions !== false,
        shuffleOptions: params.shuffleOptions !== false,
        maxCheatViolations: params.maxCheatViolations !== undefined ? Number(params.maxCheatViolations) : 5,
        resultVisibility: params.resultVisibility || 'AFTER_SESSION_END',
        programStudiId: params.programStudiId,
        mataKuliahId: params.mataKuliahId,
      })
      .returning();

    return {
      success: true,
      message: `Paket soal '${exam.judul}' berhasil dibuat.`,
      data: exam,
    };
  }

  /**
   * Menduplikasi paket soal CBT dan seluruh butir soalnya menjadi paket baru yang belum terikat sesi
   */
  static async duplicateExam(examId: number, user: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);

    // Generate kode unik baru
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    let newKode = `EXAM-${randomSuffix}`;
    // Jika kode asli belum terlalu panjang, bisa tambahkan awalan
    if (exam.kodeUjian && exam.kodeUjian.length <= 15) {
      newKode = `${exam.kodeUjian}-CPY-${randomSuffix}`;
    }

    // 1. Buat record exam baru
    const [duplicatedExam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: newKode,
        judul: `${exam.judul} (Salinan)`,
        deskripsi: exam.deskripsi,
        contextType: exam.contextType,
        ownerUserId: user.id,
        ownerNamaSnapshot: user.nama || user.email || 'Pengampu CBT',
        bankId: exam.bankId,
        durasiMenit: exam.durasiMenit,
        passingGrade: exam.passingGrade,
        shuffleQuestions: exam.shuffleQuestions,
        shuffleOptions: exam.shuffleOptions,
        maxCheatViolations: exam.maxCheatViolations,
        resultVisibility: exam.resultVisibility,
        programStudiId: exam.programStudiId,
        mataKuliahId: exam.mataKuliahId,
        sectionsEnabled: exam.sectionsEnabled,
        sectionsEnabledAt: exam.sectionsEnabled ? new Date() : null,
      })
      .returning();

    // 2. Ambil seluruh butir soal yang ditautkan ke paket sumber
    const sourceQuestions = await cbtDb
      .select()
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan);

    if (sourceQuestions.length > 0) {
      await cbtDb.insert(cbtExamQuestions).values(
        sourceQuestions.map((q) => ({
          examId: duplicatedExam.id,
          questionId: q.questionId,
          urutan: q.urutan,
          bobot: q.bobot,
          scoringMode: q.scoringMode || 'NORMAL',
          shuffleOptionsOverride: q.shuffleOptionsOverride,
          orderPinned: q.orderPinned,
        })),
      );
    }

    const sourceSections = await cbtDb
      .select()
      .from(cbtExamSections)
      .where(eq(cbtExamSections.examId, examId))
      .orderBy(cbtExamSections.urutan, cbtExamSections.id);
    if (sourceSections.length > 0) {
      await cbtDb.insert(cbtExamSections).values(
        sourceSections.map((section) => ({
          examId: duplicatedExam.id,
          sectionKey: section.sectionKey,
          groupType: section.groupType,
          nama: section.nama,
          urutan: section.urutan,
          durasiMenit: section.durasiMenit,
        })),
      );
    }

    return {
      success: true,
      message: `Paket soal berhasil diduplikasi menjadi '${duplicatedExam.judul}' (${sourceQuestions.length} butir soal tersalin).`,
      data: duplicatedExam,
    };
  }

  /**
   * Memperbarui informasi paket soal CBT
   */
  static async updateExam(
    examId: number,
    params: {
      judul?: string;
      deskripsi?: string;
      contextType?: 'AKADEMIK' | 'PMB' | 'PELATIHAN' | 'REKRUTMEN';
      durasiMenit?: number;
      passingGrade?: number;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      maxCheatViolations?: number;
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      mataKuliahId?: number;
      programStudiId?: number;
    },
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyExamAccess(examId, user);

    const updateValues: Record<string, unknown> = {};
    if (params.judul !== undefined) updateValues.judul = params.judul.trim();
    if (params.deskripsi !== undefined) updateValues.deskripsi = params.deskripsi;
    if (params.contextType !== undefined) updateValues.contextType = params.contextType;
    if (params.durasiMenit !== undefined) updateValues.durasiMenit = Number(params.durasiMenit);
    if (params.passingGrade !== undefined) updateValues.passingGrade = Number(params.passingGrade).toFixed(2);
    if (params.shuffleQuestions !== undefined) updateValues.shuffleQuestions = params.shuffleQuestions;
    if (params.shuffleOptions !== undefined) updateValues.shuffleOptions = params.shuffleOptions;
    if (params.maxCheatViolations !== undefined) updateValues.maxCheatViolations = Number(params.maxCheatViolations);
    if (params.resultVisibility !== undefined) updateValues.resultVisibility = params.resultVisibility;
    if (params.mataKuliahId !== undefined) updateValues.mataKuliahId = params.mataKuliahId;
    if (params.programStudiId !== undefined) updateValues.programStudiId = params.programStudiId;

    if (Object.keys(updateValues).length > 0) {
      await cbtDb.update(cbtExams).set(updateValues).where(eq(cbtExams.id, examId));
    }

    return {
      success: true,
      message: 'Paket soal berhasil diperbarui.',
    };
  }

  /**
   * Menghapus paket soal CBT
   */
  static async deleteExam(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);

    // Cek apakah paket sedang dipakai di sesi jadwal (paket utama atau paket tambahan)
    const [sched] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.examId, examId)).limit(1);
    if (sched) {
      throw new Error('Paket soal tidak dapat dihapus karena masih digunakan dalam jadwal sesi ujian CBT.');
    }

    const [pkgRef] = await cbtDb
      .select({ id: cbtScheduleExams.id })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.examId, examId))
      .limit(1);
    if (pkgRef) {
      throw new Error('Paket soal tidak dapat dihapus karena masih terdaftar sebagai paket pada sesi ujian CBT.');
    }

    const [attemptRef] = await cbtDb
      .select({ id: cbtAttempts.id })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.examId, examId))
      .limit(1);
    if (attemptRef) {
      throw new Error('Paket soal tidak dapat dihapus karena sudah memiliki riwayat pengerjaan peserta.');
    }

    // Hapus relasi exam_questions
    await cbtDb.delete(cbtExamQuestions).where(eq(cbtExamQuestions.examId, examId));
    await cbtDb.delete(cbtExams).where(eq(cbtExams.id, examId));

    return {
      success: true,
      message: `Paket soal '${exam.judul}' berhasil dihapus.`,
    };
  }

  /**
   * Mengambil seluruh butir soal yang ada di paket ujian
   */
  static async getExamQuestions(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);

    const [sched] = await cbtDb
      .select({ id: cbtSchedules.id })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.examId, examId))
      .limit(1);

    const [pkgRef] = await cbtDb
      .select({ id: cbtScheduleExams.id })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.examId, examId))
      .limit(1);

    const examWithUsage = {
      ...exam,
      isUsed: Boolean(sched) || Boolean(pkgRef),
    };

    // Ambil butir soal dari cbtExamQuestions join cbtQuestions join topics & passages
    const questions = await cbtDb
      .select({
        id: cbtQuestions.id,
        examQuestionId: cbtExamQuestions.id,
        urutan: cbtExamQuestions.urutan,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
        shuffleOptionsOverride: cbtExamQuestions.shuffleOptionsOverride,
        orderPinned: cbtExamQuestions.orderPinned,
        tipeSoal: cbtQuestions.tipeSoal,
        tingkatKesulitan: cbtQuestions.tingkatKesulitan,
        pertanyaanMarkdown: cbtQuestions.pertanyaanMarkdown,
        pedomanPenskoranMarkdown: cbtQuestions.pedomanPenskoranMarkdown,
        kunciIsianSingkat: cbtQuestions.kunciIsianSingkat,
        topicId: cbtQuestions.topicId,
        topicNama: cbtQuestionTopics.namaTopik,
        passageId: cbtQuestions.passageId,
        passageJudul: cbtQuestionPassages.judul,
        passageKonten: cbtQuestionPassages.kontenMarkdown,
        createdAt: cbtQuestions.createdAt,
      })
      .from(cbtExamQuestions)
      .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
      .leftJoin(cbtQuestionTopics, eq(cbtQuestions.topicId, cbtQuestionTopics.id))
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan);

    if (questions.length === 0) {
      return {
        exam: examWithUsage,
        questions: [],
      };
    }

    const qIds = questions.map((q) => q.id);

    // Ambil seluruh opsi jawaban (hanya yang aktif; opsi soft-deleted tetap
    // tersimpan untuk memetakan jawaban peserta lama).
    const options = await cbtDb
      .select()
      .from(cbtQuestionOptions)
      .where(and(inArray(cbtQuestionOptions.questionId, qIds), eq(cbtQuestionOptions.isActive, true)))
      .orderBy(cbtQuestionOptions.urutan);

    const optionsByQ = new Map<number, typeof options>();
    for (const opt of options) {
      const list = optionsByQ.get(opt.questionId) ?? [];
      list.push(opt);
      optionsByQ.set(opt.questionId, list);
    }

    const mapped = questions.map((q) => ({
      ...q,
      opsi: (optionsByQ.get(q.id) ?? []).map((o) => ({
        id: o.id,
        label: o.label,
        teksMarkdown: o.teksMarkdown,
        isCorrect: o.isCorrect,
        scoreWeight: Number(o.scoreWeight),
      })),
    }));

    return {
      exam: examWithUsage,
      questions: mapped,
    };
  }

  /**
   * Mengelola bobot butir soal secara massal pada suatu paket ujian
   */
  static async bulkUpdateQuestionWeights(
    examId: number,
    params: {
      mode: 'UNIFORM' | 'DISTRIBUTE_TOTAL' | 'CUSTOM';
      bobot?: number;
      totalTargetScore?: number;
      questionIds?: number[];
      items?: Array<{ questionId: number; bobot: number }>;
    },
    user?: UserPayload,
  ) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    // Ambil seluruh relasi butir soal di paket ini
    const examQuestionsList = await cbtDb
      .select({
        id: cbtExamQuestions.id,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        urutan: cbtExamQuestions.urutan,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan, cbtExamQuestions.id);

    if (examQuestionsList.length === 0) {
      throw new Error('Paket ujian belum memiliki butir soal yang terdaftar.');
    }

    // Filter target questions (bedakan undefined = semua vs [] = pilihan kosong)
    const hasExplicitSelection = params.questionIds !== undefined;
    const targetQuestionIdSet = hasExplicitSelection
      ? new Set((params.questionIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
      : null;

    if (hasExplicitSelection && targetQuestionIdSet && targetQuestionIdSet.size === 0) {
      throw new Error('Daftar butir soal yang dipilih tidak boleh kosong.');
    }

    const targetList = targetQuestionIdSet
      ? examQuestionsList.filter((eqRow) => targetQuestionIdSet.has(eqRow.questionId))
      : examQuestionsList;

    if (targetList.length === 0) {
      throw new Error('Tidak ada butir soal yang cocok dengan filter yang dipilih.');
    }

    const updates: Array<{ examQuestionId: number; questionId: number; newBobot: string }> = [];

    if (params.mode === 'UNIFORM') {
      const uniformWeight = Number(params.bobot);
      if (Number.isNaN(uniformWeight) || uniformWeight <= 0) {
        throw new Error('Nilai bobot seragam harus lebih besar dari 0.');
      }
      const weightStr = uniformWeight.toFixed(2);
      for (const eqRow of targetList) {
        updates.push({
          examQuestionId: eqRow.id,
          questionId: eqRow.questionId,
          newBobot: weightStr,
        });
      }
    } else if (params.mode === 'DISTRIBUTE_TOTAL') {
      const targetTotal = Number(params.totalTargetScore);
      if (Number.isNaN(targetTotal) || targetTotal <= 0) {
        throw new Error('Target total skor harus lebih besar dari 0.');
      }

      const count = targetList.length;
      const baseWeight = Math.floor((targetTotal / count) * 100) / 100;
      let allocatedTotal = 0;

      for (let i = 0; i < count; i++) {
        const eqRow = targetList[i];
        let weight = baseWeight;
        // Pada item terakhir, sesuaikan sisa selisih pembulatan agar total persis sama
        if (i === count - 1) {
          weight = Math.round((targetTotal - allocatedTotal) * 100) / 100;
        } else {
          allocatedTotal += weight;
        }
        updates.push({
          examQuestionId: eqRow.id,
          questionId: eqRow.questionId,
          newBobot: Math.max(0.01, weight).toFixed(2),
        });
      }
    } else if (params.mode === 'CUSTOM') {
      if (!params.items || !Array.isArray(params.items) || params.items.length === 0) {
        throw new Error('Daftar bobot butir soal (items) wajib disertakan untuk mode kustom.');
      }
      const itemMap = new Map(params.items.map((it) => [Number(it.questionId), Number(it.bobot)]));
      for (const eqRow of targetList) {
        if (itemMap.has(eqRow.questionId)) {
          const w = itemMap.get(eqRow.questionId)!;
          if (w > 0) {
            updates.push({
              examQuestionId: eqRow.id,
              questionId: eqRow.questionId,
              newBobot: w.toFixed(2),
            });
          }
        }
      }
    } else {
      throw new Error(`Mode pengaturan bobot '${params.mode}' tidak dikenali.`);
    }

    if (updates.length === 0) {
      throw new Error('Tidak ada pembaruan bobot yang diproses.');
    }

    // Jalankan update database
    const beforeWeights = await cbtDb
      .select({ questionId: cbtExamQuestions.questionId, bobot: cbtExamQuestions.bobot })
      .from(cbtExamQuestions)
      .where(
        inArray(
          cbtExamQuestions.id,
          updates.map((u) => u.examQuestionId),
        ),
      );

    for (const u of updates) {
      await cbtDb.update(cbtExamQuestions).set({ bobot: u.newBobot }).where(eq(cbtExamQuestions.id, u.examQuestionId));

      // Juga sinkronkan bobotDefault di cbtQuestions
      await cbtDb.update(cbtQuestions).set({ bobotDefault: u.newBobot }).where(eq(cbtQuestions.id, u.questionId));
    }

    await CbtProctorService.logExamContentChange({
      examId,
      actorUserId: user?.id ?? null,
      action: 'WEIGHTS_UPDATED',
      beforeJson: beforeWeights,
      afterJson: updates.map((u) => ({ questionId: u.questionId, bobot: u.newBobot })),
    });

    // Hitung total bobot paket saat ini (kecualikan VOID)
    const [totalRow] = await cbtDb
      .select({
        total: sql<number>`coalesce(sum(case when ${cbtExamQuestions.scoringMode} != 'VOID' then ${cbtExamQuestions.bobot}::numeric else 0 end), 0)::float`,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId));

    // Lakukan otomatis re-grading jika ada attempt ujian yang telah dikerjakan
    let regradeSummary: { totalRegraded: number; totalScoreChanged: number } | null = null;
    try {
      const regradeRes = await CbtGradingService.regradeExamAttempts(examId);
      regradeSummary = {
        totalRegraded: regradeRes.totalRegraded,
        totalScoreChanged: regradeRes.totalScoreChanged,
      };
    } catch (err) {
      console.error('Auto-regrade after bulk question weight update error:', err);
    }

    return {
      success: true,
      message: `Bobot ${updates.length} butir soal berhasil diperbarui.${
        regradeSummary && regradeSummary.totalRegraded > 0
          ? ` (${regradeSummary.totalRegraded} nilai peserta dihitung ulang secara otomatis)`
          : ''
      }`,
      updatedCount: updates.length,
      totalBobot: totalRow?.total || 0,
      regradeSummary,
    };
  }

  /**
   * Mengatur override acak opsi jawaban per butir soal secara massal.
   * Hanya tipe pilihan ganda yang opsinya diacak portal (SINGLE/MULTIPLE/WEIGHTED).
   */
  static async bulkUpdateQuestionShuffleOptions(
    examId: number,
    params: { mode: 'INHERIT' | 'SHUFFLE' | 'FIXED'; questionIds?: number[] },
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const hasExplicitSelection = params.questionIds !== undefined;
    const targetQuestionIds = hasExplicitSelection
      ? Array.from(
          new Set((params.questionIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)),
        )
      : null;

    if (hasExplicitSelection && targetQuestionIds && targetQuestionIds.length === 0) {
      throw new Error('Daftar butir soal yang dipilih tidak boleh kosong.');
    }

    const rows = await cbtDb
      .select({
        examQuestionId: cbtExamQuestions.id,
        questionId: cbtExamQuestions.questionId,
        tipeSoal: cbtQuestions.tipeSoal,
      })
      .from(cbtExamQuestions)
      .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
      .where(eq(cbtExamQuestions.examId, examId));

    if (rows.length === 0) {
      throw new Error('Paket ujian belum memiliki butir soal yang terdaftar.');
    }

    const targetSet = targetQuestionIds ? new Set(targetQuestionIds) : null;
    const shuffleableTypes = new Set<string>(SHUFFLEABLE_OPTION_TYPES);
    const targetRows = rows.filter(
      (row) => (!targetSet || targetSet.has(row.questionId)) && shuffleableTypes.has(row.tipeSoal),
    );

    if (targetRows.length === 0) {
      throw new Error('Tidak ada butir soal pilihan ganda yang cocok dengan filter yang dipilih.');
    }

    const overrideValue = params.mode === 'INHERIT' ? null : params.mode === 'SHUFFLE';
    const overrideIds = targetRows.map((row) => row.examQuestionId);

    const beforeOverrides = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        shuffleOptionsOverride: cbtExamQuestions.shuffleOptionsOverride,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.id, overrideIds));

    await cbtDb
      .update(cbtExamQuestions)
      .set({ shuffleOptionsOverride: overrideValue })
      .where(inArray(cbtExamQuestions.id, overrideIds));

    await CbtProctorService.logExamContentChange({
      examId,
      actorUserId: user?.id ?? null,
      action: 'SHUFFLE_OPTIONS_UPDATED',
      beforeJson: beforeOverrides,
      afterJson: { mode: params.mode, questionIds: targetRows.map((row) => row.questionId) },
    });

    return {
      success: true,
      message: `Pengaturan acak opsi ${targetRows.length} butir soal berhasil diperbarui.`,
      updatedCount: targetRows.length,
      mode: params.mode,
    };
  }

  /**
   * Mengunci/melepas posisi urutan butir soal secara massal agar tidak ikut
   * diacak saat paket ujian mengaktifkan shuffleQuestions.
   */
  static async bulkUpdateQuestionOrderPinned(
    examId: number,
    params: { pinned: boolean; questionIds?: number[] },
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const hasExplicitSelection = params.questionIds !== undefined;
    const targetQuestionIds = hasExplicitSelection
      ? Array.from(
          new Set((params.questionIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)),
        )
      : null;

    if (hasExplicitSelection && targetQuestionIds && targetQuestionIds.length === 0) {
      throw new Error('Daftar butir soal yang dipilih tidak boleh kosong.');
    }

    const rows = await cbtDb
      .select({
        examQuestionId: cbtExamQuestions.id,
        questionId: cbtExamQuestions.questionId,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId));

    if (rows.length === 0) {
      throw new Error('Paket ujian belum memiliki butir soal yang terdaftar.');
    }

    const targetSet = targetQuestionIds ? new Set(targetQuestionIds) : null;
    const targetRows = rows.filter((row) => !targetSet || targetSet.has(row.questionId));

    if (targetRows.length === 0) {
      throw new Error('Tidak ada butir soal yang cocok dengan filter yang dipilih.');
    }

    const beforePinned = await cbtDb
      .select({ questionId: cbtExamQuestions.questionId, orderPinned: cbtExamQuestions.orderPinned })
      .from(cbtExamQuestions)
      .where(
        inArray(
          cbtExamQuestions.id,
          targetRows.map((row) => row.examQuestionId),
        ),
      );

    await cbtDb
      .update(cbtExamQuestions)
      .set({ orderPinned: Boolean(params.pinned) })
      .where(
        inArray(
          cbtExamQuestions.id,
          targetRows.map((row) => row.examQuestionId),
        ),
      );

    await CbtProctorService.logExamContentChange({
      examId,
      actorUserId: user?.id ?? null,
      action: 'ORDER_PIN_UPDATED',
      beforeJson: beforePinned,
      afterJson: { pinned: Boolean(params.pinned), questionIds: targetRows.map((row) => row.questionId) },
    });

    return {
      success: true,
      message: `${targetRows.length} butir soal berhasil ${params.pinned ? 'dikunci' : 'dilepas'} posisi urutannya.`,
      updatedCount: targetRows.length,
      pinned: Boolean(params.pinned),
    };
  }

  /**
   * Menggeser blok butir soal terpilih ke posisi tertentu secara massal.
   * Urutan relatif antar butir terpilih dipertahankan; butir lain bergeser.
   */
  static async bulkReorderExamQuestions(
    examId: number,
    params: { questionIds: number[]; targetPosition: number },
    user?: UserPayload,
  ) {
    await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const uniqueIds = Array.from(new Set((params.questionIds || []).map((id) => Number(id)))).filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (uniqueIds.length === 0) {
      throw new Error('Pilih minimal satu butir soal untuk dipindahkan.');
    }

    const requestedPosition = Math.floor(Number(params.targetPosition));
    if (!Number.isInteger(requestedPosition) || requestedPosition < 1) {
      throw new Error('Posisi target tidak valid.');
    }

    let totalQuestions = 0;
    let movedCount = 0;
    let appliedPosition = 1;
    let beforeOrderSummary: Array<{ questionId: number; urutan: number }> = [];
    let afterOrderSummary: Array<{ questionId: number; urutan: number }> = [];

    await cbtDb.transaction(async (tx) => {
      const ordered = await tx
        .select({
          id: cbtExamQuestions.id,
          questionId: cbtExamQuestions.questionId,
          urutan: cbtExamQuestions.urutan,
        })
        .from(cbtExamQuestions)
        .where(eq(cbtExamQuestions.examId, examId))
        .orderBy(cbtExamQuestions.urutan, cbtExamQuestions.id)
        // Kunci baris selama transaksi agar dua pengawas yang menggeser bersamaan
        // tidak saling menimpa (lost update).
        .for('update');

      if (ordered.length === 0) {
        throw new Error('Paket ujian belum memiliki butir soal yang terdaftar.');
      }

      beforeOrderSummary = ordered.map((row) => ({ questionId: row.questionId, urutan: row.urutan }));

      const selectedSet = new Set(uniqueIds);
      const selectedRows = ordered.filter((row) => selectedSet.has(row.questionId));

      if (selectedRows.length !== selectedSet.size) {
        throw new Error('Beberapa butir soal yang dipilih tidak ditemukan pada paket ini.');
      }
      if (selectedRows.length === ordered.length) {
        throw new Error('Semua butir soal terpilih; urutan tidak berubah.');
      }

      const remaining = ordered.filter((row) => !selectedSet.has(row.questionId));
      const insertAt = Math.min(Math.max(requestedPosition - 1, 0), remaining.length);
      const newOrder = [...remaining.slice(0, insertAt), ...selectedRows, ...remaining.slice(insertAt)];

      totalQuestions = ordered.length;
      movedCount = selectedRows.length;
      appliedPosition = insertAt + 1;

      for (let i = 0; i < newOrder.length; i++) {
        const expectedUrutan = i + 1;
        if (newOrder[i].urutan !== expectedUrutan) {
          await tx
            .update(cbtExamQuestions)
            .set({ urutan: expectedUrutan })
            .where(eq(cbtExamQuestions.id, newOrder[i].id));
        }
      }
      afterOrderSummary = newOrder.map((row, idx) => ({ questionId: row.questionId, urutan: idx + 1 }));
    });

    await CbtProctorService.logExamContentChange({
      examId,
      actorUserId: user?.id ?? null,
      action: 'ORDER_UPDATED',
      beforeJson: beforeOrderSummary,
      afterJson: afterOrderSummary,
    });

    return {
      success: true,
      message: `${movedCount} butir soal dipindahkan ke posisi ${appliedPosition}.`,
      movedCount,
      appliedPosition,
      totalQuestions,
    };
  }

  /**
   * Mengambil topik soal untuk sebuah ujian/bank soal
   */
  static async getExamTopics(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    if (!exam || !exam.bankId) return [];
    return cbtDb
      .select()
      .from(cbtQuestionTopics)
      .where(eq(cbtQuestionTopics.bankId, exam.bankId))
      .orderBy(cbtQuestionTopics.urutan);
  }

  /**
   * Menambahkan topik soal baru
   */
  static async createExamTopic(examId: number, params: { namaTopik: string; deskripsi?: string }, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    if (!exam || !exam.bankId) throw new Error('Paket soal tidak ditemukan.');

    const [lastTopic] = await cbtDb
      .select({ maxUrutan: sql<number>`coalesce(max(${cbtQuestionTopics.urutan}), 0)::int` })
      .from(cbtQuestionTopics)
      .where(eq(cbtQuestionTopics.bankId, exam.bankId));

    const [newTopic] = await cbtDb
      .insert(cbtQuestionTopics)
      .values({
        bankId: exam.bankId,
        namaTopik: params.namaTopik.trim(),
        deskripsi: params.deskripsi?.trim() || null,
        urutan: (lastTopic?.maxUrutan || 0) + 1,
      })
      .returning();

    return newTopic;
  }

  /**
   * Mengambil konfigurasi kelompok & durasi paket ujian.
   */
  static async getExamSections(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    const rows = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        urutan: cbtExamQuestions.urutan,
        passageId: cbtQuestions.passageId,
        topicId: cbtQuestions.topicId,
        passageJudul: cbtQuestionPassages.judul,
        topicNama: cbtQuestionTopics.namaTopik,
      })
      .from(cbtExamQuestions)
      .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .leftJoin(cbtQuestionTopics, eq(cbtQuestions.topicId, cbtQuestionTopics.id))
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan, cbtExamQuestions.id);

    const configs = await cbtDb
      .select()
      .from(cbtExamSections)
      .where(eq(cbtExamSections.examId, examId))
      .orderBy(cbtExamSections.urutan, cbtExamSections.id);

    const discovered = buildSectionedQuestionOrder(
      rows,
      configs.map((row) => ({ sectionKey: row.sectionKey, urutan: row.urutan })),
      false,
      null,
    );
    const metaByKey = new Map<string, { nama: string; groupType: 'PASSAGE' | 'TOPIC' | 'STANDALONE' }>();
    for (const row of rows) {
      const resolved = resolveSectionKey(row);
      if (metaByKey.has(resolved.key)) continue;
      const nama =
        resolved.groupType === 'PASSAGE'
          ? (row.passageJudul || 'Grup Wacana').trim()
          : resolved.groupType === 'TOPIC'
            ? (row.topicNama || 'Kelompok Soal').trim()
            : 'Soal Mandiri';
      metaByKey.set(resolved.key, { nama, groupType: resolved.groupType });
    }
    const configByKey = new Map(configs.map((row) => [row.sectionKey, row]));

    return {
      enabled: exam.sectionsEnabled,
      allowNavigation: Boolean(exam.allowSectionNavigation),
      examDurationMinutes: exam.durasiMenit,
      sections: discovered.groups.map((group) => {
        const meta = metaByKey.get(group.sectionKey);
        const config = configByKey.get(group.sectionKey);
        return {
          sectionKey: group.sectionKey,
          groupType: meta?.groupType || group.groupType,
          nama: config?.nama || meta?.nama || 'Kelompok Soal',
          urutan: config?.urutan || group.urutan,
          durasiMenit: config?.durasiMenit ?? null,
          questionCount: group.questionIds.length,
        };
      }),
    };
  }

  /**
   * Menyimpan konfigurasi kelompok & durasi. Ditolak saat masih ada attempt aktif.
   */
  static async updateExamSections(
    examId: number,
    params: {
      enabled: boolean;
      allowNavigation?: boolean;
      sections: Array<{ sectionKey: string; durasiMenit?: number | null; urutan: number }>;
    },
    user?: UserPayload,
  ) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const rows = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        urutan: cbtExamQuestions.urutan,
        passageId: cbtQuestions.passageId,
        topicId: cbtQuestions.topicId,
        passageJudul: cbtQuestionPassages.judul,
        topicNama: cbtQuestionTopics.namaTopik,
      })
      .from(cbtExamQuestions)
      .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .leftJoin(cbtQuestionTopics, eq(cbtQuestions.topicId, cbtQuestionTopics.id))
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan, cbtExamQuestions.id);

    const metaByKey = new Map<string, { nama: string; groupType: 'PASSAGE' | 'TOPIC' | 'STANDALONE' }>();
    for (const row of rows) {
      const resolved = resolveSectionKey(row);
      if (metaByKey.has(resolved.key)) continue;
      const nama =
        resolved.groupType === 'PASSAGE'
          ? (row.passageJudul || 'Grup Wacana').trim()
          : resolved.groupType === 'TOPIC'
            ? (row.topicNama || 'Kelompok Soal').trim()
            : 'Soal Mandiri';
      metaByKey.set(resolved.key, { nama, groupType: resolved.groupType });
    }

    const payloadKeys = new Set<string>();
    for (const section of params.sections) {
      if (!metaByKey.has(section.sectionKey)) {
        throw new Error(`Kelompok soal "${section.sectionKey}" tidak ditemukan pada paket ini.`);
      }
      if (payloadKeys.has(section.sectionKey)) {
        throw new Error('Terdapat kelompok soal duplikat pada konfigurasi.');
      }
      payloadKeys.add(section.sectionKey);
    }

    const normalized = params.sections
      .map((section) => ({
        ...section,
        durasiMenit: normalizeSectionDuration(section.durasiMenit),
      }))
      .sort((a, b) => a.urutan - b.urutan);
    const orders = new Set<number>();
    for (const section of normalized) {
      if (!Number.isInteger(section.urutan) || section.urutan < 1) {
        throw new Error('Urutan kelompok soal tidak valid.');
      }
      if (orders.has(section.urutan)) {
        throw new Error('Urutan kelompok soal tidak boleh duplikat.');
      }
      orders.add(section.urutan);
    }
    const totalTimed = normalized.reduce((sum, section) => sum + (section.durasiMenit || 0), 0);
    if (totalTimed > exam.durasiMenit) {
      throw new Error(
        `Total durasi kelompok ber-timer (${totalTimed} menit) melebihi durasi total ujian (${exam.durasiMenit} menit).`,
      );
    }

    const before = await cbtDb
      .select()
      .from(cbtExamSections)
      .where(eq(cbtExamSections.examId, examId))
      .orderBy(cbtExamSections.urutan, cbtExamSections.id);

    await cbtDb.transaction(async (tx) => {
      await tx
        .update(cbtExams)
        .set({
          sectionsEnabled: params.enabled,
          // Opsi bebas pindah kelompok hanya bermakna bila timer kelompok aktif.
          allowSectionNavigation: params.enabled && Boolean(params.allowNavigation),
          sectionsEnabledAt: params.enabled
            ? exam.sectionsEnabledAt || (exam.sectionsEnabled ? exam.sectionsEnabledAt : new Date())
            : null,
        })
        .where(eq(cbtExams.id, examId));

      for (const section of normalized) {
        const meta = metaByKey.get(section.sectionKey);
        if (!meta) continue;
        await tx
          .insert(cbtExamSections)
          .values({
            examId,
            sectionKey: section.sectionKey,
            groupType: meta.groupType,
            nama: meta.nama,
            urutan: section.urutan,
            durasiMenit: section.durasiMenit,
          })
          .onConflictDoUpdate({
            target: [cbtExamSections.examId, cbtExamSections.sectionKey],
            set: {
              groupType: meta.groupType,
              nama: meta.nama,
              urutan: section.urutan,
              durasiMenit: section.durasiMenit,
              updatedAt: new Date(),
            },
          });
      }

      const keepKeys = normalized.map((section) => section.sectionKey);
      if (keepKeys.length > 0) {
        await tx
          .delete(cbtExamSections)
          .where(and(eq(cbtExamSections.examId, examId), notInArray(cbtExamSections.sectionKey, keepKeys)));
      } else {
        await tx.delete(cbtExamSections).where(eq(cbtExamSections.examId, examId));
      }
    });

    await CbtProctorService.logExamContentChange({
      examId,
      actorUserId: user?.id ?? null,
      action: 'SECTION_CONFIG_UPDATED',
      beforeJson: { enabled: exam.sectionsEnabled, sections: before },
      afterJson: { enabled: params.enabled, sections: normalized },
    });

    return CbtProctorService.getExamSections(examId, user);
  }

  /**
   * Unggah aset konten soal/opsi (gambar/PDF) oleh pembuat soal. Berbeda dari
   * upload jawaban peserta: tidak terkait attempt dan tidak menulis lampiran.
   */
  static async uploadExamContentAsset(examId: number, file: File, user?: UserPayload) {
    await CbtProctorService.verifyExamAccess(examId, user);
    if (!file || !(file instanceof File)) {
      throw new Error('Berkas tidak ditemukan.');
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new Error('Ukuran berkas melebihi batas maksimal 20 MB.');
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const mimeType = detectCbtFileMime(buffer);
    if (
      !mimeType ||
      !CBT_CONTENT_UPLOAD_MIME_TYPES.includes(mimeType as (typeof CBT_CONTENT_UPLOAD_MIME_TYPES)[number])
    ) {
      throw new Error('Format berkas tidak didukung. Gunakan PNG, JPG, WEBP, GIF, atau PDF.');
    }
    const maxBytes = mimeType === 'application/pdf' ? 20 * 1024 * 1024 : 10 * 1024 * 1024;
    if (buffer.byteLength > maxBytes) {
      throw new Error(`Ukuran berkas melebihi batas ${mimeType === 'application/pdf' ? '20' : '10'} MB.`);
    }

    const safeFilename = `${randomUUID()}${cbtMimeExtension(mimeType)}`;
    const storageDir = join(process.cwd(), 'storage', 'cbt-attachments');
    await mkdir(storageDir, { recursive: true });
    await writeFile(join(storageDir, safeFilename), buffer);

    return {
      success: true as const,
      fileName: file.name || safeFilename,
      fileUrl: `/storage/cbt-attachments/${safeFilename}`,
      isImage: isCbtImageMime(mimeType),
      mimeType,
      size: buffer.byteLength,
    };
  }

  /**
   * Mengambil wacana stimulus bersama untuk sebuah ujian/bank soal
   */
  static async getExamPassages(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    if (!exam || !exam.bankId) return [];
    return cbtDb
      .select()
      .from(cbtQuestionPassages)
      .where(eq(cbtQuestionPassages.bankId, exam.bankId))
      .orderBy(desc(cbtQuestionPassages.id));
  }

  /**
   * Menambahkan wacana stimulus bersama baru
   */
  static async createExamPassage(
    examId: number,
    params: { judul: string; kontenMarkdown: string; audioUrl?: string },
    user?: UserPayload,
  ) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    if (!exam || !exam.bankId) throw new Error('Paket soal tidak ditemukan.');

    const [newPassage] = await cbtDb
      .insert(cbtQuestionPassages)
      .values({
        bankId: exam.bankId,
        judul: params.judul.trim(),
        kontenMarkdown: params.kontenMarkdown.trim(),
        audioUrl: params.audioUrl?.trim() || null,
      })
      .returning();

    return newPassage;
  }

  /**
   * Menambahkan atau memperbarui butir soal manual pada paket ujian
   */
  static async saveExamQuestion(
    examId: number,
    params: {
      tipeSoal: 'SINGLE_CHOICE' | 'WEIGHTED_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
      tingkatKesulitan?: 'MUDAH' | 'SEDANG' | 'SULIT';
      pertanyaanMarkdown: string;
      bobot?: number;
      pedomanPenskoranMarkdown?: string;
      kunciIsianSingkat?: string[] | string;
      scoringMode?: 'NORMAL' | 'ALL_CORRECT' | 'VOID';
      shuffleOptionsOverride?: boolean | null;
      orderPinned?: boolean;
      topicId?: number | null;
      passageId?: number | null;
      opsi?: Array<{ id?: number; label: string; teksMarkdown: string; isCorrect: boolean; scoreWeight?: number }>;
    },
    userId: number,
    questionId?: number,
    user?: UserPayload,
  ) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const targetBankId = exam.bankId;
    if (!targetBankId) {
      throw new Error('Bank soal induk paket ujian tidak terkonfigurasi.');
    }

    // Normalisasi kunciIsianSingkat menjadi array string
    let parsedKunciIsian: string[] | null = null;
    if (params.kunciIsianSingkat) {
      if (Array.isArray(params.kunciIsianSingkat)) {
        parsedKunciIsian = params.kunciIsianSingkat.flatMap((k) =>
          typeof k === 'string' ? k.split(/[\n,;]+/).map((s) => s.trim()) : [],
        );
      } else if (typeof params.kunciIsianSingkat === 'string') {
        parsedKunciIsian = params.kunciIsianSingkat.split(/[\n,;]+/).map((s) => s.trim());
      }
      parsedKunciIsian = (parsedKunciIsian || []).filter((s) => s.length > 0);
    }

    if (questionId) {
      // Anti-IDOR: pastikan butir soal benar-benar bagian dari paket ujian ini
      // sebelum menyentuh baris cbt_questions (yang tidak menyimpan exam_id).
      const [linkedQuestion] = await cbtDb
        .select({ id: cbtExamQuestions.id })
        .from(cbtExamQuestions)
        .where(and(eq(cbtExamQuestions.examId, examId), eq(cbtExamQuestions.questionId, questionId)))
        .limit(1);
      if (!linkedQuestion) {
        throw new Error('Butir soal tidak ditemukan pada paket ujian ini.');
      }

      const examHasAttempts = await CbtProctorService.hasExamAttempts(examId);
      const contentBefore = examHasAttempts ? await CbtProctorService.captureQuestionContent(questionId) : null;

      // Siapkan & validasi opsi SEBELUM menulis apa pun, agar payload invalid
      // tidak meninggalkan perubahan setengah jadi.
      type IncomingOption = {
        id?: number;
        label: string;
        teksMarkdown: string;
        isCorrect: boolean;
        scoreWeight: string;
        urutan: number;
      };
      let incomingOptions: IncomingOption[] = [];
      const usedIncomingIds = new Set<number>();
      let existingOptions: Array<typeof cbtQuestionOptions.$inferSelect> = [];
      let removedOptions: Array<typeof cbtQuestionOptions.$inferSelect> = [];

      if (params.opsi) {
        existingOptions = await cbtDb
          .select()
          .from(cbtQuestionOptions)
          .where(eq(cbtQuestionOptions.questionId, questionId))
          .orderBy(cbtQuestionOptions.urutan, cbtQuestionOptions.id);

        incomingOptions = params.opsi.map((o, idx) => ({
          id: o.id !== undefined && Number.isInteger(Number(o.id)) && Number(o.id) > 0 ? Number(o.id) : undefined,
          label: o.label.toUpperCase(),
          teksMarkdown: o.teksMarkdown,
          isCorrect: o.isCorrect,
          scoreWeight: (o.scoreWeight ?? (o.isCorrect ? 1 : 0)).toFixed(2),
          urutan: idx + 1,
        }));

        // Kompatibilitas klien lama yang belum mengirim ID: petakan berdasarkan
        // posisi agar ID lama tetap dipertahankan (klien baru mengirim ID eksplisit).
        if (!incomingOptions.some((o) => o.id !== undefined)) {
          incomingOptions.forEach((inc, idx) => {
            if (idx < existingOptions.length) inc.id = existingOptions[idx].id;
          });
        }

        const existingIds = new Set(existingOptions.map((o) => o.id));
        for (const inc of incomingOptions) {
          if (inc.id === undefined) continue;
          if (!existingIds.has(inc.id)) {
            throw new Error('Opsi yang dikirim bukan milik butir soal ini.');
          }
          if (usedIncomingIds.has(inc.id)) {
            throw new Error('Terdapat ID opsi duplikat pada payload.');
          }
          usedIncomingIds.add(inc.id);
        }

        removedOptions = existingOptions.filter((o) => !usedIncomingIds.has(o.id));
      }

      const updateEqPayload: Record<string, unknown> = {};
      if (params.bobot !== undefined) {
        updateEqPayload.bobot = params.bobot.toFixed(2);
      }
      if (params.scoringMode) {
        updateEqPayload.scoringMode = params.scoringMode;
      }
      if (params.shuffleOptionsOverride !== undefined) {
        updateEqPayload.shuffleOptionsOverride = params.shuffleOptionsOverride;
      }
      if (params.orderPinned !== undefined) {
        updateEqPayload.orderPinned = params.orderPinned;
      }

      await cbtDb.transaction(async (tx) => {
        await tx
          .update(cbtQuestions)
          .set({
            tipeSoal: params.tipeSoal,
            tingkatKesulitan: params.tingkatKesulitan || 'SEDANG',
            pertanyaanMarkdown: params.pertanyaanMarkdown.trim(),
            bobotDefault: (params.bobot || 1).toFixed(2),
            pedomanPenskoranMarkdown: params.pedomanPenskoranMarkdown,
            kunciIsianSingkat: parsedKunciIsian,
            scoringMode: params.scoringMode || 'NORMAL',
            topicId: params.topicId !== undefined ? params.topicId : undefined,
            passageId: params.passageId !== undefined ? params.passageId : undefined,
          })
          .where(eq(cbtQuestions.id, questionId));

        if (Object.keys(updateEqPayload).length > 0) {
          await tx
            .update(cbtExamQuestions)
            .set(updateEqPayload)
            .where(and(eq(cbtExamQuestions.examId, examId), eq(cbtExamQuestions.questionId, questionId)));
        }

        if (!params.opsi) return;

        for (const inc of incomingOptions) {
          if (inc.id !== undefined) {
            await tx
              .update(cbtQuestionOptions)
              .set({
                label: inc.label,
                teksMarkdown: inc.teksMarkdown,
                isCorrect: inc.isCorrect,
                scoreWeight: inc.scoreWeight,
                urutan: inc.urutan,
                isActive: true,
              })
              .where(eq(cbtQuestionOptions.id, inc.id));
          } else {
            await tx.insert(cbtQuestionOptions).values({
              questionId,
              label: inc.label,
              teksMarkdown: inc.teksMarkdown,
              isCorrect: inc.isCorrect,
              scoreWeight: inc.scoreWeight,
              urutan: inc.urutan,
              isActive: true,
            });
          }
        }

        // Opsi yang tidak lagi dikirim: soft-delete jika pernah dipilih peserta,
        // agar `selected_option_ids` lama tidak menunjuk baris yang hilang.
        for (const old of removedOptions) {
          const [used] = await tx
            .select({ id: cbtAttemptAnswers.id })
            .from(cbtAttemptAnswers)
            .where(
              and(
                eq(cbtAttemptAnswers.questionId, questionId),
                sql`${cbtAttemptAnswers.selectedOptionIds} @> ${JSON.stringify([old.id])}::jsonb`,
              ),
            )
            .limit(1);

          if (used) {
            await tx.update(cbtQuestionOptions).set({ isActive: false }).where(eq(cbtQuestionOptions.id, old.id));
          } else {
            await tx.delete(cbtQuestionOptions).where(eq(cbtQuestionOptions.id, old.id));
          }
        }
      });

      // Automatically re-grade all completed exam attempts
      let regradeSummary: { totalRegraded: number; totalScoreChanged: number } | null = null;
      try {
        const regradeRes = await CbtGradingService.regradeExamAttempts(examId);
        regradeSummary = {
          totalRegraded: regradeRes.totalRegraded,
          totalScoreChanged: regradeRes.totalScoreChanged,
        };
      } catch (err) {
        console.error('Auto-regrade after question update error:', err);
      }

      // Jejak audit: catat perubahan konten bila paket sudah pernah dipakai.
      if (questionId && examHasAttempts && contentBefore) {
        try {
          const contentAfter = await CbtProctorService.captureQuestionContent(questionId);
          await cbtDb.insert(cbtContentChanges).values({
            examId,
            questionId,
            actorUserId: userId,
            action: 'QUESTION_UPDATED',
            beforeJson: contentBefore,
            afterJson: contentAfter,
          });
        } catch (err) {
          console.error('Gagal mencatat perubahan konten CBT:', err);
        }
      }

      return {
        success: true,
        message: `Butir soal berhasil diperbarui.${
          regradeSummary && regradeSummary.totalRegraded > 0
            ? ` (${regradeSummary.totalRegraded} peserta dihitung ulang, ${regradeSummary.totalScoreChanged} nilai disesuaikan)`
            : ''
        }`,
      };
    }

    // Cegah penambahan butir soal baru jika paket soal sudah digunakan pada jadwal sesi ujian
    const usedSchedule = await CbtProctorService.findScheduleUsingExam(examId);

    if (usedSchedule) {
      throw new Error(
        `Paket soal ini sudah digunakan pada sesi ujian '${usedSchedule.namaSesi}'. Penambahan butir soal baru dikunci untuk menjaga integritas ujian. Silakan duplikat paket soal ini jika ingin membuat versi baru.`,
      );
    }

    // Insert new question
    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: targetBankId,
        topicId: params.topicId || null,
        passageId: params.passageId || null,
        tipeSoal: params.tipeSoal,
        tingkatKesulitan: params.tingkatKesulitan || 'SEDANG',
        pertanyaanMarkdown: params.pertanyaanMarkdown.trim(),
        bobotDefault: (params.bobot || 1).toFixed(2),
        pedomanPenskoranMarkdown: params.pedomanPenskoranMarkdown,
        kunciIsianSingkat: parsedKunciIsian,
        scoringMode: params.scoringMode || 'NORMAL',
        createdBy: userId,
      })
      .returning();

    if (params.opsi && params.opsi.length > 0) {
      await cbtDb.insert(cbtQuestionOptions).values(
        params.opsi.map((o, idx) => ({
          questionId: q.id,
          label: o.label.toUpperCase(),
          teksMarkdown: o.teksMarkdown,
          isCorrect: o.isCorrect,
          scoreWeight: (o.scoreWeight ?? (o.isCorrect ? 1 : 0)).toFixed(2),
          urutan: idx + 1,
        })),
      );
    }

    // Hitung urutan terakhir di cbtExamQuestions
    const [lastQ] = await cbtDb
      .select({ maxUrutan: sql<number>`coalesce(max(${cbtExamQuestions.urutan}), 0)::int` })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId));

    await cbtDb.insert(cbtExamQuestions).values({
      examId,
      questionId: q.id,
      urutan: (lastQ?.maxUrutan || 0) + 1,
      bobot: (params.bobot || 1).toFixed(2),
      scoringMode: params.scoringMode || 'NORMAL',
      shuffleOptionsOverride: params.shuffleOptionsOverride ?? null,
      orderPinned: params.orderPinned ?? false,
    });

    return { success: true, message: 'Butir soal baru berhasil ditambahkan ke paket ujian.' };
  }

  /**
   * Menghapus butir soal secara massal dari paket ujian (hanya jika paket belum terpakai di jadwal sesi ujian)
   */
  static async bulkDeleteExamQuestions(examId: number, questionIds: number[], user?: UserPayload) {
    await CbtProctorService.verifyExamAccess(examId, user);
    await CbtProctorService.assertExamContentEditable(examId);

    const usedSchedule = await CbtProctorService.findScheduleUsingExam(examId);

    if (usedSchedule) {
      throw new Error(
        `Paket soal ini sudah digunakan pada sesi ujian '${usedSchedule.namaSesi}'. Penghapusan butir soal dikunci untuk menjaga integritas ujian.`,
      );
    }

    const uniqueIds = Array.from(new Set(questionIds.map((id) => Number(id)))).filter(
      (id) => Number.isInteger(id) && id > 0,
    );

    if (uniqueIds.length === 0) {
      throw new Error('Daftar ID butir soal yang akan dihapus tidak boleh kosong.');
    }

    let deletedCount = 0;
    let orphansRemovedCount = 0;
    let remainingCount = 0;

    await cbtDb.transaction(async (tx) => {
      // 1. Anti-IDOR: pastikan hanya butir soal yang benar-benar ditautkan pada paket ujian ini yang dihapus
      const targetRows = await tx
        .select({ questionId: cbtExamQuestions.questionId })
        .from(cbtExamQuestions)
        .where(and(eq(cbtExamQuestions.examId, examId), inArray(cbtExamQuestions.questionId, uniqueIds)));

      const targetIds = targetRows.map((r) => r.questionId);
      if (targetIds.length === 0) {
        throw new Error('Tidak ada butir soal yang cocok pada paket ujian ini.');
      }

      // 2. Hapus tautan cbtExamQuestions untuk targetIds pada examId ini
      await tx
        .delete(cbtExamQuestions)
        .where(and(eq(cbtExamQuestions.examId, examId), inArray(cbtExamQuestions.questionId, targetIds)));

      deletedCount = targetIds.length;

      // 3. Orphan-safe check: Cek apakah butir soal masih dipakai di paket lain (duplicateExam) atau cbtAttemptAnswers
      const otherExamRows = await tx
        .select({ questionId: cbtExamQuestions.questionId })
        .from(cbtExamQuestions)
        .where(inArray(cbtExamQuestions.questionId, targetIds));
      const referencedInOtherExams = new Set(otherExamRows.map((r) => r.questionId));

      const attemptRows = await tx
        .select({ questionId: cbtAttemptAnswers.questionId })
        .from(cbtAttemptAnswers)
        .where(inArray(cbtAttemptAnswers.questionId, targetIds));
      const referencedInAttempts = new Set(attemptRows.map((r) => r.questionId));

      const orphanIds = targetIds.filter((id) => !referencedInOtherExams.has(id) && !referencedInAttempts.has(id));

      if (orphanIds.length > 0) {
        await tx.delete(cbtQuestionOptions).where(inArray(cbtQuestionOptions.questionId, orphanIds));
        await tx.delete(cbtQuestions).where(inArray(cbtQuestions.id, orphanIds));
        orphansRemovedCount = orphanIds.length;
      }

      // 4. Re-index urutan 1..N untuk sisa butir soal di paket ini
      const remainingQuestions = await tx
        .select({ id: cbtExamQuestions.id, urutan: cbtExamQuestions.urutan })
        .from(cbtExamQuestions)
        .where(eq(cbtExamQuestions.examId, examId))
        .orderBy(cbtExamQuestions.urutan, cbtExamQuestions.id);

      remainingCount = remainingQuestions.length;

      for (let i = 0; i < remainingQuestions.length; i++) {
        const expectedUrutan = i + 1;
        if (remainingQuestions[i].urutan !== expectedUrutan) {
          await tx
            .update(cbtExamQuestions)
            .set({ urutan: expectedUrutan })
            .where(eq(cbtExamQuestions.id, remainingQuestions[i].id));
        }
      }
    });

    return {
      success: true,
      message: `${deletedCount} butir soal berhasil dihapus dari paket ujian.`,
      deletedCount,
      orphansRemovedCount,
      remainingCount,
    };
  }

  /**
   * Menghapus butir soal dari paket ujian
   */
  static async deleteExamQuestion(examId: number, questionId: number, user?: UserPayload) {
    return await CbtProctorService.bulkDeleteExamQuestions(examId, [questionId], user);
  }

  /**
   * Mengambil daftar kandidat pengawas ujian (Dosen, PLP, Instruktur, Admin, Kaprodi)
   */
  static async getProctorCandidates() {
    const rows = await db
      .select({
        id: users.id,
        nama: users.nama,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(users.nama);

    const userIds = rows.map((r) => r.id);
    const multiRoles =
      userIds.length > 0
        ? await db
            .select({
              userId: userRoles.userId,
              role: userRoles.role,
            })
            .from(userRoles)
            .where(inArray(userRoles.userId, userIds))
        : [];

    const rolesMap = new Map<number, string[]>();
    for (const mr of multiRoles) {
      const list = rolesMap.get(mr.userId) || [];
      list.push(mr.role);
      rolesMap.set(mr.userId, list);
    }

    const allowedRoleKeys = ['dosen', 'instruktur', 'plp', 'admin', 'super_admin', 'kaprodi', 'prodi'];

    return rows
      .filter((u) => {
        const userRolesList = [u.role, ...(rolesMap.get(u.id) || [])].map((r) => String(r).toLowerCase());
        return userRolesList.some((r) => allowedRoleKeys.includes(r));
      })
      .map((u) => {
        const allRoles = Array.from(new Set([u.role, ...(rolesMap.get(u.id) || [])]));
        return {
          id: u.id,
          nama: u.nama || u.email,
          email: u.email,
          roles: allRoles,
        };
      });
  }

  /**
   * Mengambil daftar pengawas ruang yang ditugaskan pada sesi ujian
   */
  static async getScheduleProctors(scheduleId: number, user?: UserPayload) {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user);
    const proctorRows = await cbtDb
      .select({
        id: cbtScheduleProctors.id,
        userId: cbtScheduleProctors.userId,
        namaPengawasSnapshot: cbtScheduleProctors.namaPengawasSnapshot,
        isKoordinator: cbtScheduleProctors.isKoordinator,
        createdAt: cbtScheduleProctors.createdAt,
      })
      .from(cbtScheduleProctors)
      .where(eq(cbtScheduleProctors.scheduleId, scheduleId));

    const userIds = proctorRows.map((p) => p.userId);
    const userMap = new Map<number, { nama: string; email: string }>();

    if (userIds.length > 0) {
      const uRows = await db
        .select({ id: users.id, nama: users.nama, email: users.email })
        .from(users)
        .where(inArray(users.id, userIds));
      for (const u of uRows) {
        userMap.set(u.id, { nama: u.nama, email: u.email });
      }
    }

    return proctorRows.map((p) => ({
      id: p.id,
      userId: p.userId,
      namaPengawas: userMap.get(p.userId)?.nama || p.namaPengawasSnapshot || 'Pengawas Ruang',
      email: userMap.get(p.userId)?.email || null,
      isKoordinator: p.isKoordinator,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  /**
   * Menyinkronkan daftar pengawas ruang pada sesi ujian
   */
  static async syncScheduleProctors(
    scheduleId: number,
    proctorUserIds: number[],
    user?: UserPayload,
    proctorPasscode?: string,
  ) {
    const { schedule } = await CbtProctorService.verifyScheduleAccess(scheduleId, user, {
      requireOwnerOrAdmin: true,
    });

    if (proctorPasscode !== undefined) {
      const updatedSettings: CbtProctorSettings = {
        ...(schedule.proctorSettings || {}),
        proctorPasscode: proctorPasscode.trim().toUpperCase() || undefined,
      };
      await cbtDb.update(cbtSchedules).set({ proctorSettings: updatedSettings }).where(eq(cbtSchedules.id, scheduleId));
    }

    const uniqueIds = Array.from(new Set(proctorUserIds.filter((id) => !Number.isNaN(id) && id > 0)));

    const userRows =
      uniqueIds.length > 0
        ? await db
            .select({ id: users.id, nama: users.nama, email: users.email })
            .from(users)
            .where(inArray(users.id, uniqueIds))
        : [];

    const userMap = new Map(userRows.map((u) => [u.id, u.nama || u.email]));

    await cbtDb.delete(cbtScheduleProctors).where(eq(cbtScheduleProctors.scheduleId, scheduleId));

    if (uniqueIds.length > 0) {
      await cbtDb.insert(cbtScheduleProctors).values(
        uniqueIds.map((uId, idx) => ({
          scheduleId,
          userId: uId,
          namaPengawasSnapshot: userMap.get(uId) || 'Pengawas Ruang',
          isKoordinator: idx === 0,
        })),
      );
    }

    return {
      success: true,
      message: `Daftar pengawas berhasil diperbarui (${uniqueIds.length} pengawas ditugaskan).`,
    };
  }

  /**
   * Bergabung ke sesi CBT sebagai pengawas menggunakan password akses (proctorPasscode)
   */
  static async joinScheduleAsProctorByPasscode(passcode: string, user: UserPayload, scheduleId?: number) {
    const cleanPass = passcode.trim().toUpperCase();
    if (!cleanPass) {
      throw new Error('Password akses pengawas wajib diisi.');
    }

    let query = cbtDb.select().from(cbtSchedules);
    if (scheduleId) {
      query = query.where(eq(cbtSchedules.id, scheduleId)) as typeof query;
    }

    const schedules = await query;
    const matched = schedules.find((s) => {
      const p = s.proctorSettings?.proctorPasscode?.trim().toUpperCase();
      return p && p === cleanPass;
    });

    if (!matched) {
      throw new Error('Password akses pengawas tidak cocok atau sesi ujian tidak ditemukan.');
    }

    const [existing] = await cbtDb
      .select({ id: cbtScheduleProctors.id })
      .from(cbtScheduleProctors)
      .where(and(eq(cbtScheduleProctors.scheduleId, matched.id), eq(cbtScheduleProctors.userId, user.id)))
      .limit(1);

    if (!existing) {
      await cbtDb.insert(cbtScheduleProctors).values({
        scheduleId: matched.id,
        userId: user.id,
        namaPengawasSnapshot: user.nama || user.email || 'Pengawas Ruang',
        isKoordinator: false,
      });
    }

    return {
      success: true,
      scheduleId: matched.id,
      namaSesi: matched.namaSesi,
      data: {
        scheduleId: matched.id,
        namaSesi: matched.namaSesi,
      },
      message: `Berhasil bergabung sebagai Pengawas Ruang pada sesi '${matched.namaSesi}'.`,
    };
  }

  /**
   * Membuat sesi susulan atau remedial (Make-up / Remedial Session) dari sesi induk
   */
  static async createFollowUpSchedule(
    parentScheduleId: number,
    params: {
      namaSesi?: string;
      sessionType?: 'REGULAR' | 'REMEDIAL' | 'SUSULAN';
      /** Paket soal pilihan; kosong = warisi seluruh paket sesi induk. */
      packages?: Array<{
        examId: number;
        label?: string | null;
        durasiMenit?: number | null;
        passingGrade?: number | string | null;
        resultVisibility?: string | null;
        shuffleQuestions?: boolean | null;
        shuffleOptions?: boolean | null;
      }>;
      waktuMulai: string;
      waktuSelesai?: string | null;
      ruangan?: string;
      modePelaksanaan?: 'SERENTAK' | 'MANDIRI' | 'PENUGASAN';
      participantFilter?:
        | 'NOT_ATTEMPTED'
        | 'UNATTEMPTED_ONLY'
        | 'FAILED_ONLY'
        | 'NOT_ATTEMPTED_OR_FAILED'
        | 'ALL_PARTICIPANTS'
        | 'CUSTOM';
      targetFilter?: string;
      customParticipantIds?: number[];
      proctorUserIds?: number[];
      proctorPasscode?: string;
    },
    user?: UserPayload,
  ) {
    const { schedule: parent, exam } = await CbtProctorService.verifyScheduleAccess(parentScheduleId, user, {
      requireOwnerOrAdmin: true,
    });

    const sessionType: 'REGULAR' | 'REMEDIAL' | 'SUSULAN' =
      params.sessionType ||
      (params.namaSesi?.toLowerCase().includes('remedial')
        ? 'REMEDIAL'
        : params.namaSesi?.toLowerCase().includes('susulan')
          ? 'SUSULAN'
          : 'SUSULAN');

    const defaultPrefix = sessionType === 'REMEDIAL' ? '[Remedial]' : '[Susulan]';
    const namaSesi = params.namaSesi?.trim() || `${defaultPrefix} ${parent.namaSesi}`;
    const waktuMulaiDate = new Date(params.waktuMulai);
    const waktuSelesaiDate = params.waktuSelesai ? new Date(params.waktuSelesai) : null;
    if (waktuSelesaiDate && waktuSelesaiDate.getTime() <= waktuMulaiDate.getTime()) {
      throw new Error('Waktu selesai harus setelah waktu mulai.');
    }

    const parentParticipants = await cbtDb
      .select({
        participant: cbtParticipants,
        attempt: cbtAttempts,
      })
      .from(cbtParticipants)
      .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
      .where(eq(cbtParticipants.scheduleId, parentScheduleId));

    const rawFilter = params.participantFilter || params.targetFilter || 'NOT_ATTEMPTED_OR_FAILED';
    const filter = rawFilter === 'UNATTEMPTED_ONLY' ? 'NOT_ATTEMPTED' : rawFilter;
    const parentPackages = await CbtProctorService.getSchedulePackages(parentScheduleId);
    const packageByExamId = new Map(parentPackages.map((pkg) => [pkg.examId, pkg] as const));

    // Paket sesi lanjutan: default mewarisi seluruh paket induk. Bila pengguna
    // memilih paket lain, paket tersebut yang dipakai (dengan override durasi /
    // passing grade diwarisi hanya bila examId-nya sama dengan paket induk).
    let targetPackages: Array<{
      examId: number;
      label: string;
      durasiMenit: number | null;
      passingGrade: number | string | null;
      resultVisibility: string | null;
      shuffleQuestions: boolean | null;
      shuffleOptions: boolean | null;
    }>;

    if (params.packages && params.packages.length > 0) {
      const selectedExamIds: number[] = [];
      for (const pkg of params.packages) {
        const examId = Number(pkg.examId);
        if (!Number.isFinite(examId)) throw new Error('Paket soal tidak valid.');
        if (selectedExamIds.includes(examId)) {
          throw new Error('Paket soal yang sama tidak boleh dipilih dua kali dalam satu sesi.');
        }
        selectedExamIds.push(examId);
      }

      const selectedExams = await cbtDb
        .select({ id: cbtExams.id, contextType: cbtExams.contextType, judul: cbtExams.judul })
        .from(cbtExams)
        .where(inArray(cbtExams.id, selectedExamIds));
      if (selectedExams.length !== selectedExamIds.length) {
        throw new Error('Salah satu paket soal yang dipilih tidak ditemukan.');
      }
      for (const selected of selectedExams) {
        if (selected.contextType !== exam.contextType) {
          throw new Error(
            `Paket "${selected.judul}" memiliki konteks ${selected.contextType} yang berbeda dengan sesi induk (${exam.contextType}).`,
          );
        }
      }

      targetPackages = params.packages.map((pkg, index) => {
        const examId = Number(pkg.examId);
        const inherited = packageByExamId.get(examId);
        return {
          examId,
          label: pkg.label?.trim() || inherited?.label || defaultPackageLabel(index),
          durasiMenit: pkg.durasiMenit ?? inherited?.durasiMenit ?? null,
          passingGrade: pkg.passingGrade ?? inherited?.passingGrade ?? null,
          resultVisibility: pkg.resultVisibility ?? inherited?.resultVisibility ?? null,
          shuffleQuestions: pkg.shuffleQuestions ?? inherited?.shuffleQuestions ?? null,
          shuffleOptions: pkg.shuffleOptions ?? inherited?.shuffleOptions ?? null,
        };
      });
    } else {
      targetPackages = parentPackages.map((pkg, index) => ({
        examId: pkg.examId,
        label: pkg.label || defaultPackageLabel(index),
        durasiMenit: pkg.durasiMenit,
        passingGrade: pkg.passingGrade,
        resultVisibility: pkg.resultVisibility,
        shuffleQuestions: pkg.shuffleQuestions,
        shuffleOptions: pkg.shuffleOptions,
      }));
    }

    const targetExamIds = new Set(targetPackages.map((pkg) => pkg.examId));

    const eligibleParticipants = parentParticipants.filter(({ participant, attempt }) => {
      if (filter === 'CUSTOM' && params.customParticipantIds) {
        return params.customParticipantIds.includes(participant.id);
      }
      if (filter === 'ALL_PARTICIPANTS') {
        return true;
      }

      const participantExamId = resolveEffectiveExamId({
        attemptExamId: attempt?.examId,
        participantExamId: participant.examId,
        scheduleExamId: parent.examId,
      });
      const pkgGrade = packageByExamId.get(participantExamId)?.passingGrade;
      const passingGradeNum = pkgGrade ? Number.parseFloat(pkgGrade) : Number.parseFloat(exam.passingGrade || '60');

      const notStarted = !attempt || attempt.status === 'IN_PROGRESS' || attempt.status === 'LOCKED';
      const isFailedAttempt =
        attempt &&
        (attempt.status === 'SUBMITTED' || attempt.status === 'GRADED') &&
        (attempt.isPassed === false ||
          (attempt.finalScore !== null && Number.parseFloat(attempt.finalScore) < passingGradeNum));

      if (filter === 'NOT_ATTEMPTED') return notStarted;
      if (filter === 'FAILED_ONLY') return Boolean(isFailedAttempt);
      return notStarted || Boolean(isFailedAttempt);
    });

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = '';
    for (let i = 0; i < 6; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    let passcode = params.proctorPasscode?.trim().toUpperCase() || parent.proctorSettings?.proctorPasscode;
    if (!passcode) {
      passcode = '';
      for (let i = 0; i < 6; i++) {
        passcode += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    }

    const proctorSettings: CbtProctorSettings = {
      ...(parent.proctorSettings || {}),
      parentScheduleId: parent.id,
      parentScheduleName: parent.namaSesi,
      sessionType,
      proctorPasscode: passcode,
    };

    if (params.modePelaksanaan === 'PENUGASAN') {
      proctorSettings.isAssignmentMode = true;
      proctorSettings.deadlineOnly = true;
      proctorSettings.requireFullscreen = false;
      proctorSettings.requireCamera = false;
      proctorSettings.preventAppSwitch = false;
      proctorSettings.disableRightClick = false;
      proctorSettings.preventScreenCapture = false;
      proctorSettings.blockMobile = false;
      proctorSettings.maxCheatViolations = 0;
      proctorSettings.allowedBrowsers = ['ALL'];
    }

    const [newSchedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: targetPackages[0].examId,
        namaSesi,
        ruangan: params.ruangan?.trim() || parent.ruangan,
        waktuMulai: waktuMulaiDate,
        waktuSelesai: waktuSelesaiDate,
        tokenRuang: token,
        statusSesi: 'TERJADWAL',
        kelasKuliahId: parent.kelasKuliahId,
        komponenNilaiId: parent.komponenNilaiId,
        subKomponenNilaiId: parent.subKomponenNilaiId,
        nilaiMax: parent.nilaiMax,
        proctorSettings,
        createdBy: user?.id,
      })
      .returning();

    // Salin daftar paket sesi induk agar peserta susulan tetap mengerjakan
    // paket yang sama (termasuk override durasi/passing grade). Paket induk
    // diwarisi tanpa cek kepemilikan ulang — akses sesi induk sudah diverifikasi.
    await CbtProctorService.syncSchedulePackages(newSchedule.id, targetPackages, user, {
      inheritedExamIds: parentPackages.map((pkg) => pkg.examId),
    });

    let enrolledCount = 0;
    const now = new Date();
    for (const { participant: p } of eligibleParticipants) {
      await cbtDb.insert(cbtParticipants).values({
        scheduleId: newSchedule.id,
        participantType: p.participantType,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        email: p.email,
        mahasiswaId: p.mahasiswaId,
        userId: p.userId,
        applicationId: p.applicationId,
        nik: p.nik,
        posisiTarget: p.posisiTarget,
        examId: p.examId && targetExamIds.has(p.examId) ? p.examId : null,
        accessPinHash: p.accessPinHash,
        accessPinEncrypted: p.accessPinEncrypted,
        instansiAtauProdi: p.instansiAtauProdi,
        createdAt: now,
      });
      enrolledCount++;
    }

    const targetProctorIds =
      params.proctorUserIds ||
      (
        await cbtDb
          .select({ userId: cbtScheduleProctors.userId })
          .from(cbtScheduleProctors)
          .where(eq(cbtScheduleProctors.scheduleId, parentScheduleId))
      ).map((r) => r.userId);

    if (targetProctorIds.length > 0) {
      await CbtProctorService.syncScheduleProctors(newSchedule.id, targetProctorIds, user);
    }

    return {
      success: true,
      message: `Sesi ${sessionType.toLowerCase()} '${newSchedule.namaSesi}' berhasil dibuat dengan ${enrolledCount} peserta dan token ${token}.`,
      data: {
        ...newSchedule,
        enrolledCount,
      },
    };
  }

  /**
   * Memberikan atau mencabut dispensasi batasan proctor kepada sebagian peserta
   */
  static async setParticipantProctorOverride(
    scheduleId: number,
    params: {
      participantIds: number[];
      bypassCamera?: boolean;
      bypassBrowser?: boolean;
      bypassDevice?: boolean;
      enabled?: boolean;
      reason?: string;
    },
    user?: UserPayload,
  ) {
    const { schedule } = await CbtProctorService.verifyScheduleAccess(scheduleId, user);

    const isEnabled = params.enabled !== false;
    const reasonText = params.reason?.trim() || 'Dispensasi teknis oleh pengawas';
    const uniqueParticipantIds = Array.from(
      new Set(params.participantIds.map(Number).filter((id) => !Number.isNaN(id) && id > 0)),
    );

    if (uniqueParticipantIds.length === 0) {
      throw new Error('Daftar peserta untuk dispensasi tidak boleh kosong.');
    }

    const currentSettings = schedule.proctorSettings || {};
    const currentOverrides: Record<number, CbtParticipantProctorOverride> = {
      ...(currentSettings.participantOverrides || {}),
    };

    const nowIso = new Date().toISOString();
    for (const pId of uniqueParticipantIds) {
      if (isEnabled) {
        currentOverrides[pId] = {
          bypassCamera: params.bypassCamera ?? true,
          bypassBrowser: params.bypassBrowser ?? true,
          bypassDevice: params.bypassDevice ?? false,
          reason: reasonText,
          grantedByUserId: user?.id,
          grantedByName: user?.nama || user?.email || 'Pengawas',
          grantedAt: nowIso,
        };
      } else {
        delete currentOverrides[pId];
      }
    }

    // Update cbt_participants isEligibleOverride and overrideReason
    await cbtDb
      .update(cbtParticipants)
      .set({
        isEligibleOverride: isEnabled,
        overrideReason: isEnabled ? reasonText : null,
      })
      .where(and(eq(cbtParticipants.scheduleId, scheduleId), inArray(cbtParticipants.id, uniqueParticipantIds)));

    // Update proctorSettings in cbt_schedules
    await cbtDb
      .update(cbtSchedules)
      .set({
        proctorSettings: {
          ...currentSettings,
          participantOverrides: currentOverrides,
        },
      })
      .where(eq(cbtSchedules.id, scheduleId));

    return {
      success: true,
      message: isEnabled
        ? `Berhasil memberikan dispensasi proctor kepada ${uniqueParticipantIds.length} peserta.`
        : `Berhasil mencabut dispensasi proctor untuk ${uniqueParticipantIds.length} peserta.`,
    };
  }

  /**
   * Membuat jadwal sesi ujian CBT baru
   */
  static async createSchedule(
    params: {
      examId: number;
      /** Paket soal tambahan untuk sesi multi-paket (termasuk paket utama). */
      packages?: Array<{
        examId: number;
        label?: string | null;
        durasiMenit?: number | null;
        passingGrade?: number | string | null;
        resultVisibility?: string | null;
        shuffleQuestions?: boolean | null;
        shuffleOptions?: boolean | null;
      }>;
      namaSesi: string;
      ruangan?: string;
      waktuMulai: string;
      waktuSelesai?: string | null;
      modePelaksanaan?: 'SERENTAK' | 'MANDIRI' | 'PENUGASAN';
      tokenRuang?: string;
      statusSesi?: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP';
      kelasKuliahId?: number;
      komponenNilaiId?: number;
      subKomponenNilaiId?: number;
      autoEnrollClass?: boolean;
      durasiMenit?: number;
      /** Nilai maksimal sesi (0-100). Kosong/null = 100. */
      nilaiMax?: number | string | null;
      /** Rilis hasil: null = otomatis, true = tampil, false = sembunyikan. */
      hasilDirilis?: boolean | null;
      passingGrade?: number;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      proctorSettings?: CbtProctorSettings;
      proctorUserIds?: number[];
      proctorPasscode?: string;
    },
    userId: number,
    user?: UserPayload,
  ) {
    const packageInputs =
      params.packages && params.packages.length > 0
        ? params.packages.map((pkg, index) => ({
            examId: Number(pkg.examId),
            label: pkg.label?.trim() || defaultPackageLabel(index),
            durasiMenit: pkg.durasiMenit ?? null,
            passingGrade: pkg.passingGrade ?? null,
            resultVisibility: pkg.resultVisibility ?? null,
            shuffleQuestions: pkg.shuffleQuestions ?? null,
            shuffleOptions: pkg.shuffleOptions ?? null,
          }))
        : [
            {
              examId: Number(params.examId),
              label: 'Utama',
              durasiMenit: params.durasiMenit ?? null,
              passingGrade: params.passingGrade ?? null,
              resultVisibility: params.resultVisibility ?? null,
              shuffleQuestions: params.shuffleQuestions ?? null,
              shuffleOptions: params.shuffleOptions ?? null,
            },
          ];

    const primaryExamId = packageInputs[0].examId;
    const exam = await CbtProctorService.verifyExamAccess(primaryExamId, user);
    for (const pkg of packageInputs) {
      await CbtProctorService.verifyExamAccess(pkg.examId, user);
    }

    const waktuMulaiDate = new Date(params.waktuMulai);
    const waktuSelesaiDate = params.waktuSelesai ? new Date(params.waktuSelesai) : null;
    if (waktuSelesaiDate && waktuSelesaiDate.getTime() <= waktuMulaiDate.getTime()) {
      throw new Error('Waktu selesai harus setelah waktu mulai.');
    }

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let token = params.tokenRuang?.trim().toUpperCase();
    if (!token) {
      token = '';
      for (let i = 0; i < 6; i++) {
        token += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    }

    let passcode =
      params.proctorPasscode?.trim().toUpperCase() || params.proctorSettings?.proctorPasscode?.trim().toUpperCase();
    if (!passcode) {
      passcode = '';
      for (let i = 0; i < 6; i++) {
        passcode += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    }

    const isAssignment = params.modePelaksanaan === 'PENUGASAN';
    const activeProctorSettings: CbtProctorSettings = {
      ...DEFAULT_CBT_PROCTOR_SETTINGS,
      allowedBrowsers: exam.requireSeb ? ['SEB'] : DEFAULT_CBT_PROCTOR_SETTINGS.allowedBrowsers,
      ...(params.proctorSettings || {}),
      proctorPasscode: passcode,
    };

    if (isAssignment) {
      activeProctorSettings.isAssignmentMode = true;
      activeProctorSettings.deadlineOnly = true;
      activeProctorSettings.requireFullscreen = false;
      activeProctorSettings.requireCamera = false;
      activeProctorSettings.preventAppSwitch = false;
      activeProctorSettings.disableRightClick = false;
      activeProctorSettings.preventScreenCapture = false;
      activeProctorSettings.blockMobile = false;
      activeProctorSettings.maxCheatViolations = 0;
      activeProctorSettings.allowedBrowsers = ['ALL'];
    }

    const [newSchedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: primaryExamId,
        namaSesi: params.namaSesi.trim(),
        ruangan: params.ruangan?.trim() || (isAssignment ? 'Penugasan Online' : 'Online / Lab CBT'),
        waktuMulai: waktuMulaiDate,
        waktuSelesai: waktuSelesaiDate,
        tokenRuang: token,
        statusSesi: params.statusSesi || 'TERJADWAL',
        kelasKuliahId: params.kelasKuliahId ? Number(params.kelasKuliahId) : null,
        komponenNilaiId: params.komponenNilaiId ? Number(params.komponenNilaiId) : null,
        subKomponenNilaiId: params.subKomponenNilaiId ? Number(params.subKomponenNilaiId) : null,
        nilaiMax:
          params.nilaiMax !== undefined && params.nilaiMax !== null && String(params.nilaiMax).trim() !== ''
            ? Number(params.nilaiMax).toFixed(2)
            : null,
        hasilDirilis: params.hasilDirilis ?? null,
        proctorSettings: activeProctorSettings,
        createdBy: userId,
      })
      .returning();

    // Daftarkan paket soal sesi. Override durasi/passing grade disimpan di
    // level sesi sehingga paket soal milik dosen lain tidak ikut berubah.
    await CbtProctorService.syncSchedulePackages(newSchedule.id, packageInputs, user);

    let enrolledCount = 0;

    // Auto-enroll mahasiswa kelas kuliah bila opsi aktif
    if (params.autoEnrollClass && params.kelasKuliahId) {
      const mhsRows = await db
        .select({
          mahasiswaId: mahasiswa.id,
          nim: mahasiswa.nim,
          nama: mahasiswa.nama,
          email: mahasiswa.email,
          userId: users.id,
        })
        .from(krs)
        .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id))
        .leftJoin(users, sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${mahasiswa.email}))`)
        .where(eq(krs.kelasKuliahId, Number(params.kelasKuliahId)));

      for (const m of mhsRows) {
        await cbtDb.insert(cbtParticipants).values({
          scheduleId: newSchedule.id,
          participantType: 'MAHASISWA',
          nomorPeserta: m.nim.trim().toUpperCase(),
          namaLengkap: m.nama.trim(),
          email: m.email,
          mahasiswaId: m.mahasiswaId,
          userId: m.userId || null,
          examId: primaryExamId,
        });
        enrolledCount++;
      }
    }

    // Assign pengawas ruang jika disediakan
    if (params.proctorUserIds && params.proctorUserIds.length > 0) {
      await CbtProctorService.syncScheduleProctors(newSchedule.id, params.proctorUserIds, user);
    }

    return {
      success: true,
      message: `Sesi ujian '${newSchedule.namaSesi}' berhasil dibuat dengan token ${token}.${
        enrolledCount > 0 ? ` (${enrolledCount} mahasiswa kelas otomatis didaftarkan)` : ''
      }`,
      data: newSchedule,
      packages: await CbtProctorService.getSchedulePackages(newSchedule.id),
    };
  }

  /**
   * Memperbarui informasi sesi ujian CBT
   */
  static async updateSchedule(
    scheduleId: number,
    params: {
      examId?: number;
      packages?: Array<{
        examId: number;
        label?: string | null;
        durasiMenit?: number | null;
        passingGrade?: number | string | null;
        resultVisibility?: string | null;
        shuffleQuestions?: boolean | null;
        shuffleOptions?: boolean | null;
      }>;
      namaSesi?: string;
      ruangan?: string;
      waktuMulai?: string;
      waktuSelesai?: string | null;
      modePelaksanaan?: 'SERENTAK' | 'MANDIRI' | 'PENUGASAN';
      tokenRuang?: string;
      statusSesi?: 'TERJADWAL' | 'BERLANGSUNG' | 'SELESAI' | 'DITUTUP';
      kelasKuliahId?: number;
      komponenNilaiId?: number;
      subKomponenNilaiId?: number;
      durasiMenit?: number;
      /** Nilai maksimal sesi (0-100). Kosong/null = 100. */
      nilaiMax?: number | string | null;
      /** Rilis hasil: null = otomatis, true = tampil, false = sembunyikan. */
      hasilDirilis?: boolean | null;
      passingGrade?: number;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      resultVisibility?: 'IMMEDIATE' | 'AFTER_SESSION_END' | 'HIDDEN';
      proctorSettings?: CbtProctorSettings;
      proctorUserIds?: number[];
      proctorPasscode?: string;
    },
    user?: UserPayload,
  ) {
    const nonStatusKeys = Object.entries(params).filter(([key, val]) => key !== 'statusSesi' && val !== undefined);
    const isStatusOnlyUpdate = nonStatusKeys.length === 0 && params.statusSesi !== undefined;

    const { schedule, accessRole } = await CbtProctorService.verifyScheduleAccess(scheduleId, user, {
      requireOwnerOrAdmin: !isStatusOnlyUpdate,
    });

    if (accessRole === 'PROCTOR') {
      const allowedTransition =
        (schedule.statusSesi === 'TERJADWAL' && params.statusSesi === 'BERLANGSUNG') ||
        (schedule.statusSesi === 'BERLANGSUNG' && params.statusSesi === 'SELESAI');
      if (!allowedTransition) {
        throw new Error(
          'Pengawas ruang hanya dapat membuka sesi yang terjadwal atau menyelesaikan sesi yang sedang berlangsung.',
        );
      }
    }
    if (params.examId !== undefined) {
      await CbtProctorService.verifyExamAccess(Number(params.examId), user);
    }

    const updateSched: Record<string, unknown> = {};
    if (params.packages && params.packages.length > 0) {
      updateSched.examId = Number(params.packages[0].examId);
    } else if (params.examId !== undefined) {
      updateSched.examId = Number(params.examId);
    }
    if (params.namaSesi !== undefined) updateSched.namaSesi = params.namaSesi.trim();
    if (params.ruangan !== undefined) updateSched.ruangan = params.ruangan.trim();
    if (params.waktuMulai !== undefined) updateSched.waktuMulai = new Date(params.waktuMulai);
    if (params.waktuSelesai !== undefined) {
      updateSched.waktuSelesai = params.waktuSelesai ? new Date(params.waktuSelesai) : null;
      const effectiveStart = updateSched.waktuMulai instanceof Date ? updateSched.waktuMulai : schedule.waktuMulai;
      if (updateSched.waktuSelesai instanceof Date && updateSched.waktuSelesai.getTime() <= effectiveStart.getTime()) {
        throw new Error('Waktu selesai harus setelah waktu mulai.');
      }
    }
    if (params.statusSesi !== undefined) updateSched.statusSesi = params.statusSesi;
    if (params.tokenRuang !== undefined) updateSched.tokenRuang = params.tokenRuang.trim().toUpperCase();
    if (params.kelasKuliahId !== undefined)
      updateSched.kelasKuliahId = params.kelasKuliahId ? Number(params.kelasKuliahId) : null;
    if (params.komponenNilaiId !== undefined)
      updateSched.komponenNilaiId = params.komponenNilaiId ? Number(params.komponenNilaiId) : null;
    if (params.subKomponenNilaiId !== undefined)
      updateSched.subKomponenNilaiId = params.subKomponenNilaiId ? Number(params.subKomponenNilaiId) : null;
    if (params.nilaiMax !== undefined) {
      updateSched.nilaiMax =
        params.nilaiMax !== null && String(params.nilaiMax).trim() !== '' ? Number(params.nilaiMax).toFixed(2) : null;
    }
    if (params.hasilDirilis !== undefined) updateSched.hasilDirilis = params.hasilDirilis;

    const mergedSettings: CbtProctorSettings = {
      ...(schedule.proctorSettings || {}),
      ...(params.proctorSettings || {}),
    };

    if (params.proctorPasscode !== undefined) {
      mergedSettings.proctorPasscode = params.proctorPasscode.trim().toUpperCase() || undefined;
    }

    if (params.modePelaksanaan === 'PENUGASAN') {
      mergedSettings.isAssignmentMode = true;
      mergedSettings.deadlineOnly = true;
      mergedSettings.requireFullscreen = false;
      mergedSettings.requireCamera = false;
      mergedSettings.preventAppSwitch = false;
      mergedSettings.disableRightClick = false;
      mergedSettings.preventScreenCapture = false;
      mergedSettings.blockMobile = false;
      mergedSettings.maxCheatViolations = 0;
      mergedSettings.allowedBrowsers = ['ALL'];
    }

    updateSched.proctorSettings = mergedSettings;

    // Two-phase close: kunci attempt & beri grace period agar klien peserta
    // sempat mengirim jawaban terakhir sebelum finalisasi.
    let closingInfo: {
      total: number;
      graceEndsAt: string;
    } | null = null;
    const targetClosingStatus = params.statusSesi === 'SELESAI' || params.statusSesi === 'DITUTUP';
    if (targetClosingStatus && params.statusSesi !== schedule.statusSesi) {
      const now = new Date();
      updateSched.closingAt = now;
      updateSched.finalizedAt = null;

      const activeAttempts = await cbtDb
        .select({ id: cbtAttempts.id })
        .from(cbtAttempts)
        .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['IN_PROGRESS', 'LOCKED'])));

      const lockReason =
        'Sesi ujian ditutup oleh pengawas. Jawaban terakhir sedang disimpan; Anda tidak dapat melanjutkan pengerjaan.';
      if (activeAttempts.length > 0) {
        await cbtDb
          .update(cbtAttempts)
          .set({
            status: 'LOCKED',
            lockReason,
            lockedAt: sql`COALESCE(${cbtAttempts.lockedAt}, ${now})`,
            updatedAt: now,
          })
          .where(
            inArray(
              cbtAttempts.id,
              activeAttempts.map((attempt) => attempt.id),
            ),
          );
      }

      const graceMs = getCbtClosingGraceMs();
      closingInfo = {
        total: activeAttempts.length,
        graceEndsAt: new Date(now.getTime() + graceMs).toISOString(),
      };

      if (process.env.NODE_ENV !== 'test') {
        const timer = setTimeout(() => {
          void CbtProctorService.finalizeClosingSchedulesIfDue(scheduleId).catch((error: unknown) => {
            console.error('[CBT] Gagal finalisasi sesi setelah grace period:', error);
          });
        }, graceMs + 500);
        if (typeof (timer as { unref?: () => void }).unref === 'function') {
          (timer as { unref: () => void }).unref();
        }
      }
    } else if (params.statusSesi === 'BERLANGSUNG') {
      updateSched.closingAt = null;
      updateSched.finalizedAt = null;
    }

    if (Object.keys(updateSched).length > 0) {
      await cbtDb.update(cbtSchedules).set(updateSched).where(eq(cbtSchedules.id, scheduleId));
    }

    if (params.nilaiMax !== undefined) {
      await CbtProctorService.recalculateSchedulePassedStatus(scheduleId);
    }

    if (params.proctorUserIds !== undefined) {
      await CbtProctorService.syncScheduleProctors(scheduleId, params.proctorUserIds, user);
    }

    // Sinkronkan daftar paket sesi. Override durasi/passing grade/visibilitas
    // disimpan di level sesi (`cbt_schedule_exams`), bukan di paket soal.
    const hasTopLevelOverrides =
      params.durasiMenit !== undefined ||
      params.passingGrade !== undefined ||
      params.resultVisibility !== undefined ||
      params.shuffleQuestions !== undefined ||
      params.shuffleOptions !== undefined;

    if (params.packages && params.packages.length > 0) {
      await CbtProctorService.syncSchedulePackages(scheduleId, params.packages, user);
    } else if (params.examId !== undefined) {
      const currentPackages = await CbtProctorService.getSchedulePackages(scheduleId);
      if (currentPackages.length > 1) {
        throw new Error('Sesi ini memakai multi-paket. Ubah daftar paket melalui pengaturan paket sesi.');
      }
      await CbtProctorService.syncSchedulePackages(
        scheduleId,
        [
          {
            examId: Number(params.examId),
            label: currentPackages[0]?.label ?? 'Utama',
            durasiMenit: params.durasiMenit ?? currentPackages[0]?.durasiMenit ?? null,
            passingGrade: params.passingGrade ?? currentPackages[0]?.passingGrade ?? null,
            resultVisibility: params.resultVisibility ?? currentPackages[0]?.resultVisibility ?? null,
            shuffleQuestions: params.shuffleQuestions ?? currentPackages[0]?.shuffleQuestions ?? null,
            shuffleOptions: params.shuffleOptions ?? currentPackages[0]?.shuffleOptions ?? null,
          },
        ],
        user,
      );
    } else if (hasTopLevelOverrides) {
      const currentPackages = await CbtProctorService.getSchedulePackages(scheduleId);
      await CbtProctorService.syncSchedulePackages(
        scheduleId,
        currentPackages.map((pkg) => ({
          examId: pkg.examId,
          label: pkg.label,
          durasiMenit: params.durasiMenit ?? pkg.durasiMenit,
          passingGrade: params.passingGrade ?? pkg.passingGrade,
          resultVisibility: params.resultVisibility ?? pkg.resultVisibility,
          shuffleQuestions: params.shuffleQuestions ?? pkg.shuffleQuestions,
          shuffleOptions: params.shuffleOptions ?? pkg.shuffleOptions,
        })),
        user,
      );
    }

    return {
      success: true,
      message: closingInfo
        ? `Sesi ditutup. ${closingInfo.total} peserta aktif diberi waktu ${Math.round(
            getCbtClosingGraceMs() / 1000,
          )} detik untuk menyimpan jawaban terakhir, lalu dikumpulkan otomatis.`
        : 'Jadwal sesi ujian berhasil diperbarui.',
      ...(closingInfo
        ? {
            closing: true,
            closingAttemptsCount: closingInfo.total,
            closingGraceEndsAt: closingInfo.graceEndsAt,
            finalized: false,
          }
        : {}),
      packages: await CbtProctorService.getSchedulePackages(scheduleId),
    };
  }

  /**
   * Menghapus sesi ujian CBT beserta peserta & catatan pengerjaan
   */
  static async deleteSchedule(scheduleId: number, user?: UserPayload) {
    await CbtProctorService.verifyScheduleAccess(scheduleId, user, { requireOwnerOrAdmin: true });

    const [schedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, scheduleId)).limit(1);
    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    const attempts = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));
    const attIds = attempts.map((a) => a.id);

    if (attIds.length > 0) {
      await cbtDb.delete(cbtCheatLogs).where(inArray(cbtCheatLogs.attemptId, attIds));
      await cbtDb.delete(cbtAttemptAnswers).where(inArray(cbtAttemptAnswers.attemptId, attIds));
      await cbtDb.delete(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));
    }

    await cbtDb.delete(cbtScheduleProctors).where(eq(cbtScheduleProctors.scheduleId, scheduleId));
    await cbtDb.delete(cbtParticipants).where(eq(cbtParticipants.scheduleId, scheduleId));
    await cbtDb.delete(cbtSchedules).where(eq(cbtSchedules.id, scheduleId));

    return {
      success: true,
      message: `Sesi ujian '${schedule.namaSesi}' berhasil dihapus.`,
    };
  }

  /**
   * Mengambil daftar sesi CBT untuk Mahasiswa (Upcoming / Active & History yang pernah diikuti)
   */
  static async getStudentSessions(user: { id: number; email?: string }) {
    // 1. Cari profil Mahasiswa berdasarkan email (case-insensitive & trimmed)
    const [mhs] = await db
      .select({
        id: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        email: mahasiswa.email,
        programStudiId: mahasiswa.programStudiId,
      })
      .from(mahasiswa)
      .where(sql`LOWER(TRIM(${mahasiswa.email})) = LOWER(TRIM(${user.email || ''}))`)
      .limit(1);

    // 2. Ambil kelas kuliah yang diambil mahasiswa di KRS
    let enrolledClassIds: number[] = [];
    if (mhs) {
      const krsRows = await db
        .select({ kelasKuliahId: krs.kelasKuliahId })
        .from(krs)
        .where(eq(krs.mahasiswaId, mhs.id));
      enrolledClassIds = krsRows.map((k) => k.kelasKuliahId);
    }

    // 3. Ambil seluruh jadwal sesi CBT yang relevan
    const allSchedules = await cbtDb
      .select({
        scheduleId: cbtSchedules.id,
        namaSesi: cbtSchedules.namaSesi,
        ruangan: cbtSchedules.ruangan,
        waktuMulai: cbtSchedules.waktuMulai,
        waktuSelesai: cbtSchedules.waktuSelesai,
        tokenRuang: cbtSchedules.tokenRuang,
        statusSesi: cbtSchedules.statusSesi,
        nilaiMax: cbtSchedules.nilaiMax,
        kelasKuliahId: cbtSchedules.kelasKuliahId,
        examId: cbtExams.id,
        examJudul: cbtExams.judul,
        examKode: cbtExams.kodeUjian,
        durasiMenit: cbtExams.durasiMenit,
        passingGrade: sql<number>`${cbtExams.passingGrade}::float`,
        shuffleQuestions: cbtExams.shuffleQuestions,
        shuffleOptions: cbtExams.shuffleOptions,
        resultVisibility: cbtExams.resultVisibility,
        contextType: cbtExams.contextType,
        proctorSettings: cbtSchedules.proctorSettings,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .orderBy(desc(cbtSchedules.waktuMulai));

    // 4. Ambil catatan peserta dan attempt mahasiswa di cbtParticipants & cbtAttempts
    const participantConditions = [eq(cbtParticipants.userId, user.id)];
    if (mhs?.id) {
      participantConditions.push(eq(cbtParticipants.mahasiswaId, mhs.id));
    }
    if (mhs?.nim) {
      participantConditions.push(sql`UPPER(TRIM(${cbtParticipants.nomorPeserta})) = UPPER(TRIM(${mhs.nim}))`);
    }
    if (user.email) {
      participantConditions.push(sql`LOWER(TRIM(${cbtParticipants.email})) = LOWER(TRIM(${user.email}))`);
      participantConditions.push(sql`LOWER(TRIM(${cbtParticipants.nomorPeserta})) = LOWER(TRIM(${user.email}))`);
    }

    const participantRows = await cbtDb
      .select({
        participant: cbtParticipants,
        attempt: cbtAttempts,
      })
      .from(cbtParticipants)
      .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
      .where(or(...participantConditions));

    const participantBySchedule = new Map<number, (typeof participantRows)[0]>();
    for (const p of participantRows) {
      participantBySchedule.set(p.participant.scheduleId, p);
    }

    // Sesi tempat mahasiswa sengaja dikeluarkan pengawas tidak boleh muncul lagi
    // (termasuk lewat fallback kelas KRS di bawah).
    const excludedScheduleIds = await CbtProctorService.getExcludedScheduleIdsForIdentity({
      nomorPeserta: mhs?.nim,
      mahasiswaId: mhs?.id,
      userId: user.id,
      email: user.email,
    });

    // Filter jadwal yang relevan untuk mahasiswa
    const relevantSchedules = allSchedules.filter((s) => {
      if (excludedScheduleIds.has(s.scheduleId)) return false;
      if (participantBySchedule.has(s.scheduleId)) return true;
      if (s.kelasKuliahId && enrolledClassIds.includes(s.kelasKuliahId)) return true;
      return false;
    });

    const upcoming: Array<Record<string, unknown>> = [];
    const history: Array<Record<string, unknown>> = [];

    const now = new Date();

    const examIds = Array.from(new Set(relevantSchedules.map((s) => s.examId)));
    const examQuestionsMap = new Map<number, number>();
    if (examIds.length > 0) {
      const eqRows = await cbtDb
        .select({
          examId: cbtExamQuestions.examId,
          totalBobot: sql<number>`coalesce(sum(${cbtExamQuestions.bobot}::numeric), 0)::float`,
        })
        .from(cbtExamQuestions)
        .where(inArray(cbtExamQuestions.examId, examIds))
        .groupBy(cbtExamQuestions.examId);
      for (const eqRow of eqRows) {
        examQuestionsMap.set(eqRow.examId, eqRow.totalBobot > 0 ? eqRow.totalBobot : 100);
      }
    }

    // Paket soal per sesi (multi-paket) + informasi paket yang dikerjakan peserta.
    const scheduleIdsForPackages = relevantSchedules.map((s) => s.scheduleId);
    const packageRows =
      scheduleIdsForPackages.length > 0
        ? await cbtDb
            .select({
              id: cbtScheduleExams.id,
              scheduleId: cbtScheduleExams.scheduleId,
              examId: cbtScheduleExams.examId,
              label: cbtScheduleExams.label,
              urutan: cbtScheduleExams.urutan,
              durasiMenit: cbtScheduleExams.durasiMenit,
              passingGrade: cbtScheduleExams.passingGrade,
              resultVisibility: cbtScheduleExams.resultVisibility,
              shuffleQuestions: cbtScheduleExams.shuffleQuestions,
              shuffleOptions: cbtScheduleExams.shuffleOptions,
            })
            .from(cbtScheduleExams)
            .where(inArray(cbtScheduleExams.scheduleId, scheduleIdsForPackages))
            .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id)
        : [];

    const packagesBySchedule = new Map<number, CbtSchedulePackageRow[]>();
    for (const pkg of packageRows) {
      const list = packagesBySchedule.get(pkg.scheduleId) || [];
      list.push(pkg);
      packagesBySchedule.set(pkg.scheduleId, list);
    }

    // Info paket yang bukan paket utama sesi (judul/kode/durasi/passing grade).
    const effectiveExamIds = new Set<number>();
    for (const s of relevantSchedules) {
      const pData = participantBySchedule.get(s.scheduleId);
      effectiveExamIds.add(
        resolveEffectiveExamId({
          attemptExamId: pData?.attempt?.examId,
          participantExamId: pData?.participant.examId,
          scheduleExamId: s.examId,
        }),
      );
    }
    const packageExamRows =
      effectiveExamIds.size > 0
        ? await cbtDb
            .select({
              id: cbtExams.id,
              judul: cbtExams.judul,
              kodeUjian: cbtExams.kodeUjian,
              durasiMenit: cbtExams.durasiMenit,
              passingGrade: sql<number>`${cbtExams.passingGrade}::float`,
              shuffleQuestions: cbtExams.shuffleQuestions,
              shuffleOptions: cbtExams.shuffleOptions,
              resultVisibility: cbtExams.resultVisibility,
            })
            .from(cbtExams)
            .where(inArray(cbtExams.id, Array.from(effectiveExamIds)))
        : [];
    const packageExamById = new Map(packageExamRows.map((row) => [row.id, row] as const));

    for (const s of relevantSchedules) {
      const pData = participantBySchedule.get(s.scheduleId);
      const attempt = pData?.attempt;
      const effectiveExamId = resolveEffectiveExamId({
        attemptExamId: attempt?.examId,
        participantExamId: pData?.participant.examId,
        scheduleExamId: s.examId,
      });
      const schedulePackages = packagesBySchedule.get(s.scheduleId) || [];
      const effectivePackage = schedulePackages.find((pkg) => pkg.examId === effectiveExamId) ?? null;
      const effectivePackageExam = packageExamById.get(effectiveExamId);
      const examInfo = {
        examId: effectiveExamId,
        examLabel: effectivePackage?.label ?? (schedulePackages.length > 0 ? null : 'Utama'),
        examJudul: effectivePackageExam?.judul ?? s.examJudul,
        examKode: effectivePackageExam?.kodeUjian ?? s.examKode,
        durasiMenit: effectivePackage?.durasiMenit ?? effectivePackageExam?.durasiMenit ?? s.durasiMenit,
        passingGrade:
          effectivePackage?.passingGrade !== null && effectivePackage?.passingGrade !== undefined
            ? Number.parseFloat(effectivePackage.passingGrade)
            : (effectivePackageExam?.passingGrade ?? s.passingGrade),
        resultVisibility:
          effectivePackage?.resultVisibility ?? effectivePackageExam?.resultVisibility ?? s.resultVisibility,
      };

      const isWindowExpired = s.waktuSelesai ? now.getTime() > new Date(s.waktuSelesai).getTime() : false;
      const isFinished =
        attempt?.status === 'SUBMITTED' ||
        attempt?.status === 'GRADED' ||
        attempt?.status === 'DISQUALIFIED' ||
        s.statusSesi === 'SELESAI' ||
        s.statusSesi === 'DITUTUP' ||
        isWindowExpired;

      // Hitung visibilitas nilai
      let isScoreVisible = false;
      if (examInfo.resultVisibility === 'IMMEDIATE') {
        isScoreVisible = true;
      } else if (examInfo.resultVisibility === 'AFTER_SESSION_END') {
        isScoreVisible = s.statusSesi === 'SELESAI' || s.statusSesi === 'DITUTUP' || isWindowExpired;
      }

      const isAssignment = Boolean(s.proctorSettings?.isAssignmentMode || s.proctorSettings?.deadlineOnly);
      const canEnterExam = !isFinished && !isWindowExpired && (s.statusSesi === 'BERLANGSUNG' || isAssignment);
      const maxScore = examQuestionsMap.get(effectiveExamId) || 100;
      const rawFinal = attempt?.finalScore ? Number.parseFloat(attempt.finalScore) : null;
      const scaledScore =
        isScoreVisible && rawFinal !== null && maxScore > 0
          ? scaleRawScoreToNilaiMax(rawFinal, maxScore, s.nilaiMax)
          : null;

      const item = {
        scheduleId: s.scheduleId,
        namaSesi: s.namaSesi,
        ruangan: s.ruangan,
        waktuMulai: s.waktuMulai,
        waktuSelesai: s.waktuSelesai,
        // Token ruang ujian hanya dikirimkan jika mode penugasan tanpa pengawasan
        tokenRuang: isAssignment ? s.tokenRuang : undefined,
        isAssignmentMode: isAssignment,
        deadlineOnly: Boolean(s.proctorSettings?.deadlineOnly),
        statusSesi: s.statusSesi,
        examId: examInfo.examId,
        examLabel: examInfo.examLabel,
        examJudul: examInfo.examJudul,
        examKode: examInfo.examKode,
        durasiMenit: examInfo.durasiMenit,
        passingGrade: examInfo.passingGrade,
        contextType: s.contextType,
        attemptStatus: attempt ? attempt.status : 'NOT_STARTED',
        startedAt: attempt?.startedAt || null,
        submittedAt: attempt?.submittedAt || null,
        objectiveScore: isScoreVisible ? attempt?.objectiveScore || null : null,
        essayScore: isScoreVisible ? attempt?.essayScore || null : null,
        finalScore: isScoreVisible ? attempt?.finalScore || null : null,
        rawScore: isScoreVisible ? attempt?.finalScore || null : null,
        maxScore: isScoreVisible ? maxScore : null,
        scaledScore,
        isPassed: isScoreVisible ? attempt?.isPassed : null,
        isScoreVisible,
        canEnterExam,
        isWindowExpired,
      };

      if (isFinished) {
        history.push(item);
      } else {
        upcoming.push(item);
      }
    }

    return {
      studentInfo: {
        nama: mhs?.nama || user.email || 'Mahasiswa',
        nim: mhs?.nim || '-',
      },
      upcoming,
      history,
    };
  }

  /**
   * Mencari kandidat mahasiswa aktif untuk form pencarian peserta ujian CBT
   */
  static async searchStudentCandidates(searchQuery?: string) {
    const q = searchQuery?.trim();
    const queryBuilder = db
      .select({
        mahasiswaId: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        email: mahasiswa.email,
        angkatan: mahasiswa.angkatan,
        prodiNama: programStudi.nama,
        userId: users.id,
      })
      .from(mahasiswa)
      .leftJoin(programStudi, eq(mahasiswa.programStudiId, programStudi.id))
      .leftJoin(users, sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${mahasiswa.email}))`);

    if (q && q.length > 0) {
      const pattern = `%${q.toLowerCase()}%`;
      queryBuilder.where(
        or(
          sql`LOWER(${mahasiswa.nim}) LIKE ${pattern}`,
          sql`LOWER(${mahasiswa.nama}) LIKE ${pattern}`,
          sql`LOWER(${mahasiswa.email}) LIKE ${pattern}`,
        ),
      );
    }

    const rows = await queryBuilder.limit(20);
    return rows.map((r) => ({
      mahasiswaId: r.mahasiswaId,
      nim: r.nim,
      nama: r.nama,
      email: r.email,
      prodi: r.prodiNama || 'Program Studi',
      userId: r.userId || null,
    }));
  }

  /**
   * Mengambil data lengkap naskah ujian untuk keperluan cetak fisik (PBT Fallback)
   */
  static async getExamPrintablePackage(examId: number, user?: UserPayload) {
    const exam = await CbtProctorService.verifyExamAccess(examId, user);

    let mataKuliahNama = '';
    if (exam.mataKuliahId) {
      const [mk] = await db
        .select({ nama: mataKuliah.nama, kode: mataKuliah.kode })
        .from(mataKuliah)
        .where(eq(mataKuliah.id, exam.mataKuliahId))
        .limit(1);
      if (mk) mataKuliahNama = `${mk.kode} - ${mk.nama}`;
    }

    const examQuestionRows = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        urutan: cbtExamQuestions.urutan,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
        passageId: cbtQuestions.passageId,
        topicId: cbtQuestions.topicId,
      })
      .from(cbtExamQuestions)
      .leftJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
      .where(eq(cbtExamQuestions.examId, examId))
      .orderBy(cbtExamQuestions.urutan);

    const questionIds = examQuestionRows.map((r) => r.questionId);

    const questionsData =
      questionIds.length > 0
        ? await cbtDb
            .select({
              q: cbtQuestions,
              passage: cbtQuestionPassages,
              topic: cbtQuestionTopics,
            })
            .from(cbtQuestions)
            .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
            .leftJoin(cbtQuestionTopics, eq(cbtQuestions.topicId, cbtQuestionTopics.id))
            .where(inArray(cbtQuestions.id, questionIds))
        : [];

    const optionsData =
      questionIds.length > 0
        ? await cbtDb
            .select()
            .from(cbtQuestionOptions)
            .where(and(inArray(cbtQuestionOptions.questionId, questionIds), eq(cbtQuestionOptions.isActive, true)))
            .orderBy(cbtQuestionOptions.urutan)
        : [];

    const questionMap = new Map(questionsData.map((r) => [r.q.id, r]));
    const eqMetaMap = new Map(examQuestionRows.map((r) => [r.questionId, r]));
    const optionsByQ = new Map<number, typeof optionsData>();
    for (const opt of optionsData) {
      const list = optionsByQ.get(opt.questionId) || [];
      list.push(opt);
      optionsByQ.set(opt.questionId, list);
    }

    // Konsolidasikan urutan soal cetak berdasarkan kelompok/topik & wacana tanpa mengacak
    const orderedQuestionIds = buildGroupedQuestionOrder(examQuestionRows, false);

    let totalPoints = 0;
    const questions = [];

    for (let i = 0; i < orderedQuestionIds.length; i++) {
      const qId = orderedQuestionIds[i];
      const eqMeta = eqMetaMap.get(qId);
      const qRow = questionMap.get(qId);
      if (!eqMeta || !qRow) continue;

      const bobot = Number.parseFloat(eqMeta.bobot || qRow.q.bobotDefault) || 1.0;
      if (eqMeta.scoringMode !== 'VOID') {
        totalPoints += bobot;
      }

      const opts = optionsByQ.get(eqMeta.questionId) || [];

      questions.push({
        urutan: questions.length + 1,
        questionId: qRow.q.id,
        tipeSoal: qRow.q.tipeSoal,
        tingkatKesulitan: qRow.q.tingkatKesulitan,
        pertanyaanMarkdown: qRow.q.pertanyaanMarkdown,
        mediaUrl: qRow.q.mediaUrl,
        bobot,
        scoringMode: eqMeta.scoringMode,
        topicId: qRow.q.topicId ?? null,
        topicNama: qRow.topic?.namaTopik || null,
        passage: qRow.passage
          ? {
              id: qRow.passage.id,
              judul: qRow.passage.judul,
              kontenMarkdown: qRow.passage.kontenMarkdown,
              audioUrl: qRow.passage.audioUrl,
            }
          : null,
        kunciIsianSingkat: qRow.q.kunciIsianSingkat,
        pedomanPenskoranMarkdown: qRow.q.pedomanPenskoranMarkdown,
        options: opts.map((opt, optIdx) => ({
          id: opt.id,
          label: String.fromCharCode(65 + optIdx),
          teksMarkdown: opt.teksMarkdown,
          mediaUrl: opt.mediaUrl,
          isCorrect: opt.isCorrect,
          scoreWeight: Number.parseFloat(opt.scoreWeight) || 0,
        })),
      });
    }

    return {
      exam: {
        id: exam.id,
        kodeUjian: exam.kodeUjian,
        judul: exam.judul,
        deskripsi: exam.deskripsi,
        durasiMenit: exam.durasiMenit,
        passingGrade: Number.parseFloat(exam.passingGrade) || 60,
        contextType: exam.contextType,
        totalQuestions: questions.length,
        totalPoints: Number(totalPoints.toFixed(2)),
        mataKuliahNama: mataKuliahNama || null,
        ownerNamaSnapshot: exam.ownerNamaSnapshot || null,
      },
      questions,
    };
  }
}
