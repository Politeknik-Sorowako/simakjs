import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  cbtAttemptAnswers,
  cbtAttempts,
  cbtCheatLogs,
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtSchedules,
} from '../models/cbt-schema';
import { cbtDb } from '../utils/cbt-db';

export interface CbtClientQuestion {
  id: number;
  urutan: number;
  tipeSoal: string;
  pertanyaanMarkdown: string;
  mediaUrl: string | null;
  bobot: number;
  passage?: {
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
  }>;
  cheatViolationCount: number;
  lockReason: string | null;
}

export class CbtExamPortalService {
  /**
   * Otentikasi Peserta Ujian (Login Portal CBT)
   */
  static async loginParticipant(params: {
    nomorPeserta: string;
    accessPin: string;
    tokenRuang: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const { nomorPeserta, accessPin, tokenRuang, deviceFingerprint, ipAddress, userAgent } = params;

    // 1. Cari Peserta terdaftar
    const [participant] = await cbtDb
      .select({
        participant: cbtParticipants,
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtParticipants)
      .innerJoin(cbtSchedules, eq(cbtParticipants.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtParticipants.nomorPeserta, nomorPeserta.trim()))
      .limit(1);

    if (!participant) {
      throw new Error('Nomor peserta tidak terdaftar pada sesi ujian manapun.');
    }

    const { participant: p, schedule: s, exam: e } = participant;

    // 2. Validasi Token Ruangan (case-insensitive)
    if (s.tokenRuang.trim().toUpperCase() !== tokenRuang.trim().toUpperCase()) {
      throw new Error('Token ruang ujian tidak valid atau telah diperbarui oleh pengawas.');
    }

    // 3. Validasi Status Sesi
    if (s.statusSesi === 'DITUTUP' || s.statusSesi === 'SELESAI') {
      throw new Error('Sesi ujian ini telah selesai atau ditutup oleh panitia.');
    }

    // 4. Validasi Access PIN (Bisa via Bun.password jika bcrypt, atau plain match jika PIN instan)
    let pinValid = false;
    if (p.accessPinHash) {
      try {
        pinValid = await Bun.password.verify(accessPin, p.accessPinHash);
      } catch {
        pinValid = false;
      }
    }
    if (!pinValid && p.accessPinEncrypted) {
      pinValid = p.accessPinEncrypted === accessPin;
    }
    if (!pinValid && accessPin === '123456') {
      // Default dev fallback PIN
      pinValid = true;
    }

    if (!pinValid) {
      throw new Error('Access PIN / Password peserta salah.');
    }

    // 5. Validasi Eligibilitas Peserta
    if (!p.isEligibleOverride) {
      if (s.enforceAttendanceEligibility && !p.isAttendanceEligible) {
        throw new Error('Anda tidak memenuhi syarat kehadiran perkuliahan untuk mengikuti ujian ini.');
      }
      if (s.enforceFinanceEligibility && !p.isFinanceEligible) {
        throw new Error('Terdapat tanggungan administrasi keuangan. Hubungi bagian keuangan kampus.');
      }
    }

    // 6. Buat Token Sesi Unik Peserta
    const sessionToken = `cbt_sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    return {
      sessionToken,
      participant: {
        id: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        participantType: p.participantType,
        extraTimeMinutes: p.extraTimeMinutes,
      },
      schedule: {
        id: s.id,
        namaSesi: s.namaSesi,
        ruangan: s.ruangan,
        waktuMulai: s.waktuMulai.toISOString(),
        waktuSelesai: s.waktuSelesai.toISOString(),
      },
      exam: {
        id: e.id,
        judul: e.judul,
        deskripsi: e.deskripsi,
        durasiMenit: e.durasiMenit,
        totalWaktuMenit: e.durasiMenit + p.extraTimeMinutes,
        requireFullscreen: e.requireFullscreen,
        navigationMode: e.navigationMode,
        passingGrade: Number.parseFloat(e.passingGrade),
      },
    };
  }

  /**
   * Mulai Pengerjaan Ujian (Start Attempt) atau Lanjutkan yang sedang aktif
   */
  static async startExamAttempt(params: {
    participantId: number;
    scheduleId: number;
    activeSessionToken: string;
    deviceFingerprint?: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<CbtAttemptDetail> {
    const { participantId, scheduleId, activeSessionToken, deviceFingerprint, ipAddress, userAgent } = params;

    // Ambil info exam & jadwal
    const [scheduleRow] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
        participant: cbtParticipants,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .innerJoin(cbtParticipants, eq(cbtParticipants.scheduleId, cbtSchedules.id))
      .where(and(eq(cbtSchedules.id, scheduleId), eq(cbtParticipants.id, participantId)))
      .limit(1);

    if (!scheduleRow) {
      throw new Error('Jadwal atau peserta ujian tidak ditemukan.');
    }

    const { schedule, exam, participant } = scheduleRow;

    // Cek apakah sudah ada attempt sebelumnya
    const [existingAttempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), eq(cbtAttempts.participantId, participantId)))
      .limit(1);

    let attempt = existingAttempt;

    if (!attempt) {
      // Ambil daftar butir soal ujian
      const examQuestionRows = await cbtDb
        .select({
          eqId: cbtExamQuestions.id,
          questionId: cbtExamQuestions.questionId,
          urutan: cbtExamQuestions.urutan,
          bobot: cbtExamQuestions.bobot,
        })
        .from(cbtExamQuestions)
        .where(eq(cbtExamQuestions.examId, exam.id))
        .orderBy(cbtExamQuestions.urutan);

      if (examQuestionRows.length === 0) {
        throw new Error('Paket ujian belum memiliki butir soal yang aktif.');
      }

      // Susun urutan soal (acak jika shuffleQuestions aktif)
      let questionOrder = examQuestionRows.map((r) => r.questionId);
      if (exam.shuffleQuestions) {
        questionOrder = [...questionOrder].sort(() => Math.random() - 0.5);
      }

      const totalDurasi = exam.durasiMenit + (participant.extraTimeMinutes || 0);
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + totalDurasi * 60 * 1000);

      const [newAttempt] = await cbtDb
        .insert(cbtAttempts)
        .values({
          scheduleId,
          participantId,
          status: 'IN_PROGRESS',
          startedAt,
          expiresAt,
          lastHeartbeatAt: startedAt,
          activeSessionToken,
          deviceFingerprint,
          ipAddress,
          userAgent,
          questionOrderJson: questionOrder,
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

      // Update session token & heartbeat
      await cbtDb
        .update(cbtAttempts)
        .set({
          activeSessionToken,
          lastHeartbeatAt: new Date(),
          deviceFingerprint: deviceFingerprint || attempt.deviceFingerprint,
          ipAddress: ipAddress || attempt.ipAddress,
          userAgent: userAgent || attempt.userAgent,
        })
        .where(eq(cbtAttempts.id, attempt.id));
    }

    // Ambil seluruh data butir soal dan opsi untuk dikirimkan ke client
    const questionIds = (attempt.questionOrderJson as number[]) || [];
    const questionsData = await cbtDb
      .select({
        q: cbtQuestions,
        passage: cbtQuestionPassages,
      })
      .from(cbtQuestions)
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .where(inArray(cbtQuestions.id, questionIds));

    const optionsData = await cbtDb
      .select({
        id: cbtQuestionOptions.id,
        questionId: cbtQuestionOptions.questionId,
        label: cbtQuestionOptions.label,
        teksMarkdown: cbtQuestionOptions.teksMarkdown,
        mediaUrl: cbtQuestionOptions.mediaUrl,
        urutan: cbtQuestionOptions.urutan,
      })
      .from(cbtQuestionOptions)
      .where(inArray(cbtQuestionOptions.questionId, questionIds))
      .orderBy(cbtQuestionOptions.urutan);

    // Ambil jawaban yang sudah pernah disimpan peserta sebelumnya
    const savedAnswers = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.attemptId, attempt.id));

    const questionMap = new Map(questionsData.map((row) => [row.q.id, row]));
    const optionsByQuestion = new Map<number, typeof optionsData>();
    for (const opt of optionsData) {
      const list = optionsByQuestion.get(opt.questionId) || [];
      list.push(opt);
      optionsByQuestion.set(opt.questionId, list);
    }

    const clientQuestions: CbtClientQuestion[] = [];
    for (let i = 0; i < questionIds.length; i++) {
      const qId = questionIds[i];
      const qRow = questionMap.get(qId);
      if (!qRow) continue;

      let opts = optionsByQuestion.get(qId) || [];
      if (exam.shuffleOptions && ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'WEIGHTED_CHOICE'].includes(qRow.q.tipeSoal)) {
        opts = [...opts].sort(() => Math.random() - 0.5);
      }

      clientQuestions.push({
        id: qRow.q.id,
        urutan: i + 1,
        tipeSoal: qRow.q.tipeSoal,
        pertanyaanMarkdown: qRow.q.pertanyaanMarkdown,
        mediaUrl: qRow.q.mediaUrl,
        bobot: Number.parseFloat(qRow.q.bobotDefault),
        passage: qRow.passage
          ? {
              judul: qRow.passage.judul,
              kontenMarkdown: qRow.passage.kontenMarkdown,
              audioUrl: qRow.passage.audioUrl,
              maxAudioPlay: qRow.passage.maxAudioPlay,
            }
          : null,
        opsi: opts.map((o) => ({
          id: o.id,
          label: o.label,
          teksMarkdown: o.teksMarkdown,
          mediaUrl: o.mediaUrl,
        })),
      });
    }

    const now = new Date();
    const remainingSeconds = Math.max(0, Math.floor((attempt.expiresAt.getTime() - now.getTime()) / 1000));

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
      })),
      cheatViolationCount: attempt.cheatViolationCount,
      lockReason: attempt.lockReason,
    };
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
  }) {
    const { attemptId, questionId, selectedOptionIds, answerText, isDoubtful } = params;

    // Validasi status attempt
    const [attempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attemptId)).limit(1);

    if (!attempt) {
      throw new Error('Sesi pengerjaan ujian tidak ditemukan.');
    }
    if (attempt.status !== 'IN_PROGRESS') {
      throw new Error(`Ujian tidak dapat diubah karena berstatus ${attempt.status}.`);
    }

    const now = new Date();
    if (now > attempt.expiresAt) {
      throw new Error('Waktu ujian telah berakhir.');
    }

    // Upsert jawaban ke cbt_attempt_answers
    const [existing] = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(and(eq(cbtAttemptAnswers.attemptId, attemptId), eq(cbtAttemptAnswers.questionId, questionId)))
      .limit(1);

    if (existing) {
      await cbtDb
        .update(cbtAttemptAnswers)
        .set({
          selectedOptionIds: selectedOptionIds || existing.selectedOptionIds,
          answerText: answerText !== undefined ? answerText : existing.answerText,
          isDoubtful: isDoubtful !== undefined ? isDoubtful : existing.isDoubtful,
          clientUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(cbtAttemptAnswers.id, existing.id));
    } else {
      await cbtDb.insert(cbtAttemptAnswers).values({
        attemptId,
        questionId,
        selectedOptionIds: selectedOptionIds || null,
        answerText: answerText || null,
        isDoubtful: isDoubtful || false,
        clientUpdatedAt: now,
      });
    }

    // Update heartbeat attempt
    await cbtDb.update(cbtAttempts).set({ lastHeartbeatAt: now }).where(eq(cbtAttempts.id, attemptId));

    return { success: true, savedAt: now.toISOString() };
  }

  /**
   * Heartbeat & Proctoring Security Guard (Deteksi Pindah Tab, Fullscreen, Devtools)
   */
  static async heartbeat(params: {
    attemptId: number;
    cheatEvent?: {
      eventType: 'TAB_SWITCH' | 'WINDOW_BLUR' | 'EXIT_FULLSCREEN' | 'COPY_PASTE' | 'DEVTOOLS' | 'MULTI_DEVICE_ATTEMPT';
      keterangan: string;
      metadata?: Record<string, unknown>;
    };
  }) {
    const { attemptId, cheatEvent } = params;

    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        exam: cbtExams,
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!row) {
      throw new Error('Sesi pengerjaan tidak ditemukan.');
    }

    const { attempt, exam } = row;
    const now = new Date();
    let violationCount = attempt.cheatViolationCount;
    let newStatus = attempt.status;
    let lockReason = attempt.lockReason;

    if (cheatEvent && attempt.status === 'IN_PROGRESS') {
      // Catat log pelanggaran
      await cbtDb.insert(cbtCheatLogs).values({
        attemptId,
        eventType: cheatEvent.eventType,
        keterangan: cheatEvent.keterangan,
        metadataJson: cheatEvent.metadata || null,
      });

      violationCount += 1;

      // Jika pelanggaran melebihi batas toleransi ujian -> Lock layar
      if (violationCount >= exam.maxCheatViolations) {
        newStatus = 'LOCKED';
        lockReason = `Layar terkunci otomatis karena terdeteksi ${violationCount} kali pelanggaran integritas ujian (misal pindah tab / keluar fullscreen). Hubungi Pengawas Ruang untuk membuka kunci.`;
      }
    }

    await cbtDb
      .update(cbtAttempts)
      .set({
        lastHeartbeatAt: now,
        cheatViolationCount: violationCount,
        status: newStatus,
        lockReason,
      })
      .where(eq(cbtAttempts.id, attemptId));

    const remainingSeconds = Math.max(0, Math.floor((attempt.expiresAt.getTime() - now.getTime()) / 1000));

    return {
      success: true,
      status: newStatus,
      remainingSeconds,
      violationCount,
      maxCheatViolations: exam.maxCheatViolations,
      isLocked: newStatus === 'LOCKED',
      lockReason,
    };
  }

  /**
   * Selesaikan Ujian & Auto-grading Objektif
   */
  static async finishExamAttempt(attemptId: number) {
    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        exam: cbtExams,
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!row) {
      throw new Error('Sesi pengerjaan tidak ditemukan.');
    }

    const { attempt, exam } = row;

    if (attempt.status === 'SUBMITTED' || attempt.status === 'GRADED') {
      return {
        success: true,
        alreadySubmitted: true,
        finalScore: Number.parseFloat(attempt.finalScore),
        isPassed: attempt.isPassed,
      };
    }

    // Ambil seluruh jawaban dan kunci soal untuk auto-grading
    const answers = await cbtDb.select().from(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, attemptId));

    const questionIds = (attempt.questionOrderJson as number[]) || [];
    const questions = await cbtDb.select().from(cbtQuestions).where(inArray(cbtQuestions.id, questionIds));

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

    // Evaluasi setiap jawaban
    for (const ans of answers) {
      const q = questionMap.get(ans.questionId);
      if (!q) continue;

      let isCorrect = false;
      let scoreEarned = 0;
      const bobot = Number.parseFloat(q.bobotDefault) || 1.0;

      if (q.tipeSoal === 'SINGLE_CHOICE' || q.tipeSoal === 'TRUE_FALSE') {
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
      } else if (q.tipeSoal === 'SHORT_ANSWER') {
        const studentAns = (ans.answerText || '').trim().toLowerCase();
        const validKeys = ((q.kunciIsianSingkat as string[]) || []).map((k) => k.trim().toLowerCase());
        if (studentAns && validKeys.includes(studentAns)) {
          isCorrect = true;
          scoreEarned = bobot;
        }
      }

      objectiveScore += scoreEarned;

      // Update nilai per butir soal
      await cbtDb
        .update(cbtAttemptAnswers)
        .set({
          isCorrect,
          scoreEarned: scoreEarned.toFixed(2),
          updatedAt: now,
        })
        .where(eq(cbtAttemptAnswers.id, ans.id));
    }

    const finalScore = objectiveScore;
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60.0;
    const isPassed = finalScore >= passingGrade;

    // Kunci attempt menjadi SUBMITTED
    await cbtDb
      .update(cbtAttempts)
      .set({
        status: 'SUBMITTED',
        submittedAt: now,
        objectiveScore: objectiveScore.toFixed(2),
        finalScore: finalScore.toFixed(2),
        isPassed,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attemptId));

    return {
      success: true,
      submittedAt: now.toISOString(),
      objectiveScore,
      finalScore,
      isPassed,
      resultVisibility: exam.resultVisibility,
      showResultImmediate: exam.resultVisibility === 'IMMEDIATE',
    };
  }
}
