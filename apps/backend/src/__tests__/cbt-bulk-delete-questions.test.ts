import { beforeEach, describe, expect, it } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../app';
import { cbtExamQuestions, cbtExams, cbtQuestionBanks, cbtQuestions, cbtSchedules } from '../models/cbt-schema';
import { dosen, users } from '../models/schema';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';
import { getAuthToken } from './test-helper';

describe('CBT: Bulk Delete Questions in Unused Exams', () => {
  let adminToken: string;
  let dosenToken: string;
  let otherDosenToken: string;
  let dosenUserId: number;
  let otherDosenUserId: number;

  beforeEach(async () => {
    adminToken = await getAuthToken('admin.cbt.bulk@test.com', 'admin');
    dosenToken = await getAuthToken('dosen.cbt.bulk1@test.com', 'dosen');
    otherDosenToken = await getAuthToken('dosen.cbt.bulk2@test.com', 'dosen');

    const [u1] = await db.select().from(users).where(eq(users.email, 'dosen.cbt.bulk1@test.com'));
    dosenUserId = u1.id;

    const [u2] = await db.select().from(users).where(eq(users.email, 'dosen.cbt.bulk2@test.com'));
    otherDosenUserId = u2.id;
  });

  it('harus sukses menghapus sebagian butir soal pada paket yang belum pernah digunakan dan mere-indeks urutan 1..N', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_DEL_${timestamp}`,
        judul: 'Bank Soal Uji Hapus Massal',
        ownerUserId: dosenUserId,
      })
      .returning();

    const insertedQuestions = await cbtDb
      .insert(cbtQuestions)
      .values([
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal 1', bobotDefault: '1.00' },
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal 2', bobotDefault: '2.00' },
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal 3', bobotDefault: '3.00' },
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal 4', bobotDefault: '4.00' },
      ])
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_DEL_${timestamp}`,
        judul: 'Paket Ujian Belum Terpakai',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values(
      insertedQuestions.map((q, idx) => ({
        examId: exam.id,
        questionId: q.id,
        urutan: idx + 1,
        bobot: q.bobotDefault,
      })),
    );

    // Hapus soal ke-2 dan ke-3
    const toDeleteIds = [insertedQuestions[1].id, insertedQuestions[2].id];

    const res = await app.handle(
      new Request(`http://localhost/cbt/exams/${exam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: toDeleteIds }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.deletedCount).toBe(2);
    expect(body.remainingCount).toBe(2);

    // Verifikasi sisa soal di cbtExamQuestions
    const remainingExamQ = await cbtDb
      .select()
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, exam.id))
      .orderBy(cbtExamQuestions.urutan);

    expect(remainingExamQ.length).toBe(2);
    expect(remainingExamQ[0].questionId).toBe(insertedQuestions[0].id);
    expect(remainingExamQ[0].urutan).toBe(1);
    expect(remainingExamQ[1].questionId).toBe(insertedQuestions[3].id);
    expect(remainingExamQ[1].urutan).toBe(2);

    // Verifikasi orphaned questions terhapus dari cbtQuestions
    const checkDeleted = await cbtDb.select().from(cbtQuestions).where(inArray(cbtQuestions.id, toDeleteIds));
    expect(checkDeleted.length).toBe(0);
  });

  it('harus sukses mengosongkan seluruh butir soal (bulk delete all)', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_ALL_${timestamp}`,
        judul: 'Bank Soal Kosongkan Semua',
        ownerUserId: dosenUserId,
      })
      .returning();

    const insertedQuestions = await cbtDb
      .insert(cbtQuestions)
      .values([
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal A', bobotDefault: '1.00' },
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal B', bobotDefault: '1.00' },
      ])
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_ALL_${timestamp}`,
        judul: 'Paket Ujian Kosongkan',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values(
      insertedQuestions.map((q, idx) => ({
        examId: exam.id,
        questionId: q.id,
        urutan: idx + 1,
        bobot: q.bobotDefault,
      })),
    );

    const allIds = insertedQuestions.map((q) => q.id);

    const res = await app.handle(
      new Request(`http://localhost/cbt/exams/${exam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: allIds }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.deletedCount).toBe(2);
    expect(body.remainingCount).toBe(0);

    const remainingExamQ = await cbtDb.select().from(cbtExamQuestions).where(eq(cbtExamQuestions.examId, exam.id));
    expect(remainingExamQ.length).toBe(0);
  });

  it('harus menolak penghapusan soal (HTTP 400) jika paket sudah dijadwalkan pada sesi ujian', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_SCHED_${timestamp}`,
        judul: 'Bank Soal Terjadwal',
        ownerUserId: dosenUserId,
      })
      .returning();

    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({ bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal Terkunci', bobotDefault: '1.00' })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_SCHED_${timestamp}`,
        judul: 'Paket Ujian Sudah Dijadwalkan',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q.id,
      urutan: 1,
      bobot: '1.00',
    });

    // Buat jadwal ujian yang mengaitkan examId
    await cbtDb.insert(cbtSchedules).values({
      examId: exam.id,
      namaSesi: `Sesi Uji Terkunci ${timestamp}`,
      tokenRuang: 'ABCDEF',
      waktuMulai: new Date(Date.now() - 3600000),
      waktuSelesai: new Date(Date.now() + 3600000),
      durasiMenit: 60,
      statusSesi: 'TERJADWAL',
      createdBy: dosenUserId,
    });

    const res = await app.handle(
      new Request(`http://localhost/cbt/exams/${exam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: [q.id] }),
      }),
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('sudah digunakan pada sesi ujian');
  });

  it('harus menolak akses dosen non-pemilik (HTTP 403) dan mengizinkan Admin', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_OWNER_${timestamp}`,
        judul: 'Bank Soal Uji Hak Akses',
        ownerUserId: dosenUserId,
      })
      .returning();

    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal Hak Akses',
        bobotDefault: '1.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_OWNER_${timestamp}`,
        judul: 'Paket Ujian Dosen 1',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q.id,
      urutan: 1,
      bobot: '1.00',
    });

    // Dosen 2 coba hapus -> 403
    const resForbidden = await app.handle(
      new Request(`http://localhost/cbt/exams/${exam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${otherDosenToken}`,
        },
        body: JSON.stringify({ questionIds: [q.id] }),
      }),
    );
    expect(resForbidden.status).toBe(403);

    // Admin coba hapus -> 200
    const resAdmin = await app.handle(
      new Request(`http://localhost/cbt/exams/${exam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ questionIds: [q.id] }),
      }),
    );
    expect(resAdmin.status).toBe(200);
  });

  it('anti-IDOR: questionIds dari paket lain tidak terhapus', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_IDOR_${timestamp}`,
        judul: 'Bank Anti-IDOR',
        ownerUserId: dosenUserId,
      })
      .returning();

    const [q1, qForeign] = await cbtDb
      .insert(cbtQuestions)
      .values([
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal Milik Paket A', bobotDefault: '1.00' },
        { bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal Milik Paket B', bobotDefault: '1.00' },
      ])
      .returning();

    const [examA] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_A_${timestamp}`,
        judul: 'Paket A',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    const [examB] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_B_${timestamp}`,
        judul: 'Paket B',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: examA.id, questionId: q1.id, urutan: 1, bobot: '1.00' },
      { examId: examB.id, questionId: qForeign.id, urutan: 1, bobot: '1.00' },
    ]);

    // 1. Panggil bulk-delete di examA HANYA dengan qForeign.id -> harus ditolak (HTTP 400)
    const resOnlyForeign = await app.handle(
      new Request(`http://localhost/cbt/exams/${examA.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: [qForeign.id] }),
      }),
    );
    expect(resOnlyForeign.status).toBe(400);
    const bodyOnlyForeign = await resOnlyForeign.json();
    expect(bodyOnlyForeign.error).toContain('Tidak ada butir soal yang cocok');

    // 2. Panggil bulk-delete di examA dengan campuran [q1.id, qForeign.id]
    // -> Hanya q1 yang dihapus dari examA, qForeign di examB tidak tersentuh
    const resMixed = await app.handle(
      new Request(`http://localhost/cbt/exams/${examA.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: [q1.id, qForeign.id] }),
      }),
    );

    expect(resMixed.status).toBe(200);
    const bodyMixed = await resMixed.json();
    expect(bodyMixed.deletedCount).toBe(1); // Hanya q1

    // Pastikan qForeign di examB tetap aman
    const checkB = await cbtDb.select().from(cbtExamQuestions).where(eq(cbtExamQuestions.examId, examB.id));
    expect(checkB.length).toBe(1);
    expect(checkB[0].questionId).toBe(qForeign.id);
  });

  it('safety pada paket duplikasi: menghapus soal pada paket salinan tidak menghapus butir soal paket sumber', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_DUP_${timestamp}`,
        judul: 'Bank Uji Duplikasi',
        ownerUserId: dosenUserId,
      })
      .returning();

    const [q] = await cbtDb
      .insert(cbtQuestions)
      .values({ bankId: bank.id, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'Soal Bersama', bobotDefault: '1.00' })
      .returning();

    // Paket Sumber (Original)
    const [originalExam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_ORIG_${timestamp}`,
        judul: 'Paket Sumber',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    // Paket Salinan (Copy)
    const [copiedExam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_COPY_${timestamp}`,
        judul: 'Paket Salinan',
        bankId: bank.id,
        ownerUserId: dosenUserId,
        durasiMenit: 60,
      })
      .returning();

    // Kedua paket menautkan questionId yang sama di cbtExamQuestions (pola duplicateExam)
    await cbtDb.insert(cbtExamQuestions).values([
      { examId: originalExam.id, questionId: q.id, urutan: 1, bobot: '1.00' },
      { examId: copiedExam.id, questionId: q.id, urutan: 1, bobot: '1.00' },
    ]);

    // Hapus dari copiedExam
    const res = await app.handle(
      new Request(`http://localhost/cbt/exams/${copiedExam.id}/questions/bulk-delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${dosenToken}`,
        },
        body: JSON.stringify({ questionIds: [q.id] }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deletedCount).toBe(1);

    // Salinan kosong
    const remainingCopy = await cbtDb.select().from(cbtExamQuestions).where(eq(cbtExamQuestions.examId, copiedExam.id));
    expect(remainingCopy.length).toBe(0);

    // Sumber TETAP memiliki soal
    const remainingOrig = await cbtDb
      .select()
      .from(cbtExamQuestions)
      .where(eq(cbtExamQuestions.examId, originalExam.id));
    expect(remainingOrig.length).toBe(1);
    expect(remainingOrig[0].questionId).toBe(q.id);

    // cbtQuestions TIDAK terhapus karena masih dirujuk originalExam
    const checkQuestion = await cbtDb.select().from(cbtQuestions).where(eq(cbtQuestions.id, q.id));
    expect(checkQuestion.length).toBe(1);
  });
});
