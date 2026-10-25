import { Elysia } from 'elysia';
import { BimbinganController } from '../controllers/bimbingan.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  addSesiSchema,
  clearChatSchema,
  createBimbinganThreadSchema,
  createSesiBalasanSchema,
  deleteSesiSchema,
  getAkademikSummarySchema,
  getBimbinganMonitoringSchema,
  getBimbinganSchema,
  getMonitoringLengkapSchema,
  getRekapBkdSchema,
  getSesiBalasanSchema,
  readSesiSchema,
  updateBimbinganSchema,
  updateSesiSchema,
  uploadAttachmentSchema,
} from '../schemas/bimbingan.schema';

export const bimbinganRoutes = new Elysia({ prefix: '/bimbingan' })
  .use(authMiddleware)
  .get('/monitoring', BimbinganController.getMonitoring, getBimbinganMonitoringSchema)
  .get('/monitoring-lengkap', BimbinganController.getMonitoringLengkap, getMonitoringLengkapSchema)
  .get('/rekap-bkd', BimbinganController.getRekapBkd, getRekapBkdSchema)
  .get('/lookup/:id', BimbinganController.lookupBimbingan)
  .get('/mahasiswa/:mhsId', BimbinganController.getByMhsId, getBimbinganSchema)
  .get('/mahasiswa/:mhsId/akademik-summary', BimbinganController.getAkademikSummary, getAkademikSummarySchema)
  .post('/mahasiswa/:mhsId/read', BimbinganController.markAsRead)
  .post('/mahasiswa/:mhsId/thread', BimbinganController.createThreadMessage, createBimbinganThreadSchema)
  .delete('/mahasiswa/:mhsId/thread', BimbinganController.clearChat, clearChatSchema)
  .post('/mahasiswa/:mhsId/sesi', BimbinganController.addSesi, addSesiSchema)
  .post('/mahasiswa/:mhsId/attachment', BimbinganController.uploadAttachment, uploadAttachmentSchema)
  .put('/sesi/:sesiId', BimbinganController.updateSesi, updateSesiSchema)
  .get('/sesi/:sesiId/balasan', BimbinganController.getSesiBalasan, getSesiBalasanSchema)
  .post('/sesi/:sesiId/balasan', BimbinganController.createSesiBalasan, createSesiBalasanSchema)
  .post('/sesi/:sesiId/read', BimbinganController.markSesiRead, readSesiSchema)
  .delete('/sesi/:sesiId', BimbinganController.deleteSesi, deleteSesiSchema)
  .put('/mahasiswa/:mhsId', BimbinganController.updateBimbingan, updateBimbinganSchema);
