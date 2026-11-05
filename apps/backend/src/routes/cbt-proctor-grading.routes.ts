import { Elysia } from 'elysia';
import { CbtProctorGradingController } from '../controllers/cbt-proctor-grading.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  cbtAddExtraTimeSchema,
  cbtAddParticipantSchema,
  cbtBulkAddParticipantsSchema,
  cbtForceSubmitSchema,
  cbtGradeEssaySchema,
  cbtPauseExamSchema,
  cbtRegenerateTokenSchema,
  cbtResetAttemptSchema,
  cbtResumeExamSchema,
  cbtSyncScoreSchema,
  cbtUnlockParticipantSchema,
  cbtUpdateScheduleSettingsSchema,
} from '../schemas/cbt-proctor-grading.schema';

export const cbtProctorGradingRoutes = new Elysia({ prefix: '/cbt' })
  .use(authMiddleware)
  // 0. Manajemen Jadwal Sesi CBT
  .get('/schedules', CbtProctorGradingController.getAllSchedules)
  .patch('/schedules/:scheduleId/settings', CbtProctorGradingController.updateScheduleSettings, {
    body: cbtUpdateScheduleSettingsSchema,
  })

  // 1. Proctor Dashboard & Real-Time Monitoring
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
  .post('/schedules/:scheduleId/proctor/resume', CbtProctorGradingController.resumeExam, {
    body: cbtResumeExamSchema,
  })
  .post('/schedules/:scheduleId/proctor/force-submit', CbtProctorGradingController.forceSubmit, {
    body: cbtForceSubmitSchema,
  })
  .post('/schedules/:scheduleId/proctor/reset-attempt', CbtProctorGradingController.resetAttempt, {
    body: cbtResetAttemptSchema,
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

  // 2. Grading & Essay Assessment
  .get('/schedules/:scheduleId/grading', CbtProctorGradingController.getGradingOverview)
  .get('/schedules/:scheduleId/grading/essays', CbtProctorGradingController.getPendingEssays)
  .post('/schedules/:scheduleId/grading/essays', CbtProctorGradingController.gradeEssay, {
    body: cbtGradeEssaySchema,
  })

  // 3. Score Synchronization & Export
  .post('/schedules/:scheduleId/sync-scores', CbtProctorGradingController.syncScores, {
    body: cbtSyncScoreSchema,
  })
  .get('/schedules/:scheduleId/export-scores', CbtProctorGradingController.exportScoresCsv);
