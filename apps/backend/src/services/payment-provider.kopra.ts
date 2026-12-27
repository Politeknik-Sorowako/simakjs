import type { CallbackPayload, CreateQrisParams, CreateVaParams, PaymentProvider } from './payment-provider';
import {
  collectRawBodyCandidates,
  formatIsoWithOffset,
  getHeader,
  hmacBase64,
  hmacHex,
  isErrorResponseCode,
  isProductionLike,
  isTimestampWithinTolerance,
  matchesAnySignature,
  normalizeHeaders,
  readEnv,
  readObjectField,
  readStringField,
  sha256Hex,
} from './payment-provider.utils';

interface KopraConfig {
  baseUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  companyId: string;
  merchantId: string;
  timeoutMs: number;
}

function getKopraConfig(): KopraConfig {
  const baseUrl = (readEnv('KOPRA_BASE_URL') || 'https://sandbox.kopra.bankmandiri.co.id').replace(/\/+$/, '');
  return {
    baseUrl,
    tokenUrl: (readEnv('KOPRA_TOKEN_URL') || `${baseUrl}/oauth2/token`).trim(),
    clientId: readEnv('KOPRA_CLIENT_ID'),
    clientSecret: readEnv('KOPRA_CLIENT_SECRET'),
    companyId: readEnv('KOPRA_COMPANY_ID') || readEnv('SNAP_PARTNER_SERVICE_ID'),
    merchantId: readEnv('KOPRA_MERCHANT_ID') || readEnv('SNAP_MERCHANT_ID'),
    timeoutMs: 15_000,
  };
}

function requireKopraCredentials(config: KopraConfig): void {
  const missing: string[] = [];
  if (!config.clientId) missing.push('KOPRA_CLIENT_ID');
  if (!config.clientSecret) missing.push('KOPRA_CLIENT_SECRET');
  if (missing.length > 0) {
    throw new Error(`Konfigurasi Kopra belum lengkap: ${missing.join(', ')} wajib diatur`);
  }
}

interface CachedKopraToken {
  cacheKey: string;
  token: string;
  expiresAt: number;
}

let cachedKopraToken: CachedKopraToken | null = null;

function clearKopraTokenCache(): void {
  cachedKopraToken = null;
}

async function getKopraAccessToken(config: KopraConfig): Promise<string> {
  const staticToken = readEnv('KOPRA_ACCESS_TOKEN');
  if (staticToken) return staticToken;

  const cacheKey = `${config.tokenUrl}|${config.clientId}`;
  if (cachedKopraToken && cachedKopraToken.cacheKey === cacheKey && cachedKopraToken.expiresAt > Date.now() + 30_000) {
    return cachedKopraToken.token;
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  let response: Response;
  try {
    response = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`, 'utf8').toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`Token Kopra tidak dapat diminta: ${message}`);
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
      throw new Error(`Token Kopra mengembalikan respons tidak valid (HTTP ${response.status})`);
    }
  }
  if (!response.ok) {
    const message =
      readStringField(json, ['error_description', 'message', 'responseMessage']) || `HTTP ${response.status}`;
    throw new Error(`Token Kopra gagal: ${message}`);
  }
  const token = readStringField(json, ['access_token', 'accessToken', 'token']);
  if (!token) throw new Error('Token Kopra tidak ditemukan pada respons access token');
  const expiresInRaw = Number(readStringField(json, ['expires_in', 'expiresIn']) || '900');
  const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : 900;
  cachedKopraToken = { cacheKey, token, expiresAt: Date.now() + expiresIn * 1000 };
  return token;
}

async function kopraRequest(
  config: KopraConfig,
  method: 'POST' | 'GET',
  path: string,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  requireKopraCredentials(config);
  const token = await getKopraAccessToken(config);
  const url = `${config.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`Kopra API tidak dapat dihubungi: ${message}`);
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
      throw new Error(`Kopra API mengembalikan respons tidak valid (HTTP ${response.status})`);
    }
  }
  const statusCode = readStringField(json, ['responseCode', 'statusCode', 'status_code']);
  if (!response.ok || isErrorResponseCode(statusCode)) {
    const message =
      readStringField(json, ['responseMessage', 'status_message', 'error_message', 'message']) ||
      `HTTP ${response.status}`;
    throw new Error(`Kopra API error: ${message}`);
  }
  return json;
}

function buildKopraVaPayload(config: KopraConfig, params: CreateVaParams) {
  const companyPrefix = (config.companyId || params.merchantId || '8910').trim();
  const providedVa = (params.vaNumber ?? '').replace(/\s+/g, '');
  const customerNo = providedVa
    ? providedVa.startsWith(companyPrefix)
      ? providedVa.slice(companyPrefix.length)
      : providedVa
    : params.orderId.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  const virtualAccountNo = providedVa || `${companyPrefix}${customerNo}`;
  const expiredAt = params.expiredAt instanceof Date ? params.expiredAt : new Date(Date.now() + 24 * 60 * 60 * 1000);
  return {
    companyId: companyPrefix,
    merchantId: config.merchantId || params.merchantId || '',
    customerNo,
    virtualAccountNo,
    virtualAccountName: `SIMAK ${params.kategori}`.slice(0, 50),
    trxId: params.orderId,
    amount: { value: `${Math.round(params.nominal)}.00`, currency: 'IDR' },
    expiredDate: formatIsoWithOffset(expiredAt, 8),
  };
}

function verifyKopraCallback(payload: CallbackPayload): boolean {
  const config = getKopraConfig();
  const headers = normalizeHeaders(payload.headers as Record<string, string | string[] | undefined> | undefined);
  const signature =
    getHeader(headers, 'x-signature') ||
    getHeader(headers, 'x-callback-signature') ||
    readStringField(payload, ['signatureKey', 'signature_key', 'signature']);
  if (!signature) return false;

  const timestamp =
    getHeader(headers, 'x-timestamp') || readStringField(payload, ['timestamp', 'xTimestamp', 'requestTimestamp']);
  const toleranceRaw = Number(readEnv('KOPRA_CALLBACK_TOLERANCE_SECONDS') || '300');
  const toleranceSeconds = Number.isFinite(toleranceRaw) && toleranceRaw > 0 ? toleranceRaw : 300;
  if (timestamp && !isTimestampWithinTolerance(timestamp, toleranceSeconds)) return false;
  if (!timestamp && isProductionLike()) return false;

  const keys = [readEnv('PAYMENT_CALLBACK_HMAC_KEY'), readEnv('KOPRA_WEBHOOK_SECRET'), config.clientSecret].filter(
    (key): key is string => key.length > 0,
  );
  if (keys.length === 0) return false;

  const rawBodies = collectRawBodyCandidates(payload, payload.rawBody as string | undefined, [
    'rawBody',
    'headers',
    'signature',
    'signatureKey',
    'signature_key',
  ]);
  const method = readStringField(payload, ['httpMethod']) || 'POST';
  const path =
    readStringField(payload, ['callbackPath', 'path']) ||
    getHeader(headers, 'x-callback-path') ||
    getHeader(headers, 'x-original-url') ||
    '/payments/webhook';
  const normalizedPath =
    path.startsWith('http://') || path.startsWith('https://')
      ? (() => {
          try {
            return new URL(path).pathname;
          } catch {
            return '/payments/webhook';
          }
        })()
      : path.startsWith('/')
        ? path
        : `/${path}`;

  for (const rawBody of rawBodies) {
    const candidates: string[] = [];
    for (const key of keys) {
      candidates.push(
        hmacHex('sha256', key, rawBody),
        hmacHex('sha256', key, rawBody).toUpperCase(),
        hmacBase64('sha256', key, rawBody),
        hmacHex('sha512', key, rawBody),
        hmacBase64('sha512', key, rawBody),
      );
      if (timestamp) {
        const digest = sha256Hex(rawBody).toLowerCase();
        const stringToSign = `${method.toUpperCase()}:${normalizedPath}:${digest}:${timestamp}`;
        candidates.push(hmacBase64('sha512', key, stringToSign), hmacHex('sha512', key, stringToSign));
      }
    }
    if (matchesAnySignature(candidates, signature)) return true;
  }
  return false;
}

/**
 * Provider integrasi langsung Bank Mandiri (Kopra H2H) dengan OAuth2
 * client-credentials. Kontrak endpoint mengikuti ADR SNAP-aware; base URL dan
 * token URL dapat diarahkan via env tanpa mengubah kode.
 */
export const KopraH2hProvider: PaymentProvider = {
  id: 'kopra_h2h',

  async createVA(params: CreateVaParams) {
    const config = getKopraConfig();
    const payload = buildKopraVaPayload(config, params);
    const json = await kopraRequest(config, 'POST', '/v1.0/transfer-va/create-va', payload);
    const vaNumber = readStringField(json, ['virtualAccountNo', 'vaNumber', 'va_number']) || payload.virtualAccountNo;
    if (!vaNumber) throw new Error('Kopra tidak mengembalikan nomor Virtual Account');
    const externalRef =
      readStringField(json, ['referenceNo', 'transactionId', 'originalReferenceNo', 'trxId']) || params.orderId;
    return { vaNumber, externalRef };
  },

  async generateQRIS(params: CreateQrisParams) {
    const config = getKopraConfig();
    const expiredAt = params.expiredAt instanceof Date ? params.expiredAt : new Date(Date.now() + 15 * 60 * 1000);
    const payload: Record<string, unknown> = {
      partnerReferenceNo: params.orderId,
      merchantId: config.merchantId,
      amount: { value: `${Math.round(params.nominal)}.00`, currency: 'IDR' },
      validityPeriod: {
        startTime: formatIsoWithOffset(new Date(), 8),
        endTime: formatIsoWithOffset(expiredAt, 8),
      },
      trxId: params.orderId,
    };
    const json = await kopraRequest(config, 'POST', '/v1.0/qr/qr-mpm-generate', payload);
    const nested = readObjectField(json, 'additionalInfo');
    const qrString =
      readStringField(json, ['qrContent', 'qrString', 'qr_code', 'qrCode']) ||
      (nested ? readStringField(nested, ['qrContent', 'qrString', 'qrCode']) : '');
    if (!qrString) throw new Error('Kopra tidak mengembalikan QRIS');
    const externalRef = readStringField(json, ['referenceNo', 'transactionId', 'partnerReferenceNo']) || params.orderId;
    return { qrString, externalRef };
  },

  verifyCallback(payload: CallbackPayload) {
    return verifyKopraCallback(payload);
  },

  async queryStatus(externalRef: string) {
    const config = getKopraConfig();
    const ref = String(externalRef ?? '').trim();
    if (!ref) throw new Error('Referensi transaksi Kopra wajib diisi');
    const json = await kopraRequest(config, 'POST', '/v1.0/transfer-va/status', {
      originalPartnerReferenceNo: ref,
      serviceCode: '54',
    });
    const status =
      readStringField(json, ['latestTransactionStatus', 'transactionStatus', 'paymentStatus', 'status']) || 'unknown';
    return { status };
  },

  async importStatement() {
    return [];
  },
};

/** Alias eksplisit untuk nama provider webhook Kopra pada tiket Sprint 2.5. */
export const KopraWebhookProvider = KopraH2hProvider;

export { clearKopraTokenCache };
