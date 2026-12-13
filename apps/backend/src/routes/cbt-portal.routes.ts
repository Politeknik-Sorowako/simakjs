import { Elysia, t } from 'elysia';
import { CbtExamPortalController } from '../controllers/cbt-portal.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  cbtClientInfoSchema,
  cbtPortalAdvanceSectionSchema,
  cbtPortalAnswerSchema,
  cbtPortalBatchAnswerSchema,
  cbtPortalFinishSchema,
  cbtPortalHeartbeatSchema,
  cbtPortalLoginSchema,
} from '../schemas/cbt-portal.schema';

export const cbtPortalRoutes = new Elysia({ prefix: '/cbt/portal' })
  .use(authMiddleware)
  .get('/turnstile-status', CbtExamPortalController.getTurnstileStatus, {
    response: {
      200: t.Object({ enabled: t.Boolean(), configured: t.Boolean() }),
    },
  })
  .get('/mobile-config', CbtExamPortalController.getMobileConfig, {
    response: {
      200: t.Object({
        kiosk: t.Object({
          enabled: t.Boolean(),
          minAppVersion: t.String(),
          forceUpdate: t.Boolean(),
          allowedTypes: t.Array(t.String()),
        }),
        webAccess: t.Boolean(),
        serverTime: t.String(),
      }),
    },
  })
  .post('/auth/login', CbtExamPortalController.login, cbtPortalLoginSchema)
  .post('/session/start', CbtExamPortalController.startAttempt, {
    body: t.Object({
      participantId: t.Number(),
      scheduleId: t.Number(),
      sessionToken: t.Optional(t.String()),
      deviceFingerprint: t.Optional(t.String()),
      clientInfo: cbtClientInfoSchema,
    }),
  })
  .post('/session/reopen', CbtExamPortalController.reopenAttempt, {
    body: t.Object({
      scheduleId: t.Number(),
      participantId: t.Optional(t.Number()),
      nomorPeserta: t.Optional(t.String()),
      roomToken: t.Optional(t.String()),
      reason: t.Optional(t.String()),
    }),
  })
  .post('/session/answer', CbtExamPortalController.saveAnswer, cbtPortalAnswerSchema)
  .post('/session/answers', CbtExamPortalController.saveAnswersBatch, cbtPortalBatchAnswerSchema)
  .post('/session/advance', CbtExamPortalController.advanceSection, cbtPortalAdvanceSectionSchema)
  .get('/session/status', CbtExamPortalController.getStatus, {
    query: t.Object({ attemptId: t.Numeric() }),
  })
  .post('/session/heartbeat', CbtExamPortalController.heartbeat, cbtPortalHeartbeatSchema)
  .post('/session/finish', CbtExamPortalController.finishAttempt, cbtPortalFinishSchema)
  .post('/upload', CbtExamPortalController.uploadAttachment, {
    body: t.Object({
      file: t.File(),
      attemptId: t.Optional(t.Numeric()),
      questionId: t.Optional(t.Numeric()),
      sessionToken: t.Optional(t.String()),
      deviceFingerprint: t.Optional(t.String()),
      source: t.Optional(t.String({ maxLength: 20 })),
      blurScore: t.Optional(t.Numeric()),
      width: t.Optional(t.Numeric()),
      height: t.Optional(t.Numeric()),
    }),
  })
  .delete('/session/attachments/:attachmentId', CbtExamPortalController.deleteAttachment, {
    body: t.Object({
      attemptId: t.Numeric(),
      sessionToken: t.Optional(t.String()),
      deviceFingerprint: t.Optional(t.String()),
    }),
  });
