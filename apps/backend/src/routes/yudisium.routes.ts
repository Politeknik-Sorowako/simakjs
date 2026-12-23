import { Elysia } from 'elysia';
import { YudisiumController } from '../controllers/yudisium.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  acknowledgeKelasRecalcSchema,
  applyPrecisionRecalcSchema,
  getAllYudisiumSchema,
  getKelasRecalcHistorySchema,
  getKomponenYudisiumSchema,
  getNilaiMahasiswaYudisiumSchema,
  getSubKomponenYudisiumSchema,
  getYudisiumSchema,
  getYudisiumStatsSchema,
  importNilaiLegacySchema,
  lockKelasYudisiumSchema,
  previewPrecisionRecalcSchema,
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
  .post('/kelas/:kelasKuliahId/unlock', YudisiumController.unlockKelas, unlockKelasYudisiumSchema)

  // Precision recalculation (Preview -> Apply -> History/Acknowledge)
  .get('/nilai/recalc-preview', YudisiumController.previewPrecisionRecalc, previewPrecisionRecalcSchema)
  .post('/nilai/recalc-apply', YudisiumController.applyPrecisionRecalc, applyPrecisionRecalcSchema)
  .get('/kelas/:kelasKuliahId/recalc-history', YudisiumController.getKelasRecalcHistory, getKelasRecalcHistorySchema)
  .post('/kelas/:kelasKuliahId/recalc-ack', YudisiumController.acknowledgeKelasRecalc, acknowledgeKelasRecalcSchema);
