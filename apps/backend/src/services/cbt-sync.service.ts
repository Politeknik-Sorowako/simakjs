import { and, desc, eq, inArray } from 'drizzle-orm';
import { cbtAttempts, cbtExams, cbtParticipants, cbtSchedules } from '../models/cbt-schema';
import {
  applications,
  kelasKuliah,
  komponenNilai,
  krs,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  nilaiSubKomponenMahasiswa,
  periodeAkademik,
  programStudi,
  selectionComponents,
  selectionScores,
  subKomponenNilai,
} from '../models/schema';
import { cbtDb } from '../utils/cbt-db';
import { db } from '../utils/db';

export interface CbtSyncResult {
  scheduleId: number;
  contextType: string;
  totalParticipants: number;
  syncedCount: number;
  skippedCount: number;
  targetDetails: {
    targetType: string;
    komponenNama?: string;
    subKomponenNama?: string;
    kelasNama?: string;
  };
  logs: string[];
}

export interface AcademicSyncTargetClass {
  id: number;
  kelasId: number;
  nama: string;
  namaKelas: string;
  kodeMk: string;
  namaMk: string;
  semester: string;
  tahunAjaran: string;
  prodiNama: string;
  components: Array<{
    id: number;
    nama: string;
    bobot: number;
    subComponents: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
    subKomponenList: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
  }>;
  komponenList: Array<{
    id: number;
    nama: string;
    bobot: number;
    subComponents: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
    subKomponenList: Array<{
      id: number;
      nama: string;
      bobot: number;
    }>;
  }>;
}

export class CbtSyncService {
  /**
   * Mengambil daftar target akademik (Kelas Kuliah, Komponen Nilai, & Sub-Komponen Nilai)
   */
  static async getAcademicSyncTargets(): Promise<AcademicSyncTargetClass[]> {
    // Ambil kelas kuliah 100 teratas dengan join mata kuliah, periode, dan prodi
    const kelasRows = await db
      .select({
        kelasId: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        tahunAjaran: periodeAkademik.nama,
        prodiNama: programStudi.nama,
      })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
      .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
      .orderBy(desc(kelasKuliah.id))
      .limit(100);

    if (kelasRows.length === 0) return [];

    const kelasIds = kelasRows.map((k) => k.kelasId);

    // Ambil semua komponen nilai untuk kelas-kelas ini
    const compRows = await db.select().from(komponenNilai).where(inArray(komponenNilai.kelasKuliahId, kelasIds));

    const compIds = compRows.map((c) => c.id);

    // Ambil semua sub-komponen nilai
    const subRows =
      compIds.length > 0
        ? await db.select().from(subKomponenNilai).where(inArray(subKomponenNilai.komponenNilaiId, compIds))
        : [];

    const subsByComp = new Map<number, Array<{ id: number; nama: string; bobot: number }>>();
    for (const s of subRows) {
      const list = subsByComp.get(s.komponenNilaiId) ?? [];
      list.push({ id: s.id, nama: s.nama, bobot: s.bobot });
      subsByComp.set(s.komponenNilaiId, list);
    }

    const compsByKelas = new Map<
      number,
      Array<{
        id: number;
        nama: string;
        bobot: number;
        subKomponenList: Array<{ id: number; nama: string; bobot: number }>;
      }>
    >();

    for (const c of compRows) {
      const list = compsByKelas.get(c.kelasKuliahId) ?? [];
      list.push({
        id: c.id,
        nama: c.nama,
        bobot: c.bobot,
        subKomponenList: subsByComp.get(c.id) ?? [],
      });
      compsByKelas.set(c.kelasKuliahId, list);
    }

    return kelasRows.map((k) => {
      const compList = compsByKelas.get(k.kelasId) ?? [];
      const formattedComps = compList.map((c) => ({
        id: c.id,
        nama: c.nama,
        bobot: c.bobot,
        subComponents: c.subKomponenList.map((s) => ({
          id: s.id,
          nama: s.nama,
          bobot: s.bobot,
        })),
        subKomponenList: c.subKomponenList,
      }));

      return {
        id: k.kelasId,
        kelasId: k.kelasId,
        nama: k.namaKelas,
        namaKelas: k.namaKelas,
        kodeMk: k.kodeMk,
        namaMk: k.namaMk,
        semester: k.tahunAjaran,
        tahunAjaran: k.tahunAjaran,
        prodiNama: k.prodiNama || 'Politeknik Sorowako',
        components: formattedComps,
        komponenList: formattedComps,
      };
    });
  }

  /**
   * Menyinkronkan nilai ujian CBT ke database Core SIMAK (KHS Mahasiswa atau PMB)
   */
  static async syncScoresToCore(params: {
    scheduleId: number;
    currentUserId: number;
    targetType?: 'AKADEMIK' | 'PMB' | 'AUTO';
    kelasKuliahId?: number;
    komponenNilaiId?: number;
    subKomponenNilaiId?: number;
    selectionComponentId?: number;
    createNewComponent?: boolean;
    newComponentName?: string;
    createNewSubComponent?: boolean;
    newSubComponentName?: string;
  }): Promise<CbtSyncResult> {
    const {
      scheduleId,
      currentUserId,
      targetType,
      kelasKuliahId,
      komponenNilaiId,
      subKomponenNilaiId,
      selectionComponentId,
      createNewComponent,
      newComponentName,
      createNewSubComponent,
      newSubComponentName,
    } = params;

    // Ambil info jadwal dan paket ujian dari cbtDb
    const [scheduleRow] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!scheduleRow) {
      throw new Error('Jadwal ujian tidak ditemukan.');
    }

    const { schedule, exam } = scheduleRow;
    const effectiveContext = targetType && targetType !== 'AUTO' ? targetType : exam.contextType;

    // Ambil peserta dan hasil attempt ujian yang sudah selesai (SUBMITTED / GRADED)
    const participantsWithAttempts = await cbtDb
      .select({
        participant: cbtParticipants,
        attempt: cbtAttempts,
      })
      .from(cbtParticipants)
      .innerJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
      .where(and(eq(cbtParticipants.scheduleId, scheduleId), inArray(cbtAttempts.status, ['SUBMITTED', 'GRADED'])));

    if (participantsWithAttempts.length === 0) {
      throw new Error('Belum ada nilai peserta yang selesai untuk disinkronkan.');
    }

    const logs: string[] = [];
    let syncedCount = 0;
    let skippedCount = 0;

    // SKENARIO 1: Konteks AKADEMIK (Sinkronisasi ke Komponen / Sub-Komponen Nilai KHS)
    if (effectiveContext === 'AKADEMIK') {
      const targetKelasId = kelasKuliahId || schedule.kelasKuliahId;
      if (!targetKelasId) {
        throw new Error('Kelas mata kuliah belum dipilih untuk jadwal atau sinkronisasi nilai ini.');
      }

      let targetKomponenId = komponenNilaiId || schedule.komponenNilaiId;

      // OPSI: Buat komponen nilai baru otomatis dengan bobot 0%
      if (createNewComponent) {
        const compName = newComponentName?.trim() || `Ujian CBT: ${exam.judul}`;
        const [newComp] = await db
          .insert(komponenNilai)
          .values({
            kelasKuliahId: targetKelasId,
            nama: compName,
            bobot: 0,
          })
          .returning();

        targetKomponenId = newComp.id;
        logs.push(`Komponen nilai baru dibuat: "${compName}" (Bobot 0%) pada kelas ID ${targetKelasId}.`);

        await cbtDb
          .update(cbtSchedules)
          .set({ kelasKuliahId: targetKelasId, komponenNilaiId: targetKomponenId })
          .where(eq(cbtSchedules.id, scheduleId));
      }

      if (!targetKomponenId) {
        throw new Error(
          'Target Komponen Nilai belum ditentukan. Pilih komponen nilai atau buat komponen baru (bobot 0%).',
        );
      }

      // Validasi komponen nilai dan kelas kuliah terkait di SIMAK DB
      const [compRecord] = await db
        .select({
          komponen: komponenNilai,
          kelas: kelasKuliah,
        })
        .from(komponenNilai)
        .innerJoin(kelasKuliah, eq(komponenNilai.kelasKuliahId, kelasKuliah.id))
        .where(eq(komponenNilai.id, targetKomponenId))
        .limit(1);

      if (!compRecord) {
        throw new Error(`Komponen nilai ID ${targetKomponenId} tidak ditemukan di sistem SIMAK.`);
      }

      let targetSubKomponenId = subKomponenNilaiId || schedule.subKomponenNilaiId;

      // OPSI: Buat sub-komponen nilai baru otomatis di bawah komponen induk dengan bobot 0%
      if (createNewSubComponent) {
        const subName = newSubComponentName?.trim() || `Sesi CBT: ${schedule.namaSesi}`;
        const [newSub] = await db
          .insert(subKomponenNilai)
          .values({
            komponenNilaiId: targetKomponenId,
            nama: subName,
            bobot: 0,
            urutan: 1,
          })
          .returning();

        targetSubKomponenId = newSub.id;
        logs.push(`Sub-komponen baru dibuat: "${subName}" (Bobot 0%) di bawah komponen "${compRecord.komponen.nama}".`);

        await cbtDb
          .update(cbtSchedules)
          .set({
            kelasKuliahId: targetKelasId,
            komponenNilaiId: targetKomponenId,
            subKomponenNilaiId: targetSubKomponenId,
          })
          .where(eq(cbtSchedules.id, scheduleId));
      }

      let subRecordName: string | undefined;
      if (targetSubKomponenId) {
        const [sub] = await db
          .select()
          .from(subKomponenNilai)
          .where(eq(subKomponenNilai.id, targetSubKomponenId))
          .limit(1);
        subRecordName = sub?.nama;
      }

      // Lakukan pencocokan peserta dengan data KRS di SIMAK
      for (const row of participantsWithAttempts) {
        const { participant, attempt } = row;
        const finalScore = Number.parseFloat(attempt.finalScore) || 0;
        const cleanNim = participant.nomorPeserta.trim();

        // Cari data mahasiswa berdasarkan NIM
        const [mhs] = await db.select().from(mahasiswa).where(eq(mahasiswa.nim, cleanNim)).limit(1);

        if (!mhs) {
          skippedCount++;
          logs.push(`Peserta ${participant.namaLengkap} (${cleanNim}): dilewati (NIM tidak terdaftar di SIMAK).`);
          continue;
        }

        // Cari KRS mahasiswa pada kelas kuliah yang bersangkutan
        const [krsRow] = await db
          .select()
          .from(krs)
          .where(and(eq(krs.mahasiswaId, mhs.id), eq(krs.kelasKuliahId, compRecord.kelas.id)))
          .limit(1);

        if (!krsRow) {
          skippedCount++;
          logs.push(`Peserta ${participant.namaLengkap} (${cleanNim}): dilewati (KRS kelas kuliah tidak ditemukan).`);
          continue;
        }

        const now = new Date();

        if (targetSubKomponenId) {
          // Sinkronisasi ke level SUB-KOMPONEN NILAI
          const existingSub = await db
            .select({ id: nilaiSubKomponenMahasiswa.id })
            .from(nilaiSubKomponenMahasiswa)
            .where(
              and(
                eq(nilaiSubKomponenMahasiswa.krsId, krsRow.id),
                eq(nilaiSubKomponenMahasiswa.subKomponenNilaiId, targetSubKomponenId),
              ),
            )
            .limit(1);

          if (existingSub.length > 0) {
            await db
              .update(nilaiSubKomponenMahasiswa)
              .set({
                nilai: finalScore.toFixed(2),
                updatedAt: now,
              })
              .where(eq(nilaiSubKomponenMahasiswa.id, existingSub[0].id));
          } else {
            await db.insert(nilaiSubKomponenMahasiswa).values({
              krsId: krsRow.id,
              subKomponenNilaiId: targetSubKomponenId,
              nilai: finalScore.toFixed(2),
              createdAt: now,
              updatedAt: now,
            });
          }

          // Bersihkan entri langsung di nilai_komponen_mahasiswa agar simetri dengan SoT sub-komponen
          await db
            .delete(nilaiKomponenMahasiswa)
            .where(
              and(
                eq(nilaiKomponenMahasiswa.krsId, krsRow.id),
                eq(nilaiKomponenMahasiswa.komponenNilaiId, targetKomponenId),
              ),
            );

          logs.push(
            `Peserta ${participant.namaLengkap} (${cleanNim}): nilai ${finalScore.toFixed(2)} disinkronkan ke sub-komponen "${subRecordName || targetSubKomponenId}".`,
          );
        } else {
          // Sinkronisasi ke level KOMPONEN NILAI UTAMA
          const existing = await db
            .select({ id: nilaiKomponenMahasiswa.id })
            .from(nilaiKomponenMahasiswa)
            .where(
              and(
                eq(nilaiKomponenMahasiswa.krsId, krsRow.id),
                eq(nilaiKomponenMahasiswa.komponenNilaiId, targetKomponenId),
              ),
            )
            .limit(1);

          if (existing.length > 0) {
            await db
              .update(nilaiKomponenMahasiswa)
              .set({
                nilai: finalScore.toFixed(2),
                updatedAt: now,
              })
              .where(eq(nilaiKomponenMahasiswa.id, existing[0].id));
          } else {
            await db.insert(nilaiKomponenMahasiswa).values({
              krsId: krsRow.id,
              komponenNilaiId: targetKomponenId,
              nilai: finalScore.toFixed(2),
              createdAt: now,
              updatedAt: now,
            });
          }

          logs.push(
            `Peserta ${participant.namaLengkap} (${cleanNim}): nilai ${finalScore.toFixed(2)} disinkronkan ke komponen "${compRecord.komponen.nama}".`,
          );
        }

        syncedCount++;
      }

      return {
        scheduleId,
        contextType: 'AKADEMIK',
        totalParticipants: participantsWithAttempts.length,
        syncedCount,
        skippedCount,
        targetDetails: {
          targetType: 'AKADEMIK',
          komponenNama: compRecord.komponen.nama,
          subKomponenNama: subRecordName,
          kelasNama: compRecord.kelas.namaKelas,
        },
        logs,
      };
    }

    // SKENARIO 2: Konteks PMB (Sinkronisasi ke Komponen Seleksi PMB)
    if (effectiveContext === 'PMB') {
      const targetComponentId = selectionComponentId || schedule.selectionComponentId;
      if (!targetComponentId) {
        throw new Error('Target Komponen Seleksi PMB belum ditentukan untuk jadwal ujian ini.');
      }

      const [selComp] = await db
        .select()
        .from(selectionComponents)
        .where(eq(selectionComponents.id, targetComponentId))
        .limit(1);

      if (!selComp) {
        throw new Error(`Komponen seleksi PMB ID ${targetComponentId} tidak ditemukan.`);
      }

      for (const row of participantsWithAttempts) {
        const { participant, attempt } = row;
        const finalScore = Number.parseFloat(attempt.finalScore) || 0;
        const noPeserta = participant.nomorPeserta.trim();

        // Cari aplikasi pendaftar PMB berdasarkan nomor pendaftaran
        const [appRow] = await db.select().from(applications).where(eq(applications.noPendaftar, noPeserta)).limit(1);

        if (!appRow) {
          skippedCount++;
          logs.push(
            `Pendaftar ${participant.namaLengkap} (${noPeserta}): dilewati (nomor pendaftaran PMB tidak cocok).`,
          );
          continue;
        }

        // Upsert nilai ke selection_scores
        const existing = await db
          .select({ id: selectionScores.id })
          .from(selectionScores)
          .where(and(eq(selectionScores.applicationId, appRow.id), eq(selectionScores.componentId, targetComponentId)))
          .limit(1);

        const now = new Date();
        const noteText = `Sinkronisasi SIMAK CBT: ${schedule.namaSesi} (${new Date().toLocaleDateString('id-ID')})`;

        if (existing.length > 0) {
          await db
            .update(selectionScores)
            .set({
              score: finalScore.toFixed(2),
              scoredBy: currentUserId,
              notes: noteText,
            })
            .where(eq(selectionScores.id, existing[0].id));
        } else {
          await db.insert(selectionScores).values({
            applicationId: appRow.id,
            componentId: targetComponentId,
            score: finalScore.toFixed(2),
            scoredBy: currentUserId,
            notes: noteText,
            createdAt: now,
          });
        }

        syncedCount++;
        logs.push(
          `Pendaftar ${participant.namaLengkap} (${noPeserta}): nilai ${finalScore.toFixed(2)} berhasil disinkronkan ke PMB.`,
        );
      }

      return {
        scheduleId,
        contextType: 'PMB',
        totalParticipants: participantsWithAttempts.length,
        syncedCount,
        skippedCount,
        targetDetails: {
          targetType: 'PMB',
          komponenNama: selComp.namaKomponen,
        },
        logs,
      };
    }

    throw new Error(`Sinkronisasi otomatis untuk konteks '${effectiveContext}' belum didukung.`);
  }

  /**
   * Menghasilkan file CSV rekapitulasi nilai ujian untuk diunduh
   */
  static async exportScoresCsv(scheduleId: number): Promise<string> {
    const [scheduleRow] = await cbtDb
      .select({
        schedule: cbtSchedules,
        exam: cbtExams,
      })
      .from(cbtSchedules)
      .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
      .where(eq(cbtSchedules.id, scheduleId))
      .limit(1);

    if (!scheduleRow) {
      throw new Error('Jadwal ujian tidak ditemukan.');
    }

    const { schedule, exam } = scheduleRow;

    const participants = await cbtDb
      .select({
        participant: cbtParticipants,
        attempt: cbtAttempts,
      })
      .from(cbtParticipants)
      .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
      .where(eq(cbtParticipants.scheduleId, scheduleId))
      .orderBy(cbtParticipants.nomorPeserta);

    const headers = [
      'No',
      'Nomor Peserta',
      'Nama Lengkap',
      'Tipe Peserta',
      'Email',
      'Status Pengerjaan',
      'Skor Objektif',
      'Skor Esai',
      'Nilai Akhir',
      'Status Kelulusan',
      'Waktu Mulai',
      'Waktu Kumpul',
    ];

    const escapeCsv = (str: string | number | null | undefined) => {
      if (str === null || str === undefined) return '""';
      const clean = String(str).replace(/"/g, '""');
      return `"${clean}"`;
    };

    const rows: string[] = [headers.join(',')];

    participants.forEach((row, idx) => {
      const p = row.participant;
      const a = row.attempt;

      rows.push(
        [
          idx + 1,
          escapeCsv(p.nomorPeserta),
          escapeCsv(p.namaLengkap),
          escapeCsv(p.participantType),
          escapeCsv(p.email),
          escapeCsv(a ? a.status : 'BELUM_MULAI'),
          escapeCsv(a?.objectiveScore ?? '-'),
          escapeCsv(a?.essayScore ?? '-'),
          escapeCsv(a?.finalScore ?? '-'),
          escapeCsv(a ? (a.isPassed ? 'LULUS' : 'TIDAK LULUS') : '-'),
          escapeCsv(a?.startedAt ? a.startedAt.toISOString() : '-'),
          escapeCsv(a?.submittedAt ? a.submittedAt.toISOString() : '-'),
        ].join(','),
      );
    });

    return rows.join('\r\n');
  }
}
