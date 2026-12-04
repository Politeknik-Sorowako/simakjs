import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestions,
  cbtSchedules,
} from '../models/cbt-schema';
import { CbtExamPortalService } from '../services/cbt-portal.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import { buildGroupedQuestionOrder, resolveShuffleOptions, shuffleOptionsForAttempt } from '../utils/cbt-shuffle';
import type { UserPayload } from '../utils/types';

const OWNER_USER = {
  id: 1,
  email: 'owner-cbt-shuffle@politekniksorowako.ac.id',
  nama: 'Owner CBT Shuffle',
  role: 'super_admin',
  roles: ['super_admin'],
} as UserPayload;

async function seedBankExam(params: { suffix: string; shuffleOptions: boolean; questionCount: number }) {
  const timestamp = `${Date.now()}_${params.suffix}`;
  const [bank] = await cbtDb
    .insert(cbtQuestionBanks)
    .values({ kode: `BANK_SHUF_${timestamp}`, judul: 'Bank Uji Acak Opsi', ownerUserId: 1 })
    .returning();

  const [exam] = await cbtDb
    .insert(cbtExams)
    .values({
      kodeUjian: `EXAM_SHUF_${timestamp}`,
      judul: 'Ujian Uji Acak Opsi',
      ownerUserId: 1,
      bankId: bank.id,
      durasiMenit: 60,
      passingGrade: '1.00',
      shuffleOptions: params.shuffleOptions,
    })
    .returning();

  const questions: Array<{ id: number }> = [];
  for (let i = 0; i < params.questionCount; i++) {
    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: `Soal ${i + 1}`,
        bobotDefault: '1.00',
      })
      .returning();
    questions.push(q);
  }

  return { bank, exam, questions, timestamp };
}

async function addOptions(questionId: number, labels: string[]) {
  for (let i = 0; i < labels.length; i++) {
    await cbtDb.insert(cbtQuestionOptions).values({
      questionId,
      label: labels[i],
      teksMarkdown: `Pilihan ${labels[i]}`,
      isCorrect: i === 0,
      urutan: i + 1,
    });
  }
}

describe('CBT per-question shuffle options override', () => {
  it('resolveShuffleOptions: null mengikuti paket, boolean memaksa nilai', () => {
    expect(resolveShuffleOptions(null, true)).toBe(true);
    expect(resolveShuffleOptions(null, false)).toBe(false);
    expect(resolveShuffleOptions(undefined, true)).toBe(true);
    expect(resolveShuffleOptions(true, false)).toBe(true);
    expect(resolveShuffleOptions(false, true)).toBe(false);
  });

  it('bulk update mengabaikan soal esai, mendukung inherit/shuffle/fixed, dan tersalin saat duplikasi', async () => {
    const { exam, questions } = await seedBankExam({ suffix: 'bulk', shuffleOptions: true, questionCount: 2 });

    const [essay] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: exam.bankId as number,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Soal esai',
        bobotDefault: '1.00',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: questions[0].id, urutan: 1, bobot: '1.00', shuffleOptionsOverride: true },
      { examId: exam.id, questionId: questions[1].id, urutan: 2, bobot: '1.00', shuffleOptionsOverride: false },
      { examId: exam.id, questionId: essay.id, urutan: 3, bobot: '1.00' },
    ]);

    const before = await CbtProctorService.getExamQuestions(exam.id);
    expect(before.questions.find((q) => q.id === questions[0].id)?.shuffleOptionsOverride).toBe(true);
    expect(before.questions.find((q) => q.id === questions[1].id)?.shuffleOptionsOverride).toBe(false);
    expect(before.questions.find((q) => q.id === essay.id)?.shuffleOptionsOverride).toBeNull();

    const inheritRes = await CbtProctorService.bulkUpdateQuestionShuffleOptions(exam.id, { mode: 'INHERIT' });
    expect(inheritRes.updatedCount).toBe(2);

    const afterInherit = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterInherit.questions.find((q) => q.id === questions[0].id)?.shuffleOptionsOverride).toBeNull();
    expect(afterInherit.questions.find((q) => q.id === questions[1].id)?.shuffleOptionsOverride).toBeNull();
    expect(afterInherit.questions.find((q) => q.id === essay.id)?.shuffleOptionsOverride).toBeNull();

    await CbtProctorService.bulkUpdateQuestionShuffleOptions(exam.id, {
      mode: 'SHUFFLE',
      questionIds: [questions[0].id],
    });
    const afterSelected = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterSelected.questions.find((q) => q.id === questions[0].id)?.shuffleOptionsOverride).toBe(true);
    expect(afterSelected.questions.find((q) => q.id === questions[1].id)?.shuffleOptionsOverride).toBeNull();

    await CbtProctorService.bulkUpdateQuestionShuffleOptions(exam.id, { mode: 'FIXED' });
    const afterFixed = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterFixed.questions.find((q) => q.id === questions[0].id)?.shuffleOptionsOverride).toBe(false);
    expect(afterFixed.questions.find((q) => q.id === questions[1].id)?.shuffleOptionsOverride).toBe(false);
    expect(afterFixed.questions.find((q) => q.id === essay.id)?.shuffleOptionsOverride).toBeNull();

    const duplicated = await CbtProctorService.duplicateExam(exam.id, OWNER_USER);
    const duplicatedRows = await cbtDb
      .select()
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, duplicated.data.id));
    const duplicatedShuffle = duplicatedRows
      .filter((row) => [questions[0].id, questions[1].id].includes(row.questionId))
      .map((row) => row.shuffleOptionsOverride);
    expect(duplicatedShuffle).toEqual([false, false]);
  });

  it('portal menghormati override false (paket acak) dan override true (paket tetap)', async () => {
    const { exam, questions } = await seedBankExam({
      suffix: 'portal',
      shuffleOptions: true,
      questionCount: 2,
    });

    const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
    await addOptions(questions[0].id, labels);
    await addOptions(questions[1].id, labels);

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: questions[0].id, urutan: 1, bobot: '1.00', shuffleOptionsOverride: false },
      { examId: exam.id, questionId: questions[1].id, urutan: 2, bobot: '1.00', shuffleOptionsOverride: true },
    ]);

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Shuffle ${Date.now()}`,
        tokenRuang: 'SHF123',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({ scheduleId: schedule.id, nomorPeserta: `SHUF_${Date.now()}`, namaLengkap: 'Peserta Shuffle' })
      .returning();

    const attempt = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: `shuffle_token_${Date.now()}`,
    });

    const fixedQuestion = attempt.questions.find((q) => q.id === questions[0].id);
    const shuffledQuestion = attempt.questions.find((q) => q.id === questions[1].id);
    expect(fixedQuestion).toBeDefined();
    expect(shuffledQuestion).toBeDefined();

    const originalTexts = labels.map((label) => `Pilihan ${label}`);

    // override false + paket true → urutan asli.
    expect(fixedQuestion?.opsi.map((opt) => opt.teksMarkdown)).toEqual(originalTexts);

    // override true + paket true → sama dengan hasil fungsi acak deterministik.
    // Catatan: API menomori ulang label A-F sesuai urutan tampil, jadi bandingkan teks opsi.
    const expectedShuffled = shuffleOptionsForAttempt(
      originalTexts.map((teksMarkdown) => ({ teksMarkdown })),
      attempt.attemptId,
      participant.id,
      questions[1].id,
    ).map((opt) => opt.teksMarkdown);
    expect(shuffledQuestion?.opsi.map((opt) => opt.teksMarkdown)).toEqual(expectedShuffled);
  });

  it('menolak questionIds kosong agar tidak menimpa seluruh paket', async () => {
    const { exam, questions } = await seedBankExam({ suffix: 'empty', shuffleOptions: true, questionCount: 1 });
    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: questions[0].id,
      urutan: 1,
      bobot: '1.00',
    });

    await expect(
      CbtProctorService.bulkUpdateQuestionShuffleOptions(exam.id, { mode: 'SHUFFLE', questionIds: [] }),
    ).rejects.toThrow(/kosong/i);
  });

  it('menyimpan override per butir melalui saveExamQuestion', async () => {
    const { exam, questions } = await seedBankExam({ suffix: 'save', shuffleOptions: true, questionCount: 1 });
    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: questions[0].id,
      urutan: 1,
      bobot: '1.00',
    });

    await CbtProctorService.saveExamQuestion(
      exam.id,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal 1 diperbarui',
        bobot: 1,
        scoringMode: 'NORMAL',
        shuffleOptionsOverride: true,
      },
      OWNER_USER.id,
      questions[0].id,
      OWNER_USER,
    );

    const after = await CbtProctorService.getExamQuestions(exam.id);
    expect(after.questions.find((q) => q.id === questions[0].id)?.shuffleOptionsOverride).toBe(true);
  });

  it('menolak bulk update oleh pengguna yang bukan pemilik paket', async () => {
    const { exam, questions } = await seedBankExam({ suffix: 'acl', shuffleOptions: true, questionCount: 1 });
    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: questions[0].id,
      urutan: 1,
      bobot: '1.00',
    });

    const otherDosen = {
      id: 999_999,
      email: 'dosen-lain@politekniksorowako.ac.id',
      nama: 'Dosen Lain',
      role: 'dosen',
      roles: ['dosen'],
    } as UserPayload;

    await expect(
      CbtProctorService.bulkUpdateQuestionShuffleOptions(exam.id, { mode: 'SHUFFLE' }, otherDosen),
    ).rejects.toThrow(/Akses ditolak/i);
  });

  it('buildGroupedQuestionOrder mempertahankan posisi soal yang di-pin (mandiri & grup)', () => {
    const standalone = [1, 2, 3, 4].map((id, idx) => ({ questionId: id, urutan: idx + 1 }));
    const standaloneResult = buildGroupedQuestionOrder(standalone, true, () => 0.5, new Set([2, 4]));
    expect(standaloneResult[1]).toBe(2);
    expect(standaloneResult[3]).toBe(4);
    expect(new Set(standaloneResult)).toEqual(new Set([1, 2, 3, 4]));

    const withGroup = [
      { questionId: 1, urutan: 1 },
      { questionId: 5, passageId: 10, urutan: 2 },
      { questionId: 6, passageId: 10, urutan: 3 },
      { questionId: 7, passageId: 10, urutan: 4 },
      { questionId: 2, urutan: 5 },
    ];
    const groupResult = buildGroupedQuestionOrder(withGroup, true, () => 0.5, new Set([6, 2]));
    expect(groupResult[0]).toBe(1);
    expect(groupResult[2]).toBe(6);
    expect(groupResult[4]).toBe(2);
    expect(new Set(groupResult)).toEqual(new Set([1, 2, 5, 6, 7]));
  });

  it('bulk pin order: semua/terpilih, lepas kunci, dan penolakan pilihan kosong', async () => {
    const { exam, questions } = await seedBankExam({
      suffix: 'pin-order',
      shuffleOptions: true,
      questionCount: 3,
    });

    await cbtDb.insert(cbtExamQuestions).values(
      questions.map((q, idx) => ({
        examId: exam.id,
        questionId: q.id,
        urutan: idx + 1,
        bobot: '1.00',
      })),
    );

    await CbtProctorService.bulkUpdateQuestionOrderPinned(exam.id, {
      pinned: true,
      questionIds: [questions[0].id],
    });
    const afterSelected = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterSelected.questions.find((q) => q.id === questions[0].id)?.orderPinned).toBe(true);
    expect(afterSelected.questions.find((q) => q.id === questions[1].id)?.orderPinned).toBe(false);

    await CbtProctorService.bulkUpdateQuestionOrderPinned(exam.id, { pinned: true });
    const afterAll = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterAll.questions.every((q) => q.orderPinned)).toBe(true);

    await CbtProctorService.bulkUpdateQuestionOrderPinned(exam.id, { pinned: false });
    const afterRelease = await CbtProctorService.getExamQuestions(exam.id);
    expect(afterRelease.questions.every((q) => q.orderPinned === false)).toBe(true);

    await expect(
      CbtProctorService.bulkUpdateQuestionOrderPinned(exam.id, { pinned: true, questionIds: [] }),
    ).rejects.toThrow(/kosong/i);
  });

  it('portal mempertahankan posisi soal yang di-pin pada attempt baru', async () => {
    const { exam, questions } = await seedBankExam({
      suffix: 'portal-pin',
      shuffleOptions: true,
      questionCount: 4,
    });

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: questions[0].id, urutan: 1, bobot: '1.00' },
      { examId: exam.id, questionId: questions[1].id, urutan: 2, bobot: '1.00', orderPinned: true },
      { examId: exam.id, questionId: questions[2].id, urutan: 3, bobot: '1.00' },
      { examId: exam.id, questionId: questions[3].id, urutan: 4, bobot: '1.00', orderPinned: true },
    ]);

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Pin ${Date.now()}`,
        tokenRuang: 'PIN123',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({ scheduleId: schedule.id, nomorPeserta: `PIN_${Date.now()}`, namaLengkap: 'Peserta Pin' })
      .returning();

    const attempt = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: `pin_token_${Date.now()}`,
    });

    const ids = attempt.questions.map((q) => q.id);
    expect(ids[1]).toBe(questions[1].id);
    expect(ids[3]).toBe(questions[3].id);
    expect(new Set(ids)).toEqual(new Set(questions.map((q) => q.id)));
  });
});
