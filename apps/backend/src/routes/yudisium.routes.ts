import { Elysia } from 'elysia';
import { YudisiumController } from '../controllers/yudisium.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  getAllYudisiumSchema,
  getKomponenYudisiumSchema,
  getNilaiMahasiswaYudisiumSchema,
  getSubKomponenYudisiumSchema,
  getYudisiumSchema,
  getYudisiumStatsSchema,
  importNilaiLegacySchema,
  lockKelasYudisiumSchema,
  saveKomponenYudisiumSchema,
  saveNilaiAkhirYudisiumSchema,
  saveNilaiMahasiswaYudisiumSchema,
  saveNilaiSubYudisiumSchema,
  saveSubKomponenYudisiumSchema,
  setNilaiWithheldYudisiumSchema,
  submitPengajuanYudisiumSchema,
  unlockKelasYudisiumSchema,
  updateYudisiumStatusSchema,
} from '../schemas/yudisium.schema';

export const yudisiumRoutes = new Elysia({ prefix: '/yudisium' })
  .use(authMiddleware)
  .get('/', YudisiumController.getAll, getAllYudisiumSchema)
  .get('/mahasiswa/:mhsId', YudisiumController.getPengajuan, getYudisiumSchema)
  .post('/mahasiswa/:mhsId', YudisiumController.submitPengajuan, submitPengajuanYudisiumSchema)
  .put('/mahasiswa/:mhsId/status', YudisiumController.updateStatus, updateYudisiumStatusSchema)
  .get('/stats', YudisiumController.getStats, getYudisiumStatsSchema)

  // Grade Components
  .get('/kelas/:kelasKuliahId/komponen', YudisiumController.getKomponen, getKomponenYudisiumSchema)
  .post('/kelas/komponen', YudisiumController.saveKomponen, saveKomponenYudisiumSchema)
  .get('/kelas/:kelasKuliahId/sub-komponen', YudisiumController.getSubKomponen, getSubKomponenYudisiumSchema)
  .post('/kelas/sub-komponen', YudisiumController.saveSubKomponen, saveSubKomponenYudisiumSchema)
  .get('/kelas/:kelasKuliahId/nilai', YudisiumController.getNilaiMahasiswa, getNilaiMahasiswaYudisiumSchema)
  .post('/kelas/nilai', YudisiumController.saveNilaiMahasiswa, saveNilaiMahasiswaYudisiumSchema)
  .post('/kelas/nilai-sub', YudisiumController.saveNilaiSub, saveNilaiSubYudisiumSchema)
  .post('/kelas/nilai-akhir', YudisiumController.saveNilaiAkhir, saveNilaiAkhirYudisiumSchema)
  .post('/import-nilai-legacy', YudisiumController.importNilaiLegacy, importNilaiLegacySchema)
  .post('/kelas/:kelasKuliahId/lock', YudisiumController.lockKelas, lockKelasYudisiumSchema)
  .post('/kelas/:kelasKuliahId/withhold', YudisiumController.setNilaiWithheld, setNilaiWithheldYudisiumSchema)
  .post('/kelas/:kelasKuliahId/unlock', YudisiumController.unlockKelas, unlockKelasYudisiumSchema);
