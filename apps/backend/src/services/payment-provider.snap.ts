import crypto from 'node:crypto';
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
  normalizePrivateKey,
  readEnv,
  readObjectField,
  readStringField,
  sha256Hex,
} from './payment-provider.utils';

interface SnapConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  privateKey: string;
  publicKey: string;
  channelId: string;
  partnerId: string;
  partnerServiceId: string;
  merchantId: string;
  timeoutMs: number;
}

function getSnapConfig(): SnapConfig {
  return {
    baseUrl: (readEnv('SNAP_BASE_URL') || 'https://sandbox.snap.bankmandiri.co.id').replace(/\/+$/, ''),
    clientId: readEnv('SNAP_CLIENT_ID'),
    clientSecret: readEnv('SNAP_CLIENT_SECRET'),
    privateKey: normalizePrivateKey(readEnv('SNAP_PRIVATE_KEY')),
    publicKey: normalizePrivateKey(readEnv('SNAP_SIGNATURE_PUBLIC_KEY')),
    channelId: readEnv('SNAP_CHANNEL_ID') || '95221',
    partnerId: readEnv('SNAP_PARTNER_ID') || readEnv('SNAP_CLIENT_ID'),
    partnerServiceId: readEnv('SNAP_PARTNER_SERVICE_ID') || readEnv('KOPRA_COMPANY_ID'),
    merchantId: readEnv('SNAP_MERCHANT_ID') || readEnv('KOPRA_MERCHANT_ID'),
    timeoutMs: 15_000,
  };
}

function requireSnapCredentials(config: SnapConfig): void {
  const missing: string[] = [];
  if (!config.clientId) missing.push('SNAP_CLIENT_ID');
  if (!config.clientSecret) missing.push('SNAP_CLIENT_SECRET');
  if (missing.length > 0) {
    throw new Error(`Konfigurasi SNAP belum lengkap: ${missing.join(', ')} wajib diatur`);
  }
}

function snapTimestamp(date: Date = new Date()): string {
  // SNAP menerima ISO-8601 dengan offset zona waktu (WIB +07:00).
  return formatIsoWithOffset(date, 7);
}

interface CachedToken {
  cacheKey: string;
  token: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

function clearSnapTokenCache(): void {
  cachedToken = null;
}

async function getSnapAccessToken(config: SnapConfig): Promise<string> {
  const staticToken = readEnv('SNAP_ACCESS_TOKEN');
  if (staticToken) return staticToken;

  const cacheKey = `${config.baseUrl}|${config.clientId}`;
  if (cachedToken && cachedToken.cacheKey === cacheKey && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.token;
  }
  if (!config.privateKey) {
    throw new Error('SNAP_PRIVATE_KEY belum dikonfigurasi untuk menandatangani permintaan access token');
  }

  const timestamp = snapTimestamp();
  const stringToSign = `${config.clientId}|${timestamp}`;
  let signature: string;
  try {
    signature = crypto.sign('RSA-SHA256', Buffer.from(stringToSign, 'utf8'), config.privateKey).toString('base64');
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`Gagal menandatangani access token SNAP: ${message}`);
  }

  const url = `${config.baseUrl}/access-token/v1.0/token`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CLIENT-KEY': config.clientId,
        'X-TIMESTAMP': timestamp,
        'X-SIGNATURE': signature,
      },
      body: JSON.stringify({ grantType: 'client_credentials' }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`Token SNAP tidak dapat diminta: ${message}`);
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
      throw new Error(`Token SNAP mengembalikan respons tidak valid (HTTP ${response.status})`);
    }
  }
  if (!response.ok) {
    const message =
      readStringField(json, ['responseMessage', 'error_description', 'message']) || `HTTP ${response.status}`;
    throw new Error(`Token SNAP gagal: ${message}`);
  }
  const token = readStringField(json, ['accessToken', 'access_token', 'token']);
  if (!token) throw new Error('Token SNAP tidak ditemukan pada respons access token');
  const expiresInRaw = Number(readStringField(json, ['expiresIn', 'expires_in']) || '900');
  const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : 900;
  cachedToken = { cacheKey, token, expiresAt: Date.now() + expiresIn * 1000 };
  return token;
}

function normalizeRelativePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

async function signedSnapRequest(
  config: SnapConfig,
  method: 'POST' | 'GET',
  path: string,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  requireSnapCredentials(config);
  const token = await getSnapAccessToken(config);
  const relativePath = normalizeRelativePath(path);
  const bodyText = body !== undefined ? JSON.stringify(body) : '';
  const timestamp = snapTimestamp();
  const bodyHash = sha256Hex(bodyText).toLowerCase();
  const stringToSign = `${method}:${relativePath}:${bodyHash}:${timestamp}`;
  const signature = hmacBase64('sha512', config.clientSecret, stringToSign);
  const externalId = crypto.randomUUID().replace(/-/g, '');

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${relativePath}`, {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-CLIENT-KEY': config.clientId,
        'X-TIMESTAMP': timestamp,
        'X-SIGNATURE': signature,
        'X-EXTERNAL-ID': externalId,
        'CHANNEL-ID': config.channelId,
        'X-PARTNER-ID': config.partnerId || config.clientId,
      },
      body: body !== undefined ? bodyText : undefined,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : 'Unknown error';
    throw new Error(`SNAP API tidak dapat dihubungi: ${message}`);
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
      throw new Error(`SNAP API mengembalikan respons tidak valid (HTTP ${response.status})`);
    }
  }
  const responseCode = readStringField(json, ['responseCode']);
  if (!response.ok || isErrorResponseCode(responseCode)) {
    const message =
      readStringField(json, ['responseMessage', 'status_message', 'error_message', 'message']) ||
      `HTTP ${response.status}`;
    throw new Error(`SNAP API error: ${message}`);
  }
  return json;
}

function resolvePartnerServiceId(config: SnapConfig, merchantId?: string): string {
  const raw = (config.partnerServiceId || merchantId || '00000000').trim();
  // SNAP: partnerServiceId 8 karakter, right-aligned space padded.
  return raw.length >= 8 ? raw.slice(0, 8) : raw.padStart(8, ' ');
}

function buildSnapVaPayload(config: SnapConfig, params: CreateVaParams) {
  const partnerServiceId = resolvePartnerServiceId(config, params.merchantId);
  const partnerTrimmed = partnerServiceId.trim();
  const providedVa = (params.vaNumber ?? '').replace(/\s+/g, '');
  let customerNo: string;
  let virtualAccountNo: string;
  if (providedVa) {
    customerNo = providedVa.startsWith(partnerTrimmed) ? providedVa.slice(partnerTrimmed.length) : providedVa;
    virtualAccountNo = providedVa;
  } else {
    customerNo =
      params.orderId.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    virtualAccountNo = `${partnerTrimmed}${customerNo}`;
  }
  const expiredAt = params.expiredAt instanceof Date ? params.expiredAt : new Date(Date.now() + 24 * 60 * 60 * 1000);
  return {
    partnerServiceId,
    customerNo,
    virtualAccountNo,
    virtualAccountName: `SIMAK ${params.kategori}`.slice(0, 50),
    virtualAccountEmail: '',
    virtualAccountPhone: '',
    trxId: params.orderId,
    totalAmount: { value: `${Math.round(params.nominal)}.00`, currency: 'IDR' },
    expiredDate: formatIsoWithOffset(expiredAt, 7),
  };
}

function snapResponseMessage(json: Record<string, unknown>, fallback: string): string {
  return readStringField(json, ['responseMessage', 'status_message', 'error_message', 'message']) || fallback;
}

function buildSnapCallbackStringToSign(path: string, bodyDigest: string, timestamp: string, method = 'POST'): string {
  return `${method.toUpperCase()}:${normalizeRelativePath(path)}:${bodyDigest}:${timestamp}`;
}

function resolveCallbackPath(headers: Record<string, string>, payload: Record<string, unknown>): string {
  const explicit =
    readStringField(payload, ['callbackPath', 'path']) ||
    getHeader(headers, 'x-callback-path') ||
    getHeader(headers, 'x-original-url') ||
    getHeader(headers, 'x-forwarded-uri') ||
    '/payments/webhook';
  if (explicit.startsWith('http://') || explicit.startsWith('https://')) {
    try {
      return new URL(explicit).pathname;
    } catch {
      return '/payments/webhook';
    }
  }
  return explicit.startsWith('/') ? explicit : `/${explicit}`;
}

function verifySnapSignature(payload: CallbackPayload): boolean {
  const config = getSnapConfig();
  const headers = normalizeHeaders(payload.headers as Record<string, string | string[] | undefined> | undefined);
  const signature =
    getHeader(headers, 'x-signature') || readStringField(payload, ['signatureKey', 'signature_key', 'signature']);
  if (!signature) return false;

  const timestamp =
    getHeader(headers, 'x-timestamp') || readStringField(payload, ['timestamp', 'xTimestamp', 'requestTimestamp']);
  const toleranceRaw = Number(readEnv('SNAP_CALLBACK_TOLERANCE_SECONDS') || '300');
  const toleranceSeconds = Number.isFinite(toleranceRaw) && toleranceRaw > 0 ? toleranceRaw : 300;
  if (timestamp && !isTimestampWithinTolerance(timestamp, toleranceSeconds)) return false;
  if (!timestamp && isProductionLike()) return false;

  const rawBodies = collectRawBodyCandidates(payload, payload.rawBody as string | undefined, [
    'rawBody',
    'headers',
    'signature',
    'signatureKey',
    'signature_key',
  ]);
  const resolvedPath = resolveCallbackPath(headers, payload);
  const candidatePaths = [...new Set([resolvedPath, '/payments/webhook', '/v1.0/transfer-va/payment'])];
  const method = readStringField(payload, ['httpMethod']) || 'POST';
  const hmacKeys = [config.clientSecret, readEnv('PAYMENT_CALLBACK_HMAC_KEY'), readEnv('SNAP_WEBHOOK_SECRET')].filter(
    (key): key is string => key.length > 0,
  );

  for (const rawBody of rawBodies) {
    const digests = new Set<string>();
    digests.add(sha256Hex(rawBody).toLowerCase());
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed !== null && typeof parsed === 'object') {
        digests.add(sha256Hex(JSON.stringify(parsed)).toLowerCase());
      }
    } catch {
      // rawBody bukan JSON — cukup digest raw.
    }

    for (const digest of digests) {
      if (timestamp) {
        for (const path of candidatePaths) {
          const stringToSign = buildSnapCallbackStringToSign(path, digest, timestamp, method);
          if (config.publicKey) {
            try {
              const valid = crypto.verify(
                'RSA-SHA256',
                Buffer.from(stringToSign, 'utf8'),
                config.publicKey,
                Buffer.from(signature, 'base64'),
              );
              if (valid) return true;
            } catch {
              // Public key tidak valid / bukan format RSA — lanjut ke HMAC.
            }
          }
          for (const key of hmacKeys) {
            const expectedValues = [
              hmacBase64('sha512', key, stringToSign),
              hmacHex('sha512', key, stringToSign),
              hmacBase64('sha256', key, stringToSign),
              hmacHex('sha256', key, stringToSign),
            ];
            if (matchesAnySignature(expectedValues, signature)) return true;
          }
        }
      } else {
        // Fallback non-SNAP (dev/test atau webhook HMAC sederhana): HMAC body mentah.
        for (const key of hmacKeys) {
          const expectedValues = [
            hmacBase64('sha512', key, rawBody),
            hmacHex('sha512', key, rawBody),
            hmacBase64('sha256', key, rawBody),
            hmacHex('sha256', key, rawBody),
          ];
          if (matchesAnySignature(expectedValues, signature)) return true;
        }
      }
    }
  }
  return false;
}

export const SnapProvider: PaymentProvider = {
  id: 'snap',

  async createVA(params: CreateVaParams) {
    const config = getSnapConfig();
    const payload = buildSnapVaPayload(config, params);
    const json = await signedSnapRequest(config, 'POST', '/v1.0/transfer-va/create-va', payload);
    const vaNumber = readStringField(json, ['virtualAccountNo']) || payload.virtualAccountNo;
    const externalRef =
      readStringField(json, ['referenceNo', 'transactionId', 'originalReferenceNo', 'trxId']) || params.orderId;
    if (!vaNumber) {
      throw new Error(`SNAP tidak mengembalikan virtualAccountNo: ${snapResponseMessage(json, 'respons kosong')}`);
    }
    return { vaNumber, externalRef };
  },

  async generateQRIS(params: CreateQrisParams) {
    const config = getSnapConfig();
    requireSnapCredentials(config);
    const expiredAt = params.expiredAt instanceof Date ? params.expiredAt : new Date(Date.now() + 15 * 60 * 1000);
    const payload: Record<string, unknown> = {
      partnerReferenceNo: params.orderId,
      amount: { value: `${Math.round(params.nominal)}.00`, currency: 'IDR' },
      validityPeriod: {
        startTime: formatIsoWithOffset(new Date(), 7),
        endTime: formatIsoWithOffset(expiredAt, 7),
      },
      additionalInfo: {
        merchantId: config.merchantId,
        kategori: params.kategori,
      },
    };
    const json = await signedSnapRequest(config, 'POST', '/v1.0/qr/qr-mpm-generate', payload);
    const nested = readObjectField(json, 'additionalInfo');
    const qrString =
      readStringField(json, ['qrContent', 'qrString', 'qr_code', 'qrCode']) ||
      (nested ? readStringField(nested, ['qrContent', 'qrString', 'qrCode']) : '');
    if (!qrString) {
      throw new Error(`SNAP tidak mengembalikan QRIS: ${snapResponseMessage(json, 'respons kosong')}`);
    }
    const externalRef = readStringField(json, ['referenceNo', 'transactionId', 'partnerReferenceNo']) || params.orderId;
    return { qrString, externalRef };
  },

  verifyCallback(payload: CallbackPayload) {
    return verifySnapSignature(payload);
  },

  async queryStatus(externalRef: string) {
    const config = getSnapConfig();
    const ref = String(externalRef ?? '').trim();
    if (!ref) throw new Error('Referensi transaksi SNAP wajib diisi');
    const json = await signedSnapRequest(config, 'POST', '/v1.0/transfer-va/status', {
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

export { clearSnapTokenCache };
