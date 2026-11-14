import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  cbtAttemptAnswers,
  cbtAttempts,
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtSchedules,
} from '../models/cbt-schema';
import { CbtExamPortalService } from '../services/cbt-portal.service';
import { cbtDb } from '../utils/cbt-db';

describe('CBT Exam Portal & Security Guard', () => {
  it('harus memvalidasi login peserta dan menolak token ruang / PIN yang salah', async () => {
    // 1. Coba login dengan data yang belum ada
    const resFail = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nomorPeserta: 'NON_EXISTENT_999',
          accessPin: '123456',
          tokenRuang: 'INVALID',
        }),
      }),
    );

    expect(resFail.status).toBe(400);
    const bodyFail = await resFail.json();
    expect(bodyFail.error).toMatch(/tidak ditemukan|tidak terdaftar/);
  });

  it('alur lengkap pengerjaan ujian (Login -> Start -> Autosave -> Heartbeat -> Finish)', async () => {
    // 1. Seed bank soal, exam, schedule, dan participant sementara
    const timestamp = Date.now();
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_PORTAL_${timestamp}`,
        judul: 'Bank Soal Uji Portal CBT',
        ownerUserId: 1,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Berapakah 2 + 3?',
        bobotDefault: '2.00',
      })
      .returning();

    const [optA] = await cbtDb
      .insert(cbtQuestionOptions)
      .values({
        questionId: q1.id,
        label: 'A',
        teksMarkdown: '5',
        isCorrect: true,
        urutan: 1,
      })
      .returning();

    const [optB] = await cbtDb
      .insert(cbtQuestionOptions)
      .values({
        questionId: q1.id,
        label: 'B',
        teksMarkdown: '4',
        isCorrect: false,
        urutan: 2,
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_PORTAL_${timestamp}`,
        judul: 'Ujian Uji Coba CBT',
        ownerUserId: 1,
        durasiMenit: 60,
        passingGrade: '2.00',
        maxCheatViolations: 2,
        resultVisibility: 'IMMEDIATE',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q1.id,
      urutan: 1,
      bobot: '2.00',
    });

    const tokenRuang = 'ABCXYZ';
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Ujian 1',
        tokenRuang,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const nomorPeserta = `PESERTA_${timestamp}`;
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta,
        namaLengkap: 'Kandidat Ujian Portal',
        accessPinEncrypted: 'PIN123',
      })
      .returning();

    // 2. Test Login
    const loginRes = await CbtExamPortalService.loginParticipant({
      nomorPeserta,
      accessPin: 'PIN123',
      tokenRuang: 'abcxyz', // case-insensitive test
    });

    expect(loginRes.participant.nomorPeserta).toBe(nomorPeserta);
    expect(loginRes.exam.durasiMenit).toBe(60);

    // 3. Test Start Attempt
    const attemptDetail = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: loginRes.sessionToken,
    });

    expect(attemptDetail.attemptId).toBeDefined();
    expect(attemptDetail.status).toBe('IN_PROGRESS');
    expect(attemptDetail.questions.length).toBe(1);
    expect(attemptDetail.questions[0].pertanyaanMarkdown).toContain('2 + 3');
    // Pastikan field isCorrect tidak bocor ke client!
    // @ts-expect-error isCorrect tidak boleh ada di CbtClientQuestion opsi
    expect(attemptDetail.questions[0].opsi[0].isCorrect).toBeUndefined();

    // 4. Test Autosave Jawaban
    const saveRes = await CbtExamPortalService.saveAnswer({
      attemptId: attemptDetail.attemptId,
      questionId: q1.id,
      selectedOptionIds: [optA.id],
      isDoubtful: false,
    });
    expect(saveRes.success).toBe(true);

    // 5. Test Heartbeat & Proctoring Security Guard
    const hbRes = await CbtExamPortalService.heartbeat({
      attemptId: attemptDetail.attemptId,
      cheatEvent: {
        eventType: 'TAB_SWITCH',
        keterangan: 'Peserta beralih ke tab peramban lain.',
      },
    });
    expect(hbRes.success).toBe(true);
    expect(hbRes.violationCount).toBe(1);
    expect(hbRes.isLocked).toBe(false);

    // 6. Test Pelanggaran Kedua (Mencapai batas maxCheatViolations = 2)
    const hbLockRes = await CbtExamPortalService.heartbeat({
      attemptId: attemptDetail.attemptId,
      cheatEvent: {
        eventType: 'EXIT_FULLSCREEN',
        keterangan: 'Peserta keluar dari mode fullscreen.',
      },
    });
    expect(hbLockRes.violationCount).toBe(2);
    expect(hbLockRes.isLocked).toBe(true);
    expect(hbLockRes.status).toBe('LOCKED');

    // 7. Test Selesaikan Ujian & Auto-grading
    const finishRes = await CbtExamPortalService.finishExamAttempt(attemptDetail.attemptId);
    expect(finishRes.success).toBe(true);
    expect(finishRes.objectiveScore).toBe(2.0);
    expect(finishRes.finalScore).toBe(2.0);
    expect(finishRes.isPassed).toBe(true);
    expect(finishRes.showResultImmediate).toBe(true);
  });

  it('harus mendukung login CBT menggunakan akun pengguna SIMAK dan SSO Google Workspace', async () => {
    const timestamp = Date.now();
    const testEmail = `mahasiswa_${timestamp}@politekniksorowako.ac.id`;
    const plainPassword = 'PasswordSIMAK123';
    const hashedPassword = await Bun.password.hash(plainPassword, { algorithm: 'bcrypt', cost: 12 });

    // 1. Buat User SIMAK di tabel users
    const { users } = await import('../models/schema');
    const { db } = await import('../utils/db');
    const [simakUser] = await db
      .insert(users)
      .values({
        email: testEmail,
        password: hashedPassword,
        nama: 'Mahasiswa Uji SIMAK CBT',
        role: 'mahasiswa',
        isActive: true,
      })
      .returning();

    // 2. Buat Exam & Schedule CBT
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_SIMAK_${timestamp}`,
        judul: 'Ujian Semester SIMAK',
        ownerUserId: simakUser.id,
        durasiMenit: 90,
      })
      .returning();

    const tokenRuang = 'SIMAK9';
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Ujian Mahasiswa SIMAK',
        tokenRuang,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    // 3. Daftarkan Mahasiswa ke Sesi Ujian (cbt_participants) dengan userId SIMAK
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `NIM_${timestamp}`,
        userId: simakUser.id,
        namaLengkap: simakUser.nama,
        email: simakUser.email,
      })
      .returning();

    // 4. Test Login via Kredensial SIMAK (Email + Password SIMAK + Token Ruangan)
    const loginSimakRes = await CbtExamPortalService.loginParticipant({
      identifier: testEmail,
      passwordOrPin: plainPassword,
      tokenRuang: 'simak9', // case-insensitive
    });

    expect(loginSimakRes.participant.id).toBe(participant.id);
    expect(loginSimakRes.participant.namaLengkap).toBe(simakUser.nama);
    expect(loginSimakRes.sessionToken).toBeDefined();

    // 4b. Test Login via Username SIMAK saja tanpa domain (@politekniksorowako.ac.id)
    const loginUsernameRes = await CbtExamPortalService.loginParticipant({
      identifier: `mahasiswa_${timestamp}`,
      passwordOrPin: plainPassword,
      tokenRuang: 'simak9',
    });
    expect(loginUsernameRes.participant.id).toBe(participant.id);
    expect(loginUsernameRes.sessionToken).toBeDefined();

    // 5. Test Login via SSO Google Workspace (simakUserId yang sudah terotentikasi + Token Ruangan)
    const loginGoogleRes = await CbtExamPortalService.loginParticipant({
      simakUserId: simakUser.id,
      tokenRuang: 'SIMAK9',
    });

    expect(loginGoogleRes.participant.id).toBe(participant.id);
    expect(loginGoogleRes.sessionToken).toBeDefined();
  });

  it('harus mengizinkan pengawas atau admin membukakan kembali akses exam (reopen/reset)', async () => {
    const timestamp = Date.now();
    const tokenRuang = 'REOPEN';
    const now = new Date();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_REOPEN_${timestamp}`,
        judul: 'Bank Soal Reopen',
        ownerUserId: 1,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal Reopen?',
        bobotDefault: '2.00',
      })
      .returning();

    await cbtDb.insert(cbtQuestionOptions).values({
      questionId: q1.id,
      label: 'A',
      teksMarkdown: 'Jawaban Benar',
      isCorrect: true,
      urutan: 1,
    });

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_REOPEN_${timestamp}`,
        judul: 'Ujian Uji Reopen',
        ownerUserId: 1,
        durasiMenit: 60,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q1.id,
      urutan: 1,
      bobot: '2.00',
    });

    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Uji Reopen',
        tokenRuang,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `NIM_REOPEN_${timestamp}`,
        namaLengkap: 'Peserta Uji Reopen',
      })
      .returning();

    // 1. Mulai ujian lalu submit (status SUBMITTED)
    const startRes = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: 'SESSION_TOKEN_REOPEN',
    });
    expect(startRes.attemptId).toBeDefined();

    await CbtExamPortalService.finishExamAttempt(startRes.attemptId);

    // 2. Jika mencoba start kembali tanpa reopen, harus throw error
    expect(
      CbtExamPortalService.startExamAttempt({
        participantId: participant.id,
        scheduleId: schedule.id,
        activeSessionToken: 'SESSION_TOKEN_REOPEN',
      }),
    ).rejects.toThrow('Anda telah menyelesaikan dan mengirimkan hasil ujian ini.');

    // 3. Reopen dengan token ruang salah harus ditolak
    expect(
      CbtExamPortalService.reopenAttempt({
        scheduleId: schedule.id,
        participantId: participant.id,
        roomToken: 'WRONGTOKEN',
      }),
    ).rejects.toThrow('Otorisasi gagal');

    // 4. Reopen dengan token ruang yang benar harus sukses
    const reopenRes = await CbtExamPortalService.reopenAttempt({
      scheduleId: schedule.id,
      participantId: participant.id,
      roomToken: tokenRuang,
      reason: 'Izin pengerjaan ulang oleh pengawas',
    });
    expect(reopenRes.success).toBe(true);

    // 5. Peserta sekarang dapat memulai ujian kembali secara fresh
    const restartRes = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: 'SESSION_TOKEN_REOPEN',
    });
    expect(restartRes.attemptId).toBeDefined();
    expect(restartRes.remainingSeconds).toBeGreaterThan(0);
  });

  it('harus mengelompokkan soal bergrup wacana saat startExamAttempt dan mengacak soal hanya di dalam grup saat acakSoal=true', async () => {
    const timestamp = Date.now();
    const now = new Date();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_GRP_${timestamp}`,
        judul: 'Bank Soal Bergrup Wacana',
        ownerUserId: 1,
      })
      .returning();

    const [passageA] = await cbtDb
      .insert(cbtQuestionPassages)
      .values({
        bankId: bank.id,
        judul: 'Wacana A',
        kontenMarkdown: 'Teks Wacana A',
      })
      .returning();

    const [passageB] = await cbtDb
      .insert(cbtQuestionPassages)
      .values({
        bankId: bank.id,
        judul: 'Wacana B',
        kontenMarkdown: 'Teks Wacana B',
      })
      .returning();

    const [qA1, qA2, qStandalone, qB1, qB2] = await cbtDb
      .insert(cbtQuestions)
      .values([
        {
          bankId: bank.id,
          passageId: passageA.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'A1',
          bobotDefault: '1.00',
        },
        {
          bankId: bank.id,
          passageId: passageA.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'A2',
          bobotDefault: '1.00',
        },
        { bankId: bank.id, passageId: null, tipeSoal: 'SINGLE_CHOICE', pertanyaanMarkdown: 'S1', bobotDefault: '1.00' },
        {
          bankId: bank.id,
          passageId: passageB.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'B1',
          bobotDefault: '1.00',
        },
        {
          bankId: bank.id,
          passageId: passageB.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'B2',
          bobotDefault: '1.00',
        },
      ])
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_GRP_${timestamp}`,
        judul: 'Ujian Acak Dalam Grup',
        ownerUserId: 1,
        durasiMenit: 60,
        acakSoal: true,
      })
      .returning();

    // Sengaja buat urutan qA1, qStandalone, qA2 (terpecah) -> harus dikonsolidasikan ke grup A (slot 0..1)
    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: qA1.id, urutan: 1, bobot: '1.00' },
      { examId: exam.id, questionId: qStandalone.id, urutan: 2, bobot: '1.00' },
      { examId: exam.id, questionId: qA2.id, urutan: 3, bobot: '1.00' },
      { examId: exam.id, questionId: qB1.id, urutan: 4, bobot: '1.00' },
      { examId: exam.id, questionId: qB2.id, urutan: 5, bobot: '1.00' },
    ]);

    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Grup Wacana',
        tokenRuang: `GRP${String(timestamp).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `NIM_GRP_${timestamp}`,
        namaLengkap: 'Peserta Grup Wacana',
      })
      .returning();

    const startRes = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: `SESS_GRP_${timestamp}`,
    });

    expect(startRes.questions).toHaveLength(5);
    // Slot 0..1 milik Wacana A + memiliki passage.id
    expect(new Set(startRes.questions.slice(0, 2).map((q) => q.id))).toEqual(new Set([qA1.id, qA2.id]));
    expect(startRes.questions[0].passage?.id).toBe(passageA.id);
    expect(startRes.questions[1].passage?.id).toBe(passageA.id);
    // Slot 2 milik soal mandiri
    expect(startRes.questions[2].id).toBe(qStandalone.id);
    expect(startRes.questions[2].passage ?? null).toBeNull();
    // Slot 3..4 milik Wacana B + memiliki passage.id
    expect(new Set(startRes.questions.slice(3, 5).map((q) => q.id))).toEqual(new Set([qB1.id, qB2.id]));
    expect(startRes.questions[3].passage?.id).toBe(passageB.id);
    expect(startRes.questions[4].passage?.id).toBe(passageB.id);
  });

  it('harus mendukung batch upsert jawaban (/session/answers) dan flush jawaban tertunda saat /session/finish', async () => {
    const timestamp = Date.now() + 99;
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_BATCH_${timestamp}`,
        judul: 'Bank Soal Uji Batch Sync',
        ownerUserId: 1,
      })
      .returning();

    const [q1, q2] = await cbtDb
      .insert(cbtQuestions)
      .values([
        {
          bankId: bank.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'Ibu kota Sulawesi Selatan adalah?',
          bobotDefault: '2.00',
        },
        {
          bankId: bank.id,
          tipeSoal: 'SHORT_ANSWER',
          pertanyaanMarkdown: 'Sebutkan simbol kimia air!',
          kunciIsianSingkat: ['H2O'],
          bobotDefault: '3.00',
        },
      ])
      .returning();

    const [optCorrect, optWrong] = await cbtDb
      .insert(cbtQuestionOptions)
      .values([
        { questionId: q1.id, label: 'A', teksMarkdown: 'Makassar', isCorrect: true, urutan: 1 },
        { questionId: q1.id, label: 'B', teksMarkdown: 'Sorowako', isCorrect: false, urutan: 2 },
      ])
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_BATCH_${timestamp}`,
        judul: 'Ujian Batch Sync',
        ownerUserId: 1,
        durasiMenit: 60,
        passingGrade: '50.00',
        resultVisibility: 'IMMEDIATE',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: q1.id, urutan: 1, bobot: '2.00' },
      { examId: exam.id, questionId: q2.id, urutan: 2, bobot: '3.00' },
    ]);

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Batch Sync',
        tokenRuang: `BCH${String(timestamp).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `NIM_BATCH_${timestamp}`,
        namaLengkap: 'Peserta Batch Sync',
        accessPinEncrypted: 'PINBATCH',
      })
      .returning();

    // 1. Start attempt
    const startRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          activeSessionToken: `SESS_BATCH_${timestamp}`,
        }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startData = (await startRes.json()) as { attemptId: number };
    expect(startData.attemptId).toBeGreaterThan(0);

    // 2. Simpan batch pertama (q1 salah + isDoubtful=true, q2 sementara salah)
    const batch1Res = await app.handle(
      new Request('http://localhost/cbt/portal/session/answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          answers: [
            { questionId: q1.id, selectedOptionIds: [optWrong.id], isDoubtful: true },
            { questionId: q2.id, answerText: 'CO2', isDoubtful: false },
          ],
        }),
      }),
    );
    expect(batch1Res.status).toBe(200);
    const batch1Data = (await batch1Res.json()) as { success: boolean; savedCount: number };
    expect(batch1Data.success).toBe(true);
    expect(batch1Data.savedCount).toBe(2);

    // 3. Upsert parsial q1: ubah opsi ke jawaban benar tanpa mengirim isDoubtful (flag ragu harus tetap true)
    const batch2Res = await app.handle(
      new Request('http://localhost/cbt/portal/session/answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          answers: [{ questionId: q1.id, selectedOptionIds: [optCorrect.id] }],
        }),
      }),
    );
    expect(batch2Res.status).toBe(200);

    const [savedQ1] = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.attemptId, startData.attemptId));
    expect(savedQ1).toBeDefined();

    // 4. Selesaikan ujian sambil mengirimkan jawaban q2 yang belum tersinkron ("H2O") + cek skor penuh (2 + 3 = 5)
    const finishRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          answers: [{ questionId: q2.id, answerText: 'H2O', isDoubtful: false }],
        }),
      }),
    );
    expect(finishRes.status).toBe(200);
    const finishData = (await finishRes.json()) as {
      success: boolean;
      finalScore: number;
      maxScore: number;
      scaledScore: number;
    };
    expect(finishData.success).toBe(true);
    expect(finishData.finalScore).toBe(5);
    expect(finishData.maxScore).toBe(5);
    expect(finishData.scaledScore).toBe(100);

    const finalAnswers = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.attemptId, startData.attemptId));
    const q1Row = finalAnswers.find((a) => a.questionId === q1.id);
    const q2Row = finalAnswers.find((a) => a.questionId === q2.id);
    expect(q1Row?.isDoubtful).toBe(true);
    expect(q1Row?.isCorrect).toBe(true);
    expect(q1Row?.scoreEarned).toBe('2.00');
    expect(q2Row?.answerText).toBe('H2O');
    expect(q2Row?.isCorrect).toBe(true);
    expect(q2Row?.scoreEarned).toBe('3.00');
  });
});
