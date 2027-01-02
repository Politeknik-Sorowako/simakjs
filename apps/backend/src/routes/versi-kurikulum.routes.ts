import { Elysia } from 'elysia';
import { VersiKurikulumController } from '../controllers/versi-kurikulum.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  ajukanVersiKurikulumSchema,
  batalkanVersiKurikulumSchema,
  compareVersiKurikulumSchema,
  createVersiKurikulumSchema,
  getVersiKurikulumByIdSchema,
  getVersiKurikulumSchema,
  setujuiVersiKurikulumSchema,
  tolakVersiKurikulumSchema,
} from '../schemas/versi-kurikulum.schema';

export const versiKurikulumRoutes = new Elysia({ prefix: '/versi-kurikulum' })
  .use(authMiddleware)
  .get('/', VersiKurikulumController.getList, getVersiKurikulumSchema)
  .get('/compare', VersiKurikulumController.compare, compareVersiKurikulumSchema)
  .get('/:id', VersiKurikulumController.getById, getVersiKurikulumByIdSchema)
  .post('/', VersiKurikulumController.createDraft, createVersiKurikulumSchema)
  .post('/:id/ajukan', VersiKurikulumController.ajukan, ajukanVersiKurikulumSchema)
  .post('/:id/setujui', VersiKurikulumController.setujui, setujuiVersiKurikulumSchema)
  .post('/:id/tolak', VersiKurikulumController.tolak, tolakVersiKurikulumSchema)
  .post('/:id/batalkan', VersiKurikulumController.batalkan, batalkanVersiKurikulumSchema);
