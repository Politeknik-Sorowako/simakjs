import {
  DocumentSignatureError,
  DocumentSignatureService,
  type KhsApprovalStage,
} from '../services/document-signature.service';
import { MahasiswaService } from '../services/mahasiswa.service';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { hasRole } from '../utils/role';
import { verifyTurnstile } from '../utils/turnstile';
import { type AuthContext } from '../utils/types';

// Rate limit verifikasi publik per-IP — proteksi tambahan terhadap enumerasi UUID.
const VERIFY_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const VERIFY_MAX_ATTEMPTS = 30;
const verifyRateLimit = new Map<string, { count: number; resetTime: number }>();

// Rate limit ketat khusus buka snapshot KHS (konfirmasi NIM) untuk mencegah brute-force NIM.
const SNAPSHOT_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const SNAPSHOT_MAX_ATTEMPTS = 10;
const snapshotRateLimit = new Map<string, { count: number; resetTime: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

function checkRateLimit(
  store: Map<string, { count: number; resetTime: number }>,
  key: string,
  windowMs: number,
  maxAttempts: number,
): { limited: boolean; retryAfter?: number } {
  if (process.env.NODE_ENV === 'test') return { limited: false };
  const now = Date.now();
  const record = store.get(key);
  if (!record || now >= record.resetTime) {
    store.set(key, { count: 1, resetTime: now + windowMs });
    return { limited: false };
  }
  record.count++;
  if (record.count > maxAttempts) {
    return { limited: true, retryAfter: Math.max(1, Math.ceil((record.resetTime - now) / 1000)) };
  }
  return { limited: false };
}

let rateLimitSweepTimer: ReturnType<typeof setInterval> | undefined;
function ensureRateLimitSweep() {
  if (rateLimitSweepTimer) return;
  rateLimitSweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of verifyRateLimit) {
      if (now >= record.resetTime) verifyRateLimit.delete(key);
    }
    for (const [key, record] of snapshotRateLimit) {
      if (now >= record.resetTime) snapshotRateLimit.delete(key);
    }
  }, VERIFY_RATE_LIMIT_WINDOW_MS);
  if (rateLimitSweepTimer.unref) rateLimitSweepTimer.unref();
}

async function mahasiswaInScope(
  user: NonNullable<Awaited<ReturnType<AuthContext['getCurrentUser']>>>,
  mhsId: number,
): Promise<boolean> {
  if (hasRole(user, ['super_admin', 'admin', 'wadir1'])) return true;
  const mhs = await MahasiswaService.getById(mhsId);
  if (!mhs?.programStudiId) return false;
  return ProdiScopeService.canAccessProdi(user, mhs.programStudiId);
}

function resolveAuthorizedStage(
  user: NonNullable<Awaited<ReturnType<AuthContext['getCurrentUser']>>>,
  requestedStage?: KhsApprovalStage,
): { ok: true; stage: KhsApprovalStage } | { ok: false; error: string } {
  const isAdmin = hasRole(user, ['super_admin', 'admin']);
  const isWadir1 = hasRole(user, ['wadir1']);
  const isKaprodi = hasRole(user, ['kaprodi']);

  if (isAdmin) {
    return { ok: true, stage: requestedStage ?? 'override_full' };
  }
  if (isWadir1 && (!requestedStage || requestedStage === 'wadir1')) {
    return { ok: true, stage: 'wadir1' };
  }
  if (isKaprodi && (!requestedStage || requestedStage === 'kaprodi')) {
    return { ok: true, stage: 'kaprodi' };
  }
  if (requestedStage === 'override_full') {
    return { ok: false, error: 'Hanya Admin/Super Admin yang dapat melakukan override darurat.' };
  }
  if (requestedStage === 'wadir1') {
    return { ok: false, error: 'Hanya Wakil Direktur I Bidang Akademik atau Admin yang dapat mengesahkan Tahap 2.' };
  }
  if (requestedStage === 'kaprodi') {
    return { ok: false, error: 'Hanya Kaprodi program studi terkait atau Admin yang dapat menyetujui Tahap 1.' };
  }
  return {
    ok: false,
    error: 'Hanya Kaprodi, Wakil Direktur I Bidang Akademik, atau Admin yang dapat menyetujui KHS.',
  };
}

export class DocumentSignatureController {
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async signKhs({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }

    const mhsId = parseInt(params.mhsId);
    const periodeId = params.periodeId;
    if (Number.isNaN(mhsId) || !periodeId) {
      set.status = 400;
      return { error: 'ID Mahasiswa / Periode tidak valid.' };
    }

    const requestedStage = (body as { stage?: KhsApprovalStage } | undefined)?.stage;
    const stageAuth = resolveAuthorizedStage(user, requestedStage);
    if (!stageAuth.ok) {
      set.status = 403;
      return { error: stageAuth.error };
    }

    // Kaprodi hanya boleh menyetujui mahasiswa dalam scope prodinya; Wadir I & Admin global.
    if (stageAuth.stage === 'kaprodi' && !hasRole(user, ['super_admin', 'admin'])) {
      const mhs = await MahasiswaService.getById(mhsId);
      if (!mhs) {
        set.status = 404;
        return { error: 'Mahasiswa tidak ditemukan.' };
      }
      if (!(await ProdiScopeService.canAccessProdi(user, mhs.programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Mahasiswa berada di luar scope prodi Anda.' };
      }
    }

    try {
      return await DocumentSignatureService.approveKhs({
        mhsId,
        periodeId,
        stage: stageAuth.stage,
        actorUserId: user.id,
        withQr: true,
      });
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses persetujuan KHS.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async listSignStatus({ query, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }
    if (!hasRole(user, ['kaprodi', 'wadir1', 'admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Hanya Kaprodi, Wakil Direktur I, atau Admin yang dapat melihat status approval KHS.' };
    }

    const periodeId = query.periodeId;
    const isGlobal = hasRole(user, ['admin', 'super_admin', 'wadir1']);
    const programStudiId =
      query.programStudiId != null && query.programStudiId !== '' ? Number(query.programStudiId) : undefined;

    if (!periodeId) {
      set.status = 400;
      return { error: 'Periode wajib dipilih.' };
    }
    if (programStudiId !== undefined && (!Number.isInteger(programStudiId) || programStudiId < 1)) {
      set.status = 400;
      return { error: 'Program Studi tidak valid.' };
    }
    if (!isGlobal) {
      if (!programStudiId) {
        set.status = 400;
        return { error: 'Program Studi wajib dipilih.' };
      }
      if (!(await ProdiScopeService.canAccessProdi(user, programStudiId))) {
        set.status = 403;
        return { error: 'Akses ditolak. Program studi berada di luar scope Anda.' };
      }
    }

    try {
      return await DocumentSignatureService.listKhsSignStatus({
        programStudiId,
        periodeId,
        search: query.search,
        status: query.status,
        page: query.page,
        limit: query.limit,
      });
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil status approval KHS.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async signKhsBulk({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }
    if (!hasRole(user, ['kaprodi', 'wadir1', 'admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Hanya Kaprodi, Wakil Direktur I, atau Admin yang dapat menyetujui KHS massal.' };
    }

    const stageAuth = resolveAuthorizedStage(user, body.stage as KhsApprovalStage | undefined);
    if (!stageAuth.ok) {
      set.status = 403;
      return { error: stageAuth.error };
    }

    // Untuk Kaprodi (Tahap 1), seluruh ID wajib dalam scope prodinya sebelum memproses batch.
    if (stageAuth.stage === 'kaprodi' && !hasRole(user, ['admin', 'super_admin'])) {
      try {
        await ProdiScopeService.assertMahasiswaInScope(user, body.mahasiswaIds);
      } catch (e: unknown) {
        set.status = 403;
        return { error: e instanceof Error ? e.message : 'Akses ditolak.' };
      }
    }

    try {
      return await DocumentSignatureService.approveKhsBulk({
        periodeId: body.periodeId,
        mahasiswaIds: body.mahasiswaIds,
        stage: stageAuth.stage,
        actorUserId: user.id,
      });
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses persetujuan KHS massal.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getByRef({ params, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }

    const mhsId = parseInt(params.mhsId);
    const periodeId = params.periodeId;
    if (Number.isNaN(mhsId) || !periodeId) {
      set.status = 400;
      return { error: 'ID Mahasiswa / Periode tidak valid.' };
    }

    if (hasRole(user, ['mahasiswa'])) {
      const myMhsId = await MahasiswaService.getMahasiswaIdByEmail(user.email);
      if (!myMhsId || myMhsId !== mhsId) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda hanya dapat melihat status KHS Anda sendiri.' };
      }
    } else if (!(await mahasiswaInScope(user, mhsId))) {
      set.status = 403;
      return { error: 'Akses ditolak. Mahasiswa berada di luar scope Anda.' };
    }

    try {
      return await DocumentSignatureService.getKhsApprovalByRef(mhsId, periodeId);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil status tanda tangan KHS.' };
    }
  }

  static async verify({
    body,
    set,
    request,
  }: {
    body: { uuid: string; turnstileToken?: string };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    set: any;
    request: Request;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }): Promise<any> {
    ensureRateLimitSweep();
    const rate = checkRateLimit(
      verifyRateLimit,
      getClientIp(request),
      VERIFY_RATE_LIMIT_WINDOW_MS,
      VERIFY_MAX_ATTEMPTS,
    );
    if (rate.limited) {
      set.status = 429;
      return {
        status: 'NOT_FOUND',
        error: `Terlalu banyak permintaan verifikasi. Coba lagi dalam ${rate.retryAfter} detik.`,
      };
    }

    const turnstile = await verifyTurnstile(body.turnstileToken, getClientIp(request));
    if (!turnstile.ok) {
      set.status = 400;
      return { status: 'NOT_FOUND', error: turnstile.error };
    }

    try {
      const result = await DocumentSignatureService.verify(body.uuid);
      if (result.status === 'NOT_FOUND') set.status = 404;
      if (result.status === 'REVOKED') set.status = 410;
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { status: 'NOT_FOUND', error: e instanceof Error ? e.message : 'Gagal memverifikasi dokumen.' };
    }
  }

  static async verifyKhsSnapshot({
    body,
    set,
    request,
  }: {
    body: { uuid: string; nim: string; turnstileToken?: string };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    set: any;
    request: Request;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }): Promise<any> {
    ensureRateLimitSweep();
    const rate = checkRateLimit(
      snapshotRateLimit,
      getClientIp(request),
      SNAPSHOT_RATE_LIMIT_WINDOW_MS,
      SNAPSHOT_MAX_ATTEMPTS,
    );
    if (rate.limited) {
      set.status = 429;
      return {
        error: `Terlalu banyak percobaan konfirmasi NIM. Coba lagi dalam ${rate.retryAfter} detik.`,
      };
    }

    const turnstile = await verifyTurnstile(body.turnstileToken, getClientIp(request));
    if (!turnstile.ok) {
      set.status = 400;
      return { error: turnstile.error };
    }

    try {
      return await DocumentSignatureService.getVerifiedKhsSealedSnapshot(body.uuid, body.nim);
    } catch (e: unknown) {
      if (e instanceof DocumentSignatureError) {
        if (e.code === 'NOT_FOUND') set.status = 404;
        else if (e.code === 'REVOKED') set.status = 410;
        else if (e.code === 'NIM_MISMATCH') set.status = 403;
        else set.status = 400;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka salinan KHS tersegel.' };
    }
  }

  static async verifySnapshot({
    body,
    set,
    request,
  }: {
    body: { uuid: string; confirmValue: string; turnstileToken?: string };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
    set: any;
    request: Request;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }): Promise<any> {
    ensureRateLimitSweep();
    const rate = checkRateLimit(
      snapshotRateLimit,
      getClientIp(request),
      SNAPSHOT_RATE_LIMIT_WINDOW_MS,
      SNAPSHOT_MAX_ATTEMPTS,
    );
    if (rate.limited) {
      set.status = 429;
      return {
        error: `Terlalu banyak percobaan konfirmasi identitas. Coba lagi dalam ${rate.retryAfter} detik.`,
      };
    }

    const turnstile = await verifyTurnstile(body.turnstileToken, getClientIp(request));
    if (!turnstile.ok) {
      set.status = 400;
      return { error: turnstile.error };
    }

    try {
      return await DocumentSignatureService.getVerifiedSealedSnapshot(body.uuid, body.confirmValue);
    } catch (e: unknown) {
      if (e instanceof DocumentSignatureError) {
        if (e.code === 'NOT_FOUND') set.status = 404;
        else if (e.code === 'REVOKED') set.status = 410;
        else if (e.code === 'NIM_MISMATCH') set.status = 403;
        else set.status = 400;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka salinan dokumen tersegel.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async revoke({ params, body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }
    if (!hasRole(user, ['admin', 'super_admin'])) {
      if (hasRole(user, ['wadir1'])) {
        try {
          await DocumentSignatureService.assertKhsOnlyRefs([params.uuid]);
        } catch (e: unknown) {
          set.status = 403;
          return { error: e instanceof Error ? e.message : 'Akses ditolak.' };
        }
      } else if (hasRole(user, ['kaprodi'])) {
        try {
          await DocumentSignatureService.assertRefsInScope(user, [params.uuid]);
        } catch (e: unknown) {
          set.status = 403;
          return { error: e instanceof Error ? e.message : 'Akses ditolak.' };
        }
      } else {
        set.status = 403;
        return { error: 'Akses ditolak. Hanya Admin, Wadir I, atau Kaprodi yang dapat mencabut tanda tangan.' };
      }
    }
    const reason = body.reason.trim();
    if (reason.length < 3) {
      set.status = 400;
      return { error: 'Alasan pencabutan minimal 3 karakter.' };
    }
    try {
      await DocumentSignatureService.revoke(params.uuid, user.id, reason);
      return { success: true, message: 'Tanda tangan dokumen berhasil dicabut.' };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mencabut tanda tangan.' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async bulkRevoke({ body, set, getCurrentUser }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu.' };
    }
    if (!hasRole(user, ['kaprodi', 'wadir1', 'admin', 'super_admin'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Hanya Kaprodi, Wadir I, atau Admin yang dapat mencabut tanda tangan massal.' };
    }

    const reason = body.reason.trim();
    if (reason.length < 3) {
      set.status = 400;
      return { error: 'Alasan pencabutan minimal 3 karakter.' };
    }

    if (!hasRole(user, ['admin', 'super_admin'])) {
      if (hasRole(user, ['wadir1'])) {
        try {
          await DocumentSignatureService.assertKhsOnlyRefs(body.uuids);
        } catch (e: unknown) {
          set.status = 403;
          return { error: e instanceof Error ? e.message : 'Akses ditolak.' };
        }
      } else {
        try {
          await DocumentSignatureService.assertRefsInScope(user, body.uuids);
        } catch (e: unknown) {
          set.status = 403;
          return { error: e instanceof Error ? e.message : 'Akses ditolak.' };
        }
      }
    }

    try {
      return await DocumentSignatureService.revokeBulk(body.uuids, user.id, reason);
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mencabut tanda tangan massal.' };
    }
  }
}
