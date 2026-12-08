import { describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { CbtProctorGradingController } from '../controllers/cbt-proctor-grading.controller';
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
import type { UserPayload } from '../utils/types';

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

  it('controller getStudentCandidates mengizinkan staff (dosen/admin/super_admin) dan menolak mahasiswa (403)', async () => {
    const timestamp = Date.now() + 2;
    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PRODI_CAND_${timestamp}`,
        nama: `Teknik Mesin Cand ${timestamp}`,
        jenjang: 'D3',
      })
      .returning();

    const nimCand = `NIM2026${String(timestamp).slice(-5)}`;
    await db.insert(mahasiswa).values({
      nim: nimCand,
      nama: `Mhs Kandidat ${timestamp}`,
      email: `cand_${timestamp}@politekniksorowako.ac.id`,
      programStudiId: prodi.id,
      angkatan: '2026',
      status: 'AKTIF',
      jenisKelamin: 'P',
      tanggalLahir: '2006-03-03',
    });

    type CandCtx = Parameters<typeof CbtProctorGradingController.getStudentCandidates>[0];
    const makeCtx = (user: UserPayload | null) => {
      const set = { status: 200 };
      const ctx = {
        query: { q: nimCand },
        set,
        getCurrentUser: async () => user,
      } as unknown as CandCtx;
      return { ctx, set };
    };

    for (const role of ['dosen', 'admin', 'super_admin'] as const) {
      const staffUser: UserPayload = {
        id: 1001,
        email: `${role}_${timestamp}@politekniksorowako.ac.id`,
        nama: `Staff ${role}`,
        role,
        roles: [role],
      };
      const { ctx, set } = makeCtx(staffUser);
      const res = (await CbtProctorGradingController.getStudentCandidates(ctx)) as {
        success?: boolean;
        data?: Array<{ nim: string; nama: string }>;
      };
      expect(set.status).toBe(200);
      expect(res.success).toBe(true);
      expect(res.data?.some((c) => c.nim === nimCand)).toBe(true);
    }

    const mhsUser: UserPayload = {
      id: 1002,
      email: `mhs_deny_${timestamp}@politekniksorowako.ac.id`,
      nama: 'Mahasiswa Biasa',
      role: 'mahasiswa',
      roles: ['mahasiswa'],
    };
    const { ctx: denyCtx, set: denySet } = makeCtx(mhsUser);
    const denyRes = (await CbtProctorGradingController.getStudentCandidates(denyCtx)) as { error?: string };
    expect(denySet.status).toBe(403);
    expect(denyRes.error).toContain('Akses ditolak');
  });

  it('login JALUR 2 (NIM + password) otomatis melakukan auto-enroll mahasiswa KRS kelas kuliah', async () => {
    const timestamp = Date.now() + 3;
    const periodId = `J2_${String(timestamp).slice(-2)}`;

    const [prodi] = await db
      .insert(programStudi)
      .values({
        kode: `PRODI_J2_${timestamp}`,
        nama: `Teknik Mesin J2 ${timestamp}`,
        jenjang: 'D3',
      })
      .returning();

    const [periode] = await db
      .insert(periodeAkademik)
      .values({
        id: periodId,
        nama: `2026/2027 J2 ${periodId}`,
        aktif: false,
      })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({
        kode: `MKJ2_${timestamp}`,
        nama: `Termodinamika J2 ${timestamp}`,
        sksTotal: 2,
        programStudiId: prodi.id,
      })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({
        mataKuliahId: mk.id,
        periodeId: periode.id,
        namaKelas: '1B',
      })
      .returning();

    const [mhsUser] = await db
      .insert(users)
      .values({
        email: `j2_${timestamp}@politekniksorowako.ac.id`,
        password: await Bun.password.hash('Rahasia123!'),
        nama: `Mhs J2 ${timestamp}`,
        role: 'mahasiswa',
      })
      .returning();

    const nimJalur2 = `NIMJ2${String(timestamp).slice(-5)}`;
    const [mhsRow] = await db
      .insert(mahasiswa)
      .values({
        nim: nimJalur2,
        nama: `Mhs J2 ${timestamp}`,
        email: `  ${mhsUser.email.toUpperCase()}  `,
        programStudiId: prodi.id,
        angkatan: '2026',
        status: 'AKTIF',
        jenisKelamin: 'L',
        tanggalLahir: '2006-04-04',
      })
      .returning();

    await db.insert(krs).values({
      mahasiswaId: mhsRow.id,
      kelasKuliahId: kelas.id,
      status: 'DISETUJUI',
    });

    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_J2_${timestamp}`,
        judul: `UTS Termodinamika ${timestamp}`,
        ownerUserId: mhsUser.id,
        durasiMenit: 60,
      })
      .returning();

    const tokenRuang = `J2T${String(timestamp).slice(-3)}`;
    const now = new Date();
    const [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: `Sesi UTS J2 ${timestamp}`,
        tokenRuang,
        kelasKuliahId: kelas.id,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
        statusSesi: 'BERLANGSUNG',
      })
      .returning();

    // Login lewat JALUR 2 menggunakan NIM + password (tanpa simakUserId)
    const loginResult = await CbtExamPortalService.loginParticipant({
      identifier: nimJalur2,
      passwordOrPin: 'Rahasia123!',
      tokenRuang,
    });

    expect(loginResult.participant.mahasiswaId).toBe(mhsRow.id);
    expect(loginResult.sessionToken).toBeDefined();

    const [createdParticipant] = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.scheduleId, schedule.id), eq(cbtParticipants.mahasiswaId, mhsRow.id)))
      .limit(1);
    expect(createdParticipant).toBeDefined();
    expect(createdParticipant?.userId).toBe(mhsUser.id);
  });

  it('mahasiswa yang dikeluarkan dari satu sesi tidak muncul lagi di portal dan tidak bisa auto-enroll', async () => {
    const timestamp = Date.now() + 4;
    const periodId = `E${String(timestamp).slice(-4)}`;

    const [periode] = await db
      .insert(periodeAkademik)
      .values({ id: periodId, nama: `Periode Excl ${periodId}`, aktif: false })
      .returning();

    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `PRD_EX${timestamp}`, nama: `Teknik Excl ${timestamp}`, jenjang: 'D3' })
      .returning();

    const [mk] = await db
      .insert(mataKuliah)
      .values({ kode: `MK_EX${timestamp}`, nama: `MK Excl ${timestamp}`, sksTotal: 3, programStudiId: prodi.id })
      .returning();

    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ namaKelas: `Kelas Excl ${timestamp}`, mataKuliahId: mk.id, periodeId: periode.id })
      .returning();

    const [mhsUser] = await db
      .insert(users)
      .values({
        email: `excl_${timestamp}@politekniksorowako.ac.id`,
        password: await Bun.password.hash('Rahasia123!'),
        nama: `Mhs Excl ${timestamp}`,
        role: 'mahasiswa',
      })
      .returning();

    const nimExcl = `NIMEX${String(timestamp).slice(-5)}`;
    const [mhsRow] = await db
      .insert(mahasiswa)
      .values({
        nim: nimExcl,
        nama: `Mhs Excl ${timestamp}`,
        email: mhsUser.email,
        programStudiId: prodi.id,
        angkatan: '2025',
        status: 'AKTIF',
        jenisKelamin: 'L',
        tanggalLahir: '2005-04-04',
      })
      .returning();

    await db.insert(krs).values({ mahasiswaId: mhsRow.id, kelasKuliahId: kelas.id, status: 'DISETUJUI' });

    const makeSchedule = async (kode: string, token: string) => {
      const [exam] = await cbtDb
        .insert(cbtExams)
        .values({ kodeUjian: `${kode}_${timestamp}`, judul: `Paket ${kode} ${timestamp}`, ownerUserId: mhsUser.id })
        .returning();
      const now = new Date();
      const [schedule] = await cbtDb
        .insert(cbtSchedules)
        .values({
          examId: exam.id,
          namaSesi: `Sesi ${kode} ${timestamp}`,
          tokenRuang: token,
          kelasKuliahId: kelas.id,
          waktuMulai: now,
          waktuSelesai: new Date(now.getTime() + 2 * 3600 * 1000),
          statusSesi: 'BERLANGSUNG',
        })
        .returning();
      await CbtProctorService.addParticipantsBulk(schedule.id, {
        sourceType: 'KELAS_KULIAH',
        kelasKuliahId: kelas.id,
      });
      return schedule;
    };

    const schedA = await makeSchedule('A', `EXA${String(timestamp).slice(-3)}`);
    const schedB = await makeSchedule('B', `EXB${String(timestamp).slice(-3)}`);

    const before = await CbtProctorService.getStudentSessions({ id: mhsUser.id, email: mhsUser.email });
    expect(before.upcoming.some((s) => s.scheduleId === schedA.id)).toBe(true);
    expect(before.upcoming.some((s) => s.scheduleId === schedB.id)).toBe(true);

    // Pengawas mengeluarkan mahasiswa dari sesi B.
    const [partB] = await cbtDb
      .select()
      .from(cbtParticipants)
      .where(and(eq(cbtParticipants.scheduleId, schedB.id), eq(cbtParticipants.mahasiswaId, mhsRow.id)))
      .limit(1);
    expect(partB).toBeDefined();
    await CbtProctorService.removeParticipant(schedB.id, partB.id);

    // Portal tetap menampilkan sesi A, tetapi bukan sesi B (walau kelasnya ada di KRS).
    const after = await CbtProctorService.getStudentSessions({ id: mhsUser.id, email: mhsUser.email });
    expect(after.upcoming.some((s) => s.scheduleId === schedA.id)).toBe(true);
    expect(after.upcoming.some((s) => s.scheduleId === schedB.id)).toBe(false);

    // Login dengan token sesi B ditolak, bukan auto-enroll ulang.
    await expect(
      CbtExamPortalService.loginParticipant({ simakUserId: mhsUser.id, tokenRuang: schedB.tokenRuang }),
    ).rejects.toThrow(/dikeluarkan dari sesi ujian/i);

    // Tambah peserta kembali -> sesi B muncul lagi di portal.
    await CbtProctorService.addParticipant(schedB.id, {
      nomorPeserta: nimExcl,
      namaLengkap: `Mhs Excl ${timestamp}`,
      participantType: 'MAHASISWA',
    });
    const reAdded = await CbtProctorService.getStudentSessions({ id: mhsUser.id, email: mhsUser.email });
    expect(reAdded.upcoming.some((s) => s.scheduleId === schedB.id)).toBe(true);
  });
});
