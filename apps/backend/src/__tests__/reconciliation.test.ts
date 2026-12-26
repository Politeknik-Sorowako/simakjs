import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { app } from '../app';
import {
  mahasiswa,
  paymentOrders,
  paymentReconciliations,
  paymentStatementRows,
  periodeAkademik,
  programStudi,
  tagihan,
} from '../models/schema';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { ReconciliationService } from '../services/reconciliation.service';
import { RekeningService } from '../services/rekening-pembayaran.service';
import { StatementImportService } from '../services/statement-import.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

beforeEach(async () => {
  await clearDatabase();
  SystemParameterService.clearCache();
});

async function seedBase(prefix: string) {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `${prefix}${stamp}`.slice(0, 50), nama: 'Prodi Rekonsiliasi', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values({ id: '20252', nama: 'Genap 2025/2026', aktif: true });
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim: `${prefix}${stamp}`,
      nama: 'Mahasiswa Rekonsiliasi',
      email: `${prefix.toLowerCase()}${stamp}@test.com`,
      programStudiId: prodi.id,
      jenisKelamin: 'L',
      status: 'aktif',
    })
    .returning();
  const [tag] = await db
    .insert(tagihan)
    .values({ mahasiswaId: mhs.id, periodeId: '20252', nominal: 1_500_000, status: 'belum_bayar' })
    .returning();
  const rekening = await RekeningService.create({
    kategori: 'ukt',
    namaRekening: 'Rekening UKT Rekonsiliasi',
    nomorRekening: '333000333',
    bank: 'Bank Mandiri',
    vaPrefix: '8910',
  });
  return { prodi, mhs, tag, rekening };
}

async function insertPendingOrder(params: {
  orderId: string;
  nomorVa: string;
  nominal: number;
  mahasiswaId: number;
  tagihanId: number;
  rekeningId: number;
}) {
  const [order] = await db
    .insert(paymentOrders)
    .values({
      orderId: params.orderId,
      kategori: 'ukt',
      tagihanId: params.tagihanId,
      mahasiswaId: params.mahasiswaId,
      nominal: params.nominal,
      metodePembayaran: 'va',
      channelKode: 'mandiri',
      status: 'pending',
      vaNumber: params.nomorVa,
      provider: 'mock',
      rekeningId: params.rekeningId,
    })
    .returning();
  return order;
}

describe('ReconciliationService — matched/unmatched/mismatch', () => {
  it('mencocokkan mutasi matched, auto-settle order pending, dan menyimpan rekap matched', async () => {
    const { mhs, tag, rekening } = await seedBase('RC1');
    const tanggal = '2026-01-15';
    await insertPendingOrder({
      orderId: `UKT-MATCH-${Date.now()}`,
      nomorVa: '8910000000000101',
      nominal: 1_500_000,
      mahasiswaId: mhs.id,
      tagihanId: tag.id,
      rekeningId: rekening.id,
    });

    const csv = ['tanggal,va_number,nominal,status', `${tanggal},8910000000000101,1500000,berhasil`].join('\n');
    const imported = await StatementImportService.import(csv, rekening.id, 0, 'mutasi-matched.csv');
    expect(imported.matched).toBe(1);

    const results = await ReconciliationService.runDailyReconciliation(tanggal, { rekeningId: rekening.id });
    expect(results).toHaveLength(1);
    const row = results[0];
    expect(row.status).toBe('matched');
    expect(row.totalMasuk).toBe(1_500_000);
    expect(row.totalSistem).toBe(1_500_000);
    expect(row.selisih).toBe(0);
    expect(row.matchedCount).toBe(1);

    const [orderAfter] = await db
      .select()
      .from(paymentOrders)
      .where(eq(paymentOrders.vaNumber, '8910000000000101'))
      .limit(1);
    expect(orderAfter.status).toBe('paid');
    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('lunas');

    // Jalankan ulang di hari yang sama -> upsert, tidak membuat duplikat rekap
    const rerun = await ReconciliationService.runDailyReconciliation(tanggal, { rekeningId: rekening.id });
    expect(rerun[0].id).toBe(row.id);
    const stored = await db
      .select()
      .from(paymentReconciliations)
      .where(eq(paymentReconciliations.rekeningId, rekening.id));
    expect(stored).toHaveLength(1);
  });

  it('menandai unmatched untuk VA tak dikenal dan mismatch untuk selisih nominal', async () => {
    const { mhs, tag, rekening } = await seedBase('RC2');
    await insertPendingOrder({
      orderId: `UKT-MISMATCH-${Date.now()}`,
      nomorVa: '8910000000000102',
      nominal: 1_500_000,
      mahasiswaId: mhs.id,
      tagihanId: tag.id,
      rekeningId: rekening.id,
    });

    const unmatchedDate = '2026-01-16';
    const unmatchedCsv = ['tanggal,va_number,nominal,status', `${unmatchedDate},8999000000000102,500000,berhasil`].join(
      '\n',
    );
    await StatementImportService.import(unmatchedCsv, rekening.id, 0, 'mutasi-unmatched.csv');
    const unmatchedResult = await ReconciliationService.runDailyReconciliation(unmatchedDate, {
      rekeningId: rekening.id,
    });
    expect(unmatchedResult[0].status).toBe('unmatched');
    expect(unmatchedResult[0].unmatchedCount).toBe(1);
    expect(unmatchedResult[0].selisih).toBe(500_000);

    const mismatchDate = '2026-01-17';
    const mismatchCsv = ['tanggal,va_number,nominal,status', `${mismatchDate},8910000000000102,1000000,berhasil`].join(
      '\n',
    );
    await StatementImportService.import(mismatchCsv, rekening.id, 0, 'mutasi-mismatch.csv');
    const mismatchResult = await ReconciliationService.runDailyReconciliation(mismatchDate, {
      rekeningId: rekening.id,
    });
    expect(mismatchResult[0].status).toBe('mismatch');
    expect(mismatchResult[0].mismatchCount).toBe(1);
    expect(mismatchResult[0].selisih).toBe(1_000_000);

    const queue = await ReconciliationService.getUnmatchedQueue();
    expect(queue.some((item) => item.source === 'statement' && item.vaNumber === '8999000000000102')).toBe(true);
    expect(queue.some((item) => item.source === 'statement' && item.vaNumber === '8910000000000102')).toBe(true);
  });

  it('mendukung aksi match manual (settle order) dan unmatch tanpa membatalkan settlement', async () => {
    const { mhs, tag, rekening } = await seedBase('RC3');
    const tanggal = '2026-01-18';
    const csv = ['tanggal,va_number,nominal,status', `${tanggal},8910000000000103,1000000,berhasil`].join('\n');
    await StatementImportService.import(csv, rekening.id, 0, 'mutasi-manual.csv');

    const [statementRow] = await db
      .select()
      .from(paymentStatementRows)
      .where(eq(paymentStatementRows.vaNumber, '8910000000000103'))
      .limit(1);
    expect(statementRow.classification).toBe('unmatched');

    const order = await insertPendingOrder({
      orderId: `UKT-MANUALMATCH-${Date.now()}`,
      nomorVa: '8910000000000103',
      nominal: 1_000_000,
      mahasiswaId: mhs.id,
      tagihanId: tag.id,
      rekeningId: rekening.id,
    });

    const matched = await ReconciliationService.matchStatementRow(statementRow.id, order.orderId);
    expect(matched.classification).toBe('matched');
    expect(matched.matchedOrderId).toBe(order.id);

    const [orderAfter] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, order.id)).limit(1);
    expect(orderAfter.status).toBe('paid');

    const unmatched = await ReconciliationService.unmatchStatementRow(statementRow.id);
    expect(unmatched.classification).toBe('unmatched');
    expect(unmatched.matchedOrderId).toBeNull();

    const [orderStillPaid] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, order.id)).limit(1);
    expect(orderStillPaid.status).toBe('paid');
  });

  it('match ke order manual gagal tanpa mengubah status baris mutasi', async () => {
    const { mhs, tag, rekening } = await seedBase('RC5');
    const tanggal = '2026-01-20';
    const csv = ['tanggal,va_number,nominal,status', `${tanggal},8910000000000105,1000000,berhasil`].join('\n');
    await StatementImportService.import(csv, rekening.id, 0, 'mutasi-manual-order.csv');
    const [statementRow] = await db
      .select()
      .from(paymentStatementRows)
      .where(eq(paymentStatementRows.vaNumber, '8910000000000105'))
      .limit(1);

    const [manualOrder] = await db
      .insert(paymentOrders)
      .values({
        orderId: `UKT-KASIR-${Date.now()}`,
        kategori: 'ukt',
        tagihanId: tag.id,
        mahasiswaId: mhs.id,
        nominal: 1_000_000,
        metodePembayaran: 'kasir',
        status: 'pending',
        vaNumber: '8910000000000105',
        rekeningId: rekening.id,
      })
      .returning();

    await expect(ReconciliationService.matchStatementRow(statementRow.id, manualOrder.orderId)).rejects.toThrow(
      'metode manual',
    );

    const [rowAfter] = await db
      .select()
      .from(paymentStatementRows)
      .where(eq(paymentStatementRows.id, statementRow.id))
      .limit(1);
    expect(rowAfter.classification).toBe('unmatched');
    expect(rowAfter.matchedOrderId).toBeNull();
    const [orderAfter] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, manualOrder.id)).limit(1);
    expect(orderAfter.status).toBe('pending');
  });

  it('VA tak dikenal via settleByVaNumber masuk antrean rekonsiliasi callback', async () => {
    await expect(PaymentGatewayService.settleByVaNumber('8999111222333444', 125_000)).rejects.toThrow(
      'VA tidak terdaftar',
    );
    const queue = await ReconciliationService.getUnmatchedQueue();
    expect(
      queue.some(
        (item) => item.source === 'callback' && item.vaNumber === '8999111222333444' && item.nominal === 125_000,
      ),
    ).toBe(true);
  });
});

describe('Route /keuangan/reconciliations', () => {
  it('admin/keuangan dapat menjalankan rekonsiliasi dan melihat rekap; mahasiswa 403', async () => {
    const { rekening } = await seedBase('RC4');
    const keuanganToken = await getAuthToken('keu-recon@test.com', 'keuangan');
    const mahasiswaToken = await getAuthToken('mhs-recon@test.com', 'mahasiswa');

    const forbidden = await app.handle(
      new Request('http://localhost/keuangan/reconciliations', {
        method: 'GET',
        headers: { Authorization: `Bearer ${mahasiswaToken}` },
      }),
    );
    expect(forbidden.status).toBe(403);

    const run = await app.handle(
      new Request('http://localhost/keuangan/reconciliations/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tanggal: '2026-01-19', rekeningId: rekening.id }),
      }),
    );
    expect(run.status).toBe(200);
    const runBody = (await run.json()) as { data: Array<{ status: string; rekeningId: number }> };
    expect(runBody.data).toHaveLength(1);
    expect(runBody.data[0].rekeningId).toBe(rekening.id);
    expect(runBody.data[0].status).toBe('matched');

    const list = await app.handle(
      new Request('http://localhost/keuangan/reconciliations?tanggal=2026-01-19', {
        method: 'GET',
        headers: { Authorization: `Bearer ${keuanganToken}` },
      }),
    );
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { data: Array<{ tanggal: string }> };
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].tanggal).toBe('2026-01-19');

    const queue = await app.handle(
      new Request('http://localhost/keuangan/reconciliations/unmatched-queue', {
        method: 'GET',
        headers: { Authorization: `Bearer ${keuanganToken}` },
      }),
    );
    expect(queue.status).toBe(200);
  });
});
