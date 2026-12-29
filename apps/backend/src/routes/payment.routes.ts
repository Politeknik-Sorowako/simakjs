import { Elysia } from 'elysia';
import { JenisTransaksiController } from '../controllers/jenis-transaksi.controller';
import { PaymentController } from '../controllers/payment.controller';
import { ReconciliationController } from '../controllers/reconciliation.controller';
import { RekeningPembayaranController } from '../controllers/rekening-pembayaran.controller';
import { StatementImportController } from '../controllers/statement-import.controller';
import { VaAllocationController } from '../controllers/va-allocation.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import { createPaymentOrderSchema, manualProofSchema, verificationActionSchema } from '../schemas/payment.schema';
import {
  createJenisTransaksiSchema,
  createRekeningSchema,
  createVaAllocationSchema,
  deleteJenisTransaksiSchema,
  deleteRekeningSchema,
  getJenisTransaksiSchema,
  getReconciliationSchema,
  getReconciliationUnmatchedQueueSchema,
  getRekeningSchema,
  getStatementImportsSchema,
  getVaAllocationsSchema,
  importStatementSchema,
  importVaAllocationSchema,
  matchReconciliationRowSchema,
  releaseVaAllocationSchema,
  runReconciliationSchema,
  unmatchReconciliationRowSchema,
  updateJenisTransaksiSchema,
  updateRekeningSchema,
} from '../schemas/payment-master.schema';

export const paymentRoutes = new Elysia({ prefix: '/payments' })
  .post('/webhook', PaymentController.webhook, {
    parse: 'text',
    detail: { tags: ['Pembayaran'], summary: 'Webhook notifikasi pembayaran payment gateway' },
  })
  .get('/orders/:orderId', PaymentController.getStatus, {
    detail: { tags: ['Pembayaran'], summary: 'Cek status order pembayaran' },
  })
  .use(authMiddleware)
  .post('/orders', PaymentController.createOrder, {
    ...createPaymentOrderSchema,
    detail: { tags: ['Pembayaran'], summary: 'Buat order pembayaran baru (UKT / PMB)' },
  })
  .post('/orders/:orderId/simulate-success', PaymentController.simulateSuccess, {
    detail: { tags: ['Pembayaran'], summary: 'Simulasikan pembayaran sukses (Sandbox Mode)' },
  })
  .post('/orders/:orderId/manual-proof', PaymentController.submitManualProof, {
    ...manualProofSchema,
    detail: { tags: ['Pembayaran'], summary: 'Unggah bukti transfer manual' },
  });

export const financeRoutes = new Elysia({ prefix: '/keuangan' })
  .use(authMiddleware)
  .get('/verification-queue', PaymentController.getVerificationQueue, {
    detail: { tags: ['Keuangan'], summary: 'Daftar antrean verifikasi pembayaran' },
  })
  .post('/verification/:orderId/approve', PaymentController.approveVerification, {
    ...verificationActionSchema,
    detail: { tags: ['Keuangan'], summary: 'Setujui pembayaran manual' },
  })
  .post('/verification/:orderId/reject', PaymentController.rejectVerification, {
    ...verificationActionSchema,
    detail: { tags: ['Keuangan'], summary: 'Tolak pembayaran manual' },
  })
  .get('/cash-flow/summary', PaymentController.getCashFlowSummary, {
    detail: { tags: ['Keuangan'], summary: 'Ringkasan Laporan Aliran Kas' },
  })
  .get('/cash-flow/trend', PaymentController.getCashFlowTrend, {
    detail: { tags: ['Keuangan'], summary: 'Grafik tren Laporan Aliran Kas' },
  })
  .get('/cash-flow/ledger', PaymentController.getCashFlowLedger, {
    detail: { tags: ['Keuangan'], summary: 'Buku besar Laporan Aliran Kas' },
  })
  .get('/rekening', RekeningPembayaranController.getAll, getRekeningSchema)
  .post('/rekening', RekeningPembayaranController.create, createRekeningSchema)
  .put('/rekening/:id', RekeningPembayaranController.update, updateRekeningSchema)
  .delete('/rekening/:id', RekeningPembayaranController.delete, deleteRekeningSchema)
  .post('/statement-import', StatementImportController.import, importStatementSchema)
  .get('/statement-imports', StatementImportController.getImports, getStatementImportsSchema)
  .get('/jenis-transaksi', JenisTransaksiController.getAll, getJenisTransaksiSchema)
  .post('/jenis-transaksi', JenisTransaksiController.create, createJenisTransaksiSchema)
  .put('/jenis-transaksi/:id', JenisTransaksiController.update, updateJenisTransaksiSchema)
  .delete('/jenis-transaksi/:id', JenisTransaksiController.delete, deleteJenisTransaksiSchema)
  .get('/va-allocations', VaAllocationController.getAll, getVaAllocationsSchema)
  .post('/va-allocations/import', VaAllocationController.importCsv, importVaAllocationSchema)
  .post('/va-allocations', VaAllocationController.create, createVaAllocationSchema)
  .post('/va-allocations/:id/release', VaAllocationController.release, releaseVaAllocationSchema)
  .get('/reconciliations', ReconciliationController.getList, getReconciliationSchema)
  .post('/reconciliations/run', ReconciliationController.run, runReconciliationSchema)
  .get(
    '/reconciliations/unmatched-queue',
    ReconciliationController.getUnmatchedQueue,
    getReconciliationUnmatchedQueueSchema,
  )
  .post('/reconciliations/rows/:id/match', ReconciliationController.matchRow, matchReconciliationRowSchema)
  .post('/reconciliations/rows/:id/unmatch', ReconciliationController.unmatchRow, unmatchReconciliationRowSchema);
