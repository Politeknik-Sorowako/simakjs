import { describe, expect, it } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import {
  cbtAttemptAnswers,
  cbtAttemptSections,
  cbtAttempts,
  cbtCheatLogs,
  cbtContentChanges,
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestions,
  cbtScheduleProctors,
  cbtSchedules,
} from '../models/cbt-schema';
import {
  dosen,
  kelasKuliah,
  komponenNilai,
  krs,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  periodeAkademik,
  programStudi,
  userRoles,
  users,
} from '../models/schema';
import { CbtGradingService } from '../services/cbt-grading.service';
import { CbtExamPortalService } from '../services/cbt-portal.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { CbtSyncService } from '../services/cbt-sync.service';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';

describe('CBT Milestone 4: Proctoring, Grading, & Score Sync', () => {
  it('harus memantau ruangan ujian, membuka kunci peserta (unlock), dan menambah waktu (extra time)', async () => {
    const timestamp = Date.now();

    // 1. Setup Bank & Soal
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_PROC_${timestamp}`,
        judul: 'Bank Soal Uji Proctor',
        ownerUserId: 1,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal Objektif 1',
        bobotDefault: '10.00',
      })
      .returning();

    // 2. Setup Exam & Schedule
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_PROC_${timestamp}`,
        judul: 'Ujian Uji Proctor Monitoring',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00',
        maxCheatViolations: 2,
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q1.id,
      urutan: 1,
      bobotKhusus: '10.00',
    });

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Uji Proctor ${timestamp}`,
        ruangan: 'Lab Komputer 1',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'TOK123',
      })
      .returning();

    // Daftarkan pengawas
    await cbtDb.insert(cbtScheduleProctors).values({
      scheduleId: schedule.id,
      userId: 1,
      namaPengawasSnapshot: 'Dosen Pengawas Utama',
      isKoordinator: true,
    });

    // Daftarkan 2 peserta
    const [p1] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `MHS_PROC_1_${timestamp}`,
        namaLengkap: 'Peserta Uji Proctor 1',
        participantType: 'MAHASISWA',
        email: `proc1_${timestamp}@politekniksorowako.ac.id`,
      })
      .returning();

    const [p2] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `MHS_PROC_2_${timestamp}`,
        namaLengkap: 'Peserta Uji Proctor 2',
        participantType: 'MAHASISWA',
        email: `proc2_${timestamp}@politekniksorowako.ac.id`,
      })
      .returning();

    // Buat attempt untuk p1 dengan status LOCKED
    const expiresAt = new Date(now.getTime() + 3600000);
    const lockedAt = new Date(now.getTime() - 90_000);
    const [att1] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: p1.id,
        status: 'LOCKED',
        activeSessionToken: `SESS_1_${timestamp}`,
        cheatViolationCount: 3,
        lockReason: 'Keluar mode fullscreen melebihi batas 2 kali.',
        lockedAt,
        questionOrderJson: [q1.id],
        startedAt: now,
        expiresAt,
      })
      .returning();

    // Catat satu pelanggaran agar payload overview mengekspos pelanggaran terakhir.
    const violationAt = new Date(now.getTime() - 30_000);
    await cbtDb.insert(cbtCheatLogs).values({
      attemptId: att1.id,
      eventType: 'TAB_SWITCH',
      keterangan: 'Peserta berpindah tab saat ujian berlangsung.',
      createdAt: violationAt,
    });

    // 3. Uji CbtProctorService.getProctorRoomOverview
    const overview = await CbtProctorService.getProctorRoomOverview(schedule.id);
    expect(overview.schedule.id).toBe(schedule.id);
    expect(overview.statistics.totalParticipants).toBe(2);
    expect(overview.statistics.locked).toBe(1);
    expect(overview.statistics.notStarted).toBe(1);

    // Data pelanggaran terakhir untuk alarm & tab pengawasan.
    const lockedParticipant = overview.participants.find((p) => p.participantId === p1.id);
    expect(lockedParticipant?.attempt?.lastViolationType).toBe('TAB_SWITCH');
    expect(lockedParticipant?.attempt?.lastViolationAt).toBe(violationAt.toISOString());

    // 4. Uji Proctor Unlock
    const unlockRes = await CbtProctorService.unlockParticipant(
      schedule.id,
      att1.id,
      1,
      'Dosen Pengawas',
      'Peserta tidak sengaja menekan escape',
    );
    expect(unlockRes.success).toBe(true);
    expect(unlockRes.status).toBe('IN_PROGRESS');

    const [updatedAtt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, att1.id));
    expect(updatedAtt.status).toBe('IN_PROGRESS');
    expect(updatedAtt.lockReason).toBeNull();
    expect(updatedAtt.lockedAt).toBeNull();

    // Verifikasi log tercatat beserta durasi terblokir sampai dibuka pengawas.
    const cheatLogs = await CbtProctorService.getCheatLogs(schedule.id, att1.id);
    expect(cheatLogs.length).toBeGreaterThan(0);
    expect(cheatLogs[0].eventType).toBe('PROCTOR_UNLOCK');
    const unlockMeta = cheatLogs[0].metadata as Record<string, unknown> | null;
    expect(unlockMeta?.lockedAt).toBe(lockedAt.toISOString());
    expect(unlockMeta?.lockedDurationMs).toBeGreaterThanOrEqual(89_000);

    // 5. Uji Add Extra Time (+15 menit)
    const extraRes = await CbtProctorService.addExtraTime(
      schedule.id,
      att1.id,
      15,
      1,
      'Dosen Pengawas',
      'Kompensasi gangguan WiFi',
    );
    expect(extraRes.success).toBe(true);
    expect(extraRes.extraMinutes).toBe(15);

    const [attAfterExtra] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, att1.id));
    expect(attAfterExtra.expiresAt.getTime()).toBeGreaterThan(expiresAt.getTime());

    // 6. Uji Regenerate Room Token
    const regenRes = await CbtProctorService.regenerateRoomToken(schedule.id);
    expect(regenRes.success).toBe(true);
    expect(regenRes.newToken).toHaveLength(6);
  });

  it('harus mengoreksi soal esai (essay grading), menghitung total nilai akhir, dan menentukan kelulusan', async () => {
    const timestamp = Date.now();

    // 1. Setup Bank dengan 1 soal Esai
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_ESSAY_${timestamp}`,
        judul: 'Bank Soal Uji Esai',
        ownerUserId: 1,
      })
      .returning();

    const [qEssay] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Jelaskan perbedaan motor listrik AC dan DC!',
        bobotDefault: '25.00',
        pedomanPenskoranMarkdown: 'Penjelasan prinsip kerja (10), perbedaan konstruksi (10), contoh aplikasi (5)',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_ESSAY_${timestamp}`,
        judul: 'Ujian Praktikum Listrik',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '70.00',
      })
      .returning();

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Esai ${timestamp}`,
        ruangan: 'D-201',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'ESAY99',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `MHS_ESAI_${timestamp}`,
        namaLengkap: 'Mahasiswa Penjawab Esai',
        participantType: 'MAHASISWA',
      })
      .returning();

    // Buat attempt SUBMITTED dengan objectiveScore = 50.00
    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: participant.id,
        status: 'SUBMITTED',
        activeSessionToken: `SESS_2_${timestamp}`,
        objectiveScore: '50.00',
        essayScore: '0.00',
        finalScore: '50.00',
        isPassed: false,
        questionOrderJson: [qEssay.id],
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
        submittedAt: now,
      })
      .returning();

    // Buat jawaban esai dari mahasiswa
    const [answer] = await cbtDb
      .insert(cbtAttemptAnswers)
      .values({
        attemptId: attempt.id,
        questionId: qEssay.id,
        answerText:
          'Motor AC menggunakan arus bolak-balik tanpa komutator, sedangkan motor DC menggunakan arus searah dengan brush dan komutator.',
        scoreEarned: '0.00',
      })
      .returning();

    // 2. Ambil daftar esai yang menunggu dikoreksi
    const pendingList = await CbtGradingService.getPendingEssaysForGrading(schedule.id);
    expect(pendingList.length).toBe(1);
    expect(pendingList[0].answerId).toBe(answer.id);
    expect(pendingList[0].pertanyaanMarkdown).toContain('motor listrik AC');

    // 3. Beri nilai esai: 22.00 dari 25.00
    const gradeRes = await CbtGradingService.gradeEssayAnswer({
      attemptAnswerId: answer.id,
      graderUserId: 1,
      score: 22.0,
      feedback: 'Penjelasan sangat komprehensif dan tepat.',
    });

    expect(gradeRes.success).toBe(true);
    expect(gradeRes.score).toBe(22.0);
    expect(gradeRes.essayScore).toBe(22.0);
    // Final score = 50 (objektif) + 22 (esai) = 72.00 -> passing grade 70 -> LULUS!
    expect(gradeRes.finalScore).toBe(72.0);
    expect(gradeRes.isPassed).toBe(true);
    expect(gradeRes.status).toBe('GRADED');

    // 4. Periksa ringkasan penilaian
    const gradingOverview = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(gradingOverview.statistics.submittedCount).toBe(1);
    expect(gradingOverview.statistics.passCount).toBe(1);
    expect(gradingOverview.results[0].finalScore).toBe(72.0);
    expect(gradingOverview.results[0].isPassed).toBe(true);
  });

  it('impor batch skor esai: nomor soal tersedia, skor tersimpan, dan nilai attempt dihitung ulang', async () => {
    const timestamp = Date.now() + 11;

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_BATCH_ESAI_${timestamp}`, judul: 'Bank Batch Esai', ownerUserId: 1 })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Jelaskan konsep dasar aktuator!',
        bobotDefault: '20.00',
      })
      .returning();
    const [q2] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Sebutkan jenis sensor industri!',
        bobotDefault: '30.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_BATCH_ESAI_${timestamp}`,
        judul: 'Ujian Batch Esai',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '40.00',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: q1.id, urutan: 1, bobot: '20.00' },
      { examId: exam.id, questionId: q2.id, urutan: 2, bobot: '30.00' },
    ]);

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Batch Esai ${timestamp}`,
        ruangan: 'Lab 2',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600000),
        tokenRuang: `BS${String(timestamp).slice(-6)}`,
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `B${String(timestamp).slice(-6)}`,
        namaLengkap: 'Peserta Batch Esai',
        participantType: 'MAHASISWA',
      })
      .returning();

    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        participantId: participant.id,
        scheduleId: schedule.id,
        examId: exam.id,
        status: 'SUBMITTED',
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
        submittedAt: now,
        activeSessionToken: `sess_batch_esai_${timestamp}`,
        questionOrderJson: [q1.id, q2.id],
      })
      .returning();

    const [answer1] = await cbtDb
      .insert(cbtAttemptAnswers)
      .values({ attemptId: attempt.id, questionId: q1.id, answerText: 'Jawaban aktuator', scoreEarned: '0.00' })
      .returning();
    const [answer2] = await cbtDb
      .insert(cbtAttemptAnswers)
      .values({ attemptId: attempt.id, questionId: q2.id, answerText: 'Jawaban sensor', scoreEarned: '0.00' })
      .returning();

    const pending = await CbtGradingService.getPendingEssaysForGrading(schedule.id);
    expect(pending.length).toBe(2);
    const nomorById = new Map(pending.map((item) => [item.answerId, item.nomorSoal]));
    expect(nomorById.get(answer1.id)).toBe(1);
    expect(nomorById.get(answer2.id)).toBe(2);

    const batch = await CbtGradingService.batchGradeEssayAnswers({
      scheduleId: schedule.id,
      graderUserId: 1,
      items: [
        { attemptAnswerId: answer1.id, score: 15 },
        { attemptAnswerId: answer2.id, score: 25, feedback: 'Baik' },
      ],
    });
    expect(batch.successCount).toBe(2);
    expect(batch.errors.length).toBe(0);

    const [updatedAttempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(Number.parseFloat(updatedAttempt.essayScore || '0')).toBe(40);
    expect(Number.parseFloat(updatedAttempt.finalScore || '0')).toBe(40);
    expect(updatedAttempt.status).toBe('GRADED');

    // Baris di luar sesi ditolak tanpa membatalkan baris valid.
    const wrongSchedule = await CbtGradingService.batchGradeEssayAnswers({
      scheduleId: schedule.id + 999_999,
      graderUserId: 1,
      items: [{ attemptAnswerId: answer1.id, score: 10 }],
    });
    expect(wrongSchedule.successCount).toBe(0);
    expect(wrongSchedule.errors.length).toBe(1);

    // Skor di luar rentang bobot dilaporkan sebagai error per baris.
    const invalid = await CbtGradingService.batchGradeEssayAnswers({
      scheduleId: schedule.id,
      graderUserId: 1,
      items: [{ attemptAnswerId: answer1.id, score: 999 }],
    });
    expect(invalid.successCount).toBe(0);
    expect(invalid.errors[0].error).toContain('rentang');
  });

  it('nilai_max sesi menskalakan nilai CBT (nilai_max × skor / skor_max)', async () => {
    const timestamp = Date.now() + 13;

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_NILAIMAX_${timestamp}`, judul: 'Bank Nilai Max', ownerUserId: 1 })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal objektif nilai max',
        bobotDefault: '100.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_NILAIMAX_${timestamp}`,
        judul: 'Ujian Nilai Max Sesi',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '50.00',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: q1.id,
      urutan: 1,
      bobot: '100.00',
    });

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Nilai Max ${timestamp}`,
        ruangan: 'Lab 3',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600000),
        tokenRuang: `NM${String(timestamp).slice(-6)}`,
        nilaiMax: '70.00',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `N${String(timestamp).slice(-6)}`,
        namaLengkap: 'Peserta Nilai Max',
        participantType: 'MAHASISWA',
      })
      .returning();

    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        participantId: participant.id,
        scheduleId: schedule.id,
        examId: exam.id,
        status: 'SUBMITTED',
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
        submittedAt: now,
        activeSessionToken: `sess_nilaimax_${timestamp}`,
        questionOrderJson: [q1.id],
        objectiveScore: '80.00',
        essayScore: '0.00',
        finalScore: '80.00',
      })
      .returning();

    const overview = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overview.schedule.nilaiMax).toBe(70);
    const result = overview.results.find((item) => item.participantId === participant.id);
    // 80/100 × 70 = 56
    expect(result?.scaledScore).toBe(56);
    expect(result?.isPassed).toBe(true);

    const recalculated = await CbtGradingService.recalculateAttemptScore(attempt.id);
    expect(recalculated.scaledScore).toBe(56);
    expect(recalculated.isPassed).toBe(true);

    // Ubah nilai_max via pengaturan sesi -> status kelulusan attempt dihitung ulang.
    await CbtProctorService.updateScheduleSettings(schedule.id, { nilaiMax: 50 });
    const [afterSettings] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(afterSettings.isPassed).toBe(false);
    const overviewAfter = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overviewAfter.results.find((item) => item.participantId === participant.id)?.scaledScore).toBe(40);

    // Opsi rilis nilai tri-state: null -> otomatis, true -> rilis, false -> sembunyikan.
    await CbtProctorService.updateScheduleSettings(schedule.id, { hasilDirilis: false });
    let overviewVisibility = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overviewVisibility.schedule.hasilDirilis).toBe(false);
    await CbtProctorService.updateScheduleSettings(schedule.id, { hasilDirilis: true });
    overviewVisibility = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overviewVisibility.schedule.hasilDirilis).toBe(true);
    await CbtProctorService.updateScheduleSettings(schedule.id, { hasilDirilis: null });
    overviewVisibility = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overviewVisibility.schedule.hasilDirilis).toBeNull();
  });

  it('menampilkan lembar jawaban esai kosong agar pemeriksa tetap dapat memberi skor', async () => {
    const timestamp = Date.now();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_ESAI_KOSONG_${timestamp}`,
        judul: 'Bank Soal Esai Kosong',
        ownerUserId: 1,
      })
      .returning();

    const [qEssay] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        pertanyaanMarkdown: 'Jelaskan prinsip kerja sistem refrigerasi!',
        bobotDefault: '25.00',
        pedomanPenskoranMarkdown: 'Prinsip dasar (10), komponen (10), contoh (5)',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_ESAI_KOSONG_${timestamp}`,
        judul: 'Ujian Esai Kosong',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '70.00',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: qEssay.id,
      urutan: 1,
      bobot: '25.00',
    });

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Esai Kosong ${timestamp}`,
        ruangan: 'D-202',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'ESK01',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `MHS_ESAI_KOSONG_${timestamp}`,
        namaLengkap: 'Mahasiswa Tidak Menjawab Esai',
        participantType: 'MAHASISWA',
      })
      .returning();

    // Attempt submitted tanpa baris cbt_attempt_answers sama sekali.
    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: participant.id,
        status: 'SUBMITTED',
        activeSessionToken: `SESS_KOSONG_${timestamp}`,
        objectiveScore: '50.00',
        essayScore: '0.00',
        finalScore: '50.00',
        isPassed: false,
        questionOrderJson: [qEssay.id],
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
        submittedAt: now,
      })
      .returning();

    const pending = await CbtGradingService.getPendingEssaysForGrading(schedule.id);
    expect(pending.length).toBe(1);
    expect(pending[0].attemptId).toBe(attempt.id);
    expect(pending[0].answerText).toBe('');
    expect(pending[0].isGraded).toBe(false);
    expect(pending[0].currentScore).toBe(0);
    expect(pending[0].answerId).toBeGreaterThan(0);

    // Idempoten: pemanggilan ulang tidak menggandakan baris jawaban.
    const pendingAgain = await CbtGradingService.getPendingEssaysForGrading(schedule.id);
    expect(pendingAgain.filter((r) => r.questionId === qEssay.id && r.attemptId === attempt.id).length).toBe(1);

    const graded = await CbtGradingService.gradeEssayAnswer({
      attemptAnswerId: pending[0].answerId,
      graderUserId: 1,
      score: 18,
      feedback: 'Jawaban kosong; skor diberikan sesuai kebijakan pengawas.',
    });
    expect(graded.success).toBe(true);
    expect(graded.essayScore).toBe(18);

    const after = await CbtGradingService.getPendingEssaysForGrading(schedule.id);
    expect(after[0].isGraded).toBe(true);
    expect(after[0].currentScore).toBe(18);
  });

  it('menyimpan & menyiarkan kebijakan wajib mode terang ke peserta', async () => {
    const timestamp = Date.now();
    const adminUser = {
      id: 9601,
      nama: 'Admin Mode Terang',
      email: `admin_light_${timestamp}@simak.id`,
      role: 'admin',
    };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_LIGHT_${timestamp}`, judul: 'Bank Mode Terang', ownerUserId: adminUser.id })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_LIGHT_${timestamp}`,
        judul: 'Ujian Mode Terang',
        ownerUserId: adminUser.id,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00',
      })
      .returning();

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Mode Terang ${timestamp}`,
        ruangan: 'Lab Terang',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'LGT01',
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `MHS_LIGHT_${timestamp}`,
        namaLengkap: 'Peserta Mode Terang',
        participantType: 'MAHASISWA',
      })
      .returning();

    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: participant.id,
        status: 'IN_PROGRESS',
        activeSessionToken: `SESS_LIGHT_${timestamp}`,
        deviceFingerprint: `DEV_LIGHT_${timestamp}`,
        questionOrderJson: [],
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      })
      .returning();

    await CbtProctorService.updateScheduleSettings(
      schedule.id,
      { proctorSettings: { forceLightMode: true } },
      adminUser,
    );

    const [stored] = await cbtDb
      .select({ proctorSettings: cbtSchedules.proctorSettings })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, schedule.id))
      .limit(1);
    expect(stored.proctorSettings?.forceLightMode).toBe(true);

    // Perubahan setelan lain tidak boleh menghapus kebijakan mode terang.
    await CbtProctorService.updateScheduleSettings(
      schedule.id,
      { proctorSettings: { maxCheatViolations: 3 } },
      adminUser,
    );
    const [storedAfterMerge] = await cbtDb
      .select({ proctorSettings: cbtSchedules.proctorSettings })
      .from(cbtSchedules)
      .where(eq(cbtSchedules.id, schedule.id))
      .limit(1);
    expect(storedAfterMerge.proctorSettings?.forceLightMode).toBe(true);
    expect(storedAfterMerge.proctorSettings?.maxCheatViolations).toBe(3);

    const status = await CbtExamPortalService.getAttemptStatus({
      attemptId: attempt.id,
      sessionToken: `SESS_LIGHT_${timestamp}`,
      deviceFingerprint: `DEV_LIGHT_${timestamp}`,
    });
    expect(status.forceLightMode).toBe(true);
  });

  it('memproses aksi massal peserta dengan partial success dan validasi input', async () => {
    const timestamp = Date.now();
    const adminUser = {
      id: 9701,
      nama: 'Admin Aksi Massal',
      email: `admin_bulk_${timestamp}@simak.id`,
      role: 'admin',
    };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_BULK_${timestamp}`, judul: 'Bank Aksi Massal', ownerUserId: adminUser.id })
      .returning();

    const [question] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal aksi massal',
        bobotDefault: '10.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_BULK_${timestamp}`,
        judul: 'Ujian Aksi Massal',
        ownerUserId: adminUser.id,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values({
      examId: exam.id,
      questionId: question.id,
      urutan: 1,
      bobot: '10.00',
    });

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Aksi Massal ${timestamp}`,
        ruangan: 'Lab Massal',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'BULK1',
        statusSesi: 'BERLANGSUNG',
        createdBy: adminUser.id,
      })
      .returning();

    const [otherSchedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Lain ${timestamp}`,
        ruangan: 'Lab Lain',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'BULK2',
        statusSesi: 'BERLANGSUNG',
        createdBy: adminUser.id,
      })
      .returning();

    const makeParticipant = async (scheduleId: number, suffix: string) => {
      const [row] = await cbtDb
        .insert(cbtParticipants)
        .values({
          scheduleId,
          nomorPeserta: `MHS_BULK_${suffix}_${timestamp}`,
          namaLengkap: `Peserta ${suffix}`,
          participantType: 'MAHASISWA',
        })
        .returning();
      return row;
    };

    const p1 = await makeParticipant(schedule.id, 'A');
    const p2 = await makeParticipant(schedule.id, 'B');
    const p3 = await makeParticipant(schedule.id, 'C');
    const pOther = await makeParticipant(otherSchedule.id, 'X');

    const makeAttempt = async (scheduleId: number, participantId: number, tag: string) => {
      const [row] = await cbtDb
        .insert(cbtAttempts)
        .values({
          scheduleId,
          participantId,
          status: 'IN_PROGRESS',
          activeSessionToken: `SESS_BULK_${tag}_${timestamp}`,
          deviceFingerprint: `DEV_BULK_${tag}_${timestamp}`,
          questionOrderJson: [question.id],
          startedAt: now,
          expiresAt: new Date(now.getTime() + 3600000),
        })
        .returning();
      return row;
    };

    const a1 = await makeAttempt(schedule.id, p1.id, 'A');
    const a2 = await makeAttempt(schedule.id, p2.id, 'B');
    const a3 = await makeAttempt(schedule.id, p3.id, 'C');
    const aOther = await makeAttempt(otherSchedule.id, pOther.id, 'X');

    // PAUSE: dua attempt sesi ini + satu attempt sesi lain (partial success).
    const pauseResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'PAUSE', attemptIds: [a1.id, a2.id, aOther.id] },
      adminUser.id,
      adminUser.nama,
    );
    expect(pauseResult.succeeded).toBe(2);
    expect(pauseResult.failed.length).toBe(1);
    expect(pauseResult.failed[0].attemptId).toBe(aOther.id);

    const pausedStatuses = await cbtDb
      .select({ id: cbtAttempts.id, status: cbtAttempts.status })
      .from(cbtAttempts)
      .where(inArray(cbtAttempts.id, [a1.id, a2.id]));
    expect(pausedStatuses.every((row) => row.status === 'LOCKED')).toBe(true);

    // UNLOCK massal.
    const unlockResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'UNLOCK', attemptIds: [a1.id, a2.id] },
      adminUser.id,
      adminUser.nama,
    );
    expect(unlockResult.succeeded).toBe(2);

    // EXTRA TIME massal: expiresAt bertambah 15 menit.
    const [beforeExtra] = await cbtDb
      .select({ expiresAt: cbtAttempts.expiresAt })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.id, a1.id))
      .limit(1);
    const extraResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'EXTRA_TIME', attemptIds: [a1.id, a2.id], extraMinutes: 15 },
      adminUser.id,
      adminUser.nama,
    );
    expect(extraResult.succeeded).toBe(2);
    const [afterExtra] = await cbtDb
      .select({ expiresAt: cbtAttempts.expiresAt })
      .from(cbtAttempts)
      .where(eq(cbtAttempts.id, a1.id))
      .limit(1);
    expect(afterExtra.expiresAt.getTime() - beforeExtra.expiresAt.getTime()).toBe(15 * 60 * 1000);

    // FORCE SUBMIT massal.
    const forceResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'FORCE_SUBMIT', attemptIds: [a1.id, a2.id], reason: 'Waktu ruang habis' },
      adminUser.id,
      adminUser.nama,
    );
    expect(forceResult.succeeded).toBe(2);
    const submitted = await cbtDb
      .select({ id: cbtAttempts.id, status: cbtAttempts.status })
      .from(cbtAttempts)
      .where(inArray(cbtAttempts.id, [a1.id, a2.id]));
    expect(submitted.every((row) => row.status === 'SUBMITTED' || row.status === 'GRADED')).toBe(true);

    // RESET ATTEMPT massal (wajib alasan).
    const resetResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'RESET_ATTEMPT', attemptIds: [a3.id], reason: 'Salah memilih sesi' },
      adminUser.id,
      adminUser.nama,
    );
    expect(resetResult.succeeded).toBe(1);

    // REMOVE PARTICIPANT massal.
    const removeResult = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'REMOVE_PARTICIPANT', participantIds: [p3.id] },
      adminUser.id,
      adminUser.nama,
    );
    expect(removeResult.succeeded).toBe(1);
    const remainingParticipant = await cbtDb
      .select({ id: cbtParticipants.id })
      .from(cbtParticipants)
      .where(eq(cbtParticipants.id, p3.id))
      .limit(1);
    expect(remainingParticipant.length).toBe(0);

    // Validasi input.
    await expect(
      CbtProctorService.bulkParticipantAction(
        schedule.id,
        { action: 'EXTRA_TIME', attemptIds: [a1.id] },
        adminUser.id,
        adminUser.nama,
      ),
    ).rejects.toThrow(/Durasi tambahan/);

    await expect(
      CbtProctorService.bulkParticipantAction(
        schedule.id,
        { action: 'RESET_ATTEMPT', attemptIds: [a1.id], reason: 'x' },
        adminUser.id,
        adminUser.nama,
      ),
    ).rejects.toThrow(/Alasan reset/);

    // EXTRA TIME: batas atas 180 menit dan bilangan bulat (validasi level service).
    await expect(
      CbtProctorService.bulkParticipantAction(
        schedule.id,
        { action: 'EXTRA_TIME', attemptIds: [a1.id], extraMinutes: 200 },
        adminUser.id,
        adminUser.nama,
      ),
    ).rejects.toThrow(/1-180/);

    await expect(
      CbtProctorService.bulkParticipantAction(
        schedule.id,
        { action: 'EXTRA_TIME', attemptIds: [a1.id], extraMinutes: 2.5 },
        adminUser.id,
        adminUser.nama,
      ),
    ).rejects.toThrow(/1-180/);

    // RESET ATTEMPT: attempt GRADED / tersinkron KHS ditolak per item (partial success).
    const pGraded = await makeParticipant(schedule.id, 'G');
    const pSynced = await makeParticipant(schedule.id, 'S');
    const [aGraded] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: pGraded.id,
        status: 'GRADED',
        activeSessionToken: `SESS_BULK_G_${timestamp}`,
        deviceFingerprint: `DEV_BULK_G_${timestamp}`,
        questionOrderJson: [question.id],
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      })
      .returning();
    const [aSynced] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: pSynced.id,
        status: 'SUBMITTED',
        isSyncedToTarget: true,
        activeSessionToken: `SESS_BULK_S_${timestamp}`,
        deviceFingerprint: `DEV_BULK_S_${timestamp}`,
        questionOrderJson: [question.id],
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      })
      .returning();
    const guardedReset = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'RESET_ATTEMPT', attemptIds: [aGraded.id, aSynced.id], reason: 'Coba reset nilai final' },
      adminUser.id,
      adminUser.nama,
    );
    expect(guardedReset.succeeded).toBe(0);
    expect(guardedReset.failed.length).toBe(2);
    expect(guardedReset.failed.some((f) => f.error.includes('GRADED'))).toBe(true);
    expect(guardedReset.failed.some((f) => f.error.includes('sinkron'))).toBe(true);

    // Attempt milik sesi lain tidak boleh diproses melalui sesi ini.
    const crossSession = await CbtProctorService.bulkParticipantAction(
      schedule.id,
      { action: 'PAUSE', attemptIds: [aOther.id] },
      adminUser.id,
      adminUser.nama,
    );
    expect(crossSession.succeeded).toBe(0);
    expect(crossSession.failed.length).toBe(1);
  });

  it('harus menyinkronkan nilai ujian CBT ke tabel KHS Core SIMAK dan mengekspor CSV rekapitulasi', async () => {
    const timestamp = Date.now();

    // 1. Setup Data Perkuliahan di Core DB (Prodi -> Periode -> MK -> Dosen -> Kelas -> Komponen -> Mahasiswa -> KRS)
    let [existingPeriode] = await db.select().from(periodeAkademik).limit(1);
    if (!existingPeriode) {
      [existingPeriode] = await db
        .insert(periodeAkademik)
        .values({
          id: '20231',
          nama: '2023/2024 Ganjil',
          aktif: true,
        })
        .onConflictDoNothing()
        .returning();
      if (!existingPeriode) {
        [existingPeriode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.id, '20231')).limit(1);
      }
    }
    const activePeriodeId = existingPeriode.id;

    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PR_CBT_${timestamp}`,
        nama: 'Teknik Mesin CBT',
        jenjang: 'D3',
      })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MK_CBT_${timestamp}`,
        nama: 'Pengukuran Teknik',
        sksTotal: 3,
        sksTatapMuka: 2,
        sksPraktek: 1,
        programStudiId: prodi.id,
      })
      .returning();

    const [dsn] = await db
      .insert(dosen)
      .values({
        nip: `NIP_CBT_${timestamp}`,
        nama: 'Dosen Penguji CBT',
        email: `dsn_${timestamp}@politekniksorowako.ac.id`,
        programStudiId: prodi.id,
      })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({
        kodeKelas: `KL_CBT_${timestamp}`,
        namaKelas: 'Pengukuran Teknik A',
        mataKuliahId: mk.id,
        periodeId: activePeriodeId,
        dosenId: dsn.id,
        kapasitas: 30,
      })
      .returning();

    const [komp] = await db
      .insert(komponenNilai)
      .values({
        kelasKuliahId: kelas.id,
        nama: 'Ujian Tengah Semester (CBT)',
        bobot: 30,
      })
      .returning();

    const nimMhs = `210199_${timestamp}`;
    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: nimMhs,
        nama: 'Budi Santoso Uji CBT',
        programStudiId: prodi.id,
        jenisKelamin: 'L',
        status: 'aktif',
        email: `budi_${timestamp}@politekniksorowako.ac.id`,
      })
      .returning();

    const [krsRow] = await db
      .insert(krs)
      .values({
        mahasiswaId: mhs.id,
        kelasKuliahId: kelas.id,
        periodeId: activePeriodeId,
        status: 'DISETUJUI',
      })
      .returning();

    // 2. Setup Data CBT Ujian terkait Kelas & Komponen ini
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_SYNC_${timestamp}`,
        judul: 'Bank Soal UTS Pengukuran Teknik',
        ownerUserId: 1,
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_SYNC_${timestamp}`,
        judul: 'UTS Pengukuran Teknik Online',
        ownerUserId: 1,
        bankId: bank.id,
        durasiMenit: 90,
        passingGrade: '65.00',
        contextType: 'AKADEMIK',
      })
      .returning();

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `UTS Semester Gasal ${timestamp}`,
        ruangan: 'Lab CAD/CAM',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'UTS001',
        kelasKuliahId: kelas.id,
        komponenNilaiId: komp.id,
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: nimMhs,
        namaLengkap: 'Budi Santoso Uji CBT',
        participantType: 'MAHASISWA',
        email: mhs.email,
      })
      .returning();

    await cbtDb.insert(cbtAttempts).values({
      scheduleId: schedule.id,
      participantId: participant.id,
      status: 'GRADED',
      activeSessionToken: `SESS_3_${timestamp}`,
      objectiveScore: '88.50',
      essayScore: '0.00',
      finalScore: '88.50',
      isPassed: true,
      questionOrderJson: [1],
      startedAt: now,
      expiresAt: new Date(now.getTime() + 3600000),
      submittedAt: now,
    });

    // 3. Uji CbtSyncService.syncScoresToCore
    const syncRes = await CbtSyncService.syncScoresToCore({
      scheduleId: schedule.id,
      currentUserId: 1,
      targetType: 'AKADEMIK',
      komponenNilaiId: komp.id,
    });

    expect(syncRes.syncedCount).toBe(1);
    expect(syncRes.skippedCount).toBe(0);
    expect(syncRes.targetDetails.komponenNama).toBe('Ujian Tengah Semester (CBT)');

    // Verifikasi data benar-benar tersimpan di tabel nilai_komponen_mahasiswa di Core DB!
    const [savedNilai] = await db
      .select()
      .from(nilaiKomponenMahasiswa)
      .where(eq(nilaiKomponenMahasiswa.krsId, krsRow.id));

    expect(savedNilai).toBeDefined();
    expect(savedNilai.komponenNilaiId).toBe(komp.id);
    expect(savedNilai.nilai).toBe('88.50');

    // 4. Uji CbtSyncService.exportScoresCsv
    const csvData = await CbtSyncService.exportScoresCsv(schedule.id);
    expect(csvData).toContain('Nomor Peserta');
    expect(csvData).toContain(nimMhs);
    expect(csvData).toContain('88.50');
    expect(csvData).toContain('LULUS');
  });

  it('harus mendukung CRUD Paket Soal, Butir Soal, CRUD Sesi CBT, dan Portal Mahasiswa', async () => {
    const timestamp = Date.now();
    const user = { id: 1, nama: 'Admin CBT', email: 'admin@simak.id' };

    // 1. Buat Paket Soal Baru
    const createExamRes = await CbtProctorService.createExam(
      {
        kodeUjian: `EXAM_CRUD_${timestamp}`,
        judul: `Paket Ujian CRUD ${timestamp}`,
        deskripsi: 'Deskripsi paket ujian',
        durasiMenit: 45,
        passingGrade: 65,
      },
      user,
    );
    expect(createExamRes.success).toBe(true);
    const examId = createExamRes.data.id;

    // 2. Tambah Butir Soal Manual
    const addQRes = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Berapakah 10 + 10?',
        bobot: 10,
        opsi: [
          { label: 'A', teksMarkdown: '15', isCorrect: false },
          { label: 'B', teksMarkdown: '20', isCorrect: true },
        ],
      },
      user.id,
    );
    expect(addQRes.success).toBe(true);

    const questionsList = await CbtProctorService.getExamQuestions(examId);
    expect(questionsList.questions.length).toBe(1);
    expect(questionsList.questions[0].opsi.length).toBe(2);

    // 3. Buat Sesi CBT Baru
    const now = new Date();
    const createSchedRes = await CbtProctorService.createSchedule(
      {
        examId,
        namaSesi: `Sesi CRUD ${timestamp}`,
        ruangan: 'Lab CBT Baru',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600000).toISOString(),
        tokenRuang: 'CRU123',
      },
      user.id,
    );
    expect(createSchedRes.success).toBe(true);
    const schedId = createSchedRes.data.id;

    // 4. Update Sesi CBT
    const updateSchedRes = await CbtProctorService.updateSchedule(schedId, {
      namaSesi: `Sesi CRUD Updated ${timestamp}`,
      statusSesi: 'BERLANGSUNG',
    });
    expect(updateSchedRes.success).toBe(true);

    // 5. Cek Target Akademik terfilter otomatis ke periode semester aktif
    let [activePeriodeRecord] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.aktif, true)).limit(1);
    if (!activePeriodeRecord) {
      const activeId = `20261_${timestamp}`.slice(0, 5);
      [activePeriodeRecord] = await db
        .insert(periodeAkademik)
        .values({
          id: activeId,
          nama: `2026/2027 Ganjil ${timestamp}`,
          aktif: true,
        })
        .onConflictDoUpdate({
          target: periodeAkademik.id,
          set: { aktif: true },
        })
        .returning();
    }
    const targetPeriodeIdAktif = activePeriodeRecord.id;
    const targetPeriodeIdNonAktif = `20252_${timestamp}`.slice(0, 5);

    await db
      .insert(periodeAkademik)
      .values({
        id: targetPeriodeIdNonAktif,
        nama: `2025/2026 Genap ${timestamp}`,
        aktif: false,
      })
      .onConflictDoUpdate({
        target: periodeAkademik.id,
        set: { aktif: false },
      });

    const [testProdi] = await db
      .insert(programStudi)
      .values({
        kode: `PR_TRG_${timestamp}`,
        nama: 'Prodi Target CBT',
        jenjang: 'D3',
      })
      .returning();

    const [testMk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MK_TRG_${timestamp}`,
        nama: 'Mata Kuliah Target CBT',
        sksTotal: 2,
        sksTatapMuka: 2,
        programStudiId: testProdi.id,
      })
      .returning();

    const [kelasAktif] = await db
      .insert(kelasKuliah)
      .values({
        mataKuliahId: testMk.id,
        periodeId: targetPeriodeIdAktif,
        namaKelas: 'Kelas Aktif A',
      })
      .returning();

    const [kelasNonAktif] = await db
      .insert(kelasKuliah)
      .values({
        mataKuliahId: testMk.id,
        periodeId: targetPeriodeIdNonAktif,
        namaKelas: 'Kelas Legacy Non-Aktif',
      })
      .returning();

    const academicTargets = await CbtSyncService.getAcademicSyncTargets();
    expect(Array.isArray(academicTargets)).toBe(true);

    // Kelas aktif harus ditemukan
    const foundAktif = academicTargets.find((t) => t.kelasId === kelasAktif.id);
    expect(foundAktif).toBeDefined();
    expect(foundAktif?.isPeriodeAktif).toBe(true);

    // Kelas non-aktif dari semester lampau tidak boleh muncul di default query
    const foundNonAktif = academicTargets.find((t) => t.kelasId === kelasNonAktif.id);
    expect(foundNonAktif).toBeUndefined();

    // Jika includeKelasId disertakan, kelas tetap bisa dimuat untuk edit sesi lampau
    const targetsWithInclude = await CbtSyncService.getAcademicSyncTargets(undefined, kelasNonAktif.id);
    const foundIncluded = targetsWithInclude.find((t) => t.kelasId === kelasNonAktif.id);
    expect(foundIncluded).toBeDefined();

    // 6. Cek Student Sessions (Token tidak boleh dibocorkan ke mahasiswa)
    const studentSessions = await CbtProctorService.getStudentSessions({ id: 1, email: 'admin@simak.id' });
    expect(studentSessions.upcoming).toBeDefined();
    expect(studentSessions.history).toBeDefined();
    if (studentSessions.upcoming.length > 0) {
      expect(studentSessions.upcoming[0].tokenRuang).toBeUndefined();
    }

    // 7. Hapus Sesi & Paket
    const delSchedRes = await CbtProctorService.deleteSchedule(schedId);
    expect(delSchedRes.success).toBe(true);

    const delExamRes = await CbtProctorService.deleteExam(examId);
    expect(delExamRes.success).toBe(true);
  });

  it('harus mendukung penugasan pengawas, join via password darurat, sesi susulan, unduh CSV detail, dan re-grading in-place', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9991, nama: 'Dosen Pemilik', email: 'owner@simak.id', role: 'dosen' };
    const proctorUser = { id: 9992, nama: 'Dosen Pengawas', email: 'proctor@simak.id', role: 'dosen' };
    const emergencyUser = { id: 9993, nama: 'Dosen Pengganti', email: 'emergency@simak.id', role: 'dosen' };

    // 1. Owner buat exam & soal
    const examRes = await CbtProctorService.createExam(
      {
        kodeUjian: `EXAM_ADV_${timestamp}`,
        judul: `Ujian Lanjutan ${timestamp}`,
        durasiMenit: 60,
        passingGrade: 70,
      },
      ownerUser,
    );
    const examId = examRes.data.id;

    // Soal dengan 2 opsi
    const qRes = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Pusat tata surya adalah?',
        bobot: 100,
        opsi: [
          { label: 'A', teksMarkdown: 'Bumi', isCorrect: false },
          { label: 'B', teksMarkdown: 'Matahari', isCorrect: true },
        ],
      },
      ownerUser.id,
      undefined,
      ownerUser,
    );
    expect(qRes.success).toBe(true);

    const qList = await CbtProctorService.getExamQuestions(examId, ownerUser);
    const qId = qList.questions[0].id;
    const initialOptAId = qList.questions[0].opsi[0].id;
    const initialOptBId = qList.questions[0].opsi[1].id;

    // 2. Buat sesi dengan pengawas ditugaskan dan proctorPasscode
    const now = new Date();
    const schedRes = await CbtProctorService.createSchedule(
      {
        examId,
        namaSesi: `Sesi Utama ${timestamp}`,
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 7200000).toISOString(),
        proctorUserIds: [proctorUser.id],
        proctorPasscode: 'DARURAT99',
      },
      ownerUser.id,
      ownerUser,
    );
    expect(schedRes.success).toBe(true);
    const schedId = schedRes.data.id;

    // 3. Verifikasi pengawas yang ditugaskan dapat melihat sesi di getAllSchedules
    const proctorSchedules = await CbtProctorService.getAllSchedules(proctorUser);
    const foundSched = proctorSchedules.find((s) => s.id === schedId);
    expect(foundSched).toBeDefined();
    expect(foundSched?.accessRole).toBe('PROCTOR');

    // 4. Verifikasi dosen pengganti (emergencyUser) bergabung via joinScheduleAsProctorByPasscode
    const joinRes = await CbtProctorService.joinScheduleAsProctorByPasscode('DARURAT99', emergencyUser, schedId);
    expect(joinRes.success).toBe(true);
    expect(joinRes.scheduleId).toBe(schedId);

    const proctorsList = await CbtProctorService.getScheduleProctors(schedId, ownerUser);
    expect(proctorsList.some((p) => p.userId === emergencyUser.id)).toBe(true);

    // 5. Tambah peserta & attempt ujian untuk uji unduh CSV & Re-Grade
    const addPartRes = await CbtProctorService.addParticipant(schedId, {
      nomorPeserta: `NIM_${timestamp}`,
      namaLengkap: 'Mahasiswa Uji Re-Grade',
    });
    const partId = addPartRes.participant.id;

    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedId,
        participantId: partId,
        status: 'SUBMITTED',
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
        submittedAt: new Date(now.getTime() + 1800000),
        activeSessionToken: `tok_${timestamp}`,
        questionOrderJson: [qId],
        questionSnapshotJson: {
          version: 1,
          createdAt: now.toISOString(),
          questions: [
            {
              id: qId,
              urutan: 1,
              tipeSoal: 'SINGLE_CHOICE',
              tingkatKesulitan: 'SEDANG',
              pertanyaanMarkdown: 'Pusat tata surya adalah?',
              mediaUrl: null,
              bobot: 100,
              kunciIsianSingkat: null,
              pedomanPenskoranMarkdown: null,
              scoringMode: 'NORMAL',
              topicId: null,
              topicNama: null,
              passage: null,
              opsi: [
                { id: initialOptAId, label: 'A', teksMarkdown: 'Bumi', mediaUrl: null, urutan: 1 },
                { id: initialOptBId, label: 'B', teksMarkdown: 'Matahari', mediaUrl: null, urutan: 2 },
              ],
            },
          ],
        },
        objectiveScore: '0.00',
        finalScore: '0.00',
        isPassed: false,
      })
      .returning();

    // Peserta memilih opsi A (awalnya salah)
    await cbtDb.insert(cbtAttemptAnswers).values({
      attemptId: attempt.id,
      questionId: qId,
      selectedOptionIds: [initialOptAId],
      isCorrect: false,
      scoreEarned: '0.00',
    });

    // 6. Uji Unduh Hasil CSV (Summary & Detailed)
    const csvSummary = await CbtSyncService.exportScoresCsv(schedId, 'summary');
    expect(csvSummary.startsWith('\uFEFF')).toBe(true);
    expect(csvSummary.includes('Mahasiswa Uji Re-Grade')).toBe(true);

    const csvDetailed = await CbtSyncService.exportScoresCsv(schedId, 'detailed');
    expect(csvDetailed.includes('Q1 (SINGLE_CHOICE) - Jawaban')).toBe(true);

    // 6b. Data terstruktur untuk ekspor XLSX harus konsisten dengan output CSV.
    const structuredExport = await CbtSyncService.buildScoresExport(schedId, 'detailed');
    expect(structuredExport.csv).toBe(csvDetailed);
    expect(structuredExport.payload.meta.mode).toBe('detailed');
    expect(structuredExport.payload.sheets.map((sheet) => sheet.name)).toEqual(['Rekap Nilai', 'Matriks Butir']);
    expect(structuredExport.payload.sheets[1].headers).toContain('Q1 (SINGLE_CHOICE) - Jawaban');
    expect(structuredExport.payload.sheets[0].numericHeaders).toContain('Nilai Skala (0-100)');

    // 7. Uji Preservasi Opsi & Re-Grade:
    // Dosen mengoreksi kunci jawaban bahwa A juga benar (mis. ralat soal)
    const editQRes = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Pusat tata surya adalah? [Revisi Kunci]',
        bobot: 100,
        opsi: [
          { label: 'A', teksMarkdown: 'Bumi', isCorrect: true },
          { label: 'B', teksMarkdown: 'Matahari (revisi)', isCorrect: true },
        ],
      },
      ownerUser.id,
      qId,
      ownerUser,
    );
    expect(editQRes.success).toBe(true);

    // Pastikan option ID tetap dipertahankan
    const qListUpdated = await CbtProctorService.getExamQuestions(examId, ownerUser);
    expect(qListUpdated.questions[0].opsi[0].id).toBe(initialOptAId);
    expect(qListUpdated.questions[0].opsi[1].id).toBe(initialOptBId);

    // Review memakai snapshot: pertanyaan/teks opsi tetap versi yang dilihat peserta,
    // meskipun konten di bank soal sudah diubah setelah submit.
    const reviewDetail = await CbtGradingService.getAttemptReviewDetail(schedId, attempt.id);
    expect(reviewDetail.questions[0].pertanyaanMarkdown).toBe('Pusat tata surya adalah?');
    expect(reviewDetail.questions[0].options[0].teksMarkdown).toBe('Bumi');
    expect(reviewDetail.questions[0].options[1].teksMarkdown).toBe('Matahari');

    // Pastikan nilai attempt otomatis dihitung ulang (Re-Graded) menjadi 100 dan LULUS
    const [updatedAttempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(Number.parseFloat(updatedAttempt.finalScore)).toBe(100);
    expect(updatedAttempt.isPassed).toBe(true);

    // 8. Uji Pembuatan Sesi Susulan
    const followUpRes = await CbtProctorService.createFollowUpSchedule(
      schedId,
      {
        namaSesi: `Sesi Susulan Uji ${timestamp}`,
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600000).toISOString(),
        modePelaksanaan: 'PENUGASAN',
        participantFilter: 'CUSTOM',
        customParticipantIds: [partId],
      },
      ownerUser,
    );
    expect(followUpRes.success).toBe(true);
    expect(followUpRes.data.namaSesi).toBe(`Sesi Susulan Uji ${timestamp}`);
    expect(followUpRes.data.proctorSettings?.isAssignmentMode).toBe(true);

    // Perubahan bobot setelah paket dipakai harus tercatat untuk banner proctor.
    await CbtProctorService.bulkUpdateQuestionWeights(examId, { mode: 'UNIFORM', bobot: 100 }, ownerUser);
    const contentChanges = await cbtDb.select().from(cbtContentChanges).where(eq(cbtContentChanges.examId, examId));
    expect(contentChanges.some((change) => change.action === 'WEIGHTS_UPDATED')).toBe(true);

    // Cleanup
    await CbtProctorService.deleteSchedule(followUpRes.data.id, ownerUser);
    await CbtProctorService.deleteSchedule(schedId, ownerUser);
    await CbtProctorService.deleteExam(examId, ownerUser);
  });

  it('menolak edit soal lintas paket (IDOR) dan tidak menulis apa pun saat ID opsi invalid', async () => {
    const timestamp = Date.now();
    const owner = { id: 9994, nama: 'Dosen Uji Scope', email: 'scope@simak.id', role: 'dosen' };

    const examA = await CbtProctorService.createExam(
      {
        kodeUjian: `EXAM_SCOPE_A_${timestamp}`,
        judul: 'Paket Scope A',
        durasiMenit: 60,
        passingGrade: 60,
      },
      owner,
    );
    const examB = await CbtProctorService.createExam(
      {
        kodeUjian: `EXAM_SCOPE_B_${timestamp}`,
        judul: 'Paket Scope B',
        durasiMenit: 60,
        passingGrade: 60,
      },
      owner,
    );

    await CbtProctorService.saveExamQuestion(
      examA.data.id,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal A',
        bobot: 1,
        opsi: [
          { label: 'A', teksMarkdown: 'A1', isCorrect: true },
          { label: 'B', teksMarkdown: 'A2', isCorrect: false },
        ],
      },
      owner.id,
      undefined,
      owner,
    );
    await CbtProctorService.saveExamQuestion(
      examB.data.id,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal B',
        bobot: 1,
        opsi: [
          { label: 'A', teksMarkdown: 'B1', isCorrect: true },
          { label: 'B', teksMarkdown: 'B2', isCorrect: false },
        ],
      },
      owner.id,
      undefined,
      owner,
    );

    const qAList = await CbtProctorService.getExamQuestions(examA.data.id, owner);
    const qBList = await CbtProctorService.getExamQuestions(examB.data.id, owner);
    const qAId = qAList.questions[0].id;
    const qBId = qBList.questions[0].id;
    const qBOptId = qBList.questions[0].opsi[0].id;

    // IDOR: soal milik paket B tidak boleh diubah lewat paket A.
    await expect(
      CbtProctorService.saveExamQuestion(
        examA.data.id,
        {
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'HACKED',
          bobot: 1,
          opsi: [
            { label: 'A', teksMarkdown: 'X', isCorrect: true },
            { label: 'B', teksMarkdown: 'Y', isCorrect: false },
          ],
        },
        owner.id,
        qBId,
        owner,
      ),
    ).rejects.toThrow(/tidak ditemukan pada paket/i);

    const qBAfter = await CbtProctorService.getExamQuestions(examB.data.id, owner);
    expect(qBAfter.questions[0].pertanyaanMarkdown).toBe('Soal B');

    // Validasi opsi dilakukan sebelum update: ID opsi dari paket lain ditolak
    // dan teks pertanyaan tidak boleh berubah sebagian.
    await expect(
      CbtProctorService.saveExamQuestion(
        examA.data.id,
        {
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: 'CHANGED',
          bobot: 1,
          opsi: [
            { id: qBOptId, label: 'A', teksMarkdown: 'X', isCorrect: true },
            { label: 'B', teksMarkdown: 'Y', isCorrect: false },
          ],
        },
        owner.id,
        qAId,
        owner,
      ),
    ).rejects.toThrow(/bukan milik butir soal/i);

    const qAAfter = await CbtProctorService.getExamQuestions(examA.data.id, owner);
    expect(qAAfter.questions[0].pertanyaanMarkdown).toBe('Soal A');

    await CbtProctorService.deleteExam(examA.data.id, owner);
    await CbtProctorService.deleteExam(examB.data.id, owner);
  });

  it('harus menskalakan nilai ujian ke skala 0-100 dan mendukung sinkronisasi skala 0-10 vs 0-100 ke SIMAK', async () => {
    const timestamp = Date.now();
    const user = { id: 1, nama: 'Dosen CBT', email: 'dosen@simak.id' };

    // 1. Setup Data Akademik di Core DB
    let [existingPeriode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.aktif, true)).limit(1);
    if (!existingPeriode) {
      [existingPeriode] = await db
        .insert(periodeAkademik)
        .values({
          id: `2026S_${timestamp}`.slice(0, 10),
          nama: '2026/2027 Ganjil Skala',
          aktif: true,
        })
        .onConflictDoNothing()
        .returning();
      if (!existingPeriode) {
        [existingPeriode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.id, '20231')).limit(1);
      }
    }
    const activePeriodeId = existingPeriode.id;

    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PR_SCL_${timestamp}`,
        nama: 'Teknik Skala CBT',
        jenjang: 'D3',
      })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MK_SCL_${timestamp}`,
        nama: 'Kalkulasi Skor CBT',
        sksTotal: 3,
        sksTatapMuka: 2,
        sksPraktek: 1,
        programStudiId: prodi.id,
      })
      .returning();

    const [dosenRow] = await db
      .insert(dosen)
      .values({
        nip: `NIP_SCL_${timestamp}`,
        nama: 'Dosen Evaluator',
        email: `dosen_scale_${timestamp}@politekniksorowako.ac.id`,
        programStudiId: prodi.id,
      })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({
        kodeKelas: `KL_SCL_${timestamp}`,
        namaKelas: 'Kelas A Skala',
        mataKuliahId: mk.id,
        periodeId: activePeriodeId,
        dosenId: dosenRow.id,
        kapasitas: 40,
      })
      .returning();

    const [komp] = await db
      .insert(komponenNilai)
      .values({
        kelasKuliahId: kelas.id,
        nama: 'Kuis Skala CBT',
        bobot: 20,
      })
      .returning();

    const nimMhs = `260199_${timestamp}`;
    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: nimMhs,
        nama: 'Mahasiswa Uji Skala',
        programStudiId: prodi.id,
        jenisKelamin: 'L',
        status: 'aktif',
        email: `scale_${timestamp}@politekniksorowako.ac.id`,
      })
      .returning();

    const [krsRow] = await db
      .insert(krs)
      .values({
        mahasiswaId: mhs.id,
        kelasKuliahId: kelas.id,
        periodeId: activePeriodeId,
        status: 'DISETUJUI',
      })
      .returning();

    // 2. Setup Exam CBT dengan Passing Grade 60.00 dan Total Bobot Soal = 20.00
    // Butir 1 (bobot 10), Butir 2 (bobot 10) -> total bobot maksimal = 20 poin
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_SCALE_${timestamp}`,
        judul: 'Bank Soal Skala CBT',
        ownerUserId: user.id,
      })
      .returning();

    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal Skala 1',
        bobotDefault: '10.00',
      })
      .returning();

    const [q2] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal Skala 2',
        bobotDefault: '10.00',
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_SCALE_${timestamp}`,
        judul: 'Ujian Skala Nilai CBT',
        ownerUserId: user.id,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00', // Passing grade selalu pada skala 0-100
        contextType: 'AKADEMIK',
      })
      .returning();

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: exam.id, questionId: q1.id, urutan: 1, bobot: '10.00' },
      { examId: exam.id, questionId: q2.id, urutan: 2, bobot: '10.00' },
    ]);

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Skala CBT ${timestamp}`,
        ruangan: 'Lab Online',
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 7200000),
        tokenRuang: 'SCALE1',
        kelasKuliahId: kelas.id,
        komponenNilaiId: komp.id,
      })
      .returning();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: nimMhs,
        namaLengkap: 'Mahasiswa Uji Skala',
        participantType: 'MAHASISWA',
        email: mhs.email,
      })
      .returning();

    // Peserta memperoleh skor total 14.00 dari total bobot 20.00.
    // Jika tidak diskalakan: 14.00 < 60.00 (TIDAK LULUS, keliru).
    // Setelah diskalakan: (14.00 / 20.00) * 100 = 70.00 >= 60.00 (LULUS).
    await cbtDb.insert(cbtAttempts).values({
      scheduleId: schedule.id,
      participantId: participant.id,
      status: 'GRADED',
      activeSessionToken: `SESS_SCALE_${timestamp}`,
      objectiveScore: '14.00',
      essayScore: '0.00',
      finalScore: '14.00',
      isPassed: true,
      questionOrderJson: [q1.id, q2.id],
      startedAt: now,
      expiresAt: new Date(now.getTime() + 3600000),
      submittedAt: now,
    });

    // 3. Verifikasi Overview Penilaian (getScheduleGradingOverview)
    const overview = await CbtGradingService.getScheduleGradingOverview(schedule.id);
    expect(overview.schedule.maxScore).toBe(20);
    expect(overview.schedule.passingGrade).toBe(60);
    expect(overview.schedule.kelasKuliahId).toBe(kelas.id);
    expect(overview.schedule.komponenNilaiId).toBe(komp.id);

    // Verifikasi daftar periode & target kelas+komponen KHS untuk sinkronisasi
    const periods = await CbtSyncService.getAcademicPeriods();
    expect(periods.some((p) => p.id === activePeriodeId)).toBe(true);

    const targets = await CbtSyncService.getAcademicSyncTargets('ALL', undefined, `MK_SCL_${timestamp}`);
    const targetKelas = targets.find((t) => t.id === kelas.id);
    expect(targetKelas).toBeDefined();
    expect(targetKelas?.kodeMk).toBe(`MK_SCL_${timestamp}`);
    expect(targetKelas?.components.some((c) => c.id === komp.id)).toBe(true);

    const mhsResult = overview.results.find((r) => r.nomorPeserta === nimMhs);
    expect(mhsResult).toBeDefined();
    expect(mhsResult?.rawScore).toBe(14);
    expect(mhsResult?.maxScore).toBe(20);
    expect(mhsResult?.scaledScore).toBe(70);
    expect(mhsResult?.isPassed).toBe(true);

    expect(overview.statistics.averageScore).toBe(70);
    expect(overview.statistics.passRate).toBe(100);
    expect(overview.statistics.highestScore).toBe(70);
    expect(overview.statistics.lowestScore).toBe(70);

    // 4. Verifikasi Unduh CSV menyertakan kolom Total Skor, Bobot Maks, dan Nilai Skala (0-100)
    const csvContent = await CbtSyncService.exportScoresCsv(schedule.id, 'summary');
    expect(csvContent).toContain('Total Skor');
    expect(csvContent).toContain('Bobot Maksimal');
    expect(csvContent).toContain('Nilai Skala (0-100)');
    expect(csvContent).toContain('14.00'); // Total skor mentah
    expect(csvContent).toContain('70.00'); // Nilai skala 0-100
    expect(csvContent).toContain('LULUS');

    // 5. Uji Sinkronisasi ke SIMAK dengan targetScale '0-10' (skala 0.00 - 10.00)
    const syncResScale10 = await CbtSyncService.syncScoresToCore({
      scheduleId: schedule.id,
      currentUserId: user.id,
      targetType: 'AKADEMIK',
      komponenNilaiId: komp.id,
      targetScale: '0-10',
    });
    expect(syncResScale10.syncedCount).toBe(1);

    const [nilaiSaved10] = await db
      .select()
      .from(nilaiKomponenMahasiswa)
      .where(eq(nilaiKomponenMahasiswa.krsId, krsRow.id));
    // 70.00 diskalakan ke rentang 0-10 menjadi 7.00
    expect(nilaiSaved10).toBeDefined();
    expect(nilaiSaved10.nilai).toBe('7.00');

    // 6. Uji Sinkronisasi ke SIMAK dengan targetScale '0-100' (skala 0.00 - 100.00)
    const syncResScale100 = await CbtSyncService.syncScoresToCore({
      scheduleId: schedule.id,
      currentUserId: user.id,
      targetType: 'AKADEMIK',
      komponenNilaiId: komp.id,
      targetScale: '0-100',
    });
    expect(syncResScale100.syncedCount).toBe(1);

    const [nilaiSaved100] = await db
      .select()
      .from(nilaiKomponenMahasiswa)
      .where(eq(nilaiKomponenMahasiswa.krsId, krsRow.id));
    expect(nilaiSaved100.nilai).toBe('70.00');

    // Cleanup
    await CbtProctorService.deleteSchedule(schedule.id, user);
    await CbtProctorService.deleteExam(exam.id, user);
  });

  it('harus men-generate PIN acak untuk peserta non-SIMAK, mengekspor CSV PIN, dan mengambil data kartu peserta', async () => {
    const timestamp = Date.now();
    const user: UserPayload = {
      id: 1,
      nama: 'Super Admin',
      email: 'admin@politekniksorowako.ac.id',
      roles: ['SUPERADMIN'],
    };

    // 1. Buat Bank Soal & Paket Ujian
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_PIN_${timestamp}`,
        judul: 'Bank Soal Uji PIN',
        ownerUserId: user.id,
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_PIN_${timestamp}`,
        judul: 'Ujian Masuk PMB CBT',
        bankId: bank.id,
        contextType: 'PMB',
        ownerUserId: user.id,
        durasiMenit: 60,
      })
      .returning();

    // 2. Buat Jadwal Ujian
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Seleksi PMB Gelombang 1',
        ruangan: 'Lab CBT 1',
        waktuMulai: now,
        waktuSelesai: expiresAt,
        tokenRuang: 'PMBPIN',
        createdBy: user.id,
      })
      .returning();

    // 3. Tambahkan Peserta Non-SIMAK (PMB) via addParticipant (harus auto-generate PIN)
    const addRes = await CbtProctorService.addParticipant(schedule.id, {
      nomorPeserta: `PMB_${timestamp}_1`,
      namaLengkap: 'Calon Mahasiswa 1',
      participantType: 'PMB',
      instansiAtauProdi: 'D3 Teknik Mesin',
    });
    expect(addRes.success).toBe(true);
    expect(addRes.participant.accessPinEncrypted).toBeDefined();
    expect(addRes.participant.accessPinEncrypted!.length).toBe(6);
    expect(addRes.participant.accessPinHash).toBeDefined();

    // 4. Tambahkan Peserta Non-SIMAK tanpa PIN langsung di DB untuk menguji batch generator
    const [pManual] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `PMB_${timestamp}_2`,
        namaLengkap: 'Calon Mahasiswa 2',
        participantType: 'PMB',
        instansiAtauProdi: 'D3 Perawatan Alat Berat',
      })
      .returning();
    expect(pManual.accessPinEncrypted).toBeNull();

    // 5. Jalankan generateParticipantPins untuk mengisi PIN peserta yang belum punya
    const genRes = await CbtProctorService.generateParticipantPins(
      schedule.id,
      { target: 'NON_SIMAK', overwriteExisting: false },
      user,
    );
    expect(genRes.success).toBe(true);
    expect(genRes.count).toBe(1);

    const [updatedPManual] = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.id, pManual.id));
    expect(updatedPManual.accessPinEncrypted).toBeDefined();
    expect(updatedPManual.accessPinEncrypted!.length).toBe(6);

    // 6. Uji Ekspor CSV PIN Peserta
    const csvStr = await CbtProctorService.exportParticipantPinsCsv(schedule.id, user);
    expect(csvStr).toContain('Nomor Peserta (NIM/ID)');
    expect(csvStr).toContain('PIN Akses');
    expect(csvStr).toContain('Token Ruangan (Dibagikan di Ruangan)');
    expect(csvStr).toContain(`PMB_${timestamp}_1`);
    expect(csvStr).toContain(`PMB_${timestamp}_2`);

    // 7. Uji Data Cetak Kartu Peserta
    const cardData = await CbtProctorService.getParticipantCards(schedule.id, user);
    expect(cardData.schedule.namaSesi).toBe('Sesi Seleksi PMB Gelombang 1');
    expect(cardData.schedule.tokenRuang).toBe('PMBPIN');
    expect(cardData.participants.length).toBe(2);
    expect(cardData.participants[0].accessPin).toBeDefined();

    // Cleanup
    await CbtProctorService.deleteSchedule(schedule.id, user);
    await CbtProctorService.deleteExam(exam.id, user);
  });

  it('harus mendukung pembaruan bobot soal secara massal (bulk weights management)', async () => {
    const timestamp = Date.now();
    const user = { id: 1, nama: 'Admin CBT', email: 'admin@simak.id' };

    // 1. Buat Paket Soal Baru
    const createExamRes = await CbtProctorService.createExam(
      {
        kodeUjian: `EXAM_BULK_W_${timestamp}`,
        judul: `Paket Ujian Bulk Weights ${timestamp}`,
        deskripsi: 'Pengujian pembaruan bobot massal',
        durasiMenit: 60,
        passingGrade: 70,
      },
      user,
    );
    expect(createExamRes.success).toBe(true);
    const examId = createExamRes.data.id;

    // 2. Tambah 4 butir soal dengan bobot awal 1.0
    const q1 = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal 1',
        bobot: 1.0,
        opsi: [{ label: 'A', teksMarkdown: 'A', isCorrect: true }],
      },
      user.id,
    );
    const q2 = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal 2',
        bobot: 1.0,
        opsi: [{ label: 'A', teksMarkdown: 'A', isCorrect: true }],
      },
      user.id,
    );
    const q3 = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal 3',
        bobot: 1.0,
        opsi: [{ label: 'A', teksMarkdown: 'A', isCorrect: true }],
      },
      user.id,
    );
    const q4 = await CbtProctorService.saveExamQuestion(
      examId,
      {
        tipeSoal: 'SINGLE_CHOICE',
        pertanyaanMarkdown: 'Soal 4',
        bobot: 1.0,
        opsi: [{ label: 'A', teksMarkdown: 'A', isCorrect: true }],
      },
      user.id,
    );

    // 3. Test Mode UNIFORM: Set semua bobot menjadi 2.5
    const uniformRes = await CbtProctorService.bulkUpdateQuestionWeights(
      examId,
      {
        mode: 'UNIFORM',
        bobot: 2.5,
      },
      user,
    );
    expect(uniformRes.success).toBe(true);
    expect(uniformRes.updatedCount).toBe(4);
    expect(uniformRes.totalBobot).toBe(10);

    const questionsAfterUniform = await CbtProctorService.getExamQuestions(examId, user);
    for (const q of questionsAfterUniform.questions) {
      expect(Number(q.bobot)).toBe(2.5);
    }

    // 4. Test Mode DISTRIBUTE_TOTAL: Bagi rata target 100 poin ke 4 soal (masing-masing 25 poin)
    const distRes = await CbtProctorService.bulkUpdateQuestionWeights(
      examId,
      {
        mode: 'DISTRIBUTE_TOTAL',
        totalTargetScore: 100,
      },
      user,
    );
    expect(distRes.success).toBe(true);
    expect(distRes.updatedCount).toBe(4);
    expect(distRes.totalBobot).toBe(100);

    const questionsAfterDist = await CbtProctorService.getExamQuestions(examId, user);
    const sumPoints = questionsAfterDist.questions.reduce((acc, q) => acc + Number(q.bobot), 0);
    expect(Math.round(sumPoints)).toBe(100);

    // 5. Test Mode UNIFORM dengan subset questionIds
    const firstQId = questionsAfterDist.questions[0].id;
    const subsetRes = await CbtProctorService.bulkUpdateQuestionWeights(
      examId,
      {
        mode: 'UNIFORM',
        bobot: 40.0,
        questionIds: [firstQId],
      },
      user,
    );
    expect(subsetRes.success).toBe(true);
    expect(subsetRes.updatedCount).toBe(1);

    const questionsAfterSubset = await CbtProctorService.getExamQuestions(examId, user);
    const updatedFirstQ = questionsAfterSubset.questions.find((q) => q.id === firstQId);
    expect(Number(updatedFirstQ?.bobot)).toBe(40.0);

    // Cleanup
    await CbtProctorService.deleteExam(examId, user);
  });

  it('mengizinkan pengawas ditugaskan membuka & menyelesaikan sesi ujian serta reset-device peserta', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9101, nama: 'Pembuat Soal', email: `owner_${timestamp}@simak.id`, role: 'dosen' };
    const proctorUser = { id: 9102, nama: 'Pengawas Ruang', email: `proctor_${timestamp}@simak.id`, role: 'dosen' };
    const outsiderUser = { id: 9103, nama: 'Dosen Lain', email: `outsider_${timestamp}@simak.id`, role: 'dosen' };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_PR_${timestamp}`,
        judul: 'Bank Soal Uji Pengawas Sesi',
        ownerUserId: ownerUser.id,
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EX_PR_${timestamp}`,
        judul: 'Ujian Pengawas Buka Sesi',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00',
      })
      .returning();

    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Pengawas ${timestamp}`,
        tokenRuang: `PR${String(timestamp).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        statusSesi: 'TERJADWAL',
        createdBy: ownerUser.id,
      })
      .returning();

    await cbtDb.insert(cbtScheduleProctors).values({
      scheduleId: schedule.id,
      userId: proctorUser.id,
      namaPengawasSnapshot: proctorUser.nama,
      isKoordinator: true,
    });

    // 1. Dosen luar (bukan pengawas & bukan pemilik) ditolak
    await expect(
      CbtProctorService.updateSchedule(schedule.id, { statusSesi: 'BERLANGSUNG' }, outsiderUser),
    ).rejects.toThrow('Akses ditolak');

    // 2. Pengawas ditugaskan ditolak jika mengubah konfigurasi (namaSesi)
    await expect(
      CbtProctorService.updateSchedule(schedule.id, { namaSesi: 'Ubah Nama', statusSesi: 'BERLANGSUNG' }, proctorUser),
    ).rejects.toThrow('Pemilik Sesi atau Administrator');

    // 3. Pengawas ditugaskan ditolak jika langsung melompat TERJADWAL -> SELESAI
    await expect(CbtProctorService.updateSchedule(schedule.id, { statusSesi: 'SELESAI' }, proctorUser)).rejects.toThrow(
      'hanya dapat membuka sesi yang terjadwal atau menyelesaikan sesi yang sedang berlangsung',
    );

    // 4. Pengawas ditugaskan berhasil membuka sesi: TERJADWAL -> BERLANGSUNG
    await CbtProctorService.updateSchedule(schedule.id, { statusSesi: 'BERLANGSUNG' }, proctorUser);
    const [opened] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, schedule.id));
    expect(opened.statusSesi).toBe('BERLANGSUNG');

    // 5. Pengawas ditugaskan berhasil menyelesaikan sesi: BERLANGSUNG -> SELESAI
    await CbtProctorService.updateSchedule(schedule.id, { statusSesi: 'SELESAI' }, proctorUser);
    const [closed] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, schedule.id));
    expect(closed.statusSesi).toBe('SELESAI');

    // 6. Test resetParticipantDevice oleh pengawas
    const [part] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.id,
        nomorPeserta: `DEV_${timestamp}`,
        namaLengkap: 'Peserta Pindah Perangkat',
        participantType: 'EXTERNAL',
      })
      .returning();

    const [att] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.id,
        participantId: part.id,
        status: 'IN_PROGRESS',
        startedAt: now,
        expiresAt: new Date(now.getTime() + 3600 * 1000),
        activeSessionToken: 'token_old_device',
        deviceFingerprint: 'cbt_dev_old_123',
        questionOrderJson: [1],
      })
      .returning();

    const resetRes = await CbtProctorService.resetParticipantDevice(
      schedule.id,
      att.id,
      proctorUser.id,
      proctorUser.nama,
      'Laptop mati mendadak',
    );
    expect(resetRes.success).toBe(true);

    const [afterReset] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, att.id));
    expect(afterReset.deviceFingerprint).toBeNull();
    expect(afterReset.activeSessionToken).toStartWith('revoked_');

    const logs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, att.id));
    expect(logs.some((l) => l.eventType === 'PROCTOR_UNLOCK')).toBe(true);
  });

  it('menggunakan default proctor baru: blockMobile=false, maxCheatViolations=3, mode terang wajib, dan auto-freeze 120 detik', async () => {
    const timestamp = Date.now();
    const adminUser = { id: 9201, nama: 'Admin Default Proctor', email: `adm_${timestamp}@simak.id`, role: 'admin' };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_DEF_${timestamp}`,
        judul: 'Bank Soal Default Proctor',
        ownerUserId: adminUser.id,
      })
      .returning();

    const examRes = await CbtProctorService.createExam(
      {
        kodeUjian: `EX_DEF_${timestamp}`,
        judul: 'Ujian Default Proctor',
        bankId: bank.id,
        durasiMenit: 60,
      },
      adminUser,
    );
    expect(examRes.data.maxCheatViolations).toBe(5);

    const now = new Date();
    const schedRes = await CbtProctorService.createSchedule(
      {
        examId: examRes.data.id,
        namaSesi: `Sesi Default ${timestamp}`,
        ruangan: 'Online',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
      },
      adminUser.id,
      adminUser,
    );
    expect(schedRes.data.proctorSettings?.blockMobile).toBe(false);
    expect(schedRes.data.proctorSettings?.maxCheatViolations).toBe(3);
    expect(schedRes.data.proctorSettings?.forceLightMode).toBe(true);
    expect(schedRes.data.proctorSettings?.autoFreezeIdleTimer).toBe(true);
    expect(schedRes.data.proctorSettings?.idleThresholdSeconds).toBe(120);
  });

  it('mengizinkan sesi tanpa waktu selesai, menghapus batas akhir, dan mengumpulkan peserta saat sesi ditutup', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9301, nama: 'Pemilik Sesi', email: `owner9301_${timestamp}@simak.id`, role: 'dosen' };
    const adminUser = { id: 9302, nama: 'Admin Penutup', email: `admin9302_${timestamp}@simak.id`, role: 'admin' };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_OPEN_${timestamp}`, judul: 'Bank Sesi Tanpa Batas', ownerUserId: ownerUser.id })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_OPEN_${timestamp}`,
        judul: 'Ujian Tanpa Batas',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
        durasiMenit: 60,
        passingGrade: '60.00',
      })
      .returning();

    const now = new Date();
    const schedRes = await CbtProctorService.createSchedule(
      {
        examId: exam.id,
        namaSesi: `Sesi Tanpa Batas ${timestamp}`,
        waktuMulai: now.toISOString(),
        waktuSelesai: null,
        modePelaksanaan: 'MANDIRI',
      },
      ownerUser.id,
      ownerUser,
    );
    expect(schedRes.data.waktuSelesai).toBeNull();

    const overview = await CbtProctorService.getProctorRoomOverview(schedRes.data.id, ownerUser);
    expect(overview.schedule.waktuSelesai).toBeNull();
    expect(overview.schedule.kelasNama).toBeNull();

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedRes.data.id,
        nomorPeserta: `OPEN_${timestamp}`,
        namaLengkap: 'Peserta Sesi Terbuka',
        participantType: 'EXTERNAL',
      })
      .returning();

    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedRes.data.id,
        participantId: participant.id,
        status: 'IN_PROGRESS',
        startedAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        activeSessionToken: `token_open_${timestamp}`,
        questionOrderJson: [],
        lastHeartbeatAt: now,
      })
      .returning();

    // Update dengan batas akhir lalu hapus kembali (null) harus didukung.
    await CbtProctorService.updateSchedule(
      schedRes.data.id,
      { waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString() },
      adminUser,
    );
    await CbtProctorService.updateSchedule(schedRes.data.id, { waktuSelesai: null }, adminUser);
    const [cleared] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, schedRes.data.id));
    expect(cleared.waktuSelesai).toBeNull();

    // Tutup sesi: attempt aktif dikunci dan diberi grace period, belum langsung submit.
    const closeRes = await CbtProctorService.updateSchedule(schedRes.data.id, { statusSesi: 'SELESAI' }, adminUser);
    expect(closeRes.closingAttemptsCount).toBe(1);
    expect(closeRes.closing).toBe(true);

    const [closedSchedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, schedRes.data.id));
    expect(closedSchedule.statusSesi).toBe('SELESAI');
    expect(closedSchedule.closingAt).not.toBeNull();
    expect(closedSchedule.finalizedAt).toBeNull();

    const [lockedAttempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(lockedAttempt.status).toBe('LOCKED');

    // Simulasikan grace habis lalu finalisasi.
    await cbtDb
      .update(cbtSchedules)
      .set({ closingAt: new Date(Date.now() - 60_000) })
      .where(eq(cbtSchedules.id, schedRes.data.id));
    const finalization = await CbtProctorService.finalizeClosingSchedulesIfDue(schedRes.data.id);
    expect(finalization.finalizedCount).toBe(1);
    expect(finalization.submitted).toBe(1);

    const [closedAttempt] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(closedAttempt.status).toBe('SUBMITTED');

    const [finalizedSchedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, schedRes.data.id));
    expect(finalizedSchedule.finalizedAt).not.toBeNull();

    const logs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attempt.id));
    expect(logs.some((log) => log.eventType === 'PROCTOR_FORCE_SUBMIT')).toBe(true);
  });

  it('menolak waktu selesai yang tidak setelah waktu mulai', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9303, nama: 'Pemilik Waktu', email: `owner9303_${timestamp}@simak.id`, role: 'dosen' };
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_TIME_${timestamp}`, judul: 'Bank Validasi Waktu', ownerUserId: ownerUser.id })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_TIME_${timestamp}`,
        judul: 'Ujian Validasi Waktu',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
      })
      .returning();
    const start = new Date();

    await expect(
      CbtProctorService.createSchedule(
        {
          examId: exam.id,
          namaSesi: `Sesi Waktu Salah ${timestamp}`,
          waktuMulai: start.toISOString(),
          waktuSelesai: new Date(start.getTime() - 60_000).toISOString(),
        },
        ownerUser.id,
        ownerUser,
      ),
    ).rejects.toThrow(/Waktu selesai harus setelah waktu mulai/i);
  });

  it('melanjutkan peserta yang tidak sengaja submit dengan jawaban utuh dan sisa waktu terakhir', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9401, nama: 'Pengawas Resume', email: `owner9401_${timestamp}@simak.id`, role: 'dosen' };
    const now = new Date();

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_RESUME_${timestamp}`, judul: 'Bank Resume Submit', ownerUserId: ownerUser.id })
      .returning();
    const [question] = await cbtDb
      .insert(cbtQuestions)
      .values({ bankId: bank.id, tipeSoal: 'ESSAY', pertanyaanMarkdown: 'Jelaskan.' })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_RESUME_${timestamp}`,
        judul: 'Ujian Resume Submit',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
        durasiMenit: 60,
      })
      .returning();
    const schedule = await CbtProctorService.createSchedule(
      {
        examId: exam.id,
        namaSesi: `Sesi Resume ${timestamp}`,
        waktuMulai: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
        waktuSelesai: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
        statusSesi: 'BERLANGSUNG',
      },
      ownerUser.id,
      ownerUser,
    );

    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: schedule.data.id,
        nomorPeserta: `RES_${timestamp}`,
        namaLengkap: 'Peserta Resume',
        participantType: 'EXTERNAL',
      })
      .returning();

    const submittedAt = new Date(now.getTime() - 2 * 60 * 1000);
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const [attempt] = await cbtDb
      .insert(cbtAttempts)
      .values({
        scheduleId: schedule.data.id,
        participantId: participant.id,
        status: 'SUBMITTED',
        startedAt: new Date(now.getTime() - 20 * 60 * 1000),
        submittedAt,
        expiresAt,
        lastHeartbeatAt: submittedAt,
        activeSessionToken: `token_resume_${timestamp}`,
        questionOrderJson: [question.id],
        currentSectionKey: 'standalone',
      })
      .returning();

    await cbtDb.insert(cbtAttemptAnswers).values({
      attemptId: attempt.id,
      questionId: question.id,
      answerText: 'Jawaban asli sebelum submit',
    });
    await cbtDb.insert(cbtAttemptSections).values({
      attemptId: attempt.id,
      sectionKey: 'standalone',
      nama: 'Soal Mandiri',
      urutan: 1,
      durasiMenit: 15,
      status: 'ACTIVE',
      startedAt: new Date(now.getTime() - 15 * 60 * 1000),
      expiresAt: new Date(submittedAt.getTime() + 5 * 60 * 1000),
    });

    const result = await CbtProctorService.resumeSubmittedAttempt({
      scheduleId: schedule.data.id,
      attemptId: attempt.id,
      proctorUserId: ownerUser.id,
      proctorName: ownerUser.nama,
      reason: 'Submit tidak sengaja',
    });

    expect(result.status).toBe('IN_PROGRESS');
    expect(result.remainingSeconds).toBeGreaterThan(11 * 60);
    expect(result.remainingSeconds).toBeLessThanOrEqual(12 * 60);

    const [resumed] = await cbtDb.select().from(cbtAttempts).where(eq(cbtAttempts.id, attempt.id));
    expect(resumed.status).toBe('IN_PROGRESS');
    expect(resumed.submittedAt).toBeNull();
    expect(resumed.expiresAt.getTime()).toBeGreaterThan(now.getTime() + 11 * 60 * 1000);

    const [answer] = await cbtDb.select().from(cbtAttemptAnswers).where(eq(cbtAttemptAnswers.attemptId, attempt.id));
    expect(answer.answerText).toBe('Jawaban asli sebelum submit');

    const [section] = await cbtDb.select().from(cbtAttemptSections).where(eq(cbtAttemptSections.attemptId, attempt.id));
    expect(section.status).toBe('ACTIVE');
    expect(section.expiresAt.getTime()).toBeGreaterThan(now.getTime() + 4 * 60 * 1000);

    const logs = await cbtDb.select().from(cbtCheatLogs).where(eq(cbtCheatLogs.attemptId, attempt.id));
    expect(
      logs.some((log) => (log.metadataJson as { resumeAfterSubmit?: boolean } | null)?.resumeAfterSubmit === true),
    ).toBe(true);
  });

  it('menolak resume setelah submit jika nilai sudah sinkron, sudah graded, waktu habis, atau sesi ditutup', async () => {
    const timestamp = Date.now();
    const ownerUser = { id: 9402, nama: 'Pengawas Resume 2', email: `owner9402_${timestamp}@simak.id`, role: 'dosen' };
    const now = new Date();
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_RESUME2_${timestamp}`, judul: 'Bank Resume Reject', ownerUserId: ownerUser.id })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_RESUME2_${timestamp}`,
        judul: 'Ujian Resume Reject',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
      })
      .returning();
    const schedule = await CbtProctorService.createSchedule(
      {
        examId: exam.id,
        namaSesi: `Sesi Resume Reject ${timestamp}`,
        waktuMulai: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
        statusSesi: 'BERLANGSUNG',
      },
      ownerUser.id,
      ownerUser,
    );

    const seedAttempt = async (nomor: string, overrides: Partial<typeof cbtAttempts.$inferInsert>) => {
      const [participant] = await cbtDb
        .insert(cbtParticipants)
        .values({
          scheduleId: schedule.data.id,
          nomorPeserta: nomor,
          namaLengkap: `Peserta ${nomor}`,
          participantType: 'EXTERNAL',
        })
        .returning();
      const [attempt] = await cbtDb
        .insert(cbtAttempts)
        .values({
          scheduleId: schedule.data.id,
          participantId: participant.id,
          status: 'SUBMITTED',
          startedAt: new Date(now.getTime() - 20 * 60 * 1000),
          submittedAt: new Date(now.getTime() - 2 * 60 * 1000),
          expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
          lastHeartbeatAt: now,
          activeSessionToken: `token_${nomor}`,
          questionOrderJson: [],
          ...overrides,
        })
        .returning();
      return attempt;
    };

    const synced = await seedAttempt(`SYN_${timestamp}`, { isSyncedToTarget: true });
    await expect(
      CbtProctorService.resumeSubmittedAttempt({
        scheduleId: schedule.data.id,
        attemptId: synced.id,
        proctorUserId: ownerUser.id,
        proctorName: ownerUser.nama,
      }),
    ).rejects.toThrow(/disinkronkan/i);

    const graded = await seedAttempt(`GRD_${timestamp}`, { status: 'GRADED' });
    await expect(
      CbtProctorService.resumeSubmittedAttempt({
        scheduleId: schedule.data.id,
        attemptId: graded.id,
        proctorUserId: ownerUser.id,
        proctorName: ownerUser.nama,
      }),
    ).rejects.toThrow(/GRADED|dinilai/i);

    const expired = await seedAttempt(`EXP_${timestamp}`, {
      submittedAt: new Date(now.getTime() + 2 * 60 * 1000),
      expiresAt: new Date(now.getTime() - 60 * 1000),
    });
    await expect(
      CbtProctorService.resumeSubmittedAttempt({
        scheduleId: schedule.data.id,
        attemptId: expired.id,
        proctorUserId: ownerUser.id,
        proctorName: ownerUser.nama,
      }),
    ).rejects.toThrow(/sisa waktu|habis/i);

    await cbtDb.update(cbtSchedules).set({ statusSesi: 'SELESAI' }).where(eq(cbtSchedules.id, schedule.data.id));
    const closed = await seedAttempt(`CLS_${timestamp}`, {});
    await expect(
      CbtProctorService.resumeSubmittedAttempt({
        scheduleId: schedule.data.id,
        attemptId: closed.id,
        proctorUserId: ownerUser.id,
        proctorName: ownerUser.nama,
      }),
    ).rejects.toThrow(/sesi ujian sedang berlangsung/i);
  });

  it('admin dapat menugaskan dosen pemeriksa esai tanpa memberi akses ruang pengawas', async () => {
    const timestamp = Date.now();
    const adminUser = { id: 9501, nama: 'Admin CBT', email: `admin9501_${timestamp}@simak.id`, role: 'admin' };
    const ownerUser = { id: 9502, nama: 'Dosen Pemilik', email: `owner9502_${timestamp}@simak.id`, role: 'dosen' };

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_GRD_${timestamp}`, judul: 'Bank Pemeriksa Esai', ownerUserId: ownerUser.id })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_GRD_${timestamp}`,
        judul: 'Ujian Pemeriksa Esai',
        ownerUserId: ownerUser.id,
        bankId: bank.id,
      })
      .returning();
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Pemeriksa ${timestamp}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        tokenRuang: `GR${String(timestamp).slice(-4)}`,
        statusSesi: 'BERLANGSUNG',
        createdBy: ownerUser.id,
      })
      .returning();

    const [graderUser] = await db
      .insert(users)
      .values({
        email: `grader9503_${timestamp}@simak.id`,
        password: 'x',
        nama: 'Dosen Pemeriksa Esai',
        role: 'dosen',
        isActive: true,
      })
      .returning();
    await db.insert(userRoles).values({ userId: graderUser.id, role: 'dosen' });

    const saved = await CbtProctorService.setEssayGraderAssignments(schedule.id, [graderUser.id], adminUser);
    expect(saved.assigned.map((row) => row.userId)).toContain(graderUser.id);

    const gradingAccess = await CbtProctorService.verifyScheduleGradingAccess(schedule.id, {
      id: graderUser.id,
      email: graderUser.email,
      nama: graderUser.nama,
      role: 'dosen',
      roles: ['dosen'],
    });
    expect(gradingAccess.accessRole).toBe('GRADER');

    await expect(
      CbtProctorService.verifyScheduleAccess(schedule.id, {
        id: graderUser.id,
        email: graderUser.email,
        nama: graderUser.nama,
        role: 'dosen',
        roles: ['dosen'],
      }),
    ).rejects.toThrow(/Akses ditolak/i);

    const schedules = await CbtProctorService.getAllSchedules({
      id: graderUser.id,
      email: graderUser.email,
      nama: graderUser.nama,
      role: 'dosen',
      roles: ['dosen'],
    });
    expect(schedules.find((row) => row.id === schedule.id)?.accessRole).toBe('GRADER');
    // Nama pemeriksa esai ikut terkirim pada daftar sesi (label pengawas/pemeriksa di UI).
    const graderSchedRow = schedules.find((row) => row.id === schedule.id);
    expect(graderSchedRow?.essayGraders.map((g) => g.userId)).toContain(graderUser.id);
    expect(graderSchedRow?.essayGraders.some((g) => g.nama.includes('Dosen Pemeriksa Esai'))).toBe(true);
    expect(graderSchedRow?.proctors ?? []).toHaveLength(0);

    await expect(CbtProctorService.setEssayGraderAssignments(schedule.id, [], ownerUser)).rejects.toThrow(
      /hanya admin/i,
    );

    await CbtProctorService.setEssayGraderAssignments(schedule.id, [], adminUser);
    await expect(
      CbtProctorService.verifyScheduleGradingAccess(schedule.id, {
        id: graderUser.id,
        email: graderUser.email,
        nama: graderUser.nama,
        role: 'dosen',
        roles: ['dosen'],
      }),
    ).rejects.toThrow(/Akses ditolak/i);
  });

  it('memfilter target sinkronisasi akademik sesuai daftar kelas yang diizinkan', async () => {
    const timestamp = Date.now();
    let [periode] = await db.select().from(periodeAkademik).where(eq(periodeAkademik.aktif, true)).limit(1);
    if (!periode) {
      [periode] = await db
        .insert(periodeAkademik)
        .values({ id: `T${String(timestamp).slice(-4)}`, nama: 'Periode Filter Sync', aktif: true })
        .returning();
    }
    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `PR_FS_${timestamp}`, nama: 'Prodi Filter Sync', jenjang: 'D3' })
      .returning();
    const [mk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MK_FS_${timestamp}`,
        nama: 'MK Filter Sync',
        sksTotal: 3,
        programStudiId: prodi.id,
      })
      .returning();
    const [kelasA] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mk.id, periodeId: periode.id, namaKelas: `A_${timestamp}` })
      .returning();
    const [kelasB] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mk.id, periodeId: periode.id, namaKelas: `B_${timestamp}` })
      .returning();

    const targets = await CbtSyncService.getAcademicSyncTargets(periode.id, undefined, undefined, [kelasA.id]);
    const ids = targets.map((row) => row.kelasId);
    expect(ids).toContain(kelasA.id);
    expect(ids).not.toContain(kelasB.id);
  });
});
