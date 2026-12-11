import { t } from 'elysia';

export const cbtUnlockParticipantSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.Optional(t.String()),
});

export const cbtResumeSubmittedSchema = t.Object({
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

export const cbtPauseIdleSchema = t.Optional(
  t.Object({
    idleThresholdSeconds: t.Optional(t.Integer({ minimum: 15, maximum: 600 })),
    reason: t.Optional(t.String()),
  }),
);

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

export const cbtGeneratePinsSchema = t.Object({
  target: t.Optional(t.Union([t.Literal('NON_SIMAK'), t.Literal('ALL'), t.Literal('UNASSIGNED_ONLY')])),
  overwriteExisting: t.Optional(t.Boolean()),
  pinLength: t.Optional(t.Numeric()),
});

export const cbtResetAttemptSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.String({ minLength: 3 }),
});

export const cbtResetDeviceSchema = t.Object({
  attemptId: t.Numeric(),
  reason: t.Optional(t.String()),
});

/**
 * Aksi massal peserta dari Live Proctor. Menggunakan endpoint generik agar
 * penambahan aksi baru tidak memerlukan route baru. Maksimal 50 ID per request
 * (frontend mengirim per chunk 25).
 */
export const cbtBulkParticipantActionSchema = t.Object({
  action: t.Union([
    t.Literal('UNLOCK'),
    t.Literal('RESUME'),
    t.Literal('PAUSE'),
    t.Literal('FORCE_SUBMIT'),
    t.Literal('EXTRA_TIME'),
    t.Literal('RESET_DEVICE'),
    t.Literal('RESET_ATTEMPT'),
    t.Literal('RESUME_SUBMITTED'),
    t.Literal('REMOVE_PARTICIPANT'),
  ]),
  attemptIds: t.Optional(t.Array(t.Numeric(), { maxItems: 50 })),
  participantIds: t.Optional(t.Array(t.Numeric(), { maxItems: 50 })),
  extraMinutes: t.Optional(t.Integer({ minimum: 1, maximum: 180 })),
  freezeTimer: t.Optional(t.Boolean()),
  reason: t.Optional(t.String({ maxLength: 500 })),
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

export const cbtBatchGradeEssaysSchema = t.Object({
  items: t.Array(
    t.Object({
      attemptAnswerId: t.Numeric(),
      score: t.Numeric({ minimum: 0 }),
      feedback: t.Optional(t.String()),
    }),
    { maxItems: 500 },
  ),
});

export const cbtSyncScoreSchema = t.Object({
  targetType: t.Optional(t.Union([t.Literal('AKADEMIK'), t.Literal('PMB'), t.Literal('AUTO')])),
  targetScale: t.Optional(t.Union([t.Literal('AUTO'), t.Literal('0-10'), t.Literal('0-100')])),
  kelasKuliahId: t.Optional(t.Numeric()),
  komponenNilaiId: t.Optional(t.Numeric()),
  subKomponenNilaiId: t.Optional(t.Numeric()),
  componentId: t.Optional(t.Numeric()),
  subComponentId: t.Optional(t.Numeric()),
  selectionComponentId: t.Optional(t.Numeric()),
  createNewComponent: t.Optional(t.Boolean()),
  newComponentName: t.Optional(t.String()),
  createNewSubComponent: t.Optional(t.Boolean()),
  newSubComponentName: t.Optional(t.String()),
  useHighestAggregation: t.Optional(t.Boolean()),
});

export const cbtProctorSettingsSchema = t.Optional(
  t.Object({
    allowedBrowsers: t.Optional(t.Array(t.String())),
    blockMobile: t.Optional(t.Boolean()),
    maxCheatViolations: t.Optional(t.Numeric({ minimum: 0, maximum: 20 })),
    requireFullscreen: t.Optional(t.Boolean()),
    disableRightClick: t.Optional(t.Boolean()),
    preventAppSwitch: t.Optional(t.Boolean()),
    preventScreenCapture: t.Optional(t.Boolean()),
    requireCamera: t.Optional(t.Boolean()),
    forceLightMode: t.Optional(t.Boolean()),
    isAssignmentMode: t.Optional(t.Boolean()),
    deadlineOnly: t.Optional(t.Boolean()),
    proctorPasscode: t.Optional(t.String()),
    autoFreezeIdleTimer: t.Optional(t.Boolean()),
    idleThresholdSeconds: t.Optional(t.Integer({ minimum: 15, maximum: 600 })),
  }),
);

export const cbtUpdateScheduleSettingsSchema = t.Object({
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
  waktuMulai: t.Optional(t.String()),
  waktuSelesai: t.Optional(t.Union([t.String(), t.Null()])),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  nilaiMax: t.Optional(t.Union([t.Numeric({ minimum: 1, maximum: 100 }), t.Null()])),
  hasilDirilis: t.Optional(t.Union([t.Boolean(), t.Null()])),
  batasGabungMenit: t.Optional(t.Numeric({ minimum: 0, maximum: 180 })),
  proctorSettings: cbtProctorSettingsSchema,
});

export const cbtCreateExamSchema = t.Object({
  kodeUjian: t.Optional(t.String({ minLength: 2, maxLength: 50 })),
  kode: t.Optional(t.String({ minLength: 2, maxLength: 50 })),
  judul: t.String({ minLength: 2, maxLength: 255 }),
  deskripsi: t.Optional(t.Union([t.String(), t.Null()])),
  kategori: t.Optional(t.String()),
  contextType: t.Optional(
    t.Union([t.Literal('AKADEMIK'), t.Literal('PMB'), t.Literal('PELATIHAN'), t.Literal('REKRUTMEN')]),
  ),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
  shuffleQuestions: t.Optional(t.Boolean()),
  shuffleOptions: t.Optional(t.Boolean()),
  maxCheatViolations: t.Optional(t.Numeric({ minimum: 1, maximum: 20 })),
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  mataKuliahId: t.Optional(t.Numeric()),
  programStudiId: t.Optional(t.Numeric()),
});

export const cbtUpdateExamSchema = t.Object({
  judul: t.Optional(t.String({ minLength: 2, maxLength: 255 })),
  deskripsi: t.Optional(t.Union([t.String(), t.Null()])),
  kategori: t.Optional(t.String()),
  contextType: t.Optional(
    t.Union([t.Literal('AKADEMIK'), t.Literal('PMB'), t.Literal('PELATIHAN'), t.Literal('REKRUTMEN')]),
  ),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
  shuffleQuestions: t.Optional(t.Boolean()),
  shuffleOptions: t.Optional(t.Boolean()),
  maxCheatViolations: t.Optional(t.Numeric({ minimum: 1, maximum: 20 })),
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  mataKuliahId: t.Optional(t.Numeric()),
  programStudiId: t.Optional(t.Numeric()),
});

export const cbtUpsertQuestionSchema = t.Object({
  tipeSoal: t.Union([
    t.Literal('SINGLE_CHOICE'),
    t.Literal('WEIGHTED_CHOICE'),
    t.Literal('MULTIPLE_CHOICE'),
    t.Literal('TRUE_FALSE'),
    t.Literal('SHORT_ANSWER'),
    t.Literal('ESSAY'),
    t.Literal('PILIHAN_GANDA'),
    t.Literal('ESAI'),
    t.Literal('ISIAN_SINGKAT'),
  ]),
  tingkatKesulitan: t.Optional(t.Union([t.Literal('MUDAH'), t.Literal('SEDANG'), t.Literal('SULIT')])),
  pertanyaanMarkdown: t.Optional(t.String()),
  pertanyaan: t.Optional(t.String()),
  bobot: t.Optional(t.Numeric({ minimum: 0.1, maximum: 100 })),
  kunciIsianSingkat: t.Optional(t.Union([t.Array(t.String()), t.String(), t.Null()])),
  scoringMode: t.Optional(t.Union([t.Literal('NORMAL'), t.Literal('ALL_CORRECT'), t.Literal('VOID')])),
  shuffleOptionsOverride: t.Optional(t.Union([t.Boolean(), t.Null()])),
  orderPinned: t.Optional(t.Boolean()),
  kunciJawaban: t.Optional(t.Union([t.String(), t.Null()])),
  pedomanPenskoranMarkdown: t.Optional(t.Union([t.String(), t.Null()])),
  rubrikPenskoran: t.Optional(t.Union([t.String(), t.Null()])),
  topicId: t.Optional(t.Union([t.Numeric(), t.Null()])),
  passageId: t.Optional(t.Union([t.Numeric(), t.Null()])),
  opsi: t.Optional(
    t.Array(
      t.Object({
        label: t.String({ maxLength: 10 }),
        teksMarkdown: t.Optional(t.String()),
        text: t.Optional(t.String()),
        isCorrect: t.Optional(t.Boolean()),
        scoreWeight: t.Optional(t.Numeric()),
      }),
    ),
  ),
});

export const cbtCreateTopicSchema = t.Object({
  namaTopik: t.String({ minLength: 2, maxLength: 255 }),
  deskripsi: t.Optional(t.Union([t.String(), t.Null()])),
});

export const cbtUpdateExamSectionsSchema = t.Object({
  enabled: t.Boolean(),
  /** Izinkan peserta berpindah bebas antar kelompok (maju/kembali). */
  allowNavigation: t.Optional(t.Boolean()),
  sections: t.Array(
    t.Object({
      sectionKey: t.String({ minLength: 1, maxLength: 80 }),
      durasiMenit: t.Optional(t.Union([t.Number({ minimum: 0, maximum: 600 }), t.Null()])),
      urutan: t.Integer({ minimum: 1 }),
    }),
    { maxItems: 100 },
  ),
});

export const cbtCreatePassageSchema = t.Object({
  judul: t.String({ minLength: 2, maxLength: 255 }),
  kontenMarkdown: t.String({ minLength: 5 }),
  audioUrl: t.Optional(t.Union([t.String(), t.Null()])),
});

export const cbtSchedulePackageSchema = t.Object({
  examId: t.Numeric(),
  label: t.Optional(t.Union([t.String(), t.Null()])),
  durasiMenit: t.Optional(t.Union([t.Numeric(), t.Null()])),
  passingGrade: t.Optional(t.Union([t.Numeric(), t.Null()])),
  resultVisibility: t.Optional(t.Union([t.String(), t.Null()])),
  shuffleQuestions: t.Optional(t.Union([t.Boolean(), t.Null()])),
  shuffleOptions: t.Optional(t.Union([t.Boolean(), t.Null()])),
});

export const cbtCreateScheduleSchema = t.Object({
  examId: t.Numeric(),
  /**
   * Paket soal sesi multi-paket. WAJIB didaftarkan di schema: Elysia membuang
   * properti yang tidak dikenal sehingga paket tidak pernah sampai ke service.
   */
  packages: t.Optional(t.Array(cbtSchedulePackageSchema)),
  namaSesi: t.String({ minLength: 3, maxLength: 255 }),
  ruangan: t.Optional(t.String()),
  waktuMulai: t.String(),
  waktuSelesai: t.Optional(t.Union([t.String(), t.Null()])),
  modePelaksanaan: t.Optional(t.Union([t.Literal('SERENTAK'), t.Literal('MANDIRI'), t.Literal('PENUGASAN')])),
  tokenRuang: t.Optional(t.String()),
  statusSesi: t.Optional(
    t.Union([t.Literal('TERJADWAL'), t.Literal('BERLANGSUNG'), t.Literal('SELESAI'), t.Literal('DITUTUP')]),
  ),
  kelasKuliahId: t.Optional(t.Numeric()),
  komponenNilaiId: t.Optional(t.Numeric()),
  subKomponenNilaiId: t.Optional(t.Numeric()),
  autoEnrollClass: t.Optional(t.Boolean()),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  nilaiMax: t.Optional(t.Union([t.Numeric({ minimum: 1, maximum: 100 }), t.Null()])),
  hasilDirilis: t.Optional(t.Union([t.Boolean(), t.Null()])),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
  shuffleQuestions: t.Optional(t.Boolean()),
  shuffleOptions: t.Optional(t.Boolean()),
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  proctorSettings: cbtProctorSettingsSchema,
  proctorUserIds: t.Optional(t.Array(t.Numeric())),
  proctorPasscode: t.Optional(t.String()),
});

export const cbtUpdateScheduleSchema = t.Object({
  examId: t.Optional(t.Numeric()),
  /** Daftar paket sesi; lihat catatan pada `cbtCreateScheduleSchema.packages`. */
  packages: t.Optional(t.Array(cbtSchedulePackageSchema)),
  namaSesi: t.Optional(t.String({ minLength: 3, maxLength: 255 })),
  ruangan: t.Optional(t.String()),
  waktuMulai: t.Optional(t.String()),
  waktuSelesai: t.Optional(t.Union([t.String(), t.Null()])),
  modePelaksanaan: t.Optional(t.Union([t.Literal('SERENTAK'), t.Literal('MANDIRI'), t.Literal('PENUGASAN')])),
  tokenRuang: t.Optional(t.String()),
  statusSesi: t.Optional(
    t.Union([t.Literal('TERJADWAL'), t.Literal('BERLANGSUNG'), t.Literal('SELESAI'), t.Literal('DITUTUP')]),
  ),
  kelasKuliahId: t.Optional(t.Numeric()),
  komponenNilaiId: t.Optional(t.Numeric()),
  subKomponenNilaiId: t.Optional(t.Numeric()),
  durasiMenit: t.Optional(t.Numeric({ minimum: 1, maximum: 600 })),
  nilaiMax: t.Optional(t.Union([t.Numeric({ minimum: 1, maximum: 100 }), t.Null()])),
  hasilDirilis: t.Optional(t.Union([t.Boolean(), t.Null()])),
  passingGrade: t.Optional(t.Numeric({ minimum: 0, maximum: 100 })),
  shuffleQuestions: t.Optional(t.Boolean()),
  shuffleOptions: t.Optional(t.Boolean()),
  resultVisibility: t.Optional(t.Union([t.Literal('IMMEDIATE'), t.Literal('AFTER_SESSION_END'), t.Literal('HIDDEN')])),
  proctorSettings: cbtProctorSettingsSchema,
  proctorUserIds: t.Optional(t.Array(t.Numeric())),
  proctorPasscode: t.Optional(t.String()),
});

export const cbtSyncScheduleProctorsSchema = t.Object({
  proctorUserIds: t.Array(t.Numeric()),
  proctorPasscode: t.Optional(t.String()),
});

export const cbtJoinProctorSchema = t.Object({
  passcode: t.String({ minLength: 3 }),
  scheduleId: t.Optional(t.Numeric()),
});

export const cbtCreateFollowUpScheduleSchema = t.Object({
  namaSesi: t.Optional(t.String({ minLength: 3, maxLength: 255 })),
  sessionType: t.Optional(t.Union([t.Literal('REGULAR'), t.Literal('REMEDIAL'), t.Literal('SUSULAN')])),
  /** Paket soal pilihan; kosong = warisi seluruh paket sesi induk. */
  packages: t.Optional(t.Array(cbtSchedulePackageSchema)),
  waktuMulai: t.String(),
  waktuSelesai: t.Optional(t.Union([t.String(), t.Null()])),
  ruangan: t.Optional(t.String()),
  modePelaksanaan: t.Optional(t.Union([t.Literal('SERENTAK'), t.Literal('MANDIRI'), t.Literal('PENUGASAN')])),
  participantFilter: t.Optional(
    t.Union([
      t.Literal('NOT_ATTEMPTED'),
      t.Literal('UNATTEMPTED_ONLY'),
      t.Literal('FAILED_ONLY'),
      t.Literal('NOT_ATTEMPTED_OR_FAILED'),
      t.Literal('ALL_PARTICIPANTS'),
      t.Literal('CUSTOM'),
    ]),
  ),
  targetFilter: t.Optional(t.String()),
  customParticipantIds: t.Optional(t.Array(t.Numeric())),
  proctorUserIds: t.Optional(t.Array(t.Numeric())),
  proctorPasscode: t.Optional(t.String()),
});

export const cbtParticipantProctorOverrideSchema = t.Object({
  participantIds: t.Array(t.Numeric()),
  bypassCamera: t.Optional(t.Boolean()),
  bypassBrowser: t.Optional(t.Boolean()),
  bypassDevice: t.Optional(t.Boolean()),
  enabled: t.Optional(t.Boolean()),
  reason: t.Optional(t.String()),
});

export const cbtRegradeSchema = t.Optional(
  t.Object({
    grantFullPointsToAllQuestionIds: t.Optional(t.Array(t.Numeric())),
    reason: t.Optional(t.String()),
  }),
);

export const cbtBulkUpdateQuestionWeightsSchema = t.Object({
  mode: t.Union([t.Literal('UNIFORM'), t.Literal('DISTRIBUTE_TOTAL'), t.Literal('CUSTOM')]),
  bobot: t.Optional(t.Numeric({ minimum: 0.01, maximum: 1000 })),
  totalTargetScore: t.Optional(t.Numeric({ minimum: 1, maximum: 10000 })),
  questionIds: t.Optional(t.Array(t.Numeric())),
  items: t.Optional(
    t.Array(
      t.Object({
        questionId: t.Numeric(),
        bobot: t.Numeric({ minimum: 0.01, maximum: 1000 }),
      }),
    ),
  ),
});

export const cbtBulkUpdateQuestionShuffleOptionsSchema = t.Object({
  mode: t.Union([t.Literal('INHERIT'), t.Literal('SHUFFLE'), t.Literal('FIXED')]),
  questionIds: t.Optional(t.Array(t.Numeric())),
});

export const cbtBulkUpdateQuestionOrderPinnedSchema = t.Object({
  pinned: t.Boolean(),
  questionIds: t.Optional(t.Array(t.Numeric())),
});

export const cbtBulkReorderQuestionsSchema = t.Object({
  questionIds: t.Array(t.Numeric(), { minItems: 1, maxItems: 500 }),
  targetPosition: t.Numeric({ minimum: 1, maximum: 10000 }),
});

export const cbtBulkDeleteQuestionsSchema = t.Object({
  questionIds: t.Array(t.Numeric({ minimum: 1 }), { minItems: 1, maxItems: 500 }),
});
