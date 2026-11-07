import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  cbtAttemptAnswers,
  cbtAttempts,
  cbtExams,
  cbtParticipants,
  cbtQuestions,
  cbtSchedules,
} from '../models/cbt-schema';
import { cbtDb } from '../utils/cbt-db';

export class CbtGradingService {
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

    // Ambil seluruh attempt yang telah disubmit atau dinilai
    const attempts = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));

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

    let totalScore = 0;
    let gradedCount = 0;
    let passCount = 0;
    let failCount = 0;
    let highestScore = 0;
    let lowestScore = 100;
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60;

    const results = participants.map((p) => {
      const att = attemptMap.get(p.id);

      if (!att) {
        return {
          participantId: p.id,
          nomorPeserta: p.nomorPeserta,
          namaLengkap: p.namaLengkap,
          tipePeserta: p.participantType,
          email: p.email,
          status: 'NOT_STARTED',
          attemptId: null,
          objectiveScore: null,
          essayScore: null,
          finalScore: null,
          isPassed: null,
          pendingEssayCount: 0,
          submittedAt: null,
        };
      }

      const final = att.finalScore ? Number.parseFloat(att.finalScore) : null;
      const obj = att.objectiveScore ? Number.parseFloat(att.objectiveScore) : null;
      const essay = att.essayScore ? Number.parseFloat(att.essayScore) : null;
      const pendingEssays = pendingEssayMap.get(att.id) || 0;

      if (final !== null && (att.status === 'SUBMITTED' || att.status === 'GRADED')) {
        totalScore += final;
        gradedCount++;
        if (final > highestScore) highestScore = final;
        if (final < lowestScore) lowestScore = final;
        if (att.isPassed) passCount++;
        else failCount++;
      }

      return {
        participantId: p.id,
        nomorPeserta: p.nomorPeserta,
        namaLengkap: p.namaLengkap,
        tipePeserta: p.participantType,
        email: p.email,
        status: att.status,
        attemptId: att.id,
        objectiveScore: obj,
        essayScore: essay,
        finalScore: final,
        isPassed: att.isPassed,
        pendingEssayCount: pendingEssays,
        submittedAt: att.submittedAt?.toISOString() || null,
      };
    });

    const averageScore = gradedCount > 0 ? Number((totalScore / gradedCount).toFixed(2)) : 0;
    const passRate = gradedCount > 0 ? Number(((passCount / gradedCount) * 100).toFixed(1)) : 0;

    return {
      schedule: {
        id: schedule.id,
        namaSesi: schedule.namaSesi,
        ruangan: schedule.ruangan,
        examJudul: exam.judul,
        passingGrade,
        contextType: exam.contextType,
      },
      statistics: {
        totalParticipants: participants.length,
        submittedCount: attempts.filter((a) => a.status === 'SUBMITTED' || a.status === 'GRADED').length,
        averageScore,
        highestScore: gradedCount > 0 ? highestScore : 0,
        lowestScore: gradedCount > 0 ? lowestScore : 0,
        passCount,
        failCount,
        passRate,
      },
      results,
    };
  }

  /**
   * Mengambil daftar lembar jawaban esai yang perlu dikoreksi
   */
  static async getPendingEssaysForGrading(scheduleId: number, questionId?: number) {
    const attempts = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.scheduleId, scheduleId));

    const attemptIds = attempts.map((a) => a.id);
    if (attemptIds.length === 0) return [];

    const conditions = [inArray(cbtAttemptAnswers.attemptId, attemptIds), eq(cbtQuestions.tipeSoal, 'ESSAY')];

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
        scoreEarned: cbtAttemptAnswers.scoreEarned,
        graderUserId: cbtAttemptAnswers.graderUserId,
        graderFeedback: cbtAttemptAnswers.graderFeedback,
        clientUpdatedAt: cbtAttemptAnswers.clientUpdatedAt,
        pertanyaanMarkdown: cbtQuestions.pertanyaanMarkdown,
        bobotDefault: cbtQuestions.bobotDefault,
        pedomanPenskoranMarkdown: cbtQuestions.pedomanPenskoranMarkdown,
        participantId: cbtAttempts.participantId,
        participantName: cbtParticipants.namaLengkap,
        nomorPeserta: cbtParticipants.nomorPeserta,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .innerJoin(cbtAttempts, eq(cbtAttemptAnswers.attemptId, cbtAttempts.id))
      .innerJoin(cbtParticipants, eq(cbtAttempts.participantId, cbtParticipants.id))
      .where(and(...conditions))
      .orderBy(cbtQuestions.id, cbtParticipants.nomorPeserta);

    return rows.map((r) => ({
      answerId: r.answerId,
      attemptId: r.attemptId,
      participantName: r.participantName,
      nomorPeserta: r.nomorPeserta,
      questionId: r.questionId,
      pertanyaanMarkdown: r.pertanyaanMarkdown,
      rubrikPenskoran: r.pedomanPenskoranMarkdown,
      maxBobot: Number.parseFloat(r.bobotDefault) || 10.0,
      answerText: r.answerText || '',
      attachmentUrl: r.attachmentUrl,
      currentScore: r.scoreEarned ? Number.parseFloat(r.scoreEarned) : 0,
      graderFeedback: r.graderFeedback,
      isGraded: r.graderUserId !== null,
    }));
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
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtAttemptAnswers.id, attemptAnswerId))
      .limit(1);

    if (!row) {
      throw new Error('Jawaban tidak ditemukan.');
    }

    const { answer, question, attempt, exam } = row;
    const maxBobot = Number.parseFloat(question.bobotDefault) || 10.0;

    if (score < 0 || score > maxBobot) {
      throw new Error(`Skor harus berada di rentang 0 sampai ${maxBobot}.`);
    }

    const now = new Date();

    // Update nilai butir jawaban esai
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

    // Hitung ulang total nilai esai dan final score pada attempt
    const allAnswers = await cbtDb
      .select({
        scoreEarned: cbtAttemptAnswers.scoreEarned,
        graderUserId: cbtAttemptAnswers.graderUserId,
        tipeSoal: cbtQuestions.tipeSoal,
      })
      .from(cbtAttemptAnswers)
      .innerJoin(cbtQuestions, eq(cbtAttemptAnswers.questionId, cbtQuestions.id))
      .where(eq(cbtAttemptAnswers.attemptId, attempt.id));

    let totalEssayScore = 0;
    let allEssaysGraded = true;

    for (const ans of allAnswers) {
      if (ans.tipeSoal === 'ESSAY') {
        totalEssayScore += Number.parseFloat(ans.scoreEarned) || 0;
        if (!ans.graderUserId) {
          allEssaysGraded = false;
        }
      }
    }

    const objectiveScore = Number.parseFloat(attempt.objectiveScore) || 0;
    const finalScore = objectiveScore + totalEssayScore;
    const passingGrade = Number.parseFloat(exam.passingGrade) || 60.0;
    const isPassed = finalScore >= passingGrade;

    const newStatus = allEssaysGraded ? 'GRADED' : attempt.status;

    await cbtDb
      .update(cbtAttempts)
      .set({
        essayScore: totalEssayScore.toFixed(2),
        finalScore: finalScore.toFixed(2),
        isPassed,
        status: newStatus,
        updatedAt: now,
      })
      .where(eq(cbtAttempts.id, attempt.id));

    return {
      success: true,
      attemptAnswerId,
      score,
      feedback: feedback || null,
      essayScore: totalEssayScore,
      finalScore,
      isPassed,
      status: newStatus,
    };
  }
}
