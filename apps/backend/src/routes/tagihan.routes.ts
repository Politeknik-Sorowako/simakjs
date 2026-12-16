import { Elysia } from 'elysia';
import { TagihanController } from '../controllers/tagihan.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  batchDeleteTagihanSchema,
  bayarTagihanSchema,
  cleanupDuplicatesSchema,
  createTarifSchema,
  deleteTarifSchema,
  generateTagihanSchema,
  getAllTarifSchema,
  getAngsuranTagihanSchema,
  getOverdueTagihanSchema,
  getRiwayatTransaksiSchema,
  getStatsTagihanSchema,
  getTagihanSchema,
  updateNominalSchema,
  updateTarifSchema,
  voidTransaksiSchema,
} from '../schemas/tagihan.schema';

export const tagihanRoutes = new Elysia({ prefix: '/tagihan' })
  .use(authMiddleware)
  .get('/stats', TagihanController.getStats, getStatsTagihanSchema)
  .get('/', TagihanController.getAll, getTagihanSchema)
  .post('/generate', TagihanController.generate, generateTagihanSchema)
  .post('/cleanup-duplicates', TagihanController.cleanupDuplicates, cleanupDuplicatesSchema)
  .post('/batch-delete', TagihanController.batchDelete, batchDeleteTagihanSchema)
  .post('/:id/bayar', TagihanController.bayar, bayarTagihanSchema)
  .put('/:id', TagihanController.updateNominal, updateNominalSchema)
  .get('/overdue', TagihanController.getOverdue, getOverdueTagihanSchema)

  // Audit trail transaksi pembayaran
  .get('/:id/transaksi', TagihanController.getRiwayat, getRiwayatTransaksiSchema)
  .get('/:id/angsuran', TagihanController.getAngsuran, getAngsuranTagihanSchema)
  .post('/transaksi/:id/void', TagihanController.voidTransaksi, voidTransaksiSchema)

  // Pengaturan skema tarif per angkatan
  .get('/tarif', TagihanController.getAllTarif, getAllTarifSchema)
  .post('/tarif', TagihanController.createTarif, createTarifSchema)
  .put('/tarif/:id', TagihanController.updateTarif, updateTarifSchema)
  .delete('/tarif/:id', TagihanController.deleteTarif, deleteTarifSchema)
  // Detail satu tagihan (dipakai halaman cetak invoice/receipt).
  .get('/:id', TagihanController.getById);
