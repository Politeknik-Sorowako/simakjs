import { Elysia } from 'elysia';
import { DocumentSignatureController } from '../controllers/document-signature.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  bulkRevokeSignaturesSchema,
  bulkSignKhsSchema,
  getSignatureByRefSchema,
  listKhsSignStatusSchema,
  revokeSignatureSchema,
  signKhsSchema,
  verifyKhsSnapshotPostSchema,
  verifySignaturePostSchema,
  verifySnapshotPostSchema,
} from '../schemas/document-signature.schema';

// Publik — TANPA authMiddleware dan dikecualikan dari pemeriksaan sesi via
// PUBLIC_NO_SESSION_PATHS prefix '/document-signatures/verify' di app.ts.
export const documentSignaturePublicRoutes = new Elysia({ prefix: '/document-signatures' })
  .post('/verify', DocumentSignatureController.verify, verifySignaturePostSchema)
  .post('/verify/khs-snapshot', DocumentSignatureController.verifyKhsSnapshot, verifyKhsSnapshotPostSchema)
  .post('/verify/snapshot', DocumentSignatureController.verifySnapshot, verifySnapshotPostSchema);

export const documentSignatureRoutes = new Elysia({ prefix: '/document-signatures' })
  .use(authMiddleware)
  .get('/khs/sign-status', DocumentSignatureController.listSignStatus, listKhsSignStatusSchema)
  .post('/khs/bulk-sign', DocumentSignatureController.signKhsBulk, bulkSignKhsSchema)
  .post('/khs/:mhsId/:periodeId/sign', DocumentSignatureController.signKhs, signKhsSchema)
  .get('/khs/:mhsId/:periodeId', DocumentSignatureController.getByRef, getSignatureByRefSchema)
  // `/bulk-revoke` dideklarasikan SEBELUM `/:uuid/revoke` agar tidak tertelan
  // sebagai parameter `:uuid`.
  .post('/bulk-revoke', DocumentSignatureController.bulkRevoke, bulkRevokeSignaturesSchema)
  .post('/:uuid/revoke', DocumentSignatureController.revoke, revokeSignatureSchema);
