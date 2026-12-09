import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestions,
  cbtScheduleExams,
} from '../models/cbt-schema';
import { kelasKuliah, krs, mahasiswa, mataKuliah, periodeAkademik, programStudi, users } from '../models/schema';
import { CbtExamPortalService } from '../services/cbt-portal.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';

/**
 * Sesi CBT multi-paket: satu sesi, beberapa paket soal, peserta dipetakan per
 * paket. Memastikan attempt memakai soal paket masing-masing dan pemetaan
 * terkunci setelah peserta mulai.
 */
describe('CBT Session Multi-Package', () => {
  it('memetakan peserta ke paket berbeda dan memakai soal paket masing-masing', async () => {
    const timestamp = Date.now();
    const periodId = `M${String(timestamp).slice(-4)}`;

    const [periode] = await db
      .insert(periodeAkademik)
      .values({ id: periodId, nama: `Periode Multi ${periodId}`, aktif: false })
      .returning();

    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `PRD_MP${timestamp}`, nama: `Teknik Multi ${timestamp}`, jenjang: 'D3' })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({ kode: `MK_MP${timestamp}`, nama: `MK Multi ${timestamp}`, sksTotal: 3, programStudiId: prodi.id })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ namaKelas: `Kelas Multi ${timestamp}`, mataKuliahId: mk.id, periodeId: periode.id })
      .returning();

    const makeStudent = async (suffix: string) => {
      const [user] = await db
        .insert(users)
        .values({
          email: `multi_${suffix}_${timestamp}@politekniksorowako.ac.id`,
          password: await Bun.password.hash('Rahasia123!'),
          nama: `Mhs Multi ${suffix} ${timestamp}`,
          role: 'mahasiswa',
        })
        .returning();
      const nim = `NIM${suffix}${String(timestamp).slice(-5)}`;
      const [mhsRow] = await db
        .insert(mahasiswa)
        .values({
          nim,
          nama: `Mhs Multi ${suffix} ${timestamp}`,
          email: user.email,
          programStudiId: prodi.id,
          angkatan: '2025',
          status: 'AKTIF',
          jenisKelamin: 'L',
          tanggalLahir: '2005-01-01',
        })
        .returning();
      await db.insert(krs).values({ mahasiswaId: mhsRow.id, kelasKuliahId: kelas.id, status: 'DISETUJUI' });
      return { user, mhsRow, nim };
    };

    const studentA = await makeStudent('A');
    const studentB = await makeStudent('B');

    // Bank soal + dua paket dengan butir berbeda.
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_MP_${timestamp}`, judul: `Bank Multi ${timestamp}`, ownerUserId: 1 })
      .returning();

    const makeQuestion = async (label: string) => {
      const [question] = await cbtDb
        .insert(cbtQuestions)
        .values({
          bankId: bank.id,
          tipeSoal: 'SINGLE_CHOICE',
          pertanyaanMarkdown: `Soal paket ${label}`,
          bobotDefault: '1.00',
        })
        .returning();
      await cbtDb.insert(cbtQuestionOptions).values({
        questionId: question.id,
        label: 'A',
        teksMarkdown: `Jawaban paket ${label}`,
        isCorrect: true,
        urutan: 1,
      });
      return question;
    };

    const questionA = await makeQuestion('A');
    const questionB1 = await makeQuestion('B1');
    const questionB2 = await makeQuestion('B2');

    const makeExam = async (suffix: string) => {
      const [exam] = await cbtDb
        .insert(cbtExams)
        .values({
          kodeUjian: `EXAM_MP_${suffix}_${timestamp}`,
          judul: `Paket ${suffix} ${timestamp}`,
          ownerUserId: 1,
          durasiMenit: 45,
          passingGrade: '1.00',
          maxCheatViolations: 5,
          resultVisibility: 'IMMEDIATE',
        })
        .returning();
      return exam;
    };

    const examA = await makeExam('A');
    const examB = await makeExam('B');

    await cbtDb.insert(cbtExamQuestions).values([
      { examId: examA.id, questionId: questionA.id, urutan: 1, bobot: '1.00' },
      { examId: examB.id, questionId: questionB1.id, urutan: 1, bobot: '2.00' },
      { examId: examB.id, questionId: questionB2.id, urutan: 2, bobot: '2.00' },
    ]);

    const now = new Date();
    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [
          { examId: examA.id, label: 'A' },
          { examId: examB.id, label: 'B', durasiMenit: 30 },
        ],
        namaSesi: `UAS Multi ${timestamp}`,
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000).toISOString(),
        statusSesi: 'BERLANGSUNG',
        kelasKuliahId: kelas.id,
      },
      1,
    );

    const scheduleId = (created.data as { id: number }).id;

    const packages = await cbtDb.select().from(cbtScheduleExams).where(eq(cbtScheduleExams.scheduleId, scheduleId));
    expect(packages.length).toBe(2);
    expect(packages.find((pkg) => pkg.examId === examB.id)?.label).toBe('B');
    expect(packages.find((pkg) => pkg.examId === examB.id)?.durasiMenit).toBe(30);

    // Daftarkan peserta lalu petakan B ke paket B.
    await CbtProctorService.addParticipant(scheduleId, {
      nomorPeserta: studentA.nim,
      namaLengkap: studentA.mhsRow.nama,
      participantType: 'MAHASISWA',
      mahasiswaId: studentA.mhsRow.id,
      examId: examA.id,
    });
    await CbtProctorService.addParticipant(scheduleId, {
      nomorPeserta: studentB.nim,
      namaLengkap: studentB.mhsRow.nama,
      participantType: 'MAHASISWA',
      mahasiswaId: studentB.mhsRow.id,
      examId: examA.id,
    });

    const participants = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.scheduleId, scheduleId));
    const partA = participants.find((p) => p.nomorPeserta === studentA.nim);
    const partB = participants.find((p) => p.nomorPeserta === studentB.nim);
    expect(partA).toBeDefined();
    expect(partB).toBeDefined();

    const assignResult = await CbtProctorService.assignParticipantsExam(scheduleId, [partB!.id], examB.id);
    expect(assignResult.updated).toBe(1);

    const overview = await CbtProctorService.getProctorRoomOverview(scheduleId);
    const overviewB = overview.participants.find((p) => p.participantId === partB!.id);
    expect(overviewB?.examId).toBe(examB.id);
    expect(overviewB?.examLabel).toBe('B');
    expect(overview.packages?.find((pkg) => pkg.examId === examB.id)?.jumlahPeserta).toBe(1);

    // Peserta A memulai attempt -> tetap paket A (1 soal).
    const attemptA = await CbtExamPortalService.startExamAttempt({
      participantId: partA!.id,
      scheduleId,
      activeSessionToken: `tok_a_${timestamp}`,
    });
    expect(attemptA.questions.length).toBe(1);
    expect(attemptA.questions[0].id).toBe(questionA.id);

    // Peserta B memulai attempt -> soal paket B (2 soal) dan durasi override 30 menit.
    const attemptB = await CbtExamPortalService.startExamAttempt({
      participantId: partB!.id,
      scheduleId,
      activeSessionToken: `tok_b_${timestamp}`,
    });
    expect(attemptB.questions.length).toBe(2);
    expect(attemptB.questions.map((q) => q.id).sort()).toEqual([questionB1.id, questionB2.id].sort());
    const attemptBDurationMs = new Date(attemptB.expiresAt).getTime() - new Date(attemptB.startedAt).getTime();
    expect(Math.round(attemptBDurationMs / 60000)).toBe(30);

    const snapshotB = attemptB.questions.map((q) => q.id);
    expect(snapshotB).not.toContain(questionA.id);

    // Pemetaan ulang setelah attempt berjalan ditolak.
    await expect(CbtProctorService.assignParticipantsExam(scheduleId, [partB!.id], examA.id)).rejects.toThrow(
      /sedang mengerjakan/i,
    );

    // Hapus paket yang masih dipakai peserta ditolak.
    await expect(
      CbtProctorService.syncSchedulePackages(scheduleId, [{ examId: examA.id, label: 'A' }]),
    ).rejects.toThrow(/masih memiliki peserta/i);

    // Portal mahasiswa menampilkan sesi sekali dengan label paketnya.
    const sessionsA = await CbtProctorService.getStudentSessions({
      id: studentA.user.id,
      email: studentA.user.email,
    });
    const scheduleForA = sessionsA.upcoming.find((item) => item.scheduleId === scheduleId);
    expect(scheduleForA).toBeDefined();
    expect(scheduleForA?.examLabel).toBe('A');

    const sessionsB = await CbtProctorService.getStudentSessions({
      id: studentB.user.id,
      email: studentB.user.email,
    });
    const scheduleForB = sessionsB.upcoming.find((item) => item.scheduleId === scheduleId);
    expect(scheduleForB).toBeDefined();
    expect(scheduleForB?.examLabel).toBe('B');
    expect(sessionsB.upcoming.filter((item) => item.scheduleId === scheduleId).length).toBe(1);
  });

  it('menukar label paket dan mempertahankan override yang tidak dikirim', async () => {
    const timestamp = Date.now() + 7;

    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_SWAP_${timestamp}`, judul: `Bank Swap ${timestamp}`, ownerUserId: 1 })
      .returning();

    const makeExam = async (suffix: string) => {
      const [exam] = await cbtDb
        .insert(cbtExams)
        .values({
          kodeUjian: `EXAM_SWAP_${suffix}_${timestamp}`,
          judul: `Paket Swap ${suffix} ${timestamp}`,
          ownerUserId: 1,
          durasiMenit: 60,
          passingGrade: '60.00',
          bankId: bank.id,
        })
        .returning();
      return exam;
    };

    const examA = await makeExam('A');
    const examB = await makeExam('B');

    const now = new Date();
    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [
          { examId: examA.id, label: 'A', durasiMenit: 40, passingGrade: 55 },
          { examId: examB.id, label: 'B' },
        ],
        namaSesi: `Swap ${timestamp}`,
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
        statusSesi: 'BERLANGSUNG',
      },
      1,
    );

    const scheduleId = (created.data as { id: number }).id;

    // Tukar label A <-> B (tanpa mengirim durasi/passing grade -> harus dipertahankan).
    const swapped = await CbtProctorService.syncSchedulePackages(scheduleId, [
      { examId: examA.id, label: 'B' },
      { examId: examB.id, label: 'A' },
    ]);
    expect(swapped.find((pkg) => pkg.examId === examA.id)?.label).toBe('B');
    expect(swapped.find((pkg) => pkg.examId === examB.id)?.label).toBe('A');
    expect(swapped.find((pkg) => pkg.examId === examA.id)?.durasiMenit).toBe(40);
    expect(Number(swapped.find((pkg) => pkg.examId === examA.id)?.passingGrade)).toBe(55);

    // Null eksplisit mengembalikan override ke nilai paket soal.
    const cleared = await CbtProctorService.syncSchedulePackages(scheduleId, [
      { examId: examA.id, label: 'B', durasiMenit: null, passingGrade: null },
      { examId: examB.id, label: 'A' },
    ]);
    expect(cleared.find((pkg) => pkg.examId === examA.id)?.durasiMenit).toBeNull();
    expect(cleared.find((pkg) => pkg.examId === examA.id)?.passingGrade).toBeNull();
  });
});
