import { and, asc, desc, eq, ilike, inArray, isNull, or } from 'drizzle-orm';
import {
  cbtAttemptAnswers,
  cbtAttempts,
  cbtExamQuestions,
  cbtExams,
  cbtParticipants,
  cbtQuestionOptions,
  cbtQuestions,
  cbtScheduleExams,
  cbtSchedules,
} from '../models/cbt-schema';
import {
  applications,
  kelasKuliah,
  komponenNilai,
  konversiNilai,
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
import { scaleRawScoreToNilaiMax } from '../utils/cbt-scoring';
import { db } from '../utils/db';
import { type KonversiRule, resolveNilaiEnvelope } from '../utils/grade-calc';
import { YudisiumService } from './yudisium.service';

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

/** Satu lembar kerja ekspor nilai CBT (dipakai bersama oleh CSV & XLSX). */
export interface CbtScoreExportSheet {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
  /** Header yang nilainya harus diperlakukan sebagai angka oleh Excel. */
  numericHeaders: string[];
}

export interface CbtScoreExportPayload {
  meta: {
    scheduleId: number;
    namaSesi: string;
    judulUjian: string;
    kodeUjian: string;
    passingGrade: string;
    mode: 'summary' | 'detailed';
    totalParticipants: number;
    generatedAtWita: string;
  };
  sheets: CbtScoreExportSheet[];
}

export interface CbtScoreExportResult {
  csv: string;
  payload: CbtScoreExportPayload;
}

export interface AcademicSyncTargetClass {
  id: number;
  kelasId: number;
  nama: string;
  namaKelas: string;
  kodeMk: string;
  namaMk: string;
  periodeId?: string;
  semester: string;
  tahunAjaran: string;
  isPeriodeAktif?: boolean;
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
    metodeAgregasi?: string;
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
   * Mengambil daftar periode akademik untuk pilihan filter target sinkronisasi
   */
  static async getAcademicPeriods() {
    return db
      .select({
        id: periodeAkademik.id,
        nama: periodeAkademik.nama,
        aktif: periodeAkademik.aktif,
      })
      .from(periodeAkademik)
      .orderBy(desc(periodeAkademik.aktif), desc(periodeAkademik.id))
      .limit(50);
  }

  /**
   * Mengambil daftar target akademik (Kelas Kuliah, Komponen Nilai, & Sub-Komponen Nilai)
   * Terfilter otomatis ke periode semester aktif (dengan opsi periodeId='ALL', q, atau includeKelasId).
   */
  static async getAcademicSyncTargets(
    requestedPeriodeId?: string,
    includeKelasId?: number,
    searchQuery?: string,
    allowedKelasIds?: number[],
  ): Promise<AcademicSyncTargetClass[]> {
    const rawPeriode = requestedPeriodeId ? String(requestedPeriodeId).trim() : undefined;
    const isAllPeriodes = rawPeriode?.toUpperCase() === 'ALL';
    let targetPeriodeId = isAllPeriodes ? undefined : rawPeriode;

    if (!isAllPeriodes && !targetPeriodeId) {
      const [activePeriode] = await db
        .select()
        .from(periodeAkademik)
        .where(eq(periodeAkademik.aktif, true))
        .orderBy(desc(periodeAkademik.id))
        .limit(1);

      if (activePeriode) {
        targetPeriodeId = activePeriode.id;
      } else {
        const [latestPeriode] = await db.select().from(periodeAkademik).orderBy(desc(periodeAkademik.id)).limit(1);
        targetPeriodeId = latestPeriode?.id;
      }
    }

    const whereConditions = [];
    if (allowedKelasIds && allowedKelasIds.length > 0) {
      whereConditions.push(inArray(kelasKuliah.id, allowedKelasIds));
    } else if (allowedKelasIds && allowedKelasIds.length === 0) {
      return [];
    }
    if (!isAllPeriodes) {
      if (targetPeriodeId && includeKelasId) {
        whereConditions.push(
          or(eq(kelasKuliah.periodeId, targetPeriodeId), eq(kelasKuliah.id, Number(includeKelasId))),
        );
      } else if (targetPeriodeId) {
        whereConditions.push(eq(kelasKuliah.periodeId, targetPeriodeId));
      } else if (includeKelasId) {
        whereConditions.push(eq(kelasKuliah.id, Number(includeKelasId)));
      }
    }

    // Escape wildcard LIKE (%, _, \) agar input pencarian diperlakukan literal; batasi panjang.
    const q = searchQuery
      ?.trim()
      .slice(0, 100)
      .replace(/[\\%_]/g, '\\$&');
    if (q) {
      whereConditions.push(
        or(ilike(mataKuliah.kode, `%${q}%`), ilike(mataKuliah.nama, `%${q}%`), ilike(kelasKuliah.namaKelas, `%${q}%`)),
      );
    }

    // Ambil kelas kuliah dengan join mata kuliah, periode, dan prodi
    const kelasRows = await db
      .select({
        kelasId: kelasKuliah.id,
        namaKelas: kelasKuliah.namaKelas,
        kodeMk: mataKuliah.kode,
        namaMk: mataKuliah.nama,
        periodeId: periodeAkademik.id,
        tahunAjaran: periodeAkademik.nama,
        isPeriodeAktif: periodeAkademik.aktif,
        prodiNama: programStudi.nama,
      })
      .from(kelasKuliah)
      .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
      .innerJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
      .leftJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
      .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
      .orderBy(desc(periodeAkademik.id), asc(mataKuliah.nama), asc(kelasKuliah.namaKelas))
      .limit(500);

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
        metodeAgregasi: string;
        subKomponenList: Array<{ id: number; nama: string; bobot: number }>;
      }>
    >();

    for (const c of compRows) {
      const list = compsByKelas.get(c.kelasKuliahId) ?? [];
      list.push({
        id: c.id,
        nama: c.nama,
        bobot: c.bobot,
        metodeAgregasi: c.metodeAgregasi,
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
        metodeAgregasi: c.metodeAgregasi,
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
        periodeId: k.periodeId,
        semester: k.tahunAjaran,
        tahunAjaran: k.tahunAjaran,
        isPeriodeAktif: k.isPeriodeAktif,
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
    targetScale?: 'AUTO' | '0-10' | '0-100';
    kelasKuliahId?: number;
    komponenNilaiId?: number;
    subKomponenNilaiId?: number;
    selectionComponentId?: number;
    createNewComponent?: boolean;
    newComponentName?: string;
    createNewSubComponent?: boolean;
    newSubComponentName?: string;
    /** Terapkan agregasi nilai tertinggi pada komponen target (khusus remedial). */
    useHighestAggregation?: boolean;
  }): Promise<CbtSyncResult> {
    const {
      scheduleId,
      currentUserId,
      targetType,
      targetScale,
      kelasKuliahId,
      komponenNilaiId,
      subKomponenNilaiId,
      selectionComponentId,
      createNewComponent,
      newComponentName,
      createNewSubComponent,
      newSubComponentName,
      useHighestAggregation,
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

    // Hitung bobot total butir soal per paket. Sesi multi-paket: attempt dinilai
    // memakai bobot paketnya sendiri (snapshot `exam_id`).
    const attemptExamIds = Array.from(
      new Set<number>(participantsWithAttempts.map((row) => row.attempt.examId ?? exam.id)),
    );
    const examQuestions = await cbtDb
      .select({
        examId: cbtExamQuestions.examId,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.examId, attemptExamIds));

    const questionWeightMapByExam = new Map<number, Map<number, number>>();
    for (const eqRow of examQuestions) {
      const map = questionWeightMapByExam.get(eqRow.examId) || new Map<number, number>();
      map.set(eqRow.questionId, Number.parseFloat(eqRow.bobot) || 1.0);
      questionWeightMapByExam.set(eqRow.examId, map);
    }

    const defaultMaxScoreByExam = new Map<number, number>();
    for (const [examId, map] of questionWeightMapByExam) {
      let total = 0;
      for (const w of map.values()) total += w;
      defaultMaxScoreByExam.set(examId, total > 0 ? total : 100.0);
    }

    const defaultMaxScore = defaultMaxScoreByExam.get(exam.id) ?? 100.0;

    const resolveAttemptMaxScore = (attempt: { examId: number | null; questionOrderJson: unknown }): number => {
      const attemptExamId = attempt.examId ?? exam.id;
      const weightMap = questionWeightMapByExam.get(attemptExamId) ?? new Map<number, number>();
      const fallback = defaultMaxScoreByExam.get(attemptExamId) ?? 100.0;
      const qOrders = (attempt.questionOrderJson as number[]) || [];
      if (qOrders.length === 0 || weightMap.size === 0) return fallback;

      let sumQ = 0;
      for (const qId of qOrders) {
        sumQ += weightMap.get(qId) ?? 1.0;
      }
      return sumQ > 0 ? sumQ : fallback;
    };

    // Tentukan target skala konversi (0-10 vs 0-100)
    let targetScaleMax = 100;
    if (targetScale === '0-10') {
      targetScaleMax = 10;
    } else if (targetScale === '0-100') {
      targetScaleMax = 100;
    } else {
      // AUTO: Deteksi skala aktif SIMAK
      if (effectiveContext === 'AKADEMIK') {
        try {
          const activeRules = (await db
            .select()
            .from(konversiNilai)
            .where(isNull(konversiNilai.programStudiId))) as KonversiRule[];
          const envelope = resolveNilaiEnvelope(activeRules);
          targetScaleMax = envelope.max;
        } catch {
          targetScaleMax = 100;
        }
      } else {
        targetScaleMax = 100;
      }
    }

    logs.push(
      `Skala target sinkronisasi: 0 - ${targetScaleMax} (${targetScale ? `Mode: ${targetScale}` : 'Mode: Otomatis SIMAK'}). Total bobot maksimal soal: ${defaultMaxScore.toFixed(2)}.`,
    );

    // SKENARIO 1: Konteks AKADEMIK (Sinkronisasi ke Komponen / Sub-Komponen Nilai KHS)
    if (effectiveContext === 'AKADEMIK') {
      const targetKelasId = kelasKuliahId || schedule.kelasKuliahId;
      if (!targetKelasId) {
        throw new Error('Kelas mata kuliah belum dipilih untuk jadwal atau sinkronisasi nilai ini.');
      }

      const isOverridingClass = Boolean(
        kelasKuliahId && schedule.kelasKuliahId && kelasKuliahId !== schedule.kelasKuliahId,
      );
      let targetKomponenId = komponenNilaiId || (isOverridingClass ? undefined : schedule.komponenNilaiId);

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
      if (compRecord.kelas.id !== targetKelasId) {
        throw new Error('Komponen nilai yang dipilih bukan milik kelas kuliah target.');
      }

      // OPSI: Jadikan komponen target memakai agregasi nilai tertinggi agar nilai
      // remedial tidak pernah menurunkan nilai sebelumnya (nilai lama & baru
      // tetap tersimpan sebagai sub-komponen terpisah).
      if (useHighestAggregation && compRecord.komponen.metodeAgregasi !== 'TERTINGGI') {
        await db
          .update(komponenNilai)
          .set({ metodeAgregasi: 'TERTINGGI', updatedAt: new Date() })
          .where(eq(komponenNilai.id, compRecord.komponen.id));
        logs.push(
          `Agregasi komponen "${compRecord.komponen.nama}" diubah ke Nilai Tertinggi (nilai remedial tidak menurunkan nilai sebelumnya).`,
        );
      }

      const isOverridingComp = Boolean(
        komponenNilaiId && schedule.komponenNilaiId && komponenNilaiId !== schedule.komponenNilaiId,
      );
      let targetSubKomponenId =
        subKomponenNilaiId || (isOverridingClass || isOverridingComp ? undefined : schedule.subKomponenNilaiId);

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
        if (sub && sub.komponenNilaiId !== targetKomponenId) {
          throw new Error('Sub-komponen nilai yang dipilih bukan milik komponen nilai target.');
        }
        subRecordName = sub?.nama;
      }

      const syncedKrsIds: number[] = [];

      // Lakukan pencocokan peserta dengan data KRS di SIMAK
      for (const row of participantsWithAttempts) {
        const { participant, attempt } = row;
        const rawFinalScore = Number.parseFloat(attempt.finalScore) || 0;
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

        const attemptMaxScore = resolveAttemptMaxScore(attempt);

        const scaledScore100 = scaleRawScoreToNilaiMax(rawFinalScore, attemptMaxScore, schedule.nilaiMax);
        const finalScoreForSimak =
          targetScaleMax <= 10 ? Math.round((scaledScore100 / 10) * 100) / 100 : Math.round(scaledScore100 * 100) / 100;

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
                nilai: finalScoreForSimak.toFixed(2),
                updatedAt: now,
              })
              .where(eq(nilaiSubKomponenMahasiswa.id, existingSub[0].id));
          } else {
            await db.insert(nilaiSubKomponenMahasiswa).values({
              krsId: krsRow.id,
              subKomponenNilaiId: targetSubKomponenId,
              nilai: finalScoreForSimak.toFixed(2),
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
            `Peserta ${participant.namaLengkap} (${cleanNim}): skor ${rawFinalScore.toFixed(2)}/${attemptMaxScore.toFixed(2)} dikonversi ke skala 0-${targetScaleMax} (${finalScoreForSimak.toFixed(2)}) disinkronkan ke sub-komponen "${subRecordName || targetSubKomponenId}".`,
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
                nilai: finalScoreForSimak.toFixed(2),
                updatedAt: now,
              })
              .where(eq(nilaiKomponenMahasiswa.id, existing[0].id));
          } else {
            await db.insert(nilaiKomponenMahasiswa).values({
              krsId: krsRow.id,
              komponenNilaiId: targetKomponenId,
              nilai: finalScoreForSimak.toFixed(2),
              createdAt: now,
              updatedAt: now,
            });
          }

          logs.push(
            `Peserta ${participant.namaLengkap} (${cleanNim}): skor ${rawFinalScore.toFixed(2)}/${attemptMaxScore.toFixed(2)} dikonversi ke skala 0-${targetScaleMax} (${finalScoreForSimak.toFixed(2)}) disinkronkan ke komponen "${compRecord.komponen.nama}".`,
          );
        }

        syncedCount++;
        syncedKrsIds.push(krsRow.id);
      }

      // Hitung ulang Nilai Akhir (L0) KRS jika kelas kuliah belum dikunci
      if (syncedKrsIds.length > 0 && !compRecord.kelas.isLocked) {
        try {
          const components = await db
            .select({
              id: komponenNilai.id,
              bobot: komponenNilai.bobot,
              metodeAgregasi: komponenNilai.metodeAgregasi,
            })
            .from(komponenNilai)
            .where(eq(komponenNilai.kelasKuliahId, compRecord.kelas.id));
          const componentIds = components.map((c) => c.id);
          const subDefs =
            componentIds.length > 0
              ? await db.select().from(subKomponenNilai).where(inArray(subKomponenNilai.komponenNilaiId, componentIds))
              : [];
          const subDefsByKomponen = YudisiumService.buildSubDefsMap(subDefs);
          const activeRules = (await db
            .select()
            .from(konversiNilai)
            .where(isNull(konversiNilai.programStudiId))) as KonversiRule[];
          // biome-ignore lint/suspicious/noExplicitAny: Drizzle transaction compatibility
          await YudisiumService.recalcFinalGrades(db as any, syncedKrsIds, components, subDefsByKomponen, activeRules);
          logs.push(`Nilai Akhir (KRS) untuk ${syncedKrsIds.length} mahasiswa berhasil diperbarui secara otomatis.`);
        } catch (recalcErr) {
          console.warn('Gagal menghitung ulang NA KRS otomatis:', recalcErr);
        }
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
        const rawFinalScore = Number.parseFloat(attempt.finalScore) || 0;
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

        const attemptMaxScore = resolveAttemptMaxScore(attempt);

        const scaledScore100 = scaleRawScoreToNilaiMax(rawFinalScore, attemptMaxScore, schedule.nilaiMax);
        const finalScoreForPmb =
          targetScaleMax <= 10 ? Math.round((scaledScore100 / 10) * 100) / 100 : Math.round(scaledScore100 * 100) / 100;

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
              score: finalScoreForPmb.toFixed(2),
              scoredBy: currentUserId,
              notes: noteText,
            })
            .where(eq(selectionScores.id, existing[0].id));
        } else {
          await db.insert(selectionScores).values({
            applicationId: appRow.id,
            componentId: targetComponentId,
            score: finalScoreForPmb.toFixed(2),
            scoredBy: currentUserId,
            notes: noteText,
            createdAt: now,
          });
        }

        syncedCount++;
        logs.push(
          `Pendaftar ${participant.namaLengkap} (${noPeserta}): skor ${rawFinalScore.toFixed(2)}/${attemptMaxScore.toFixed(2)} dikonversi ke skala 0-${targetScaleMax} (${finalScoreForPmb.toFixed(2)}) berhasil disinkronkan ke PMB.`,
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
   * Menyusun data rekapitulasi nilai ujian dalam bentuk terstruktur.
   * Sumber tunggal untuk ekspor CSV (unduhan lama) dan XLSX (frontend).
   */
  static async buildScoresExport(
    scheduleId: number,
    mode: 'summary' | 'detailed' = 'summary',
  ): Promise<CbtScoreExportResult> {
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
        // Kolom eksplisit: jangan memuat `question_snapshot_json` saat ekspor.
        attemptId: cbtAttempts.id,
        attemptStatus: cbtAttempts.status,
        attemptStartedAt: cbtAttempts.startedAt,
        attemptSubmittedAt: cbtAttempts.submittedAt,
        attemptQuestionOrderJson: cbtAttempts.questionOrderJson,
        attemptObjectiveScore: cbtAttempts.objectiveScore,
        attemptEssayScore: cbtAttempts.essayScore,
        attemptFinalScore: cbtAttempts.finalScore,
        attemptIsPassed: cbtAttempts.isPassed,
        attemptCheatViolationCount: cbtAttempts.cheatViolationCount,
        attemptExamId: cbtAttempts.examId,
        attemptExamLabelSnapshot: cbtAttempts.examLabelSnapshot,
      })
      .from(cbtParticipants)
      .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
      .where(eq(cbtParticipants.scheduleId, scheduleId))
      .orderBy(cbtParticipants.nomorPeserta);

    // Sesi multi-paket: bobot & passing grade mengikuti paket tiap peserta.
    const exportPackages = await cbtDb
      .select({
        examId: cbtScheduleExams.examId,
        label: cbtScheduleExams.label,
        passingGrade: cbtScheduleExams.passingGrade,
      })
      .from(cbtScheduleExams)
      .where(eq(cbtScheduleExams.scheduleId, scheduleId))
      .orderBy(cbtScheduleExams.urutan, cbtScheduleExams.id);

    const exportExamIds = Array.from(
      new Set<number>([
        exam.id,
        ...exportPackages.map((pkg) => pkg.examId),
        ...participants.map((row) => row.attemptExamId ?? exam.id),
      ]),
    );

    // Ambil bobot soal dari cbtExamQuestions untuk menghitung maxScore & scaledScore
    const examQuestionsWeightRows = await cbtDb
      .select({
        examId: cbtExamQuestions.examId,
        questionId: cbtExamQuestions.questionId,
        bobot: cbtExamQuestions.bobot,
      })
      .from(cbtExamQuestions)
      .where(inArray(cbtExamQuestions.examId, exportExamIds));

    const questionWeightMapByExam = new Map<number, Map<number, number>>();
    for (const eqRow of examQuestionsWeightRows) {
      const map = questionWeightMapByExam.get(eqRow.examId) || new Map<number, number>();
      const b = Number.parseFloat(eqRow.bobot || '0') || 0;
      map.set(eqRow.questionId, b);
      questionWeightMapByExam.set(eqRow.examId, map);
    }

    const defaultMaxScoreByExam = new Map<number, number>();
    for (const [examId, map] of questionWeightMapByExam) {
      let total = 0;
      for (const b of map.values()) total += b;
      defaultMaxScoreByExam.set(examId, total > 0 ? total : 100);
    }
    const defaultMaxScore = defaultMaxScoreByExam.get(exam.id) ?? 100;
    const packageLabelByExamId = new Map(exportPackages.map((pkg) => [pkg.examId, pkg.label] as const));
    const packagePassingByExamId = new Map(exportPackages.map((pkg) => [pkg.examId, pkg.passingGrade] as const));
    const examRowsForPassing =
      exportExamIds.length > 0
        ? await cbtDb
            .select({ id: cbtExams.id, passingGrade: cbtExams.passingGrade })
            .from(cbtExams)
            .where(inArray(cbtExams.id, exportExamIds))
        : [];
    const examPassingById = new Map(examRowsForPassing.map((row) => [row.id, row.passingGrade] as const));

    // Ambil data nilai sesi induk jika sesi ini merupakan Remedial / Susulan
    const parentScheduleId = schedule.proctorSettings?.parentScheduleId;
    const prevScoreMap = new Map<string, number>();
    let parentNilaiMax: number | null = null;
    if (parentScheduleId) {
      const [parentScheduleRow] = await cbtDb
        .select({ nilaiMax: cbtSchedules.nilaiMax })
        .from(cbtSchedules)
        .where(eq(cbtSchedules.id, parentScheduleId))
        .limit(1);
      parentNilaiMax = parentScheduleRow?.nilaiMax ? Number.parseFloat(parentScheduleRow.nilaiMax) : null;

      const parentParticipants = await cbtDb
        .select({
          participant: cbtParticipants,
          finalScore: cbtAttempts.finalScore,
        })
        .from(cbtParticipants)
        .leftJoin(cbtAttempts, eq(cbtParticipants.id, cbtAttempts.participantId))
        .where(eq(cbtParticipants.scheduleId, parentScheduleId));

      for (const pa of parentParticipants) {
        if (pa.finalScore !== null) {
          const raw = Number.parseFloat(pa.finalScore);
          const scaled = scaleRawScoreToNilaiMax(raw, defaultMaxScore, parentNilaiMax);
          if (pa.participant.nomorPeserta) prevScoreMap.set(pa.participant.nomorPeserta, scaled);
          if (pa.participant.email) prevScoreMap.set(pa.participant.email, scaled);
          if (pa.participant.userId) prevScoreMap.set(`user_${pa.participant.userId}`, scaled);
        }
      }
    }

    const escapeCsv = (str: string | number | null | undefined) => {
      if (str === null || str === undefined) return '""';
      const clean = String(str).replace(/"/g, '""');
      return `"${clean}"`;
    };

    const formatDateWita = (d: Date | null | undefined) => {
      if (!d) return '-';
      return d.toLocaleString('id-ID', { timeZone: 'Asia/Makassar' });
    };

    // Jika mode detailed, ambil seluruh butir soal ujian
    let examQuestionsList: Array<{
      id: number;
      urutan: number;
      tipeSoal: string;
      pertanyaan: string;
      bobot: string;
    }> = [];
    const optionsMap = new Map<number, { label: string; teks: string }>();
    const answersMap = new Map<string, { answerText: string | null; selectedIds: number[]; score: string }>();

    if (mode === 'detailed') {
      const qRows = await cbtDb
        .select({
          id: cbtQuestions.id,
          urutan: cbtExamQuestions.urutan,
          tipeSoal: cbtQuestions.tipeSoal,
          pertanyaan: cbtQuestions.pertanyaanMarkdown,
          bobot: cbtExamQuestions.bobot,
        })
        .from(cbtExamQuestions)
        .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
        .where(eq(cbtExamQuestions.examId, exam.id))
        .orderBy(cbtExamQuestions.urutan);

      examQuestionsList = qRows;
      const qIds = qRows.map((q) => q.id);

      if (qIds.length > 0) {
        const opts = await cbtDb
          .select({
            id: cbtQuestionOptions.id,
            label: cbtQuestionOptions.label,
            teks: cbtQuestionOptions.teksMarkdown,
          })
          .from(cbtQuestionOptions)
          .where(inArray(cbtQuestionOptions.questionId, qIds));

        for (const opt of opts) {
          optionsMap.set(opt.id, { label: opt.label, teks: opt.teks });
        }
      }

      const attemptIds = participants.map((p) => p.attemptId).filter((id): id is number => typeof id === 'number');
      if (attemptIds.length > 0) {
        const ansRows = await cbtDb
          .select({
            attemptId: cbtAttemptAnswers.attemptId,
            questionId: cbtAttemptAnswers.questionId,
            answerText: cbtAttemptAnswers.answerText,
            selectedOptionIds: cbtAttemptAnswers.selectedOptionIds,
            scoreEarned: cbtAttemptAnswers.scoreEarned,
          })
          .from(cbtAttemptAnswers)
          .where(inArray(cbtAttemptAnswers.attemptId, attemptIds));

        for (const a of ansRows) {
          answersMap.set(`${a.attemptId}_${a.questionId}`, {
            answerText: a.answerText,
            selectedIds: (a.selectedOptionIds as number[]) || [],
            score: a.scoreEarned,
          });
        }
      }
    }

    const baseHeaders = [
      'No',
      'Nomor Peserta / NIM',
      'Nama Lengkap',
      'Tipe Peserta',
      'Paket Soal',
      'Email',
      'Instansi / Prodi',
      'Status Pengerjaan',
      'Pelanggaran Integritas',
      'Skor Objektif',
      'Skor Esai',
      'Total Skor',
      'Bobot Maksimal',
      'Nilai Skala (0-100)',
      'Passing Grade (0-100)',
      'Status Kelulusan',
      'Waktu Mulai (WITA)',
      'Waktu Kumpul (WITA)',
      'Durasi Kerja (Menit)',
    ];

    if (parentScheduleId) {
      baseHeaders.push('Nilai Awal (Induk)', 'Selisih Nilai', 'Tren Nilai');
    }

    const matrixHeaders: string[] = [];
    if (mode === 'detailed') {
      examQuestionsList.forEach((q, idx) => {
        matrixHeaders.push(`Q${idx + 1} (${q.tipeSoal}) - Jawaban`);
        matrixHeaders.push(`Q${idx + 1} - Skor [Max ${q.bobot}]`);
      });
    }

    const baseNumericHeaders = [
      'No',
      'Pelanggaran Integritas',
      'Skor Objektif',
      'Skor Esai',
      'Total Skor',
      'Bobot Maksimal',
      'Nilai Skala (0-100)',
      'Passing Grade (0-100)',
      'Durasi Kerja (Menit)',
      ...(parentScheduleId ? ['Nilai Awal (Induk)', 'Selisih Nilai'] : []),
    ];
    const matrixNumericHeaders = matrixHeaders.filter((header) => header.includes(' - Skor [Max '));

    const csvHeaders = [...baseHeaders, ...matrixHeaders];
    const csvRows: string[] = [];
    const baseRows: Array<Array<string | number | null>> = [];
    const matrixRows: Array<Array<string | number | null>> = [];

    participants.forEach((row, idx) => {
      const p = row.participant;
      const a =
        row.attemptId !== null
          ? {
              id: row.attemptId,
              status: row.attemptStatus!,
              startedAt: row.attemptStartedAt!,
              submittedAt: row.attemptSubmittedAt,
              questionOrderJson: row.attemptQuestionOrderJson,
              objectiveScore: row.attemptObjectiveScore,
              essayScore: row.attemptEssayScore,
              finalScore: row.attemptFinalScore,
              isPassed: row.attemptIsPassed!,
              cheatViolationCount: row.attemptCheatViolationCount!,
            }
          : null;

      let durasiMenitStr = '-';
      if (a?.startedAt && a?.submittedAt) {
        const diffMs = a.submittedAt.getTime() - a.startedAt.getTime();
        durasiMenitStr = (Math.max(0, diffMs) / (60 * 1000)).toFixed(1);
      }

      const rowExamId = row.attemptExamId ?? p.examId ?? exam.id;
      const rowWeightMap = questionWeightMapByExam.get(rowExamId) ?? new Map<number, number>();
      const rowDefaultMaxScore = defaultMaxScoreByExam.get(rowExamId) ?? 100;
      const rowExamLabel =
        row.attemptExamLabelSnapshot ??
        packageLabelByExamId.get(rowExamId) ??
        (exportPackages.length === 0 ? 'Utama' : '-');
      const rowPassingGrade = packagePassingByExamId.get(rowExamId)
        ? Number.parseFloat(String(packagePassingByExamId.get(rowExamId)))
        : Number.parseFloat(String(examPassingById.get(rowExamId) ?? exam.passingGrade));

      let participantMaxScore = rowDefaultMaxScore;
      let scaledScoreStr = '-';
      if (a) {
        const qOrders = (a.questionOrderJson as number[]) || [];
        if (qOrders.length > 0 && rowWeightMap.size > 0) {
          let sumQ = 0;
          for (const qId of qOrders) {
            sumQ += rowWeightMap.get(qId) || 1.0;
          }
          if (sumQ > 0) participantMaxScore = sumQ;
        }

        if (a.finalScore !== null && participantMaxScore > 0) {
          const raw = Number.parseFloat(a.finalScore) || 0;
          scaledScoreStr = scaleRawScoreToNilaiMax(raw, participantMaxScore, schedule.nilaiMax).toFixed(2);
        }
      }

      const baseRow: Array<string | number | null> = [
        idx + 1,
        p.nomorPeserta,
        p.namaLengkap,
        p.participantType,
        rowExamLabel,
        p.email,
        p.instansiAtauProdi || '-',
        a ? a.status : 'BELUM_MULAI',
        a?.cheatViolationCount ?? 0,
        a?.objectiveScore ?? '-',
        a?.essayScore ?? '-',
        a?.finalScore ?? '-',
        participantMaxScore.toFixed(2),
        scaledScoreStr,
        Number.isFinite(rowPassingGrade) ? rowPassingGrade : exam.passingGrade,
        a ? (a.isPassed ? 'LULUS' : 'TIDAK LULUS') : '-',
        formatDateWita(a?.startedAt),
        formatDateWita(a?.submittedAt),
        durasiMenitStr,
      ];

      if (parentScheduleId) {
        const prevScore =
          prevScoreMap.get(p.nomorPeserta) ??
          (p.email ? prevScoreMap.get(p.email) : null) ??
          (p.userId ? prevScoreMap.get(`user_${p.userId}`) : null) ??
          null;

        let deltaStr = '-';
        let trendStr = '-';
        if (scaledScoreStr !== '-' && prevScore !== null) {
          const delta = Number((Number.parseFloat(scaledScoreStr) - prevScore).toFixed(2));
          deltaStr = delta > 0 ? `+${delta}` : `${delta}`;
          trendStr = delta > 0 ? 'MENINGKAT' : delta < 0 ? 'MENURUN' : 'TETAP';
        }
        baseRow.push(prevScore !== null ? prevScore.toFixed(2) : '-', deltaStr, trendStr);
      }

      const matrixRow: Array<string | number | null> = [];
      if (mode === 'detailed') {
        examQuestionsList.forEach((q) => {
          if (!a) {
            matrixRow.push('-', '-');
            return;
          }

          const ans = answersMap.get(`${a.id}_${q.id}`);
          if (!ans) {
            matrixRow.push('[Tidak Dijawab]', '0.00');
            return;
          }

          let responseText = ans.answerText || '';
          if (ans.selectedIds.length > 0) {
            const chosenLabels = ans.selectedIds.map((id) => optionsMap.get(id)?.label || `ID:${id}`);
            responseText = chosenLabels.join(', ');
          }

          matrixRow.push(responseText || '-', ans.score);
        });
      }

      baseRows.push(baseRow);
      matrixRows.push(matrixRow);
      // CSV tetap berupa satu tabel lebar (perilaku unduhan lama).
      csvRows.push([...baseRow, ...matrixRow].map(escapeCsv).join(','));
    });

    const sheets: CbtScoreExportSheet[] = [
      { name: 'Rekap Nilai', headers: baseHeaders, rows: baseRows, numericHeaders: baseNumericHeaders },
    ];
    if (mode === 'detailed') {
      sheets.push({
        name: 'Matriks Butir',
        headers: ['No', 'Nomor Peserta / NIM', 'Nama Lengkap', ...matrixHeaders],
        rows: baseRows.map((b, i) => [b[0], b[1], b[2], ...matrixRows[i]]),
        numericHeaders: ['No', ...matrixNumericHeaders],
      });
    }

    const payload: CbtScoreExportPayload = {
      meta: {
        scheduleId,
        namaSesi: schedule.namaSesi,
        judulUjian: exam.judul,
        kodeUjian: exam.kodeUjian,
        passingGrade: String(exam.passingGrade),
        mode,
        totalParticipants: participants.length,
        generatedAtWita: formatDateWita(new Date()),
      },
      sheets,
    };

    // Awalan UTF-8 BOM agar rapi langsung dibuka di Excel
    const csv = `\uFEFF${[csvHeaders.join(','), ...csvRows].join('\r\n')}`;
    return { csv, payload };
  }

  /**
   * Menghasilkan file CSV rekapitulasi nilai ujian untuk diunduh (dengan UTF-8 BOM untuk Excel)
   */
  static async exportScoresCsv(scheduleId: number, mode: 'summary' | 'detailed' = 'summary'): Promise<string> {
    const { csv } = await CbtSyncService.buildScoresExport(scheduleId, mode);
    return csv;
  }
}
