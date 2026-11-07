import { eq, sql } from 'drizzle-orm';
import {
  cbtExamQuestions,
  cbtExams,
  cbtQuestionBanks,
  cbtQuestionOptions,
  cbtQuestions,
  cbtQuestionTopics,
  cbtSchedules,
} from '../models/cbt-schema';
import { CbtTemplateImportService, type ParsedQuestionItem } from '../services/cbt-template-import.service';
import { cbtDb } from '../utils/cbt-db';
import { isSuperAdminOrAdmin } from '../utils/role';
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

      if (usedSchedule) {
        set.status = 400;
        return {
          error: `Paket soal terkait bank ini sudah digunakan pada sesi ujian '${usedSchedule.namaSesi}'. Penambahan butir soal baru via impor dikunci untuk menjaga integritas ujian. Silakan gunakan fitur 'Duplikat Paket Soal' jika ingin membuat versi baru.`,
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
}
