import { Elysia } from 'elysia';
import { CbtTemplateImportController } from '../controllers/cbt-template-import.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  cbtBulkApplyKeysBody,
  cbtImportBatchSaveBody,
  cbtImportKeyFileBody,
  cbtImportUploadBody,
  cbtTemplateDownloadParams,
} from '../schemas/cbt-template-import.schema';

export const cbtTemplateImportRoutes = new Elysia({ prefix: '/cbt' })
  // Unduhan template bersifat publik untuk memudahkan dosen/asesor
  .get('/templates/:format', CbtTemplateImportController.downloadTemplate, {
    params: cbtTemplateDownloadParams,
  })
  // Unggah & Simpan membutuhkan autentikasi
  .use(authMiddleware)
  .post('/banks/:bankId/import/parse', CbtTemplateImportController.parseUpload, {
    body: cbtImportUploadBody,
  })
  .post('/banks/:bankId/import/save', CbtTemplateImportController.saveBatch, {
    body: cbtImportBatchSaveBody,
  })
  .post('/import/parse-keys', CbtTemplateImportController.parseAnswerKeys, {
    body: cbtImportKeyFileBody,
  })
  .put('/exams/:examId/questions/bulk-keys', CbtTemplateImportController.bulkUpdateExamKeys, {
    body: cbtBulkApplyKeysBody,
  });
