import type { CbtCheatEventType } from '../models/cbt-schema';
import { CbtCredentialError, CbtDeviceConflictError, CbtExamPortalService } from '../services/cbt-portal.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { CBT_KIOSK_TYPES } from '../utils/cbt-kiosk';
import type { CbtClientInfoInput } from '../utils/device-info';
import { createRateLimiter, rateLimitMessage } from '../utils/rate-limit';
import { verifyTurnstile } from '../utils/turnstile';

/** Cegah brute-force PIN peserta per nomor peserta + IP (10 percobaan / 15 menit). */
const portalLoginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  enabled: process.env.NODE_ENV !== 'test',
});

/** Batasi ledakan autosave per attempt + IP (bukan pembatas sesi peserta normal). */
const portalWriteRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  maxAttempts: 240,
  enabled: process.env.NODE_ENV !== 'test',
});

export class CbtExamPortalController {
  private static logCrossOriginRequest(request?: Request) {
    const site = request?.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') {
      // Log-only dulu: akses API langsung dari klien non-browser biasanya
      // mengirim sec-fetch-site: cross-site atau tidak sama sekali.
      console.warn('[CBT] Permintaan portal dari origin berbeda (log-only):', site, request?.headers.get('origin'));
    }
  }

  private static extractPortalSession(
    body?: { sessionToken?: string; deviceFingerprint?: string; clientInfo?: CbtClientInfoInput },
    headers?: Record<string, string | undefined>,
    request?: Request,
  ) {
    const forwardedFor = request?.headers.get('x-forwarded-for');
    const ipAddress =
      forwardedFor?.split(',')[0]?.trim() ||
      request?.headers.get('x-real-ip') ||
      headers?.['x-forwarded-for'] ||
      '127.0.0.1';

    return {
      sessionToken:
        body?.sessionToken ||
        headers?.['x-cbt-session-token'] ||
        request?.headers.get('x-cbt-session-token') ||
        undefined,
      deviceFingerprint:
        body?.deviceFingerprint || headers?.['x-cbt-device-id'] || request?.headers.get('x-cbt-device-id') || undefined,
      clientInfo: body?.clientInfo,
      ipAddress,
      userAgent: request?.headers.get('user-agent') || 'Unknown',
    };
  }

  /**
   * Status Turnstile portal CBT. Publik (tanpa sesi) agar halaman /cbt dapat
   * memutuskan menampilkan widget captcha sebelum submit login.
   */
  static async getTurnstileStatus(): Promise<{ enabled: boolean; configured: boolean }> {
    return {
      enabled: await SystemParameterService.isCbtLoginTurnstileEnabled(),
      configured: Boolean(process.env.TURNSTILE_SECRET_KEY),
    };
  }

  /**
   * Konfigurasi aplikasi kiosk CBT (publik, tanpa sesi). Dipakai shell native
   * untuk layar force-update dan status fitur. Web /cbt tidak bergantung pada
   * endpoint ini; `webAccess` selalu true.
   */
  static async getMobileConfig(): Promise<{
    kiosk: { enabled: boolean; minAppVersion: string; forceUpdate: boolean; allowedTypes: string[] };
    webAccess: boolean;
    serverTime: string;
  }> {
    const [enabled, minAppVersion, forceUpdate] = await Promise.all([
      SystemParameterService.isCbtKioskEnabled(),
      SystemParameterService.getCbtKioskMinAppVersion(),
      SystemParameterService.isCbtKioskForceUpdate(),
    ]);
    return {
      kiosk: {
        enabled,
        minAppVersion,
        forceUpdate,
        allowedTypes: [...CBT_KIOSK_TYPES],
      },
      webAccess: true,
      serverTime: new Date().toISOString(),
    };
  }

  /**
   * Login Peserta CBT (Akun SIMAK, Google SSO, atau Nomor Peserta Tamu)
   */
  static async login({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      identifier?: string;
      nomorPeserta?: string;
      passwordOrPin?: string;
      accessPin?: string;
      tokenRuang: string;
      simakUserId?: number;
      deviceFingerprint?: string;
      clientInfo?: CbtClientInfoInput;
      turnstileToken?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const loginIdentity = String(body.nomorPeserta || body.identifier || '')
        .trim()
        .toLowerCase();
      const loginKey = `cbtLogin:${ctx.ipAddress || 'unknown'}:${loginIdentity}`;
      const limited = portalLoginRateLimit.isLimited(loginKey);
      if (limited.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('percobaan login ujian', limited.retryAfter),
          retryAfter: limited.retryAfter,
        };
      }

      // Turnstile opsional via konfigurasi global admin. Kegagalan captcha tidak
      // dihitung sebagai kegagalan kredensial agar bucket rate limit tidak penuh
      // hanya karena peserta belum menyelesaikan verifikasi keamanan.
      if (await SystemParameterService.isCbtLoginTurnstileEnabled()) {
        const turnstile = await verifyTurnstile(body.turnstileToken, ctx.ipAddress);
        if (!turnstile.ok) {
          set.status = 400;
          return { error: turnstile.error, code: 'TURNSTILE_FAILED' };
        }
      }

      try {
        const result = await CbtExamPortalService.loginParticipant({
          identifier: body.identifier,
          nomorPeserta: body.nomorPeserta,
          passwordOrPin: body.passwordOrPin,
          accessPin: body.accessPin,
          tokenRuang: body.tokenRuang,
          simakUserId: body.simakUserId,
          deviceFingerprint: ctx.deviceFingerprint,
          clientInfo: ctx.clientInfo,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
        });
        portalLoginRateLimit.reset(loginKey);
        return result;
      } catch (loginError: unknown) {
        // Hanya kegagalan kredensial yang dihitung; error DB/internal jangan
        // sampai mengunci peserta selama 15 menit.
        if (loginError instanceof CbtCredentialError) {
          portalLoginRateLimit.record(loginKey);
        }
        throw loginError;
      }
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      const rawMsg = e instanceof Error ? e.message : 'Gagal melakukan otentikasi ujian.';
      const error = rawMsg.startsWith('Failed query:')
        ? 'Terjadi kendala pada koneksi database CBT. Silakan hubungi proktor/pengawas ruang.'
        : rawMsg;
      return { error };
    }
  }

  /**
   * Mulai Pengerjaan Ujian (Start Attempt)
   */
  static async startAttempt({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      participantId: number;
      scheduleId: number;
      sessionToken?: string;
      deviceFingerprint?: string;
      clientInfo?: CbtClientInfoInput;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const participantId = Number(body.participantId);
      const scheduleId = Number(body.scheduleId);
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const activeSessionToken = ctx.sessionToken || `token_${Date.now()}`;

      const result = await CbtExamPortalService.startExamAttempt({
        participantId,
        scheduleId,
        activeSessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        clientInfo: ctx.clientInfo,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memulai sesi pengerjaan ujian.' };
    }
  }

  /**
   * Autosave Jawaban Peserta Per Butir Soal
   */
  static async saveAnswer({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      attemptId: number;
      questionId: number;
      selectedOptionIds?: number[];
      answerText?: string;
      attachmentIds?: string[];
      isDoubtful?: boolean;
      sessionToken?: string;
      deviceFingerprint?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const writeLimit = portalWriteRateLimit.consume(`answer:${ctx.ipAddress}:${Number(body.attemptId)}`);
      if (writeLimit.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan simpan jawaban', writeLimit.retryAfter),
          code: 'RATE_LIMITED',
        };
      }
      const result = await CbtExamPortalService.saveAnswer({
        attemptId: Number(body.attemptId),
        questionId: Number(body.questionId),
        selectedOptionIds: body.selectedOptionIds,
        answerText: body.answerText,
        attachmentIds: body.attachmentIds,
        isDoubtful: body.isDoubtful,
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan jawaban.' };
    }
  }

  /**
   * Autosave Batch Jawaban Peserta (Mengurangi Beban Konkurensi DB)
   */
  static async saveAnswersBatch({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      attemptId: number;
      answers: Array<{
        questionId: number;
        selectedOptionIds?: number[];
        answerText?: string;
        attachmentIds?: string[];
        isDoubtful?: boolean;
      }>;
      sessionToken?: string;
      deviceFingerprint?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const writeLimit = portalWriteRateLimit.consume(`answer:${ctx.ipAddress}:${Number(body.attemptId)}`);
      if (writeLimit.limited) {
        set.status = 429;
        return {
          error: rateLimitMessage('permintaan simpan jawaban', writeLimit.retryAfter),
          code: 'RATE_LIMITED',
        };
      }
      const result = await CbtExamPortalService.saveAnswersBatch({
        attemptId: Number(body.attemptId),
        answers: body.answers.map((item) => ({
          questionId: Number(item.questionId),
          selectedOptionIds: item.selectedOptionIds,
          answerText: item.answerText,
          attachmentIds: item.attachmentIds,
          isDoubtful: item.isDoubtful,
        })),
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan batch jawaban.' };
    }
  }

  /**
   * Maju ke kelompok soal berikutnya / selesaikan ujian pada kelompok terakhir
   */
  static async advanceSection({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      attemptId: number;
      currentSectionKey?: string;
      targetSectionKey?: string;
      reason?: 'MANUAL' | 'TIMEOUT';
      sessionToken?: string;
      deviceFingerprint?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const result = await CbtExamPortalService.advanceAttemptSection({
        attemptId: Number(body.attemptId),
        currentSectionKey: body.currentSectionKey,
        targetSectionKey: body.targetSectionKey,
        reason: body.reason,
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal berpindah kelompok soal.' };
    }
  }

  /**
   * Status ringan sesi peserta (tanpa heartbeat/webcam)
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getStatus({ query, set, request, headers }: any): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(undefined, headers, request);
      return await CbtExamPortalService.getAttemptStatus({
        attemptId: Number(query?.attemptId),
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
      });
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat status ujian.' };
    }
  }

  /**
   * Heartbeat & Proctoring Security Guard (Deteksi Pindah Tab, Fullscreen, Devtools, & Sync Offline)
   */
  static async heartbeat({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      attemptId: number;
      sessionToken?: string;
      deviceFingerprint?: string;
      clientInfo?: CbtClientInfoInput;
      cheatEvent?: {
        eventType: CbtCheatEventType;
        keterangan: string;
        metadata?: Record<string, unknown>;
      };
      pendingCheatEvents?: Array<{
        clientEventId: string;
        eventType: CbtCheatEventType;
        keterangan: string;
        occurredAt?: string;
        wasOffline?: boolean;
        metadata?: Record<string, unknown>;
      }>;
      webcamSnapshot?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      CbtExamPortalController.logCrossOriginRequest(request);
      const result = await CbtExamPortalService.heartbeat({
        attemptId: Number(body.attemptId),
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        clientInfo: ctx.clientInfo,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        cheatEvent: body.cheatEvent,
        pendingCheatEvents: body.pendingCheatEvents,
        webcamSnapshot: body.webcamSnapshot,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses heartbeat ujian.' };
    }
  }

  /**
   * Selesaikan Ujian & Hitung Nilai Akhir
   */
  static async finishAttempt({
    body,
    set,
    request,
    headers,
  }: {
    body: {
      attemptId: number;
      answers?: Array<{
        questionId: number;
        selectedOptionIds?: number[];
        answerText?: string;
        attachmentIds?: string[];
        isDoubtful?: boolean;
      }>;
      sessionToken?: string;
      deviceFingerprint?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(body, headers, request);
      const normalizedAnswers = body.answers?.map((item) => ({
        questionId: Number(item.questionId),
        selectedOptionIds: item.selectedOptionIds,
        answerText: item.answerText,
        attachmentIds: item.attachmentIds,
        isDoubtful: item.isDoubtful,
      }));
      const result = await CbtExamPortalService.finishExamAttempt(Number(body.attemptId), normalizedAnswers, {
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengakhiri ujian.' };
    }
  }

  /**
   * Buka Kembali Akses Ujian (Reset Attempt) oleh Pengawas / Admin
   */
  static async reopenAttempt({
    body,
    set,
    getCurrentUser,
  }: {
    body: {
      scheduleId: number;
      participantId?: number;
      nomorPeserta?: string;
      roomToken?: string;
      reason?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    getCurrentUser?: () => Promise<any>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const currentUser = getCurrentUser ? await getCurrentUser() : null;
      const result = await CbtExamPortalService.reopenAttempt({
        scheduleId: Number(body.scheduleId),
        participantId: body.participantId ? Number(body.participantId) : undefined,
        nomorPeserta: body.nomorPeserta,
        roomToken: body.roomToken,
        reason: body.reason,
        currentUser,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuka kembali akses ujian.' };
    }
  }

  /**
   * Upload Berkas / Gambar Lampiran Jawaban Esai Peserta CBT
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async uploadAttachment({ body, set, request, headers }: any): Promise<any> {
    try {
      const file = body?.file;
      if (!file || !(file instanceof File)) {
        set.status = 400;
        return { error: 'Berkas tidak ditemukan.' };
      }
      const attemptId = Number(body?.attemptId);
      const questionId = Number(body?.questionId);
      if (!attemptId || !questionId) {
        set.status = 400;
        return { error: 'Attempt ID dan Question ID wajib disertakan untuk mengunggah lampiran jawaban.' };
      }
      const ctx = CbtExamPortalController.extractPortalSession(
        {
          sessionToken: body?.sessionToken,
          deviceFingerprint: body?.deviceFingerprint,
        },
        headers,
        request,
      );
      const result = await CbtExamPortalService.uploadAnswerAttachment({
        attemptId,
        questionId,
        file,
        source: body?.source,
        blurScore: body?.blurScore !== undefined ? Number(body.blurScore) : undefined,
        width: body?.width !== undefined ? Number(body.width) : undefined,
        height: body?.height !== undefined ? Number(body.height) : undefined,
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengunggah berkas.' };
    }
  }

  /**
   * Hapus lampiran foto jawaban esai peserta.
   */
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async deleteAttachment({ body, params, set, request, headers }: any): Promise<any> {
    try {
      const ctx = CbtExamPortalController.extractPortalSession(
        {
          sessionToken: body?.sessionToken,
          deviceFingerprint: body?.deviceFingerprint,
        },
        headers,
        request,
      );
      const result = await CbtExamPortalService.deleteAnswerAttachment({
        attemptId: Number(body?.attemptId),
        attachmentId: String(params?.attachmentId || ''),
        sessionToken: ctx.sessionToken,
        deviceFingerprint: ctx.deviceFingerprint,
      });
      return result;
    } catch (e: unknown) {
      if (e instanceof CbtDeviceConflictError) {
        set.status = 409;
        return { error: e.message, code: e.code };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menghapus lampiran.' };
    }
  }
}
