import { eq, inArray, sql } from 'drizzle-orm';
import {
  cbtExamQuestions,
  cbtExams,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestions,
  cbtQuestionTopics,
  cbtScheduleExams,
  cbtSchedules,
} from '../models/cbt-schema';
import { CbtTemplateImportService, type ParsedQuestionItem } from '../services/cbt-template-import.service';
import { cbtDb } from '../utils/cbt-db';
import { isStaff, isSuperAdminOrAdmin } from '../utils/role';
import type { AuthContext } from '../utils/types';

export class CbtTemplateImportController {
  /**
   * Unduh template resmi (.docx, .zip markdown, atau .csv)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async downloadTemplate({ params, set }: { params: { format: string }; set: any }): Promise<any> {
    const { format } = params;

    if (format === 'markdown') {
      const zipBytes = await CbtTemplateImportService.generateMarkdownZipTemplate();
      set.headers['Content-Type'] = 'application/zip';
      set.headers['Content-Disposition'] = 'attachment; filename="Template_Soal_Markdown.zip"';
      return zipBytes;
    }

    if (format === 'docx') {
      const docxBytes = await CbtTemplateImportService.generateDocxTemplate();
      set.headers['Content-Type'] = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      set.headers['Content-Disposition'] = 'attachment; filename="Template_Soal_SIMAK_CBT.docx"';
      return docxBytes;
    }

    if (format === 'csv') {
      const csvStr = CbtTemplateImportService.generateCsvTemplate();
      set.headers['Content-Type'] = 'text/csv; charset=utf-8';
      set.headers['Content-Disposition'] = 'attachment; filename="Template_Soal_SIMAK_CBT.csv"';
      return csvStr;
    }

    set.status = 400;
    return { error: 'Format template tidak didukung. Pilihan: docx, markdown, csv' };
  }

  /**
   * Upload & Parse dokumen soal untuk pratinjau validasi interaktif
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async parseUpload({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi tidak valid' };
      }

      const { file } = body as { bankId: number; file: File };
      if (!file) {
        set.status = 400;
        return { error: 'Berkas soal wajib diunggah' };
      }

      const arrayBuffer = await file.arrayBuffer();
      const fileName = file.name.toLowerCase();

      let parseResult: ReturnType<typeof CbtTemplateImportService.parseMarkdownString>;

      if (fileName.endsWith('.docx')) {
        parseResult = await CbtTemplateImportService.parseDocx(arrayBuffer);
      } else if (fileName.endsWith('.zip')) {
        parseResult = await CbtTemplateImportService.parseMarkdownZip(arrayBuffer);
      } else if (fileName.endsWith('.md') || fileName.endsWith('.txt')) {
        const textContent = new TextDecoder().decode(arrayBuffer);
        parseResult = CbtTemplateImportService.parseMarkdownString(textContent);
      } else if (fileName.endsWith('.csv')) {
        const textContent = new TextDecoder().decode(arrayBuffer);
        // Map baris CSV ke struktur Markdown untuk konsistensi parser
        parseResult = CbtTemplateImportService.parseMarkdownString(textContent);
      } else {
        set.status = 400;
        return { error: 'Format berkas tidak didukung. Unggah .docx, .zip, .md, .txt, atau .csv' };
      }

      return parseResult;
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal memproses berkas soal' };
    }
  }

  /**
   * Simpan massal butir soal yang telah disetujui pada layar pratinjau ke database
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async saveBatch({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi tidak valid' };
      }

      const { bankId, questions } = body as { bankId: number; questions: ParsedQuestionItem[] };

      // Validasi kepemilikan bank soal
      const [bank] = await cbtDb.select().from(cbtQuestionBanks).where(eq(cbtQuestionBanks.id, bankId));
      if (!bank) {
        set.status = 404;
        return { error: 'Bank soal tidak ditemukan' };
      }

      if (!isSuperAdminOrAdmin(user) && bank.ownerUserId !== user.id) {
        set.status = 403;
        return { error: 'Akses ditolak: Dosen hanya dapat mengimpor soal ke bank soal miliknya.' };
      }

      // Cek apakah paket ujian yang terkait dengan bank ini sudah digunakan pada sesi ujian
      const [usedSchedule] = await cbtDb
        .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
        .from(cbtSchedules)
        .innerJoin(cbtExams, eq(cbtSchedules.examId, cbtExams.id))
        .where(eq(cbtExams.bankId, bankId))
        .limit(1);

      // Paket yang dipakai sebagai paket tambahan pada sesi multi-paket juga terkunci.
      const [usedPackage] = await cbtDb
        .select({ id: cbtScheduleExams.id, namaSesi: cbtSchedules.namaSesi })
        .from(cbtScheduleExams)
        .innerJoin(cbtExams, eq(cbtScheduleExams.examId, cbtExams.id))
        .innerJoin(cbtSchedules, eq(cbtScheduleExams.scheduleId, cbtSchedules.id))
        .where(eq(cbtExams.bankId, bankId))
        .limit(1);

      const conflictingSchedule = usedSchedule ?? usedPackage;

      if (conflictingSchedule) {
        set.status = 400;
        return {
          error: `Paket soal terkait bank ini sudah digunakan pada sesi ujian '${conflictingSchedule.namaSesi}'. Penambahan butir soal baru via impor dikunci untuk menjaga integritas ujian. Silakan gunakan fitur 'Duplikat Paket Soal' jika ingin membuat versi baru.`,
        };
      }

      // Simpan dalam transaksi cbtDb
      let savedCount = 0;
      await cbtDb.transaction(async (tx) => {
        // Cache topik yang sudah ada atau buat topik baru jika disebutkan
        const existingTopics = await tx.select().from(cbtQuestionTopics).where(eq(cbtQuestionTopics.bankId, bankId));
        const topicMap = new Map<string, number>();
        for (const t of existingTopics) {
          topicMap.set(t.namaTopik.toLowerCase(), t.id);
        }

        for (const q of questions) {
          let resolvedTopicId: number | null = null;
          if (q.topik) {
            const topicKey = q.topik.trim().toLowerCase();
            if (topicMap.has(topicKey)) {
              resolvedTopicId = topicMap.get(topicKey)!;
            } else {
              const [newT] = await tx
                .insert(cbtQuestionTopics)
                .values({
                  bankId,
                  namaTopik: q.topik.trim(),
                  urutan: existingTopics.length + topicMap.size + 1,
                })
                .returning();
              resolvedTopicId = newT.id;
              topicMap.set(topicKey, newT.id);
            }
          }

          // Insert Question
          const [insertedQ] = await tx
            .insert(cbtQuestions)
            .values({
              bankId,
              topicId: resolvedTopicId,
              tipeSoal: q.tipeSoal,
              tingkatKesulitan: q.tingkatKesulitan,
              pertanyaanMarkdown: q.pertanyaanMarkdown,
              bobotDefault: q.bobot.toString(),
              kunciIsianSingkat: q.kunciIsianSingkat || null,
              pedomanPenskoranMarkdown: q.pedomanPenskoranMarkdown || null,
              createdBy: user.id,
            })
            .returning();

          // Insert Options
          if (q.opsi && q.opsi.length > 0) {
            const optionValues = q.opsi.map((o, idx) => ({
              questionId: insertedQ.id,
              label: o.label,
              teksMarkdown: o.teksMarkdown,
              isCorrect: o.isCorrect,
              scoreWeight: o.scoreWeight.toString(),
              urutan: idx + 1,
            }));
            await tx.insert(cbtQuestionOptions).values(optionValues);
          }

          // Tautkan otomatis ke paket ujian (cbtExams) yang menggunakan bank soal ini
          const relatedExams = await tx.select({ id: cbtExams.id }).from(cbtExams).where(eq(cbtExams.bankId, bankId));
          for (const ex of relatedExams) {
            const [lastQ] = await tx
              .select({ maxUrutan: sql<number>`coalesce(max(${cbtExamQuestions.urutan}), 0)::int` })
              .from(cbtExamQuestions)
              .where(eq(cbtExamQuestions.examId, ex.id));

            await tx.insert(cbtExamQuestions).values({
              examId: ex.id,
              questionId: insertedQ.id,
              urutan: (lastQ?.maxUrutan || 0) + 1,
              bobot: q.bobot.toString(),
            });
          }

          savedCount++;
        }
      });

      return {
        success: true,
        message: `Berhasil mengimpor dan menyimpan ${savedCount} butir soal ke bank soal.`,
        savedCount,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal menyimpan butir soal ke database' };
    }
  }

  /**
   * Parse berkas kunci jawaban terpisah (.txt, .csv, .docx) untuk modal impor / paket soal
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async parseAnswerKeys({ body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi tidak valid' };
      }
      if (!isStaff(user)) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya pengelola ujian yang dapat mengimpor kunci jawaban.' };
      }

      const { file } = body as { file: File };
      if (!file) {
        set.status = 400;
        return { error: 'Berkas kunci jawaban wajib diunggah' };
      }

      const arrayBuffer = await file.arrayBuffer();
      const parsed = await CbtTemplateImportService.parseAnswerKeyFile(arrayBuffer, file.name);
      return {
        success: true,
        ...parsed,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses berkas kunci jawaban';
      set.status = msg.includes('tidak didukung') || msg.includes('tidak valid') ? 400 : 500;
      return { error: msg };
    }
  }

  /**
   * Perbarui kunci jawaban massal untuk butir soal pilihan ganda pada paket ujian
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async bulkUpdateExamKeys({ params, body, set, getCurrentUser }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Sesi tidak valid' };
      }

      const examId = Number(params?.examId);
      if (!Number.isInteger(examId) || examId <= 0) {
        set.status = 400;
        return { error: 'ID paket ujian tidak valid' };
      }

      const [exam] = await cbtDb.select().from(cbtExams).where(eq(cbtExams.id, examId)).limit(1);
      if (!exam) {
        set.status = 404;
        return { error: 'Paket ujian tidak ditemukan' };
      }

      if (!isSuperAdminOrAdmin(user)) {
        let isBankOwner = false;
        if (exam.bankId) {
          const [bank] = await cbtDb
            .select({ ownerUserId: cbtQuestionBanks.ownerUserId })
            .from(cbtQuestionBanks)
            .where(eq(cbtQuestionBanks.id, exam.bankId))
            .limit(1);
          isBankOwner = bank?.ownerUserId === user.id;
        }
        if (exam.ownerUserId !== user.id && !isBankOwner) {
          set.status = 403;
          return { error: 'Akses ditolak: Anda bukan pemilik paket ujian ini.' };
        }
      }

      const [usedSchedule] = await cbtDb
        .select({ id: cbtSchedules.id, namaSesi: cbtSchedules.namaSesi })
        .from(cbtSchedules)
        .where(eq(cbtSchedules.examId, examId))
        .limit(1);

      const [usedPackage] = await cbtDb
        .select({ id: cbtScheduleExams.id, namaSesi: cbtSchedules.namaSesi })
        .from(cbtScheduleExams)
        .innerJoin(cbtSchedules, eq(cbtScheduleExams.scheduleId, cbtSchedules.id))
        .where(eq(cbtScheduleExams.examId, examId))
        .limit(1);

      const conflictingSchedule = usedSchedule ?? usedPackage;

      if (conflictingSchedule) {
        set.status = 400;
        return {
          error: `Paket soal sudah digunakan pada sesi ujian '${conflictingSchedule.namaSesi}'. Perubahan kunci jawaban massal dikunci untuk menjaga integritas ujian.`,
        };
      }

      const { updates } = body as { updates: Array<{ questionId: number; correctLabels: string[] }> };
      const dedupedMap = new Map<number, string[]>();
      for (const upd of updates) {
        dedupedMap.set(upd.questionId, upd.correctLabels);
      }

      const examQuestionRows = await cbtDb
        .select({
          questionId: cbtExamQuestions.questionId,
          examBobot: cbtExamQuestions.bobot,
          tipeSoal: cbtQuestions.tipeSoal,
          bobotDefault: cbtQuestions.bobotDefault,
        })
        .from(cbtExamQuestions)
        .innerJoin(cbtQuestions, eq(cbtExamQuestions.questionId, cbtQuestions.id))
        .where(eq(cbtExamQuestions.examId, examId));

      const examQuestionMap = new Map(examQuestionRows.map((row) => [row.questionId, row]));
      const validChoiceTypes = new Set(['SINGLE_CHOICE', 'TRUE_FALSE', 'MULTIPLE_CHOICE']);
      const targetQuestionIds = Array.from(dedupedMap.keys()).filter((qId) => {
        const meta = examQuestionMap.get(qId);
        return Boolean(meta && validChoiceTypes.has(meta.tipeSoal));
      });

      let updatedCount = 0;
      let skippedCount = dedupedMap.size - targetQuestionIds.length;

      if (targetQuestionIds.length > 0) {
        await cbtDb.transaction(async (tx) => {
          const allOptions = await tx
            .select()
            .from(cbtQuestionOptions)
            .where(inArray(cbtQuestionOptions.questionId, targetQuestionIds));

          const optionsByQuestion = new Map<number, typeof allOptions>();
          for (const opt of allOptions) {
            const list = optionsByQuestion.get(opt.questionId) ?? [];
            list.push(opt);
            optionsByQuestion.set(opt.questionId, list);
          }

          for (const qId of targetQuestionIds) {
            const meta = examQuestionMap.get(qId);
            const opts = optionsByQuestion.get(qId) ?? [];
            const requestedRaw = dedupedMap.get(qId) ?? [];
            if (!meta || opts.length === 0) {
              skippedCount++;
              continue;
            }

            const existingLabelSet = new Set(opts.map((o) => o.label.toUpperCase()));
            const matchedLabels = requestedRaw
              .map((l) => l.trim().toUpperCase())
              .filter((l) => existingLabelSet.has(l));
            if (matchedLabels.length === 0) {
              skippedCount++;
              continue;
            }

            const targetSet =
              meta.tipeSoal === 'MULTIPLE_CHOICE' ? new Set(matchedLabels) : new Set([matchedLabels[0]]);
            const rawWeight = Number(meta.examBobot ?? meta.bobotDefault ?? 1);
            const weightStr = (Number.isFinite(rawWeight) ? rawWeight : 1).toFixed(2);

            const winningIds: number[] = [];
            const losingIds: number[] = [];
            for (const opt of opts) {
              if (targetSet.has(opt.label.toUpperCase())) {
                winningIds.push(opt.id);
              } else {
                losingIds.push(opt.id);
              }
            }

            if (winningIds.length > 0) {
              await tx
                .update(cbtQuestionOptions)
                .set({ isCorrect: true, scoreWeight: weightStr })
                .where(inArray(cbtQuestionOptions.id, winningIds));
            }
            if (losingIds.length > 0) {
              await tx
                .update(cbtQuestionOptions)
                .set({ isCorrect: false, scoreWeight: '0.00' })
                .where(inArray(cbtQuestionOptions.id, losingIds));
            }

            updatedCount++;
          }
        });
      }

      return {
        success: true,
        message: `Berhasil memperbarui kunci jawaban untuk ${updatedCount} butir soal.`,
        updatedCount,
        skippedCount,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal memperbarui kunci jawaban massal' };
    }
  }
}
