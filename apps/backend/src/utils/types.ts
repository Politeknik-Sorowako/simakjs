import { Context } from 'elysia';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'kaprodi'
  | 'dosen'
  | 'mahasiswa'
  | 'prodi'
  | 'keuangan'
  | 'guest'
  | 'calon_mahasiswa'
  | 'plp'
  | 'instruktur'
  | 'kemahasiswaan'
  | 'lppm'
  | 'wadir1'
  | 'wadir2'
  | 'wadir3'
  | 'direktur';

export interface ImpersonatorPayload {
  id: number;
  email: string;
  nama: string;
  role: UserRole;
}

export interface UserPayload {
  id: number;
  email: string;
  nama: string;
  /** Legacy single role (deprecated). Use `roles` going forward. */
  role: UserRole;
  /** All roles held by the user (multi-role). Always includes at least one. */
  roles: UserRole[];
  mustChangePassword?: boolean;
  isGlobalScope?: boolean;
  impersonator?: ImpersonatorPayload;
}

/**
 * Returns true when the user holds at least one of the allowed roles.
 * Multi-role users are evaluated against the union (`roles[]`), falling back
 * to the legacy primary `role` when `roles` is absent or empty.
 */
export function allowed(user: UserPayload | null | undefined, roles: UserRole[]): boolean {
  if (!user) return false;
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles.some((r) => roles.includes(r));
  }
  return roles.includes(user.role);
}

// biome-ignore lint/suspicious/noExplicitAny: Elysia framework requires `any` for route inference
export type AuthContext<TBody = any, TQuery = any, TParams = any> = Omit<
  Context,
  'body' | 'query' | 'params' | 'set' | 'status'
> & {
  body: TBody;
  query: TQuery;
  params: TParams;
  // biome-ignore lint/suspicious/noExplicitAny: Elysia set.status and set.headers require any for framework compatibility
  set: any;
  // biome-ignore lint/suspicious/noExplicitAny: Elysia status response type is complex and requires any
  status: any;
  getCurrentUser: () => Promise<UserPayload | null>;
};

// Context for public (unauthenticated) endpoints that do not use authMiddleware.
export type PublicContext = Omit<Context, 'body' | 'query' | 'params' | 'set' | 'status'> & {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia route inference requires any
  body: any;
  // biome-ignore lint/suspicious/noExplicitAny: Elysia route inference requires any
  query: any;
  params: { token: string };
  // biome-ignore lint/suspicious/noExplicitAny: Elysia set/status require any for framework compatibility
  set: any;
  // biome-ignore lint/suspicious/noExplicitAny: Elysia set/status require any for framework compatibility
  status: any;
};

export interface PaginationQuery {
  page?: number;
  limit?: number;
  search?: string;
}

export function parsePagination(query: PaginationQuery): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(10000, Math.max(1, Number(query.limit) || 10));
  return { page, limit, offset: (page - 1) * limit };
}
