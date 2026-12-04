import { describe, expect, it } from 'bun:test';
import { cbtExamQuestions, cbtExams, cbtQuestionBanks, cbtQuestions } from '../models/cbt-schema';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import type { UserPayload } from '../utils/types';

const OWNER_USER = {
  id: 1,
  email: 'owner-cbt-reorder@politekniksorowako.ac.id',
  nama: 'Owner CBT Reorder',
  role: 'super_admin',
  roles: ['super_admin'],
} as UserPayload;

async function seedExamWithQuestions(suffix: string, count = 5) {
  const timestamp = `${Date.now()}_${suffix}`;
  const [bank] = await cbtDb
    .insert(cbtQuestionBanks)
    .values({ kode: `BANK_ORDER_${timestamp}`, judul: 'Bank Uji Urutan', ownerUserId: 1 })
    .returning();

  const [exam] = await cbtDb
    .insert(cbtExams)
    .values({
      kodeUjian: `EXAM_ORDER_${timestamp}`,
      judul: 'Ujian Uji Urutan',
      ownerUserId: 1,
      bankId: bank.id,
      durasiMenit: 60,
      passingGrade: '1.00',
    })
    .returning();

  const questions: Array<{ id: number }> = [];
  for (let i = 0; i < count; i++) {
    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: `Soal urutan ${i + 1}`,
        bobotDefault: '1.00',
      })
      .returning();
    questions.push(q);
  }

  await cbtDb.insert(cbtExamQuestions).values(
    questions.map((q, idx) => ({
      examId: exam.id,
      questionId: q.id,
      urutan: idx + 1,
      bobot: '1.00',
    })),
  );

  return { exam, questions };
}

async function getOrderedQuestionIds(examId: number) {
  const result = await CbtProctorService.getExamQuestions(examId);
  return result.questions.map((q) => q.id);
}

describe('CBT bulk reorder exam questions', () => {
  it('memindahkan blok soal ke atas dan mempertahankan urutan relatif terpilih', async () => {
    const { exam, questions } = await seedExamWithQuestions('top');
    const [q1, q2, q3, q4, q5] = questions;

    const res = await CbtProctorService.bulkReorderExamQuestions(exam.id, {
      questionIds: [q2.id, q4.id],
      targetPosition: 1,
    });
    expect(res.movedCount).toBe(2);
    expect(res.appliedPosition).toBe(1);

    expect(await getOrderedQuestionIds(exam.id)).toEqual([q2.id, q4.id, q1.id, q3.id, q5.id]);
  });

  it('memindahkan blok soal ke bawah (target melebihi batas di-clamp)', async () => {
    const { exam, questions } = await seedExamWithQuestions('bottom');
    const [q1, q2, q3, q4, q5] = questions;

    const res = await CbtProctorService.bulkReorderExamQuestions(exam.id, {
      questionIds: [q1.id, q2.id],
      targetPosition: 99,
    });
    expect(res.appliedPosition).toBe(4);
    expect(await getOrderedQuestionIds(exam.id)).toEqual([q3.id, q4.id, q5.id, q1.id, q2.id]);
  });

  it('memindahkan satu soal ke posisi tengah', async () => {
    const { exam, questions } = await seedExamWithQuestions('middle');
    const [q1, q2, q3, q4, q5] = questions;

    await CbtProctorService.bulkReorderExamQuestions(exam.id, {
      questionIds: [q5.id],
      targetPosition: 2,
    });
    expect(await getOrderedQuestionIds(exam.id)).toEqual([q1.id, q5.id, q2.id, q3.id, q4.id]);
  });

  it('menolak pilihan kosong, semua soal terpilih, dan non-owner', async () => {
    const { exam } = await seedExamWithQuestions('acl');
    const all = (await CbtProctorService.getExamQuestions(exam.id)).questions.map((q) => q.id);

    await expect(
      CbtProctorService.bulkReorderExamQuestions(exam.id, { questionIds: [], targetPosition: 1 }),
    ).rejects.toThrow(/minimal satu/i);

    await expect(
      CbtProctorService.bulkReorderExamQuestions(exam.id, { questionIds: all, targetPosition: 1 }),
    ).rejects.toThrow(/Semua butir/i);

    const otherDosen = {
      id: 999_998,
      email: 'dosen-reorder@politekniksorowako.ac.id',
      nama: 'Dosen Reorder',
      role: 'dosen',
      roles: ['dosen'],
    } as UserPayload;

    await expect(
      CbtProctorService.bulkReorderExamQuestions(exam.id, { questionIds: [all[0]], targetPosition: 1 }, otherDosen),
    ).rejects.toThrow(/Akses ditolak/i);
  });
});
