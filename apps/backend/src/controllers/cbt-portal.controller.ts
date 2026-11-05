import { CbtExamPortalService } from '../services/cbt-portal.service';

export class CbtExamPortalController {
  /**
   * Login Peserta CBT (Nomor Peserta + Access PIN + Token Ruang)
   */
  static async login({
    body,
    set,
    request,
  }: {
    body: { nomorPeserta: string; accessPin: string; tokenRuang: string; deviceFingerprint?: string };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ipAddress = request.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = request.headers.get('user-agent') || 'Unknown';

      const result = await CbtExamPortalService.loginParticipant({
        nomorPeserta: body.nomorPeserta,
        accessPin: body.accessPin,
        tokenRuang: body.tokenRuang,
        deviceFingerprint: body.deviceFingerprint,
        ipAddress,
        userAgent,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal melakukan otentikasi ujian.' };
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
    body: { participantId: number; scheduleId: number; sessionToken?: string; deviceFingerprint?: string };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    headers?: Record<string, string | undefined>;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const participantId = Number(body.participantId);
      const scheduleId = Number(body.scheduleId);
      const activeSessionToken = (body.sessionToken ||
        headers?.['x-cbt-session-token'] ||
        `token_${Date.now()}`) as string;

      const ipAddress = request.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = request.headers.get('user-agent') || 'Unknown';

      const result = await CbtExamPortalService.startExamAttempt({
        participantId,
        scheduleId,
        activeSessionToken,
        deviceFingerprint: body.deviceFingerprint,
        ipAddress,
        userAgent,
      });

      return result;
    } catch (e: unknown) {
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
  }: {
    body: {
      attemptId: number;
      questionId: number;
      selectedOptionIds?: number[];
      answerText?: string;
      isDoubtful?: boolean;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const result = await CbtExamPortalService.saveAnswer({
        attemptId: Number(body.attemptId),
        questionId: Number(body.questionId),
        selectedOptionIds: body.selectedOptionIds,
        answerText: body.answerText,
        isDoubtful: body.isDoubtful,
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan jawaban.' };
    }
  }

  /**
   * Heartbeat & Proctoring Security Guard (Deteksi Pindah Tab, Fullscreen, Devtools)
   */
  static async heartbeat({
    body,
    set,
  }: {
    body: {
      attemptId: number;
      cheatEvent?: {
        eventType:
          | 'TAB_SWITCH'
          | 'WINDOW_BLUR'
          | 'EXIT_FULLSCREEN'
          | 'COPY_PASTE'
          | 'DEVTOOLS'
          | 'MULTI_DEVICE_ATTEMPT';
        keterangan: string;
        metadata?: Record<string, unknown>;
      };
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const result = await CbtExamPortalService.heartbeat({
        attemptId: Number(body.attemptId),
        cheatEvent: body.cheatEvent,
      });

      return result;
    } catch (e: unknown) {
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
  }: {
    body: { attemptId: number };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const result = await CbtExamPortalService.finishExamAttempt(Number(body.attemptId));
      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengakhiri ujian.' };
    }
  }
}
