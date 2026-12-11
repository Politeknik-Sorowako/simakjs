import { Elysia } from 'elysia';
import { KelasMahasiswaController } from '../controllers/kelas-mahasiswa.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  copyKelasMahasiswaSchema,
  createKelasMahasiswaSchema,
  deleteKelasMahasiswaSchema,
  getAnggotaKelasSchema,
  getKelasMahasiswaSchema,
  importAnggotaKelasSchema,
  importDefinisiKelasSchema,
  removeAnggotaKelasSchema,
  templateKelasMahasiswaSchema,
  updateKelasMahasiswaSchema,
} from '../schemas/kelas-mahasiswa.schema';

export const kelasMahasiswaRoutes = new Elysia({ prefix: '/kelas-mahasiswa' })
  .use(authMiddleware)
  .get('/', KelasMahasiswaController.getAll, getKelasMahasiswaSchema)
  .get('/template/definisi', KelasMahasiswaController.getTemplateDefinisi, templateKelasMahasiswaSchema)
  .get('/template/anggota', KelasMahasiswaController.getTemplateAnggota, templateKelasMahasiswaSchema)
  .post('/import-definisi', KelasMahasiswaController.importDefinisi, importDefinisiKelasSchema)
  .post('/import-anggota', KelasMahasiswaController.importAnggota, importAnggotaKelasSchema)
  .post('/copy', KelasMahasiswaController.copy, copyKelasMahasiswaSchema)
  .delete('/anggota', KelasMahasiswaController.removeAnggota, removeAnggotaKelasSchema)
  .get('/:id/anggota', KelasMahasiswaController.getAnggota, getAnggotaKelasSchema)
  .post('/', KelasMahasiswaController.create, createKelasMahasiswaSchema)
  .put('/:id', KelasMahasiswaController.update, updateKelasMahasiswaSchema)
  .delete('/:id', KelasMahasiswaController.delete, deleteKelasMahasiswaSchema);
