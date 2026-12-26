import { Elysia } from 'elysia';
import { JenisTransaksiController } from '../controllers/jenis-transaksi.controller';
import { PaymentController } from '../controllers/payment.controller';
import { RekeningPembayaranController } from '../controllers/rekening-pembayaran.controller';
import { StatementImportController } from '../controllers/statement-import.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import { createPaymentOrderSchema, manualProofSchema, verificationActionSchema } from '../schemas/payment.schema';
import {
  createJenisTransaksiSchema,
  createRekeningSchema,
  deleteJenisTransaksiSchema,
  deleteRekeningSchema,
  getJenisTransaksiSchema,
  getRekeningSchema,
  getStatementImportsSchema,
  importStatementSchema,
  updateJenisTransaksiSchema,
  updateRekeningSchema,
} from '../schemas/payment-master.schema';

export const paymentRoutes = new Elysia({ prefix: '/payments' })
  .post('/webhook', PaymentController.webhook, {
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
  .delete('/jenis-transaksi/:id', JenisTransaksiController.delete, deleteJenisTransaksiSchema);
