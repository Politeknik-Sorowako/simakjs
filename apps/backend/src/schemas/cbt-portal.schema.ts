import { t } from 'elysia';

export const cbtPortalLoginSchema = {
  body: t.Object({
    identifier: t.Optional(t.String()),
    nomorPeserta: t.Optional(t.String()),
    passwordOrPin: t.Optional(t.String()),
    accessPin: t.Optional(t.String()),
    tokenRuang: t.String({ minLength: 4, maxLength: 10, error: 'Token ruang ujian wajib diisi (4-10 karakter)' }),
    simakUserId: t.Optional(t.Number()),
    deviceFingerprint: t.Optional(t.String()),
  }),
};

export const cbtPortalAnswerItemSchema = t.Object({
  questionId: t.Number({ error: 'Question ID wajib diisi' }),
  selectedOptionIds: t.Optional(t.Array(t.Number())),
  answerText: t.Optional(t.String()),
  isDoubtful: t.Optional(t.Boolean()),
});

export const cbtPortalAnswerSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    questionId: t.Number({ error: 'Question ID wajib diisi' }),
    selectedOptionIds: t.Optional(t.Array(t.Number())),
    answerText: t.Optional(t.String()),
    isDoubtful: t.Optional(t.Boolean()),
  }),
};

export const cbtPortalBatchAnswerSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    answers: t.Array(cbtPortalAnswerItemSchema, {
      minItems: 1,
      maxItems: 200,
      error: 'Daftar jawaban batch tidak valid',
    }),
  }),
};

export const cbtPortalHeartbeatSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    cheatEvent: t.Optional(
      t.Object({
        eventType: t.Union([
          t.Literal('TAB_SWITCH'),
          t.Literal('WINDOW_BLUR'),
          t.Literal('EXIT_FULLSCREEN'),
          t.Literal('COPY_PASTE'),
          t.Literal('DEVTOOLS'),
          t.Literal('MULTI_DEVICE_ATTEMPT'),
        ]),
        keterangan: t.String(),
        metadata: t.Optional(t.Record(t.String(), t.Any())),
      }),
    ),
    webcamSnapshot: t.Optional(t.String()),
  }),
};

export const cbtPortalFinishSchema = {
  body: t.Object({
    attemptId: t.Number({ error: 'Attempt ID wajib diisi' }),
    answers: t.Optional(t.Array(cbtPortalAnswerItemSchema, { maxItems: 200 })),
  }),
};
