import { Elysia, t } from 'elysia';
import { CbtExamPortalController } from '../controllers/cbt-portal.controller';
import {
  cbtPortalAnswerSchema,
  cbtPortalFinishSchema,
  cbtPortalHeartbeatSchema,
  cbtPortalLoginSchema,
} from '../schemas/cbt-portal.schema';

export const cbtPortalRoutes = new Elysia({ prefix: '/cbt/portal' })
  .post('/auth/login', CbtExamPortalController.login, cbtPortalLoginSchema)
  .post('/session/start', CbtExamPortalController.startAttempt, {
    body: t.Object({
      participantId: t.Number(),
      scheduleId: t.Number(),
      sessionToken: t.Optional(t.String()),
      deviceFingerprint: t.Optional(t.String()),
    }),
  })
  .post('/session/answer', CbtExamPortalController.saveAnswer, cbtPortalAnswerSchema)
  .post('/session/heartbeat', CbtExamPortalController.heartbeat, cbtPortalHeartbeatSchema)
  .post('/session/finish', CbtExamPortalController.finishAttempt, cbtPortalFinishSchema);
