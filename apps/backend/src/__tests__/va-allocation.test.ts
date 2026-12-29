import { beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  admissionSessions,
  applications,
  mahasiswa,
  paymentOrders,
  paymentVaAllocations,
  periodeAkademik,
  programStudi,
  tagihan,
  transaksiPembayaran,
  users,
} from '../models/schema';
import { AdmisiService } from '../services/admisi.service';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { ReconciliationService } from '../services/reconciliation.service';
import { RekeningService } from '../services/rekening-pembayaran.service';
import { SystemParameterService } from '../services/system-parameter.service';
import { VaAllocationService } from '../services/va-allocation.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

beforeEach(async () => {
  await clearDatabase();
  SystemParameterService.clearCache();
});

async function seedUkt(options: { status?: string; vaPrefix?: string } = {}) {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `VA${stamp}`, nama: 'Teknik VA', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values({ id: '20252', nama: 'Genap 2025/2026', aktif: true });
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim: `VA${stamp}`,
      nama: 'Mahasiswa VA',
      email: `va${stamp}@test.com`,
      programStudiId: prodi.id,
      jenisKelamin: 'L',
      status: options.status ?? 'cuti',
    })
    .returning();
  const [tag] = await db
    .insert(tagihan)
    .values({ mahasiswaId: mhs.id, periodeId: '20252', nominal: 1_000_000, status: 'belum_bayar' })
    .returning();
  const rekening = await RekeningService.create({
    kategori: 'ukt',
    namaRekening: 'Rekening UKT VA',
    nomorRekening: '111000111',
    bank: 'Bank Mandiri',
    vaPrefix: options.vaPrefix ?? '8910',
  });
  return { prodi, mhs, tag, rekening };
}

async function seedPmb(options: { vaPrefix?: string } = {}) {
  const stamp = Date.now();
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `PM${stamp}`, nama: 'Prodi PMB VA', jenjang: 'D4' })
    .returning();
  const [user] = await db
    .insert(users)
    .values({
      email: `calon${stamp}@test.com`,
      password: 'x',
      nama: 'Calon Mahasiswa',
      role: 'calon_mahasiswa',
      isActive: true,
    })
    .returning();
  const [session] = await db
    .insert(admissionSessions)
    .values({
      kode: `PMB${stamp}`.slice(0, 20),
      nama: 'Gelombang PMB VA',
      tanggalMulai: '2026-01-01',
      tanggalTutup: '2026-12-31',
    })
    .returning();
  const [application] = await db
    .insert(applications)
    .values({
      userId: user.id,
      sessionId: session.id,
      noPendaftar: `REG${stamp}`,
      prodiPilihan1: prodi.id,
      status: 'awaiting_payment',
      namaLengkap: 'Calon Mahasiswa VA',
    })
    .returning();
  const rekening = await RekeningService.create({
    kategori: 'pmb_pendaftaran',
    namaRekening: 'Rekening PMB VA',
    nomorRekening: '222000222',
    bank: 'Bank Mandiri',
    vaPrefix: options.vaPrefix ?? '8920',
  });
  return { prodi, user, session, application, rekening };
}

describe('VaAllocationService — impor mapping VA statis', () => {
  it('mengimpor mapping VA↔NIM dan VA↔NoPendaftar serta melaporkan error per baris', async () => {
    const { mhs, rekening } = await seedUkt();
    const { application } = await seedPmb();

    const uktCsv = [
      'va_number,nim',
      `8910123456789001,${mhs.nim}`,
      '8910123456789002,TIDAKADA',
      'abc,123',
      `8910123456789001,${mhs.nim}`,
    ].join('\n');
    const uktSummary = await VaAllocationService.importCsv(uktCsv, 0);
    expect(uktSummary.totalRows).toBe(4);
    expect(uktSummary.created).toBe(1);
    expect(uktSummary.failed).toBe(3);
    expect(uktSummary.results[0].status).toBe('created');
    expect(uktSummary.results[1].message).toContain('tidak ditemukan');
    expect(uktSummary.results[2].message).toContain('Format VA tidak valid');
    expect(uktSummary.results[3].message).toContain('duplikat');

    const pmbCsv = ['va_number,no_pendaftar', `8920123456789001,${application.noPendaftar}`].join('\n');
    const pmbSummary = await VaAllocationService.importCsv(pmbCsv, 0);
    expect(pmbSummary.created).toBe(1);

    const list = await VaAllocationService.list();
    expect(list).toHaveLength(2);
    const uktAlloc = list.find((row) => row.vaNumber === '8910123456789001');
    expect(uktAlloc?.nim).toBe(mhs.nim);
    expect(uktAlloc?.rekeningId).toBe(rekening.id);
    expect(uktAlloc?.status).toBe('active');

    const filtered = await VaAllocationService.list({ search: mhs.nim, status: 'active', kategori: 'ukt' });
    expect(filtered).toHaveLength(1);
  });

  it('menolak VA aktif duplikat dan identitas aktif ganda, serta mendukung release + reaktivasi', async () => {
    const { mhs } = await seedUkt();
    const created = await VaAllocationService.create({
      vaNumber: '8910555555555001',
      nim: mhs.nim,
    });
    expect(created.status).toBe('active');

    await expect(VaAllocationService.create({ vaNumber: '8910555555555001', nim: mhs.nim })).rejects.toThrow(
      'sudah terdaftar dan aktif',
    );
    await expect(VaAllocationService.create({ vaNumber: '8910555555555002', nim: mhs.nim })).rejects.toThrow(
      'sudah memiliki alokasi VA aktif',
    );

    const released = await VaAllocationService.release(created.id);
    expect(released.status).toBe('released');

    const reimport = await VaAllocationService.importCsv(
      ['va_number,nim', `8910555555555001,${mhs.nim}`].join('\n'),
      0,
    );
    expect(reimport.reactivated).toBe(1);
    expect(reimport.failed).toBe(0);

    const list = await VaAllocationService.list({ status: 'active' });
    expect(list.some((row) => row.vaNumber === '8910555555555001')).toBe(true);
  });

  it('memproses impor massal dalam chunk 50 baris', async () => {
    const { prodi } = await seedUkt();
    await db
      .insert(periodeAkademik)
      .values({ id: '20261', nama: 'Ganjil 2026/2027', aktif: false })
      .onConflictDoNothing();
    const stamp = Date.now();
    const batch = Array.from({ length: 55 }, (_, index) => ({
      nim: `M${stamp}${String(index).padStart(2, '0')}`,
      nama: `Massal ${index}`,
      email: `massal${stamp}${index}@test.com`,
      programStudiId: prodi.id,
      jenisKelamin: 'L' as const,
      status: 'aktif',
    }));
    await db.insert(mahasiswa).values(batch);
    const csv = ['va_number,nim', ...batch.map((m, index) => `8911${String(index).padStart(10, '0')},${m.nim}`)].join(
      '\n',
    );
    const summary = await VaAllocationService.importCsv(csv, 0);
    expect(summary.totalRows).toBe(55);
    expect(summary.created).toBe(55);
    expect(summary.failed).toBe(0);
  });
});

describe('PaymentGatewayService.settleByVaNumber — settlement terpadu UKT & PMB', () => {
  it('settle UKT via VA: tagihan lunas + mahasiswa aktif, dan idempoten saat dipanggil 2x', async () => {
    const { mhs, tag } = await seedUkt({ status: 'cuti' });
    const va = '8910000000001001';
    await VaAllocationService.create({ vaNumber: va, nim: mhs.nim });

    const settled = await PaymentGatewayService.settleByVaNumber(va, 1_000_000, undefined, 'Test VA UKT');
    expect(settled.status).toBe('paid');
    expect(settled.kategori).toBe('ukt');

    const [tagAfter] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(tagAfter.status).toBe('lunas');
    expect(Number(tagAfter.nominalTerbayar)).toBe(1_000_000);
    const [mhsAfter] = await db.select().from(mahasiswa).where(eq(mahasiswa.id, mhs.id)).limit(1);
    expect(mhsAfter.status).toBe('aktif');

    const trx1 = await db.select().from(transaksiPembayaran).where(eq(transaksiPembayaran.tagihanId, tag.id));
    expect(trx1).toHaveLength(1);

    const settledAgain = await PaymentGatewayService.settleByVaNumber(va, 1_000_000);
    expect(settledAgain.status).toBe('paid');
    expect(settledAgain.orderId).toBe(settled.orderId);

    const [tagAfter2] = await db.select().from(tagihan).where(eq(tagihan.id, tag.id)).limit(1);
    expect(Number(tagAfter2.nominalTerbayar)).toBe(1_000_000);
    const trx2 = await db.select().from(transaksiPembayaran).where(eq(transaksiPembayaran.tagihanId, tag.id));
    expect(trx2).toHaveLength(1);
    const paidOrders = await db
      .select()
      .from(paymentOrders)
      .where(and(eq(paymentOrders.mahasiswaId, mhs.id), eq(paymentOrders.status, 'paid')));
    expect(paidOrders).toHaveLength(1);
  });

  it('settle PMB via VA: application menjadi submitted, idempoten, dan status dibaca dari paymentOrders', async () => {
    const { application } = await seedPmb();
    const va = '8920000000002001';
    await VaAllocationService.create({ vaNumber: va, noPendaftar: application.noPendaftar as string });

    const settled = await PaymentGatewayService.settleByVaNumber(va, 250_000);
    expect(settled.status).toBe('paid');
    expect(settled.kategori).toBe('pmb_pendaftaran');

    const [appAfter] = await db.select().from(applications).where(eq(applications.id, application.id)).limit(1);
    expect(appAfter.status).toBe('submitted');

    await PaymentGatewayService.settleByVaNumber(va, 250_000);
    const paidOrders = await db.select().from(paymentOrders).where(eq(paymentOrders.applicationId, application.id));
    expect(paidOrders).toHaveLength(1);

    const status = await AdmisiService.getPaymentStatus(application.id);
    expect(status).toHaveLength(1);
    expect(status[0].isPaid).toBe(true);
    expect(status[0].vaNumber).toBe(va);

    await expect(AdmisiService.generateVA(application.id, 1, 1)).rejects.toThrow('dipensiunkan');
  });

  it('VA tak dikenal ditolak dan masuk antrean rekonsiliasi', async () => {
    await expect(PaymentGatewayService.settleByVaNumber('8999999999999999', 500_000)).rejects.toThrow(
      'VA tidak terdaftar',
    );
    const queue = await ReconciliationService.getUnmatchedQueue();
    const callbackItem = queue.find((item) => item.source === 'callback' && item.vaNumber === '8999999999999999');
    expect(callbackItem).toBeTruthy();
    expect(callbackItem?.status).toBe('unmatched');
  });

  it('tidak memakai ulang order pending manual/QRIS saat settle VA', async () => {
    const { mhs, tag, rekening } = await seedUkt({ status: 'cuti' });
    const stamp = Date.now();
    const manualOrderId = `UKT-MANUAL-PENDING-${stamp}`;
    await db.insert(paymentOrders).values({
      orderId: manualOrderId,
      kategori: 'ukt',
      tagihanId: tag.id,
      mahasiswaId: mhs.id,
      nominal: 1_000_000,
      metodePembayaran: 'kasir',
      status: 'pending',
      rekeningId: rekening.id,
    });
    const va = `8910${String(stamp).slice(-10)}01`;
    await VaAllocationService.create({ vaNumber: va, nim: mhs.nim });

    const settled = await PaymentGatewayService.settleByVaNumber(va, 1_000_000);
    expect(settled.status).toBe('paid');
    expect(settled.metodePembayaran).toBe('va');

    const [manualOrder] = await db
      .select()
      .from(paymentOrders)
      .where(eq(paymentOrders.orderId, manualOrderId))
      .limit(1);
    expect(manualOrder.status).toBe('pending');
  });

  it('settle VA PMB tidak menggandakan pembayaran jika pendaftaran sudah lunas via kanal lain', async () => {
    const { application } = await seedPmb();
    const existingOrderId = `PMB-PAID-QRIS-${Date.now()}`;
    await db.insert(paymentOrders).values({
      orderId: existingOrderId,
      kategori: 'pmb_pendaftaran',
      applicationId: application.id,
      nominal: 250_000,
      metodePembayaran: 'qris',
      status: 'paid',
      paidAt: new Date(),
      provider: 'mock',
    });
    const va = `8920${String(Date.now()).slice(-10)}02`;
    await VaAllocationService.create({ vaNumber: va, noPendaftar: application.noPendaftar as string });

    const settled = await PaymentGatewayService.settleByVaNumber(va, 250_000);
    expect(settled.status).toBe('paid');
    expect(settled.orderId).toBe(existingOrderId);
    const paidOrders = await db
      .select()
      .from(paymentOrders)
      .where(and(eq(paymentOrders.applicationId, application.id), eq(paymentOrders.status, 'paid')));
    expect(paidOrders).toHaveLength(1);
  });
});

describe('Route /keuangan/va-allocations', () => {
  it('admin/keuangan dapat impor & daftar alokasi VA; mahasiswa ditolak 403', async () => {
    const { mhs } = await seedUkt();
    const keuanganToken = await getAuthToken('keu-va@test.com', 'keuangan');
    const mahasiswaToken = await getAuthToken('mhs-va@test.com', 'mahasiswa');

    const forbidden = await app.handle(
      new Request('http://localhost/keuangan/va-allocations', {
        method: 'GET',
        headers: { Authorization: `Bearer ${mahasiswaToken}` },
      }),
    );
    expect(forbidden.status).toBe(403);

    const csv = ['va_number,nim', `8910777777777001,${mhs.nim}`].join('\n');
    const imported = await app.handle(
      new Request('http://localhost/keuangan/va-allocations/import', {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: csv, fileName: 'va.csv' }),
      }),
    );
    expect(imported.status).toBe(200);
    const importBody = (await imported.json()) as { data: { created: number; failed: number } };
    expect(importBody.data.created).toBe(1);
    expect(importBody.data.failed).toBe(0);

    const list = await app.handle(
      new Request('http://localhost/keuangan/va-allocations?status=active&search=8910777', {
        method: 'GET',
        headers: { Authorization: `Bearer ${keuanganToken}` },
      }),
    );
    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { data: Array<{ vaNumber: string; status: string }> };
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0].vaNumber).toBe('8910777777777001');

    const [alloc] = await db
      .select()
      .from(paymentVaAllocations)
      .where(eq(paymentVaAllocations.vaNumber, '8910777777777001'))
      .limit(1);
    const released = await app.handle(
      new Request(`http://localhost/keuangan/va-allocations/${alloc.id}/release`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${keuanganToken}` },
      }),
    );
    expect(released.status).toBe(200);
  });
});
