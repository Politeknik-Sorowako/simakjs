import { describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  cbtAttemptAnswers,
  cbtAttemptAttachments,
  cbtAttemptSections,
  cbtAttempts,
  cbtCheatLogs,
  cbtExamQuestions,
  cbtExamSections,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestionPassages,
  cbtQuestions,
  cbtQuestionTopics,
  cbtSchedules,
} from '../models/cbt-schema';
import { CbtCredentialError, CbtExamPortalService } from '../services/cbt-portal.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { cbtDb } from '../utils/cbt-db';

/**
 * Fixture ringkas untuk pengujian portal CBT (bank soal + 1 butir PG + jadwal).
 * Dipakai oleh pengujian kapabilitas perangkat & rebinding sesi.
 */
async function seedCbtPortalFixture(params: { timestamp: number; tokenRuang: string; namaSesi: string }) {
  const now = new Date();
  const [bank] = await cbtDb
    .insert(cbtQuestionBanks)
    .values({ kode: `BANK_FIX_${params.timestamp}`, judul: 'Bank Soal Fixture', ownerUserId: 1 })
    .returning();

  const [question] = await cbtDb
    .insert(cbtQuestions)
    .values({
      bankId: bank.id,
      tipeSoal: 'SINGLE_CHOICE',
      pertanyaanMarkdown: 'Pilih A.',
      bobotDefault: '1.00',
    })
    .returning();

  await cbtDb.insert(cbtQuestionOptions).values({
    questionId: question.id,
    label: 'A',
    teksMarkdown: 'A',
    isCorrect: true,
    urutan: 1,
  });

  const [exam] = await cbtDb
    .insert(cbtExams)
    .values({
      kodeUjian: `EXAM_FIX_${params.timestamp}`,
      judul: 'Ujian Fixture',
      ownerUserId: 1,
      durasiMenit: 60,
      passingGrade: '1.00',
      maxCheatViolations: 5,
      resultVisibility: 'IMMEDIATE',
    })
    .returning();

  await cbtDb.insert(cbtExamQuestions).values({
    examId: exam.id,
    questionId: question.id,
    urutan: 1,
    bobot: '1.00',
  });

  const [schedule] = await cbtDb
    .insert(cbtSchedules)
    .values({
      examId: exam.id,
      namaSesi: params.namaSesi,
      tokenRuang: params.tokenRuang,
      waktuMulai: now,
      waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
      statusSesi: 'BERLANGSUNG',
    })
    .returning();

  return { bank, question, exam, schedule };
}

async function seedCbtSectionFixture(params: {
  timestamp: number;
  tokenRuang: string;
  namaSesi: string;
  allowSectionNavigation?: boolean;
}) {
  const now = new Date();
  const [bank] = await cbtDb
    .insert(cbtQuestionBanks)
    .values({ kode: `BANK_SEC_${params.timestamp}`, judul: 'Bank Soal Section', ownerUserId: 1 })
    .returning();

  const [topicA] = await cbtDb
    .insert(cbtQuestionTopics)
    .values({ bankId: bank.id, namaTopik: `Kelompok A ${params.timestamp}`, urutan: 1 })
    .returning();
  const [topicB] = await cbtDb
    .insert(cbtQuestionTopics)
    .values({ bankId: bank.id, namaTopik: `Kelompok B ${params.timestamp}`, urutan: 2 })
    .returning();

  const [questionA] = await cbtDb
    .insert(cbtQuestions)
    .values({
      bankId: bank.id,
      topicId: topicA.id,
      tipeSoal: 'SINGLE_CHOICE',
      pertanyaanMarkdown: 'Soal kelompok A.',
      bobotDefault: '1.00',
    })
    .returning();
  const [questionB] = await cbtDb
    .insert(cbtQuestions)
    .values({
      bankId: bank.id,
      topicId: topicB.id,
      tipeSoal: 'SINGLE_CHOICE',
      pertanyaanMarkdown: 'Soal kelompok B.',
      bobotDefault: '1.00',
    })
    .returning();

  const [optionA] = await cbtDb
    .insert(cbtQuestionOptions)
    .values({ questionId: questionA.id, label: 'A', teksMarkdown: 'A', isCorrect: true, urutan: 1 })
    .returning();
  const [optionB] = await cbtDb
    .insert(cbtQuestionOptions)
    .values({ questionId: questionB.id, label: 'A', teksMarkdown: 'A', isCorrect: true, urutan: 1 })
    .returning();

  const [exam] = await cbtDb
    .insert(cbtExams)
    .values({
      kodeUjian: `EXAM_SEC_${params.timestamp}`,
      judul: 'Ujian Section Fixture',
      ownerUserId: 1,
      durasiMenit: 60,
      passingGrade: '1.00',
      maxCheatViolations: 5,
      resultVisibility: 'IMMEDIATE',
      sectionsEnabled: true,
      allowSectionNavigation: Boolean(params.allowSectionNavigation),
      sectionsEnabledAt: now,
    })
    .returning();

  await cbtDb.insert(cbtExamQuestions).values([
    { examId: exam.id, questionId: questionA.id, urutan: 1, bobot: '1.00' },
    { examId: exam.id, questionId: questionB.id, urutan: 2, bobot: '1.00' },
  ]);
  await cbtDb.insert(cbtExamSections).values([
    {
      examId: exam.id,
      sectionKey: `topic:${topicA.id}`,
      groupType: 'TOPIC',
      nama: 'Kelompok A',
      urutan: 1,
      durasiMenit: 1,
    },
    {
      examId: exam.id,
      sectionKey: `topic:${topicB.id}`,
      groupType: 'TOPIC',
      nama: 'Kelompok B',
      urutan: 2,
      durasiMenit: null,
    },
  ]);

  const [schedule] = await cbtDb
    .insert(cbtSchedules)
    .values({
      examId: exam.id,
      namaSesi: params.namaSesi,
      tokenRuang: params.tokenRuang,
      waktuMulai: now,
      waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
      statusSesi: 'BERLANGSUNG',
    })
    .returning();

  return { bank, topicA, topicB, questionA, questionB, optionA, optionB, exam, schedule };
}

describe('CBT Exam Portal & Security Guard', () => {
  it('mengekspos status Turnstile global dan tidak memblokir login saat verifikasi lolos', async () => {
    await SystemParameterService.set('CBT_LOGIN_TURNSTILE_ENABLED', 'true');
    try {
      const statusRes = await app.handle(new Request('http://localhost/cbt/portal/turnstile-status'));
      expect(statusRes.status).toBe(200);
      const statusBody = (await statusRes.json()) as { enabled: boolean; configured: boolean };
      expect(statusBody.enabled).toBe(true);
      expect(typeof statusBody.configured).toBe('boolean');

      // NODE_ENV=test membuat verifyTurnstile selalu lolos; login harus lanjut ke
      // validasi kredensial (bukan berhenti dengan TURNSTILE_FAILED).
      const loginRes = await app.handle(
        new Request('http://localhost/cbt/portal/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nomorPeserta: 'TURNSTILE_FIXTURE_999',
            accessPin: '123456',
            tokenRuang: 'INVALID',
          }),
        }),
      );
      expect(loginRes.status).toBe(400);
      const loginBody = (await loginRes.json()) as { code?: string };
      expect(loginBody.code).not.toBe('TURNSTILE_FAILED');
    } finally {
      await SystemParameterService.set('CBT_LOGIN_TURNSTILE_ENABLED', 'false');
    }
  });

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
        proctorSettings: { maxCheatViolations: 2 },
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

    // Waktu terkunci dicatat agar durasi terblokir dapat dilaporkan di log pengawas.
    const [lockedAttempt] = await cbtDb
      .select()
      .from(cbtAttempts)
      .where(eq(cbtAttempts.id, attemptDetail.attemptId))
      .limit(1);
    expect(lockedAttempt.lockedAt).toBeInstanceOf(Date);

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

  it('harus menyinkronkan antrean pelanggaran offline dengan idempotency & menonaktifkan idle-timer freeze saat melanggar', async () => {
    const timestamp = Date.now();
    const now = new Date();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_OFF_${timestamp}`,
        judul: 'Bank Soal Offline Proctor',
        ownerUserId: 1,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Jelaskan konsep...',
        bobotDefault: '10.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EX_OFF_${timestamp}`,
        judul: 'Ujian Offline Proctor',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        maxCheatViolations: 2,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({ examId: exam.id, questionId: q1.id, urutan: 1, bobot: '10.00' });

    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Offline Proctor',
        tokenRuang: `OF${String(timestamp).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
        proctorSettings: {
          autoFreezeIdleTimer: true,
          idleThresholdSeconds: 10,
          maxCheatViolations: 2,
        },
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `OFF_${timestamp}`,
        namaLengkap: 'Peserta Offline',
        participantType: 'EXTERNAL',
      })
      .returning();

    const startRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken: `SESS_OFF_${timestamp}`,
          deviceFingerprint: `dev_off_${timestamp}`,
        }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startData = (await startRes.json()) as { attemptId: number };

    const [initialAttempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, startData.attemptId));
    // Simulasikan peserta offline/idle selama 120 detik
    await cbtDb
      .update(cbtAttempts)
      .set({ lastHeartbeatAt: new Date(Date.now() - 120_000) })
      .where(eq(cbtAttempts.id, startData.attemptId));

    // 1. Kembali online & kirim 1 pelanggaran offline
    const hb1 = await app.handle(
      new Request('http://localhost/cbt/portal/session/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': `SESS_OFF_${timestamp}`,
          'x-cbt-device-id': `dev_off_${timestamp}`,
        },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          pendingCheatEvents: [
            {
              clientEventId: 'ev_offline_1',
              eventType: 'TAB_SWITCH',
              keterangan: 'Pindah tab saat offline',
              wasOffline: true,
              occurredAt: new Date().toISOString(),
            },
          ],
        }),
      }),
    );
    expect(hb1.status).toBe(200);
    const hb1Data = (await hb1.json()) as {
      violationCount: number;
      isLocked: boolean;
      syncedEventIds: string[];
    };
    expect(hb1Data.syncedEventIds).toEqual(['ev_offline_1']);
    expect(hb1Data.violationCount).toBe(1);
    expect(hb1Data.isLocked).toBe(false);

    // Pastikan autoFreezeIdleTimer tidak memperpanjang expiresAt saat ada pelanggaran offline
    const [afterHb1] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, startData.attemptId));
    expect(afterHb1.expiresAt.getTime()).toBe(initialAttempt.expiresAt.getTime());

    // 2. Retry ev_offline_1 + ev_offline_2 -> ev_offline_1 harus dideduplikasi, total pelanggaran = 2 -> LOCKED
    const hb2 = await app.handle(
      new Request('http://localhost/cbt/portal/session/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': `SESS_OFF_${timestamp}`,
          'x-cbt-device-id': `dev_off_${timestamp}`,
        },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          pendingCheatEvents: [
            {
              clientEventId: 'ev_offline_1',
              eventType: 'TAB_SWITCH',
              keterangan: 'Pindah tab saat offline',
              wasOffline: true,
            },
            {
              clientEventId: 'ev_offline_2',
              eventType: 'EXIT_FULLSCREEN',
              keterangan: 'Keluar fullscreen saat offline',
              wasOffline: true,
            },
          ],
        }),
      }),
    );
    expect(hb2.status).toBe(200);
    const hb2Data = (await hb2.json()) as {
      violationCount: number;
      isLocked: boolean;
      syncedEventIds: string[];
    };
    expect(hb2Data.syncedEventIds).toEqual(['ev_offline_1', 'ev_offline_2']);
    expect(hb2Data.violationCount).toBe(2);
    expect(hb2Data.isLocked).toBe(true);

    const logs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, startData.attemptId));
    expect(logs).toHaveLength(2);
  });

  it('mencatat peserta kembali mengerjakan tanpa menambah hitungan pelanggaran', async () => {
    const timestamp = Date.now();
    const { schedule } = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `RT${String(timestamp).slice(-4)}`,
      namaSesi: 'Sesi Return To Exam',
    });

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `RET_${timestamp}`,
        namaLengkap: 'Peserta Kembali',
        participantType: 'EXTERNAL',
      })
      .returning();

    const sessionToken = `SESS_RET_${timestamp}`;
    const deviceFingerprint = `dev_ret_${timestamp}`;

    const startRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken,
          deviceFingerprint,
        }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startData = (await startRes.json()) as { attemptId: number };

    const awayStartedAt = new Date(Date.now() - 45_000).toISOString();
    const hb = await app.handle(
      new Request('http://localhost/cbt/portal/session/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': sessionToken,
          'x-cbt-device-id': deviceFingerprint,
        },
        body: JSON.stringify({
          attemptId: startData.attemptId,
          pendingCheatEvents: [
            {
              clientEventId: 'ev_return_1',
              eventType: 'RETURN_TO_EXAM',
              keterangan: 'Peserta kembali mengerjakan ujian.',
              occurredAt: new Date().toISOString(),
              metadata: {
                durationMs: 45_000,
                awayStartedAt,
                relatedEventType: 'TAB_SWITCH',
              },
            },
          ],
        }),
      }),
    );

    expect(hb.status).toBe(200);
    const hbData = (await hb.json()) as { violationCount: number; isLocked: boolean; syncedEventIds: string[] };
    expect(hbData.syncedEventIds).toEqual(['ev_return_1']);
    expect(hbData.violationCount).toBe(0);
    expect(hbData.isLocked).toBe(false);

    const logs = await cbtDb
      .select()
      .from(cbtCheatLogs)
      .where(and(eq(cbtCheatLogs.attemptId, startData.attemptId), eq(cbtCheatLogs.eventType, 'RETURN_TO_EXAM')));
    expect(logs).toHaveLength(1);
    const metadata = logs[0].metadataJson as Record<string, unknown>;
    expect(metadata.isViolation).toBe(false);
    expect(typeof metadata.durationMs).toBe('number');
    expect(metadata.durationMs as number).toBeGreaterThanOrEqual(44_000);
    expect(metadata.durationMs as number).toBeLessThanOrEqual(46_500);
  });

  it('menandai gap heartbeat tanpa memblokir simpan jawaban (guard default mati)', async () => {
    const timestamp = Date.now();
    const { schedule, question } = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `HG${String(timestamp).slice(-4)}`,
      namaSesi: 'Sesi Heartbeat Guard',
    });

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `HG_${timestamp}`,
        namaLengkap: 'Peserta Gap',
        participantType: 'EXTERNAL',
      })
      .returning();

    const sessionToken = `SESS_HG_${timestamp}`;
    const deviceFingerprint = `dev_hg_${timestamp}`;

    const startRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken,
          deviceFingerprint,
        }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startData = (await startRes.json()) as { attemptId: number };

    await SystemParameterService.set('CBT_HEARTBEAT_GUARD_ENABLED', 'true');
    await SystemParameterService.set('CBT_HEARTBEAT_MAX_GAP_SECONDS', '60');
    try {
      await cbtDb
        .update(cbtAttempts)
        .set({ lastHeartbeatAt: new Date(Date.now() - 5 * 60_000) })
        .where(eq(cbtAttempts.id, startData.attemptId));

      const hb = await app.handle(
        new Request('http://localhost/cbt/portal/session/heartbeat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-cbt-session-token': sessionToken,
            'x-cbt-device-id': deviceFingerprint,
          },
          body: JSON.stringify({ attemptId: startData.attemptId }),
        }),
      );
      expect(hb.status).toBe(200);
      const hbData = (await hb.json()) as { heartbeatGapSuspected: boolean; heartbeatGapSeconds: number };
      expect(hbData.heartbeatGapSuspected).toBe(true);
      expect(hbData.heartbeatGapSeconds).toBeGreaterThanOrEqual(290);

      const [flagged] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, startData.attemptId));
      expect(flagged.heartbeatGapCount).toBeGreaterThanOrEqual(1);
      expect(flagged.lastHeartbeatGapSeconds).toBeGreaterThanOrEqual(290);

      // Jawaban tetap disimpan walau attempt ditandai.
      const answerRes = await app.handle(
        new Request('http://localhost/cbt/portal/session/answer', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-cbt-session-token': sessionToken,
            'x-cbt-device-id': deviceFingerprint,
          },
          body: JSON.stringify({
            attemptId: startData.attemptId,
            questionId: question.id,
            answerText: 'jawaban tetap',
          }),
        }),
      );
      expect(answerRes.status).toBe(200);
    } finally {
      await SystemParameterService.set('CBT_HEARTBEAT_GUARD_ENABLED', 'false');
      await SystemParameterService.set('CBT_HEARTBEAT_MAX_GAP_SECONDS', '120');
    }
  });

  it('membatasi peserta hanya bisa mengerjakan 1 sesi CBT dari 1 perangkat (anti-joki) & mendukung reset-device pengawas', async () => {
    const timestamp = Date.now();
    const now = new Date();
    const tokenRuang = `SD${String(timestamp).slice(-4)}`;

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_SD_${timestamp}`,
        judul: 'Bank Soal Single Device',
        ownerUserId: 1,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Pertanyaan 1',
        bobotDefault: '10.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EX_SD_${timestamp}`,
        judul: 'Ujian 1 Perangkat',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        maxCheatViolations: 5,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({ examId: exam.id, questionId: q1.id, urutan: 1, bobot: '10.00' });

    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Single Device',
        tokenRuang,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
        proctorSettings: { allowedBrowsers: ['ALL'] },
      })
      .returning();

    const nomorPeserta = `SD_${timestamp}`;
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta,
        namaLengkap: 'Peserta Satu Perangkat',
        participantType: 'EXTERNAL',
        accessPinEncrypted: 'PINSD1',
      })
      .returning();

    // 1. Perangkat A login & mulai ujian
    const loginARes = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cbt-device-id': 'dev_A' },
        body: JSON.stringify({
          nomorPeserta,
          accessPin: 'PINSD1',
          tokenRuang,
          deviceFingerprint: 'dev_A',
        }),
      }),
    );
    expect(loginARes.status).toBe(200);
    const loginAData = (await loginARes.json()) as { sessionToken: string };

    const startARes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': loginAData.sessionToken,
          'x-cbt-device-id': 'dev_A',
        },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken: loginAData.sessionToken,
          deviceFingerprint: 'dev_A',
        }),
      }),
    );
    expect(startARes.status).toBe(200);
    const { attemptId } = (await startARes.json()) as { attemptId: number };

    // 2. Perangkat B (joki) ditolak pada login, start, maupun saveAnswers
    const loginBRes = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cbt-device-id': 'dev_B' },
        body: JSON.stringify({
          nomorPeserta,
          accessPin: 'PINSD1',
          tokenRuang,
          deviceFingerprint: 'dev_B',
        }),
      }),
    );
    expect(loginBRes.status).toBe(409);
    expect((await loginBRes.json()).code).toBe('DEVICE_MISMATCH');

    const startBRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cbt-device-id': 'dev_B' },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken: 'fake_token_b',
          deviceFingerprint: 'dev_B',
        }),
      }),
    );
    expect(startBRes.status).toBe(409);

    const saveBRes = await app.handle(
      new Request('http://localhost/cbt/portal/session/answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cbt-device-id': 'dev_B' },
        body: JSON.stringify({
          attemptId,
          answers: [{ questionId: q1.id, answerText: 'Joki' }],
          deviceFingerprint: 'dev_B',
        }),
      }),
    );
    expect(saveBRes.status).toBe(409);

    // Log MULTI_DEVICE_ATTEMPT harus tercatat
    const cheatLogs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attemptId));
    expect(cheatLogs.filter((l) => l.eventType === 'MULTI_DEVICE_ATTEMPT').length).toBeGreaterThanOrEqual(3);

    // 3. Perangkat A tetap berjalan normal
    const saveARes = await app.handle(
      new Request('http://localhost/cbt/portal/session/answers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': loginAData.sessionToken,
          'x-cbt-device-id': 'dev_A',
        },
        body: JSON.stringify({
          attemptId,
          answers: [{ questionId: q1.id, answerText: 'Jawaban Asli' }],
        }),
      }),
    );
    expect(saveARes.status).toBe(200);

    // 4. Pengawas mengizinkan pindah perangkat -> Perangkat A tertendang, Perangkat B berhasil masuk
    await CbtProctorService.resetParticipantDevice(schedule.id, attemptId, 1, 'Pengawas Ruang', 'Ganti perangkat');

    const saveAAfterReset = await app.handle(
      new Request('http://localhost/cbt/portal/session/answers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': loginAData.sessionToken,
          'x-cbt-device-id': 'dev_A',
        },
        body: JSON.stringify({
          attemptId,
          answers: [{ questionId: q1.id, answerText: 'Setelah Reset' }],
        }),
      }),
    );
    expect(saveAAfterReset.status).toBe(409);
    expect((await saveAAfterReset.json()).code).toBe('SESSION_REVOKED');

    const loginBAfter = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-cbt-device-id': 'dev_B' },
        body: JSON.stringify({
          nomorPeserta,
          accessPin: 'PINSD1',
          tokenRuang,
          deviceFingerprint: 'dev_B',
        }),
      }),
    );
    expect(loginBAfter.status).toBe(200);
    const loginBData = (await loginBAfter.json()) as { sessionToken: string };

    const startBAfter = await app.handle(
      new Request('http://localhost/cbt/portal/session/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cbt-session-token': loginBData.sessionToken,
          'x-cbt-device-id': 'dev_B',
        },
        body: JSON.stringify({
          participantId: participant.id,
          scheduleId: schedule.id,
          sessionToken: loginBData.sessionToken,
          deviceFingerprint: 'dev_B',
        }),
      }),
    );
    expect(startBAfter.status).toBe(200);
  });

  it('secara default mengizinkan smartphone/tablet (blockMobile: false) & toleransi 5 pelanggaran, serta tetap memblokir bila blockMobile: true', async () => {
    const timestamp = Date.now();
    const now = new Date();
    const tokenDefault = `DF${String(timestamp).slice(-4)}`;
    const tokenBlocked = `BK${String(timestamp).slice(-4)}`;

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_MOB_${timestamp}`,
        judul: 'Bank Soal Mobile Default',
        ownerUserId: 1,
      })
      .returning();

    const examRes = await CbtProctorService.createExam(
      {
        kodeUjian: `EX_MOB_${timestamp}`,
        judul: 'Ujian Mobile Default',
        bankId: bank.id,
        durasiMenit: 60,
      },
      { id: 1, nama: 'Admin Test', email: 'admin@simak.id', role: 'admin' },
    );
    const exam = examRes.data;

    expect(exam.maxCheatViolations).toBe(5);

    const [schedDefault] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Default Allow Mobile',
        tokenRuang: tokenDefault,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const [schedBlocked] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Explicit Block Mobile',
        tokenRuang: tokenBlocked,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
        proctorSettings: { allowedBrowsers: ['CHROME'], blockMobile: true, maxCheatViolations: 5 },
      })
      .returning();

    const nomorA = `MOB_A_${timestamp}`;
    const nomorB = `MOB_B_${timestamp}`;

    await cbtDb.insert(cbtParticipants).values([
      {
        scheduleId: schedDefault.id,
        nomorPeserta: nomorA,
        namaLengkap: 'Peserta Smartphone Default',
        participantType: 'EXTERNAL',
        accessPinEncrypted: 'PINM01',
      },
      {
        scheduleId: schedBlocked.id,
        nomorPeserta: nomorB,
        namaLengkap: 'Peserta Smartphone Ditolak',
        participantType: 'EXTERNAL',
        accessPinEncrypted: 'PINM02',
      },
    ]);

    const mobileUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

    const allowRes = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': mobileUa,
          'x-cbt-device-id': `mob_dev_${timestamp}`,
        },
        body: JSON.stringify({
          nomorPeserta: nomorA,
          accessPin: 'PINM01',
          tokenRuang: tokenDefault,
          deviceFingerprint: `mob_dev_${timestamp}`,
        }),
      }),
    );
    expect(allowRes.status).toBe(200);
    const allowData = (await allowRes.json()) as {
      proctorSettings: { blockMobile?: boolean; maxCheatViolations?: number };
    };
    expect(allowData.proctorSettings.blockMobile).toBe(false);
    expect(allowData.proctorSettings.maxCheatViolations).toBe(3);

    const rejectRes = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': mobileUa,
          'x-cbt-device-id': `mob_dev_b_${timestamp}`,
        },
        body: JSON.stringify({
          nomorPeserta: nomorB,
          accessPin: 'PINM02',
          tokenRuang: tokenBlocked,
          deviceFingerprint: `mob_dev_b_${timestamp}`,
        }),
      }),
    );
    expect(rejectRes.status).toBe(400);
    const rejectData = (await rejectRes.json()) as { error: string };
    expect(rejectData.error).toContain('smartphone atau tablet');

    // iPadOS 13+ memakai UA macOS (mode desktop). Info layar sentuh dari klien
    // harus tetap membuat perangkat dikenali sebagai tablet.
    const nomorC = `MOB_C_${timestamp}`;
    await cbtDb.insert(cbtParticipants).values({
      scheduleId: schedBlocked.id,
      nomorPeserta: nomorC,
      namaLengkap: 'Peserta iPad Mode Desktop',
      participantType: 'EXTERNAL',
      accessPinEncrypted: 'PINM03',
    });

    const ipadDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

    const ipadRes = await app.handle(
      new Request('http://localhost/cbt/portal/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'user-agent': ipadDesktopUa,
          'x-cbt-device-id': `ipad_dev_${timestamp}`,
        },
        body: JSON.stringify({
          nomorPeserta: nomorC,
          accessPin: 'PINM03',
          tokenRuang: tokenBlocked,
          deviceFingerprint: `ipad_dev_${timestamp}`,
          clientInfo: { touch: true, isTouch: true, screen: { width: 1024, height: 1366, dpr: 2 } },
        }),
      }),
    );
    expect(ipadRes.status).toBe(400);
    expect(((await ipadRes.json()) as { error: string }).error).toContain('smartphone atau tablet');
  });

  it('mengabaikan EXIT_FULLSCREEN untuk perangkat iOS yang tidak mendukung Fullscreen API', async () => {
    const timestamp = Date.now();
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_IOS_${timestamp}`, judul: 'Bank Soal iOS', ownerUserId: 1 })
      .returning();

    const [question] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Pilih A.',
        bobotDefault: '1.00',
      })
      .returning();

    const [option] = await cbtDb
      .insert(cbtQuestionOptions)
      .values({ questionId: question.id, label: 'A', teksMarkdown: 'A', isCorrect: true, urutan: 1 })
      .returning();
    expect(option.id).toBeDefined();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_IOS_${timestamp}`,
        judul: 'Ujian iOS',
        ownerUserId: 1,
        durasiMenit: 60,
        passingGrade: '1.00',
        maxCheatViolations: 3,
        resultVisibility: 'IMMEDIATE',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: question.id,
      urutan: 1,
      bobot: '1.00',
    });

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi iOS',
        tokenRuang: 'IOS123',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({ scheduleId: schedule.id, nomorPeserta: `IOS_${timestamp}`, namaLengkap: 'Peserta iPhone' })
      .returning();

    const attempt = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: `ios_token_${timestamp}`,
      deviceFingerprint: `ios_dev_${timestamp}`,
      userAgent: iphoneUa,
      clientInfo: { screen: { width: 390, height: 844, dpr: 3 }, timezone: 'Asia/Makassar' },
    });

    const [stored] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.attemptId)).limit(1);
    expect(stored.deviceInfo?.deviceType).toBe('mobile');
    expect(stored.deviceInfo?.os.name).toBe('iOS');
    expect(stored.deviceInfo?.fullscreenSupported).toBe(false);
    expect(stored.deviceInfo?.screen?.width).toBe(390);

    const exitFullscreenHb = await CbtExamPortalService.heartbeat({
      attemptId: attempt.attemptId,
      userAgent: iphoneUa,
      pendingCheatEvents: [
        {
          clientEventId: 'ios-exit-fullscreen-1',
          eventType: 'EXIT_FULLSCREEN',
          keterangan: 'Peserta keluar dari mode layar penuh.',
        },
      ],
    });
    expect(exitFullscreenHb.violationCount).toBe(0);
    // Event yang diabaikan tetap harus di-ack agar antrean lokal klien dibersihkan.
    expect(exitFullscreenHb.syncedEventIds).toContain('ios-exit-fullscreen-1');

    // Pelanggaran lain tetap dihitung normal.
    const tabSwitchHb = await CbtExamPortalService.heartbeat({
      attemptId: attempt.attemptId,
      userAgent: iphoneUa,
      cheatEvent: {
        eventType: 'TAB_SWITCH',
        keterangan: 'Peserta beralih tab.',
      },
    });
    expect(tabSwitchHb.violationCount).toBe(1);
  });

  it('hanya mengabaikan EXIT_FULLSCREEN untuk perangkat non-desktop yang melaporkan fullscreen tidak tersedia', async () => {
    const timestamp = Date.now();
    const { schedule } = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `CF${String(timestamp).slice(-4)}`,
      namaSesi: 'Sesi Kapabilitas Fullscreen',
    });

    const androidUa =
      'Mozilla/5.0 (Linux; Android 14; SM-A525F Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    const desktopUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

    const [androidParticipant] = await cbtDb
      .insert(cbtParticipants)
      .values({ scheduleId: schedule.id, nomorPeserta: `AND_${timestamp}`, namaLengkap: 'Peserta Android' })
      .returning();
    const [desktopParticipant] = await cbtDb
      .insert(cbtParticipants)
      .values({ scheduleId: schedule.id, nomorPeserta: `WIN_${timestamp}`, namaLengkap: 'Peserta Desktop' })
      .returning();

    const androidAttempt = await CbtExamPortalService.startExamAttempt({
      participantId: androidParticipant.id,
      scheduleId: schedule.id,
      activeSessionToken: `and_token_${timestamp}`,
      deviceFingerprint: `and_dev_${timestamp}`,
      userAgent: androidUa,
      clientInfo: {
        touch: true,
        isTouch: true,
        displayMode: 'browser',
        fullscreenSupported: true,
        fullscreenCapability: 'absent',
        screen: { width: 412, height: 915, dpr: 2.6 },
        timezone: 'Asia/Makassar',
      },
    });

    const androidHb = await CbtExamPortalService.heartbeat({
      attemptId: androidAttempt.attemptId,
      userAgent: androidUa,
      pendingCheatEvents: [
        {
          clientEventId: `and-exit-${timestamp}`,
          eventType: 'EXIT_FULLSCREEN',
          keterangan: 'Peserta keluar dari mode layar penuh.',
        },
      ],
    });
    expect(androidHb.violationCount).toBe(0);
    expect(androidHb.syncedEventIds).toContain(`and-exit-${timestamp}`);

    // Klien desktop tidak boleh menghindari penegakan fullscreen dengan mengaku
    // "tidak didukung" — UA desktop tetap dihitung sebagai pelanggaran.
    const desktopAttempt = await CbtExamPortalService.startExamAttempt({
      participantId: desktopParticipant.id,
      scheduleId: schedule.id,
      activeSessionToken: `win_token_${timestamp}`,
      deviceFingerprint: `win_dev_${timestamp}`,
      userAgent: desktopUa,
      clientInfo: {
        touch: false,
        isTouch: false,
        displayMode: 'browser',
        fullscreenSupported: true,
        fullscreenCapability: 'absent',
      },
    });

    const desktopHb = await CbtExamPortalService.heartbeat({
      attemptId: desktopAttempt.attemptId,
      userAgent: desktopUa,
      pendingCheatEvents: [
        {
          clientEventId: `desktop-exit-${timestamp}`,
          eventType: 'EXIT_FULLSCREEN',
          keterangan: 'Peserta keluar dari mode layar penuh.',
        },
      ],
    });
    expect(desktopHb.violationCount).toBe(1);
  });

  it('melanjutkan sesi dari perangkat yang sama pada konteks browser berbeda tanpa pelanggaran', async () => {
    const timestamp = Date.now();
    const pin = 'PINC01';
    const tokenRuang = `RB${String(timestamp).slice(-4)}`;
    const { schedule } = await seedCbtPortalFixture({
      timestamp,
      tokenRuang,
      namaSesi: 'Sesi Rebind Perangkat',
    });

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `RB_${timestamp}`,
        namaLengkap: 'Peserta Rebind',
        participantType: 'EXTERNAL',
        accessPinEncrypted: pin,
      })
      .returning();

    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
    const ipAddress = '203.0.113.9';
    const deviceA = `rb_dev_a_${timestamp}`;
    const deviceB = `rb_dev_b_${timestamp}`;

    const attempt = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: schedule.id,
      activeSessionToken: `rb_token_${timestamp}`,
      deviceFingerprint: deviceA,
      ipAddress,
      userAgent: ua,
      clientInfo: { touch: true, isTouch: true, displayMode: 'browser', fullscreenCapability: 'absent' },
    });

    // Sesi lama sudah tidak mengirim heartbeat (mis. peserta berpindah dari tab
    // Safari ke mode aplikasi pada perangkat yang sama).
    await cbtDb
      .update(cbtAttempts)
      .set({ lastHeartbeatAt: new Date(Date.now() - 120_000) })
      .where(eq(cbtAttempts.id, attempt.attemptId));

    const login = await CbtExamPortalService.loginParticipant({
      nomorPeserta: participant.nomorPeserta,
      accessPin: pin,
      tokenRuang,
      deviceFingerprint: deviceB,
      ipAddress,
      userAgent: ua,
    });
    expect(login.sessionToken).toBeTruthy();

    const [stored] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.attemptId)).limit(1);
    expect(stored.deviceFingerprint).toBe(deviceB);
    expect(stored.cheatViolationCount).toBe(0);

    const logs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attempt.attemptId));
    const rebindLog = logs.find((log) => (log.metadataJson as { autoRebind?: boolean } | null)?.autoRebind === true);
    expect(rebindLog).toBeDefined();
  });

  it('membekukan konten soal/opsi per attempt & menolak edit saat peserta masih mengerjakan', async () => {
    const timestamp = Date.now();
    const fixture = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `SNP${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Snapshot',
    });

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `SNP${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Snapshot',
        participantType: 'MAHASISWA',
      })
      .returning();

    // Kegagalan kredensial harus bertipe khusus agar controller tidak
    // menghitung error DB/internal sebagai percobaan PIN.
    await expect(
      CbtExamPortalService.loginParticipant({
        nomorPeserta: participant.nomorPeserta,
        accessPin: 'PIN-SALAH',
        tokenRuang: fixture.schedule.tokenRuang,
      }),
    ).rejects.toBeInstanceOf(CbtCredentialError);

    const startParams = {
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: `sess_snapshot_${timestamp}`,
      deviceFingerprint: `fp_snapshot_${timestamp}`,
      ipAddress: '10.10.10.10',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    };

    const first = await CbtExamPortalService.startExamAttempt(startParams);
    expect(first.questions[0].pertanyaanMarkdown).toBe('Pilih A.');
    expect(first.questions[0].opsi[0].teksMarkdown).toBe('A');

    // Snapshot tersimpan.
    const [attemptRow] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, first.attemptId)).limit(1);
    expect(attemptRow.questionSnapshotJson).toBeTruthy();

    // Edit langsung ke DB (mensimulasikan perubahan konten oleh penulis).
    await cbtDb
      .update(cbtQuestions)
      .set({ pertanyaanMarkdown: 'Pertanyaan sudah diubah.' })
      .where(eq(cbtQuestions.id, fixture.question.id));
    await cbtDb
      .update(cbtQuestionOptions)
      .set({ teksMarkdown: 'Opsi sudah diubah.' })
      .where(eq(cbtQuestionOptions.questionId, fixture.question.id));

    // Peserta reload/reconnect: tetap melihat konten snapshot.
    const resumed = await CbtExamPortalService.startExamAttempt(startParams);
    expect(resumed.questions[0].pertanyaanMarkdown).toBe('Pilih A.');
    expect(resumed.questions[0].opsi[0].teksMarkdown).toBe('A');

    // Perubahan konten via API ditolak saat attempt masih berjalan.
    await expect(
      CbtProctorService.saveExamQuestion(
        fixture.exam.id,
        {
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'Pertanyaan baru.',
          bobot: 1,
          opsi: [
            { label: 'A', teksMarkdown: 'A', isCorrect: true },
            { label: 'B', teksMarkdown: 'B', isCorrect: false },
          ],
        },
        1,
        fixture.question.id,
      ),
    ).rejects.toThrow(/tidak dapat diubah/i);
  });

  it('menerapkan kelompok soal berurutan, mengunci jawaban kelompok lama, dan menyelesaikan ujian di kelompok terakhir', async () => {
    const timestamp = Date.now();
    const fixture = await seedCbtSectionFixture({
      timestamp,
      tokenRuang: `SEC${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Section Manual',
    });
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `SEC${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Section',
        participantType: 'MAHASISWA',
      })
      .returning();

    const sessionToken = `sess_section_${timestamp}`;
    const deviceFingerprint = `fp_section_${timestamp}`;
    const started = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.40',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    expect(started.sectionsEnabled).toBe(true);
    expect(started.sections).toHaveLength(2);
    expect(started.currentSectionKey).toBe(`topic:${fixture.topicA.id}`);
    expect(started.questions.every((question) => Boolean(question.sectionKey))).toBe(true);

    // Jawaban ke kelompok yang belum aktif ditolak.
    await expect(
      CbtExamPortalService.saveAnswersBatch({
        attemptId: started.attemptId,
        answers: [{ questionId: fixture.questionB.id, selectedOptionIds: [fixture.optionB.id] }],
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/kelompok soal lain|dikunci/i);

    // Jawaban kelompok aktif diterima.
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.questionA.id, selectedOptionIds: [fixture.optionA.id] }],
      sessionToken,
      deviceFingerprint,
    });

    // Maju manual ke kelompok B.
    const advanced = await CbtExamPortalService.advanceAttemptSection({
      attemptId: started.attemptId,
      currentSectionKey: `topic:${fixture.topicA.id}`,
      reason: 'MANUAL',
      sessionToken,
      deviceFingerprint,
    });
    expect(advanced.done).toBe(false);
    expect(advanced.currentSectionKey).toBe(`topic:${fixture.topicB.id}`);

    // Jawaban kelompok A sekarang terkunci.
    await expect(
      CbtExamPortalService.saveAnswersBatch({
        attemptId: started.attemptId,
        answers: [{ questionId: fixture.questionA.id, selectedOptionIds: [fixture.optionA.id] }],
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/sudah dikunci|tidak aktif/i);

    // Jawaban kelompok B diterima.
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.questionB.id, selectedOptionIds: [fixture.optionB.id] }],
      sessionToken,
      deviceFingerprint,
    });

    // Maju dari kelompok terakhir -> submit.
    const finished = await CbtExamPortalService.advanceAttemptSection({
      attemptId: started.attemptId,
      currentSectionKey: `topic:${fixture.topicB.id}`,
      reason: 'MANUAL',
      sessionToken,
      deviceFingerprint,
    });
    expect(finished.done).toBe(true);

    const [attemptRow] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, started.attemptId)).limit(1);
    expect(attemptRow.status).toBe('SUBMITTED');
  });

  it('auto-advance kelompok ber-timer saat heartbeat dan mempertahankan waktu absolut', async () => {
    const timestamp = Date.now() + 1;
    const fixture = await seedCbtSectionFixture({
      timestamp,
      tokenRuang: `SAT${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Section Auto',
    });
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `SAT${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Auto Section',
        participantType: 'MAHASISWA',
      })
      .returning();

    const sessionToken = `sess_auto_section_${timestamp}`;
    const deviceFingerprint = `fp_auto_section_${timestamp}`;
    const started = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.41',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    // Paksa timer kelompok A habis.
    await cbtDb
      .update(cbtAttemptSections)
      .set({ expiresAt: new Date(Date.now() - 5_000) })
      .where(
        and(
          eq(cbtAttemptSections.attemptId, started.attemptId),
          eq(cbtAttemptSections.sectionKey, `topic:${fixture.topicA.id}`),
        ),
      );

    const heartbeat = await CbtExamPortalService.heartbeat({
      attemptId: started.attemptId,
      sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.41',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    expect(heartbeat.sectionsEnabled).toBe(true);
    expect(heartbeat.currentSectionKey).toBe(`topic:${fixture.topicB.id}`);
    expect(heartbeat.autoAdvanced).toBe(true);

    const [sectionA] = await cbtDb
      .select()
      .from(cbtAttemptSections)
      .where(
        and(
          eq(cbtAttemptSections.attemptId, started.attemptId),
          eq(cbtAttemptSections.sectionKey, `topic:${fixture.topicA.id}`),
        ),
      )
      .limit(1);
    expect(sectionA.status).toBe('EXPIRED');

    await expect(
      CbtExamPortalService.saveAnswersBatch({
        attemptId: started.attemptId,
        answers: [{ questionId: fixture.questionA.id, selectedOptionIds: [fixture.optionA.id] }],
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/sudah dikunci|tidak aktif/i);
  });

  it('mode bebas pindah kelompok: kelompok lama tidak ditutup saat pindah dan timer berjalan sendiri', async () => {
    const timestamp = Date.now() + 3;
    const fixture = await seedCbtSectionFixture({
      timestamp,
      tokenRuang: `FREE${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Section Bebas',
      allowSectionNavigation: true,
    });
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `FRE${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Bebas',
        participantType: 'MAHASISWA',
      })
      .returning();

    const sessionToken = `sess_free_section_${timestamp}`;
    const deviceFingerprint = `fp_free_section_${timestamp}`;
    const started = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.42',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    expect(started.sectionsEnabled).toBe(true);
    expect(started.allowSectionNavigation).toBe(true);
    expect(started.currentSectionKey).toBe(`topic:${fixture.topicA.id}`);
    const sectionAKey = `topic:${fixture.topicA.id}`;
    const sectionBKey = `topic:${fixture.topicB.id}`;

    // Pindah ke kelompok B (belum dibuka): timer B mulai berjalan, A tetap aktif.
    const moved = await CbtExamPortalService.advanceAttemptSection({
      attemptId: started.attemptId,
      currentSectionKey: sectionAKey,
      targetSectionKey: sectionBKey,
      sessionToken,
      deviceFingerprint,
    });
    expect(moved.done).toBe(false);
    if (!moved.done) {
      expect(moved.currentSectionKey).toBe(sectionBKey);
      const sectionA = moved.sections.find((section) => section.key === sectionAKey);
      expect(sectionA?.status).toBe('ACTIVE');
      const sectionB = moved.sections.find((section) => section.key === sectionBKey);
      expect(sectionB?.status).toBe('ACTIVE');
    }

    // Jawaban pada kedua kelompok aktif sama-sama diterima.
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.questionB.id, selectedOptionIds: [fixture.optionB.id] }],
      sessionToken,
      deviceFingerprint,
    });
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.questionA.id, selectedOptionIds: [fixture.optionA.id] }],
      sessionToken,
      deviceFingerprint,
    });

    // Kelompok A habis waktunya: dikunci tanpa memindahkan peserta dari B.
    await cbtDb
      .update(cbtAttemptSections)
      .set({ expiresAt: new Date(Date.now() - 5_000) })
      .where(and(eq(cbtAttemptSections.attemptId, started.attemptId), eq(cbtAttemptSections.sectionKey, sectionAKey)));
    const heartbeat = await CbtExamPortalService.heartbeat({
      attemptId: started.attemptId,
      sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.42',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });
    expect(heartbeat.currentSectionKey).toBe(sectionBKey);
    const expiredA = heartbeat.sections.find((section) => section.key === sectionAKey);
    expect(expiredA?.status).toBe('EXPIRED');
    expect(heartbeat.mustSubmit).toBe(false);

    // Jawaban ke kelompok yang sudah habis ditolak, kelompok aktif tetap boleh.
    await expect(
      CbtExamPortalService.saveAnswersBatch({
        attemptId: started.attemptId,
        answers: [{ questionId: fixture.questionA.id, selectedOptionIds: [fixture.optionA.id] }],
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/berakhir|tidak dapat diubah/i);
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.questionB.id, selectedOptionIds: [fixture.optionB.id] }],
      sessionToken,
      deviceFingerprint,
    });

    // Pindah ke kelompok yang sudah habis ditolak.
    await expect(
      CbtExamPortalService.advanceAttemptSection({
        attemptId: started.attemptId,
        currentSectionKey: sectionBKey,
        targetSectionKey: sectionAKey,
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/sudah berakhir/i);
  });

  it('mengunggah lampiran foto esai, menyimpan jawaban foto-only, dan menghapus lampiran', async () => {
    const timestamp = Date.now() + 2;
    const fixture = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `CAM${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Kamera Esai',
    });
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `CAM${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Kamera',
        participantType: 'MAHASISWA',
      })
      .returning();

    const sessionToken = `sess_camera_${timestamp}`;
    const deviceFingerprint = `fp_camera_${timestamp}`;
    const started = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.42',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    // PNG 1×1 valid — cukup untuk memverifikasi magic bytes.
    const pngBytes = new Uint8Array(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
        'base64',
      ),
    );
    const file = new File([pngBytes], 'jawaban.png', { type: 'image/png' });
    const uploaded = await CbtExamPortalService.uploadAnswerAttachment({
      attemptId: started.attemptId,
      questionId: fixture.question.id,
      file,
      source: 'CAMERA_REAR',
      width: 1,
      height: 1,
      blurScore: 120,
      sessionToken,
      deviceFingerprint,
    });
    expect(uploaded.attachment.url).toContain('/storage/cbt-attachments/');
    expect(uploaded.attachment.mimeType).toBe('image/png');
    expect(uploaded.attachment.id).toBeTruthy();

    // Simpan jawaban hanya dengan lampiran (tanpa teks).
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.question.id, attachmentIds: [uploaded.attachment.id] }],
      sessionToken,
      deviceFingerprint,
    });

    const [answerRow] = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(
        and(eq(cbtAttemptAnswers.attemptId, started.attemptId), eq(cbtAttemptAnswers.questionId, fixture.question.id)),
      )
      .limit(1);
    expect(Array.isArray(answerRow.attachmentsJson)).toBe(true);
    expect((answerRow.attachmentsJson as unknown[]).length).toBe(1);

    // Session token salah ditolak.
    await expect(
      CbtExamPortalService.uploadAnswerAttachment({
        attemptId: started.attemptId,
        questionId: fixture.question.id,
        file,
        source: 'CAMERA_REAR',
        sessionToken: 'token-palsu',
        deviceFingerprint,
      }),
    ).rejects.toThrow(/sesi perangkat|token/i);

    // Hapus lampiran -> soft delete + snapshot jawaban dibersihkan.
    await CbtExamPortalService.deleteAnswerAttachment({
      attemptId: started.attemptId,
      attachmentId: uploaded.attachment.id,
      sessionToken,
      deviceFingerprint,
    });
    const [deletedAttachment] = await cbtDb
      .select()
      .from(cbtAttemptAttachments)
      .where(eq(cbtAttemptAttachments.id, uploaded.attachment.id))
      .limit(1);
    expect(deletedAttachment.isActive).toBe(false);

    const [clearedAnswer] = await cbtDb
      .select()
      .from(cbtAttemptAnswers)
      .where(eq(cbtAttemptAnswers.id, answerRow.id))
      .limit(1);
    expect((clearedAnswer.attachmentsJson as unknown[]).length).toBe(0);
  });

  it('mengizinkan simpan jawaban selama grace penutupan sesi lalu memfinalisasi attempt', async () => {
    const timestamp = Date.now() + 3;
    const fixture = await seedCbtPortalFixture({
      timestamp,
      tokenRuang: `CLS${String(timestamp).slice(-5)}`,
      namaSesi: 'Sesi Closing Grace',
    });
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: fixture.schedule.id,
        nomorPeserta: `CLS${String(timestamp).slice(-5)}`,
        namaLengkap: 'Peserta Closing',
        participantType: 'MAHASISWA',
      })
      .returning();

    const sessionToken = `sess_closing_${timestamp}`;
    const deviceFingerprint = `fp_closing_${timestamp}`;
    const started = await CbtExamPortalService.startExamAttempt({
      participantId: participant.id,
      scheduleId: fixture.schedule.id,
      activeSessionToken: sessionToken,
      deviceFingerprint,
      ipAddress: '10.20.30.50',
      userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36',
    });

    await cbtDb
      .update(cbtSchedules)
      .set({ closingAt: new Date(), finalizedAt: null, statusSesi: 'SELESAI' })
      .where(eq(cbtSchedules.id, fixture.schedule.id));
    await cbtDb
      .update(cbtAttempts)
      .set({ status: 'LOCKED', lockReason: 'Sesi ujian ditutup oleh pengawas.' })
      .where(eq(cbtAttempts.id, started.attemptId));

    const statusDuringGrace = await CbtExamPortalService.getAttemptStatus({
      attemptId: started.attemptId,
      sessionToken,
      deviceFingerprint,
    });
    expect(statusDuringGrace.sessionClosing).toBe(true);
    expect(statusDuringGrace.finalized).toBe(false);

    await expect(
      CbtExamPortalService.getAttemptStatus({
        attemptId: started.attemptId,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/Token sesi ujian wajib/i);

    // Simpan jawaban terakhir selama grace harus diterima.
    await CbtExamPortalService.saveAnswersBatch({
      attemptId: started.attemptId,
      answers: [{ questionId: fixture.question.id, answerText: 'Jawaban terakhir saat sesi ditutup' }],
      sessionToken,
      deviceFingerprint,
    });

    // Setelah grace habis, simpan ditolak.
    await cbtDb
      .update(cbtSchedules)
      .set({ closingAt: new Date(Date.now() - 60_000) })
      .where(eq(cbtSchedules.id, fixture.schedule.id));
    await expect(
      CbtExamPortalService.saveAnswersBatch({
        attemptId: started.attemptId,
        answers: [{ questionId: fixture.question.id, answerText: 'Jawaban terakhir saat sesi ditutup' }],
        sessionToken,
        deviceFingerprint,
      }),
    ).rejects.toThrow(/tidak dapat diubah|berakhir/i);

    // Finalisasi lazy mengumpulkan attempt yang masih LOCKED.
    const finalization = await CbtProctorService.finalizeClosingSchedulesIfDue(fixture.schedule.id);
    expect(finalization.finalizedCount).toBe(1);
    expect(finalization.submitted).toBe(1);

    const [submitted] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, started.attemptId));
    expect(submitted.status).toBe('SUBMITTED');

    const statusAfterFinalize = await CbtExamPortalService.getAttemptStatus({
      attemptId: started.attemptId,
      sessionToken,
      deviceFingerprint,
    });
    expect(statusAfterFinalize.finalized).toBe(true);
    expect(statusAfterFinalize.attemptStatus).toBe('SUBMITTED');
  });
});

describe('CBT Kiosk mobile config', () => {
  it('mengekspos konfigurasi kiosk publik dan mengikuti parameter global', async () => {
    const originalMin = await SystemParameterService.getRaw('CBT_KIOSK_MIN_APP_VERSION');
    const originalForce = await SystemParameterService.getRaw('CBT_KIOSK_FORCE_UPDATE');
    const originalEnabled = await SystemParameterService.getRaw('CBT_KIOSK_ENABLED');

    try {
      const res = await app.handle(new Request('http://localhost/cbt/portal/mobile-config'));
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        kiosk: { enabled: boolean; minAppVersion: string; forceUpdate: boolean; allowedTypes: string[] };
        webAccess: boolean;
        serverTime: string;
      };
      expect(body.kiosk.enabled).toBe(true);
      expect(body.kiosk.forceUpdate).toBe(false);
      expect(body.kiosk.allowedTypes).toContain('screen_pinning');
      expect(body.webAccess).toBe(true);
      expect(Number.isNaN(Date.parse(body.serverTime))).toBe(false);

      await SystemParameterService.set('CBT_KIOSK_MIN_APP_VERSION', '1.2.0');
      await SystemParameterService.set('CBT_KIOSK_FORCE_UPDATE', 'true');
      await SystemParameterService.set('CBT_KIOSK_ENABLED', 'false');

      const res2 = await app.handle(new Request('http://localhost/cbt/portal/mobile-config'));
      const body2 = (await res2.json()) as typeof body;
      expect(body2.kiosk.minAppVersion).toBe('1.2.0');
      expect(body2.kiosk.forceUpdate).toBe(true);
      expect(body2.kiosk.enabled).toBe(false);
      // Web tetap tersedia walau fitur kiosk dimatikan.
      expect(body2.webAccess).toBe(true);
    } finally {
      await SystemParameterService.set('CBT_KIOSK_MIN_APP_VERSION', originalMin ?? '0.0.0');
      await SystemParameterService.set('CBT_KIOSK_FORCE_UPDATE', originalForce ?? 'false');
      await SystemParameterService.set('CBT_KIOSK_ENABLED', originalEnabled ?? 'true');
    }
  });
});
