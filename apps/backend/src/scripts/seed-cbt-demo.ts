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
import { users } from '../models/schema';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';

export async function seedCbtDemo() {
  console.log('[SEED CBT] Memulai inisialisasi data demo CBT...');

  // 1. Ambil atau pastikan admin user ada
  const [adminUser] = await db.select().from(users).where(eq(users.email, 'admin@simak.id')).limit(1);
  const adminId = adminUser?.id || 1;
  const adminNama = adminUser?.nama || 'Admin SIMAK';

  // 2. Buat Bank Soal Demo
  let [bank] = await cbtDb.select().from(cbtQuestionBanks).where(eq(cbtQuestionBanks.kode, 'BANK-CBT-DEMO')).limit(1);

  if (!bank) {
    [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({
        kode: 'BANK-CBT-DEMO',
        judul: 'Bank Soal Simulasi CBT Politeknik Sorowako',
        deskripsi: 'Bank soal uji coba dan demo portal CBT Politeknik Sorowako',
        contextType: 'AKADEMIK',
        visibilityScope: 'INSTITUTIONAL',
        status: 'TERVERIFIKASI',
        ownerUserId: adminId,
        ownerNamaSnapshot: adminNama,
      })
      .returning();
    console.log('[SEED CBT] Bank soal dibuat:', bank.kode);
  }

  // 3. Buat Soal Demo jika belum ada
  const existingQuestions = await cbtDb.select().from(cbtQuestions).where(eq(cbtQuestions.bankId, bank.id));

  let q1Id = existingQuestions[0]?.id;
  let q2Id = existingQuestions[1]?.id;
  let q3Id = existingQuestions[2]?.id;

  if (existingQuestions.length === 0) {
    // Soal 1 (Single Choice)
    const [q1] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        tingkatKesulitan: 'SEDANG',
        bobotDefault: '2.50',
        pertanyaanMarkdown: 'Perhatikan diagram berikut. Satuan SI untuk daya listrik adalah:',
        pedomanPenskoranMarkdown: 'Daya listrik P = V x I dinyatakan dalam Watt.',
        createdBy: adminId,
      })
      .returning();
    q1Id = q1.id;

    await cbtDb.insert(cbtQuestionOptions).values([
      { questionId: q1.id, label: 'A', teksMarkdown: 'Watt', isCorrect: true, scoreWeight: '1.00', urutan: 1 },
      { questionId: q1.id, label: 'B', teksMarkdown: 'Joule', isCorrect: false, scoreWeight: '0.00', urutan: 2 },
      { questionId: q1.id, label: 'C', teksMarkdown: 'Volt', isCorrect: false, scoreWeight: '0.00', urutan: 3 },
      { questionId: q1.id, label: 'D', teksMarkdown: 'Ampere', isCorrect: false, scoreWeight: '0.00', urutan: 4 },
    ]);

    // Soal 2 (Single Choice)
    const [q2] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'SINGLE_CHOICE',
        tingkatKesulitan: 'MUDAH',
        bobotDefault: '2.50',
        pertanyaanMarkdown: 'Protokol standar untuk transfer data terenkripsi pada World Wide Web adalah:',
        pedomanPenskoranMarkdown: 'HTTPS (Hypertext Transfer Protocol Secure) menggunakan TLS/SSL untuk enkripsi.',
        createdBy: adminId,
      })
      .returning();
    q2Id = q2.id;

    await cbtDb.insert(cbtQuestionOptions).values([
      { questionId: q2.id, label: 'A', teksMarkdown: 'HTTPS', isCorrect: true, scoreWeight: '1.00', urutan: 1 },
      { questionId: q2.id, label: 'B', teksMarkdown: 'HTTP', isCorrect: false, scoreWeight: '0.00', urutan: 2 },
      { questionId: q2.id, label: 'C', teksMarkdown: 'FTP', isCorrect: false, scoreWeight: '0.00', urutan: 3 },
      { questionId: q2.id, label: 'D', teksMarkdown: 'Telnet', isCorrect: false, scoreWeight: '0.00', urutan: 4 },
    ]);

    // Soal 3 (Essay)
    const [q3] = await cbtDb
      .insert(cbtQuestions)
      .values({
        bankId: bank.id,
        tipeSoal: 'ESSAY',
        tingkatKesulitan: 'SEDANG',
        bobotDefault: '5.00',
        pertanyaanMarkdown:
          'Jelaskan perbedaan mendasar antara memori RAM dan ROM pada sistem komputer serta berikan contoh penggunaannya!',
        pedomanPenskoranMarkdown:
          'Ketepatan definisi RAM & ROM (40%), contoh penggunaan yang tepat (30%), kejelasan bahasa (30%).',
        createdBy: adminId,
      })
      .returning();
    q3Id = q3.id;

    console.log('[SEED CBT] 3 butir soal demo berhasil dibuat.');
  }

  // 4. Buat Ujian Demo
  let [exam] = await cbtDb.select().from(cbtExams).where(eq(cbtExams.kodeUjian, 'SIM-CBT-DEMO')).limit(1);

  if (!exam) {
    [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: 'SIM-CBT-DEMO',
        judul: 'Ujian Simulasi CBT - Politeknik Sorowako',
        deskripsi: 'Sesi simulasi dan uji coba portal ujian online terintegrasi SIMAK Politeknik Sorowako.',
        contextType: 'AKADEMIK',
        visibilityScope: 'INSTITUTIONAL',
        ownerUserId: adminId,
        ownerNamaSnapshot: adminNama,
        bankId: bank.id,
        selectionMode: 'FIXED',
        durasiMenit: 60,
        passingGrade: '60.00',
        shuffleQuestions: true,
        shuffleOptions: true,
        navigationMode: 'FREE',
        requireFullscreen: true,
        requireSeb: false,
        resultVisibility: 'IMMEDIATE',
        showExplanation: true,
      })
      .returning();

    // Petakan soal ke ujian
    const questionIds = [q1Id, q2Id, q3Id].filter(Boolean) as number[];
    for (let i = 0; i < questionIds.length; i++) {
      await cbtDb.insert(cbtExamQuestions).values({
        examId: exam.id,
        questionId: questionIds[i],
        urutan: i + 1,
        bobot: i === 2 ? '5.00' : '2.50',
      });
    }
    console.log('[SEED CBT] Ujian demo dibuat:', exam.kodeUjian);
  }

  // 5. Buat Jadwal Ujian dengan Token Ruang 123456
  const now = new Date();
  let [schedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.tokenRuang, '123456')).limit(1);

  if (!schedule) {
    [schedule] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: exam.id,
        namaSesi: 'Sesi Uji Coba CBT Mandiri',
        ruangan: 'Lab CBT 101',
        tokenRuang: '123456',
        waktuMulai: new Date(now.getTime() - 3600 * 1000), // 1 jam lalu
        waktuSelesai: new Date(now.getTime() + 7 * 24 * 3600 * 1000), // aktif 7 hari ke depan
        statusSesi: 'BERLANGSUNG',
        createdBy: adminId,
      })
      .returning();
    console.log('[SEED CBT] Jadwal sesi ujian dibuat dengan token ruang:', schedule.tokenRuang);
  } else {
    // Pastikan status sesi tetap BERLANGSUNG dan waktu selesai masih di masa depan
    await cbtDb
      .update(cbtSchedules)
      .set({
        statusSesi: 'BERLANGSUNG',
        waktuSelesai: new Date(now.getTime() + 7 * 24 * 3600 * 1000),
      })
      .where(eq(cbtSchedules.id, schedule.id));
  }

  // 6. Daftarkan Peserta:
  // Peserta A: Akun SIMAK (admin@simak.id)
  const [existingAdminPart] = await cbtDb
    .select()
    .from(cbtParticipants)
    .where(eq(cbtParticipants.scheduleId, schedule.id))
    .limit(1);

  if (!existingAdminPart) {
    // 1. Peserta Akun SIMAK (Admin / Dosen / Mahasiswa)
    await cbtDb.insert(cbtParticipants).values({
      scheduleId: schedule.id,
      participantType: 'MAHASISWA',
      nomorPeserta: '2101001',
      userId: adminId,
      namaLengkap: adminNama,
      email: adminUser?.email || 'admin@simak.id',
      instansiAtauProdi: 'Teknik Otomasi & Mekatronika',
      isAttendanceEligible: true,
      isFinanceEligible: true,
      extraTimeMinutes: 0,
    });

    // 2. Peserta Tamu / Seleksi PMB
    const pinHash = await Bun.password.hash('PIN123');
    await cbtDb.insert(cbtParticipants).values({
      scheduleId: schedule.id,
      participantType: 'PMB',
      nomorPeserta: 'REG-2026-001',
      namaLengkap: 'Calon Mahasiswa Baru (Demo)',
      email: 'pmb.demo@example.com',
      instansiAtauProdi: 'SMA Negeri 1 Sorowako',
      accessPinHash: pinHash,
      accessPinEncrypted: 'PIN123',
      isAttendanceEligible: true,
      isFinanceEligible: true,
      extraTimeMinutes: 0,
    });

    console.log('[SEED CBT] Peserta demo (Akun SIMAK + Tamu PMB) berhasil didaftarkan ke sesi ujian.');
  }

  console.log('[SEED CBT] Inisialisasi data demo CBT selesai.');
}

if (import.meta.main) {
  await seedCbtDemo();
  process.exit(0);
}
