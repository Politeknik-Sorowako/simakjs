import { Elysia } from 'elysia';
import { RpsTopikCpmkController } from '../controllers/rps-topik-cpmk.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  createRpsTopikCpmkSchema,
  deleteRpsTopikCpmkSchema,
  getRpsTopikCpmkSchema,
  setRpsTopikCpmkSchema,
} from '../schemas/rps-topik-cpmk.schema';

export const rpsTopikCpmkRoutes = new Elysia({ prefix: '/rps-topik-cpmk' })
  .use(authMiddleware)
  .get('/', RpsTopikCpmkController.getAll, getRpsTopikCpmkSchema)
  .post('/', RpsTopikCpmkController.create, createRpsTopikCpmkSchema)
  .put('/topik/:topikId', RpsTopikCpmkController.setForTopik, setRpsTopikCpmkSchema)
  .delete('/:id', RpsTopikCpmkController.delete, deleteRpsTopikCpmkSchema);
