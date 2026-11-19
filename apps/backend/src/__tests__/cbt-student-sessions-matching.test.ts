import { describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import {
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionBanks,
  cbtQuestions,
  cbtSchedules,
} from '../models/cbt-schema';
import { kelasKuliah, krs, mahasiswa, mataKuliah, periodeAkademik, programStudi, users } from '../models/schema';
import { CbtExamPortalService } from '../services/cbt-portal.service';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';

describe('CBT Student Sessions Matching & Participant Resolution', () => {
  it('harus memproses bulk paste dengan NIM2024... tanpa terbuang sebagai header dan menyelesaikan mahasiswaId & userId', async () => {
    const timestamp = Date.now();

    // 1. Setup Mahasiswa & User SIMAK
    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PRODI_${timestamp}`,
        nama: `Teknik Mesin ${timestamp}`,
        jenjang: 'D3',
      })
      .returning();

    const [testUser] = await db
      .insert(users)
      .values({
        email: `mhs_${timestamp}@politekniksorowako.ac.id`,
        password: await Bun.password.hash('Rahasia123!'),
        nama: `Mahasiswa ${timestamp}`,
        role: 'mahasiswa',
      })
      .returning();

    const nimMhs = `NIM2024${String(timestamp).slice(-5)}`;
    const [testMhs] = await db
      .insert(mahasiswa)
      .values({
        nim: nimMhs,
        nama: `Mahasiswa ${timestamp}`,
        email: testUser.email,
        programStudiId: prodi.id,
        angkatan: '2024',
        status: 'AKTIF',
        jenisKelamin: 'L',
        tanggalLahir: '2005-01-01',
      })
      .returning();

    // 2. Setup CBT Exam & Schedule
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: `BANK_${timestamp}`,
        judul: `Bank Soal ${timestamp}`,
        ownerUserId: testUser.id,
      })
      .returning();

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_${timestamp}`,
        judul: `Ujian Semester ${timestamp}`,
        ownerUserId: testUser.id,
        durasiMenit: 60,
      })
      .returning();

    const tokenRuang = `TOK${String(timestamp).slice(-3)}`;
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi Ujian ${timestamp}`,
        tokenRuang,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'TERJADWAL',
      })
      .returning();

    // 3. Test Bulk Paste RAW_TEXT dengan header CSV dan baris NIM2024...
    const rawPaste = `NIM, Nama, Email
${nimMhs.toLowerCase()}
NIM9999999, Peserta Eksternal`;

    const bulkRes = await CbtProctorService.addParticipantsBulk(schedule.id, {
      sourceType: 'RAW_TEXT',
      rawText: rawPaste,
    });

    expect(bulkRes.data.addedCount).toBe(2);

    // Verifikasi peserta mahasiswa tersimpan dengan NIM kanonik uppercase, mahasiswaId, dan userId
    const [partMhs] = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(eq(cbtParticipants.scheduleId, schedule.id))
      .limit(1);

    expect(partMhs.nomorPeserta).toBe(nimMhs.toUpperCase());
    expect(partMhs.mahasiswaId).toBe(testMhs.id);
    expect(partMhs.userId).toBe(testUser.id);
    expect(partMhs.email).toBe(testUser.email);

    // 4. Test Deduplikasi saat paste ulang
    const bulkDupRes = await CbtProctorService.addParticipantsBulk(schedule.id, {
      sourceType: 'RAW_TEXT',
      rawText: `${nimMhs}`,
    });
    expect(bulkDupRes.data.addedCount).toBe(0);
    expect(bulkDupRes.data.skippedCount).toBe(1);

    // 5. Test Single Add Participant dengan casing berbeda -> ditolak karena duplikat
    expect(async () => {
      await CbtProctorService.addParticipant(schedule.id, {
        nomorPeserta: nimMhs.toLowerCase(),
        namaLengkap: 'Beda Nama',
        participantType: 'MAHASISWA',
      });
    }).toThrow(/sudah terdaftar/);

    // 6. Test getStudentSessions untuk Mahasiswa yang terdaftar
    const studentSessions1 = await CbtProctorService.getStudentSessions({
      id: testUser.id,
      email: testUser.email,
    });

    expect(studentSessions1.upcoming.length).toBe(1);
    const sessionItem = studentSessions1.upcoming[0];
    expect(sessionItem.scheduleId).toBe(schedule.id);
    expect(sessionItem.statusSesi).toBe('TERJADWAL');
    // Karena sesi masih TERJADWAL, canEnterExam harus false (sesuai aturan izin pengawas)
    expect(sessionItem.canEnterExam).toBe(false);

    // 7. Login ke portal saat TERJADWAL harus ditolak
    expect(async () => {
      await CbtExamPortalService.loginParticipant({
        simakUserId: testUser.id,
        tokenRuang,
      });
    }).toThrow(/belum dibuka oleh pengawas/);

    // 8. Buka sesi ujian oleh pengawas ('BERLANGSUNG')
    await cbtDb.update(cbtSchedules).set({ statusSesi: 'BERLANGSUNG' }).where(eq(cbtSchedules.id, schedule.id));

    // Cek kembali getStudentSessions -> canEnterExam sekarang true!
    const studentSessions2 = await CbtProctorService.getStudentSessions({
      id: testUser.id,
      email: testUser.email,
    });
    expect(studentSessions2.upcoming[0].canEnterExam).toBe(true);

    // Login ke portal sekarang berhasil!
    const loginRes = await CbtExamPortalService.loginParticipant({
      simakUserId: testUser.id,
      tokenRuang,
    });
    expect(loginRes.participant.id).toBe(partMhs.id);
    expect(loginRes.sessionToken).toBeDefined();
  });

  it('harus mendukung auto-enroll dari KRS kelas kuliah dan search kandidat mahasiswa', async () => {
    const timestamp = Date.now();
    const periodId = String(timestamp).slice(-5);

    // Setup periode & prodi
    const [periode] = await db
      .insert(periodeAkademik)
      .values({
        id: periodId,
        nama: `2026/2027 Ganjil ${periodId}`,
        aktif: false,
      })
      .returning();

    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PRD_${timestamp}`,
        nama: `Teknik Listrik ${timestamp}`,
        jenjang: 'D3',
      })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MK_${timestamp}`,
        nama: `Rangkaian Listrik ${timestamp}`,
        sksTotal: 3,
        programStudiId: prodi.id,
      })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({
        namaKelas: `Kelas A ${timestamp}`,
        mataKuliahId: mk.id,
        periodeId: periode.id,
      })
      .returning();

    // Setup user & mahasiswa
    const [mhsUser] = await db
      .insert(users)
      .values({
        email: `krs_${timestamp}@politekniksorowako.ac.id`,
        password: await Bun.password.hash('Rahasia123!'),
        nama: `Mhs KRS ${timestamp}`,
        role: 'mahasiswa',
      })
      .returning();

    const nimKrs = `NIM2025${String(timestamp).slice(-5)}`;
    const [mhsRow] = await db
      .insert(mahasiswa)
      .values({
        nim: nimKrs,
        nama: `Mhs KRS ${timestamp}`,
        email: mhsUser.email,
        programStudiId: prodi.id,
        angkatan: '2025',
        status: 'AKTIF',
        jenisKelamin: 'L',
        tanggalLahir: '2005-02-02',
      })
      .returning();

    // Mahasiswa mengambil kelas kuliah di KRS
    await db.insert(krs).values({
      mahasiswaId: mhsRow.id,
      kelasKuliahId: kelas.id,
      status: 'DISETUJUI',
    });

    // Buat CBT Exam & Schedule yang terikat pada kelasKuliahId
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_KRS_${timestamp}`,
        judul: `UTS Rangkaian Listrik ${timestamp}`,
        ownerUserId: mhsUser.id,
        durasiMenit: 90,
      })
      .returning();

    const tokenRuang = `KRS${String(timestamp).slice(-3)}`;
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi UTS Kelas ${timestamp}`,
        tokenRuang,
        kelasKuliahId: kelas.id,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    // Belum ada baris di cbtParticipants, tapi getStudentSessions melihat jadwal kelas KRS
    const sessions = await CbtProctorService.getStudentSessions({
      id: mhsUser.id,
      email: mhsUser.email,
    });
    expect(sessions.upcoming.some((s) => s.scheduleId === schedule.id)).toBe(true);

    // Login via simakUserId otomatis auto-enroll ke cbtParticipants
    const loginResult = await CbtExamPortalService.loginParticipant({
      simakUserId: mhsUser.id,
      tokenRuang,
    });
    expect(loginResult.participant.mahasiswaId).toBe(mhsRow.id);
    expect(loginResult.sessionToken).toBeDefined();

    // Test searchStudentCandidates
    const searchResults = await CbtProctorService.searchStudentCandidates(nimKrs);
    expect(searchResults.length).toBeGreaterThan(0);
    expect(searchResults[0].nim).toBe(nimKrs);
    expect(searchResults[0].nama).toBe(`Mhs KRS ${timestamp}`);
  });
});
