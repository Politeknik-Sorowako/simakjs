import { Elysia, t } from 'elysia';
import { CbtExamPortalController } from '../controllers/cbt-portal.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  cbtClientInfoSchema,
  cbtPortalAnswerSchema,
  cbtPortalBatchAnswerSchema,
  cbtPortalFinishSchema,
  cbtPortalHeartbeatSchema,
  cbtPortalLoginSchema,
} from '../schemas/cbt-portal.schema';

export const cbtPortalRoutes = new Elysia({ prefix: '/cbt/portal' })
  .use(authMiddleware)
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
  .post('/session/heartbeat', CbtExamPortalController.heartbeat, cbtPortalHeartbeatSchema)
  .post('/session/finish', CbtExamPortalController.finishAttempt, cbtPortalFinishSchema)
  .post('/upload', CbtExamPortalController.uploadAttachment, {
    body: t.Object({
      file: t.File(),
    }),
  });
