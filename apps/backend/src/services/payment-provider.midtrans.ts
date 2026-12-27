import type { CallbackPayload, CreateQrisParams, CreateVaParams, PaymentProvider } from './payment-provider';
import { constantTimeEqual, formatIsoWithOffset, readEnv, readStringField, sha512Hex } from './payment-provider.utils';

export interface MidtransConfig {
  serverKey: string;
  clientKey: string;
  isProduction: boolean;
  baseUrl: string;
  timeoutMs: number;
}

export function isMidtransProduction(): boolean {
  return readEnv('MIDTRANS_IS_PRODUCTION').toLowerCase() === 'true';
}

export function getMidtransConfig(): MidtransConfig {
  const explicitBaseUrl = readEnv('MIDTRANS_API_BASE_URL');
  const isProduction = isMidtransProduction();
  return {
    serverKey: readEnv('MIDTRANS_SERVER_KEY'),
    clientKey: readEnv('MIDTRANS_CLIENT_KEY'),
    isProduction,
    baseUrl: (
      explicitBaseUrl || (isProduction ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com')
    ).replace(/\/+$/, ''),
    timeoutMs: 15_000,
  };
}

function requireConfig(): MidtransConfig {
  const config = getMidtransConfig();
  if (!config.serverKey) {
    throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi. Provider Midtrans tidak dapat memanggil API.');
  }
  return config;
}

function midtransAuthHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey}:`, 'utf8').toString('base64')}`;
}

function buildCustomExpiry(expiredAt: Date): Record<string, unknown> | undefined {
  if (!(expiredAt instanceof Date) || Number.isNaN(expiredAt.getTime())) return undefined;
  const durationMinutes = Math.max(1, Math.ceil((expiredAt.getTime() - Date.now()) / 60_000));
  return {
    order_time: formatMidtransOrderTime(new Date()),
    expiry_duration: durationMinutes,
    unit: 'minute',
  };
}

function formatMidtransOrderTime(date: Date): string {
  // Midtrans Core API mensyaratkan custom_expiry.order_time dalam zona GMT+7 (+0700).
  const iso = formatIsoWithOffset(date, 7);
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 19);
  const offset = iso.slice(19).replace(':', '');
  return `${datePart} ${timePart} ${offset}`;
}

async function midtransRequest(
  config: MidtransConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const url = `${config.baseUrl}${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: midtransAuthHeader(config.serverKey),
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`Midtrans API tidak dapat dihubungi: ${message}`);
  }

  const rawText = await response.text();
  let json: Record<string, unknown> = {};
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        json = parsed as Record<string, unknown>;
      }
    } catch {
      throw new Error(`Midtrans API mengembalikan respons tidak valid (HTTP ${response.status})`);
    }
  }

  const statusCodeRaw = readStringField(json, ['status_code']);
  const statusCodeNumber = Number(statusCodeRaw);
  const statusMessage =
    readStringField(json, ['status_message', 'error_message', 'message']) || `HTTP ${response.status}`;

  if (!response.ok || (Number.isFinite(statusCodeNumber) && statusCodeNumber >= 400)) {
    throw new Error(`Midtrans API error: ${statusMessage}`);
  }
  if (!Number.isFinite(statusCodeNumber) && !response.ok) {
    throw new Error(`Midtrans API error: ${statusMessage}`);
  }
  return json;
}

function extractVaNumberResponse(json: Record<string, unknown>): string {
  const vaNumbers = json.va_numbers;
  if (Array.isArray(vaNumbers)) {
    for (const item of vaNumbers) {
      if (item === null || typeof item !== 'object') continue;
      const vaNumber = readStringField(item as Record<string, unknown>, ['va_number']);
      if (vaNumber) return vaNumber;
    }
  }
  const permataVa = readStringField(json, ['permata_va_number']);
  if (permataVa) return permataVa;

  const billKey = readStringField(json, ['bill_key']);
  const billerCode = readStringField(json, ['biller_code']);
  if (billKey) return billerCode ? `${billerCode}${billKey}` : billKey;

  const directVa = readStringField(json, ['va_number', 'virtual_account_number']);
  if (directVa) return directVa;

  throw new Error('Midtrans tidak mengembalikan nomor Virtual Account pada respons charge');
}

function extractQrStringResponse(json: Record<string, unknown>): string {
  const direct = readStringField(json, ['qr_string', 'qrString', 'qr_code_string', 'qr_content']);
  if (direct) return direct;

  const actions = json.actions;
  if (Array.isArray(actions)) {
    let fallbackUrl = '';
    for (const action of actions) {
      if (action === null || typeof action !== 'object') continue;
      const entry = action as Record<string, unknown>;
      const name = readStringField(entry, ['name']).toLowerCase();
      const url = readStringField(entry, ['url']);
      if (!url) continue;
      if (name.includes('qr') || name.includes('generate-qr-code')) return url;
      if (!fallbackUrl) fallbackUrl = url;
    }
    if (fallbackUrl) return fallbackUrl;
  }

  const url = readStringField(json, ['qr_code_url', 'qr_url']);
  if (url) return url;
  throw new Error('Midtrans tidak mengembalikan qr_string QRIS pada respons charge');
}

function errorDescriptionFromResponse(json: Record<string, unknown>, fallback: string): string {
  const errorMessages = json.error_messages;
  if (Array.isArray(errorMessages) && errorMessages.length > 0) {
    const messages = errorMessages.filter((item): item is string => typeof item === 'string');
    if (messages.length > 0) return messages.join('; ');
  }
  return readStringField(json, ['status_message', 'error_message', 'message']) || fallback;
}

/**
 * Provider Midtrans nyata (Core API) sebagai fallback produksi-siap.
 *
 * Keputusan VA: Midtrans mengimplementasikan **dynamic VA per transaksi**
 * (`transaction_details.order_id`), karena VA statis/fixed per NIM hanya
 * didukung sebagian channel dan bergantung perjanjian merchant. Identitas
 * mahasiswa/pendaftar tetap ditautkan melalui order SIMAK (`orderId`),
 * `customer_details`, dan pemetaan `order_id` pada callback.
 */
export const MidtransProvider: PaymentProvider = {
  id: 'midtrans',

  async createVA(params: CreateVaParams) {
    const config = requireConfig();
    if (!Number.isFinite(params.nominal) || params.nominal <= 0) {
      throw new Error('Nominal pembayaran harus lebih besar dari 0');
    }
    if (!params.orderId) {
      throw new Error('orderId wajib diisi untuk membuat VA Midtrans');
    }

    const rawBank = (params.channelKode || 'mandiri').trim().toLowerCase();
    const isMandiriBill = rawBank === 'mandiri' || rawBank === 'echannel';
    const payload: Record<string, unknown> = {
      transaction_details: {
        order_id: params.orderId,
        gross_amount: Math.round(params.nominal),
      },
      payment_type: isMandiriBill ? 'echannel' : 'bank_transfer',
    };
    if (isMandiriBill) {
      payload.echannel = {
        bill_info1: 'Pembayaran',
        bill_info2: `SIMAK ${params.kategori}`.slice(0, 50),
      };
    } else {
      payload.bank_transfer = { bank: rawBank };
    }
    const customExpiry = buildCustomExpiry(params.expiredAt);
    if (customExpiry) payload.custom_expiry = customExpiry;

    const json = await midtransRequest(config, 'POST', '/v2/charge', payload);
    const transactionStatus = readStringField(json, ['transaction_status']).toLowerCase();
    if (transactionStatus === 'deny' || transactionStatus === 'cancel' || transactionStatus === 'failure') {
      throw new Error(
        `Midtrans menolak pembuatan VA: ${errorDescriptionFromResponse(json, transactionStatus || 'gagal')}`,
      );
    }
    const vaNumber = extractVaNumberResponse(json);
    const externalRef = readStringField(json, ['transaction_id']) || params.orderId;
    return { vaNumber, externalRef };
  },

  async generateQRIS(params: CreateQrisParams) {
    const config = requireConfig();
    if (!Number.isFinite(params.nominal) || params.nominal <= 0) {
      throw new Error('Nominal pembayaran harus lebih besar dari 0');
    }
    if (!params.orderId) {
      throw new Error('orderId wajib diisi untuk membuat QRIS Midtrans');
    }

    const payload: Record<string, unknown> = {
      transaction_details: {
        order_id: params.orderId,
        gross_amount: Math.round(params.nominal),
      },
      payment_type: 'qris',
    };
    const customExpiry = buildCustomExpiry(params.expiredAt);
    if (customExpiry) payload.custom_expiry = customExpiry;

    const json = await midtransRequest(config, 'POST', '/v2/charge', payload);
    const transactionStatus = readStringField(json, ['transaction_status']).toLowerCase();
    if (transactionStatus === 'deny' || transactionStatus === 'cancel' || transactionStatus === 'failure') {
      throw new Error(
        `Midtrans menolak pembuatan QRIS: ${errorDescriptionFromResponse(json, transactionStatus || 'gagal')}`,
      );
    }
    const qrString = extractQrStringResponse(json);
    const externalRef = readStringField(json, ['transaction_id']) || params.orderId;
    return { qrString, externalRef };
  },

  verifyCallback(payload: CallbackPayload) {
    const serverKey = readEnv('MIDTRANS_SERVER_KEY');
    // Fail-closed: provider Midtrans nyata selalu mensyaratkan server key & signature.
    if (!serverKey) return false;

    const orderId = readStringField(payload, ['orderId', 'order_id']);
    const statusCode = readStringField(payload, ['statusCode', 'status_code']);
    const grossAmount = readStringField(payload, ['grossAmount', 'gross_amount']);
    const signatureKey = readStringField(payload, ['signatureKey', 'signature_key']);
    if (!orderId || !statusCode || !grossAmount || !signatureKey) return false;

    const expected = sha512Hex(`${orderId}${statusCode}${grossAmount}${serverKey}`);
    return constantTimeEqual(expected, signatureKey.toLowerCase());
  },

  async queryStatus(externalRef: string) {
    const config = requireConfig();
    const ref = String(externalRef ?? '').trim();
    if (!ref) throw new Error('Referensi transaksi Midtrans wajib diisi');
    const json = await midtransRequest(config, 'GET', `/v2/${encodeURIComponent(ref)}/status`);
    const status = readStringField(json, ['transaction_status', 'status']);
    return { status: status || 'unknown' };
  },

  async importStatement() {
    return [];
  },
};
