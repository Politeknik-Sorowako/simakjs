import { Elysia, t } from 'elysia';
import { CbtProctorGradingController } from '../controllers/cbt-proctor-grading.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  cbtAddExtraTimeSchema,
  cbtAddParticipantSchema,
  cbtBulkAddParticipantsSchema,
  cbtBulkDeleteQuestionsSchema,
  cbtBulkParticipantActionSchema,
  cbtBulkReorderQuestionsSchema,
  cbtBulkUpdateQuestionOrderPinnedSchema,
  cbtBulkUpdateQuestionShuffleOptionsSchema,
  cbtBulkUpdateQuestionWeightsSchema,
  cbtCreateExamSchema,
  cbtCreateFollowUpScheduleSchema,
  cbtCreatePassageSchema,
  cbtCreateScheduleSchema,
  cbtCreateTopicSchema,
  cbtForceSubmitSchema,
  cbtGeneratePinsSchema,
  cbtGradeEssaySchema,
  cbtJoinProctorSchema,
  cbtParticipantProctorOverrideSchema,
  cbtPauseExamSchema,
  cbtPauseIdleSchema,
  cbtRegenerateTokenSchema,
  cbtRegradeSchema,
  cbtResetAttemptSchema,
  cbtResetDeviceSchema,
  cbtResumeExamSchema,
  cbtResumeSubmittedSchema,
  cbtSyncScheduleProctorsSchema,
  cbtSyncScoreSchema,
  cbtUnlockParticipantSchema,
  cbtUpdateExamSchema,
  cbtUpdateExamSectionsSchema,
  cbtUpdateScheduleSchema,
  cbtUpdateScheduleSettingsSchema,
  cbtUpsertQuestionSchema,
} from '../schemas/cbt-proctor-grading.schema';

export const cbtProctorGradingRoutes = new Elysia({ prefix: '/cbt' })
  .use(authMiddleware)
  // 0. Manajemen Jadwal Sesi CBT
  .get('/schedules', CbtProctorGradingController.getAllSchedules)
  .post('/schedules', CbtProctorGradingController.createSchedule, {
    body: cbtCreateScheduleSchema,
  })
  .put('/schedules/:scheduleId', CbtProctorGradingController.updateSchedule, {
    body: cbtUpdateScheduleSchema,
  })
  .delete('/schedules/:scheduleId', CbtProctorGradingController.deleteSchedule)
  .patch('/schedules/:scheduleId/settings', CbtProctorGradingController.updateScheduleSettings, {
    body: cbtUpdateScheduleSettingsSchema,
  })
  .post('/schedules/:scheduleId/followup', CbtProctorGradingController.createFollowUpSchedule, {
    body: cbtCreateFollowUpScheduleSchema,
  })
  .post('/schedules/:scheduleId/regrade', CbtProctorGradingController.regradeSchedule, {
    body: cbtRegradeSchema,
  })

  // Manajemen & Akses Pengawas Ruang (Proctor)
  .get('/proctor-candidates', CbtProctorGradingController.getProctorCandidates)
  .get('/schedules/:scheduleId/proctors', CbtProctorGradingController.getScheduleProctors)
  .put('/schedules/:scheduleId/proctors', CbtProctorGradingController.syncScheduleProctors, {
    body: cbtSyncScheduleProctorsSchema,
  })
  .post('/schedules/join-proctor', CbtProctorGradingController.joinScheduleAsProctor, {
    body: cbtJoinProctorSchema,
  })

  // 1. Paket & Bank Soal CBT
  .get('/exams', CbtProctorGradingController.getAllExams)
  .post('/exams', CbtProctorGradingController.createExam, {
    body: cbtCreateExamSchema,
  })
  .put('/exams/:examId', CbtProctorGradingController.updateExam, {
    body: cbtUpdateExamSchema,
  })
  .delete('/exams/:examId', CbtProctorGradingController.deleteExam)
  .post('/exams/:examId/duplicate', CbtProctorGradingController.duplicateExam)
  .post('/exams/:examId/regrade', CbtProctorGradingController.regradeExam, {
    body: cbtRegradeSchema,
  })
  .get('/exams/:examId/questions', CbtProctorGradingController.getExamQuestions)
  .put('/exams/:examId/questions/bulk-weights', CbtProctorGradingController.bulkUpdateQuestionWeights, {
    body: cbtBulkUpdateQuestionWeightsSchema,
  })
  .put('/exams/:examId/questions/bulk-shuffle-options', CbtProctorGradingController.bulkUpdateQuestionShuffleOptions, {
    body: cbtBulkUpdateQuestionShuffleOptionsSchema,
  })
  .put('/exams/:examId/questions/bulk-order-pinned', CbtProctorGradingController.bulkUpdateQuestionOrderPinned, {
    body: cbtBulkUpdateQuestionOrderPinnedSchema,
  })
  .put('/exams/:examId/questions/bulk-reorder', CbtProctorGradingController.bulkReorderExamQuestions, {
    body: cbtBulkReorderQuestionsSchema,
  })
  .post('/exams/:examId/questions/bulk-delete', CbtProctorGradingController.bulkDeleteExamQuestions, {
    body: cbtBulkDeleteQuestionsSchema,
  })
  .post('/exams/:examId/questions', CbtProctorGradingController.saveExamQuestion, {
    body: cbtUpsertQuestionSchema,
  })
  .put('/exams/:examId/questions/:questionId', CbtProctorGradingController.saveExamQuestion, {
    body: cbtUpsertQuestionSchema,
  })
  .delete('/exams/:examId/questions/:questionId', CbtProctorGradingController.deleteExamQuestion)
  .get('/exams/:examId/topics', CbtProctorGradingController.getExamTopics)
  .post('/exams/:examId/topics', CbtProctorGradingController.createExamTopic, {
    body: cbtCreateTopicSchema,
  })
  .get('/exams/:examId/sections', CbtProctorGradingController.getExamSections)
  .put('/exams/:examId/sections', CbtProctorGradingController.updateExamSections, {
    body: cbtUpdateExamSectionsSchema,
  })
  .post('/exams/:examId/uploads', CbtProctorGradingController.uploadExamContentAsset, {
    body: t.Object({ file: t.File() }),
  })
  .get('/exams/:examId/passages', CbtProctorGradingController.getExamPassages)
  .post('/exams/:examId/passages', CbtProctorGradingController.createExamPassage, {
    body: cbtCreatePassageSchema,
  })
  .get('/exams/:examId/print-data', CbtProctorGradingController.getExamPrintPackage)

  // 2. Mahasiswa & Target Akademik
  .get('/student/sessions', CbtProctorGradingController.getStudentSessions)
  .get('/student-candidates', CbtProctorGradingController.getStudentCandidates, {
    query: t.Optional(
      t.Object({
        q: t.Optional(t.String()),
      }),
    ),
  })
  .get('/academic-targets', CbtProctorGradingController.getAcademicTargets, {
    query: t.Optional(
      t.Object({
        periodeId: t.Optional(t.String()),
        includeKelasId: t.Optional(t.Union([t.String(), t.Number()])),
        q: t.Optional(t.String()),
      }),
    ),
  })
  .get('/academic-periods', CbtProctorGradingController.getAcademicPeriods)

  // 3. Proctor Dashboard & Real-Time Monitoring
  .get('/schedules/:scheduleId/proctor', CbtProctorGradingController.getProctorRoom)
  .post('/schedules/:scheduleId/proctor/unlock', CbtProctorGradingController.unlockParticipant, {
    body: cbtUnlockParticipantSchema,
  })
  .post('/schedules/:scheduleId/proctor/extra-time', CbtProctorGradingController.addExtraTime, {
    body: cbtAddExtraTimeSchema,
  })
  .post('/schedules/:scheduleId/proctor/pause', CbtProctorGradingController.pauseExam, {
    body: cbtPauseExamSchema,
  })
  .post('/schedules/:scheduleId/proctor/pause-idle', CbtProctorGradingController.pauseIdleParticipants, {
    body: cbtPauseIdleSchema,
  })
  .post('/schedules/:scheduleId/proctor/resume', CbtProctorGradingController.resumeExam, {
    body: cbtResumeExamSchema,
  })
  .post('/schedules/:scheduleId/proctor/resume-submitted', CbtProctorGradingController.resumeSubmittedAttempt, {
    body: cbtResumeSubmittedSchema,
  })
  .post('/schedules/:scheduleId/proctor/force-submit', CbtProctorGradingController.forceSubmit, {
    body: cbtForceSubmitSchema,
  })
  .post('/schedules/:scheduleId/proctor/reset-attempt', CbtProctorGradingController.resetAttempt, {
    body: cbtResetAttemptSchema,
  })
  .post('/schedules/:scheduleId/proctor/reset-device', CbtProctorGradingController.resetDevice, {
    body: cbtResetDeviceSchema,
  })
  .post('/schedules/:scheduleId/proctor/bulk-action', CbtProctorGradingController.bulkParticipantAction, {
    body: cbtBulkParticipantActionSchema,
  })
  .get('/schedules/:scheduleId/proctor/attempts/:attemptId/cheat-logs', CbtProctorGradingController.getCheatLogs)
  .post('/schedules/:scheduleId/proctor/regenerate-token', CbtProctorGradingController.regenerateRoomToken, {
    body: cbtRegenerateTokenSchema,
  })
  .post('/schedules/:scheduleId/proctor/participants', CbtProctorGradingController.addParticipant, {
    body: cbtAddParticipantSchema,
  })
  .post('/schedules/:scheduleId/proctor/participants/bulk', CbtProctorGradingController.addParticipantsBulk, {
    body: cbtBulkAddParticipantsSchema,
  })
  .delete('/schedules/:scheduleId/proctor/participants/:participantId', CbtProctorGradingController.removeParticipant)
  // Paket soal sesi (multi-paket) & pemetaan peserta
  .get('/schedules/:scheduleId/packages', CbtProctorGradingController.getSchedulePackages)
  .put('/schedules/:scheduleId/packages', CbtProctorGradingController.updateSchedulePackages, {
    body: t.Object({
      packages: t.Array(
        t.Object({
          examId: t.Number(),
          label: t.Optional(t.Union([t.String(), t.Null()])),
          durasiMenit: t.Optional(t.Union([t.Number(), t.Null()])),
          passingGrade: t.Optional(t.Union([t.Number(), t.String(), t.Null()])),
          resultVisibility: t.Optional(t.Union([t.String(), t.Null()])),
          shuffleQuestions: t.Optional(t.Union([t.Boolean(), t.Null()])),
          shuffleOptions: t.Optional(t.Union([t.Boolean(), t.Null()])),
        }),
      ),
    }),
  })
  .post('/schedules/:scheduleId/participants/assign-exam', CbtProctorGradingController.assignParticipantsExam, {
    body: t.Object({
      participantIds: t.Array(t.Number()),
      examId: t.Optional(t.Union([t.Number(), t.Null()])),
    }),
  })
  .post(
    '/schedules/:scheduleId/participants/assign-exam-by-nomor',
    CbtProctorGradingController.assignParticipantsExamByNomor,
    {
      body: t.Object({
        nomorPeserta: t.Union([t.Array(t.String()), t.String()]),
        examId: t.Optional(t.Union([t.Number(), t.Null()])),
      }),
    },
  )
  .post('/schedules/:scheduleId/participants/generate-pins', CbtProctorGradingController.generateParticipantPins, {
    body: cbtGeneratePinsSchema,
  })
  .get('/schedules/:scheduleId/participants/export-pins', CbtProctorGradingController.exportParticipantPinsCsv)
  .get('/schedules/:scheduleId/participants/cards', CbtProctorGradingController.getParticipantCards)
  .post(
    '/schedules/:scheduleId/participants/proctor-override',
    CbtProctorGradingController.setParticipantProctorOverride,
    {
      body: cbtParticipantProctorOverrideSchema,
    },
  )

  // 4. Grading & Essay Assessment
  .get('/schedules/:scheduleId/essay-graders', CbtProctorGradingController.getEssayGraders)
  .put('/schedules/:scheduleId/essay-graders', CbtProctorGradingController.setEssayGraders, {
    body: t.Object({ userIds: t.Array(t.Numeric()) }),
  })
  .get('/schedules/:scheduleId/grading', CbtProctorGradingController.getGradingOverview)
  .get('/schedules/:scheduleId/grading/essays', CbtProctorGradingController.getPendingEssays)
  .post('/schedules/:scheduleId/grading/essays', CbtProctorGradingController.gradeEssay, {
    body: cbtGradeEssaySchema,
  })
  .get('/schedules/:scheduleId/attempts/:attemptId/review', CbtProctorGradingController.getAttemptReview)
  .get('/schedules/:scheduleId/item-analysis', CbtProctorGradingController.getItemAnalysis, {
    query: t.Optional(
      t.Object({
        examId: t.Optional(t.Union([t.String(), t.Number()])),
      }),
    ),
  })

  // 5. Score Synchronization & Export
  .post('/schedules/:scheduleId/sync-scores', CbtProctorGradingController.syncScores, {
    body: cbtSyncScoreSchema,
  })
  .get('/schedules/:scheduleId/export-scores', CbtProctorGradingController.exportScoresCsv);
