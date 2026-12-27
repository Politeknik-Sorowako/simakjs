import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import crypto from 'node:crypto';
import { KopraWebhookProvider, MidtransProvider, SnapProvider } from '../services/payment-provider';
import { clearKopraTokenCache } from '../services/payment-provider.kopra';
import { clearSnapTokenCache } from '../services/payment-provider.snap';
import { hmacBase64, hmacHex, sha256Hex } from '../services/payment-provider.utils';
import { SystemParameterService } from '../services/system-parameter.service';

const MANAGED_ENV_KEYS = [
  'MIDTRANS_SERVER_KEY',
  'MIDTRANS_CLIENT_KEY',
  'MIDTRANS_IS_PRODUCTION',
  'MIDTRANS_API_BASE_URL',
  'SNAP_BASE_URL',
  'SNAP_CLIENT_ID',
  'SNAP_CLIENT_SECRET',
  'SNAP_PRIVATE_KEY',
  'SNAP_SIGNATURE_PUBLIC_KEY',
  'SNAP_PARTNER_SERVICE_ID',
  'SNAP_ACCESS_TOKEN',
  'SNAP_WEBHOOK_SECRET',
  'KOPRA_BASE_URL',
  'KOPRA_TOKEN_URL',
  'KOPRA_CLIENT_ID',
  'KOPRA_CLIENT_SECRET',
  'KOPRA_COMPANY_ID',
  'KOPRA_MERCHANT_ID',
  'KOPRA_WEBHOOK_SECRET',
  'KOPRA_ACCESS_TOKEN',
  'PAYMENT_CALLBACK_HMAC_KEY',
] as const;

const originalEnv = new Map<string, string | undefined>();

function snapshotEnv() {
  for (const key of MANAGED_ENV_KEYS) {
    if (!originalEnv.has(key)) originalEnv.set(key, process.env[key]);
  }
}

function restoreEnv() {
  for (const [key, value] of originalEnv.entries()) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnv.clear();
}

function clearManagedEnv() {
  for (const key of MANAGED_ENV_KEYS) delete process.env[key];
}

beforeEach(() => {
  snapshotEnv();
  clearManagedEnv();
  clearSnapTokenCache();
  clearKopraTokenCache();
  SystemParameterService.clearCache();
});

afterEach(() => {
  restoreEnv();
  clearSnapTokenCache();
  clearKopraTokenCache();
});

describe('MidtransProvider — API nyata & verifikasi callback', () => {
  it('menolak eksplisit saat MIDTRANS_SERVER_KEY belum dikonfigurasi', async () => {
    await expect(
      MidtransProvider.createVA({
        kategori: 'ukt',
        nominal: 500_000,
        orderId: 'UKT-NOKEY',
        expiredAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow('MIDTRANS_SERVER_KEY');
    expect(
      MidtransProvider.verifyCallback({
        orderId: 'UKT-1',
        status: 'settlement',
        statusCode: '200',
        grossAmount: '10000',
        signatureKey: 'invalid',
      }),
    ).toBe(false);
  });

  it('memanggil Core API /v2/charge (VA & QRIS) dan query status dengan Basic Auth', async () => {
    const requests: Array<{ path: string; auth: string; body: Record<string, unknown> | null }> = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        let body: Record<string, unknown> | null = null;
        if (request.method === 'POST') body = (await request.json()) as Record<string, unknown>;
        requests.push({
          path: url.pathname,
          auth: request.headers.get('authorization') ?? '',
          body,
        });
        if (url.pathname === '/v2/charge') {
          if (body?.payment_type === 'qris') {
            return Response.json({
              status_code: '201',
              transaction_status: 'pending',
              transaction_id: 'trx-qris-1',
              qr_string: '00020101021226600016ID.CO.TEST6304ABCD',
            });
          }
          return Response.json({
            status_code: '201',
            transaction_status: 'pending',
            transaction_id: 'trx-va-1',
            va_numbers: [{ bank: 'bca', va_number: '1234567890123456' }],
          });
        }
        if (url.pathname === '/v2/trx-va-1/status') {
          return Response.json({ status_code: '200', transaction_status: 'settlement' });
        }
        return new Response('not found', { status: 404 });
      },
    });

    try {
      process.env.MIDTRANS_SERVER_KEY = 'server-key-test';
      process.env.MIDTRANS_CLIENT_KEY = 'client-key-test';
      process.env.MIDTRANS_IS_PRODUCTION = 'false';
      process.env.MIDTRANS_API_BASE_URL = `http://127.0.0.1:${server.port}`;

      const va = await MidtransProvider.createVA({
        kategori: 'ukt',
        nominal: 1_250_000,
        orderId: 'UKT-MIDTRANS-1',
        channelKode: 'bca',
        expiredAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      expect(va.vaNumber).toBe('1234567890123456');
      expect(va.externalRef).toBe('trx-va-1');

      const qris = await MidtransProvider.generateQRIS({
        kategori: 'ukt',
        nominal: 500_000,
        orderId: 'UKT-MIDTRANS-QR',
        expiredAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      expect(qris.qrString).toBe('00020101021226600016ID.CO.TEST6304ABCD');
      expect(qris.externalRef).toBe('trx-qris-1');

      const status = await MidtransProvider.queryStatus('trx-va-1');
      expect(status.status).toBe('settlement');

      const expectedAuth = `Basic ${Buffer.from('server-key-test:', 'utf8').toString('base64')}`;
      expect(requests.every((item) => item.auth === expectedAuth)).toBe(true);
      const vaRequest = requests.find((item) => item.body?.payment_type === 'bank_transfer');
      expect(vaRequest?.body?.transaction_details).toEqual({
        order_id: 'UKT-MIDTRANS-1',
        gross_amount: 1_250_000,
      });
      expect(vaRequest?.body?.bank_transfer).toEqual({ bank: 'bca' });
      const customExpiry = vaRequest?.body?.custom_expiry as Record<string, unknown> | undefined;
      expect(customExpiry?.unit).toBe('minute');
      expect(String(customExpiry?.order_time ?? '')).toMatch(/\+0700$/);
      const qrisRequest = requests.find((item) => item.body?.payment_type === 'qris');
      expect(qrisRequest).toBeTruthy();
    } finally {
      server.stop(true);
    }
  });

  it('menggunakan echannel/biller + bill_key untuk channel Mandiri', async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        capturedBody = (await request.json()) as Record<string, unknown>;
        return Response.json({
          status_code: '201',
          transaction_status: 'pending',
          transaction_id: 'trx-echannel-1',
          biller_code: '70001',
          bill_key: '1122334455',
        });
      },
    });
    try {
      process.env.MIDTRANS_SERVER_KEY = 'server-key-test';
      process.env.MIDTRANS_API_BASE_URL = `http://127.0.0.1:${server.port}`;
      const result = await MidtransProvider.createVA({
        kategori: 'pmb_pendaftaran',
        nominal: 300_000,
        orderId: 'PMB-MIDTRANS-1',
        channelKode: 'mandiri',
        expiredAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      expect(capturedBody?.payment_type).toBe('echannel');
      expect(result.vaNumber).toBe('700011122334455');
    } finally {
      server.stop(true);
    }
  });

  it('memverifikasi signature SHA-512 callback sesuai spesifikasi Midtrans', () => {
    process.env.MIDTRANS_SERVER_KEY = 'server-secret';
    const orderId = 'UKT-CALLBACK-1';
    const statusCode = '200';
    const grossAmount = '1500000.00';
    const validSignature = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}server-secret`)
      .digest('hex');

    expect(
      MidtransProvider.verifyCallback({
        orderId,
        status: 'settlement',
        statusCode,
        grossAmount,
        signatureKey: validSignature,
      }),
    ).toBe(true);
    expect(
      MidtransProvider.verifyCallback({
        orderId,
        status: 'settlement',
        statusCode,
        grossAmount,
        signatureKey: 'tampered',
      }),
    ).toBe(false);
  });
});

describe('SnapProvider & KopraWebhookProvider — adapter bank direct', () => {
  it('fail-explicit saat kredensial SNAP/Kopra belum dikonfigurasi (tidak fallback ke mock)', async () => {
    await expect(
      SnapProvider.createVA({
        kategori: 'ukt',
        nominal: 100_000,
        orderId: 'UKT-SNAP-NOCFG',
        expiredAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow('Konfigurasi SNAP belum lengkap');
    await expect(
      KopraWebhookProvider.createVA({
        kategori: 'ukt',
        nominal: 100_000,
        orderId: 'UKT-KOPRA-NOCFG',
        expiredAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow('Konfigurasi Kopra belum lengkap');
  });

  it('SnapProvider memanggil token RSA-SHA256 + endpoint SNAP dengan signature HMAC-SHA512', async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const captured: Array<{ path: string; headers: Headers; body: Record<string, unknown> }> = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        const body = (await request.json()) as Record<string, unknown>;
        captured.push({ path: url.pathname, headers: request.headers, body });
        if (url.pathname === '/access-token/v1.0/token') {
          return Response.json({ accessToken: 'snap-token-123', expiresIn: '900' });
        }
        if (url.pathname === '/v1.0/transfer-va/create-va') {
          return Response.json({
            responseCode: '2004700',
            virtualAccountNo: body.virtualAccountNo,
            referenceNo: 'snap-ref-1',
          });
        }
        if (url.pathname === '/v1.0/transfer-va/status') {
          return Response.json({ responseCode: '2005500', latestTransactionStatus: '00' });
        }
        return Response.json({ responseCode: '4040000', responseMessage: 'Not found' }, { status: 404 });
      },
    });

    try {
      process.env.SNAP_BASE_URL = `http://127.0.0.1:${server.port}`;
      process.env.SNAP_CLIENT_ID = 'snap-client';
      process.env.SNAP_CLIENT_SECRET = 'snap-secret';
      process.env.SNAP_PRIVATE_KEY = privatePem;
      process.env.SNAP_SIGNATURE_PUBLIC_KEY = publicPem;
      process.env.SNAP_PARTNER_SERVICE_ID = '12345678';

      const va = await SnapProvider.createVA({
        kategori: 'ukt',
        nominal: 750_000,
        orderId: 'UKT-SNAP-1',
        expiredAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      expect(va.externalRef).toBe('snap-ref-1');
      expect(va.vaNumber.startsWith('12345678')).toBe(true);

      const tokenRequest = captured.find((item) => item.path === '/access-token/v1.0/token');
      expect(tokenRequest?.headers.get('x-client-key')).toBe('snap-client');
      expect(tokenRequest?.headers.get('x-signature')).toBeTruthy();

      const createVaRequest = captured.find((item) => item.path === '/v1.0/transfer-va/create-va');
      expect(createVaRequest?.headers.get('authorization')).toBe('Bearer snap-token-123');
      expect(createVaRequest?.headers.get('x-external-id')).toBeTruthy();
      const expectedStringToSign = `POST:/v1.0/transfer-va/create-va:${sha256Hex(
        JSON.stringify(createVaRequest?.body),
      ).toLowerCase()}:${createVaRequest?.headers.get('x-timestamp')}`;
      expect(createVaRequest?.headers.get('x-signature')).toBe(
        hmacBase64('sha512', 'snap-secret', expectedStringToSign),
      );

      const status = await SnapProvider.queryStatus('snap-ref-1');
      expect(status.status).toBe('00');
    } finally {
      server.stop(true);
    }
  });

  it('SnapProvider.verifyCallback memverifikasi X-SIGNATURE raw body + toleransi timestamp', () => {
    process.env.SNAP_CLIENT_ID = 'snap-client';
    process.env.SNAP_CLIENT_SECRET = 'snap-secret';
    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: '8910000000009999',
      amount: { value: '500000.00', currency: 'IDR' },
      paymentRequestId: 'PAYREQ-1',
      paymentStatus: 'SUCCESS',
    });
    const digest = sha256Hex(JSON.stringify(JSON.parse(rawBody))).toLowerCase();
    const stringToSign = `POST:/payments/webhook:${digest}:${timestamp}`;
    const signature = hmacBase64('sha512', 'snap-secret', stringToSign);

    expect(
      SnapProvider.verifyCallback({
        ...(JSON.parse(rawBody) as Record<string, unknown>),
        rawBody,
        headers: { 'x-signature': signature, 'x-timestamp': timestamp },
      }),
    ).toBe(true);

    expect(
      SnapProvider.verifyCallback({
        ...(JSON.parse(rawBody) as Record<string, unknown>),
        rawBody,
        headers: { 'x-signature': 'invalid', 'x-timestamp': timestamp },
      }),
    ).toBe(false);

    const oldTimestamp = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const oldSignature = hmacBase64('sha512', 'snap-secret', `POST:/payments/webhook:${digest}:${oldTimestamp}`);
    expect(
      SnapProvider.verifyCallback({
        ...(JSON.parse(rawBody) as Record<string, unknown>),
        rawBody,
        headers: { 'x-signature': oldSignature, 'x-timestamp': oldTimestamp },
      }),
    ).toBe(false);
  });

  it('KopraWebhookProvider.verifyCallback menerima HMAC raw body dan menolak signature salah', () => {
    process.env.PAYMENT_CALLBACK_HMAC_KEY = 'callback-hmac-secret';
    const rawBody = JSON.stringify({
      virtualAccountNo: '8910000000008888',
      amount: { value: '250000.00' },
      trxId: 'UKT-KOPRA-1',
      paymentStatus: 'SUCCESS',
    });
    const validSignature = hmacHex('sha256', 'callback-hmac-secret', rawBody);
    expect(
      KopraWebhookProvider.verifyCallback({
        ...(JSON.parse(rawBody) as Record<string, unknown>),
        rawBody,
        headers: { 'x-signature': validSignature },
      }),
    ).toBe(true);
    expect(
      KopraWebhookProvider.verifyCallback({
        ...(JSON.parse(rawBody) as Record<string, unknown>),
        rawBody,
        headers: { 'x-signature': 'tampered' },
      }),
    ).toBe(false);
  });
});
