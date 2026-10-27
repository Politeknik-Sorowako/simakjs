import { Elysia } from 'elysia';
import { UserController } from '../controllers/user.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import {
  generateAccountsSchema,
  getAllUsersSchema,
  importUsersCsvSchema,
  toggleActiveSchema,
  updateProfileSchema,
  updateQuickMenuSchema,
  updateRoleSchema,
  updateUserRolesSchema,
} from '../schemas/user.schema';

export const userRoutes = new Elysia({ prefix: '/users' })
  .use(authMiddleware)
  .get('/', UserController.getAll, getAllUsersSchema)
  .post('/', UserController.createUser, {
    detail: { tags: ['Pengguna'], summary: 'Tambah pengguna baru (Admin/Super Admin)' },
  })
  .get('/quick-menu', UserController.getQuickMenu, {
    detail: { tags: ['Pengguna'], summary: 'Ambil preferensi menu cepat pengguna' },
  })
  .put('/quick-menu', UserController.updateQuickMenu, updateQuickMenuSchema)
  .put('/profile', UserController.updateProfile, updateProfileSchema)
  .put('/:id/activate', UserController.toggleActive, toggleActiveSchema)
  .put('/:id/role', UserController.updateRole, updateRoleSchema)
  .put('/:id/roles', UserController.updateUserRoles, updateUserRolesSchema)
  .put('/:id/prodi-scope', UserController.updateProdiScope, {
    detail: { tags: ['Pengguna'], summary: 'Perbarui cakupan program studi pengguna' },
  })
  .put('/:id/reset-password', UserController.resetPassword, {
    detail: { tags: ['Pengguna'], summary: 'Reset password pengguna (Admin only)' },
  })
  .put('/:id/force-password-change', UserController.forcePasswordChange, {
    detail: { tags: ['Pengguna'], summary: 'Wajibkan/batalkan kewajiban ganti password pengguna (Admin only)' },
  })
  .post('/import', UserController.importCsv, importUsersCsvSchema)
  .post('/generate-accounts', UserController.generateAccounts, generateAccountsSchema)
  .post('/generate-accounts-async', UserController.generateAccountsAsync, {
    detail: { tags: ['Pengguna'], summary: 'Proses pembuatan akun massal asinkron (Background Job)' },
  })
  .post('/invitations/send-batch', UserController.sendBatchInvitations, {
    detail: { tags: ['Pengguna'], summary: 'Kirim link undangan aktivasi massal (Queue Background Job)' },
  })
  .get('/invitations/jobs/:jobId', UserController.getInvitationJobStatus, {
    detail: { tags: ['Pengguna'], summary: 'Pantau progress antrean pengiriman undangan' },
  })
  .post('/:id/send-invitation', UserController.sendSingleInvitation, {
    detail: { tags: ['Pengguna'], summary: 'Kirim link undangan aktivasi untuk satu pengguna' },
  });
