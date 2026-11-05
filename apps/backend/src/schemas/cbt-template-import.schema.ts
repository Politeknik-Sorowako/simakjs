import { t } from 'elysia';

export const cbtTemplateDownloadParams = t.Object({
  format: t.Union([t.Literal('docx'), t.Literal('markdown'), t.Literal('csv')]),
});

export const cbtImportUploadBody = t.Object({
  bankId: t.Numeric(),
  file: t.File({
    maxSize: '25m',
  }),
});

export const cbtImportBatchSaveBody = t.Object({
  bankId: t.Integer(),
  questions: t.Array(
    t.Object({
      tipeSoal: t.Union([
        t.Literal('SINGLE_CHOICE'),
        t.Literal('WEIGHTED_CHOICE'),
        t.Literal('MULTIPLE_CHOICE'),
        t.Literal('TRUE_FALSE'),
        t.Literal('SHORT_ANSWER'),
        t.Literal('ESSAY'),
      ]),
      tingkatKesulitan: t.Union([t.Literal('MUDAH'), t.Literal('SEDANG'), t.Literal('SULIT')]),
      bobot: t.Number({ minimum: 0 }),
      subCpmk: t.Optional(t.String()),
      topik: t.Optional(t.String()),
      pertanyaanMarkdown: t.String({ minLength: 1 }),
      mediaUrl: t.Optional(t.String()),
      opsi: t.Array(
        t.Object({
          label: t.String({ minLength: 1, maxLength: 10 }),
          teksMarkdown: t.String(),
          isCorrect: t.Boolean(),
          scoreWeight: t.Number(),
          mediaUrl: t.Optional(t.String()),
        }),
      ),
      kunciIsianSingkat: t.Optional(t.Array(t.String())),
      pedomanPenskoranMarkdown: t.Optional(t.String()),
    }),
  ),
});
