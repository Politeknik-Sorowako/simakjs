import { eq } from 'drizzle-orm';
import { mahasiswa } from '../models/schema';
import { CashFlowService } from '../services/cash-flow.service';
import { FinanceVerificationService } from '../services/finance-verification.service';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { db } from '../utils/db';
import { hasRole } from '../utils/role';
import { AuthContext } from '../utils/types';

export class PaymentController {
  private static async getMahasiswaIdByEmail(email: string): Promise<number | null> {
    const [mhs] = await db.select({ id: mahasiswa.id }).from(mahasiswa).where(eq(mahasiswa.email, email));
    return mhs ? mhs.id : null;
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async createOrder({ body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }

    try {
      let mahasiswaId: number | undefined = undefined;
      if (hasRole(user, ['mahasiswa'])) {
        const mId = await PaymentController.getMahasiswaIdByEmail(user.email);
        if (mId) mahasiswaId = mId;
      }

      const order = await PaymentGatewayService.createOrder({
        kategori: body.kategori,
        nominal: Number(body.nominal),
        metodePembayaran: body.metodePembayaran,
        channelKode: body.channelKode,
        tagihanId: body.tagihanId ? Number(body.tagihanId) : undefined,
        terminKe: body.terminKe ? Number(body.terminKe) : undefined,
        applicationId: body.applicationId ? Number(body.applicationId) : undefined,
        userId: user.id,
        mahasiswaId,
        catatanPembayar: body.catatanPembayar,
        buktiBayarUrl: body.buktiBayarUrl,
      });

      set.status = 201;
      return { message: 'Order pembayaran berhasil dibuat', data: order };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal membuat order pembayaran' };
    }
  }

  static async getStatus({
    params,
    set,
  }: {
    params: { orderId: string };
    set: { status?: number | string };
  }): Promise<Record<string, unknown>> {
    const order = await PaymentGatewayService.getOrderStatus(params.orderId);
    if (!order) {
      set.status = 404;
      return { error: 'Order pembayaran tidak ditemukan' };
    }
    return { data: order };
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async submitManualProof({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }

    try {
      const updated = await PaymentGatewayService.submitManualProof(params.orderId, body.buktiBayarUrl, body.catatan);
      return { message: 'Bukti transfer berhasil dikirim untuk verifikasi', data: updated };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal mengirim bukti transfer' };
    }
  }

  static async webhook({
    body,
    headers,
    query,
    request,
    set,
  }: {
    body: unknown;
    headers?: Record<string, string | string[] | undefined> | Headers;
    query?: Record<string, unknown>;
    request?: Request;
    set: { status?: number | string };
  }): Promise<Record<string, unknown>> {
    try {
      let rawBody: string | undefined;
      let payload: Record<string, unknown> = {};

      if (typeof body === 'string') {
        rawBody = body;
        if (body.trim().length > 0) {
          try {
            const parsed = JSON.parse(body);
            if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
              payload = parsed as Record<string, unknown>;
            } else {
              set.status = 400;
              return { error: 'Payload webhook harus berupa objek JSON' };
            }
          } catch {
            set.status = 400;
            return { error: 'Payload webhook bukan JSON yang valid' };
          }
        }
      } else if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
        payload = body as Record<string, unknown>;
        rawBody = JSON.stringify(payload);
        if (request) {
          try {
            const raw = await request.clone().text();
            if (raw.trim().length > 0) rawBody = raw;
          } catch {
            // Request stream sudah dikonsumsi parser; pakai serialisasi body.
          }
        }
      }

      const requestUrl = request ? new URL(request.url) : null;
      const providerHintRaw =
        query?.provider ??
        query?.providerId ??
        requestUrl?.searchParams.get('provider') ??
        requestUrl?.searchParams.get('providerId') ??
        undefined;
      const providerHint =
        typeof providerHintRaw === 'string' && providerHintRaw.trim() ? providerHintRaw.trim() : undefined;
      const path = requestUrl ? requestUrl.pathname : '/payments/webhook';

      const result = await PaymentGatewayService.handleWebhook(payload, {
        rawBody,
        headers,
        providerHint,
        path,
      });
      return { status: 'ok', data: result };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Gagal memproses webhook';
      const isSignatureError = /signature|tanda tangan|timestamp/i.test(message);
      set.status = isSignatureError ? 401 : 400;
      return { error: message };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async simulateSuccess({ params, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user) {
      set.status = 401;
      return { error: 'Silakan login terlebih dahulu' };
    }
    try {
      const order = await PaymentGatewayService.getOrderStatus(params.orderId);
      if (!order) {
        set.status = 404;
        return { error: 'Order pembayaran tidak ditemukan' };
      }
      const isStaff = hasRole(user, ['admin', 'keuangan']);
      if (!isStaff && order.userId !== user.id) {
        set.status = 403;
        return { error: 'Akses ditolak. Anda hanya dapat mensimulasikan order sendiri.' };
      }
      const result = await PaymentGatewayService.simulateSuccess(params.orderId);
      return { message: 'Simulasi pembayaran berhasil lunas', data: result };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal melakukan simulasi pembayaran' };
    }
  }

  // ─── ADMIN VERIFICATION ENDPOINTS ─────────────────────────────────────

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getVerificationQueue({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 15;
    const search = query?.search || undefined;
    const kategori = query?.kategori || 'all';
    const status = query?.status || 'pending';

    return await FinanceVerificationService.getQueue({ page, limit, search, kategori, status });
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async approveVerification({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    try {
      const updated = await FinanceVerificationService.approve(params.orderId, user.id, body?.catatan);
      return { message: 'Pembayaran berhasil disetujui dan diverifikasi', data: updated };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menyetujui pembayaran' };
    }
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async rejectVerification({ params, body, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    try {
      const updated = await FinanceVerificationService.reject(
        params.orderId,
        user.id,
        body?.alasan || 'Bukti bayar tidak valid',
      );
      return { message: 'Pembayaran telah ditolak', data: updated };
    } catch (e: unknown) {
      set.status = 400;
      return { error: e instanceof Error ? e.message : 'Gagal menolak pembayaran' };
    }
  }

  // ─── CASH FLOW REPORT ENDPOINTS ───────────────────────────────────────

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getCashFlowSummary({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    return await CashFlowService.getSummary(query || {});
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getCashFlowTrend({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    return await CashFlowService.getTrend(query || {});
  }

  // biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement
  static async getCashFlowLedger({ query, set, getCurrentUser }: AuthContext<any, any>): Promise<any> {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, ['admin', 'keuangan'])) {
      set.status = 403;
      return { error: 'Akses ditolak. Khusus staf administrasi keuangan.' };
    }

    const page = query?.page ? parseInt(query.page) : 1;
    const limit = query?.limit ? parseInt(query.limit) : 20;
    return await CashFlowService.getLedger({ ...query, page, limit });
  }
}
