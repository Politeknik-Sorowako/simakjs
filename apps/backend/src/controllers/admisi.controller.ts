import { mkdir } from 'node:fs/promises';
import { resolve } from 'path';
import { AdmisiService } from '../services/admisi.service';
import { AdmisiAdminVerifikasiService } from '../services/admisi-admin-verifikasi.service';
import { AdmisiStageService } from '../services/admisi-stage.service';
import { SekolahService } from '../services/sekolah.service';
import { WilayahService } from '../services/wilayah.service';
import {
  sanitizeContentDispositionName,
  validateAdmissionFile,
  validateAdmissionFileMagic,
} from '../utils/file-validation';
import { hasRole } from '../utils/role';
import { verifyTurnstile } from '../utils/turnstile';
import { AuthContext } from '../utils/types';

export const STORAGE_DIR = resolve(import.meta.dir!, '../../storage/applications');

// ─── ANTI-BOT & RATE LIMITING ──────────────────────────────────────
const ADMISI_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const ADMISI_REGISTER_MAX_ATTEMPTS = 5;
const registerCalonRateLimit = new Map<string, { count: number; resetTime: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

function checkRateLimit(
  map: Map<string, { count: number; resetTime: number }>,
  key: string,
  maxAttempts: number,
): { limited: boolean; retryAfter?: number } {
  if (process.env.NODE_ENV === 'test') return { limited: false };
  const now = Date.now();
  const record = map.get(key);
  if (!record || now >= record.resetTime) {
    map.set(key, { count: 1, resetTime: now + ADMISI_RATE_LIMIT_WINDOW_MS });
    return { limited: false };
  }
  record.count++;
  if (record.count >= maxAttempts) {
    return { limited: true, retryAfter: Math.max(1, Math.ceil((record.resetTime - now) / 1000)) };
  }
  return { limited: false };
}

export class AdmisiController {
  static async register({
    body,
    request,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any>): Promise<any> {
    try {
      // 1. Honeypot check - bot that automatically fills hidden inputs will fail
      if (body.hpField && body.hpField.trim() !== '') {
        set.status = 400;
        return { error: 'Permintaan pendaftaran tidak valid.' };
      }

      // 2. Cloudflare Turnstile Verification
      const turnstile = await verifyTurnstile(body.turnstileToken, getClientIp(request));
      if (!turnstile.ok) {
        set.status = 400;
        return { error: turnstile.error || 'Verifikasi keamanan gagal' };
      }

      // 3. Rate limiting per IP & email
      const rateLimitKey = `admisiReg:${getClientIp(request)}:${body.email.toLowerCase().trim()}`;
      const rate = checkRateLimit(registerCalonRateLimit, rateLimitKey, ADMISI_REGISTER_MAX_ATTEMPTS);
      if (rate.limited) {
        set.status = 429;
        return {
          error: `Terlalu banyak permintaan pendaftaran dari IP ini. Silakan coba lagi dalam ${rate.retryAfter} detik.`,
        };
      }

      const user = await AdmisiService.register(body.email, body.password, body.nama);
      set.status = 201;
      return { message: 'Akun berhasil dibuat. Silakan cek email untuk verifikasi.', userId: user.id };
    } catch (e: unknown) {
      if (e instanceof Error && (e.message?.includes('unique') || e.message?.includes('duplicate'))) {
        set.status = 400;
        return { error: 'Email sudah terdaftar' };
      }
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mendaftar' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async verifyEmail({ body, set }: AuthContext<{ token: string }>): Promise<any> {
    try {
      const user = await AdmisiService.verifyEmailToken(body.token);
      if (!user) {
        set.status = 400;
        return { error: 'Token tidak valid atau sudah kedaluwarsa' };
      }
      set.status = 200;
      return { message: 'Email berhasil diverifikasi', userId: user.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Token tidak valid' };
    }
  }

  static async getActiveSessions() {
    const sessions = await AdmisiService.getActiveSessions();
    return { data: sessions };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getProfile({ getCurrentUser, set }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const profile = await AdmisiService.getApplicantProfile(user.id);
      return { data: profile };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memuat profil biodata' };
    }
  }

  static async updateProfile({
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const updated = await AdmisiService.updateApplicantProfile(user.id, body || {});
      return { message: 'Profil biodata berhasil disimpan', data: updated };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyimpan profil biodata' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getSessionProdis({ params }: AuthContext<any, any, { id: string }>): Promise<any> {
    const prodis = await AdmisiService.getSessionProdis(Number(params.id));
    return { data: prodis };
  }

  // ─── WILAYAH & KODE POS SUGGESTION ──────────────────────────────
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getProvinces(): Promise<any> {
    const list = await WilayahService.getProvinces();
    return { data: list };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getRegencies({ query }: AuthContext<any>): Promise<any> {
    const q = (query?.q as string | undefined) || undefined;
    const provinceId = (query?.provinceId as string | undefined) || undefined;
    const list = await WilayahService.searchRegencies(q, provinceId);
    return { data: list };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getDistricts({ query }: AuthContext<any>): Promise<any> {
    const regency = (query?.kabupaten as string | undefined) || (query?.regencyId as string | undefined) || '';
    const list = await WilayahService.getDistricts(regency);
    return { data: list };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getVillages({ query }: AuthContext<any>): Promise<any> {
    const regency = (query?.kabupaten as string | undefined) || (query?.regencyId as string | undefined) || '';
    const district = (query?.kecamatan as string | undefined) || (query?.districtId as string | undefined) || '';
    const list = await WilayahService.getVillages(regency, district);
    return { data: list };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async searchWilayah({ query }: AuthContext<any>): Promise<any> {
    const q = (query?.q as string | undefined) || '';
    const list = await WilayahService.quickSearch(q);
    return { data: list };
  }

  // ─── SEKOLAH & NPSN SUGGESTION (KEMENDIKBUD) ──────────────────────
  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async searchSekolah({ query }: AuthContext<any>): Promise<any> {
    const q = (query?.q as string | undefined) || '';
    if (!q || q.trim().length < 2) {
      return { data: [] };
    }
    const list = await SekolahService.searchSchools(q);
    return { data: list };
  }

  static async createApplication({
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const app = await AdmisiService.createApplication(user.id, {
        sessionId: body.sessionId,
        prodiPilihan1: body.prodiPilihan1,
        prodiPilihan2: body.prodiPilihan2,
        prodiIds: body.prodiIds,
      });

      set.status = 201;
      return { message: 'Pendaftaran berhasil dibuat', applicationId: app.id, noPendaftar: app.noPendaftar };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  static async updateApplication({
    params,
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      await AdmisiService.updateApplication(Number(params.id), user.id, body);
      return { message: 'Data pendaftaran berhasil diperbarui' };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async submitApplication({ params, getCurrentUser, set }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const result = await AdmisiService.submitApplication(Number(params.id), user.id);
      return { message: 'Pendaftaran berhasil disubmit', status: result.status };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getMyApplications({ getCurrentUser, set }: AuthContext): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized' };
    }

    const apps = await AdmisiService.getUserApplications(user.id);
    return { data: apps };
  }

  static async getApplicationDetail({
    params,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const app = await AdmisiService.getApplicationDetail(Number(params.id), user.id);
      const docs = await AdmisiService.getDocuments(Number(params.id));
      const logs = await AdmisiService.getApplicationLogs(Number(params.id));
      return { data: { ...app, documents: docs, logs } };
    } catch (e: unknown) {
      set.status = 404;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  static async uploadDocument({
    params,
    request,
    getCurrentUser,
    set,
  }: AuthContext<unknown, Record<string, unknown>, { id: string }>) {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const { db } = await import('../utils/db');
      const { documentRequirements, applicantDocuments, applications } = await import('../models/schema');
      const { eq, and, sql } = await import('drizzle-orm');

      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const requirementId = Number(formData.get('requirementId'));

      if (!file || !requirementId) {
        set.status = 400;
        return { error: 'File dan requirementId wajib diisi' };
      }

      // Validasi ukuran & ekstensi (jangan percaya mime dari client).
      const basicError = validateAdmissionFile(file);
      if (basicError) {
        set.status = 400;
        return { error: basicError };
      }

      // Validasi magic bytes: cegah rename ekstensi (mis. exe jadi .pdf).
      const ext = file.name.split('.').pop()?.toLowerCase() || 'file';
      const magicBuffer = new Uint8Array(await file.arrayBuffer()).subarray(0, 12);
      const magicError = validateAdmissionFileMagic(ext, magicBuffer);
      if (magicError) {
        set.status = 400;
        return { error: magicError };
      }

      // Fetch application + requirement info for naming
      const [[app], [req]] = await Promise.all([
        db
          .select({ noPendaftar: applications.noPendaftar, namaLengkap: applications.namaLengkap })
          .from(applications)
          .where(eq(applications.id, Number(params.id)))
          .limit(1),
        db
          .select({ namaDokumen: documentRequirements.namaDokumen })
          .from(documentRequirements)
          .where(eq(documentRequirements.id, requirementId))
          .limit(1),
      ]);

      const slug = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '');

      const noPendaftar = app?.noPendaftar || `app_${params.id}`;
      const namaSlug = slug(app?.namaLengkap || 'unknown');
      const berkasSlug = req ? slug(req.namaDokumen) : `req_${requirementId}`;
      const now = new Date();
      const timestamp =
        `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}` +
        `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

      const newFileName = `${noPendaftar}_${namaSlug}_${berkasSlug}-${timestamp}.${ext}`;

      const uploadDir = `${STORAGE_DIR}/${params.id}`;
      await mkdir(uploadDir, { recursive: true });
      const fullPath = `${uploadDir}/${newFileName}`;
      await Bun.write(fullPath, file);

      const doc = await AdmisiService.uploadDocument(Number(params.id), requirementId, user.id, {
        path: fullPath,
        name: newFileName,
        size: file.size,
        type: file.type,
      });

      set.status = 201;
      return { message: 'Dokumen berhasil diupload', documentId: doc.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  static async submitDocumentLink({
    params,
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<{ requirementId: number; fileLink: string }, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const doc = await AdmisiService.submitDocumentLink(Number(params.id), body.requirementId, user.id, body.fileLink);

      set.status = 201;
      return { message: 'Link dokumen berhasil dikirim', documentId: doc.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async deleteDocument({ params, getCurrentUser, set }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      await AdmisiService.deleteDocument(Number(params.id), user.id);
      return { message: 'Dokumen berhasil dihapus' };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  static async submitPayment({
    params,
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const paymentBody = body as { nominal: number; bankAsal?: string; namaPengirim?: string };
      if (!paymentBody.nominal || paymentBody.nominal <= 0) {
        set.status = 400;
        return { error: 'Nominal wajib diisi' };
      }

      const payment = await AdmisiService.submitPaymentProof(Number(params.id), user.id, {
        nominal: paymentBody.nominal,
        bankAsal: paymentBody.bankAsal || undefined,
        namaPengirim: paymentBody.namaPengirim || undefined,
        buktiBayarPath: '',
      });

      set.status = 201;
      return { message: 'Bukti pembayaran berhasil dikirim', paymentId: payment.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getDocuments({ params, getCurrentUser, set }: AuthContext<any, any, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const docs = await AdmisiService.getDocuments(Number(params.id));
      return { data: docs };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  static async getDocumentRequirements({ query }: AuthContext<any, any>): Promise<any> {
    const sessionId = query.sessionId as string | undefined;
    if (!sessionId) return { data: [] };
    const { db } = await import('../utils/db');
    const { documentRequirements } = await import('../models/schema');
    const { eq } = await import('drizzle-orm');
    const reqs = await db
      .select()
      .from(documentRequirements)
      .where(eq(documentRequirements.sessionId, Number(sessionId)))
      .orderBy(documentRequirements.urutan);
    return { data: reqs };
  }

  static async downloadFile({
    params,
    set,
    getCurrentUser,
  }: AuthContext<unknown, Record<string, unknown>, { id: string }>) {
    try {
      const { db } = await import('../utils/db');
      const { applicantDocuments, applications } = await import('../models/schema');
      const { eq, and } = await import('drizzle-orm');

      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const [doc] = await db
        .select()
        .from(applicantDocuments)
        .where(eq(applicantDocuments.id, Number(params.id)))
        .limit(1);

      if (!doc || !doc.filePath) {
        set.status = 404;
        return { error: 'File tidak ditemukan' };
      }

      // Ownership check: verify user owns the application
      const [app] = await db
        .select()
        .from(applications)
        .where(and(eq(applications.id, doc.applicationId), eq(applications.userId, user.id)))
        .limit(1);

      if (!app && !hasRole(user, ['admin'])) {
        set.status = 403;
        return { error: 'Akses ditolak' };
      }

      const file = Bun.file(doc.filePath);
      const exists = await file.exists();
      if (!exists) {
        set.status = 404;
        return { error: 'File fisik tidak ditemukan di server' };
      }

      set.headers['Content-Type'] = doc.mimeType || 'application/octet-stream';
      set.headers['Content-Disposition'] =
        `inline; filename="${sanitizeContentDispositionName(doc.originalName || 'file')}"`;
      return file;
    } catch (e: unknown) {
      set.status = 500;
      return { error: 'Gagal mengunduh file' };
    }
  }

  static async downloadAnnouncementFile({
    params,
    set,
    getCurrentUser,
  }: AuthContext<unknown, Record<string, unknown>, { id: string }>) {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }

      const { db } = await import('../utils/db');
      const { announcements } = await import('../models/schema');
      const { eq } = await import('drizzle-orm');

      const [ann] = await db
        .select()
        .from(announcements)
        .where(eq(announcements.id, Number(params.id)))
        .limit(1);

      if (!ann || !ann.filePath) {
        set.status = 404;
        return { error: 'File tidak ditemukan' };
      }

      const file = Bun.file(ann.filePath);
      const exists = await file.exists();
      if (!exists) {
        set.status = 404;
        return { error: 'File fisik tidak ditemukan di server' };
      }

      const ext = ann.fileName?.split('.').pop()?.toLowerCase() || '';
      const mimeMap: Record<string, string> = {
        pdf: 'application/pdf',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
      set.headers['Content-Type'] = mimeMap[ext] || 'application/octet-stream';
      set.headers['Content-Disposition'] =
        `attachment; filename="${sanitizeContentDispositionName(ann.fileName || 'file')}"`;
      return file;
    } catch (e: unknown) {
      set.status = 500;
      return { error: 'Gagal mengunduh file' };
    }
  }

  // ─── VA PAYMENT ────────────────────────────────────────────────

  static async getActiveBanks() {
    const banks = await AdmisiService.getActiveBanks();
    return { data: banks };
  }

  static async generateVA({
    params,
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  }: AuthContext<any, Record<string, unknown>, { id: string }>) {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const va = await AdmisiService.generateVA(Number(params.id), user.id, body.vaBankId, user.role);
      set.status = 201;
      return { message: 'VA berhasil digenerate', data: va };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal memproses permintaan';
      set.status = message.includes('dipensiunkan') ? 410 : 400;
      return { error: message };
    }
  }

  static async getPaymentStatus({
    params,
    getCurrentUser,
    set,
  }: AuthContext<unknown, Record<string, unknown>, { id: string }>) {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const data = await AdmisiService.getPaymentStatus(Number(params.id));
      return { data };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal memproses permintaan' };
    }
  }

  static async getTimeline({
    params,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, Record<string, unknown>, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const timeline = await AdmisiStageService.getApplicantTimeline(Number(params.id), user.id);
      return { data: timeline };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengambil timeline seleksi' };
    }
  }

  static async submitTransferRequest({
    params,
    body,
    getCurrentUser,
    set,
    // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement — route inference needs any
  }: AuthContext<any, Record<string, unknown>, { id: string }>): Promise<any> {
    try {
      const user = await getCurrentUser();
      if (!user) {
        set.status = 401;
        return { error: 'Unauthorized' };
      }
      const req = await AdmisiAdminVerifikasiService.submitTransferRequest(Number(params.id), user.id, body);
      set.status = 201;
      return { message: 'Permohonan berhasil dikirim', requestId: req.id };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengajukan permohonan' };
    }
  }
}
