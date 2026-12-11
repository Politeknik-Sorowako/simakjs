import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  type CbtAnswerAttachment,
  cbtAttemptAnswers,
  cbtAttempts,
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtScheduleExams,
  cbtSchedules,
} from '../models/cbt-schema';
import { konversiNilai } from '../models/schema';
import { cbtDb } from '../utils/cbt-db';
import { evaluateShortAnswer, scaleRawScoreToNilaiMax } from '../utils/cbt-scoring';
import { db } from '../utils/db';
import { type KonversiRule, resolveNilaiEnvelope } from '../utils/grade-calc';
import type { CbtAttemptQuestionSnapshot } from './cbt-portal.service';

export class CbtGradingService {
  /**
   * Menghitung total bobot maksimum suatu paket ujian atau urutan butir soal tertentu
   */
  static async getExamMaxScore(examId: number, questionIds?: number[]): Promise<number> {
    if (questionIds && questionIds.length > 0) {
      const eqRows = await cbtDb
        .select({
          bobot: cbtExamQuestions.bobot,
          scoringMode: cbtExamQuestions.scoringMode,
        })
        .from(cbtExamQuestions)
        .where(and(eq(cbtExamQuestions.examId, examId), inArray(cbtExamQuestions.questionId, questionIds)));

      if (eqRows.length > 0) {
        const sum = eqRows
          .filter((r) => r.scoringMode !== 'VOID')
          .reduce((acc, r) => acc + (Number.parseFloat(r.bobot) || 1.0), 0);
        if (sum > 0) return sum;
      }

      const qRows = await cbtDb
        .select({
          bobot: cbtQuestions.bobotDefault,
          scoringMode: cbtQuestions.scoringMode,
        })
        .from(cbtQuestions)
        .where(inArray(cbtQuestions.id, questionIds));
      if (qRows.length > 0) {
        const sum = qRows
          .filter((r) => r.scoringMode !== 'VOID')
          .reduce((acc, r) => acc + (Number.parseFloat(r.bobot) || 1.0), 0);
        if (sum > 0) return sum;
      }
    }

    const [sumRow] = await cbtDb
      .select({
        total: sql<number>`coalesce(sum(case when ${cbtExamQuestions.scoringMode} != 'VOID' then ${cbtExamQuestions.bobot}::numeric else 0 end), 0)::float`,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, examId));

    if (sumRow && sumRow.total > 0) {
      return sumRow.total;
    }

    return 100.0;
  }

  /**
   * Mengambil rekapitulasi penilaian ujian untuk suatu sesi/jadwal
   */
  static async getScheduleGradingOverview(scheduleId: number) {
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
      throw new Error('Jadwal ujian tidak ditemukan.');
    }

    const { schedule, exam } = scheduleRow;

    // Ambil seluruh peserta
    const participants = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.scheduleId, scheduleId));

    // Ambil seluruh attempt yang telah disubmit atau dinilai (kolom eksplisit,
    // tanpa question_snapshot_json yang besar).
    const attempts = await cbtDb
      .select({
        id: cbtAttempts.id,
        participantId: cbtAttempts.participantId,
        status: cbtAttempts.status,
        startedAt: cbtAttempts.startedAt,
        submittedAt: cbtAttempts.submittedAt,
        questionOrderJson: cbtAttempts.questionOrderJson,
        objectiveScore: cbtAttempts.objectiveScore,
        essayScore: cbtAttempts.essayScore,
        finalScore: cbtAttempts.finalScore,
        isPassed: cbtAttempts.isPassed,
        examId: cbtAttempts.examId,
        examLabelSnapshot: cbtAttempts.examLabelSnapshot,
      })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.scheduleId, scheduleId));

    const attemptMap = new Map(attempts.map((a) => [a.participantId, a]));

    // Cek soal esai yang butuh penilaian manual
    const attemptIds = attempts.map((a) => a.id);
    const pendingEssayMap = new Map<number, number>();

    if (attemptIds.length > 0) {
      const essayCounts = await cbtDb
        .select({
          attemptId: cbtAttemptAnswers.attemptId,
          count: sql<number>`count(*)::int`,
        })
        .from(cbtAttemptAnswers)
        .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
        .where(
          and(
            inArray(cbtAttemptAnswers.attemptId, attemptIds),
            eq(cbtQuestions.tipeSoal, 'ESSAY'),
            sql`${cbtAttemptAnswers.graderUserId} IS NULL`,
          ),
        )
        .groupBy(cbtAttemptAnswers.attemptId);

      for (const row of essayCounts) {
        pendingEssayMap.set(row.attemptId, row.count);
      }
    }

    // Hitung bobot maksimal tiap paket (kecualikan butir VOID). Sesi multi-paket
    // memakai bobot paket masing-masing peserta.
    const schedulePackages = await cbtDb
      .select({
        examId: cbtScheduleExams.examId,
        label: cbtScheduleExams.label,
        passingGrade: cbtScheduleExams.passingGrade,
      })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, scheduleId))
      .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id);

    const relevantExamIds = Array.from(
      new Set<number>([
        exam.id,
        ...schedulePackages.map((pkg) => pkg.examId),
        ...attempts.map((a) => a.examId ?? exam.id),
      ]),
    );

    const examQuestions = await cbtDb
      .select({
        examId: cbtExamQuestions.examId,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.examId, relevantExamIds));

    const questionWeightMapByExam = new Map<number, Map<number, number>>();
    const defaultMaxScoreByExam = new Map<number, number>();
    for (const eqRow of examQuestions) {
      const map = questionWeightMapByExam.get(eqRow.examId) || new Map<number, number>();
      if (eqRow.scoringMode !== 'VOID') {
        map.set(eqRow.questionId, Number.parseFloat(eqRow.bobot) || 1.0);
      }
      questionWeightMapByExam.set(eqRow.examId, map);
    }
    for (const [examId, map] of questionWeightMapByExam) {
      let total = 0;
      for (const w of map.values()) total += w;
      defaultMaxScoreByExam.set(examId, total > 0 ? total : 100.0);
    }
    const defaultMaxScore = defaultMaxScoreByExam.get(exam.id) ?? 100.0;

    const packageLabelByExamId = new Map(schedulePackages.map((pkg) => [pkg.examId, pkg.label] as const));
    const packagePassingByExamId = new Map(schedulePackages.map((pkg) => [pkg.examId, pkg.passingGrade] as const));
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60;

    // Dapatkan skala aktif SIMAK (0-10 vs 0-100)
    let simakScaleMax = 100;
    try {
      const simakRules = (await db
        .select()
        .from(konversiNilai)
        .where(isNull(konversiNilai.programStudiId))) as KonversiRule[];
      const envelope = resolveNilaiEnvelope(simakRules);
      simakScaleMax = envelope.max;
    } catch {
      simakScaleMax = 100;
    }

    // Deteksi Sesi Lanjutan (Remedial / Susulan) & Ambil Nilai Sesi Induk
    const parentScheduleId = schedule.proctorSettings?.parentScheduleId;
    const sessionType =
      schedule.proctorSettings?.sessionType ||
      (schedule.namaSesi.toLowerCase().includes('remedial')
        ? 'REMEDIAL'
        : schedule.namaSesi.toLowerCase().includes('susulan')
          ? 'SUSULAN'
          : 'REGULAR');

    const prevScoreMap = new Map<string, number>();
    let parentNilaiMax: number | null = null;
    if (parentScheduleId) {
      const [parentScheduleRow] = await cbtDb
        .select({ nilaiMax: cbtSchedules.nilaiMax })
        .from(cbtSchedules)
        .where(eq(cbtSchedules.id, parentScheduleId))
        .limit(1);
      parentNilaiMax = parentScheduleRow?.nilaiMax ? Number.parseFloat(parentScheduleRow.nilaiMax) : null;

      const parentParticipants = await cbtDb
        .select({
          participant: cbtParticipants,
          attempt: cbtAttempts,
        })
        .from(cbtParticipants)
        .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
        .where(eq(cbtParticipants.scheduleId, parentScheduleId));

      for (const pa of parentParticipants) {
        if (pa.attempt && pa.attempt.finalScore !== null) {
          const raw = Number.parseFloat(pa.attempt.finalScore);
          const scaled = scaleRawScoreToNilaiMax(raw, defaultMaxScore, parentNilaiMax);
          if (pa.participant.nomorPeserta) prevScoreMap.set(pa.participant.nomorPeserta, scaled);
          if (pa.participant.email) prevScoreMap.set(pa.participant.email, scaled);
          if (pa.participant.userId) prevScoreMap.set(`user_${pa.participant.userId}`, scaled);
        }
      }
    }

    let totalScaledScore = 0;
    let gradedCount = 0;
    let passCount = 0;
    let failCount = 0;
    let highestScore = 0;
    let lowestScore = 100;
    let improvedCount = 0;
    let declinedCount = 0;
    let unchangedCount = 0;

    const results = participants.map((p) => {
      const att = attemptMap.get(p.id);
      const effectiveExamId = att?.examId ?? p.examId ?? exam.id;
      const questionWeightMap = questionWeightMapByExam.get(effectiveExamId) ?? new Map<number, number>();
      const participantDefaultMaxScore = defaultMaxScoreByExam.get(effectiveExamId) ?? 100.0;
      const pkgPassing = packagePassingByExamId.get(effectiveExamId);
      const passingGrade = pkgPassing ? Number.parseFloat(pkgPassing) : Number.parseFloat(exam.passingGrade) || 60;
      const examLabel =
        att?.examLabelSnapshot ??
        packageLabelByExamId.get(effectiveExamId) ??
        (schedulePackages.length === 0 ? 'Utama' : null);

      let previousScaledScore: number | null = null;
      if (parentScheduleId) {
        previousScaledScore =
          prevScoreMap.get(p.nomorPeserta) ??
          (p.email ? prevScoreMap.get(p.email) : null) ??
          (p.userId ? prevScoreMap.get(`user_${p.userId}`) : null) ??
          null;
      }

      if (!att) {
        return {
          participantId: p.id,
          nomorPeserta: p.nomorPeserta,
          namaLengkap: p.namaLengkap,
          tipePeserta: p.participantType,
          email: p.email,
          examId: p.examId ?? exam.id,
          examLabel: packageLabelByExamId.get(p.examId ?? exam.id) ?? (schedulePackages.length === 0 ? 'Utama' : null),
          status: 'NOT_STARTED',
          attemptId: null,
          objectiveScore: null,
          essayScore: null,
          finalScore: null,
          rawScore: null,
          maxScore: participantDefaultMaxScore,
          scaledScore: null,
          previousScaledScore,
          scoreDelta: null,
          scoreTrend: null,
          isPassed: null,
          pendingEssayCount: 0,
          submittedAt: null,
        };
      }

      const rawFinal = att.finalScore ? Number.parseFloat(att.finalScore) : null;
      const obj = att.objectiveScore ? Number.parseFloat(att.objectiveScore) : null;
      const essay = att.essayScore ? Number.parseFloat(att.essayScore) : null;
      const pendingEssays = pendingEssayMap.get(att.id) || 0;

      const qOrders = (att.questionOrderJson as number[]) || [];
      let participantMaxScore = participantDefaultMaxScore;
      if (qOrders.length > 0 && questionWeightMap.size > 0) {
        let sumQ = 0;
        for (const qId of qOrders) {
          sumQ += questionWeightMap.get(qId) || 0;
        }
        if (sumQ > 0) participantMaxScore = sumQ;
      }

      const scaled =
        rawFinal !== null && participantMaxScore > 0
          ? scaleRawScoreToNilaiMax(rawFinal, participantMaxScore, schedule.nilaiMax)
          : null;

      const isPassed = scaled !== null ? scaled >= passingGrade : att.isPassed;

      let scoreDelta: number | null = null;
      let scoreTrend: 'UP' | 'DOWN' | 'SAME' | null = null;
      if (scaled !== null && previousScaledScore !== null) {
        scoreDelta = Number((scaled - previousScaledScore).toFixed(2));
        if (scoreDelta > 0) {
          scoreTrend = 'UP';
          improvedCount++;
        } else if (scoreDelta < 0) {
          scoreTrend = 'DOWN';
          declinedCount++;
        } else {
          scoreTrend = 'SAME';
          unchangedCount++;
        }
      }

      if (scaled !== null && (att.status === 'SUBMITTED' || att.status === 'GRADED')) {
        totalScaledScore += scaled;
        gradedCount++;
        if (scaled > highestScore) highestScore = scaled;
        if (scaled < lowestScore) lowestScore = scaled;
        if (isPassed) passCount++;
        else failCount++;
      }

      return {
        participantId: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        tipePeserta: p.participantType,
        email: p.email,
        examId: effectiveExamId,
        examLabel,
        status: att.status,
        attemptId: att.id,
        objectiveScore: obj,
        essayScore: essay,
        finalScore: rawFinal,
        rawScore: rawFinal,
        maxScore: participantMaxScore,
        scaledScore: scaled,
        previousScaledScore,
        scoreDelta,
        scoreTrend,
        isPassed,
        pendingEssayCount: pendingEssays,
        submittedAt: att.submittedAt?.toISOString() || null,
      };
    });

    const averageScore = gradedCount > 0 ? Number((totalScaledScore / gradedCount).toFixed(2)) : 0;
    const passRate = gradedCount > 0 ? Number(((passCount / gradedCount) * 100).toFixed(1)) : 0;

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
        examJudul: exam.judul,
        passingGrade,
        nilaiMax: schedule.nilaiMax ? Number.parseFloat(schedule.nilaiMax) : 100,
        hasilDirilis: schedule.hasilDirilis,
        contextType: exam.contextType,
        kelasKuliahId: schedule.kelasKuliahId,
        komponenNilaiId: schedule.komponenNilaiId,
        subKomponenNilaiId: schedule.subKomponenNilaiId,
        maxScore: defaultMaxScore,
        simakScaleMax,
        parentScheduleId: parentScheduleId || null,
        parentScheduleName: schedule.proctorSettings?.parentScheduleName || null,
        sessionType,
      },
      packages: schedulePackages.map((pkg) => ({
        examId: pkg.examId,
        label: pkg.label,
        passingGrade: pkg.passingGrade ? Number.parseFloat(pkg.passingGrade) : null,
        pesertaCount: participants.filter((p) => (p.examId ?? exam.id) === pkg.examId).length,
      })),
      statistics: {
        totalParticipants: participants.length,
        submittedCount: attempts.filter((a) => a.status === 'SUBMITTED' || a.status === 'GRADED').length,
        averageScore,
        highestScore: gradedCount > 0 ? highestScore : 0,
        lowestScore: gradedCount > 0 ? lowestScore : 0,
        passCount,
        failCount,
        passRate,
        isRemedial: sessionType === 'REMEDIAL',
        remedialStats:
          parentScheduleId || sessionType === 'REMEDIAL'
            ? {
                improvedCount,
                declinedCount,
                unchangedCount,
              }
            : null,
      },
      results,
    };
  }

  /**
   * Mengambil scheduleId dari sebuah attempt answer (untuk otorisasi grading).
   */
  static async getScheduleIdByAnswerId(attemptAnswerId: number): Promise<number> {
    const [row] = await cbtDb
      .select({ scheduleId: cbtAttempts.scheduleId })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtAttempts, eq(cbtAttemptAnswers.attemptId, cbtAttempts.id))
      .where(eq(cbtAttemptAnswers.id, attemptAnswerId))
      .limit(1);
    if (!row) throw new Error('Jawaban tidak ditemukan.');
    return row.scheduleId;
  }

  /**
   * Mengambil daftar lembar jawaban esai yang perlu dikoreksi
   */
  static async getPendingEssaysForGrading(scheduleId: number, questionId?: number) {
    const [schedule] = await cbtDb
      .select({ examId: cbtSchedules.examId })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    const attempts = await cbtDb
      .select({ id: cbtAttempts.id, examId: cbtAttempts.examId })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.scheduleId, scheduleId));

    const attemptIds = attempts.map((a) => a.id);
    if (attemptIds.length === 0) return [];

    // Sesi multi-paket: soal esai tiap attempt berasal dari paket attempt itu
    // sendiri (snapshot `exam_id`), bukan dari paket utama sesi.
    const attemptExamPairs = attempts
      .map((attempt) => ({
        attemptId: attempt.id,
        examId: attempt.examId ?? schedule?.examId ?? null,
      }))
      .filter((pair): pair is { attemptId: number; examId: number } => Boolean(pair.examId));

    const distinctExamIds = Array.from(new Set(attemptExamPairs.map((pair) => pair.examId)));

    // Pastikan setiap pasangan (attempt × soal esai/isian singkat) memiliki baris
    // jawaban, termasuk yang dikosongkan peserta. Tanpa baris ini, lembar jawaban
    // kosong tidak pernah muncul sehingga pemeriksa tidak bisa memberi skor.
    if (distinctExamIds.length > 0) {
      const essayQuestionsByExam = new Map<number, number[]>();
      const essayQuestionRows = await cbtDb
        .select({ examId: cbtExamQuestions.examId, questionId: cbtExamQuestions.questionId })
        .from(cbtExamQuestions)
        .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
        .where(
          and(
            inArray(cbtExamQuestions.examId, distinctExamIds),
            inArray(cbtQuestions.tipeSoal, ['ESSAY', 'SHORT_ANSWER']),
            questionId ? eq(cbtExamQuestions.questionId, questionId) : undefined,
          ),
        );

      for (const row of essayQuestionRows) {
        const list = essayQuestionsByExam.get(row.examId) || [];
        list.push(row.questionId);
        essayQuestionsByExam.set(row.examId, list);
      }

      const pairs = attemptExamPairs.flatMap((pair) =>
        (essayQuestionsByExam.get(pair.examId) || []).map((question) => ({
          attemptId: pair.attemptId,
          questionId: question,
        })),
      );

      // Batch insert idempoten: unique (attempt_id, question_id) mencegah duplikat.
      for (let i = 0; i < pairs.length; i += 500) {
        await cbtDb
          .insert(cbtAttemptAnswers)
          .values(pairs.slice(i, i + 500))
          .onConflictDoNothing({
            target: [cbtAttemptAnswers.attemptId, cbtAttemptAnswers.questionId],
          });
      }
    }

    const conditions = [
      inArray(cbtAttemptAnswers.attemptId, attemptIds),
      inArray(cbtQuestions.tipeSoal, ['ESSAY', 'SHORT_ANSWER']),
    ];

    if (questionId) {
      conditions.push(eq(cbtAttemptAnswers.questionId, questionId));
    }

    const rows = await cbtDb
      .select({
        answerId: cbtAttemptAnswers.id,
        attemptId: cbtAttemptAnswers.attemptId,
        questionId: cbtAttemptAnswers.questionId,
        answerText: cbtAttemptAnswers.answerText,
        attachmentUrl: cbtAttemptAnswers.attachmentUrl,
        attachmentsJson: cbtAttemptAnswers.attachmentsJson,
        scoreEarned: cbtAttemptAnswers.scoreEarned,
        graderUserId: cbtAttemptAnswers.graderUserId,
        graderFeedback: cbtAttemptAnswers.graderFeedback,
        clientUpdatedAt: cbtAttemptAnswers.clientUpdatedAt,
        pertanyaanMarkdown: cbtQuestions.pertanyaanMarkdown,
        tipeSoal: cbtQuestions.tipeSoal,
        kunciIsianSingkat: cbtQuestions.kunciIsianSingkat,
        bobotDefault: cbtQuestions.bobotDefault,
        pedomanPenskoranMarkdown: cbtQuestions.pedomanPenskoranMarkdown,
        participantId: cbtAttempts.participantId,
        participantName: cbtParticipants.namaLengkap,
        nomorPeserta: cbtParticipants.nomorPeserta,
        attemptExamId: cbtAttempts.examId,
        attemptExamLabel: cbtAttempts.examLabelSnapshot,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .innerJoin(cbtAttempts, eq(cbtAttemptAnswers.attemptId, cbtAttempts.id))
      .innerJoin(cbtParticipants, eq(cbtAttempts.participantId, cbtParticipants.id))
      .where(and(...conditions))
      .orderBy(cbtParticipants.nomorPeserta, cbtQuestions.id);

    const packageRows = await cbtDb
      .select({ examId: cbtScheduleExams.examId, label: cbtScheduleExams.label })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, scheduleId))
      .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id);
    const packageLabelByExamId = new Map(packageRows.map((pkg) => [pkg.examId, pkg.label] as const));

    // Nomor urut butir & bobot per paket (bisa berbeda antar paket pada sesi multi-paket).
    const examQuestionRows =
      distinctExamIds.length > 0
        ? await cbtDb
            .select({
              examId: cbtExamQuestions.examId,
              questionId: cbtExamQuestions.questionId,
              urutan: cbtExamQuestions.urutan,
              bobot: cbtExamQuestions.bobot,
            })
            .from(cbtExamQuestions)
            .where(inArray(cbtExamQuestions.examId, distinctExamIds))
        : [];
    const examQuestionMeta = new Map<string, { urutan: number; bobot: number }>();
    for (const eqRow of examQuestionRows) {
      examQuestionMeta.set(`${eqRow.examId}:${eqRow.questionId}`, {
        urutan: eqRow.urutan,
        bobot: Number.parseFloat(eqRow.bobot) || 0,
      });
    }

    return rows.map((r) => {
      const effectiveExamId = r.attemptExamId ?? schedule?.examId ?? null;
      const meta = effectiveExamId ? examQuestionMeta.get(`${effectiveExamId}:${r.questionId}`) : undefined;
      const maxBobot = meta && meta.bobot > 0 ? meta.bobot : Number.parseFloat(r.bobotDefault) || 10.0;
      let similarity: number | null = null;
      let bestKey: string | null = null;

      if (r.tipeSoal === 'SHORT_ANSWER') {
        const evalRes = evaluateShortAnswer(
          r.answerText,
          r.kunciIsianSingkat as string[] | string | null | undefined,
          maxBobot,
        );
        similarity = Math.round(evalRes.similarity * 100);
        bestKey = evalRes.bestMatchedKey;
      }

      return {
        answerId: r.answerId,
        attemptId: r.attemptId,
        participantName: r.participantName,
        nomorPeserta: r.nomorPeserta,
        examId: r.attemptExamId ?? schedule?.examId ?? null,
        examLabel:
          r.attemptExamLabel ??
          (r.attemptExamId ? (packageLabelByExamId.get(r.attemptExamId) ?? null) : (packageRows[0]?.label ?? null)),
        questionId: r.questionId,
        nomorSoal: meta?.urutan ?? null,
        tipeSoal: r.tipeSoal,
        kunciIsianSingkat: r.kunciIsianSingkat,
        similarityPercentage: similarity,
        bestMatchedKey: bestKey,
        pertanyaanMarkdown: r.pertanyaanMarkdown,
        rubrikPenskoran: r.pedomanPenskoranMarkdown,
        maxBobot,
        answerText: r.answerText || '',
        attachmentUrl: r.attachmentUrl,
        attachments: (r.attachmentsJson as CbtAnswerAttachment[] | null) || [],
        currentScore: r.scoreEarned ? Number.parseFloat(r.scoreEarned) : 0,
        graderFeedback: r.graderFeedback,
        isGraded: r.graderUserId !== null,
      };
    });
  }

  /**
   * Menghitung ulang total nilai satu attempt dari seluruh jawaban yang tersimpan.
   * Dipakai oleh penilaian esai tunggal maupun impor batch.
   */
  static async recalculateAttemptScore(attemptId: number, now: Date = new Date()) {
    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtAttempts)
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(eq(cbtAttempts.id, attemptId))
      .limit(1);

    if (!row) {
      throw new Error('Attempt tidak ditemukan.');
    }

    const { attempt, schedule, exam } = row;

    const allAnswers = await cbtDb
      .select({
        scoreEarned: cbtAttemptAnswers.scoreEarned,
        graderUserId: cbtAttemptAnswers.graderUserId,
        tipeSoal: cbtQuestions.tipeSoal,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .where(eq(cbtAttemptAnswers.attemptId, attempt.id));

    let totalObjectiveScore = 0;
    let totalEssayScore = 0;
    let allEssaysGraded = true;
    let hasObjectiveAnswers = false;

    for (const ans of allAnswers) {
      const earned = Number.parseFloat(ans.scoreEarned) || 0;
      if (ans.tipeSoal === 'ESSAY') {
        totalEssayScore += earned;
        if (!ans.graderUserId) {
          allEssaysGraded = false;
        }
      } else {
        totalObjectiveScore += earned;
        hasObjectiveAnswers = true;
      }
    }

    if (!hasObjectiveAnswers && attempt.objectiveScore) {
      totalObjectiveScore = Number.parseFloat(attempt.objectiveScore) || 0;
    }

    const finalScore = totalObjectiveScore + totalEssayScore;
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60.0;

    const examMaxScore = await CbtGradingService.getExamMaxScore(
      exam.id,
      (attempt.questionOrderJson as number[]) || undefined,
    );
    const scaledScore = scaleRawScoreToNilaiMax(finalScore, examMaxScore, schedule.nilaiMax);
    const isPassed = scaledScore >= passingGrade;
    const newStatus = allEssaysGraded ? 'GRADED' : attempt.status;

    await cbtDb
      .update(cbtAttempts)
      .set({
        objectiveScore: totalObjectiveScore.toFixed(2),
        essayScore: totalEssayScore.toFixed(2),
        finalScore: finalScore.toFixed(2),
        isPassed,
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attempt.id));

    return {
      attemptId: attempt.id,
      essayScore: totalEssayScore,
      finalScore,
      rawScore: finalScore,
      maxScore: examMaxScore,
      scaledScore,
      isPassed,
      status: newStatus,
    };
  }

  /**
   * Memberi nilai untuk butir jawaban esai
   */
  static async gradeEssayAnswer(params: {
    attemptAnswerId: number;
    graderUserId: number;
    score: number;
    feedback?: string;
  }) {
    const { attemptAnswerId, graderUserId, score, feedback } = params;

    const [row] = await cbtDb
      .select({
        answer: cbtAttemptAnswers,
        question: cbtQuestions,
        attempt: cbtAttempts,
        exam: cbtExams,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .innerJoin(cbtAttempts, eq(cbtAttemptAnswers.attemptId, cbtAttempts.id))
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(eq(cbtAttemptAnswers.id, attemptAnswerId))
      .limit(1);

    if (!row) {
      throw new Error('Jawaban tidak ditemukan.');
    }

    const { question, attempt, exam } = row;

    // Ambil bobot spesifik paket jika dikustomisasi pada relasi exam_questions
    const [examQuestion] = await cbtDb
      .select({ bobot: cbtExamQuestions.bobot })
      .from(cbtExamQuestions)
      .where(and(eq(cbtExamQuestions.examId, exam.id), eq(cbtExamQuestions.questionId, question.id)))
      .limit(1);

    const maxBobot = Number.parseFloat(examQuestion?.bobot || question.bobotDefault) || 10.0;

    if (score < 0 || score > maxBobot) {
      throw new Error(`Skor harus berada di rentang 0 sampai ${maxBobot}.`);
    }

    const now = new Date();

    await cbtDb
      .update(cbtAttemptAnswers)
      .set({
        scoreEarned: score.toFixed(2),
        isCorrect: score > 0,
        graderUserId,
        graderFeedback: feedback || null,
        updatedAt: now,
      })
      .where(eq(cbtAttemptAnswers.id, attemptAnswerId));

    const recalculated = await CbtGradingService.recalculateAttemptScore(attempt.id, now);

    return {
      success: true,
      attemptAnswerId,
      score,
      feedback: feedback || null,
      essayScore: recalculated.essayScore,
      finalScore: recalculated.finalScore,
      rawScore: recalculated.finalScore,
      maxScore: recalculated.maxScore,
      scaledScore: recalculated.scaledScore,
      isPassed: recalculated.isPassed,
      status: recalculated.status,
    };
  }

  /**
   * Impor skor esai secara batch (maks. 500 baris per request).
   * Tiap baris diproses individual: baris tidak valid dilaporkan tanpa
   * membatalkan baris lain (partial success). Attempt terdampak dihitung
   * ulang sekali saja agar tetap cepat.
   */
  static async batchGradeEssayAnswers(params: {
    scheduleId: number;
    graderUserId: number;
    items: Array<{ attemptAnswerId: number; score: number; feedback?: string }>;
  }) {
    const { scheduleId, graderUserId, items } = params;

    if (items.length === 0) {
      return { successCount: 0, errors: [] as Array<{ line: number; error: string }> };
    }
    if (items.length > 500) {
      throw new Error('Maksimal 500 baris skor per permintaan impor.');
    }

    const uniqueIds = Array.from(new Set(items.map((item) => item.attemptAnswerId)));
    const rows = await cbtDb
      .select({
        answer: cbtAttemptAnswers,
        question: cbtQuestions,
        attempt: cbtAttempts,
        exam: cbtExams,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .innerJoin(cbtAttempts, eq(cbtAttemptAnswers.attemptId, cbtAttempts.id))
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(and(inArray(cbtAttemptAnswers.id, uniqueIds), eq(cbtAttempts.scheduleId, scheduleId)));

    const rowById = new Map(rows.map((row) => [row.answer.id, row]));

    const examIds = Array.from(new Set(rows.map((row) => row.exam.id)));
    const weightRows =
      examIds.length > 0
        ? await cbtDb
            .select({
              examId: cbtExamQuestions.examId,
              questionId: cbtExamQuestions.questionId,
              bobot: cbtExamQuestions.bobot,
            })
            .from(cbtExamQuestions)
            .where(inArray(cbtExamQuestions.examId, examIds))
        : [];
    const weightByExamQuestion = new Map<string, number>();
    for (const weightRow of weightRows) {
      weightByExamQuestion.set(`${weightRow.examId}:${weightRow.questionId}`, Number.parseFloat(weightRow.bobot) || 0);
    }

    const now = new Date();
    const touchedAttemptIds = new Set<number>();
    const errors: Array<{ line: number; error: string }> = [];
    let successCount = 0;

    for (const [index, item] of items.entries()) {
      const line = index + 2; // baris 1 = header pada berkas impor
      const row = rowById.get(item.attemptAnswerId);
      if (!row) {
        errors.push({ line, error: `Jawaban ID ${item.attemptAnswerId} tidak ditemukan pada sesi ini.` });
        continue;
      }

      const examWeight = weightByExamQuestion.get(`${row.exam.id}:${row.question.id}`);
      const maxBobot =
        (examWeight && examWeight > 0 ? examWeight : Number.parseFloat(row.question.bobotDefault)) || 10.0;
      if (!Number.isFinite(item.score) || item.score < 0 || item.score > maxBobot) {
        errors.push({ line, error: `Skor harus berada di rentang 0 sampai ${maxBobot}.` });
        continue;
      }

      await cbtDb
        .update(cbtAttemptAnswers)
        .set({
          scoreEarned: item.score.toFixed(2),
          isCorrect: item.score > 0,
          graderUserId,
          graderFeedback: item.feedback || null,
          updatedAt: now,
        })
        .where(eq(cbtAttemptAnswers.id, item.attemptAnswerId));

      touchedAttemptIds.add(row.attempt.id);
      successCount++;
    }

    for (const attemptId of touchedAttemptIds) {
      await CbtGradingService.recalculateAttemptScore(attemptId, now);
    }

    return { successCount, errors };
  }

  /**
   * Menghitung ulang nilai ujian untuk seluruh attempt yang sudah submit/graded pada sebuah jadwal
   */
  static async regradeScheduleAttempts(
    scheduleId: number,
    options?: { grantFullPointsToAllQuestionIds?: number[]; reason?: string },
  ) {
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
      throw new Error('Jadwal ujian tidak ditemukan.');
    }

    const { schedule, exam } = scheduleRow;
    const bonusQIds = new Set(options?.grantFullPointsToAllQuestionIds || []);

    const attempts = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(and(eq(cbtAttempts.scheduleId, scheduleId), inArray(cbtAttempts.status, ['SUBMITTED', 'GRADED'])));

    if (attempts.length === 0) {
      return {
        success: true,
        scheduleId,
        regradedCount: 0,
        scoreChangedCount: 0,
        message: 'Tidak ada lembar jawaban peserta yang perlu dihitung ulang.',
      };
    }

    const attemptIds = attempts.map((a) => a.id);

    // Sesi multi-paket: setiap attempt dinilai dengan bobot, scoring mode, dan
    // passing grade paketnya sendiri.
    const attemptExamIds = Array.from(new Set(attempts.map((att) => att.examId ?? exam.id)));
    const examQuestionRows = await cbtDb
      .select({
        examId: cbtExamQuestions.examId,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.examId, attemptExamIds));

    const examQMapByExam = new Map<number, Map<number, (typeof examQuestionRows)[number]>>();
    for (const eqRow of examQuestionRows) {
      const map = examQMapByExam.get(eqRow.examId) || new Map<number, (typeof examQuestionRows)[number]>();
      map.set(eqRow.questionId, eqRow);
      examQMapByExam.set(eqRow.examId, map);
    }

    const [schedulePackages, attemptExamRows] = await Promise.all([
      cbtDb
        .select({ examId: cbtScheduleExams.examId, passingGrade: cbtScheduleExams.passingGrade })
        .from(cbtScheduleExams)
        .where(eq(cbtScheduleExams.scheduleId, scheduleId)),
      cbtDb
        .select({ id: cbtExams.id, passingGrade: cbtExams.passingGrade })
        .from(cbtExams)
        .where(inArray(cbtExams.id, attemptExamIds)),
    ]);
    const packagePassingByExamId = new Map(schedulePackages.map((pkg) => [pkg.examId, pkg.passingGrade] as const));
    const examPassingById = new Map(attemptExamRows.map((row) => [row.id, row.passingGrade] as const));

    const answers = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(inArray(cbtAttemptAnswers.attemptId, attemptIds));

    const questionIds = Array.from(new Set(answers.map((ans) => ans.questionId)));
    const questions =
      questionIds.length > 0
        ? await cbtDb.select().from(cbtQuestions).where(inArray(cbtQuestions.id, questionIds))
        : [];
    const questionOptions =
      questionIds.length > 0
        ? await cbtDb.select().from(cbtQuestionOptions).where(inArray(cbtQuestionOptions.questionId, questionIds))
        : [];

    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const correctOptionsMap = new Map<number, typeof questionOptions>();
    const allOptionsMap = new Map<number, typeof questionOptions>();

    for (const opt of questionOptions) {
      const allList = allOptionsMap.get(opt.questionId) || [];
      allList.push(opt);
      allOptionsMap.set(opt.questionId, allList);

      if (opt.isCorrect) {
        const correctList = correctOptionsMap.get(opt.questionId) || [];
        correctList.push(opt);
        correctOptionsMap.set(opt.questionId, correctList);
      }
    }

    const answersByAttempt = new Map<number, typeof answers>();
    for (const ans of answers) {
      const list = answersByAttempt.get(ans.attemptId) || [];
      list.push(ans);
      answersByAttempt.set(ans.attemptId, list);
    }

    let regradedCount = 0;
    let scoreChangedCount = 0;
    const now = new Date();

    for (const att of attempts) {
      const attExamId = att.examId ?? exam.id;
      const examQMap = examQMapByExam.get(attExamId) ?? new Map<number, (typeof examQuestionRows)[number]>();
      const pkgPassing = packagePassingByExamId.get(attExamId);
      const passingGrade = pkgPassing
        ? Number.parseFloat(pkgPassing)
        : Number.parseFloat(examPassingById.get(attExamId) ?? exam.passingGrade) || 60.0;
      const attAnswers = answersByAttempt.get(att.id) || [];
      let objectiveScore = 0;
      let totalEssayScore = 0;
      let allEssaysGraded = true;

      for (const ans of attAnswers) {
        const q = questionMap.get(ans.questionId);
        if (!q) continue;

        const eqMeta = examQMap.get(q.id);
        const scoringMode = eqMeta?.scoringMode || q.scoringMode || 'NORMAL';
        const bobot = Number.parseFloat(eqMeta?.bobot || q.bobotDefault) || 1.0;

        if (q.tipeSoal === 'ESSAY') {
          let scoreEarned = Number.parseFloat(ans.scoreEarned) || 0;
          if (scoringMode === 'ALL_CORRECT' || bonusQIds.has(q.id)) {
            scoreEarned = bobot;
          } else if (scoringMode === 'VOID') {
            scoreEarned = 0;
          }
          totalEssayScore += scoreEarned;
          if (!ans.graderUserId && scoringMode === 'NORMAL' && !bonusQIds.has(q.id)) {
            allEssaysGraded = false;
          }
          continue;
        }

        let isCorrect = false;
        let scoreEarned = 0;

        if (scoringMode === 'ALL_CORRECT' || bonusQIds.has(q.id)) {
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
          // Jika dosen sudah mengoreksi secara manual, pertahankan skor manual dosen
          if (ans.graderUserId) {
            scoreEarned = Number.parseFloat(ans.scoreEarned) || 0;
            isCorrect = scoreEarned > 0;
          } else {
            // Gunakan skoring kemiripan string otomatis terhadap kumpulan alternatif kunci
            const result = evaluateShortAnswer(
              ans.answerText,
              q.kunciIsianSingkat as string[] | string | null | undefined,
              bobot,
            );
            scoreEarned = result.scoreEarned;
            isCorrect = result.isCorrect;
          }
        }

        objectiveScore += scoreEarned;

        const prevScore = Number.parseFloat(ans.scoreEarned) || 0;
        if (Math.abs(prevScore - scoreEarned) > 0.001 || ans.isCorrect !== isCorrect) {
          await cbtDb
            .update(cbtAttemptAnswers)
            .set({
              isCorrect,
              scoreEarned: scoreEarned.toFixed(2),
              updatedAt: now,
            })
            .where(eq(cbtAttemptAnswers.id, ans.id));
        }
      }

      const finalScore = objectiveScore + totalEssayScore;
      const qOrders = (att.questionOrderJson as number[]) || [];
      let attMaxScore = 0;
      for (const qId of qOrders) {
        const q = questionMap.get(qId);
        const eqMeta = examQMap.get(qId);
        const scMode = eqMeta?.scoringMode || q?.scoringMode || 'NORMAL';
        if (scMode !== 'VOID') {
          attMaxScore += Number.parseFloat(eqMeta?.bobot || q?.bobotDefault || '1.0');
        }
      }
      if (attMaxScore <= 0) {
        attMaxScore = 100.0;
      }
      const scaledScore = scaleRawScoreToNilaiMax(finalScore, attMaxScore, schedule.nilaiMax);
      const isPassed = scaledScore >= passingGrade;
      const prevFinal = Number.parseFloat(att.finalScore) || 0;

      if (Math.abs(prevFinal - finalScore) > 0.001 || att.isPassed !== isPassed) {
        scoreChangedCount++;
      }

      const newStatus = allEssaysGraded ? 'GRADED' : att.status;

      await cbtDb
        .update(cbtAttempts)
        .set({
          objectiveScore: objectiveScore.toFixed(2),
          essayScore: totalEssayScore.toFixed(2),
          finalScore: finalScore.toFixed(2),
          isPassed,
          status: newStatus,
          updatedAt: now,
        })
        .where(eq(cbtAttempts.id, att.id));

      regradedCount++;
    }

    return {
      success: true,
      scheduleId,
      regradedCount,
      scoreChangedCount,
      message: `Perhitungan ulang selesai untuk ${regradedCount} peserta (${scoreChangedCount} peserta mengalami penyesuaian nilai).`,
    };
  }

  /**
   * Menghitung ulang seluruh sesi jadwal ujian yang menggunakan paket soal ini
   */
  static async regradeExamAttempts(
    examId: number,
    options?: { grantFullPointsToAllQuestionIds?: number[]; reason?: string },
  ) {
    // Sesi yang memakai paket ini, baik sebagai paket utama maupun paket tambahan.
    const primarySchedules = await cbtDb
      .select({ id: cbtSchedules.id })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.examId, examId));

    const packageSchedules = await cbtDb
      .select({ id: cbtScheduleExams.scheduleId })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.examId, examId));

    const scheduleIds = Array.from(
      new Set([...primarySchedules.map((s) => s.id), ...packageSchedules.map((s) => s.id)]),
    );
    const schedules = scheduleIds.map((id) => ({ id }));

    let totalRegraded = 0;
    let totalScoreChanged = 0;

    for (const sched of schedules) {
      const res = await CbtGradingService.regradeScheduleAttempts(sched.id, options);
      totalRegraded += res.regradedCount;
      totalScoreChanged += res.scoreChangedCount;
    }

    return {
      success: true,
      examId,
      totalSchedules: schedules.length,
      totalRegraded,
      totalScoreChanged,
      message: `Berhasil menghitung ulang nilai pada ${schedules.length} sesi ujian (${totalRegraded} peserta dievaluasi, ${totalScoreChanged} peserta mengalami perubahan nilai).`,
    };
  }

  /**
   * Mengambil detail lengkap lembar review jawaban peserta per butir soal
   */
  static async getAttemptReviewDetail(scheduleId: number, attemptId: number) {
    const [row] = await cbtDb
      .select({
        attempt: cbtAttempts,
        participant: cbtParticipants,
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtAttempts)
      .innerJoin(cbtParticipants, eq(cbtAttempts.participantId, cbtParticipants.id))
      .innerJoin(cbtSchedules, eq(cbtAttempts.scheduleId, cbtSchedules.id))
      .innerJoin(cbtExams, sql`${cbtExams.id} = COALESCE(${cbtAttempts.examId}, ${cbtSchedules.examId})`)
      .where(and(eq(cbtAttempts.id, attemptId), eq(cbtAttempts.scheduleId, scheduleId)))
      .limit(1);

    if (!row) {
      throw new Error('Sesi pengerjaan peserta tidak ditemukan.');
    }

    const { attempt, participant, schedule, exam } = row;
    const questionIds = (attempt.questionOrderJson as number[]) || [];

    if (questionIds.length === 0) {
      return {
        participant,
        attempt,
        exam,
        schedule,
        summary: {
          totalQuestions: 0,
          correctCount: 0,
          incorrectCount: 0,
          unansweredCount: 0,
          doubtfulCount: 0,
        },
        questions: [],
      };
    }

    // Ambil butir soal & wacana
    const questionsData = await cbtDb
      .select({
        q: cbtQuestions,
        passage: cbtQuestionPassages,
      })
      .from(cbtQuestions)
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .where(inArray(cbtQuestions.id, questionIds));

    // Ambil bobot paket & scoringMode dari cbtExamQuestions
    const examQuestions = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, exam.id));
    const eqMap = new Map(examQuestions.map((eqRow) => [eqRow.questionId, eqRow]));

    // Ambil seluruh opsi
    const optionsData = await cbtDb
      .select()
      .from(cbtQuestionOptions)
      .where(inArray(cbtQuestionOptions.questionId, questionIds))
      .orderBy(cbtQuestionOptions.urutan);

    // Ambil jawaban yang tersimpan di cbtAttemptAnswers
    const attemptAnswers = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.attemptId, attempt.id));

    const questionMap = new Map(questionsData.map((r) => [r.q.id, r]));
    const snapshot = attempt.questionSnapshotJson as CbtAttemptQuestionSnapshot | null;
    const snapshotQuestionMap = new Map((snapshot?.questions ?? []).map((q) => [q.id, q]));
    const currentOptionsById = new Map(optionsData.map((opt) => [opt.id, opt]));
    const optionsByQ = new Map<number, typeof optionsData>();
    for (const opt of optionsData) {
      const list = optionsByQ.get(opt.questionId) || [];
      list.push(opt);
      optionsByQ.set(opt.questionId, list);
    }
    const answerMap = new Map(attemptAnswers.map((a) => [a.questionId, a]));

    const reviewQuestions = [];
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    let doubtfulCount = 0;

    for (let i = 0; i < questionIds.length; i++) {
      const qId = questionIds[i];
      const qRow = questionMap.get(qId);
      // Snapshot adalah sumber kebenaran untuk apa yang dilihat peserta; tetap
      // tampilkan butir walau baris pertanyaannya sudah dihapus dari bank.
      const snapQ = snapshotQuestionMap.get(qId);
      if (!qRow && !snapQ) continue;

      const ans = answerMap.get(qId);
      const eqMeta = eqMap.get(qId);
      const bobot = Number.parseFloat(eqMeta?.bobot || qRow?.q.bobotDefault || '') || snapQ?.bobot || 1.0;
      const scoringMode = eqMeta?.scoringMode || qRow?.q.scoringMode || snapQ?.scoringMode || 'NORMAL';

      const currentOpts = optionsByQ.get(qId) || [];
      const opts = snapQ
        ? snapQ.opsi.map((o) => ({
            ...o,
            // Kunci/bobot diambil dari baris opsi saat ini (kalau masih ada),
            // teks & urutan tetap dari snapshot.
            isCorrect: currentOptionsById.get(o.id)?.isCorrect ?? false,
            scoreWeight: currentOptionsById.get(o.id)?.scoreWeight ?? '0.00',
          }))
        : currentOpts;
      const selectedOptionIds = (ans?.selectedOptionIds as number[]) || [];
      const answerText = ans?.answerText || null;
      const attachmentCount = Array.isArray(ans?.attachmentsJson) ? (ans?.attachmentsJson as unknown[]).length : 0;
      const hasAnswer = selectedOptionIds.length > 0 || Boolean(answerText?.trim()) || attachmentCount > 0;

      const isCorrect = ans?.isCorrect ?? false;
      const scoreEarned = ans?.scoreEarned ? Number.parseFloat(ans.scoreEarned) : 0;

      if (!hasAnswer) {
        unansweredCount++;
      } else if (isCorrect) {
        correctCount++;
      } else {
        incorrectCount++;
      }

      if (ans?.isDoubtful) {
        doubtfulCount++;
      }

      reviewQuestions.push({
        urutan: i + 1,
        questionId: qId,
        tipeSoal: snapQ?.tipeSoal || qRow?.q.tipeSoal || 'SINGLE_CHOICE',
        tingkatKesulitan: snapQ?.tingkatKesulitan || qRow?.q.tingkatKesulitan || 'SEDANG',
        pertanyaanMarkdown: snapQ?.pertanyaanMarkdown ?? qRow?.q.pertanyaanMarkdown ?? '',
        mediaUrl: snapQ?.mediaUrl ?? qRow?.q.mediaUrl ?? null,
        bobot,
        scoringMode,
        passage: snapQ?.passage
          ? {
              judul: snapQ.passage.judul,
              kontenMarkdown: snapQ.passage.kontenMarkdown,
              audioUrl: snapQ.passage.audioUrl,
            }
          : qRow?.passage
            ? {
                judul: qRow.passage.judul,
                kontenMarkdown: qRow.passage.kontenMarkdown,
                audioUrl: qRow.passage.audioUrl,
              }
            : null,
        kunciIsianSingkat: snapQ?.kunciIsianSingkat ?? qRow?.q.kunciIsianSingkat ?? null,
        pedomanPenskoranMarkdown: snapQ?.pedomanPenskoranMarkdown ?? qRow?.q.pedomanPenskoranMarkdown ?? null,
        options: opts.map((opt) => ({
          id: opt.id,
          label: opt.label,
          teksMarkdown: opt.teksMarkdown,
          mediaUrl: opt.mediaUrl,
          isCorrect: opt.isCorrect,
          scoreWeight: Number.parseFloat(opt.scoreWeight) || 0,
          isSelected: selectedOptionIds.includes(opt.id),
        })),
        studentAnswer: ans
          ? {
              answerId: ans.id,
              selectedOptionIds,
              answerText,
              attachmentUrl: ans.attachmentUrl,
              attachments: (ans.attachmentsJson as CbtAnswerAttachment[] | null) || [],
              isDoubtful: ans.isDoubtful,
              isCorrect: ans.isCorrect,
              scoreEarned,
              graderUserId: ans.graderUserId,
              graderFeedback: ans.graderFeedback,
              clientUpdatedAt: ans.clientUpdatedAt?.toISOString() || null,
            }
          : null,
      });
    }

    const examMaxScore = await CbtGradingService.getExamMaxScore(exam.id, questionIds);
    const rawFinal = attempt.finalScore ? Number.parseFloat(attempt.finalScore) : 0;
    const scaledScore = scaleRawScoreToNilaiMax(rawFinal, examMaxScore, schedule.nilaiMax);
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60;

    return {
      participant: {
        id: participant.id,
        nomorPeserta: participant.nomorPeserta,
        namaLengkap: participant.namaLengkap,
        tipePeserta: participant.participantType,
        email: participant.email,
        instansiAtauProdi: participant.instansiAtauProdi,
      },
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.startedAt.toISOString(),
        expiresAt: attempt.expiresAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() || null,
        objectiveScore: attempt.objectiveScore ? Number.parseFloat(attempt.objectiveScore) : 0,
        essayScore: attempt.essayScore ? Number.parseFloat(attempt.essayScore) : 0,
        finalScore: rawFinal,
        rawScore: rawFinal,
        maxScore: examMaxScore,
        scaledScore,
        isPassed: scaledScore >= passingGrade,
        cheatViolationCount: attempt.cheatViolationCount,
        ipAddress: attempt.ipAddress,
        deviceFingerprint: attempt.deviceFingerprint,
      },
      exam: {
        id: exam.id,
        judul: exam.judul,
        kodeUjian: exam.kodeUjian,
        durasiMenit: exam.durasiMenit,
        passingGrade,
      },
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
      },
      summary: {
        totalQuestions: questionIds.length,
        correctCount,
        incorrectCount,
        unansweredCount,
        doubtfulCount,
      },
      questions: reviewQuestions,
    };
  }

  /**
   * Menghitung Analisis Kualitas Butir Soal (Classical Test Theory - CTT)
   * Menyajikan Indeks Kesukaran (P), Daya Pembeda (D), Distribusi Opsi/Pengecoh, dan Rekomendasi
   */
  static async getScheduleItemAnalysis(scheduleId: number, examId?: number) {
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
      throw new Error('Jadwal ujian tidak ditemukan.');
    }

    const { schedule, exam: primaryExam } = scheduleRow;

    // Sesi multi-paket: analisis butir dihitung per paket agar statistik tidak
    // mencampur soal antar paket. Default ke paket utama.
    const targetExamId = examId ? Number(examId) : primaryExam.id;
    const [exam] =
      targetExamId === primaryExam.id
        ? [primaryExam]
        : await cbtDb.select().from(cbtExams).where(eq(cbtExams.id, targetExamId)).limit(1);
    if (!exam) {
      throw new Error('Paket soal tidak ditemukan.');
    }

    // Ambil attempt yang mengerjakan paket ini (snapshot attempt), lalu saring
    // di memori agar data lama tanpa snapshot tetap memakai paket utama sesi.
    const allScheduleAttempts = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));
    const attempts = allScheduleAttempts.filter((attempt) => (attempt.examId ?? primaryExam.id) === exam.id);

    // Ambil seluruh butir soal paket ujian
    const examQuestionRows = await cbtDb
      .select({
        questionId: cbtExamQuestions.questionId,
        urutan: cbtExamQuestions.urutan,
        bobot: cbtExamQuestions.bobot,
        scoringMode: cbtExamQuestions.scoringMode,
      })
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, exam.id))
      .orderBy(cbtExamQuestions.urutan);

    if (examQuestionRows.length === 0) {
      return {
        schedule: { id: schedule.id, namaSesi: schedule.namaSesi },
        exam: { id: exam.id, judul: exam.judul },
        summary: {
          totalQuestions: 0,
          totalParticipants: attempts.length,
          goodCount: 0,
          reviewCount: 0,
          reviseCount: 0,
          averageDifficulty: 0,
          averageDiscrimination: 0,
        },
        items: [],
      };
    }

    const questionIds = examQuestionRows.map((r) => r.questionId);

    // Ambil data soal
    const questions = await cbtDb
      .select({
        q: cbtQuestions,
        passage: cbtQuestionPassages,
      })
      .from(cbtQuestions)
      .leftJoin(cbtQuestionPassages, eq(cbtQuestions.passageId, cbtQuestionPassages.id))
      .where(inArray(cbtQuestions.id, questionIds));

    // Ambil seluruh opsi
    const options = await cbtDb
      .select()
      .from(cbtQuestionOptions)
      .where(inArray(cbtQuestionOptions.questionId, questionIds))
      .orderBy(cbtQuestionOptions.urutan);

    const questionMap = new Map(questions.map((r) => [r.q.id, r]));
    const optionsMap = new Map<number, typeof options>();
    for (const opt of options) {
      const list = optionsMap.get(opt.questionId) || [];
      list.push(opt);
      optionsMap.set(opt.questionId, list);
    }

    // Ambil semua jawaban untuk seluruh attempt
    const attemptIds = attempts.map((a) => a.id);
    const allAnswers =
      attemptIds.length > 0
        ? await cbtDb.select().from(cbtAttemptAnswers).where(inArray(cbtAttemptAnswers.attemptId, attemptIds))
        : [];

    // Map jawaban berdasarkan questionId -> Map(attemptId, answer)
    const answersByQ = new Map<number, Map<number, (typeof allAnswers)[0]>>();
    for (const ans of allAnswers) {
      let qMap = answersByQ.get(ans.questionId);
      if (!qMap) {
        qMap = new Map();
        answersByQ.set(ans.questionId, qMap);
      }
      qMap.set(ans.attemptId, ans);
    }

    // Pilah kelompok Atas & Bawah berdasarkan finalScore
    // Prioritaskan attempt submitted/graded
    const scoredAttempts = attempts
      .filter((a) => a.status === 'SUBMITTED' || a.status === 'GRADED' || a.finalScore !== null)
      .map((a) => ({ id: a.id, score: Number.parseFloat(a.finalScore || '0') }))
      .sort((a, b) => b.score - a.score);

    const nScored = scoredAttempts.length;
    let upperGroupAttempts = new Set<number>();
    let lowerGroupAttempts = new Set<number>();

    if (nScored >= 2) {
      // Standar Kelley 27% untuk N besar, atau 50% jika N < 10
      const sliceSize = nScored >= 10 ? Math.max(1, Math.round(nScored * 0.27)) : Math.floor(nScored / 2);
      for (let i = 0; i < sliceSize; i++) {
        upperGroupAttempts.add(scoredAttempts[i].id);
      }
      for (let i = nScored - sliceSize; i < nScored; i++) {
        lowerGroupAttempts.add(scoredAttempts[i].id);
      }
    }

    const nUpper = upperGroupAttempts.size;
    const nLower = lowerGroupAttempts.size;

    let sumDiff = 0;
    let sumDisc = 0;
    let countGood = 0;
    let countReview = 0;
    let countRevise = 0;

    const items = [];

    for (let i = 0; i < examQuestionRows.length; i++) {
      const eqMeta = examQuestionRows[i];
      const qRow = questionMap.get(eqMeta.questionId);
      if (!qRow) continue;

      const qOpts = optionsMap.get(eqMeta.questionId) || [];
      const qAnswers = answersByQ.get(eqMeta.questionId) || new Map();
      const maxBobot = Number.parseFloat(eqMeta.bobot || qRow.q.bobotDefault) || 1.0;

      let totalParticipants = attempts.length;
      let totalAnswered = 0;
      let totalCorrect = 0;
      let totalScoreEarned = 0;
      let doubtfulCount = 0;

      // Option distribution
      const optionChoiceCounts = new Map<number, { total: number; upper: number; lower: number }>();
      for (const opt of qOpts) {
        optionChoiceCounts.set(opt.id, { total: 0, upper: 0, lower: 0 });
      }

      let upperScoreSum = 0;
      let lowerScoreSum = 0;

      for (const att of attempts) {
        const ans = qAnswers.get(att.id);
        if (!ans) continue;

        const selIds = (ans.selectedOptionIds as number[]) || [];
        const hasText = Boolean(ans.answerText?.trim());
        const isAnswered = selIds.length > 0 || hasText;

        if (isAnswered) totalAnswered++;
        if (ans.isDoubtful) doubtfulCount++;

        const earned = ans.scoreEarned ? Number.parseFloat(ans.scoreEarned) : 0;
        totalScoreEarned += earned;

        if (ans.isCorrect) totalCorrect++;

        const isUpper = upperGroupAttempts.has(att.id);
        const isLower = lowerGroupAttempts.has(att.id);

        if (isUpper) upperScoreSum += earned;
        if (isLower) lowerScoreSum += earned;

        for (const optId of selIds) {
          const c = optionChoiceCounts.get(optId);
          if (c) {
            c.total++;
            if (isUpper) c.upper++;
            if (isLower) c.lower++;
          }
        }
      }

      const totalResponses = totalParticipants > 0 ? totalParticipants : 1;

      // 1. Indeks Kesukaran (P): Nilai perolehan rata-rata dibagi skor maksimum
      const difficultyIndex =
        maxBobot > 0
          ? Number(Math.min(1.0, Math.max(0.0, totalScoreEarned / (maxBobot * totalResponses))).toFixed(2))
          : 0;

      let difficultyCategory: 'MUDAH' | 'SEDANG' | 'SUKAR' = 'SEDANG';
      if (difficultyIndex > 0.7) {
        difficultyCategory = 'MUDAH';
      } else if (difficultyIndex < 0.3) {
        difficultyCategory = 'SUKAR';
      }

      // 2. Daya Pembeda (D): Perbedaan proporsi skor kelompok atas dan kelompok bawah
      let discriminationIndex = 0;
      if (nUpper > 0 && nLower > 0 && maxBobot > 0) {
        const pUpper = upperScoreSum / (maxBobot * nUpper);
        const pLower = lowerScoreSum / (maxBobot * nLower);
        discriminationIndex = Number((pUpper - pLower).toFixed(2));
      }

      let discriminationCategory: 'SANGAT_BAIK' | 'BAIK' | 'CUKUP' | 'BURUK' | 'NEGATIF' = 'CUKUP';
      if (discriminationIndex >= 0.4) {
        discriminationCategory = 'SANGAT_BAIK';
      } else if (discriminationIndex >= 0.3) {
        discriminationCategory = 'BAIK';
      } else if (discriminationIndex >= 0.2) {
        discriminationCategory = 'CUKUP';
      } else if (discriminationIndex >= 0.0) {
        discriminationCategory = 'BURUK';
      } else {
        discriminationCategory = 'NEGATIF';
      }

      // 3. Rekomendasi Kualitas
      let recommendation: 'PERTAHANKAN' | 'TINJAU' | 'REVISI' = 'PERTAHANKAN';
      let recommendationReason = 'Soal memiliki daya pembeda yang baik dan indeks kesukaran seimbang.';

      if (discriminationIndex < 0.1) {
        recommendation = 'REVISI';
        recommendationReason =
          discriminationIndex < 0
            ? 'Daya pembeda negatif (kelompok bawah menjawab lebih benar daripada kelompok atas, periksa kunci jawaban).'
            : 'Daya pembeda sangat rendah (tidak mampu membedakan kemampuan peserta).';
        countRevise++;
      } else if (difficultyIndex > 0.85 || difficultyIndex < 0.15 || discriminationIndex < 0.2) {
        recommendation = 'TINJAU';
        recommendationReason =
          difficultyIndex > 0.85
            ? 'Soal terlalu mudah (>85% peserta menjawab benar).'
            : difficultyIndex < 0.15
              ? 'Soal terlalu sukar (<15% peserta berhasil menjawab).'
              : 'Daya pembeda marginal (0.10 - 0.19).';
        countReview++;
      } else {
        countGood++;
      }

      sumDiff += difficultyIndex;
      sumDisc += discriminationIndex;

      // 4. Analisis Pengecoh Opsi Jawaban
      const optionStats = qOpts.map((opt) => {
        const c = optionChoiceCounts.get(opt.id) || { total: 0, upper: 0, lower: 0 };
        const percentage = totalResponses > 0 ? Number(((c.total / totalResponses) * 100).toFixed(1)) : 0;
        return {
          id: opt.id,
          label: opt.label,
          teksMarkdown: opt.teksMarkdown,
          isCorrect: opt.isCorrect,
          scoreWeight: Number.parseFloat(opt.scoreWeight) || 0,
          count: c.total,
          percentage,
          upperCount: c.upper,
          lowerCount: c.lower,
        };
      });

      const unansweredCount = totalParticipants - totalAnswered;
      const unansweredPercentage =
        totalResponses > 0 ? Number(((unansweredCount / totalResponses) * 100).toFixed(1)) : 0;

      items.push({
        urutan: i + 1,
        questionId: qRow.q.id,
        tipeSoal: qRow.q.tipeSoal,
        tingkatKesulitan: qRow.q.tingkatKesulitan,
        bobot: maxBobot,
        scoringMode: eqMeta.scoringMode,
        pertanyaanSnippet: qRow.q.pertanyaanMarkdown.replace(/[#*`_~]/g, '').slice(0, 160),
        pertanyaanMarkdown: qRow.q.pertanyaanMarkdown,
        totalParticipants,
        totalAnswered,
        totalCorrect,
        correctPercentage: totalResponses > 0 ? Number(((totalCorrect / totalResponses) * 100).toFixed(1)) : 0,
        unansweredCount,
        unansweredPercentage,
        doubtfulCount,
        difficultyIndex,
        difficultyCategory,
        discriminationIndex,
        discriminationCategory,
        recommendation,
        recommendationReason,
        optionStats,
      });
    }

    const nItems = items.length;
    const averageDifficulty = nItems > 0 ? Number((sumDiff / nItems).toFixed(2)) : 0;
    const averageDiscrimination = nItems > 0 ? Number((sumDisc / nItems).toFixed(2)) : 0;

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
      },
      exam: {
        id: exam.id,
        judul: exam.judul,
        kodeUjian: exam.kodeUjian,
        durasiMenit: exam.durasiMenit,
        passingGrade: Number.parseFloat(exam.passingGrade) || 60,
      },
      summary: {
        totalQuestions: nItems,
        totalParticipants: attempts.length,
        scoredCount: nScored,
        goodCount: countGood,
        reviewCount: countReview,
        reviseCount: countRevise,
        averageDifficulty,
        averageDiscrimination,
      },
      items,
    };
  }
}
