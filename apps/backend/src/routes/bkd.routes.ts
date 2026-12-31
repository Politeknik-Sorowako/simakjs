import { Elysia } from 'elysia';
import { BkdController } from '../controllers/bkd.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  approveBkdKaprodiSchema,
  cancelBkdSignatureSchema,
  getBkdSignatureSchema,
  getRekapBkdSchema,
  listDistribusiBapSchema,
  revokeDistribusiBapSchema,
  setDistribusiBapSchema,
  signBkdDosenSchema,
} from '../schemas/bkd.schema';

export const bkdRoutes = new Elysia({ prefix: '/bkd' })
  .use(authMiddleware)
  .get('/rekap', BkdController.getRekap, getRekapBkdSchema)
  .get('/signature', BkdController.getSignature, getBkdSignatureSchema)
  .post('/signature/dosen-sign', BkdController.signDosen, signBkdDosenSchema)
  .post('/signature/kaprodi-approve', BkdController.approveKaprodi, approveBkdKaprodiSchema)
  .post('/signature/cancel', BkdController.cancelSignature, cancelBkdSignatureSchema)
  .get('/distribusi-bap', BkdController.listDistribusi, listDistribusiBapSchema)
  .post('/distribusi-bap', BkdController.setDistribusi, setDistribusiBapSchema)
  .post('/distribusi-bap/:id/cabut', BkdController.revokeDistribusi, revokeDistribusiBapSchema);
