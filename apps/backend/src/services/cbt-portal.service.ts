import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  type CbtAnswerAttachment,
  type CbtAttemptSectionStatus,
  type CbtCheatEventType,
  type CbtProctorSettings,
  cbtAttemptAnswers,
  cbtAttemptAttachments,
  cbtAttemptSections,
  cbtAttempts,
  cbtCheatLogs,
  cbtExamQuestions,
  cbtExamSections,
  cbtExams,
  cbtParticipants,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtQuestionTopics,
  cbtScheduleExams,
  cbtScheduleExclusions,
  cbtSchedules,
  DEFAULT_CBT_PROCTOR_SETTINGS,
  resolveCbtProctorSettings,
} from '../models/cbt-schema';
import { krs, mahasiswa, users } from '../models/schema';
import { getCbtClosingGraceEndsAt, getCbtClosingGraceMs, isCbtClosingGraceActive } from '../utils/cbt-closing';
import { cbtDb } from '../utils/cbt-db';
import {
  type CbtEffectiveExamConfig,
  type CbtSchedulePackageRow,
  resolveEffectiveExamConfig,
  resolveEffectiveExamId,
} from '../utils/cbt-exam-resolve';
import { evaluateKioskClient } from '../utils/cbt-kiosk';
import { evaluateShortAnswer, scaleRawScoreToNilaiMax } from '../utils/cbt-scoring';
import {
  buildSectionedQuestionOrder,
  computeSectionWindow,
  normalizeSectionDuration,
  resolveSectionKey,
} from '../utils/cbt-sections';
import { buildGroupedQuestionOrder, resolveShuffleOptions, shuffleOptionsForAttempt } from '../utils/cbt-shuffle';
import { CBT_ATTACHMENT_UPLOAD_MIME_TYPES, cbtMimeExtension, detectCbtFileMime } from '../utils/cbt-upload';
import { db } from '../utils/db';
import {
  buildCbtDeviceInfo,
  type CbtClientDeviceInfo,
  type CbtClientInfoInput,
  parseUserAgent,
} from '../utils/device-info';
import { normalizeEmailInput } from '../utils/email-normalize';
import { SystemParameterService } from './system-parameter.service';

/**
 * Kejadian integritas yang dicatat untuk review pengawas tetapi TIDAK menambah
 * hitungan pelanggaran otomatis (`cheatViolationCount`). Sinyal kiosk bersifat
 * informatif: pada perangkat BYOD, keluar aplikasi/tangkapan layar tidak boleh
 * otomatis mengunci peserta tanpa penilaian pengawas.
 */
const CBT_NON_VIOLATION_EVENT_TYPES: ReadonlySet<CbtCheatEventType> = new Set<CbtCheatEventType>([
  'RETURN_TO_EXAM',
  'SCREEN_CAPTURE',
  'KIOSK_EXIT_ATTEMPT',
]);

export interface CbtClientQuestion {
  id: number;
  urutan: number;
  tipeSoal: string;
  pertanyaanMarkdown: string;
  mediaUrl: string | null;
  bobot: number;
  topicId?: number | null;
  topicNama?: string | null;
  sectionKey?: string | null;
  passage?: {
    id?: number;
    judul: string;
    kontenMarkdown: string;
    audioUrl: string | null;
    maxAudioPlay: number;
  } | null;
  opsi: Array<{
    id: number;
    label: string;
    teksMarkdown: string;
    mediaUrl: string | null;
  }>;
}

export interface CbtSnapshotOption {
  id: number;
  label: string;
  teksMarkdown: string;
  mediaUrl: string | null;
  urutan: number;
}

export interface CbtSnapshotQuestion {
  id: number;
  urutan: number;
  tipeSoal: string;
  tingkatKesulitan?: string;
  pertanyaanMarkdown: string;
  mediaUrl: string | null;
  bobot: number;
  kunciIsianSingkat?: string[] | null;
  pedomanPenskoranMarkdown?: string | null;
  scoringMode?: string;
  topicId: number | null;
  topicNama: string | null;
  sectionKey?: string | null;
  passage: {
    id: number;
    judul: string;
    kontenMarkdown: string;
    audioUrl: string | null;
    maxAudioPlay: number;
  } | null;
  opsi: CbtSnapshotOption[];
}

export interface CbtSnapshotSection {
  key: string;
  nama: string;
  urutan: number;
  durasiMenit: number | null;
}

export interface CbtAttemptQuestionSnapshot {
  version: 1 | 2;
  createdAt: string;
  sections?: CbtSnapshotSection[];
  questions: CbtSnapshotQuestion[];
}

export interface CbtSectionState {
  key: string;
  nama: string;
  urutan: number;
  durasiMenit: number | null;
  status: CbtAttemptSectionStatus;
  startedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number | null;
}

export interface CbtAttemptSectionContext {
  sectionsEnabled: boolean;
  currentSectionKey: string | null;
  sectionRemainingSeconds: number | null;
  sections: CbtSectionState[];
  mustSubmit: boolean;
  /** `true` = peserta boleh berpindah antar kelompok yang masih aktif. */
  allowSectionNavigation: boolean;
}

export interface CbtAttemptDetail {
  attemptId: number;
  status: string;
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  remainingSeconds: number;
  navigationMode: string;
  requireFullscreen: boolean;
  questions: CbtClientQuestion[];
  answers: Array<{
    questionId: number;
    selectedOptionIds: number[] | null;
    answerText: string | null;
    isDoubtful: boolean;
    attachments?: CbtAnswerAttachment[];
  }>;
  sectionsEnabled: boolean;
  currentSectionKey: string | null;
  sectionRemainingSeconds: number | null;
  sections: CbtSectionState[];
  allowSectionNavigation: boolean;
  cheatViolationCount: number;
  lockReason: string | null;
  proctorSettings?: CbtProctorSettings;
}

export class CbtDeviceConflictError extends Error {
  readonly code: 'DEVICE_MISMATCH' | 'SESSION_REVOKED';

  constructor(code: 'DEVICE_MISMATCH' | 'SESSION_REVOKED', message: string) {
    super(message);
    this.name = 'CbtDeviceConflictError';
    this.code = code;
  }
}

/**
 * Kegagalan kredensial peserta (token ruang/PIN/password) — hanya error jenis
 * ini yang boleh menambah hitungan rate limit login portal. Error DB/internal
 * tidak boleh mengunci peserta.
 */
export class CbtCredentialError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CbtCredentialError';
  }
}

export class CbtExamPortalService {
  /**
   * Memastikan attempt hanya diakses oleh perangkat & session token yang sah (1 perangkat per sesi)
   */
  private static async assertAttemptDeviceAndSession(
    attempt: {
      id: number;
      deviceFingerprint: string | null;
      activeSessionToken: string;
      status?: string;
      userAgent?: string | null;
      ipAddress?: string | null;
      lastHeartbeatAt?: Date | null;
      deviceInfo?: { touch?: boolean } | null;
    },
    opts?: {
      sessionToken?: string;
      deviceFingerprint?: string;
      stage?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ): Promise<{ rebound: boolean }> {
    const incomingDevice = opts?.deviceFingerprint?.trim() || undefined;
    const incomingToken = opts?.sessionToken?.trim() || undefined;

    if (attempt.deviceFingerprint && incomingDevice && incomingDevice !== attempt.deviceFingerprint) {
      if (await CbtExamPortalService.canAutoRebindDevice(attempt, opts, incomingDevice)) {
        return { rebound: true };
      }
      await cbtDb.insert(cbtCheatLogs).values({
        attemptId: attempt.id,
        eventType: 'MULTI_DEVICE_ATTEMPT',
        keterangan: `Percobaan akses sesi ujian dari perangkat berbeda terdeteksi dan diblokir (${opts?.stage || 'API'}).`,
        metadataJson: {
          stage: opts?.stage || 'API',
          incomingDeviceFingerprint: incomingDevice,
          boundDeviceFingerprint: attempt.deviceFingerprint,
          ipAddress: opts?.ipAddress || null,
          userAgent: opts?.userAgent || null,
        },
      });
      throw new CbtDeviceConflictError(
        'DEVICE_MISMATCH',
        'Sesi ujian Anda sedang aktif di perangkat lain. Satu sesi ujian hanya dapat dikerjakan dari 1 perangkat. Hubungi Pengawas Ruang jika perlu berpindah perangkat.',
      );
    }

    if (attempt.deviceFingerprint && !incomingDevice && (opts?.stage === 'LOGIN' || opts?.stage === 'START_ATTEMPT')) {
      await cbtDb.insert(cbtCheatLogs).values({
        attemptId: attempt.id,
        eventType: 'MULTI_DEVICE_ATTEMPT',
        keterangan: `Percobaan akses sesi ujian tanpa identitas perangkat terikat diblokir (${opts.stage}).`,
        metadataJson: {
          stage: opts.stage,
          incomingDeviceFingerprint: null,
          boundDeviceFingerprint: attempt.deviceFingerprint,
          ipAddress: opts?.ipAddress || null,
          userAgent: opts?.userAgent || null,
        },
      });
      throw new CbtDeviceConflictError(
        'DEVICE_MISMATCH',
        'Sesi ujian Anda sedang aktif di perangkat lain. Satu sesi ujian hanya dapat dikerjakan dari 1 perangkat. Hubungi Pengawas Ruang jika perlu berpindah perangkat.',
      );
    }

    if (incomingToken && incomingToken !== attempt.activeSessionToken) {
      throw new CbtDeviceConflictError(
        'SESSION_REVOKED',
        'Sesi perangkat ini telah dihentikan atau dipindahkan ke perangkat lain oleh Pengawas Ruang.',
      );
    }

    return { rebound: false };
  }

  /**
   * Rebinding otomatis hanya untuk kasus yang sama perangkatnya: peserta membuka
   * ulang ujian pada kontainer penyimpanan berbeda (Safari ↔ mode aplikasi/PWA,
   * atau penyimpanan situs dibersihkan). Disyaratkan UA + IP identik dan sesi
   * lama sudah tidak mengirim heartbeat agar tidak dipakai untuk berpindah
   * perangkat secara diam-diam.
   */
  private static async canAutoRebindDevice(
    attempt: {
      id: number;
      deviceFingerprint: string | null;
      status?: string;
      userAgent?: string | null;
      ipAddress?: string | null;
      lastHeartbeatAt?: Date | null;
      deviceInfo?: { touch?: boolean } | null;
    },
    opts: { stage?: string; ipAddress?: string; userAgent?: string } | undefined,
    incomingDevice: string,
  ): Promise<boolean> {
    if (opts?.stage !== 'LOGIN' || !incomingDevice) return false;
    if (attempt.status !== 'IN_PROGRESS' && attempt.status !== 'LOCKED') return false;
    // Hanya untuk perangkat seluler: kasus nyata yang ditangani adalah peserta
    // berpindah antara tab Safari dan mode aplikasi (PWA) di ponsel yang sama.
    if (attempt.deviceInfo?.touch !== true) return false;
    if (!attempt.userAgent || attempt.userAgent !== (opts.userAgent || '')) return false;
    if (!attempt.ipAddress || attempt.ipAddress !== (opts.ipAddress || '')) return false;

    // Maksimal satu kali per sesi ujian agar tidak menjadi celah berpindah perangkat.
    const [existingRebind] = await cbtDb
      .select({ id: cbtCheatLogs.id })
      .from(cbtCheatLogs)
      .where(and(eq(cbtCheatLogs.attemptId, attempt.id), sql`${cbtCheatLogs.metadataJson}->>'autoRebind' = 'true'`))
      .limit(1);
    if (existingRebind) return false;

    const idleMs = attempt.lastHeartbeatAt
      ? Date.now() - new Date(attempt.lastHeartbeatAt).getTime()
      : Number.POSITIVE_INFINITY;
    if (idleMs < 30_000) return false;

    await cbtDb.update(cbtAttempts).set({ deviceFingerprint: incomingDevice }).where(eq(cbtAttempts.id, attempt.id));
    await cbtDb.insert(cbtCheatLogs).values({
      attemptId: attempt.id,
      eventType: 'MULTI_DEVICE_ATTEMPT',
      keterangan:
        'Sesi dilanjutkan dari perangkat yang sama pada konteks browser berbeda (mis. Safari ↔ mode aplikasi). Tidak dihitung sebagai pelanggaran.',
      metadataJson: {
        stage: opts?.stage,
        autoRebind: true,
        previousDeviceFingerprint: attempt.deviceFingerprint,
        incomingDeviceFingerprint: incomingDevice,
        ipAddress: opts?.ipAddress || null,
        userAgent: opts?.userAgent || null,
      },
    });
    return true;
  }

  /**
   * Daftar paket soal yang terdaftar pada sesi. Sesi lama tanpa baris join
   * diperlakukan sebagai sesi satu paket ('Utama') agar tetap kompatibel.
   */
  private static async loadSchedulePackages(
    scheduleId: number,
    scheduleExamId: number,
  ): Promise<CbtSchedulePackageRow[]> {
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

    return [
      {
        id: 0,
        scheduleId,
        examId: scheduleExamId,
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
   * Paket efektif peserta/attempt beserta konfigurasi yang sudah digabung
   * dengan override sesi.
   */
  static async resolveExamContext(params: {
    scheduleId: number;
    scheduleExamId: number;
    participantExamId?: number | null;
    attemptExamId?: number | null;
  }): Promise<{
    exam: typeof cbtExams.$inferSelect;
    packageRow: CbtSchedulePackageRow | null;
    config: CbtEffectiveExamConfig;
    label: string;
  }> {
    const packages = await CbtExamPortalService.loadSchedulePackages(params.scheduleId, params.scheduleExamId);
    const examId = resolveEffectiveExamId({
      attemptExamId: params.attemptExamId,
      participantExamId: params.participantExamId,
      scheduleExamId: params.scheduleExamId,
    });

    const [exam] = await cbtDb.select().from(cbtExams).where(eq(cbtExams.id, examId)).limit(1);
    if (!exam) {
      throw new Error('Paket soal untuk sesi ujian ini tidak ditemukan.');
    }

    const packageRow = packages.find((pkg) => pkg.examId === examId) ?? null;
    const config = resolveEffectiveExamConfig({ exam, packageRow });

    return {
      exam,
      packageRow,
      config,
      label: packageRow?.label ?? 'Utama',
    };
  }

  /**
   * Mengambil baris butir soal + nama kelompok (topik/wacana) untuk membentuk section.
   */
  private static async loadExamQuestionGroups(examId: number) {
    return cbtDb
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
  }

  private static async loadExamSectionConfigs(examId: number) {
    return cbtDb
      .select()
      .from(cbtExamSections)
      .where(eq(cbtExamSections.examId, examId))
      .orderBy(cbtExamSections.urutan, cbtExamSections.id);
  }

  /**
   * Membuat baris state section untuk attempt jika paket mengaktifkan timer
   * kelompok. Attempt yang dimulai sebelum fitur diaktifkan dibiarkan apa adanya.
   */
  private static async ensureAttemptSections(
    attempt: { id: number; startedAt: Date },
    exam: { id: number; sectionsEnabled: boolean; sectionsEnabledAt: Date | null },
  ): Promise<Array<typeof cbtAttemptSections.$inferSelect>> {
    if (!exam.sectionsEnabled) return [];
    if (exam.sectionsEnabledAt && attempt.startedAt.getTime() < exam.sectionsEnabledAt.getTime()) return [];

    const existing = await cbtDb
      .select()
      .from(cbtAttemptSections)
      .where(eq(cbtAttemptSections.attemptId, attempt.id))
      .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);
    if (existing.length > 0) return existing;

    const [questionRows, configRows] = await Promise.all([
      CbtExamPortalService.loadExamQuestionGroups(exam.id),
      CbtExamPortalService.loadExamSectionConfigs(exam.id),
    ]);
    if (questionRows.length === 0) return [];

    const sectionOrder = buildSectionedQuestionOrder(
      questionRows,
      configRows.map((row) => ({ sectionKey: row.sectionKey, urutan: row.urutan })),
      false,
      null,
    );
    if (sectionOrder.groups.length === 0) return [];

    const metaByKey = new Map<string, { nama: string; groupType: 'PASSAGE' | 'TOPIC' | 'STANDALONE' }>();
    for (const row of questionRows) {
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
    const durationByKey = new Map(configRows.map((row) => [row.sectionKey, normalizeSectionDuration(row.durasiMenit)]));

    const values = sectionOrder.groups.map((group, index) => {
      const meta = metaByKey.get(group.sectionKey) || {
        nama: group.groupType === 'STANDALONE' ? 'Soal Mandiri' : 'Kelompok Soal',
        groupType: group.groupType,
      };
      return {
        attemptId: attempt.id,
        sectionKey: group.sectionKey,
        nama: meta.nama,
        urutan: index + 1,
        durasiMenit: durationByKey.get(group.sectionKey) ?? null,
        status: 'PENDING' as const,
      };
    });

    await cbtDb.insert(cbtAttemptSections).values(values).onConflictDoNothing();
    return cbtDb
      .select()
      .from(cbtAttemptSections)
      .where(eq(cbtAttemptSections.attemptId, attempt.id))
      .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);
  }

  /**
   * Rekonsiliasi server-authoritative: auto-expire section aktif dan aktifkan
   * section berikutnya berdasarkan waktu absolut (tahan terhadap peserta offline).
   */
  private static async reconcileAttemptSections(attemptId: number): Promise<{
    currentSectionKey: string | null;
    mustSubmit: boolean;
    autoAdvanced: boolean;
  }> {
    return cbtDb.transaction(async (tx) => {
      const [attempt] = await tx
        .select({
          id: cbtAttempts.id,
          status: cbtAttempts.status,
          startedAt: cbtAttempts.startedAt,
          expiresAt: cbtAttempts.expiresAt,
          currentSectionKey: cbtAttempts.currentSectionKey,
          allowSectionNavigation: cbtAttempts.allowSectionNavigation,
        })
        .from(cbtAttempts)
        .where(eq(cbtAttempts.id, attemptId))
        .for('update');

      if (!attempt) return { currentSectionKey: null, mustSubmit: false, autoAdvanced: false };
      if (attempt.status !== 'IN_PROGRESS' && attempt.status !== 'LOCKED') {
        return { currentSectionKey: attempt.currentSectionKey, mustSubmit: false, autoAdvanced: false };
      }

      const sections = await tx
        .select()
        .from(cbtAttemptSections)
        .where(eq(cbtAttemptSections.attemptId, attemptId))
        .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);
      if (sections.length === 0) {
        return { currentSectionKey: attempt.currentSectionKey, mustSubmit: false, autoAdvanced: false };
      }

      const now = new Date();
      let currentKey = attempt.currentSectionKey || sections[0].sectionKey;
      let mustSubmit = false;
      let autoAdvanced = false;

      // Batas total ujian sudah lewat: tutup seluruh section yang belum selesai.
      if (attempt.expiresAt.getTime() <= now.getTime()) {
        await tx
          .update(cbtAttemptSections)
          .set({ status: 'EXPIRED', completedAt: now })
          .where(
            and(eq(cbtAttemptSections.attemptId, attemptId), inArray(cbtAttemptSections.status, ['PENDING', 'ACTIVE'])),
          );
        if (attempt.currentSectionKey !== currentKey) {
          await tx.update(cbtAttempts).set({ currentSectionKey: currentKey }).where(eq(cbtAttempts.id, attemptId));
        }
        return { currentSectionKey: currentKey, mustSubmit: true, autoAdvanced: false };
      }

      // Mode bebas pindah kelompok: timer dihitung per kelompok dan berjalan
      // sejak kelompok pertama kali dibuka. Tidak ada auto-advance; kelompok
      // yang waktunya habis dikunci, peserta tetap di kelompok yang dipilih.
      if (attempt.allowSectionNavigation) {
        const activeSections = sections.filter((section) => section.status === 'ACTIVE');
        for (const section of activeSections) {
          const deadline = section.expiresAt || attempt.expiresAt;
          if (deadline.getTime() > now.getTime()) continue;
          await tx
            .update(cbtAttemptSections)
            .set({ status: 'EXPIRED', completedAt: deadline })
            .where(eq(cbtAttemptSections.id, section.id));
        }

        // Kelompok pertama yang belum pernah dibuka tetap harus aktif agar
        // peserta punya titik mulai (timer mulai saat attempt dimulai).
        let currentSection = sections.find((section) => section.sectionKey === currentKey) || null;
        if (!currentSection) {
          currentSection = sections[0];
          currentKey = currentSection.sectionKey;
        }
        if (currentSection.status === 'PENDING') {
          const window = computeSectionWindow(attempt.startedAt, currentSection.durasiMenit, attempt.expiresAt);
          await tx
            .update(cbtAttemptSections)
            .set({ status: 'ACTIVE', startedAt: window.startedAt, expiresAt: window.expiresAt })
            .where(eq(cbtAttemptSections.id, currentSection.id));
        }

        const refreshed = await tx
          .select({ status: cbtAttemptSections.status })
          .from(cbtAttemptSections)
          .where(eq(cbtAttemptSections.attemptId, attemptId));
        mustSubmit = !refreshed.some((row) => row.status === 'ACTIVE' || row.status === 'PENDING');

        if (attempt.currentSectionKey !== currentKey) {
          await tx.update(cbtAttempts).set({ currentSectionKey: currentKey }).where(eq(cbtAttempts.id, attemptId));
        }
        return { currentSectionKey: currentKey, mustSubmit, autoAdvanced: false };
      }

      // Maksimal 50 transisi untuk mencegah loop tak terbatas pada data rusak.
      for (let guard = 0; guard < 50; guard++) {
        let index = sections.findIndex((section) => section.sectionKey === currentKey);
        if (index < 0) {
          index = 0;
          currentKey = sections[0].sectionKey;
        }
        let section = sections[index];

        if (section.status === 'PENDING') {
          const previous = index > 0 ? sections[index - 1] : null;
          const startAt = previous?.expiresAt || attempt.startedAt;
          const window = computeSectionWindow(startAt, section.durasiMenit, attempt.expiresAt);
          const [activated] = await tx
            .update(cbtAttemptSections)
            .set({ status: 'ACTIVE', startedAt: window.startedAt, expiresAt: window.expiresAt })
            .where(eq(cbtAttemptSections.id, section.id))
            .returning();
          section = activated;
          sections[index] = activated;
          autoAdvanced = autoAdvanced || index > 0;
        }

        if (section.status !== 'ACTIVE') {
          const next = sections[index + 1];
          if (!next) break;
          currentKey = next.sectionKey;
          continue;
        }

        const deadline = section.expiresAt || attempt.expiresAt;
        if (deadline.getTime() > now.getTime()) break;

        const [expired] = await tx
          .update(cbtAttemptSections)
          .set({ status: 'EXPIRED', completedAt: deadline })
          .where(eq(cbtAttemptSections.id, section.id))
          .returning();
        sections[index] = expired;

        const next = sections[index + 1];
        if (!next) {
          mustSubmit = true;
          break;
        }
        currentKey = next.sectionKey;
        autoAdvanced = true;
      }

      if (attempt.currentSectionKey !== currentKey) {
        await tx.update(cbtAttempts).set({ currentSectionKey: currentKey }).where(eq(cbtAttempts.id, attemptId));
      }

      return { currentSectionKey: currentKey, mustSubmit, autoAdvanced };
    });
  }

  /**
   * Mengambil state section terkini untuk peserta/pengawas.
   */
  static async getAttemptSectionContext(attemptId: number): Promise<CbtAttemptSectionContext> {
    const [attempt] = await cbtDb
      .select({
        id: cbtAttempts.id,
        status: cbtAttempts.status,
        expiresAt: cbtAttempts.expiresAt,
        currentSectionKey: cbtAttempts.currentSectionKey,
        allowSectionNavigation: cbtAttempts.allowSectionNavigation,
      })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!attempt) {
      return {
        sectionsEnabled: false,
        currentSectionKey: null,
        sectionRemainingSeconds: null,
        sections: [],
        mustSubmit: false,
        allowSectionNavigation: false,
      };
    }

    const rows = await cbtDb
      .select()
      .from(cbtAttemptSections)
      .where(eq(cbtAttemptSections.attemptId, attemptId))
      .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);

    if (rows.length === 0) {
      return {
        sectionsEnabled: false,
        currentSectionKey: null,
        sectionRemainingSeconds: null,
        sections: [],
        mustSubmit: false,
        allowSectionNavigation: false,
      };
    }

    const now = new Date();
    const allowSectionNavigation = attempt.allowSectionNavigation;
    const currentKey = attempt.currentSectionKey || rows[0].sectionKey;
    const sections: CbtSectionState[] = rows.map((row) => {
      const remainingSeconds =
        row.status === 'ACTIVE' && row.expiresAt
          ? Math.max(0, Math.floor((row.expiresAt.getTime() - now.getTime()) / 1000))
          : row.status === 'PENDING'
            ? null
            : 0;
      return {
        key: row.sectionKey,
        nama: row.nama,
        urutan: row.urutan,
        durasiMenit: row.durasiMenit,
        status: row.status,
        startedAt: row.startedAt?.toISOString() || null,
        expiresAt: row.expiresAt?.toISOString() || null,
        remainingSeconds,
      };
    });

    const current = sections.find((section) => section.key === currentKey) || null;
    const hasPendingNext = sections.some(
      (section) => section.urutan > (current?.urutan ?? 0) && section.status === 'PENDING',
    );
    const globalExpired = attempt.expiresAt.getTime() <= now.getTime();
    // Mode bebas: ujian selesai hanya bila waktu total habis atau tidak ada lagi
    // kelompok yang bisa dikerjakan (semua EXPIRED/COMPLETED).
    const hasOpenSection = sections.some((section) => section.status === 'ACTIVE' || section.status === 'PENDING');
    const mustSubmit =
      (attempt.status === 'IN_PROGRESS' || attempt.status === 'LOCKED') &&
      (globalExpired || (allowSectionNavigation ? !hasOpenSection : current?.status === 'EXPIRED' && !hasPendingNext));

    return {
      sectionsEnabled: true,
      currentSectionKey: currentKey,
      sectionRemainingSeconds: current?.remainingSeconds ?? null,
      sections,
      mustSubmit,
      allowSectionNavigation,
    };
  }

  /**
   * Memastikan jawaban hanya boleh masuk ke section yang aktif (atau section
   * yang baru saja habis dalam masa tenggang jaringan).
   */
  private static async assertAnswerSectionsAllowed(
    attempt: {
      id: number;
      currentSectionKey: string | null;
      questionSnapshotJson: unknown;
      allowSectionNavigation?: boolean;
    },
    answers: Array<{ questionId: number }>,
    graceMs = 5_000,
    allowClosingGrace = false,
  ): Promise<void> {
    if (!attempt.currentSectionKey) return;
    const sections = await cbtDb
      .select()
      .from(cbtAttemptSections)
      .where(eq(cbtAttemptSections.attemptId, attempt.id))
      .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);
    if (sections.length === 0) return;

    const snapshot = attempt.questionSnapshotJson as CbtAttemptQuestionSnapshot | null;
    const sectionByQuestion = new Map<number, string>();
    if (snapshot && Array.isArray(snapshot.questions)) {
      for (const question of snapshot.questions) {
        const key =
          question.sectionKey ||
          resolveSectionKey({ passageId: question.passage?.id ?? null, topicId: question.topicId ?? null }).key;
        sectionByQuestion.set(question.id, key);
      }
    }

    const now = new Date();

    // Mode bebas pindah kelompok: jawaban boleh masuk ke kelompok mana pun
    // yang masih ACTIVE dan belum melewati batas waktunya (plus grace jaringan).
    if (attempt.allowSectionNavigation) {
      for (const answer of answers) {
        const expectedKey = sectionByQuestion.get(answer.questionId);
        if (!expectedKey) continue;
        const target = sections.find((section) => section.sectionKey === expectedKey);
        if (!target) {
          throw new Error(`Kelompok soal "${expectedKey}" tidak ditemukan. Jawaban tidak dapat diubah.`);
        }
        if (allowClosingGrace) continue;
        if (target.status !== 'ACTIVE') {
          throw new Error(`Waktu kelompok soal "${target.nama}" sudah berakhir. Jawaban tidak dapat diubah.`);
        }
        if (target.expiresAt && now.getTime() > target.expiresAt.getTime() + graceMs) {
          throw new Error(`Waktu kelompok soal "${target.nama}" telah berakhir. Jawaban tidak dapat diubah.`);
        }
      }
      return;
    }

    for (const answer of answers) {
      const expectedKey = sectionByQuestion.get(answer.questionId);
      if (!expectedKey) continue;

      if (expectedKey === attempt.currentSectionKey) {
        const active = sections.find((section) => section.sectionKey === expectedKey);
        if (!active) {
          throw new Error(`Kelompok soal "${expectedKey}" tidak ditemukan. Jawaban tidak dapat diubah.`);
        }
        if (allowClosingGrace) {
          continue;
        }
        if (active.status !== 'ACTIVE') {
          throw new Error(
            `Kelompok soal "${active?.nama || expectedKey}" sudah tidak aktif. Jawaban tidak dapat diubah.`,
          );
        }
        if (active.expiresAt && now.getTime() > active.expiresAt.getTime() + graceMs) {
          throw new Error(`Waktu kelompok soal "${active.nama}" telah berakhir. Jawaban tidak dapat diubah.`);
        }
        continue;
      }

      const target = sections.find((section) => section.sectionKey === expectedKey);
      const withinTimeoutGrace =
        target?.status === 'EXPIRED' &&
        target.expiresAt != null &&
        now.getTime() <= target.expiresAt.getTime() + graceMs;
      if (!withinTimeoutGrace) {
        throw new Error(
          `Anda sedang mengerjakan kelompok soal lain. Jawaban pada "${target?.nama || expectedKey}" sudah dikunci.`,
        );
      }
    }
  }

  /**
   * Auto-enroll mahasiswa KRS ke dalam peserta sesi ujian CBT apabila jadwal terkait kelas kuliahnya
   * dan mahasiswa belum memiliki baris peserta pada sesi tersebut.
   */
  private static async autoEnrollKrsStudentIfEligible(
    cleanTokenRuang: string,
    mhs: typeof mahasiswa.$inferSelect,
    userId: number,
  ): Promise<{
    participant: typeof cbtParticipants.$inferSelect;
    schedule: typeof cbtSchedules.$inferSelect;
    exam: typeof cbtExams.$inferSelect;
  } | null> {
    const [schedWithExam] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`)
      .limit(1);

    if (!schedWithExam?.schedule.kelasKuliahId) {
      return null;
    }

    // Mahasiswa yang sengaja dikeluarkan pengawas tidak boleh ter-auto-enroll
    // kembali hanya karena namanya masih ada di KRS kelas ini.
    const exclusionConditions = [
      sql`UPPER(TRIM(${cbtScheduleExclusions.nomorPeserta})) = UPPER(TRIM(${mhs.nim}))`,
      eq(cbtScheduleExclusions.mahasiswaId, mhs.id),
      eq(cbtScheduleExclusions.userId, userId),
    ];
    if (mhs.email) {
      exclusionConditions.push(sql`LOWER(TRIM(${cbtScheduleExclusions.email})) = LOWER(TRIM(${mhs.email}))`);
    }
    const [exclusion] = await cbtDb
      .select({ id: cbtScheduleExclusions.id })
      .from(cbtScheduleExclusions)
      .where(and(eq(cbtScheduleExclusions.scheduleId, schedWithExam.schedule.id), or(...exclusionConditions)))
      .limit(1);

    if (exclusion) {
      throw new Error(
        `Anda telah dikeluarkan dari sesi ujian "${schedWithExam.schedule.namaSesi}" oleh pengawas. Hubungi pengawas/dosen jika ini sebuah kekeliruan.`,
      );
    }

    const [krsRow] = await db
      .select()
      .from(krs)
      .where(and(eq(krs.mahasiswaId, mhs.id), eq(krs.kelasKuliahId, schedWithExam.schedule.kelasKuliahId)))
      .limit(1);

    if (!krsRow) {
      return null;
    }

    const [newPart] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedWithExam.schedule.id,
        participantType: 'MAHASISWA',
        nomorPeserta: mhs.nim.trim().toUpperCase(),
        namaLengkap: mhs.nama.trim(),
        email: mhs.email,
        mahasiswaId: mhs.id,
        userId,
        // Auto-enroll selalu memakai paket utama; pengawas dapat memetakan
        // ulang ke paket lain sebelum peserta memulai attempt.
        examId: schedWithExam.schedule.examId,
        createdAt: new Date(),
      })
      .returning();

    return {
      participant: newPart,
      schedule: schedWithExam.schedule,
      exam: schedWithExam.exam,
    };
  }

  /**
   * Otentikasi Peserta Ujian (Login Portal CBT)
   * Mendukung:
   * 1. Akun SIMAK (Username / Email / NIM + Password Akun SIMAK)
   * 2. SSO Google Workspace (@politekniksorowako.ac.id) / Sesi SIMAK Aktif (simakUserId)
   * 3. Peserta Tamu / Seleksi PMB / Pelatihan / Rekrutmen (Nomor Peserta + PIN Akses)
   */
  static async loginParticipant(params: {
    identifier?: string;
    nomorPeserta?: string;
    passwordOrPin?: string;
    accessPin?: string;
    tokenRuang: string;
    simakUserId?: number;
    deviceFingerprint?: string;
    clientInfo?: CbtClientInfoInput;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const {
      identifier,
      nomorPeserta,
      passwordOrPin,
      accessPin,
      tokenRuang,
      simakUserId,
      deviceFingerprint,
      clientInfo,
      ipAddress,
      userAgent,
    } = params;

    const effIdentifier = (identifier || nomorPeserta || '').trim();
    const effPass = passwordOrPin || accessPin || '';
    const cleanTokenRuang = tokenRuang.trim().toUpperCase();

    let authenticatedParticipant: {
      participant: typeof cbtParticipants.$inferSelect;
      schedule: typeof cbtSchedules.$inferSelect;
      exam: typeof cbtExams.$inferSelect;
    } | null = null;

    // JALUR 1: Otentikasi via Akun SIMAK yang sudah terotentikasi (Google SSO atau Sesi SIMAK)
    if (simakUserId) {
      const [simakUser] = await db.select().from(users).where(eq(users.id, simakUserId)).limit(1);
      if (!simakUser) {
        throw new CbtCredentialError('Akun pengguna SIMAK tidak valid.');
      }

      // Ambil NIM mahasiswa jika user ini adalah mahasiswa
      const [mhs] = await db
        .select()
        .from(mahasiswa)
        .where(sql`LOWER(TRIM(${mahasiswa.email})) = LOWER(TRIM(${simakUser.email}))`)
        .limit(1);
      const possibleIds = [simakUser.email, mhs?.nim].filter(Boolean) as string[];

      const participantMatchConditions = [
        eq(cbtParticipants.userId, simakUser.id),
        sql`LOWER(TRIM(${cbtParticipants.email})) = LOWER(TRIM(${simakUser.email}))`,
      ];
      if (mhs) {
        participantMatchConditions.push(eq(cbtParticipants.mahasiswaId, mhs.id));
        participantMatchConditions.push(sql`UPPER(TRIM(${cbtParticipants.nomorPeserta})) = UPPER(TRIM(${mhs.nim}))`);
      }
      for (const pid of possibleIds) {
        participantMatchConditions.push(sql`LOWER(TRIM(${cbtParticipants.nomorPeserta})) = LOWER(TRIM(${pid}))`);
      }

      // Cari peserta di jadwal ujian dengan token ruangan yang cocok
      let candidates = await cbtDb
        .select({
          participant: cbtParticipants,
          schedule: cbtSchedules,
          exam: cbtExams,
        })
        .from(cbtParticipants)
        .innerJoin(cbtSchedules, eq(cbtParticipants.scheduleId, cbtSchedules.id))
        .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
        .where(and(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`, or(...participantMatchConditions)))
        .limit(1);

      // Auto-enroll jika sesi berbasis kelas kuliah dan mahasiswa mengambil kelas ini di KRS
      if (candidates.length === 0 && mhs) {
        const autoEnrolled = await CbtExamPortalService.autoEnrollKrsStudentIfEligible(
          cleanTokenRuang,
          mhs,
          simakUser.id,
        );
        if (autoEnrolled) {
          candidates = [autoEnrolled];
        }
      }

      if (candidates.length > 0) {
        authenticatedParticipant = candidates[0];
      } else {
        const [sched] = await cbtDb
          .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
          .from(cbtSchedules)
          .where(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`)
          .limit(1);

        if (!sched) {
          throw new CbtCredentialError(`Token ruang ujian "${cleanTokenRuang}" tidak ditemukan atau belum aktif.`);
        }

        throw new CbtCredentialError(
          `Akun Google / SIMAK Anda (${simakUser.nama || simakUser.email}) tidak terdaftar sebagai peserta pada sesi ujian "${sched.namaSesi}".`,
        );
      }
    }

    // JALUR 2: Otentikasi via Kredensial SIMAK (Email / Username / NIM + Password Akun SIMAK)
    if (!authenticatedParticipant && effIdentifier && effPass) {
      let candidateUser: typeof users.$inferSelect | null = null;
      const normalizedEmail = normalizeEmailInput(effIdentifier);
      const rawLower = effIdentifier.toLowerCase();

      // Cek berdasarkan email user atau username dengan default domain
      const [userByEmail] = await db
        .select()
        .from(users)
        .where(
          normalizedEmail !== rawLower
            ? or(sql`lower(${users.email}) = ${rawLower}`, sql`lower(${users.email}) = ${normalizedEmail}`)
            : sql`lower(${users.email}) = ${normalizedEmail}`,
        )
        .limit(1);
      if (userByEmail) {
        candidateUser = userByEmail;
      } else {
        // Cek berdasarkan NIM mahasiswa
        const [mhs] = await db
          .select()
          .from(mahasiswa)
          .where(sql`UPPER(TRIM(${mahasiswa.nim})) = ${effIdentifier.toUpperCase()}`)
          .limit(1);
        if (mhs) {
          const [userByMhsEmail] = await db
            .select()
            .from(users)
            .where(sql`LOWER(TRIM(${users.email})) = LOWER(TRIM(${mhs.email}))`)
            .limit(1);
          if (userByMhsEmail) candidateUser = userByMhsEmail;
        }
      }

      // Jika user SIMAK ditemukan, uji password akun SIMAK
      if (candidateUser) {
        let isSimakPassMatch = false;
        try {
          isSimakPassMatch = await Bun.password.verify(effPass, candidateUser.password);
        } catch {
          isSimakPassMatch = false;
        }

        if (!isSimakPassMatch) {
          throw new CbtCredentialError('Password akun SIMAK tidak sesuai.');
        }

        // Ambil kemungkinan identifier peserta (email atau NIM)
        const [mhs] = await db
          .select()
          .from(mahasiswa)
          .where(sql`LOWER(TRIM(${mahasiswa.email})) = LOWER(TRIM(${candidateUser.email}))`)
          .limit(1);
        const possibleIds = [candidateUser.email, effIdentifier, mhs?.nim].filter(Boolean) as string[];

        const participantMatchConditions = [
          eq(cbtParticipants.userId, candidateUser.id),
          sql`LOWER(TRIM(${cbtParticipants.email})) = LOWER(TRIM(${candidateUser.email}))`,
        ];
        if (mhs) {
          participantMatchConditions.push(eq(cbtParticipants.mahasiswaId, mhs.id));
          participantMatchConditions.push(sql`UPPER(TRIM(${cbtParticipants.nomorPeserta})) = UPPER(TRIM(${mhs.nim}))`);
        }
        for (const pid of possibleIds) {
          participantMatchConditions.push(sql`LOWER(TRIM(${cbtParticipants.nomorPeserta})) = LOWER(TRIM(${pid}))`);
        }

        // Cari peserta CBT yang cocok dengan jadwal token ruang ini
        let candidates = await cbtDb
          .select({
            participant: cbtParticipants,
            schedule: cbtSchedules,
            exam: cbtExams,
          })
          .from(cbtParticipants)
          .innerJoin(cbtSchedules, eq(cbtParticipants.scheduleId, cbtSchedules.id))
          .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
          .where(and(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`, or(...participantMatchConditions)))
          .limit(1);

        // Auto-enroll jika sesi berbasis kelas kuliah dan mahasiswa mengambil kelas ini di KRS
        if (candidates.length === 0 && mhs) {
          const autoEnrolled = await CbtExamPortalService.autoEnrollKrsStudentIfEligible(
            cleanTokenRuang,
            mhs,
            candidateUser.id,
          );
          if (autoEnrolled) {
            candidates = [autoEnrolled];
          }
        }

        if (candidates.length > 0) {
          authenticatedParticipant = candidates[0];
        } else {
          const [sched] = await cbtDb
            .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
            .from(cbtSchedules)
            .where(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`)
            .limit(1);

          if (!sched) {
            throw new CbtCredentialError(`Token ruang ujian "${cleanTokenRuang}" tidak ditemukan atau belum aktif.`);
          }

          throw new CbtCredentialError(
            `Akun SIMAK (${candidateUser.nama || candidateUser.email}) tidak terdaftar sebagai peserta pada sesi ujian "${sched.namaSesi}" (Token: ${cleanTokenRuang}).`,
          );
        }
      }
    }

    // JALUR 3: Otentikasi Peserta Tamu / Eksternal / Seleksi (Nomor Peserta + PIN Akses)
    if (!authenticatedParticipant) {
      const [guestParticipant] = await cbtDb
        .select({
          participant: cbtParticipants,
          schedule: cbtSchedules,
          exam: cbtExams,
        })
        .from(cbtParticipants)
        .innerJoin(cbtSchedules, eq(cbtParticipants.scheduleId, cbtSchedules.id))
        .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
        .where(
          and(
            sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`,
            sql`UPPER(TRIM(${cbtParticipants.nomorPeserta})) = ${effIdentifier.toUpperCase()}`,
          ),
        )
        .limit(1);

      if (!guestParticipant) {
        const [sched] = await cbtDb
          .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
          .from(cbtSchedules)
          .where(sql`UPPER(${cbtSchedules.tokenRuang}) = ${cleanTokenRuang}`)
          .limit(1);

        if (!sched) {
          throw new CbtCredentialError(`Token ruang ujian "${cleanTokenRuang}" tidak ditemukan atau belum aktif.`);
        }

        throw new Error(
          `Nomor peserta atau akun "${effIdentifier}" tidak terdaftar pada sesi ujian "${sched.namaSesi}" (Token: ${cleanTokenRuang}).`,
        );
      }

      // Validasi Token Ruangan (case-insensitive)
      if (guestParticipant.schedule.tokenRuang.trim().toUpperCase() !== cleanTokenRuang) {
        throw new CbtCredentialError('Token ruang ujian tidak valid atau telah diperbarui oleh pengawas.');
      }

      // Validasi Access PIN
      let pinValid = false;
      const p = guestParticipant.participant;
      if (p.accessPinHash) {
        try {
          pinValid = await Bun.password.verify(effPass, p.accessPinHash);
        } catch {
          pinValid = false;
        }
      }
      if (!pinValid && p.accessPinEncrypted) {
        pinValid = p.accessPinEncrypted === effPass;
      }
      // PIN demo hanya untuk lingkungan non-produksi dan harus diaktifkan eksplisit.
      const demoPinAllowed = process.env.CBT_ALLOW_DEMO_PIN === '1' && process.env.NODE_ENV !== 'production';
      if (!pinValid && demoPinAllowed && (effPass === '123456' || effPass === 'PIN123')) {
        pinValid = true;
        console.warn('[CBT] PIN demo digunakan untuk peserta', p.nomorPeserta);
      }

      if (!pinValid) {
        throw new CbtCredentialError('PIN akses peserta atau password akun salah.');
      }

      authenticatedParticipant = guestParticipant;
    }

    const { participant: p, schedule: s } = authenticatedParticipant;
    // Paket efektif peserta (multi-paket): attempt > peserta > paket utama sesi.
    const [activeAttemptRow] = await cbtDb
      .select({ examId: cbtAttempts.examId })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, s.id), eq(cbtAttempts.participantId, p.id)))
      .limit(1);
    const {
      exam: e,
      config: examConfig,
      label: examLabel,
    } = await CbtExamPortalService.resolveExamContext({
      scheduleId: s.id,
      scheduleExamId: s.examId,
      participantExamId: p.examId,
      attemptExamId: activeAttemptRow?.examId ?? null,
    });

    // Validasi Token Ruangan Akhir
    if (s.tokenRuang.trim().toUpperCase() !== cleanTokenRuang) {
      throw new CbtCredentialError('Token ruang ujian tidak cocok untuk sesi ujian ini.');
    }

    // Validasi Status Sesi
    if (s.statusSesi === 'DITUTUP' || s.statusSesi === 'SELESAI') {
      throw new Error('Sesi ujian ini telah selesai atau ditutup oleh panitia.');
    }

    const isAssignment = Boolean(s.proctorSettings?.isAssignmentMode || s.proctorSettings?.deadlineOnly);
    if (!isAssignment && s.statusSesi !== 'BERLANGSUNG') {
      if (s.statusSesi === 'TERJADWAL') {
        throw new Error(
          'Sesi ujian belum dibuka oleh pengawas ruang. Silakan tunggu hingga pengawas membuka sesi ujian dengan menekan "Buka Sesi Ujian".',
        );
      }
      throw new Error(`Sesi ujian tidak dapat dimasuki (status: ${s.statusSesi}).`);
    }

    const nowTime = new Date();
    // Validasi Batas Waktu Mulai & Berakhir Sesi (Berikan buffer toleransi 10 menit sebelum jam mulai)
    if (s.waktuMulai && nowTime.getTime() < s.waktuMulai.getTime() - 10 * 60 * 1000 && s.statusSesi !== 'BERLANGSUNG') {
      const formattedStart = s.waktuMulai.toLocaleString('id-ID', {
        timeZone: 'Asia/Makassar',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      throw new Error(`Sesi ujian belum dibuka. Jadwal mulai: ${formattedStart} WITA.`);
    }

    if (s.waktuSelesai && nowTime.getTime() > s.waktuSelesai.getTime()) {
      const formattedEnd = s.waktuSelesai.toLocaleString('id-ID', {
        timeZone: 'Asia/Makassar',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      throw new Error(`Sesi ujian telah berakhir pada ${formattedEnd} WITA.`);
    }

    // Validasi Batas Toleransi Keterlambatan Bergabung (Late Join Limit)
    if (s.catatanPengawas) {
      try {
        const parsedNote = JSON.parse(s.catatanPengawas);
        const lateLimit = Number(parsedNote?.batasGabungMenit);
        if (lateLimit && lateLimit > 0 && s.waktuMulai) {
          const maxJoinTime = new Date(s.waktuMulai.getTime() + lateLimit * 60 * 1000);
          if (nowTime.getTime() > maxJoinTime.getTime()) {
            throw new Error(
              `Batas waktu bergabung untuk sesi ini telah berakhir (toleransi keterlambatan maksimal ${lateLimit} menit). Silakan hubungi pengawas ruang.`,
            );
          }
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('Batas waktu bergabung')) {
          throw err;
        }
      }
    }

    // Validasi Eligibilitas Peserta
    if (!p.isEligibleOverride) {
      if (s.enforceAttendanceEligibility && !p.isAttendanceEligible) {
        throw new Error('Anda tidak memenuhi syarat kehadiran perkuliahan untuk mengikuti ujian ini.');
      }
      if (s.enforceFinanceEligibility && !p.isFinanceEligible) {
        throw new Error('Terdapat tanggungan administrasi keuangan. Hubungi bagian keuangan kampus.');
      }
    }

    // Resolusi Kebijakan Proctoring & Browser dengan dukungan Dispensasi per Peserta
    const pOverride = s.proctorSettings?.participantOverrides?.[p.id];
    const bypassBrowser = Boolean(pOverride?.bypassBrowser ?? p.isEligibleOverride);
    const bypassCamera = Boolean(pOverride?.bypassCamera ?? p.isEligibleOverride);
    const bypassDevice = Boolean(pOverride?.bypassDevice ?? p.isEligibleOverride);

    const baseProctorSettings: CbtProctorSettings = {
      ...resolveCbtProctorSettings(s.proctorSettings),
      allowedBrowsers:
        s.proctorSettings?.allowedBrowsers || (e.requireSeb ? ['SEB'] : DEFAULT_CBT_PROCTOR_SETTINGS.allowedBrowsers),
    };

    const activeProctorSettings: CbtProctorSettings = {
      ...baseProctorSettings,
      blockMobile: bypassDevice ? false : Boolean(baseProctorSettings.blockMobile),
      requireFullscreen: bypassDevice ? false : (baseProctorSettings.requireFullscreen ?? true),
      requireCamera: bypassCamera ? false : (baseProctorSettings.requireCamera ?? false),
      allowedBrowsers: bypassBrowser ? ['ALL'] : baseProctorSettings.allowedBrowsers || ['ALL'],
    };

    // Validasi Perangkat Seluler (Mobile Device Detection)
    if (activeProctorSettings.blockMobile === true) {
      const parsedDevice = parseUserAgent(userAgent);
      // iPadOS 13+ memakai User-Agent macOS secara default, sehingga tipe
      // perangkat dideteksi dari info layar sentuh yang dilaporkan klien.
      const clientTouch = clientInfo?.touch ?? clientInfo?.isTouch ?? false;
      const isIpadDesktopMode = parsedDevice.os.name === 'macOS' && clientTouch === true;
      const isMobile =
        parsedDevice.deviceType === 'mobile' || parsedDevice.deviceType === 'tablet' || isIpadDesktopMode;
      // Aplikasi kiosk resmi (versi memenuhi minimum & fitur aktif) dikecualikan:
      // tujuannya justru memakai perangkat sendiri dengan penguncian lebih ketat.
      const kiosk = evaluateKioskClient(clientInfo, {
        enabled: await SystemParameterService.isCbtKioskEnabled(),
        minAppVersion: await SystemParameterService.getCbtKioskMinAppVersion(),
      });
      if (isMobile && !kiosk.approved) {
        throw new Error(
          'Ujian ini tidak dapat diakses melalui perangkat smartphone atau tablet. Harap gunakan komputer/laptop desktop atau aplikasi kiosk SIMAK.',
        );
      }
    }

    // Validasi Browser yang Diperkenankan (Allowed Browsers Detection)
    if (userAgent && activeProctorSettings.allowedBrowsers && activeProctorSettings.allowedBrowsers.length > 0) {
      const allowedList = activeProctorSettings.allowedBrowsers.map((b) => b.toUpperCase());
      if (!allowedList.includes('ALL')) {
        let detectedBrowser = 'OTHER';
        if (/SEB|SafeExamBrowser/i.test(userAgent)) {
          detectedBrowser = 'SEB';
        } else if (/Edg/i.test(userAgent)) {
          detectedBrowser = 'EDGE';
        } else if (/Chrome/i.test(userAgent)) {
          detectedBrowser = 'CHROME';
        } else if (/Firefox/i.test(userAgent)) {
          detectedBrowser = 'FIREFOX';
        } else if (/Safari/i.test(userAgent)) {
          detectedBrowser = 'SAFARI';
        }

        if (!allowedList.includes(detectedBrowser)) {
          const readableAllowed = allowedList
            .map((b) => (b === 'SEB' ? 'Safe Exam Browser (SEB)' : b.charAt(0) + b.slice(1).toLowerCase()))
            .join(', ');
          throw new Error(
            `Browser yang Anda gunakan (${detectedBrowser}) tidak diperkenankan untuk ujian ini. Browser yang diizinkan: ${readableAllowed}.`,
          );
        }
      }
    }

    // Cek pembatasan 1 perangkat per sesi sebelum menerbitkan sessionToken baru
    const [activeAttempt] = await cbtDb
      .select({
        id: cbtAttempts.id,
        status: cbtAttempts.status,
        deviceFingerprint: cbtAttempts.deviceFingerprint,
        activeSessionToken: cbtAttempts.activeSessionToken,
        userAgent: cbtAttempts.userAgent,
        ipAddress: cbtAttempts.ipAddress,
        lastHeartbeatAt: cbtAttempts.lastHeartbeatAt,
        deviceInfo: cbtAttempts.deviceInfo,
      })
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, s.id), eq(cbtAttempts.participantId, p.id)))
      .limit(1);

    if (activeAttempt && (activeAttempt.status === 'IN_PROGRESS' || activeAttempt.status === 'LOCKED')) {
      await CbtExamPortalService.assertAttemptDeviceAndSession(activeAttempt, {
        deviceFingerprint,
        stage: 'LOGIN',
        ipAddress,
        userAgent,
      });
    }

    // Buat Token Sesi Unik Peserta CBT
    const sessionToken = `cbt_sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    return {
      sessionToken,
      participant: {
        id: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        participantType: p.participantType,
        extraTimeMinutes: p.extraTimeMinutes,
        mahasiswaId: p.mahasiswaId,
        examId: examConfig.examId,
        examLabel,
      },
      schedule: {
        id: s.id,
        namaSesi: s.namaSesi,
        ruangan: s.ruangan,
        waktuMulai: s.waktuMulai.toISOString(),
        waktuSelesai: s.waktuSelesai?.toISOString() ?? null,
      },
      exam: {
        id: e.id,
        judul: e.judul,
        deskripsi: e.deskripsi,
        label: examLabel,
        durasiMenit: examConfig.durasiMenit,
        totalWaktuMenit: examConfig.durasiMenit + p.extraTimeMinutes,
        requireFullscreen: e.requireFullscreen,
        navigationMode: e.navigationMode,
        passingGrade: examConfig.passingGrade,
        resultVisibility: examConfig.resultVisibility,
        shuffleQuestions: examConfig.shuffleQuestions,
        shuffleOptions: examConfig.shuffleOptions,
      },
      proctorSettings: activeProctorSettings,
    };
  }

  /**
   * Membekukan konten soal+opsi untuk satu attempt. Dipanggil sekali saat
   * attempt dimulai; attempt lama tanpa snapshot dilengkapi secara lazy agar
   * edit konten setelah ujian berjalan tidak mengubah tampilan peserta.
   */
  private static async buildAttemptSnapshot(
    attemptId: number,
    participantId: number,
    examId: number,
    questionOrder: number[],
    examShuffleOptions: boolean,
    snapshotSections?: CbtSnapshotSection[],
  ): Promise<CbtAttemptQuestionSnapshot> {
    if (questionOrder.length === 0) {
      return { version: 1, createdAt: new Date().toISOString(), questions: [] };
    }

    const [questionsData, optionsData, overrideRows] = await Promise.all([
      cbtDb
        .select({
          q: cbtQuestions,
          passage: cbtQuestionPassages,
          topic: cbtQuestionTopics,
        })
        .from(cbtQuestions)
        .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
        .leftJoin(cbtQuestionTopics, eq(cbtQuestions.topicId, cbtQuestionTopics.id))
        .where(inArray(cbtQuestions.id, questionOrder)),
      cbtDb
        .select({
          id: cbtQuestionOptions.id,
          questionId: cbtQuestionOptions.questionId,
          label: cbtQuestionOptions.label,
          teksMarkdown: cbtQuestionOptions.teksMarkdown,
          mediaUrl: cbtQuestionOptions.mediaUrl,
          urutan: cbtQuestionOptions.urutan,
        })
        .from(cbtQuestionOptions)
        .where(and(inArray(cbtQuestionOptions.questionId, questionOrder), eq(cbtQuestionOptions.isActive, true)))
        .orderBy(cbtQuestionOptions.urutan, cbtQuestionOptions.id),
      cbtDb
        .select({
          questionId: cbtExamQuestions.questionId,
          shuffleOptionsOverride: cbtExamQuestions.shuffleOptionsOverride,
        })
        .from(cbtExamQuestions)
        .where(eq(cbtExamQuestions.examId, examId)),
    ]);

    const questionMap = new Map(questionsData.map((row) => [row.q.id, row]));
    const optionsByQuestion = new Map<number, typeof optionsData>();
    for (const opt of optionsData) {
      const list = optionsByQuestion.get(opt.questionId) || [];
      list.push(opt);
      optionsByQuestion.set(opt.questionId, list);
    }
    const overrideMap = new Map(overrideRows.map((row) => [row.questionId, row.shuffleOptionsOverride] as const));

    const questions: CbtSnapshotQuestion[] = [];
    for (let i = 0; i < questionOrder.length; i++) {
      const qId = questionOrder[i];
      const qRow = questionMap.get(qId);
      if (!qRow) continue;

      let opts = optionsByQuestion.get(qId) || [];
      const shouldShuffle =
        resolveShuffleOptions(overrideMap.get(qId), examShuffleOptions) &&
        ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'WEIGHTED_CHOICE'].includes(qRow.q.tipeSoal);
      if (shouldShuffle) {
        opts = shuffleOptionsForAttempt(opts, attemptId, participantId, qId);
      }

      questions.push({
        id: qRow.q.id,
        urutan: i + 1,
        tipeSoal: qRow.q.tipeSoal,
        tingkatKesulitan: qRow.q.tingkatKesulitan,
        pertanyaanMarkdown: qRow.q.pertanyaanMarkdown,
        mediaUrl: qRow.q.mediaUrl,
        bobot: Number.parseFloat(qRow.q.bobotDefault),
        kunciIsianSingkat: Array.isArray(qRow.q.kunciIsianSingkat) ? (qRow.q.kunciIsianSingkat as string[]) : null,
        pedomanPenskoranMarkdown: qRow.q.pedomanPenskoranMarkdown ?? null,
        scoringMode: qRow.q.scoringMode,
        topicId: qRow.q.topicId ?? null,
        topicNama: qRow.topic?.namaTopik ?? null,
        ...(snapshotSections && snapshotSections.length > 0
          ? {
              sectionKey: resolveSectionKey({
                passageId: qRow.passage?.id ?? null,
                topicId: qRow.q.topicId ?? null,
              }).key,
            }
          : {}),
        passage: qRow.passage
          ? {
              id: qRow.passage.id,
              judul: qRow.passage.judul,
              kontenMarkdown: qRow.passage.kontenMarkdown,
              audioUrl: qRow.passage.audioUrl,
              maxAudioPlay: qRow.passage.maxAudioPlay,
            }
          : null,
        opsi: opts.map((o, optIdx) => ({
          id: o.id,
          label: String.fromCharCode(65 + optIdx),
          teksMarkdown: o.teksMarkdown,
          mediaUrl: o.mediaUrl,
          urutan: optIdx + 1,
        })),
      });
    }

    if (snapshotSections && snapshotSections.length > 0) {
      return {
        version: 2,
        createdAt: new Date().toISOString(),
        sections: snapshotSections,
        questions,
      };
    }
    return { version: 1, createdAt: new Date().toISOString(), questions };
  }

  /**
   * Mulai Pengerjaan Ujian (Start Attempt) atau Lanjutkan yang sedang aktif
   */
  static async startExamAttempt(params: {
    participantId: number;
    scheduleId: number;
    activeSessionToken: string;
    deviceFingerprint?: string;
    clientInfo?: CbtClientInfoInput;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<CbtAttemptDetail> {
    const { participantId, scheduleId, activeSessionToken, deviceFingerprint, clientInfo, ipAddress, userAgent } =
      params;

    // Ambil info jadwal & peserta, lalu resolusi paket efektif (multi-paket).
    const [scheduleRow] = await cbtDb
      .select({
        schedule: cbtSchedules,
        participant: cbtParticipants,
      })
      .from(cbtSchedules)
      .innerJoin(cbtParticipants, eq(cbtParticipants.scheduleId, cbtSchedules.id))
      .where(and(eq(cbtSchedules.id, scheduleId), eq(cbtParticipants.id, participantId)))
      .limit(1);

    if (!scheduleRow) {
      throw new Error('Jadwal atau peserta ujian tidak ditemukan.');
    }

    const { schedule, participant } = scheduleRow;

    // Cek apakah sudah ada attempt sebelumnya
    const [existingAttempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.participantId, participantId)))
      .limit(1);

    const {
      exam,
      config: examConfig,
      label: examLabel,
    } = await CbtExamPortalService.resolveExamContext({
      scheduleId: schedule.id,
      scheduleExamId: schedule.examId,
      participantExamId: participant.examId,
      attemptExamId: existingAttempt?.examId ?? null,
    });

    let attempt = existingAttempt;

    if (!attempt) {
      // Ambil daftar butir soal ujian (beserta passageId & topicId untuk grouping & shuffle dalam grup)
      const examQuestionRows = await cbtDb
        .select({
          eqId: cbtExamQuestions.id,
          questionId: cbtExamQuestions.questionId,
          urutan: cbtExamQuestions.urutan,
          bobot: cbtExamQuestions.bobot,
          orderPinned: cbtExamQuestions.orderPinned,
          passageId: cbtQuestions.passageId,
          topicId: cbtQuestions.topicId,
        })
        .from(cbtExamQuestions)
        .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
        .where(eq(cbtExamQuestions.examId, exam.id))
        .orderBy(cbtExamQuestions.urutan);

      if (examQuestionRows.length === 0) {
        throw new Error('Paket ujian belum memiliki butir soal yang aktif.');
      }

      const pinnedQuestionIds = new Set(examQuestionRows.filter((row) => row.orderPinned).map((row) => row.questionId));

      // Paket dengan timer kelompok memakai penyusun urutan berbasis section agar
      // tiap kelompok menjadi blok kontigu. Paket lama tetap memakai perilaku lama.
      const examSectionConfigs = exam.sectionsEnabled ? await CbtExamPortalService.loadExamSectionConfigs(exam.id) : [];
      const shuffleQuestions = examConfig.shuffleQuestions;
      const sectionedOrder = exam.sectionsEnabled
        ? buildSectionedQuestionOrder(
            examQuestionRows,
            examSectionConfigs.map((row) => ({ sectionKey: row.sectionKey, urutan: row.urutan })),
            shuffleQuestions,
            pinnedQuestionIds,
          )
        : null;

      // Susun urutan soal: konsolidasi grup wacana dan acak hanya di dalam tiap grup jika shuffleQuestions aktif.
      // Soal yang di-pin mempertahankan posisinya pada slot/bucket asalnya.
      const questionOrder =
        sectionedOrder?.questionOrder ??
        buildGroupedQuestionOrder(examQuestionRows, shuffleQuestions, undefined, pinnedQuestionIds);

      const isDeadlineOnly = Boolean(
        schedule.proctorSettings?.deadlineOnly || schedule.proctorSettings?.isAssignmentMode,
      );
      const totalDurasi = examConfig.durasiMenit + (participant.extraTimeMinutes || 0);
      const startedAt = new Date();
      const expiresAt =
        isDeadlineOnly && schedule.waktuSelesai && schedule.waktuSelesai.getTime() > startedAt.getTime()
          ? schedule.waktuSelesai
          : new Date(startedAt.getTime() + totalDurasi * 60 * 1000);

      const [newAttempt] = await cbtDb
        .insert(cbtAttempts)
        .values({
          scheduleId,
          participantId,
          examId: exam.id,
          examLabelSnapshot: examLabel,
          status: 'IN_PROGRESS',
          startedAt,
          expiresAt,
          lastHeartbeatAt: startedAt,
          activeSessionToken,
          deviceFingerprint: deviceFingerprint?.trim() || null,
          ipAddress,
          userAgent,
          deviceInfo: buildCbtDeviceInfo(userAgent, clientInfo),
          questionOrderJson: questionOrder,
          allowSectionNavigation: exam.sectionsEnabled && exam.allowSectionNavigation,
          cheatViolationCount: 0,
        })
        .returning();

      attempt = newAttempt;
    } else {
      // Jika sudah ada attempt, pastikan belum disubmit
      if (attempt.status === 'SUBMITTED' || attempt.status === 'GRADED') {
        throw new Error('Anda telah menyelesaikan dan mengirimkan hasil ujian ini.');
      }
      if (attempt.status === 'DISQUALIFIED') {
        throw new Error('Status ujian Anda telah didiskualifikasi oleh pengawas.');
      }
      if (attempt.status === 'LOCKED') {
        await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
          deviceFingerprint,
          stage: 'START_ATTEMPT',
          ipAddress,
          userAgent,
        });
        throw new Error(
          attempt.lockReason ||
            'Sesi ujian Anda sedang TERKUNCI karena pelanggaran integritas ujian. Harap hubungi Pengawas Ruang / Admin untuk membuka kunci.',
        );
      }

      // Pastikan hanya perangkat yang sama (atau belum terikat / setelah reset-device) yang dapat melanjutkan
      await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
        deviceFingerprint,
        stage: 'START_ATTEMPT',
        ipAddress,
        userAgent,
      });

      // Update session token & heartbeat
      await cbtDb
        .update(cbtAttempts)
        .set({
          activeSessionToken,
          lastHeartbeatAt: new Date(),
          deviceFingerprint: deviceFingerprint?.trim() || attempt.deviceFingerprint,
          ipAddress: ipAddress || attempt.ipAddress,
          userAgent: userAgent || attempt.userAgent,
          deviceInfo: buildCbtDeviceInfo(userAgent || attempt.userAgent, { ...attempt.deviceInfo, ...clientInfo }),
        })
        .where(eq(cbtAttempts.id, attempt.id));
    }

    // Siapkan state section (jika paket mengaktifkan timer kelompok).
    const attemptSections = await CbtExamPortalService.ensureAttemptSections(attempt, exam);
    let sectionContext: CbtAttemptSectionContext = {
      sectionsEnabled: false,
      currentSectionKey: null,
      sectionRemainingSeconds: null,
      sections: [],
      mustSubmit: false,
      allowSectionNavigation: false,
    };
    if (attemptSections.length > 0) {
      await CbtExamPortalService.reconcileAttemptSections(attempt.id);
      sectionContext = await CbtExamPortalService.getAttemptSectionContext(attempt.id);
    }
    const snapshotSections: CbtSnapshotSection[] =
      attemptSections.length > 0
        ? attemptSections.map((section) => ({
            key: section.sectionKey,
            nama: section.nama,
            urutan: section.urutan,
            durasiMenit: section.durasiMenit,
          }))
        : [];

    // Bekukan konten pada attempt pertama. Snapshot inilah yang selalu dikirim
    // ke peserta sehingga edit konten tidak mengubah soal/opsi yang terlihat.
    let snapshot = attempt.questionSnapshotJson as CbtAttemptQuestionSnapshot | null;
    if (!snapshot || !Array.isArray(snapshot.questions)) {
      snapshot = await CbtExamPortalService.buildAttemptSnapshot(
        attempt.id,
        attempt.participantId,
        exam.id,
        (attempt.questionOrderJson as number[]) || [],
        Boolean(examConfig.shuffleOptions),
        snapshotSections,
      );
      await cbtDb.update(cbtAttempts).set({ questionSnapshotJson: snapshot }).where(eq(cbtAttempts.id, attempt.id));
    }

    // Ambil jawaban yang sudah pernah disimpan peserta sebelumnya
    const savedAnswers = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.attemptId, attempt.id));

    const clientQuestions: CbtClientQuestion[] = snapshot.questions.map((q) => ({
      id: q.id,
      urutan: q.urutan,
      tipeSoal: q.tipeSoal,
      pertanyaanMarkdown: q.pertanyaanMarkdown,
      mediaUrl: q.mediaUrl,
      bobot: q.bobot,
      topicId: q.topicId,
      topicNama: q.topicNama,
      sectionKey:
        q.sectionKey || resolveSectionKey({ passageId: q.passage?.id ?? null, topicId: q.topicId ?? null }).key,
      passage: q.passage,
      opsi: q.opsi.map((o) => ({
        id: o.id,
        label: o.label,
        teksMarkdown: o.teksMarkdown,
        mediaUrl: o.mediaUrl,
      })),
    }));

    const now = new Date();
    const remainingSeconds = Math.max(0, Math.floor((attempt.expiresAt.getTime() - now.getTime()) / 1000));

    const pOverride = scheduleRow.schedule.proctorSettings?.participantOverrides?.[participant.id];
    const bypassBrowser = Boolean(pOverride?.bypassBrowser ?? participant.isEligibleOverride);
    const bypassCamera = Boolean(pOverride?.bypassCamera ?? participant.isEligibleOverride);
    const bypassDevice = Boolean(pOverride?.bypassDevice ?? participant.isEligibleOverride);

    const baseProctorSettings = {
      ...resolveCbtProctorSettings(scheduleRow.schedule.proctorSettings),
      allowedBrowsers:
        scheduleRow.schedule.proctorSettings?.allowedBrowsers ||
        (exam.requireSeb ? ['SEB'] : DEFAULT_CBT_PROCTOR_SETTINGS.allowedBrowsers),
    };

    const effectiveProctorSettings: CbtProctorSettings = {
      ...baseProctorSettings,
      blockMobile: bypassDevice ? false : Boolean(baseProctorSettings.blockMobile),
      requireFullscreen: bypassDevice ? false : (baseProctorSettings.requireFullscreen ?? true),
      requireCamera: bypassCamera ? false : (baseProctorSettings.requireCamera ?? false),
      allowedBrowsers: bypassBrowser ? ['ALL'] : baseProctorSettings.allowedBrowsers || ['ALL'],
    };

    return {
      attemptId: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt.toISOString(),
      serverNow: now.toISOString(),
      remainingSeconds,
      navigationMode: exam.navigationMode,
      requireFullscreen: exam.requireFullscreen,
      questions: clientQuestions,
      answers: savedAnswers.map((a) => ({
        questionId: a.questionId,
        selectedOptionIds: (a.selectedOptionIds as number[]) || null,
        answerText: a.answerText,
        isDoubtful: a.isDoubtful,
        attachments: (a.attachmentsJson as CbtAnswerAttachment[] | null) || [],
      })),
      sectionsEnabled: sectionContext.sectionsEnabled,
      currentSectionKey: sectionContext.currentSectionKey,
      sectionRemainingSeconds: sectionContext.sectionRemainingSeconds,
      sections: sectionContext.sections,
      allowSectionNavigation: sectionContext.allowSectionNavigation,
      cheatViolationCount: attempt.cheatViolationCount,
      lockReason: attempt.lockReason,
      proctorSettings: effectiveProctorSettings,
    };
  }

  /**
   * Autosave Batch Jawaban Peserta (Single Atomic Upsert)
   */
  static async saveAnswersBatch(params: {
    attemptId: number;
    answers: Array<{
      questionId: number;
      selectedOptionIds?: number[];
      answerText?: string;
      isDoubtful?: boolean;
      attachmentIds?: string[];
    }>;
    skipHeartbeatUpdate?: boolean;
    allowAfterExpiryGraceMs?: number;
    sessionToken?: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const {
      attemptId,
      answers,
      skipHeartbeatUpdate = false,
      allowAfterExpiryGraceMs = 0,
      sessionToken,
      deviceFingerprint,
      ipAddress,
      userAgent,
    } = params;

    // Validasi status attempt (proyeksi kolom ringan tanpa JSON/snapshot besar)
    const [attempt] = await cbtDb
      .select({
        id: cbtAttempts.id,
        scheduleId: cbtAttempts.scheduleId,
        status: cbtAttempts.status,
        expiresAt: cbtAttempts.expiresAt,
        lastHeartbeatAt: cbtAttempts.lastHeartbeatAt,
        activeSessionToken: cbtAttempts.activeSessionToken,
        deviceFingerprint: cbtAttempts.deviceFingerprint,
        currentSectionKey: cbtAttempts.currentSectionKey,
        allowSectionNavigation: cbtAttempts.allowSectionNavigation,
        questionSnapshotJson: cbtAttempts.questionSnapshotJson,
      })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!attempt) {
      throw new Error('Sesi pengerjaan ujian tidak ditemukan.');
    }

    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken,
      deviceFingerprint,
      stage: 'SAVE_ANSWERS',
      ipAddress,
      userAgent,
    });

    const [schedule] = await cbtDb
      .select({
        closingAt: cbtSchedules.closingAt,
        finalizedAt: cbtSchedules.finalizedAt,
      })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, attempt.scheduleId))
      .limit(1);

    const now = new Date();
    const closingGraceActive = Boolean(schedule && isCbtClosingGraceActive(schedule, now));

    if (attempt.status !== 'IN_PROGRESS' && !(closingGraceActive && attempt.status === 'LOCKED')) {
      throw new Error(`Ujian tidak dapat diubah karena berstatus ${attempt.status}.`);
    }

    if (!closingGraceActive && now.getTime() > attempt.expiresAt.getTime() + allowAfterExpiryGraceMs) {
      throw new Error('Waktu ujian telah berakhir.');
    }

    await CbtExamPortalService.assertAnswerSectionsAllowed(
      attempt,
      answers,
      allowAfterExpiryGraceMs > 0 ? allowAfterExpiryGraceMs : 5_000,
      closingGraceActive,
    );

    if (!answers || answers.length === 0) {
      return { success: true, savedCount: 0, savedAt: now.toISOString() };
    }

    // Deduplikasi & gabungkan patch per questionId agar ON CONFLICT tidak menyentuh baris sama dua kali
    const dedupedMap = new Map<
      number,
      {
        questionId: number;
        selectedOptionIds?: number[];
        answerText?: string;
        isDoubtful?: boolean;
        attachmentIds?: string[];
      }
    >();
    for (const item of answers) {
      const qId = Number(item.questionId);
      const prev = dedupedMap.get(qId);
      if (!prev) {
        dedupedMap.set(qId, {
          questionId: qId,
          selectedOptionIds: item.selectedOptionIds,
          answerText: item.answerText,
          isDoubtful: item.isDoubtful,
          attachmentIds: item.attachmentIds,
        });
      } else {
        dedupedMap.set(qId, {
          questionId: qId,
          selectedOptionIds: item.selectedOptionIds !== undefined ? item.selectedOptionIds : prev.selectedOptionIds,
          answerText: item.answerText !== undefined ? item.answerText : prev.answerText,
          isDoubtful: item.isDoubtful !== undefined ? item.isDoubtful : prev.isDoubtful,
          attachmentIds: item.attachmentIds !== undefined ? item.attachmentIds : prev.attachmentIds,
        });
      }
    }

    const dedupedList = Array.from(dedupedMap.values());

    // Resolusi lampiran foto esai: klien hanya mengirim ID, server memvalidasi
    // kepemilikan dan menyimpan snapshot metadata ke jawaban.
    const attachmentIds = [
      ...new Set(
        dedupedList.flatMap((item) => (Array.isArray(item.attachmentIds) ? item.attachmentIds : [])).filter(Boolean),
      ),
    ];
    const attachmentMap = new Map<string, typeof cbtAttemptAttachments.$inferSelect>();
    if (attachmentIds.length > 0) {
      const rows = await cbtDb
        .select()
        .from(cbtAttemptAttachments)
        .where(
          and(
            eq(cbtAttemptAttachments.attemptId, attemptId),
            inArray(cbtAttemptAttachments.id, attachmentIds),
            eq(cbtAttemptAttachments.isActive, true),
          ),
        );
      for (const row of rows) {
        attachmentMap.set(row.id, row);
      }
    }

    const attachmentsJsonByQuestion = new Map<number, CbtAnswerAttachment[]>();
    for (const item of dedupedList) {
      if (item.attachmentIds === undefined) continue;
      if (item.attachmentIds.length > 3) {
        throw new Error('Maksimal 3 foto jawaban per butir soal.');
      }
      const resolved: CbtAnswerAttachment[] = [];
      for (const id of item.attachmentIds) {
        const row = attachmentMap.get(id);
        if (!row || row.questionId !== item.questionId) {
          throw new Error('Lampiran foto jawaban tidak valid atau bukan milik butir soal ini.');
        }
        resolved.push({
          id: row.id,
          url: row.fileUrl,
          fileName: row.fileName,
          mimeType: row.mimeType,
          size: row.sizeBytes,
          width: row.width,
          height: row.height,
          source: row.source,
          capturedAt: (row.capturedAt || row.createdAt).toISOString(),
          blurScore: row.blurScore ? Number.parseFloat(row.blurScore) : null,
        });
      }
      attachmentsJsonByQuestion.set(item.questionId, resolved);
    }

    const withDoubtful = dedupedList.filter((item) => item.isDoubtful !== undefined);
    const withoutDoubtful = dedupedList.filter((item) => item.isDoubtful === undefined);

    if (withDoubtful.length > 0) {
      await cbtDb
        .insert(cbtAttemptAnswers)
        .values(
          withDoubtful.map((item) => ({
            attemptId,
            questionId: item.questionId,
            selectedOptionIds: item.selectedOptionIds ?? null,
            answerText: item.answerText ?? null,
            attachmentsJson: attachmentsJsonByQuestion.get(item.questionId) ?? null,
            isDoubtful: Boolean(item.isDoubtful),
            clientUpdatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [cbtAttemptAnswers.attemptId, cbtAttemptAnswers.questionId],
          set: {
            selectedOptionIds: sql`COALESCE(excluded.selected_option_ids, "cbt_attempt_answers"."selected_option_ids")`,
            answerText: sql`COALESCE(excluded.answer_text, "cbt_attempt_answers"."answer_text")`,
            attachmentsJson: sql`CASE WHEN excluded.attachments_json IS NULL THEN "cbt_attempt_answers"."attachments_json" ELSE excluded.attachments_json END`,
            isDoubtful: sql`excluded.is_doubtful`,
            clientUpdatedAt: now,
            updatedAt: now,
          },
        });
    }

    if (withoutDoubtful.length > 0) {
      await cbtDb
        .insert(cbtAttemptAnswers)
        .values(
          withoutDoubtful.map((item) => ({
            attemptId,
            questionId: item.questionId,
            selectedOptionIds: item.selectedOptionIds ?? null,
            answerText: item.answerText ?? null,
            attachmentsJson: attachmentsJsonByQuestion.get(item.questionId) ?? null,
            isDoubtful: false,
            clientUpdatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: [cbtAttemptAnswers.attemptId, cbtAttemptAnswers.questionId],
          set: {
            selectedOptionIds: sql`COALESCE(excluded.selected_option_ids, "cbt_attempt_answers"."selected_option_ids")`,
            answerText: sql`COALESCE(excluded.answer_text, "cbt_attempt_answers"."answer_text")`,
            attachmentsJson: sql`CASE WHEN excluded.attachments_json IS NULL THEN "cbt_attempt_answers"."attachments_json" ELSE excluded.attachments_json END`,
            clientUpdatedAt: now,
            updatedAt: now,
          },
        });
    }

    // Throttle update lastHeartbeatAt agar tidak memicu write contention pada cbt_attempts
    const shouldUpdateHeartbeat =
      !skipHeartbeatUpdate && (!attempt.lastHeartbeatAt || now.getTime() - attempt.lastHeartbeatAt.getTime() >= 15_000);
    if (shouldUpdateHeartbeat) {
      await cbtDb.update(cbtAttempts).set({ lastHeartbeatAt: now }).where(eq(cbtAttempts.id, attemptId));
    }

    return { success: true, savedCount: dedupedList.length, savedAt: now.toISOString() };
  }

  /**
   * Autosave Jawaban Peserta Per Butir Soal
   */
  static async saveAnswer(params: {
    attemptId: number;
    questionId: number;
    selectedOptionIds?: number[];
    answerText?: string;
    isDoubtful?: boolean;
    attachmentIds?: string[];
    sessionToken?: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    return CbtExamPortalService.saveAnswersBatch({
      attemptId: params.attemptId,
      answers: [
        {
          questionId: params.questionId,
          selectedOptionIds: params.selectedOptionIds,
          answerText: params.answerText,
          isDoubtful: params.isDoubtful,
          attachmentIds: params.attachmentIds,
        },
      ],
      sessionToken: params.sessionToken,
      deviceFingerprint: params.deviceFingerprint,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  }

  /**
   * Maju ke kelompok soal berikutnya (manual) atau menyelesaikan ujian jika
   * kelompok terakhir sudah selesai. Idempoten terhadap klik ganda/heartbeat.
   */
  static async advanceAttemptSection(params: {
    attemptId: number;
    currentSectionKey?: string;
    /** Tujuan pindah kelompok pada mode bebas pindah kelompok. */
    targetSectionKey?: string;
    reason?: 'MANUAL' | 'TIMEOUT';
    sessionToken?: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const { attemptId, currentSectionKey, reason = 'MANUAL' } = params;

    const [attempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attemptId)).limit(1);
    if (!attempt) throw new Error('Sesi pengerjaan ujian tidak ditemukan.');

    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken: params.sessionToken,
      deviceFingerprint: params.deviceFingerprint,
      stage: 'ADVANCE_SECTION',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    if (attempt.status === 'SUBMITTED' || attempt.status === 'GRADED') {
      return {
        success: true,
        alreadySubmitted: true,
        done: true,
        sectionsEnabled: false,
        currentSectionKey: attempt.currentSectionKey,
        sectionRemainingSeconds: 0,
        sections: [],
        mustSubmit: false,
      };
    }
    if (attempt.status !== 'IN_PROGRESS') {
      throw new Error(`Ujian tidak dapat dilanjutkan karena berstatus ${attempt.status}.`);
    }

    // Mode bebas pindah kelompok: hanya memindahkan penanda kelompok aktif.
    // Kelompok lama TIDAK ditutup; timer-nya tetap berjalan sampai habis.
    if (attempt.allowSectionNavigation) {
      await CbtExamPortalService.reconcileAttemptSections(attemptId);
      const targetKey = params.targetSectionKey?.trim();
      if (targetKey) {
        const outcome = await cbtDb.transaction(async (tx) => {
          const [lockedAttempt] = await tx
            .select({
              id: cbtAttempts.id,
              status: cbtAttempts.status,
              expiresAt: cbtAttempts.expiresAt,
            })
            .from(cbtAttempts)
            .where(eq(cbtAttempts.id, attemptId))
            .for('update');
          if (!lockedAttempt || lockedAttempt.status !== 'IN_PROGRESS') {
            return { changed: false, error: 'Sesi ujian tidak dapat dipindahkan.' };
          }

          const [section] = await tx
            .select()
            .from(cbtAttemptSections)
            .where(and(eq(cbtAttemptSections.attemptId, attemptId), eq(cbtAttemptSections.sectionKey, targetKey)))
            .limit(1);
          if (!section) {
            return { changed: false, error: 'Kelompok soal tujuan tidak ditemukan pada sesi ini.' };
          }
          if (section.status === 'EXPIRED' || section.status === 'COMPLETED') {
            return { changed: false, error: `Waktu kelompok soal "${section.nama}" sudah berakhir.` };
          }

          const now = new Date();
          if (section.status === 'PENDING') {
            // Timer kelompok tujuan baru dimulai saat pertama kali dibuka.
            const window = computeSectionWindow(now, section.durasiMenit, lockedAttempt.expiresAt);
            await tx
              .update(cbtAttemptSections)
              .set({ status: 'ACTIVE', startedAt: window.startedAt, expiresAt: window.expiresAt, completedAt: null })
              .where(eq(cbtAttemptSections.id, section.id));
          }

          await tx
            .update(cbtAttempts)
            .set({ currentSectionKey: section.sectionKey })
            .where(eq(cbtAttempts.id, attemptId));
          return { changed: true, error: null };
        });
        if (outcome.error) throw new Error(outcome.error);
      }

      const context = await CbtExamPortalService.getAttemptSectionContext(attemptId);
      if (context.mustSubmit) {
        const result = await CbtExamPortalService.finishExamAttempt(attemptId, undefined, {
          sessionToken: params.sessionToken,
          deviceFingerprint: params.deviceFingerprint,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        });
        return {
          success: true,
          done: true,
          mustSubmit: false,
          sectionsEnabled: true,
          currentSectionKey: context.currentSectionKey,
          sectionRemainingSeconds: 0,
          sections: context.sections,
          allowSectionNavigation: true,
          finish: result,
        };
      }
      return { success: true, done: false, ...context };
    }

    // Rekonsiliasi dulu: jika section sudah habis, server sudah berpindah otomatis.
    await CbtExamPortalService.reconcileAttemptSections(attemptId);
    const beforeContext = await CbtExamPortalService.getAttemptSectionContext(attemptId);
    if (!beforeContext.sectionsEnabled) {
      return { success: true, done: false, ...beforeContext };
    }
    if (currentSectionKey && beforeContext.currentSectionKey !== currentSectionKey) {
      return { success: true, done: false, ...beforeContext };
    }
    if (beforeContext.mustSubmit) {
      const result = await CbtExamPortalService.finishExamAttempt(attemptId, undefined, {
        sessionToken: params.sessionToken,
        deviceFingerprint: params.deviceFingerprint,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      });
      return {
        success: true,
        done: true,
        mustSubmit: false,
        sectionsEnabled: true,
        currentSectionKey: beforeContext.currentSectionKey,
        sectionRemainingSeconds: 0,
        sections: beforeContext.sections,
        finish: result,
      };
    }

    const outcome = await cbtDb.transaction(async (tx) => {
      const [lockedAttempt] = await tx
        .select({
          id: cbtAttempts.id,
          status: cbtAttempts.status,
          currentSectionKey: cbtAttempts.currentSectionKey,
        })
        .from(cbtAttempts)
        .where(eq(cbtAttempts.id, attemptId))
        .for('update');
      if (!lockedAttempt || lockedAttempt.status !== 'IN_PROGRESS') {
        return { done: false, changed: false };
      }

      const sections = await tx
        .select()
        .from(cbtAttemptSections)
        .where(eq(cbtAttemptSections.attemptId, attemptId))
        .orderBy(cbtAttemptSections.urutan, cbtAttemptSections.id);
      const currentKey = lockedAttempt.currentSectionKey || sections[0]?.sectionKey;
      const currentIndex = sections.findIndex((section) => section.sectionKey === currentKey);
      if (currentIndex < 0) return { done: false, changed: false };

      const current = sections[currentIndex];
      if (current.status !== 'ACTIVE') {
        return { done: false, changed: false };
      }

      const now = new Date();
      await tx
        .update(cbtAttemptSections)
        .set({
          status: reason === 'TIMEOUT' ? 'EXPIRED' : 'COMPLETED',
          completedAt: reason === 'TIMEOUT' && current.expiresAt ? current.expiresAt : now,
        })
        .where(eq(cbtAttemptSections.id, current.id));

      const next = sections[currentIndex + 1];
      if (!next) {
        return { done: true, changed: true };
      }

      const nextStart = reason === 'TIMEOUT' && current.expiresAt ? current.expiresAt : now;
      const [activated] = await tx
        .update(cbtAttemptSections)
        .set({
          status: 'ACTIVE',
          startedAt: nextStart,
          expiresAt: computeSectionWindow(nextStart, next.durasiMenit, attempt.expiresAt).expiresAt,
          completedAt: null,
        })
        .where(eq(cbtAttemptSections.id, next.id))
        .returning();

      await tx
        .update(cbtAttempts)
        .set({ currentSectionKey: activated.sectionKey })
        .where(eq(cbtAttempts.id, attemptId));

      return { done: false, changed: true };
    });

    if (outcome.done) {
      const result = await CbtExamPortalService.finishExamAttempt(attemptId, undefined, {
        sessionToken: params.sessionToken,
        deviceFingerprint: params.deviceFingerprint,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      });
      return {
        success: true,
        done: true,
        mustSubmit: false,
        sectionsEnabled: true,
        currentSectionKey: beforeContext.currentSectionKey,
        sectionRemainingSeconds: 0,
        sections: beforeContext.sections,
        finish: result,
      };
    }

    const laterContext = await CbtExamPortalService.getAttemptSectionContext(attemptId);
    return { success: true, done: false, ...laterContext };
  }

  /**
   * Unggah foto/lampiran jawaban esai. Validasi attempt, session, section aktif,
   * jumlah lampiran, dan magic bytes sebelum file disimpan.
   */
  static async uploadAnswerAttachment(params: {
    attemptId: number;
    questionId: number;
    file: File;
    source?: CbtAnswerAttachment['source'];
    blurScore?: number;
    width?: number;
    height?: number;
    sessionToken?: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{ success: true; attachment: CbtAnswerAttachment }> {
    const [attempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, params.attemptId)).limit(1);
    if (!attempt) throw new Error('Sesi pengerjaan ujian tidak ditemukan.');
    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken: params.sessionToken,
      deviceFingerprint: params.deviceFingerprint,
      stage: 'UPLOAD_ATTACHMENT',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
    if (attempt.status !== 'IN_PROGRESS') {
      throw new Error(`Lampiran tidak dapat diunggah karena ujian berstatus ${attempt.status}.`);
    }

    const snapshot = attempt.questionSnapshotJson as CbtAttemptQuestionSnapshot | null;
    const snapshotQuestion = snapshot?.questions?.find((question) => question.id === params.questionId);
    if (!snapshotQuestion) {
      throw new Error('Butir soal tidak ditemukan pada sesi ujian ini.');
    }
    const expectedSectionKey =
      snapshotQuestion.sectionKey ||
      resolveSectionKey({
        passageId: snapshotQuestion.passage?.id ?? null,
        topicId: snapshotQuestion.topicId ?? null,
      }).key;
    // Mode bebas pindah kelompok: lampiran boleh diunggah untuk kelompok mana pun
    // yang masih aktif dan belum lewat waktunya.
    const sectionKeyToValidate = attempt.allowSectionNavigation ? expectedSectionKey : attempt.currentSectionKey;
    if (
      !attempt.allowSectionNavigation &&
      attempt.currentSectionKey &&
      expectedSectionKey !== attempt.currentSectionKey
    ) {
      throw new Error('Lampiran hanya dapat diunggah untuk butir soal pada kelompok yang sedang aktif.');
    }
    if (sectionKeyToValidate) {
      const [activeSection] = await cbtDb
        .select()
        .from(cbtAttemptSections)
        .where(
          and(eq(cbtAttemptSections.attemptId, attempt.id), eq(cbtAttemptSections.sectionKey, sectionKeyToValidate)),
        )
        .limit(1);
      if (!activeSection || activeSection.status !== 'ACTIVE') {
        throw new Error(
          attempt.allowSectionNavigation
            ? 'Waktu kelompok soal untuk butir ini sudah berakhir. Lampiran tidak dapat diunggah.'
            : 'Kelompok soal saat ini sudah tidak aktif. Lampiran tidak dapat diunggah.',
        );
      }
      if (activeSection.expiresAt && activeSection.expiresAt.getTime() <= Date.now()) {
        throw new Error('Waktu kelompok soal telah berakhir. Lampiran tidak dapat diunggah.');
      }
    }

    const [countRow] = await cbtDb
      .select({ total: sql<number>`count(*)::int` })
      .from(cbtAttemptAttachments)
      .where(
        and(
          eq(cbtAttemptAttachments.attemptId, attempt.id),
          eq(cbtAttemptAttachments.questionId, params.questionId),
          eq(cbtAttemptAttachments.isActive, true),
        ),
      );
    if ((countRow?.total || 0) >= 3) {
      throw new Error('Maksimal 3 foto jawaban per butir soal.');
    }
    if (params.file.size > 20 * 1024 * 1024) {
      throw new Error('Ukuran lampiran melebihi batas maksimal 20 MB.');
    }

    const buffer = new Uint8Array(await params.file.arrayBuffer());
    const mimeType = detectCbtFileMime(buffer);
    if (
      !mimeType ||
      !CBT_ATTACHMENT_UPLOAD_MIME_TYPES.includes(mimeType as (typeof CBT_ATTACHMENT_UPLOAD_MIME_TYPES)[number])
    ) {
      throw new Error('Format lampiran tidak didukung. Gunakan JPG, PNG, WEBP, atau PDF.');
    }
    const maxBytes = mimeType === 'application/pdf' ? 20 * 1024 * 1024 : 10 * 1024 * 1024;
    if (buffer.byteLength > maxBytes) {
      throw new Error(`Ukuran lampiran melebihi batas ${mimeType === 'application/pdf' ? '20' : '10'} MB.`);
    }

    const extension = cbtMimeExtension(mimeType) || extname(params.file.name || '').toLowerCase() || '.bin';
    const attachmentId = randomUUID();
    const safeFilename = `${attachmentId}${extension}`;
    const storageDir = join(process.cwd(), 'storage', 'cbt-attachments');
    await mkdir(storageDir, { recursive: true });
    await writeFile(join(storageDir, safeFilename), buffer);

    const sourceSet = new Set<CbtAnswerAttachment['source']>([
      'CAMERA_REAR',
      'CAMERA_FRONT',
      'WEBCAM',
      'SCANNER',
      'UPLOAD',
    ]);
    const source = sourceSet.has(params.source || 'UPLOAD')
      ? (params.source as CbtAnswerAttachment['source'])
      : 'UPLOAD';
    const capturedAt = new Date();
    const width = Number.isFinite(params.width)
      ? Math.min(Math.max(Math.round(params.width as number), 1), 10000)
      : null;
    const height = Number.isFinite(params.height)
      ? Math.min(Math.max(Math.round(params.height as number), 1), 10000)
      : null;
    const blurScore = Number.isFinite(params.blurScore)
      ? Math.min(Math.max(Number(params.blurScore), 0), 9999).toFixed(2)
      : null;

    await cbtDb.insert(cbtAttemptAttachments).values({
      id: attachmentId,
      attemptId: attempt.id,
      questionId: params.questionId,
      fileUrl: `/storage/cbt-attachments/${safeFilename}`,
      fileName: params.file.name || safeFilename,
      mimeType,
      sizeBytes: buffer.byteLength,
      width,
      height,
      source,
      blurScore,
      capturedAt,
    });

    return {
      success: true,
      attachment: {
        id: attachmentId,
        url: `/storage/cbt-attachments/${safeFilename}`,
        fileName: params.file.name || safeFilename,
        mimeType,
        size: buffer.byteLength,
        width,
        height,
        source,
        capturedAt: capturedAt.toISOString(),
        blurScore: blurScore ? Number.parseFloat(blurScore) : null,
      },
    };
  }

  /**
   * Hapus (soft-delete) lampiran foto jawaban esai milik attempt aktif.
   */
  static async deleteAnswerAttachment(params: {
    attemptId: number;
    attachmentId: string;
    sessionToken?: string;
    deviceFingerprint?: string;
  }): Promise<{ success: true }> {
    const [attempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, params.attemptId)).limit(1);
    if (!attempt) throw new Error('Sesi pengerjaan ujian tidak ditemukan.');
    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken: params.sessionToken,
      deviceFingerprint: params.deviceFingerprint,
      stage: 'DELETE_ATTACHMENT',
    });
    if (attempt.status !== 'IN_PROGRESS') {
      throw new Error(`Lampiran tidak dapat diubah karena ujian berstatus ${attempt.status}.`);
    }

    const [attachment] = await cbtDb
      .select()
      .from(cbtAttemptAttachments)
      .where(
        and(
          eq(cbtAttemptAttachments.id, params.attachmentId),
          eq(cbtAttemptAttachments.attemptId, attempt.id),
          eq(cbtAttemptAttachments.isActive, true),
        ),
      )
      .limit(1);
    if (!attachment) throw new Error('Lampiran tidak ditemukan pada sesi ujian ini.');

    if (!attempt.allowSectionNavigation && attempt.currentSectionKey) {
      const snapshot = attempt.questionSnapshotJson as CbtAttemptQuestionSnapshot | null;
      const snapshotQuestion = snapshot?.questions?.find((question) => question.id === attachment.questionId);
      const expectedSectionKey =
        snapshotQuestion?.sectionKey ||
        (snapshotQuestion
          ? resolveSectionKey({
              passageId: snapshotQuestion.passage?.id ?? null,
              topicId: snapshotQuestion.topicId ?? null,
            }).key
          : null);
      if (expectedSectionKey && expectedSectionKey !== attempt.currentSectionKey) {
        throw new Error('Lampiran pada kelompok soal yang sudah dikunci tidak dapat diubah.');
      }
    }

    await cbtDb
      .update(cbtAttemptAttachments)
      .set({ isActive: false })
      .where(eq(cbtAttemptAttachments.id, attachment.id));

    const [answer] = await cbtDb
      .select({
        id: cbtAttemptAnswers.id,
        attachmentsJson: cbtAttemptAnswers.attachmentsJson,
      })
      .from(cbtAttemptAnswers)
      .where(and(eq(cbtAttemptAnswers.attemptId, attempt.id), eq(cbtAttemptAnswers.questionId, attachment.questionId)))
      .limit(1);
    if (answer) {
      const current = (answer.attachmentsJson as CbtAnswerAttachment[] | null) || [];
      await cbtDb
        .update(cbtAttemptAnswers)
        .set({
          attachmentsJson: current.filter((item) => item.id !== attachment.id),
          updatedAt: new Date(),
        })
        .where(eq(cbtAttemptAnswers.id, answer.id));
    }

    return { success: true };
  }

  /**
   * Status ringan sesi peserta untuk mendeteksi penutupan sesi tanpa memicu
   * heartbeat/webcam. Dipoll klien saat ujian aktif.
   */
  static async getAttemptStatus(params: { attemptId: number; sessionToken?: string; deviceFingerprint?: string }) {
    const [row] = await cbtDb
      .select({
        attempt: {
          id: cbtAttempts.id,
          status: cbtAttempts.status,
          expiresAt: cbtAttempts.expiresAt,
          lockReason: cbtAttempts.lockReason,
          activeSessionToken: cbtAttempts.activeSessionToken,
          deviceFingerprint: cbtAttempts.deviceFingerprint,
        },
        schedule: {
          statusSesi: cbtSchedules.statusSesi,
          closingAt: cbtSchedules.closingAt,
          finalizedAt: cbtSchedules.finalizedAt,
          proctorSettings: cbtSchedules.proctorSettings,
        },
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .where(eq(cbtAttempts.id, params.attemptId))
      .limit(1);

    if (!row) throw new Error('Sesi pengerjaan ujian tidak ditemukan.');

    if (!params.sessionToken) {
      throw new CbtDeviceConflictError('SESSION_REVOKED', 'Token sesi ujian wajib disertakan.');
    }
    if (row.attempt.activeSessionToken !== params.sessionToken) {
      throw new CbtDeviceConflictError(
        'SESSION_REVOKED',
        'Sesi perangkat ini telah dihentikan atau dipindahkan ke perangkat lain oleh Pengawas Ruang.',
      );
    }
    if (row.attempt.deviceFingerprint && !params.deviceFingerprint) {
      throw new CbtDeviceConflictError(
        'DEVICE_MISMATCH',
        'Identitas perangkat wajib disertakan untuk mengakses status ujian.',
      );
    }

    await CbtExamPortalService.assertAttemptDeviceAndSession(row.attempt, {
      sessionToken: params.sessionToken,
      deviceFingerprint: params.deviceFingerprint,
      stage: 'STATUS',
    });

    const now = new Date();
    const remainingSeconds =
      row.attempt.status === 'IN_PROGRESS'
        ? Math.max(0, Math.floor((row.attempt.expiresAt.getTime() - now.getTime()) / 1000))
        : 0;
    const sessionClosing = Boolean(row.schedule.closingAt && !row.schedule.finalizedAt);
    const finalized = Boolean(row.schedule.finalizedAt);
    const overlayGraceSeconds = await SystemParameterService.getNumber('CBT_OVERLAY_GRACE_SECONDS');
    const overlayViolationSeconds = await SystemParameterService.getNumber('CBT_OVERLAY_VIOLATION_SECONDS');

    return {
      attemptId: row.attempt.id,
      attemptStatus: row.attempt.status,
      sessionStatus: row.schedule.statusSesi,
      sessionClosing,
      finalized,
      closingGraceEndsAt: getCbtClosingGraceEndsAt(row.schedule)?.toISOString() ?? null,
      remainingSeconds,
      lockReason: row.attempt.lockReason,
      // Kebijakan tampilan terbaru (dipoll tiap 3 detik) agar proctor dapat
      // memaksa mode terang tanpa peserta harus reload.
      forceLightMode: Boolean(row.schedule.proctorSettings?.forceLightMode),
      overlayGuard: {
        graceSeconds: overlayGraceSeconds > 0 ? overlayGraceSeconds : 1,
        violationSeconds: overlayViolationSeconds > 0 ? overlayViolationSeconds : 2,
      },
    };
  }

  /**
   * Heartbeat & Proctoring Security Guard (Deteksi Pindah Tab, Fullscreen, Devtools, & Sync Offline)
   */
  static async heartbeat(params: {
    attemptId: number;
    sessionToken?: string;
    deviceFingerprint?: string;
    clientInfo?: CbtClientInfoInput;
    ipAddress?: string;
    userAgent?: string;
    cheatEvent?: {
      eventType: CbtCheatEventType;
      keterangan: string;
      metadata?: Record<string, unknown>;
    };
    pendingCheatEvents?: Array<{
      clientEventId: string;
      eventType: CbtCheatEventType;
      keterangan: string;
      occurredAt?: string;
      wasOffline?: boolean;
      metadata?: Record<string, unknown>;
    }>;
    webcamSnapshot?: string;
  }) {
    const {
      attemptId,
      sessionToken,
      deviceFingerprint,
      clientInfo,
      ipAddress,
      userAgent,
      cheatEvent,
      pendingCheatEvents,
      webcamSnapshot,
    } = params;

    const [row] = await cbtDb
      .select({
        attempt: {
          id: cbtAttempts.id,
          status: cbtAttempts.status,
          cheatViolationCount: cbtAttempts.cheatViolationCount,
          lockReason: cbtAttempts.lockReason,
          expiresAt: cbtAttempts.expiresAt,
          startedAt: cbtAttempts.startedAt,
          lastHeartbeatAt: cbtAttempts.lastHeartbeatAt,
          heartbeatGapCount: cbtAttempts.heartbeatGapCount,
          lastHeartbeatGapSeconds: cbtAttempts.lastHeartbeatGapSeconds,
          activeSessionToken: cbtAttempts.activeSessionToken,
          deviceFingerprint: cbtAttempts.deviceFingerprint,
          ipAddress: cbtAttempts.ipAddress,
          userAgent: cbtAttempts.userAgent,
          deviceInfo: cbtAttempts.deviceInfo,
          currentSectionKey: cbtAttempts.currentSectionKey,
          lockedAt: cbtAttempts.lockedAt,
        },
        exam: {
          maxCheatViolations: cbtExams.maxCheatViolations,
        },
        schedule: {
          proctorSettings: cbtSchedules.proctorSettings,
        },
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      // Paket efektif attempt: snapshot attempt, fallback paket utama sesi.
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!row) {
      throw new Error('Sesi pengerjaan tidak ditemukan.');
    }

    const { attempt, exam, schedule } = row;

    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken,
      deviceFingerprint,
      stage: 'HEARTBEAT',
      ipAddress,
      userAgent,
    });

    // Gabungkan info perangkat yang tersimpan dengan kiriman terbaru agar resolusi
    // layar/timezone yang sudah tercatat tidak hilang saat klien lama heartbeat.
    const mergedDeviceInfo = buildCbtDeviceInfo(userAgent || attempt.userAgent, {
      ...attempt.deviceInfo,
      ...clientInfo,
    });

    const now = new Date();
    let violationCount = attempt.cheatViolationCount;
    let newStatus = attempt.status;
    let lockReason = attempt.lockReason;
    const syncedEventIds: string[] = [];
    let newEventsInserted = 0;

    const isAssignment = Boolean(
      schedule?.proctorSettings?.isAssignmentMode || schedule?.proctorSettings?.deadlineOnly,
    );
    const maxViolations = isAssignment ? 0 : (schedule?.proctorSettings?.maxCheatViolations ?? 3);

    const incomingEvents: Array<{
      clientEventId?: string;
      eventType: CbtCheatEventType;
      keterangan: string;
      occurredAt?: string;
      wasOffline?: boolean;
      metadata?: Record<string, unknown>;
    }> = [];

    if (cheatEvent) {
      incomingEvents.push(cheatEvent);
    }
    if (pendingCheatEvents && pendingCheatEvents.length > 0) {
      for (const ev of pendingCheatEvents) {
        incomingEvents.push(ev);
      }
    }

    // Perangkat tanpa dukungan Fullscreen API (mis. Safari iPhone/iPod) tidak mungkin
    // masuk mode layar penuh. Jangan hitung event ini sebagai pelanggaran—termasuk
    // untuk klien lama yang bundle-nya masih ter-cache dan tetap mengirim event.
    // Gunakan hasil parsing UA untuk desktop agar tidak bisa diakali, dan izinkan
    // klien seluler menurunkan statusnya bila percobaan fullscreen gagal
    // (mis. WKWebView / Chrome iOS yang menolak requestFullscreen).
    const uaFullscreenSupported = parseUserAgent(userAgent || attempt.userAgent).fullscreenSupported;
    const clientFullscreenCapability = mergedDeviceInfo.fullscreenCapability;
    const clientSaysUnavailable =
      clientFullscreenCapability === 'absent' ||
      clientFullscreenCapability === 'rejected' ||
      clientFullscreenCapability === 'standalone';
    const ignoreFullscreenEvents =
      mergedDeviceInfo.kiosk?.mode === true ||
      !uaFullscreenSupported ||
      (mergedDeviceInfo.deviceType !== 'desktop' && clientSaysUnavailable);
    if (incomingEvents.length > 0 && ignoreFullscreenEvents) {
      for (let i = incomingEvents.length - 1; i >= 0; i--) {
        if (incomingEvents[i].eventType === 'EXIT_FULLSCREEN') {
          const [ignored] = incomingEvents.splice(i, 1);
          // Ack event yang sengaja diabaikan agar klien (terutama bundle lama)
          // menghapusnya dari antrean lokal. Tanpa ack, antrean tidak pernah kosong
          // dan lock lokal klien tidak ikut dibersihkan saat pengawas membuka kunci.
          if (ignored.clientEventId) syncedEventIds.push(ignored.clientEventId);
        }
      }
    }

    // Satu heartbeat hanya boleh menambah satu pelanggaran fullscreen. Watchdog
    // klien yang gagal sinkron dapat mengirim beberapa event sekaligus.
    let fullscreenEventAccepted = false;
    if (incomingEvents.length > 1) {
      for (let i = incomingEvents.length - 1; i >= 0; i--) {
        if (incomingEvents[i].eventType !== 'EXIT_FULLSCREEN') continue;
        if (!fullscreenEventAccepted) {
          fullscreenEventAccepted = true;
          continue;
        }
        const [duplicate] = incomingEvents.splice(i, 1);
        if (duplicate.clientEventId) syncedEventIds.push(duplicate.clientEventId);
      }
    }

    if (
      incomingEvents.length > 0 &&
      (attempt.status === 'IN_PROGRESS' || attempt.status === 'LOCKED') &&
      !isAssignment
    ) {
      const clientIds = incomingEvents
        .map((ev) => ev.clientEventId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      const existingClientIds = new Set<string>();
      if (clientIds.length > 0) {
        const existingRows = await cbtDb
          .select({
            clientEventId: sql<string | null>`${cbtCheatLogs.metadataJson}->>'clientEventId'`,
          })
          .from(cbtCheatLogs)
          .where(
            and(
              eq(cbtCheatLogs.attemptId, attemptId),
              sql`${cbtCheatLogs.metadataJson}->>'clientEventId' IN (${sql.join(
                clientIds.map((id) => sql`${id}`),
                sql`, `,
              )})`,
            ),
          );
        for (const r of existingRows) {
          if (r.clientEventId) existingClientIds.add(r.clientEventId);
        }
      }

      for (const ev of incomingEvents) {
        if (ev.clientEventId && existingClientIds.has(ev.clientEventId)) {
          syncedEventIds.push(ev.clientEventId);
          continue;
        }

        const mergedMetadata: Record<string, unknown> = {
          ...(ev.metadata || {}),
          ...(ev.clientEventId ? { clientEventId: ev.clientEventId } : {}),
          ...(ev.occurredAt ? { occurredAt: ev.occurredAt } : {}),
          ...(ev.wasOffline !== undefined ? { wasOffline: ev.wasOffline } : {}),
        };

        // Event "kembali mengerjakan" hanya untuk mereview durasi; jangan
        // dipercaya mentah. Hitung ulang dari awayStartedAt server + clamp ke
        // durasi ujian, lalu tandai bila berbeda jauh dari nilai klien.
        const isReturnEvent = ev.eventType === 'RETURN_TO_EXAM';
        const isNonViolationEvent = CBT_NON_VIOLATION_EVENT_TYPES.has(ev.eventType);
        if (isReturnEvent) {
          const examWindowMs = Math.max(0, attempt.expiresAt.getTime() - attempt.startedAt.getTime());
          const awayStartedAtRaw = mergedMetadata.awayStartedAt;
          const awayStartedAt = typeof awayStartedAtRaw === 'string' ? Date.parse(awayStartedAtRaw) : Number.NaN;
          const eventTime = ev.occurredAt ? Date.parse(ev.occurredAt) : now.getTime();
          const rawDuration = mergedMetadata.durationMs;

          let serverDuration: number | null = null;
          if (Number.isFinite(awayStartedAt) && Number.isFinite(eventTime)) {
            serverDuration = Math.min(Math.max(0, eventTime - awayStartedAt), examWindowMs);
          }
          if (typeof rawDuration === 'number' && Number.isFinite(rawDuration)) {
            const clampedClientDuration = Math.min(Math.max(0, rawDuration), examWindowMs);
            if (serverDuration === null) {
              serverDuration = clampedClientDuration;
            } else if (Math.abs(clampedClientDuration - serverDuration) > 30_000) {
              mergedMetadata.durationMismatch = true;
            }
          }
          if (serverDuration !== null) mergedMetadata.durationMs = serverDuration;
          mergedMetadata.isViolation = false;
        } else if (isNonViolationEvent) {
          mergedMetadata.isViolation = false;
        }

        await cbtDb.insert(cbtCheatLogs).values({
          attemptId,
          eventType: ev.eventType,
          keterangan: ev.keterangan,
          metadataJson: Object.keys(mergedMetadata).length > 0 ? mergedMetadata : null,
        });

        newEventsInserted += 1;
        if (ev.clientEventId) {
          existingClientIds.add(ev.clientEventId);
          syncedEventIds.push(ev.clientEventId);
        }

        if (!isNonViolationEvent && maxViolations > 0) {
          violationCount += 1;

          if (newStatus === 'IN_PROGRESS' && violationCount >= maxViolations) {
            newStatus = 'LOCKED';
            lockReason = `Layar terkunci otomatis karena terdeteksi ${violationCount} kali pelanggaran integritas ujian (misal pindah tab / keluar fullscreen). Hubungi Pengawas Ruang untuk membuka kunci.`;
          }
        }
      }
    } else if (pendingCheatEvents && pendingCheatEvents.length > 0) {
      for (const ev of pendingCheatEvents) {
        if (ev.clientEventId) syncedEventIds.push(ev.clientEventId);
      }
    }

    let expiresAt = attempt.expiresAt;
    if (
      newEventsInserted === 0 &&
      schedule?.proctorSettings?.autoFreezeIdleTimer &&
      attempt.status === 'IN_PROGRESS' &&
      attempt.lastHeartbeatAt
    ) {
      const gapSeconds = Math.floor((now.getTime() - attempt.lastHeartbeatAt.getTime()) / 1000);
      const idleThresh = schedule.proctorSettings.idleThresholdSeconds || 120;
      if (gapSeconds > idleThresh) {
        const compMs = (gapSeconds - 10) * 1000;
        if (compMs > 0) {
          expiresAt = new Date(attempt.expiresAt.getTime() + compMs);
        }
      }
    }

    const updatePayload: {
      lastHeartbeatAt: Date;
      cheatViolationCount: number;
      status: typeof newStatus;
      lockReason: string | null;
      expiresAt?: Date;
      lastWebcamSnapshot?: string;
      lastWebcamCapturedAt?: Date;
      ipAddress?: string;
      userAgent?: string;
      deviceInfo?: CbtClientDeviceInfo;
      heartbeatGapCount?: number;
      lastHeartbeatGapSeconds?: number;
      lockedAt?: Date | null;
    } = {
      lastHeartbeatAt: now,
      cheatViolationCount: violationCount,
      status: newStatus,
      lockReason,
      deviceInfo: mergedDeviceInfo,
      ...(ipAddress ? { ipAddress } : {}),
      ...(userAgent ? { userAgent } : {}),
      ...(expiresAt.getTime() !== attempt.expiresAt.getTime() ? { expiresAt } : {}),
      // Catat awal periode terblokir sekali saja; unlock oleh pengawas yang membersihkannya.
      ...(newStatus === 'LOCKED' && attempt.status !== 'LOCKED' ? { lockedAt: now } : {}),
    };

    if (webcamSnapshot && typeof webcamSnapshot === 'string' && webcamSnapshot.startsWith('data:image/')) {
      updatePayload.lastWebcamSnapshot = webcamSnapshot;
      updatePayload.lastWebcamCapturedAt = now;
    }

    // Guard server (default nonaktif): tandai attempt yang heartbeat-nya
    // bolong. Jawaban tetap disimpan — tujuannya agar bypass API tanpa UI
    // terlihat oleh pengawas, bukan memblokir peserta dengan jaringan buruk.
    let heartbeatGapSuspected = false;
    let heartbeatGapSeconds = 0;
    if (attempt.status === 'IN_PROGRESS') {
      const guardEnabled = await SystemParameterService.getBoolean('CBT_HEARTBEAT_GUARD_ENABLED');
      if (guardEnabled) {
        const configuredMaxGap = await SystemParameterService.getNumber('CBT_HEARTBEAT_MAX_GAP_SECONDS');
        const maxGapSeconds = Number.isFinite(configuredMaxGap) && configuredMaxGap > 0 ? configuredMaxGap : 120;
        heartbeatGapSeconds = Math.max(0, Math.floor((now.getTime() - attempt.lastHeartbeatAt.getTime()) / 1000));
        if (heartbeatGapSeconds > maxGapSeconds) {
          heartbeatGapSuspected = true;
          updatePayload.heartbeatGapCount = attempt.heartbeatGapCount + 1;
          updatePayload.lastHeartbeatGapSeconds = Math.max(attempt.lastHeartbeatGapSeconds ?? 0, heartbeatGapSeconds);
        }
      }
    }

    await cbtDb.update(cbtAttempts).set(updatePayload).where(eq(cbtAttempts.id, attemptId));

    // Rekonsiliasi timer kelompok (auto-advance bila section aktif sudah habis).
    let sectionContext = await CbtExamPortalService.getAttemptSectionContext(attemptId);
    let autoAdvanced = false;
    if (newStatus === 'IN_PROGRESS' && sectionContext.sectionsEnabled) {
      const beforeKey = attempt.currentSectionKey;
      const reconciled = await CbtExamPortalService.reconcileAttemptSections(attemptId);
      autoAdvanced = Boolean(beforeKey && reconciled.currentSectionKey && beforeKey !== reconciled.currentSectionKey);
      sectionContext = await CbtExamPortalService.getAttemptSectionContext(attemptId);
    }

    const remainingSeconds = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));

    return {
      success: true,
      status: newStatus,
      remainingSeconds,
      violationCount,
      maxCheatViolations: schedule?.proctorSettings?.maxCheatViolations ?? 3,
      isLocked: newStatus === 'LOCKED',
      lockReason,
      syncedEventIds,
      sectionsEnabled: sectionContext.sectionsEnabled,
      currentSectionKey: sectionContext.currentSectionKey,
      sectionRemainingSeconds: sectionContext.sectionRemainingSeconds,
      sections: sectionContext.sections,
      allowSectionNavigation: sectionContext.allowSectionNavigation,
      autoAdvanced,
      mustSubmit: sectionContext.mustSubmit,
      heartbeatGapSuspected,
      heartbeatGapSeconds,
    };
  }

  /**
   * Selesaikan Ujian & Auto-grading Objektif
   */
  static async finishExamAttempt(
    attemptId: number,
    pendingAnswers?: Array<{
      questionId: number;
      selectedOptionIds?: number[];
      answerText?: string;
      isDoubtful?: boolean;
      attachmentIds?: string[];
    }>,
    sessionContext?: {
      sessionToken?: string;
      deviceFingerprint?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        exam: cbtExams,
        schedule: {
          closingAt: cbtSchedules.closingAt,
          finalizedAt: cbtSchedules.finalizedAt,
          statusSesi: cbtSchedules.statusSesi,
          nilaiMax: cbtSchedules.nilaiMax,
          hasilDirilis: cbtSchedules.hasilDirilis,
        },
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      // Paket efektif attempt: snapshot attempt, fallback paket utama sesi.
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!row) {
      throw new Error('Sesi pengerjaan tidak ditemukan.');
    }

    const { attempt, exam, schedule } = row;

    await CbtExamPortalService.assertAttemptDeviceAndSession(attempt, {
      sessionToken: sessionContext?.sessionToken,
      deviceFingerprint: sessionContext?.deviceFingerprint,
      stage: 'FINISH',
      ipAddress: sessionContext?.ipAddress,
      userAgent: sessionContext?.userAgent,
    });

    if (attempt.status === 'SUBMITTED' || attempt.status === 'GRADED') {
      const questionIds = (attempt.questionOrderJson as number[]) || [];
      const questions =
        questionIds.length > 0
          ? await cbtDb
              .select({ id: cbtQuestions.id, tipeSoal: cbtQuestions.tipeSoal, bobotDefault: cbtQuestions.bobotDefault })
              .from(cbtQuestions)
              .where(inArray(cbtQuestions.id, questionIds))
          : [];
      const hasEssayQuestions = questions.some((q) => q.tipeSoal === 'ESSAY');
      const passingGrade = Number.parseFloat(exam.passingGrade) || 60.0;
      const effectiveResultVisibility =
        schedule.hasilDirilis === true
          ? 'IMMEDIATE'
          : schedule.hasilDirilis === false
            ? 'HIDDEN'
            : exam.resultVisibility;
      const finalScore = Number.parseFloat(attempt.finalScore);
      let attMaxScore = questions.reduce((acc, q) => acc + (Number.parseFloat(q.bobotDefault || '1') || 1), 0);
      if (attMaxScore <= 0) attMaxScore = 100.0;
      const scaledScore = scaleRawScoreToNilaiMax(finalScore, attMaxScore, schedule.nilaiMax);

      return {
        success: true,
        alreadySubmitted: true,
        finalScore,
        rawScore: finalScore,
        maxScore: attMaxScore,
        scaledScore,
        nilaiMax: schedule.nilaiMax ? Number.parseFloat(schedule.nilaiMax) : 100,
        passingGrade,
        isPassed: attempt.isPassed,
        hasEssayQuestions,
        resultVisibility: effectiveResultVisibility,
        showResultImmediate: effectiveResultVisibility === 'IMMEDIATE',
        disclaimer: hasEssayQuestions
          ? 'Nilai yang tercantum merupakan kalkulasi sementara untuk butir soal objektif. Nilai akhir resmi masih dapat mengalami penyesuaian setelah dosen atau pengawas menyelesaikan koreksi dan penilaian manual pada butir soal esai.'
          : 'Nilai akhir telah dihitung secara otomatis oleh sistem.',
      };
    }

    if (pendingAnswers && pendingAnswers.length > 0) {
      const flushNow = Date.now();
      const closingGraceActive = isCbtClosingGraceActive(schedule);
      if (closingGraceActive || flushNow <= attempt.expiresAt.getTime() + 120_000) {
        await CbtExamPortalService.saveAnswersBatch({
          attemptId,
          answers: pendingAnswers,
          skipHeartbeatUpdate: true,
          allowAfterExpiryGraceMs: 120_000,
          sessionToken: sessionContext?.sessionToken,
          deviceFingerprint: sessionContext?.deviceFingerprint,
          ipAddress: sessionContext?.ipAddress,
          userAgent: sessionContext?.userAgent,
        });
      }
    }

    // Ambil seluruh jawaban dan kunci soal untuk auto-grading
    const answers = await cbtDb.select().from(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, attemptId));

    const questionIds = (attempt.questionOrderJson as number[]) || [];
    const questions = await cbtDb.select().from(cbtQuestions).where(inArray(cbtQuestions.id, questionIds));

    // Ambil metadata relasi exam_questions untuk bobot & scoring_mode spesifik paket
    const examQuestionRows = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, exam.id));
    const examQMap = new Map(examQuestionRows.map((eqRow) => [eqRow.questionId, eqRow]));

    const options = await cbtDb
      .select()
      .from(cbtQuestionOptions)
      .where(inArray(cbtQuestionOptions.questionId, questionIds));

    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const correctOptionsMap = new Map<number, typeof options>();
    const allOptionsMap = new Map<number, typeof options>();

    for (const opt of options) {
      const allList = allOptionsMap.get(opt.questionId) || [];
      allList.push(opt);
      allOptionsMap.set(opt.questionId, allList);

      if (opt.isCorrect) {
        const correctList = correctOptionsMap.get(opt.questionId) || [];
        correctList.push(opt);
        correctOptionsMap.set(opt.questionId, correctList);
      }
    }

    let objectiveScore = 0;
    const now = new Date();
    const scoreUpdates: Array<{ id: number; isCorrect: boolean; scoreEarned: string }> = [];

    // Evaluasi setiap jawaban
    for (const ans of answers) {
      const q = questionMap.get(ans.questionId);
      if (!q) continue;

      let isCorrect = false;
      let scoreEarned = 0;
      const eqData = examQMap.get(q.id);
      const bobot = Number.parseFloat(eqData?.bobot || q.bobotDefault) || 1.0;
      const scoringMode = eqData?.scoringMode || q.scoringMode || 'NORMAL';

      // Evaluasi status bonus / pembatalan soal
      if (scoringMode === 'ALL_CORRECT') {
        isCorrect = true;
        scoreEarned = bobot;
      } else if (scoringMode === 'VOID') {
        isCorrect = false;
        scoreEarned = 0;
      } else if (q.tipeSoal === 'SINGLE_CHOICE' || q.tipeSoal === 'TRUE_FALSE') {
        const selectedId = (ans.selectedOptionIds as number[])?.[0];
        const correctOpts = correctOptionsMap.get(q.id) || [];
        if (selectedId && correctOpts.some((o) => o.id === selectedId)) {
          isCorrect = true;
          scoreEarned = bobot;
        }
      } else if (q.tipeSoal === 'WEIGHTED_CHOICE') {
        const selectedId = (ans.selectedOptionIds as number[])?.[0];
        const allOpts = allOptionsMap.get(q.id) || [];
        const chosen = allOpts.find((o) => o.id === selectedId);
        if (chosen) {
          scoreEarned = Number.parseFloat(chosen.scoreWeight) || 0;
          isCorrect = scoreEarned > 0;
        }
      } else if (q.tipeSoal === 'MULTIPLE_CHOICE') {
        const selectedIds = ((ans.selectedOptionIds as number[]) || []).sort();
        const correctIds = (correctOptionsMap.get(q.id) || []).map((o) => o.id).sort();
        if (
          selectedIds.length > 0 &&
          selectedIds.length === correctIds.length &&
          selectedIds.every((v, i) => v === correctIds[i])
        ) {
          isCorrect = true;
          scoreEarned = bobot;
        }
      } else if (q.tipeSoal === 'SHORT_ANSWER') {
        // Skoring kemiripan string otomatis (abaikan spasi & huruf kapital)
        const evalRes = evaluateShortAnswer(
          ans.answerText,
          q.kunciIsianSingkat as string[] | string | null | undefined,
          bobot,
        );
        isCorrect = evalRes.isCorrect;
        scoreEarned = evalRes.scoreEarned;
      }

      objectiveScore += scoreEarned;
      scoreUpdates.push({
        id: ans.id,
        isCorrect,
        scoreEarned: scoreEarned.toFixed(2),
      });
    }

    // Bulk update nilai seluruh butir jawaban dalam 1 SQL statement
    if (scoreUpdates.length > 0) {
      const updatedAtIso = now.toISOString();
      const valueTuples = scoreUpdates.map(
        (u) => sql`(${u.id}::integer, ${u.isCorrect}::boolean, ${u.scoreEarned}::numeric(5,2))`,
      );
      await cbtDb.execute(sql`
        UPDATE cbt_attempt_answers AS a
        SET
          is_correct = v.is_correct,
          score_earned = v.score_earned,
          updated_at = ${updatedAtIso}::timestamp
        FROM (VALUES ${sql.join(valueTuples, sql`, `)}) AS v(id, is_correct, score_earned)
        WHERE a.id = v.id
      `);
    }

    // Nilai esai yang sudah pernah dinilai manual tetap dipertahankan saat
    // peserta submit ulang setelah dilanjutkan pengawas.
    let existingEssayScore = 0;
    for (const ans of answers) {
      const q = questionMap.get(ans.questionId);
      if (q?.tipeSoal === 'ESSAY' && ans.graderUserId) {
        existingEssayScore += Number.parseFloat(ans.scoreEarned) || 0;
      }
    }

    const finalScore = objectiveScore + existingEssayScore;
    let attMaxScore = 0;
    for (const qId of questionIds) {
      const eqData = examQMap.get(qId);
      const q = questionMap.get(qId);
      const scMode = eqData?.scoringMode || q?.scoringMode || 'NORMAL';
      if (scMode !== 'VOID') {
        attMaxScore += Number.parseFloat(eqData?.bobot || q?.bobotDefault || '1') || 1;
      }
    }
    if (attMaxScore <= 0) attMaxScore = 100.0;
    const scaledScore = scaleRawScoreToNilaiMax(finalScore, attMaxScore, schedule.nilaiMax);
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60.0;
    const isPassed = scaledScore >= passingGrade;
    const hasManualQuestions = questions.some((q) => q.tipeSoal === 'ESSAY' || q.tipeSoal === 'SHORT_ANSWER');

    // Kunci attempt menjadi SUBMITTED
    await cbtDb
      .update(cbtAttempts)
      .set({
        status: 'SUBMITTED',
        submittedAt: now,
        objectiveScore: objectiveScore.toFixed(2),
        essayScore: existingEssayScore.toFixed(2),
        finalScore: finalScore.toFixed(2),
        isPassed,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      submittedAt: now.toISOString(),
      objectiveScore,
      essayScore: existingEssayScore,
      finalScore,
      rawScore: finalScore,
      maxScore: attMaxScore,
      scaledScore,
      nilaiMax: schedule.nilaiMax ? Number.parseFloat(schedule.nilaiMax) : 100,
      passingGrade,
      isPassed,
      hasEssayQuestions: hasManualQuestions,
      resultVisibility:
        schedule.hasilDirilis === true
          ? 'IMMEDIATE'
          : schedule.hasilDirilis === false
            ? 'HIDDEN'
            : exam.resultVisibility,
      showResultImmediate:
        schedule.hasilDirilis === true
          ? true
          : schedule.hasilDirilis === false
            ? false
            : exam.resultVisibility === 'IMMEDIATE',
      disclaimer: hasManualQuestions
        ? 'Nilai yang tercantum merupakan kalkulasi sementara untuk butir soal objektif & isian singkat. Nilai akhir resmi masih dapat mengalami penyesuaian setelah dosen atau pengawas menyelesaikan koreksi dan verifikasi manual.'
        : 'Nilai akhir telah dihitung secara otomatis oleh sistem.',
    };
  }

  /**
   * Membuka kembali akses ujian bagi peserta (reset attempt) dengan otorisasi pengawas / admin.
   * Dapat dipanggil langsung dari portal ujian jika peserta terkunci atau telah submit
   * dengan otorisasi akun Admin SIMAK atau input Token Ruang Ujian.
   */
  static async reopenAttempt({
    scheduleId,
    participantId,
    nomorPeserta,
    roomToken,
    currentUser,
    reason,
  }: {
    scheduleId: number;
    participantId?: number;
    nomorPeserta?: string;
    roomToken?: string;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    currentUser?: any;
    reason?: string;
  }) {
    // 1. Cek jadwal sesi ujian
    const [schedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, scheduleId)).limit(1);

    if (!schedule) {
      throw new Error('Jadwal sesi ujian tidak ditemukan.');
    }

    // 2. Validasi otorisasi:
    // Pengguna yang sedang login di SIMAK (admin/dosen/kaprodi/kemahasiswaan) ATAU token ruang yang valid
    const allowedRoles = ['admin', 'super_admin', 'dosen', 'kaprodi', 'kemahasiswaan'];
    const isAdminUser =
      currentUser &&
      (allowedRoles.includes(currentUser.role) ||
        (Array.isArray(currentUser.roles) && currentUser.roles.some((r: string) => allowedRoles.includes(r))));

    const isTokenValid =
      roomToken && schedule.tokenRuang && schedule.tokenRuang.trim().toUpperCase() === roomToken.trim().toUpperCase();

    if (!isAdminUser && !isTokenValid) {
      throw new Error('Otorisasi gagal: Token Ruang Ujian salah atau Anda tidak memiliki hak akses Pengawas/Admin.');
    }

    // Tentukan participantId jika nomorPeserta diberikan
    let targetParticipantId = participantId;
    if (!targetParticipantId && nomorPeserta) {
      const [p] = await cbtDb
        .select()
        .from(cbtParticipants)
        .where(
          and(
            eq(cbtParticipants.scheduleId, scheduleId),
            or(eq(cbtParticipants.nomorPeserta, nomorPeserta), eq(cbtParticipants.email, nomorPeserta)),
          ),
        )
        .limit(1);

      if (!p) {
        throw new Error(`Peserta dengan nomor/email "${nomorPeserta}" tidak ditemukan pada jadwal ini.`);
      }
      targetParticipantId = p.id;
    }

    if (!targetParticipantId) {
      throw new Error('ID atau Nomor Peserta wajib disertakan.');
    }

    // 3. Cari attempt peserta pada jadwal ini
    const [attempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.participantId, targetParticipantId)))
      .orderBy(desc(cbtAttempts.id))
      .limit(1);

    if (attempt) {
      await cbtDb.delete(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, attempt.id));
      await cbtDb.delete(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attempt.id));
      await cbtDb.delete(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    }

    const authorizedBy = isAdminUser
      ? currentUser?.nama || currentUser?.email || 'Admin SIMAK'
      : `Pengawas Ruang (${schedule.ruangan || 'Ruang CBT'})`;

    return {
      success: true,
      message: `Akses ujian berhasil dibuka kembali oleh ${authorizedBy}. ${reason ? `(Catatan: ${reason})` : ''}`,
    };
  }
}
