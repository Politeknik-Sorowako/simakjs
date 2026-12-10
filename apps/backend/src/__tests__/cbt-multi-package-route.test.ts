import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import { cbtExams, cbtParticipants, cbtQuestionBanks, cbtScheduleExams, cbtSchedules } from '../models/cbt-schema';
import { CbtProctorService } from '../services/cbt-proctor.service';
import { cbtDb } from '../utils/cbt-db';
import type { UserPayload } from '../utils/types';
import { clearDatabase, getAuthToken } from './test-helper';

/**
 * Kontrak route simpan sesi CBT: `packages` WAJIB lolos validasi Elysia.
 * Regresi yang pernah terjadi: field `packages` dibuang karena tidak terdaftar
 * di `cbtCreateScheduleSchema` / `cbtUpdateScheduleSchema`, sehingga penambahan
 * paket soal tidak pernah tersimpan (atau gagal pada sesi multi-paket).
 */
describe('CBT Multi-Package Route Contract', () => {
  let adminToken: string;

  beforeEach(async () => {
    await clearDatabase();
    adminToken = await getAuthToken('admin-cbt-multi-route@test.com', 'admin');
  });

  const makeExam = async (suffix: string) => {
    const timestamp = Date.now();
    const [bank] = await cbtDb
      .insert(cbtQuestionBanks)
      .values({ kode: `BANK_RT_${suffix}_${timestamp}`, judul: `Bank RT ${suffix}`, ownerUserId: 1 })
      .returning();
    const [exam] = await cbtDb
      .insert(cbtExams)
      .values({
        kodeUjian: `EXAM_RT_${suffix}_${timestamp}`,
        judul: `Paket RT ${suffix} ${timestamp}`,
        ownerUserId: 1,
        durasiMenit: 45,
        passingGrade: '60.00',
        bankId: bank.id,
      })
      .returning();
    return exam;
  };

  it('membuat sesi baru dengan dua paket soal lewat POST /cbt/schedules', async () => {
    const examA = await makeExam('A');
    const examB = await makeExam('B');
    const now = new Date();

    const res = await app.handle(
      new Request('http://localhost/cbt/schedules', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: examA.id,
          namaSesi: 'Sesi Multi Route',
          waktuMulai: now.toISOString(),
          waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
          statusSesi: 'TERJADWAL',
          packages: [
            { examId: examA.id, label: 'A' },
            { examId: examB.id, label: 'B', durasiMenit: 30 },
          ],
        }),
      }),
    );

    expect(res.ok).toBe(true);
    const body = (await res.json()) as { data?: { id: number }; packages?: Array<{ examId: number }> };
    const scheduleId = body.data?.id;
    expect(scheduleId).toBeDefined();
    expect(body.packages?.length).toBe(2);

    const rows = await cbtDb
      .select()
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, scheduleId as number));
    expect(rows.length).toBe(2);
    expect(rows.find((row) => row.examId === examB.id)?.durasiMenit).toBe(30);
  });

  it('menambahkan paket soal ke sesi yang sudah ada lewat PUT /cbt/schedules/:id', async () => {
    const examA = await makeExam('C');
    const examB = await makeExam('D');
    const now = new Date();

    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [{ examId: examA.id, label: 'A' }],
        namaSesi: 'Sesi Route Edit',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
        statusSesi: 'TERJADWAL',
      },
      1,
      undefined,
    );
    const scheduleId = (created.data as { id: number }).id;

    const res = await app.handle(
      new Request(`http://localhost/cbt/schedules/${scheduleId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packages: [
            { examId: examA.id, label: 'A' },
            { examId: examB.id, label: 'B' },
          ],
        }),
      }),
    );

    expect(res.ok).toBe(true);
    const body = (await res.json()) as { packages?: Array<{ examId: number }> };
    expect(body.packages?.length).toBe(2);

    const rows = await cbtDb.select().from(cbtScheduleExams).where(eq(cbtScheduleExams.scheduleId, scheduleId));
    expect(rows.length).toBe(2);
  });

  it('tetap kompatibel untuk PUT tanpa packages (klien lama)', async () => {
    const examA = await makeExam('E');
    const now = new Date();

    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [{ examId: examA.id, label: 'A' }],
        namaSesi: 'Sesi Legacy Update',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
        statusSesi: 'TERJADWAL',
      },
      1,
      undefined,
    );
    const scheduleId = (created.data as { id: number }).id;

    const res = await app.handle(
      new Request(`http://localhost/cbt/schedules/${scheduleId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ namaSesi: 'Sesi Legacy Update Baru' }),
      }),
    );

    expect(res.ok).toBe(true);
    const rows = await cbtDb.select().from(cbtScheduleExams).where(eq(cbtScheduleExams.scheduleId, scheduleId));
    expect(rows.length).toBe(1);
    expect(rows[0].examId).toBe(examA.id);
  });

  it('sesi susulan mewarisi paket induk walau paket dimiliki dosen lain', async () => {
    const examA = await makeExam('F');
    const examB = await makeExam('G');
    const now = new Date();

    // Sesi induk milik dosen (createdBy) tetapi paket soal dibuat admin (owner lain).
    const dosenUserId = 987654;
    const [parent] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: examA.id,
        namaSesi: 'Sesi Induk Inherited',
        tokenRuang: `INH${String(Date.now()).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        statusSesi: 'SELESAI',
        createdBy: dosenUserId,
      })
      .returning();

    await cbtDb.insert(cbtScheduleExams).values([
      { scheduleId: parent.id, examId: examA.id, label: 'A', urutan: 0 },
      { scheduleId: parent.id, examId: examB.id, label: 'B', urutan: 1 },
    ]);

    const fakeUser: UserPayload = {
      id: dosenUserId,
      email: 'dosen-inherited@test.com',
      nama: 'Dosen Inherited',
      role: 'dosen',
      roles: ['dosen'],
    };

    const result = await CbtProctorService.createFollowUpSchedule(
      parent.id,
      {
        namaSesi: 'Susulan Inherited',
        waktuMulai: new Date(now.getTime() + 86400000).toISOString(),
        waktuSelesai: new Date(now.getTime() + 90000000).toISOString(),
        participantFilter: 'ALL_PARTICIPANTS',
      },
      fakeUser,
    );

    const newScheduleId = (result.data as { id: number }).id;
    const rows = await cbtDb.select().from(cbtScheduleExams).where(eq(cbtScheduleExams.scheduleId, newScheduleId));
    expect(rows.length).toBe(2);
    expect(rows.map((row) => row.examId).sort()).toEqual([examA.id, examB.id].sort());
  });

  it('sesi remedial/susulan dapat memilih paket soal sendiri (bukan hanya mewarisi induk)', async () => {
    const examA = await makeExam('P');
    const examB = await makeExam('Q');
    const now = new Date();

    const dosenUserId = 987655;
    const [parent] = await cbtDb
      .insert(cbtSchedules)
      .values({
        examId: examA.id,
        namaSesi: 'Sesi Induk Pilih Paket',
        tokenRuang: `PKT${String(Date.now()).slice(-4)}`,
        waktuMulai: now,
        waktuSelesai: new Date(now.getTime() + 3600 * 1000),
        statusSesi: 'SELESAI',
        nilaiMax: '70.00',
        createdBy: dosenUserId,
      })
      .returning();

    await cbtDb.insert(cbtScheduleExams).values([
      { scheduleId: parent.id, examId: examA.id, label: 'A', urutan: 0 },
      { scheduleId: parent.id, examId: examB.id, label: 'B', urutan: 1 },
    ]);

    // Peserta sesi induk memakai paket A.
    const [participant] = await cbtDb
      .insert(cbtParticipants)
      .values({
        scheduleId: parent.id,
        nomorPeserta: 'MHS-PAKET-1',
        namaLengkap: 'Peserta Paket',
        participantType: 'MAHASISWA',
        examId: examA.id,
      })
      .returning();
    expect(participant.examId).toBe(examA.id);

    const fakeUser: UserPayload = {
      id: dosenUserId,
      email: 'dosen-paket@test.com',
      nama: 'Dosen Paket',
      role: 'dosen',
      roles: ['dosen'],
    };

    const result = await CbtProctorService.createFollowUpSchedule(
      parent.id,
      {
        namaSesi: 'Remedial Paket B',
        sessionType: 'REMEDIAL',
        waktuMulai: new Date(now.getTime() + 86400000).toISOString(),
        participantFilter: 'ALL_PARTICIPANTS',
        packages: [{ examId: examB.id, label: 'B' }],
      },
      fakeUser,
    );

    const newScheduleId = (result.data as { id: number }).id;
    const [newSchedule] = await cbtDb.select().from(cbtSchedules).where(eq(cbtSchedules.id, newScheduleId));
    expect(newSchedule.examId).toBe(examB.id);
    // nilai_max sesi induk ikut diwarisi.
    expect(Number.parseFloat(newSchedule.nilaiMax || '0')).toBe(70);

    const packageRows = await cbtDb
      .select()
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, newScheduleId));
    expect(packageRows.length).toBe(1);
    expect(packageRows[0].examId).toBe(examB.id);

    // Peserta yang semula di paket A tidak membawa paket yang tak ada di sesi baru.
    const copied = await cbtDb.select().from(cbtParticipants).where(eq(cbtParticipants.scheduleId, newScheduleId));
    expect(copied.length).toBe(1);
    expect(copied[0].examId).toBeNull();
  });

  it('menolak label paket duplikat dengan pesan yang jelas', async () => {
    const examA = await makeExam('H');
    const examB = await makeExam('I');
    const now = new Date();

    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [{ examId: examA.id, label: 'A' }],
        namaSesi: 'Sesi Label Duplikat',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
        statusSesi: 'TERJADWAL',
      },
      1,
      undefined,
    );
    const scheduleId = (created.data as { id: number }).id;

    await expect(
      CbtProctorService.syncSchedulePackages(scheduleId, [
        { examId: examA.id, label: 'X' },
        { examId: examB.id, label: 'X' },
      ]),
    ).rejects.toThrow(/dipakai lebih dari satu kali/i);

    // Tidak ada baris paket yang ditulis saat validasi gagal.
    const rows = await cbtDb.select().from(cbtScheduleExams).where(eq(cbtScheduleExams.scheduleId, scheduleId));
    expect(rows.length).toBe(1);
    expect(rows[0].label).toBe('A');
  });

  it('tetap menghitung peserta lama tanpa exam_id pada paket utama', async () => {
    const examA = await makeExam('J');
    const now = new Date();

    const created = await CbtProctorService.createSchedule(
      {
        examId: examA.id,
        packages: [{ examId: examA.id, label: 'A' }],
        namaSesi: 'Sesi Peserta Legacy',
        waktuMulai: now.toISOString(),
        waktuSelesai: new Date(now.getTime() + 3600 * 1000).toISOString(),
        statusSesi: 'BERLANGSUNG',
      },
      1,
      undefined,
    );
    const scheduleId = (created.data as { id: number }).id;

    await cbtDb.insert(cbtParticipants).values({
      scheduleId,
      participantType: 'EXTERNAL',
      nomorPeserta: `LEGACY${String(Date.now()).slice(-5)}`,
      namaLengkap: 'Peserta Legacy',
    });

    const packages = await CbtProctorService.getSchedulePackages(scheduleId);
    expect(packages[0].examId).toBe(examA.id);
  });
});
