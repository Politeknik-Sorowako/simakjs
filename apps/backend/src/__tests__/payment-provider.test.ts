import { beforeEach, describe, expect, it } from 'bun:test';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  jenisTransaksi,
  mahasiswa,
  paymentOrders,
  paymentProviderConfig,
  paymentStatementRows,
  periodeAkademik,
  programStudi,
  rekeningPembayaran,
  systemSettings,
  tagihan,
} from '../models/schema';
import { JenisTransaksiService } from '../services/jenis-transaksi.service';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { MockProvider, resolvePaymentProvider, StatementImportProvider } from '../services/payment-provider';
import { RekeningService } from '../services/rekening-pembayaran.service';
import { StatementImportService } from '../services/statement-import.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

beforeEach(async () => {
  await clearDatabase();
  SystemParameterService.clearCache();
});

async function seedUkt() {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `TP${stamp}`, nama: 'Teknik Pembayaran', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values({ id: '20252', nama: 'Genap 2025/2026', aktif: true });
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim: `TP${stamp}`,
      nama: 'Mahasiswa Pembayaran',
      email: `pay${stamp}@test.com`,
      programStudiId: prodi.id,
      jenisKelamin: 'L',
    })
    .returning();
  const [tag] = await db
    .insert(tagihan)
    .values({ mahasiswaId: mhs.id, periodeId: '20252', nominal: 1_000_000, status: 'belum_bayar' })
    .returning();
  return { prodi, mhs, tag };
}

describe('PaymentProvider — MockProvider', () => {
  it('menghasilkan QRIS identik dengan mock lama', async () => {
    const orderId = 'UKT-20260101-ABCDE';
    const result = await MockProvider.generateQRIS({
      kategori: 'ukt',
      nominal: 1_500_000,
      orderId,
      expiredAt: new Date(),
    });
    expect(result.externalRef).toBe(`MOCK-QRIS-${orderId}`);
    expect(result.qrString).toBe(
      `00020101021226600016ID.CO.POLTEK-SW011893600999${orderId}52045812530336054015000005802ID5918POLITEKNIK SOROWAKO6008SOROWAKO6304`,
    );
  });

  it('menghasilkan VA dengan prefix bank dan gateway ref mock lama', async () => {
    const orderId = 'UKT-20260101-VA001';
    const result = await MockProvider.createVA({
      kategori: 'ukt',
      nominal: 1_500_000,
      orderId,
      channelKode: 'mandiri',
      expiredAt: new Date(),
    });
    expect(result.externalRef).toBe(`MOCK-VA-MANDIRI-${orderId}`);
    expect(result.vaNumber).toMatch(/^8910\d{10}$/);
  });

  it('verifikasi callback fail-closed di production saat signature kosong', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalProd = process.env.MIDTRANS_IS_PRODUCTION;
    const originalKey = process.env.MIDTRANS_SERVER_KEY;
    try {
      process.env.NODE_ENV = 'production';
      process.env.MIDTRANS_IS_PRODUCTION = 'true';
      process.env.MIDTRANS_SERVER_KEY = 'server-secret';
      expect(
        MockProvider.verifyCallback({
          orderId: 'UKT-1',
          status: 'settlement',
          signatureKey: '',
        }),
      ).toBe(false);

      const validSignature = crypto.createHash('sha512').update(`UKT-1200${'10000'}server-secret`).digest('hex');
      expect(
        MockProvider.verifyCallback({
          orderId: 'UKT-1',
          status: 'settlement',
          signatureKey: validSignature,
          statusCode: '200',
          grossAmount: '10000',
        }),
      ).toBe(true);
    } finally {
      process.env.NODE_ENV = originalEnv;
      if (originalProd === undefined) delete process.env.MIDTRANS_IS_PRODUCTION;
      else process.env.MIDTRANS_IS_PRODUCTION = originalProd;
      if (originalKey === undefined) delete process.env.MIDTRANS_SERVER_KEY;
      else process.env.MIDTRANS_SERVER_KEY = originalKey;
    }
  });
});

describe('PaymentProvider — registry & StatementImportProvider', () => {
  it('memakai provider default statement_import saat belum ada konfigurasi', async () => {
    const provider = await resolvePaymentProvider('ukt');
    expect(provider.id).toBe('statement_import');
  });

  it('fallback ke mock saat PAYMENT_PROVIDER kosong', async () => {
    await SystemParameterService.set('PAYMENT_PROVIDER', '');
    const provider = await resolvePaymentProvider('ukt');
    expect(provider.id).toBe('mock');
  });

  it('memilih provider Midtrans nyata saat PAYMENT_PROVIDER=midtrans', async () => {
    await SystemParameterService.set('PAYMENT_PROVIDER', 'midtrans');
    const provider = await resolvePaymentProvider('ukt');
    expect(provider.id).toBe('midtrans');
  });

  it('memilih provider Snap/Kopra sesuai konfigurasi', async () => {
    await SystemParameterService.set('PAYMENT_PROVIDER', 'snap');
    expect((await resolvePaymentProvider('ukt')).id).toBe('snap');
    await SystemParameterService.set('PAYMENT_PROVIDER', 'kopra_h2h');
    expect((await resolvePaymentProvider('ukt')).id).toBe('kopra_h2h');
  });

  it('memilih provider berdasarkan rekening + payment_provider_config', async () => {
    const [cfg] = await db
      .insert(paymentProviderConfig)
      .values({ provider: 'statement_import', isActive: true })
      .returning();
    await db.insert(rekeningPembayaran).values({
      kategori: 'ukt',
      namaRekening: 'Rekening UKT',
      nomorRekening: '1234567890',
      bank: 'Bank Mandiri',
      providerId: cfg.id,
    });

    const provider = await resolvePaymentProvider('ukt');
    expect(provider.id).toBe('statement_import');
  });

  it('StatementImportProvider mem-parsing CSV berkutip termasuk newline di dalam kutip', async () => {
    const csv = [
      'tanggal,va_number,nominal,status,berita',
      '2026-01-15,"8910001","Rp 1.500.000",berhasil,"Pembayaran',
      'baris dua"',
      '16/01/2026,8910002,750000,berhasil,OK',
    ].join('\n');

    const rows = await StatementImportProvider.importStatement(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].tanggal).toBe('2026-01-15');
    expect(rows[0].vaNumber).toBe('8910001');
    expect(rows[0].nominal).toBe(1_500_000);
    expect(rows[0].berita).toContain('\n');
    expect(rows[1].tanggal).toBe('2026-01-16');
    expect(rows[1].nominal).toBe(750_000);
  });
});

describe('RekeningService & route /keuangan/rekening', () => {
  it('admin/keuangan dapat menambah rekening UKT dan PMB, kategori unik', async () => {
    const createdUkt = await RekeningService.create({
      kategori: 'ukt',
      namaRekening: 'Rekening UKT',
      nomorRekening: '111222333',
      bank: 'Bank Mandiri',
      merchantId: 'M-UKT',
      vaPrefix: '8910',
    });
    const createdPmb = await RekeningService.create({
      kategori: 'pmb_pendaftaran',
      namaRekening: 'Rekening PMB',
      nomorRekening: '444555666',
      bank: 'Bank Mandiri',
      merchantId: 'M-PMB',
      vaPrefix: '8920',
    });
    expect(createdUkt.kategori).toBe('ukt');
    expect(createdPmb.kategori).toBe('pmb_pendaftaran');

    await expect(
      RekeningService.create({
        kategori: 'ukt',
        namaRekening: 'Duplikat UKT',
        nomorRekening: '999',
        bank: 'Bank Lain',
      }),
    ).rejects.toThrow('sudah terdaftar');

    const updated = await RekeningService.update(createdUkt.id, { isActive: false });
    expect(updated.isActive).toBe(false);

    const all = await RekeningService.getAll();
    expect(all).toHaveLength(2);

    await db.insert(paymentOrders).values({
      orderId: `UKT-REF-${Date.now()}`,
      kategori: 'ukt',
      nominal: 1000,
      metodePembayaran: 'va',
      status: 'pending',
      rekeningId: createdUkt.id,
    });
    await expect(RekeningService.delete(createdUkt.id)).rejects.toThrow('sudah digunakan transaksi');

    await RekeningService.delete(createdPmb.id);
    expect(await RekeningService.getAll()).toHaveLength(1);
  });

  it('hanya role admin|keuangan yang boleh mengakses route rekening', async () => {
    const keuanganToken = await getAuthToken('keu-rekening@test.com', 'keuangan');
    const mahasiswaToken = await getAuthToken('mhs-rekening@test.com', 'mahasiswa');

    const forbidden = await app.handle(
      new Request('http://localhost/keuangan/rekening', {
        method: 'GET',
        headers: { Authorization: `Bearer ${mahasiswaToken}` },
      }),
    );
    expect(forbidden.status).toBe(403);

    const createUkt = await app.handle(
      new Request('http://localhost/keuangan/rekening', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kategori: 'ukt',
          namaRekening: 'Rekening UKT',
          nomorRekening: '111222333',
          bank: 'Bank Mandiri',
        }),
      }),
    );
    expect(createUkt.status).toBe(201);

    const createPmb = await app.handle(
      new Request('http://localhost/keuangan/rekening', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kategori: 'pmb_pendaftaran',
          namaRekening: 'Rekening PMB',
          nomorRekening: '444555666',
          bank: 'Bank Mandiri',
        }),
      }),
    );
    expect(createPmb.status).toBe(201);

    const duplicate = await app.handle(
      new Request('http://localhost/keuangan/rekening', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kategori: 'ukt',
          namaRekening: 'Duplikat',
          nomorRekening: '000',
          bank: 'Bank Mandiri',
        }),
      }),
    );
    expect(duplicate.status).toBe(400);

    const list = await app.handle(
      new Request('http://localhost/keuangan/rekening', {
        method: 'GET',
        headers: { Authorization: `Bearer ${keuanganToken}` },
      }),
    );
    expect(list.status).toBe(200);
    const listJson = (await list.json()) as { data: Array<{ kategori: string }> };
    expect(listJson.data.map((r) => r.kategori).sort()).toEqual(['pmb_pendaftaran', 'ukt']);
  });
});

describe('StatementImportService — klasifikasi mutasi', () => {
  it('mengklasifikasi matched/unmatched/mismatch/error per baris dan menyimpan hasil', async () => {
    const rekening = await RekeningService.create({
      kategori: 'ukt',
      namaRekening: 'Rekening UKT',
      nomorRekening: '111222333',
      bank: 'Bank Mandiri',
    });
    await db.insert(paymentOrders).values({
      orderId: 'UKT-IMPORT-001',
      kategori: 'ukt',
      nominal: 1_500_000,
      metodePembayaran: 'va',
      channelKode: 'mandiri',
      status: 'pending',
      vaNumber: '8910001',
      provider: 'mock',
    });

    const csv = [
      'tanggal,va_number,nominal,status,berita',
      '2026-01-15,"8910001",1500000,berhasil,"Pembayaran',
      'baris dua"',
      '2026-01-16,8910002,500000,berhasil,Tidak dikenal',
      '2026-01-17,8910001,1000000,berhasil,Nominal beda',
      'tanggal-salah,8910001,1000,berhasil,Tanggal rusak',
      '2026-01-18,,1000,berhasil,VA kosong',
    ].join('\n');

    const parsed = StatementImportService.parseCsv(csv);
    expect(parsed).toHaveLength(5);
    expect(parsed[0].berita).toContain('\n');

    const summary = await StatementImportService.import(csv, rekening.id, 0, 'mutasi-jan.csv');
    expect(summary.totalRows).toBe(5);
    expect(summary.matched).toBe(1);
    expect(summary.unmatched).toBe(1);
    expect(summary.mismatch).toBe(1);
    expect(summary.error).toBe(2);

    const matchedRow = summary.results.find((r) => r.classification === 'matched');
    expect(matchedRow?.vaNumber).toBe('8910001');
    expect(matchedRow?.matchedOrderId).toBeTruthy();

    const stored = await db
      .select()
      .from(paymentStatementRows)
      .where(eq(paymentStatementRows.importId, summary.importId));
    expect(stored).toHaveLength(5);
  });

  it('tidak menganggap order non-pending sebagai kandidat settle dan memakai toleransi nominal', async () => {
    await SystemParameterService.set('PAYMENT_RECONCILE_TOLERANCE_RUPIAH', '50000');
    const rekening = await RekeningService.create({
      kategori: 'ukt',
      namaRekening: 'Rekening UKT',
      nomorRekening: '111222333',
      bank: 'Bank Mandiri',
    });
    await db.insert(paymentOrders).values([
      {
        orderId: 'UKT-IMPORT-PAID',
        kategori: 'ukt',
        nominal: 500_000,
        metodePembayaran: 'va',
        status: 'paid',
        vaNumber: '8910200',
      },
      {
        orderId: 'UKT-IMPORT-TOLERANSI',
        kategori: 'ukt',
        nominal: 300_000,
        metodePembayaran: 'va',
        status: 'pending',
        vaNumber: '8910201',
      },
    ]);

    const csv = [
      'tanggal,va_number,nominal,status',
      '2026-01-20,8910200,500000,berhasil',
      '2026-01-20,8910201,320000,berhasil',
    ].join('\n');
    const summary = await StatementImportService.import(csv, rekening.id, 0, 'mutasi-2.csv');
    expect(summary.matched).toBe(1);
    expect(summary.unmatched).toBe(1);
    expect(summary.results[0].message).toContain('paid');
    expect(summary.results[1].classification).toBe('matched');
  });
});

describe('JenisTransaksiService — master kategori dinamis', () => {
  it('menyediakan seed bawaan sistem, bisa menambah jenis baru, dan menolak hapus sistem', async () => {
    await JenisTransaksiService.ensureDefaults();
    const defaults = await JenisTransaksiService.getAll();
    expect(defaults.map((d) => d.kode).sort()).toEqual(['pmb_daftar_ulang', 'pmb_pendaftaran', 'ukt']);
    expect(defaults.every((d) => d.isSystem)).toBe(true);

    const custom = await JenisTransaksiService.create({
      kode: 'denda_skpi',
      nama: 'Denda SKPI',
      refType: 'mahasiswa',
      kelompok: 'lainnya',
    });
    expect(custom.isSystem).toBe(false);
    expect(custom.kode).toBe('denda_skpi');

    const renamed = await JenisTransaksiService.update(custom.id, { nama: 'Denda SKPI Baru', isActive: false });
    expect(renamed.nama).toBe('Denda SKPI Baru');
    expect(renamed.isActive).toBe(false);

    const systemRow = defaults.find((d) => d.kode === 'ukt');
    expect(systemRow).toBeTruthy();
    await expect(JenisTransaksiService.delete(systemRow!.id)).rejects.toThrow('tidak dapat dihapus');

    await JenisTransaksiService.delete(custom.id);
    const remaining = await db.select().from(jenisTransaksi).where(eq(jenisTransaksi.kode, 'denda_skpi'));
    expect(remaining).toHaveLength(0);
  });

  it('route POST /keuangan/jenis-transaksi dapat menambah jenis baru', async () => {
    const token = await getAuthToken('keu-jenis@test.com', 'keuangan');
    const response = await app.handle(
      new Request('http://localhost/keuangan/jenis-transaksi', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kode: 'biaya_cuti', nama: 'Biaya Cuti', refType: 'mahasiswa', kelompok: 'lainnya' }),
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { kode: string } };
    expect(body.data.kode).toBe('biaya_cuti');
  });
});

describe('PaymentGatewayService — provider mock tidak regresi', () => {
  it('createOrder QRIS & VA identik mock lama, settleOrder idempoten', async () => {
    await SystemParameterService.set('PAYMENT_PROVIDER', 'mock');
    const { mhs, tag } = await seedUkt();

    const qrisOrder = await PaymentGatewayService.createOrder({
      kategori: 'ukt',
      nominal: 500_000,
      metodePembayaran: 'qris',
      tagihanId: tag.id,
      mahasiswaId: mhs.id,
    });
    expect(qrisOrder.provider).toBe('mock');
    expect(qrisOrder.gatewayRef).toBe(`MOCK-QRIS-${qrisOrder.orderId}`);
    expect(qrisOrder.externalRef).toBe(`MOCK-QRIS-${qrisOrder.orderId}`);
    expect(qrisOrder.qrString).toBe(
      `00020101021226600016ID.CO.POLTEK-SW011893600999${qrisOrder.orderId}5204581253033605405000005802ID5918POLITEKNIK SOROWAKO6008SOROWAKO6304`,
    );

    const vaOrder = await PaymentGatewayService.createOrder({
      kategori: 'ukt',
      nominal: 250_000,
      metodePembayaran: 'va',
      channelKode: 'mandiri',
      tagihanId: tag.id,
      mahasiswaId: mhs.id,
    });
    expect(vaOrder.gatewayRef).toBe(`MOCK-VA-MANDIRI-${vaOrder.orderId}`);
    expect(vaOrder.vaNumber).toMatch(/^8910\d{10}$/);

    const settled1 = await PaymentGatewayService.settleOrder(qrisOrder.orderId, undefined, 'Test settle');
    expect(settled1.status).toBe('paid');
    const [tagAfter1] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(Number(tagAfter1.nominalTerbayar)).toBe(500_000);
    expect(tagAfter1.status).toBe('cicilan');

    await PaymentGatewayService.settleOrder(qrisOrder.orderId, undefined, 'Test settle ulang');
    const [tagAfter2] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(Number(tagAfter2.nominalTerbayar)).toBe(500_000);

    const [storedOrder] = await db
      .select()
      .from(paymentOrders)
      .where(and(eq(paymentOrders.orderId, qrisOrder.orderId), eq(paymentOrders.status, 'paid')))
      .limit(1);
    expect(storedOrder).toBeTruthy();
  });

  it('menegakkan flag kanal dan batas nominal dari parameter global', async () => {
    await SystemParameterService.set('PAYMENT_PROVIDER', 'mock');
    const { mhs, tag } = await seedUkt();

    await SystemParameterService.set('PAYMENT_QRIS_ENABLED', 'false');
    await expect(
      PaymentGatewayService.createOrder({
        kategori: 'ukt',
        nominal: 500_000,
        metodePembayaran: 'qris',
        tagihanId: tag.id,
        mahasiswaId: mhs.id,
      }),
    ).rejects.toThrow('QRIS sedang dinonaktifkan');
    await SystemParameterService.set('PAYMENT_QRIS_ENABLED', 'true');

    await expect(
      PaymentGatewayService.createOrder({
        kategori: 'ukt',
        nominal: 500,
        metodePembayaran: 'qris',
        tagihanId: tag.id,
        mahasiswaId: mhs.id,
      }),
    ).rejects.toThrow('minimal');
  });

  it('menolak webhook saat PAYMENT_WEBHOOK_ENABLED=false dan mensimulasikan hanya oleh pemilik/staf', async () => {
    await SystemParameterService.set('PAYMENT_WEBHOOK_ENABLED', 'false');
    await expect(
      PaymentGatewayService.handleWebhook({
        order_id: 'UKT-ANY',
        transaction_status: 'settlement',
      }),
    ).rejects.toThrow('dinonaktifkan');

    const withoutToken = await app.handle(
      new Request('http://localhost/payments/orders/UKT-ANY/simulate-success', { method: 'POST' }),
    );
    expect(withoutToken.status).toBe(401);
  });
});

describe('SystemParameterService — parameter global payment', () => {
  it('mendaftarkan parameter payment dan memvalidasi nilainya', () => {
    const defaults = SystemParameterService.descriptions();
    for (const key of [
      'PAYMENT_PROVIDER',
      'PAYMENT_VA_ENABLED',
      'PAYMENT_QRIS_ENABLED',
      'PAYMENT_CASHIER_ENABLED',
      'PAYMENT_WEBHOOK_ENABLED',
      'PAYMENT_VA_EXPIRY_HOURS',
      'PAYMENT_QRIS_EXPIRY_MINUTES',
      'PAYMENT_MIN_NOMINAL',
      'PAYMENT_MAX_NOMINAL',
      'PAYMENT_RECONCILE_TOLERANCE_RUPIAH',
      'PAYMENT_STATEMENT_BATCH_SIZE',
      'PAYMENT_CALLBACK_RETRY_MAX',
      'PAYMENT_ALERT_EMAIL',
    ]) {
      expect(defaults[key]).toBeDefined();
    }

    expect(SystemParameterService.validateParamValue('PAYMENT_PROVIDER', 'mock')).toEqual({
      ok: true,
      value: 'mock',
    });
    expect(SystemParameterService.validateParamValue('PAYMENT_PROVIDER', 'unknown').ok).toBe(false);
    expect(SystemParameterService.validateParamValue('PAYMENT_STATEMENT_BATCH_SIZE', '0').ok).toBe(false);
    expect(SystemParameterService.validateParamValue('PAYMENT_STATEMENT_BATCH_SIZE', '100')).toEqual({
      ok: true,
      value: '100',
    });
    expect(SystemParameterService.validateParamValue('PAYMENT_WEBHOOK_ENABLED', 'true')).toEqual({
      ok: true,
      value: 'true',
    });
    expect(SystemParameterService.validateParamValue('PAYMENT_ALERT_EMAIL', 'bukan-email').ok).toBe(false);
  });

  it('menolak penulisan parameter env-only milik pembayaran', () => {
    for (const key of [
      'KOPRA_CLIENT_ID',
      'KOPRA_CLIENT_SECRET',
      'SNAP_CLIENT_SECRET',
      'PAYMENT_CALLBACK_HMAC_KEY',
      'MIDTRANS_SERVER_KEY',
      'MIDTRANS_IS_PRODUCTION',
    ]) {
      const result = SystemParameterService.validateParamValue(key, 'rahasia');
      expect(result.ok).toBe(false);
    }
  });

  it('parameter payment tersedia lewat GET /system/parameters', async () => {
    const token = await getAuthToken('admin-param@test.com', 'admin');
    const response = await app.handle(
      new Request('http://localhost/system/parameters', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: Array<{ key: string }> };
    const keys = body.data.map((d) => d.key);
    expect(keys).toContain('PAYMENT_PROVIDER');
    expect(keys).toContain('PAYMENT_STATEMENT_BATCH_SIZE');
  });
});

describe('Skema pembayaran — tabel baru dapat diakses', () => {
  it('system_settings dan tabel konfigurasi tersedia', async () => {
    const rows = await db.select().from(systemSettings).limit(1);
    expect(Array.isArray(rows)).toBe(true);
    const prov = await db.select().from(paymentProviderConfig).limit(1);
    expect(Array.isArray(prov)).toBe(true);
  });
});
