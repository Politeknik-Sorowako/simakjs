import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  admissionSessions,
  applications,
  mahasiswa,
  paymentCallbacks,
  paymentOrders,
  periodeAkademik,
  programStudi,
  tagihan,
  transaksiPembayaran,
  users,
} from '../models/schema';
import { sha256Hex } from '../services/payment-provider.utils';
import { RekeningService } from '../services/rekening-pembayaran.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { VaAllocationService } from '../services/va-allocation.service';
import { db } from '../utils/db';
import { clearDatabase } from './test-helper';

const MANAGED_ENV = [
  'MIDTRANS_SERVER_KEY',
  'MIDTRANS_CLIENT_KEY',
  'MIDTRANS_IS_PRODUCTION',
  'MIDTRANS_API_BASE_URL',
  'SNAP_CLIENT_ID',
  'SNAP_CLIENT_SECRET',
  'SNAP_SIGNATURE_PUBLIC_KEY',
  'SNAP_PRIVATE_KEY',
  'SNAP_WEBHOOK_SECRET',
  'KOPRA_CLIENT_ID',
  'KOPRA_CLIENT_SECRET',
  'KOPRA_WEBHOOK_SECRET',
  'PAYMENT_CALLBACK_HMAC_KEY',
] as const;

const originalEnv = new Map<string, string | undefined>();

function snapshotEnv() {
  for (const key of MANAGED_ENV) {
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

function clearPaymentEnv() {
  for (const key of MANAGED_ENV) delete process.env[key];
}

function signSnapBody(rawBody: string, secret: string, timestamp: string, path = '/payments/webhook'): string {
  const digest = sha256Hex(JSON.stringify(JSON.parse(rawBody))).toLowerCase();
  const stringToSign = `POST:${path}:${digest}:${timestamp}`;
  return crypto.createHmac('sha512', secret).update(stringToSign).digest('base64');
}

async function seedUktVa(vaNumber: string, nominal = 1_000_000) {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `WH${stamp}`, nama: 'Prodi Webhook', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values({ id: '20252', nama: 'Genap 2025/2026', aktif: true });
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim: `WH${stamp}`,
      nama: 'Mahasiswa Webhook',
      email: `webhook${stamp}@test.com`,
      programStudiId: prodi.id,
      jenisKelamin: 'L',
      status: 'cuti',
    })
    .returning();
  const [tag] = await db
    .insert(tagihan)
    .values({ mahasiswaId: mhs.id, periodeId: '20252', nominal, status: 'belum_bayar' })
    .returning();
  const rekening = await RekeningService.create({
    kategori: 'ukt',
    namaRekening: 'Rekening UKT Webhook',
    nomorRekening: '555000555',
    bank: 'Bank Mandiri',
    vaPrefix: '8910',
  });
  await VaAllocationService.create({ vaNumber, nim: mhs.nim });
  return { prodi, mhs, tag, rekening };
}

async function seedPmbVa(vaNumber: string, nominal = 250_000) {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `WP${stamp}`, nama: 'Prodi PMB Webhook', jenjang: 'D4' })
    .returning();
  const userEmail = `pmbwh${stamp}@test.com`;
  const [user] = await db
    .insert(users)
    .values({
      email: userEmail,
      password: 'x',
      nama: 'Calon Webhook',
      role: 'calon_mahasiswa',
      isActive: true,
    })
    .returning();
  const [session] = await db
    .insert(admissionSessions)
    .values({
      kode: `WPMB${stamp}`.slice(0, 20),
      nama: 'Gelombang Webhook',
      tanggalMulai: '2026-01-01',
      tanggalTutup: '2026-12-31',
    })
    .returning();
  const [application] = await db
    .insert(applications)
    .values({
      userId: user.id,
      sessionId: session.id,
      noPendaftar: `WREG${stamp}`,
      prodiPilihan1: prodi.id,
      status: 'awaiting_payment',
      namaLengkap: 'Calon Webhook',
    })
    .returning();
  await RekeningService.create({
    kategori: 'pmb_pendaftaran',
    namaRekening: 'Rekening PMB Webhook',
    nomorRekening: '666000666',
    bank: 'Bank Mandiri',
    vaPrefix: '8920',
  });
  await VaAllocationService.create({ vaNumber, noPendaftar: application.noPendaftar as string });
  return { prodi, application, nominal };
}

beforeEach(async () => {
  snapshotEnv();
  clearPaymentEnv();
  await clearDatabase();
  SystemParameterService.clearCache();
  await SystemParameterService.set('PAYMENT_WEBHOOK_ENABLED', 'true');
});

afterEach(() => {
  restoreEnv();
});

describe('POST /payments/webhook — webhook realtime publik', () => {
  it('SNAP: signature valid → settle VA UKT realtime, log payment_callbacks, idempoten saat dobel kirim', async () => {
    const va = '8910000000007001';
    const { mhs, tag } = await seedUktVa(va, 1_000_000);
    process.env.SNAP_CLIENT_ID = 'snap-client';
    process.env.SNAP_CLIENT_SECRET = 'snap-secret';

    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: va,
      paymentRequestId: 'PAYREQ-UKT-1',
      amount: { value: '1000000.00', currency: 'IDR' },
      paymentStatus: 'SUCCESS',
      paidTime: timestamp,
    });
    const signature = signSnapBody(rawBody, 'snap-secret', timestamp);

    const send = () =>
      app.handle(
        new Request('http://localhost/payments/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SIGNATURE': signature,
            'X-TIMESTAMP': timestamp,
            'X-EXTERNAL-ID': 'EXT-1',
          },
          body: rawBody,
        }),
      );

    const response = await send();
    expect(response.status).toBe(200);
    const responseBody = (await response.json()) as {
      data: { status: string; duplicate?: boolean; orderId?: string };
    };
    expect(responseBody.data.status).toBe('processed');
    expect(responseBody.data.duplicate).toBeUndefined();

    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('lunas');
    expect(Number(tagAfter.nominalTerbayar)).toBe(1_000_000);
    const [mhsAfter] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, mhs.id)).limit(1);
    expect(mhsAfter.status).toBe('aktif');

    const callbacks = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.vaNumber, va));
    expect(callbacks).toHaveLength(1);
    expect(callbacks[0].signatureValid).toBe(true);
    expect(callbacks[0].status).toBe('processed');
    expect(callbacks[0].processedAt).not.toBeNull();

    const duplicate = await send();
    expect(duplicate.status).toBe(200);
    const duplicateBody = (await duplicate.json()) as { data: { status: string; duplicate?: boolean } };
    expect(duplicateBody.data.status).toBe('duplicate');
    expect(duplicateBody.data.duplicate).toBe(true);

    const trx = await db.select().from(transaksiPembayaran).where(eq(transaksiPembayaran.tagihanId, tag.id));
    expect(trx).toHaveLength(1);
    const callbacksAfter = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.vaNumber, va));
    expect(callbacksAfter).toHaveLength(1);
  });

  it('SNAP: settle VA PMB → application submitted dan tidak double-count', async () => {
    const va = '8920000000007002';
    const { application } = await seedPmbVa(va, 250_000);
    process.env.SNAP_CLIENT_ID = 'snap-client';
    process.env.SNAP_CLIENT_SECRET = 'snap-secret';

    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: va,
      paymentRequestId: 'PAYREQ-PMB-1',
      amount: { value: '250000.00', currency: 'IDR' },
      paymentStatus: 'SUCCESS',
    });
    const signature = signSnapBody(rawBody, 'snap-secret', timestamp);
    const response = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIGNATURE': signature,
          'X-TIMESTAMP': timestamp,
        },
        body: rawBody,
      }),
    );
    expect(response.status).toBe(200);
    const [appAfter] = await db.select().from(applications).where(eq(applications.id, application.id)).limit(1);
    expect(appAfter.status).toBe('submitted');

    const orders = await db
      .select()
      .from(paymentOrders)
      .where(and(eq(paymentOrders.applicationId, application.id), eq(paymentOrders.status, 'paid')));
    expect(orders).toHaveLength(1);
  });

  it('menolak 4xx saat signature invalid dan tidak menyettle atau mencatat callback sukses', async () => {
    const va = '8910000000007003';
    const { tag } = await seedUktVa(va, 1_000_000);
    process.env.SNAP_CLIENT_ID = 'snap-client';
    process.env.SNAP_CLIENT_SECRET = 'snap-secret';

    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: va,
      paymentRequestId: 'PAYREQ-INVALID',
      amount: { value: '1000000.00', currency: 'IDR' },
      paymentStatus: 'SUCCESS',
    });
    const response = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIGNATURE': 'signature-palsu',
          'X-TIMESTAMP': timestamp,
        },
        body: rawBody,
      }),
    );
    expect(response.status).toBe(401);
    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('belum_bayar');
    const callbacks = await db.select().from(paymentCallbacks);
    expect(callbacks).toHaveLength(0);
  });

  it('Midtrans: verifikasi SHA-512, settle order, dan duplikat tidak diproses ulang', async () => {
    const { tag, mhs } = await seedUktVa('8910000000007004', 1_000_000);
    const orderId = `UKT-MIDTRANS-WH-${Date.now()}`;
    await db.insert(paymentOrders).values({
      orderId,
      kategori: 'ukt',
      tagihanId: tag.id,
      mahasiswaId: mhs.id,
      nominal: 1_000_000,
      metodePembayaran: 'va',
      channelKode: 'bca',
      status: 'pending',
      vaNumber: '1234567890',
      provider: 'midtrans',
    });

    process.env.MIDTRANS_SERVER_KEY = 'midtrans-server-secret';
    const statusCode = '200';
    const grossAmount = '1000000.00';
    const signatureKey = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}midtrans-server-secret`)
      .digest('hex');
    const rawBody = JSON.stringify({
      order_id: orderId,
      transaction_status: 'settlement',
      status_code: statusCode,
      gross_amount: grossAmount,
      fraud_status: 'accept',
      signature_key: signatureKey,
      transaction_id: 'trx-midtrans-wh-1',
    });
    const send = () =>
      app.handle(
        new Request('http://localhost/payments/webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: rawBody,
        }),
      );

    const response = await send();
    expect(response.status).toBe(200);
    const responseBody = (await response.json()) as { data: { status: string; provider: string } };
    expect(responseBody.data.provider).toBe('midtrans');
    expect(responseBody.data.status).toBe('processed');

    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('lunas');

    const duplicate = await send();
    expect(duplicate.status).toBe(200);
    const duplicateBody = (await duplicate.json()) as { data: { status: string; duplicate?: boolean } };
    expect(duplicateBody.data.status).toBe('duplicate');
    expect(duplicateBody.data.duplicate).toBe(true);

    const trx = await db.select().from(transaksiPembayaran).where(eq(transaksiPembayaran.tagihanId, tag.id));
    expect(trx).toHaveLength(1);
    const callbacks = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.orderId, orderId));
    expect(callbacks).toHaveLength(1);
    expect(callbacks[0].provider).toBe('midtrans');
    expect(callbacks[0].signatureValid).toBe(true);
  });

  it('Midtrans: signature invalid ditolak 401 dan nominal tidak cocok dicatat mismatch (tidak settle)', async () => {
    const { tag, mhs } = await seedUktVa('8910000000007005', 1_000_000);
    const orderId = `UKT-MIDTRANS-MIS-${Date.now()}`;
    await db.insert(paymentOrders).values({
      orderId,
      kategori: 'ukt',
      tagihanId: tag.id,
      mahasiswaId: mhs.id,
      nominal: 1_000_000,
      metodePembayaran: 'va',
      status: 'pending',
      provider: 'midtrans',
    });
    process.env.MIDTRANS_SERVER_KEY = 'midtrans-server-secret';

    const badSignature = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderId,
          transaction_status: 'settlement',
          status_code: '200',
          gross_amount: '1000000.00',
          signature_key: 'palsu',
        }),
      }),
    );
    expect(badSignature.status).toBe(401);

    const grossAmount = '900000.00';
    const statusCode = '200';
    const signatureKey = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}midtrans-server-secret`)
      .digest('hex');
    const mismatch = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderId,
          transaction_status: 'settlement',
          status_code: statusCode,
          gross_amount: grossAmount,
          signature_key: signatureKey,
        }),
      }),
    );
    expect(mismatch.status).toBe(200);
    const mismatchBody = (await mismatch.json()) as { data: { status: string } };
    expect(mismatchBody.data.status).toBe('mismatch');

    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('belum_bayar');
    const [callback] = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.orderId, orderId)).limit(1);
    expect(callback.status).toBe('mismatch');
  });

  it('VA tidak dikenal dengan signature valid masuk antrean unmatched (200) tanpa settle', async () => {
    process.env.PAYMENT_CALLBACK_HMAC_KEY = 'hmac-global-secret';
    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: '8999111122223333',
      amount: { value: '125000.00', currency: 'IDR' },
      paymentRequestId: 'PAYREQ-UNKNOWN-1',
      paymentStatus: 'SUCCESS',
    });
    // Pakai signature gaya SNAP agar provider Snap yang terdaftar memverifikasi raw body.
    const signature = signSnapBody(rawBody, 'hmac-global-secret', timestamp);
    const response = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIGNATURE': signature,
          'X-TIMESTAMP': timestamp,
        },
        body: rawBody,
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { status: string } };
    expect(body.data.status).toBe('unmatched');

    const callbacks = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.vaNumber, '8999111122223333'));
    expect(callbacks).toHaveLength(1);
    expect(callbacks[0].status).toBe('unmatched');
  });

  it('menolak providerHint mock pada webhook publik (tidak boleh bypass signature)', async () => {
    const va = '8910000000007010';
    const { tag } = await seedUktVa(va, 1_000_000);
    process.env.PAYMENT_CALLBACK_HMAC_KEY = 'hmac-global-secret';
    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: va,
      amount: { value: '1000000.00', currency: 'IDR' },
      paymentRequestId: 'PAYREQ-HINT-MOCK',
      paymentStatus: 'SUCCESS',
    });
    const signature = signSnapBody(rawBody, 'hmac-global-secret', timestamp);
    const response = await app.handle(
      new Request('http://localhost/payments/webhook?provider=mock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SIGNATURE': signature,
          'X-TIMESTAMP': timestamp,
        },
        body: rawBody,
      }),
    );
    expect(response.status).toBe(400);
    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('belum_bayar');
  });

  it('mengizinkan retry callback yang sebelumnya gagal (status failed) tanpa mengulang yang sukses', async () => {
    const va = '8910000000007011';
    const { tag } = await seedUktVa(va, 1_000_000);
    process.env.SNAP_CLIENT_ID = 'snap-client';
    process.env.SNAP_CLIENT_SECRET = 'snap-secret';

    // Buat kondisi gagal sementara: tagihan sementara ditandai lunas sehingga tidak ada tagihan aktif.
    await db.update(tagihan).set({ status: 'lunas' }).where(eq(tagihan.id, tag.id));

    const timestamp = new Date().toISOString();
    const rawBody = JSON.stringify({
      virtualAccountNo: va,
      paymentRequestId: 'PAYREQ-RETRY-1',
      amount: { value: '1000000.00', currency: 'IDR' },
      paymentStatus: 'SUCCESS',
    });
    const signature = signSnapBody(rawBody, 'snap-secret', timestamp);
    const send = () =>
      app.handle(
        new Request('http://localhost/payments/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SIGNATURE': signature,
            'X-TIMESTAMP': timestamp,
            'X-EXTERNAL-ID': 'EXT-RETRY-1',
          },
          body: rawBody,
        }),
      );

    const first = await send();
    expect(first.status).toBe(400);
    const [failedCallback] = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.vaNumber, va));
    expect(failedCallback.status).toBe('failed');

    // Pulihkan tagihan sehingga retry dengan idempotency key sama dapat diproses.
    await db.update(tagihan).set({ status: 'belum_bayar', nominalTerbayar: 0 }).where(eq(tagihan.id, tag.id));

    const retried = await send();
    expect(retried.status).toBe(200);
    const retriedBody = (await retried.json()) as { data: { status: string; duplicate?: boolean } };
    expect(retriedBody.data.status).toBe('processed');
    expect(retriedBody.data.duplicate).toBeUndefined();

    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('lunas');
    const callbacks = await db.select().from(paymentCallbacks).where(eq(paymentCallbacks.vaNumber, va));
    expect(callbacks).toHaveLength(1);
    expect(callbacks[0].status).toBe('processed');
    const trx = await db.select().from(transaksiPembayaran).where(eq(transaksiPembayaran.tagihanId, tag.id));
    expect(trx).toHaveLength(1);
  });

  it('menolak saat PAYMENT_WEBHOOK_ENABLED=false', async () => {
    await SystemParameterService.set('PAYMENT_WEBHOOK_ENABLED', 'false');
    const response = await app.handle(
      new Request('http://localhost/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ virtualAccountNo: '8910000000007009' }),
      }),
    );
    expect(response.status).toBe(400);
  });
});
