import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { CbtExamPortalService } from '../services/cbt-portal.service';

export class CbtExamPortalController {
  /**
   * Login Peserta CBT (Akun SIMAK, Google SSO, atau Nomor Peserta Tamu)
   */
  static async login({
    body,
    set,
    request,
  }: {
    body: {
      identifier?: string;
      nomorPeserta?: string;
      passwordOrPin?: string;
      accessPin?: string;
      tokenRuang: string;
      simakUserId?: number;
      deviceFingerprint?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    request: Request;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const ipAddress = request.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = request.headers.get('user-agent') || 'Unknown';

      const result = await CbtExamPortalService.loginParticipant({
        identifier: body.identifier,
        nomorPeserta: body.nomorPeserta,
        passwordOrPin: body.passwordOrPin,
        accessPin: body.accessPin,
        tokenRuang: body.tokenRuang,
        simakUserId: body.simakUserId,
        deviceFingerprint: body.deviceFingerprint,
        ipAddress,
        userAgent,
      });

      return result;
    } catch (e: unknown) {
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
   * Autosave Batch Jawaban Peserta (Mengurangi Beban Konkurensi DB)
   */
  static async saveAnswersBatch({
    body,
    set,
  }: {
    body: {
      attemptId: number;
      answers: Array<{
        questionId: number;
        selectedOptionIds?: number[];
        answerText?: string;
        isDoubtful?: boolean;
      }>;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const result = await CbtExamPortalService.saveAnswersBatch({
        attemptId: Number(body.attemptId),
        answers: body.answers.map((item) => ({
          questionId: Number(item.questionId),
          selectedOptionIds: item.selectedOptionIds,
          answerText: item.answerText,
          isDoubtful: item.isDoubtful,
        })),
      });

      return result;
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan batch jawaban.' };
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
      webcamSnapshot?: string;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const result = await CbtExamPortalService.heartbeat({
        attemptId: Number(body.attemptId),
        cheatEvent: body.cheatEvent,
        webcamSnapshot: body.webcamSnapshot,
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
    body: {
      attemptId: number;
      answers?: Array<{
        questionId: number;
        selectedOptionIds?: number[];
        answerText?: string;
        isDoubtful?: boolean;
      }>;
    };
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
    set: any;
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }): Promise<any> {
    try {
      const normalizedAnswers = body.answers?.map((item) => ({
        questionId: Number(item.questionId),
        selectedOptionIds: item.selectedOptionIds,
        answerText: item.answerText,
        isDoubtful: item.isDoubtful,
      }));
      const result = await CbtExamPortalService.finishExamAttempt(Number(body.attemptId), normalizedAnswers);
      return result;
    } catch (e: unknown) {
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
  static async uploadAttachment({ body, set }: any): Promise<any> {
    try {
      const file = body?.file;
      if (!file || !(file instanceof File)) {
        set.status = 400;
        return { error: 'Berkas tidak ditemukan.' };
      }

      const allowedExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.docx', '.xlsx', '.zip', '.txt'];
      const ext = extname(file.name).toLowerCase();
      if (!allowedExtensions.includes(ext)) {
        set.status = 400;
        return {
          error: `Format berkas tidak didukung (${ext}). Gunakan Gambar (PNG, JPG, WEBP) atau Dokumen (PDF, DOCX, XLSX, ZIP).`,
        };
      }

      const maxBytes = 20 * 1024 * 1024; // 20MB
      if (file.size > maxBytes) {
        set.status = 400;
        return { error: 'Ukuran berkas melebihi batas maksimal 20MB.' };
      }

      const storageDir = join(process.cwd(), 'storage', 'cbt-attachments');
      await mkdir(storageDir, { recursive: true });

      const safeRandom = Math.random().toString(36).substring(2, 10);
      const safeFilename = `${Date.now()}-${safeRandom}${ext}`;
      const filePath = join(storageDir, safeFilename);

      await writeFile(filePath, new Uint8Array(await file.arrayBuffer()));

      const isImage = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);

      return {
        success: true,
        fileName: file.name,
        fileUrl: `/storage/cbt-attachments/${safeFilename}`,
        isImage,
        size: file.size,
      };
    } catch (e: unknown) {
      set.status = 500;
      return { error: e instanceof Error ? e.message : 'Gagal mengunggah berkas.' };
    }
  }
}
