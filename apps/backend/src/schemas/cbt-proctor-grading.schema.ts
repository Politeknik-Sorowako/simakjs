import { t } from 'elysia';

export const cbtUnlockParticipantSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.Optional(t.String()),
});

export const cbtAddExtraTimeSchema = t.Object({
  attemptId: t.Optional(t.Numeric()),
  extraMinutes: t.Integer({ minimum: 1, maximum: 180 }),
  reason: t.Optional(t.String()),
});

export const cbtForceSubmitSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.Optional(t.String()),
});

export const cbtResetAttemptSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.String({ minLength: 3 }),
});

export const cbtGradeEssaySchema = t.Object({
  attemptAnswerId: t.Numeric(),
  score: t.Numeric({ minimum: 0 }),
  feedback: t.Optional(t.String()),
});

export const cbtBatchGradeEssaySchema = t.Object({
  scheduleId: t.Numeric(),
  grades: t.Array(
    t.Object({
      attemptAnswerId: t.Numeric(),
      score: t.Numeric({ minimum: 0 }),
      feedback: t.Optional(t.String()),
    }),
  ),
});

export const cbtSyncScoreSchema = t.Object({
  targetType: t.Optional(t.Union([t.Literal('AKADEMIK'), t.Literal('PMB'), t.Literal('AUTO')])),
  komponenNilaiId: t.Optional(t.Numeric()),
  subKomponenNilaiId: t.Optional(t.Numeric()),
  selectionComponentId: t.Optional(t.Numeric()),
  createNewComponent: t.Optional(t.Boolean()),
  newComponentName: t.Optional(t.String()),
});

export const cbtUpdateScheduleSettingsSchema = t.Object({
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
});
