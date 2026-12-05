import { and, asc, count, desc, eq, ilike, inArray, ne, or, type SQLWrapper, sql } from 'drizzle-orm';
import { programStudi, roleEnum, userRoles, users } from '../models/schema';
import { CsvImportService } from '../services/csv-import.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { validatePassword } from '../utils/password-policy';
import { hasRole, MULTI_ROLE_ALLOWED, SINGLE_ROLE_ONLY, validateRoleCombination } from '../utils/role';
import { AuthContext, UserRole } from '../utils/types';

export class UserController {
  static async getRolesForUsers(userIds: number[]): Promise<Map<number, UserRole[]>> {
    const result = new Map<number, UserRole[]>();
    if (userIds.length === 0) return result;
    const rows = await db.select().from(userRoles).where(inArray(userRoles.userId, userIds));
    for (const r of rows) {
      const list = result.get(r.userId) ?? [];
      list.push(r.role);
      result.set(r.userId, list);
    }
    return result;
  }
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getAll({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin atau Super Admin.' };
      }

      const page = parseInt(((query as Record<string, unknown>)?.page as string) || '1');
      const limit = parseInt(((query as Record<string, unknown>)?.limit as string) || '10');
      const search = ((query as Record<string, unknown>)?.search as string) || '';
      const filterRole = ((query as Record<string, unknown>)?.filterRole as string) || '';
      const filterStatus = ((query as Record<string, unknown>)?.filterStatus as string) || '';
      const filterInvitationStatus = ((query as Record<string, unknown>)?.filterInvitationStatus as string) || '';
      const sortBy = ((query as Record<string, unknown>)?.sortBy as string) || 'nama';
      const sortOrder = ((query as Record<string, unknown>)?.sortOrder as string) || 'asc';
      const offset = (page - 1) * limit;

      const conditions = [];
      if (search) {
        const term = `%${search}%`;
        // Sertakan role tambahan (user_roles) agar pencarian konsisten dengan filterRole.
        // Subquery tak-terkorelasi: satu scan user_roles (subplan hashed), bukan correlated per baris users.
        const roleSearchSubquery = db
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .where(sql`${userRoles.role}::text ILIKE ${term}`);
        conditions.push(
          or(
            ilike(users.nama, term),
            ilike(users.email, term),
            sql`${users.role}::text ILIKE ${term}`,
            sql`${users.id} IN (${roleSearchSubquery})`,
          ),
        );
      }
      if (filterRole && (roleEnum.enumValues as readonly string[]).includes(filterRole)) {
        // Subquery tak-terkorelasi: satu scan user_roles + subplan hashed, hindari seq scan per baris users
        // (user_roles belum punya index pada user_id/role).
        const roleSubquery = db
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .where(eq(userRoles.role, filterRole as UserRole));
        conditions.push(sql`(${users.role} = ${filterRole} OR ${users.id} IN (${roleSubquery}))`);
      }
      if (filterStatus === 'active') {
        conditions.push(eq(users.isActive, true));
      } else if (filterStatus === 'inactive') {
        conditions.push(eq(users.isActive, false));
      }
      if (filterInvitationStatus) {
        conditions.push(eq(users.invitationStatus, filterInvitationStatus));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const sortColumns: Record<string, SQLWrapper> = {
        nama: users.nama,
        email: users.email,
        role: sql`${users.role}::text`,
        invitationStatus: users.invitationStatus,
        createdAt: users.createdAt,
      };
      // Guard with Object.hasOwn so prototype keys (e.g. "constructor", "__proto__") fall
      // back to `nama` instead of resolving to Object.prototype values and breaking the query.
      const selectedSort = Object.hasOwn(sortColumns, sortBy) ? sortColumns[sortBy] : users.nama;
      const orderBy = sortOrder === 'desc' ? [desc(selectedSort), desc(users.id)] : [asc(selectedSort), asc(users.id)];

      const [totalResult] = await db.select({ total: count() }).from(users).where(whereClause);

      const total = totalResult?.total || 0;
      const totalPages = Math.ceil(total / limit);

      const allUsers = await db
        .select({
          id: users.id,
          email: users.email,
          nama: users.nama,
          role: users.role,
          prodiIds: users.prodiIds,
          isActive: users.isActive,
          isGlobalScope: users.isGlobalScope,
          mustChangePassword: users.mustChangePassword,
          theme: users.theme,
          avatar: users.avatar,
          invitationStatus: users.invitationStatus,
          invitationSentAt: users.invitationSentAt,
          invitationAcceptedAt: users.invitationAcceptedAt,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        })
        .from(users)
        .where(whereClause)
        .orderBy(...orderBy)
        .limit(limit)
        .offset(offset);

      const rolesMap = await UserController.getRolesForUsers(allUsers.map((u) => u.id));

      return {
        data: allUsers.map((u) => ({
          ...u,
          roles: rolesMap.get(u.id) ?? [u.role],
        })),
        meta: {
          total,
          page,
          limit,
          totalPages,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal mengambil data pengguna' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async createUser({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type
      const { email, password, nama, role, prodiIds, roles } = body as any;
      if (!email || !password || !nama) {
        set.status = 400;
        return { error: 'Email, password, dan nama wajib diisi' };
      }

      const targetRoles: UserRole[] = Array.isArray(roles) && roles.length > 0 ? roles : [role || 'mahasiswa'];
      for (const r of targetRoles) {
        if (!hasRole(currentUser, ['super_admin']) && r === 'super_admin') {
          set.status = 403;
          return { error: 'Hanya Super Admin yang dapat membuat akun dengan role Super Admin.' };
        }
      }
      if (
        targetRoles.length > 1 &&
        targetRoles.some((r) => ['mahasiswa', 'guest', 'calon_mahasiswa', 'super_admin'].includes(r))
      ) {
        set.status = 400;
        return { error: 'Role tersebut tidak dapat dikombinasikan dengan role lain.' };
      }

      const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (existing) {
        set.status = 400;
        return { error: 'Email sudah terdaftar' };
      }

      const requestedProdiIds: number[] = Array.isArray(prodiIds) ? prodiIds : [];
      if (requestedProdiIds.some((id: unknown) => !Number.isInteger(id) || (id as number) <= 0)) {
        set.status = 400;
        return { error: 'prodiIds harus berupa array of number ID' };
      }
      const uniqueProdiIds = [...new Set(requestedProdiIds)];
      if (uniqueProdiIds.length > 0) {
        const found = await db
          .select({ id: programStudi.id })
          .from(programStudi)
          .where(inArray(programStudi.id, uniqueProdiIds));
        if (found.length !== uniqueProdiIds.length) {
          set.status = 400;
          return { error: 'Sebagian prodiIds tidak ditemukan' };
        }
      }

      const hashedPassword = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 12 });
      const created = await db.transaction(async (tx) => {
        const [newUser] = await tx
          .insert(users)
          .values({
            email,
            password: hashedPassword,
            nama,
            role: targetRoles[0],
            prodiIds: uniqueProdiIds,
            isActive: true,
            mustChangePassword: true,
          })
          .returning();

        await tx.insert(userRoles).values(targetRoles.map((r) => ({ userId: newUser.id, role: r })));

        // Sinkronkan store scope kanonik agar tidak drift dengan `users.prodi_ids`.
        const scope = await ProdiScopeService.setUserScopes(newUser.id, uniqueProdiIds, tx);
        return { newUser, scope };
      });

      set.status = 201;
      // Whitelist field aman: hash password, `twoFactorSecret`/`twoFactorRecoveryCodes`,
      // dan `googleId` tidak boleh ikut terserialisasi pada response.
      return {
        id: created.newUser.id,
        email: created.newUser.email,
        nama: created.newUser.nama,
        role: created.newUser.role,
        prodiIds: created.scope.prodiIds,
        roles: targetRoles,
        isActive: created.newUser.isActive,
        isGlobalScope: created.newUser.isGlobalScope,
        mustChangePassword: created.newUser.mustChangePassword,
        theme: created.newUser.theme,
        avatar: created.newUser.avatar,
        invitationStatus: created.newUser.invitationStatus,
        invitationSentAt: created.newUser.invitationSentAt,
        invitationAcceptedAt: created.newUser.invitationAcceptedAt,
        createdAt: created.newUser.createdAt,
        updatedAt: created.newUser.updatedAt,
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal menambahkan pengguna baru' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async toggleActive({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const userId = parseInt(params.id);
      if (isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      // Prevent deactivating own account
      if (user.id === currentUser.id) {
        set.status = 400;
        return { error: 'Anda tidak dapat menonaktifkan akun sendiri' };
      }

      const [updated] = await db
        .update(users)
        .set({ isActive: !user.isActive })
        .where(eq(users.id, userId))
        .returning();

      return {
        message: `Pengguna berhasil ${updated.isActive ? 'diaktifkan' : 'dinonaktifkan'}`,
        user: {
          id: updated.id,
          email: updated.email,
          nama: updated.nama,
          role: updated.role,
          isActive: updated.isActive,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal mengubah status aktif pengguna' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateRole({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const userId = parseInt(params.id);
      if (isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const newRole = (body as any)?.role;
      const validRoles = [...SINGLE_ROLE_ONLY, ...MULTI_ROLE_ALLOWED];
      if (!newRole || !validRoles.includes(newRole)) {
        set.status = 400;
        return { error: 'Peran tidak valid' };
      }

      if (newRole === 'super_admin' && !hasRole(currentUser, ['super_admin'])) {
        set.status = 403;
        return { error: 'Hanya Super Admin yang dapat menetapkan peran Super Admin.' };
      }

      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!user) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      // Prevent changing own role
      if (user.id === currentUser.id) {
        set.status = 400;
        return { error: 'Anda tidak dapat mengubah peran akun sendiri' };
      }

      const [updated] = await db.update(users).set({ role: newRole }).where(eq(users.id, userId)).returning();

      await db.delete(userRoles).where(eq(userRoles.userId, userId));
      await db.insert(userRoles).values({ userId, role: newRole });

      return {
        message: 'Peran pengguna berhasil diperbarui',
        user: {
          id: updated.id,
          email: updated.email,
          nama: updated.nama,
          role: updated.role,
          isActive: updated.isActive,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui peran pengguna' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateUserRoles({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin atau Super Admin.' };
      }

      const userId = Number((params as Record<string, unknown>)?.id);
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const roles = (body as any)?.roles;

      if (!Number.isInteger(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }
      if (!Array.isArray(roles) || roles.length === 0) {
        set.status = 400;
        return { error: 'Field roles harus berupa array non-kosong' };
      }

      const VALID_ROLES = [...SINGLE_ROLE_ONLY, ...MULTI_ROLE_ALLOWED];
      const invalid = roles.filter((r) => !VALID_ROLES.includes(r as UserRole));
      if (invalid.length > 0) {
        set.status = 400;
        return { error: `Role tidak valid: ${invalid.join(', ')}` };
      }

      const target = await db.query.users.findFirst({ where: eq(users.id, userId) });
      if (!target) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      if (target.role === 'super_admin') {
        set.status = 403;
        return { error: 'Role Super Admin tidak dapat diubah.' };
      }
      if (!hasRole(currentUser, ['super_admin']) && roles.includes('super_admin')) {
        set.status = 403;
        return { error: 'Hanya Super Admin yang dapat memberikan role Super Admin.' };
      }

      const rolesSet = [...new Set(roles as UserRole[])];
      if (
        rolesSet.length > 1 &&
        rolesSet.some((r) => ['super_admin', 'mahasiswa', 'guest', 'calon_mahasiswa'].includes(r))
      ) {
        set.status = 400;
        return { error: 'Role tersebut tidak dapat dikombinasikan dengan role lain.' };
      }
      for (const r of rolesSet) {
        const check = validateRoleCombination(
          r,
          rolesSet.filter((x) => x !== r),
        );
        if (!check.valid) {
          set.status = 400;
          return { error: check.reason };
        }
      }

      await db.transaction(async (tx) => {
        await tx.delete(userRoles).where(eq(userRoles.userId, userId));
        await tx.insert(userRoles).values(rolesSet.map((role) => ({ userId, role })));
        await tx.update(users).set({ role: rolesSet[0] }).where(eq(users.id, userId));
      });

      return {
        message: 'Peran pengguna berhasil diperbarui',
        roles: rolesSet,
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui peran pengguna' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateProfile({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const nama = (body as any)?.nama;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const password = (body as any)?.password;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const currentPassword = (body as any)?.currentPassword;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const theme = (body as any)?.theme;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const avatar = (body as any)?.avatar;

      // biome-ignore lint/suspicious/noExplicitAny: Dynamic update object built from optional body fields
      const updateData: Record<string, any> = {};

      if (nama !== undefined) {
        if (!nama || nama.length < 3) {
          set.status = 400;
          return { error: 'Nama minimal harus 3 karakter' };
        }
        updateData.nama = nama;
      }

      if (theme !== undefined) {
        const validThemes = ['light', 'dark'];
        if (!validThemes.includes(theme)) {
          set.status = 400;
          return { error: 'Tema tidak valid' };
        }
        updateData.theme = theme;
      }

      if (avatar !== undefined) {
        updateData.avatar = avatar;
      }

      if (password) {
        if (!currentPassword) {
          set.status = 400;
          return { error: 'Kata sandi saat ini wajib diisi' };
        }
        const [fullUser] = await db.select().from(users).where(eq(users.id, currentUser.id)).limit(1);
        if (!fullUser) {
          set.status = 404;
          return { error: 'Pengguna tidak ditemukan' };
        }
        const isMatch = await Bun.password.verify(currentPassword, fullUser.password);
        if (!isMatch) {
          set.status = 400;
          return { error: 'Kata sandi saat ini salah' };
        }
        const passwordError = validatePassword(password);
        if (passwordError) {
          set.status = 400;
          return { error: passwordError };
        }
        updateData.password = await Bun.password.hash(password, {
          algorithm: 'bcrypt',
          cost: 12,
        });
        updateData.mustChangePassword = false;
      }

      if (Object.keys(updateData).length === 0) {
        set.status = 400;
        return { error: 'Tidak ada data yang diperbarui' };
      }

      const [updated] = await db.update(users).set(updateData).where(eq(users.id, currentUser.id)).returning();

      return {
        message: 'Profil Anda berhasil diperbarui',
        user: {
          id: updated.id,
          email: updated.email,
          nama: updated.nama,
          role: updated.role,
          mustChangePassword: updated.mustChangePassword,
          theme: updated.theme,
          avatar: updated.avatar,
          twoFactorEnabled: updated.twoFactorEnabled ?? false,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui profil' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getQuickMenu({ set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }

      const [row] = await db
        .select({ quickMenu: users.quickMenu })
        .from(users)
        .where(eq(users.id, currentUser.id))
        .limit(1);

      return {
        quickMenu: row?.quickMenu ?? [],
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal mengambil preferensi menu cepat' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateQuickMenu({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }

      const quickMenu = (body as { quickMenu?: string[] })?.quickMenu;
      if (!Array.isArray(quickMenu)) {
        set.status = 400;
        return { error: 'Daftar menu cepat harus berupa array string' };
      }

      if (quickMenu.length > 6) {
        set.status = 400;
        return { error: 'Menu cepat dibatasi maksimal 6 item untuk menjaga estetika tampilan' };
      }

      const [updated] = await db
        .update(users)
        .set({
          quickMenu,
          updatedAt: new Date(),
        })
        .where(eq(users.id, currentUser.id))
        .returning({ quickMenu: users.quickMenu });

      return {
        message: 'Preferensi menu cepat berhasil disimpan',
        quickMenu: updated.quickMenu,
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui menu cepat' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async importCsv({ request, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Admin.' };
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    if (!file) {
      set.status = 400;
      return { error: 'File CSV tidak ditemukan.' };
    }

    const text = await file.text();
    const result = await CsvImportService.importUsers(text);
    return result;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async resetPassword({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin.' };
      }

      const userId = parseInt(params.id);
      if (isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const newPassword = (body as any)?.password;
      const passwordError = validatePassword(newPassword || '');
      if (passwordError) {
        set.status = 400;
        return { error: passwordError };
      }

      const hashed = await Bun.password.hash(newPassword, { algorithm: 'bcrypt', cost: 12 });

      await db.update(users).set({ password: hashed, mustChangePassword: true }).where(eq(users.id, userId));

      return { message: 'Password berhasil direset' };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal mereset password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async forcePasswordChange({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin.' };
      }

      const userId = parseInt(params.id);
      if (isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const mustChangePassword = (body as any)?.mustChangePassword !== false;

      const [updated] = await db.update(users).set({ mustChangePassword }).where(eq(users.id, userId)).returning();

      if (!updated) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      return {
        message: mustChangePassword
          ? 'Pengguna diwajibkan mengganti kata sandi pada login berikutnya'
          : 'Kewajiban ganti kata sandi pengguna telah dibatalkan',
        user: {
          id: updated.id,
          email: updated.email,
          nama: updated.nama,
          mustChangePassword: updated.mustChangePassword,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui status wajib ganti password' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async updateProdiScope({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const currentUser = await getCurrentUser();
      if (!currentUser || !hasRole(currentUser, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const userId = parseInt(params.id);
      if (isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type
      const prodiIds = (body as any)?.prodiIds;
      if (!Array.isArray(prodiIds) || prodiIds.some((id: unknown) => !Number.isInteger(id) || (id as number) <= 0)) {
        set.status = 400;
        return { error: 'prodiIds harus berupa array of number ID' };
      }

      const uniqueProdiIds = [...new Set(prodiIds as number[])];
      if (uniqueProdiIds.length > 0) {
        const found = await db
          .select({ id: programStudi.id })
          .from(programStudi)
          .where(inArray(programStudi.id, uniqueProdiIds));
        if (found.length !== uniqueProdiIds.length) {
          set.status = 400;
          return { error: 'Sebagian prodiIds tidak ditemukan' };
        }
      }

      const [existing] = await db
        .select({ id: users.id, nama: users.nama })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      // `setUserScopes` satu-satunya penulis scope: tabel kanonik + mirror
      // `users.prodi_ids` diperbarui atomik (tanpa double write yang bisa
      // menyisakan `prodi_ids` kotor bila insert scope gagal).
      const scope = await ProdiScopeService.setUserScopes(userId, uniqueProdiIds);

      return {
        message: 'Cakupan program studi pengguna berhasil diperbarui',
        user: {
          id: existing.id,
          nama: existing.nama,
          prodiIds: scope.prodiIds,
        },
      };
    } catch (error: unknown) {
      set.status = 500;
      return { error: 'Gagal memperbarui cakupan prodi' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async generateAccounts({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
    const targetType = (body as any)?.targetType;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
    const ids = (body as any)?.ids;

    if (!targetType || !ids || !Array.isArray(ids)) {
      set.status = 400;
      return { error: 'Parameter targetType dan ids (array) wajib diisi.' };
    }

    const result = await CsvImportService.generateAccounts(targetType, ids);
    return result;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async generateAccountsAsync({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    if (!hasRole(user, ['admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak.' };
    }

    // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
    const targetType = (body as any)?.targetType;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
    const ids = (body as any)?.ids;

    if (!targetType || !ids || !Array.isArray(ids)) {
      set.status = 400;
      return { error: 'Parameter targetType dan ids (array) wajib diisi.' };
    }

    set.status = 202;
    setTimeout(async () => {
      try {
        const res = await CsvImportService.generateAccounts(targetType, ids);
        const { notifications } = await import('../models/schema');
        await db.insert(notifications).values({
          userId: user.id,
          title: 'Pembuatan Akun Massal Selesai',
          message: `Berhasil membuat ${res.successCount} akun. ${res.errors?.length ? `${res.errors.length} gagal.` : ''}`,
          link: '/kelola-pengguna',
        });
      } catch (err: unknown) {
        const { notifications } = await import('../models/schema');
        await db.insert(notifications).values({
          userId: user.id,
          title: 'Gagal Membuat Akun Massal',
          message: err instanceof Error ? err.message : 'Terjadi kesalahan sistem saat membuat akun massal.',
          link: '/kelola-pengguna',
        });
      }
    }, 50);

    return {
      status: 'processing',
      message:
        'Proses pembuatan akun massal telah dimulai di latar belakang. Anda akan menerima notifikasi jika telah selesai.',
    };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async sendBatchInvitations({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const userIds = (body as any)?.userIds;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const filterRole = (body as any)?.filterRole;
      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const filterInvitationStatus = (body as any)?.filterInvitationStatus;

      // biome-ignore lint/suspicious/noExplicitAny: Elysia body type inference requires any
      const search = (body as any)?.search?.trim();

      let targetIds: number[] = [];

      if (Array.isArray(userIds) && userIds.length > 0) {
        targetIds = userIds;
      } else {
        // Query users based on filter
        const queryConditions = [];
        if (search) {
          const term = `%${search}%`;
          queryConditions.push(
            or(ilike(users.nama, term), ilike(users.email, term), sql`${users.role}::text ILIKE ${term}`),
          );
        }
        if (filterRole) {
          queryConditions.push(eq(users.role, filterRole));
        }
        if (filterInvitationStatus) {
          queryConditions.push(eq(users.invitationStatus, filterInvitationStatus));
        } else {
          // Default: hanya kirim ke akun yang belum teraktivasi
          queryConditions.push(ne(users.invitationStatus, 'teraktivasi'));
        }

        const candidateUsers = await db
          .select({ id: users.id })
          .from(users)
          .where(queryConditions.length > 0 ? and(...queryConditions) : undefined);

        targetIds = candidateUsers.map((u) => u.id);
      }

      if (targetIds.length === 0) {
        set.status = 400;
        return { error: 'Tidak ada pengguna yang memenuhi kriteria pengiriman undangan.' };
      }

      const { InvitationQueueService } = await import('../services/invitation-queue.service');
      const jobId = InvitationQueueService.startBatchJob(user.id, targetIds);

      set.status = 202;
      return {
        jobId,
        totalQueued: targetIds.length,
        message: `Pengiriman undangan untuk ${targetIds.length} pengguna sedang diproses di antrean latar belakang.`,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal memproses pengiriman undangan massal' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async sendSingleInvitation({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const userId = parseInt(params.id);
      if (Number.isNaN(userId)) {
        set.status = 400;
        return { error: 'ID pengguna tidak valid' };
      }

      const [targetUser] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!targetUser) {
        set.status = 404;
        return { error: 'Pengguna tidak ditemukan' };
      }

      if (!targetUser.email || !targetUser.email.includes('@')) {
        set.status = 400;
        return { error: 'Pengguna tidak memiliki alamat email yang valid.' };
      }

      const { UserInvitationService } = await import('../services/user-invitation.service');
      const rawToken = await UserInvitationService.createInvitation(targetUser.id, targetUser.email, user.id);
      const sendRes = await UserInvitationService.sendInvitationEmail(
        targetUser.email,
        targetUser.nama,
        targetUser.role,
        rawToken,
      );

      if (!sendRes.success) {
        await UserInvitationService.recordInvitationFailure(targetUser.id);
        set.status = 500;
        return { error: `Gagal mengirim email: ${sendRes.error}` };
      }

      await UserInvitationService.recordInvitationSuccess(targetUser.id);

      set.status = 200;
      return {
        message: `Link undangan aktivasi berhasil dikirim ke ${targetUser.email}.`,
      };
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal mengirim undangan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getInvitationJobStatus({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Silakan login terlebih dahulu' };
      }
      if (!hasRole(user, ['admin', 'super_admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak.' };
      }

      const jobId = params.jobId;
      const { InvitationQueueService } = await import('../services/invitation-queue.service');
      const job = InvitationQueueService.getJobStatus(jobId);

      if (!job) {
        set.status = 404;
        return { error: 'Job antrean tidak ditemukan atau sudah kedaluwarsa.' };
      }

      return job;
    } catch (err: unknown) {
      set.status = 500;
      return { error: err instanceof Error ? err.message : 'Gagal mengambil status antrean' };
    }
  }
}
