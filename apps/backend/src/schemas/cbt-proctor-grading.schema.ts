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
  attemptId: t.Optional(t.Numeric()),
  reason: t.Optional(t.String()),
});

export const cbtPauseExamSchema = t.Object({
  attemptId: t.Optional(t.Numeric()),
  reason: t.Optional(t.String()),
  freezeTimer: t.Optional(t.Boolean()),
});

export const cbtResumeExamSchema = t.Object({
  attemptId: t.Optional(t.Numeric()),
  reason: t.Optional(t.String()),
});

export const cbtRegenerateTokenSchema = t.Object({
  customToken: t.Optional(t.String()),
});

export const cbtAddParticipantSchema = t.Object({
  nomorPeserta: t.String({ minLength: 1 }),
  namaLengkap: t.String({ minLength: 1 }),
  participantType: t.Optional(t.Union([t.Literal('MAHASISWA'), t.Literal('PMB'), t.Literal('EXTERNAL')])),
  email: t.Optional(t.String()),
  instansiAtauProdi: t.Optional(t.String()),
  mahasiswaId: t.Optional(t.Numeric()),
});

export const cbtBulkAddParticipantsSchema = t.Object({
  sourceType: t.Optional(t.Union([t.Literal('MANUAL_LIST'), t.Literal('KELAS_KULIAH'), t.Literal('RAW_TEXT')])),
  kelasKuliahId: t.Optional(t.Numeric()),
  rawText: t.Optional(t.String()),
  participants: t.Optional(
    t.Array(
      t.Object({
        nomorPeserta: t.String(),
        namaLengkap: t.Optional(t.String()),
        email: t.Optional(t.String()),
        instansiAtauProdi: t.Optional(t.String()),
        participantType: t.Optional(t.Union([t.Literal('MAHASISWA'), t.Literal('PMB'), t.Literal('EXTERNAL')])),
      }),
    ),
  ),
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
  waktuMulai: t.Optional(t.String()),
  waktuSelesai: t.Optional(t.String()),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  batasGabungMenit: t.Optional(t.Numeric({ minimum: 0, maximum: 180 })),
});
