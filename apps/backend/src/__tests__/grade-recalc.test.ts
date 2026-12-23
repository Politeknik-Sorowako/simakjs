import { beforeEach, describe, expect, it } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { app } from '../app';
import {
  auditLogs,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  komponenNilai,
  konversiNilai,
  krs,
  mahasiswa,
  mataKuliah,
  nilaiKomponenMahasiswa,
  notifications,
  periodeAkademik,
  programStudi,
  users,
} from '../models/schema';
import { ProdiScopeService } from '../services/prodi-scope.service';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('Precision Recalculation API (Preview -> Apply -> History/Acknowledge)', () => {
  let adminToken: string;
  let prodiTiToken: string;
  let dosenToken: string;
  let otherDosenToken: string;
  let mhsToken: string;
  let prodiTiId: number;
  let prodiTmId: number;
  let kelasTiId: number;
  let kelasTmId: number;
  let krsFloatId: number;
  let krsHurufId: number;
  let krsOverrideId: number;
  let krsTmId: number;
  let dosenUserId: number;
  const periodeId = '20251';

  beforeEach(async () => {
    await clearDatabase();

    adminToken = await getAuthToken('admin@recalc.test', 'admin');
    prodiTiToken = await getAuthToken('prodi.ti@recalc.test', 'prodi');
    dosenToken = await getAuthToken('dosen.ti@recalc.test', 'dosen');
    otherDosenToken = await getAuthToken('dosen.other@recalc.test', 'dosen');
    mhsToken = await getAuthToken('mhs@recalc.test', 'mahasiswa');

    const [dsnUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'dosen.ti@recalc.test'));
    dosenUserId = dsnUser.id;
    const [prodiUser] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'prodi.ti@recalc.test'));

    const [prodiTi] = await db
      .insert(programStudi)
      .values({ kode: 'TI', nama: 'Teknik Informatika', jenjang: 'D4' })
      .returning();
    const [prodiTm] = await db
      .insert(programStudi)
      .values({ kode: 'TM', nama: 'Teknik Mesin', jenjang: 'D4' })
      .returning();
    prodiTiId = prodiTi.id;
    prodiTmId = prodiTm.id;

    await ProdiScopeService.setUserScopes(prodiUser.id, [prodiTiId]);

    await db.insert(konversiNilai).values([
      {
        nilaiMin: '8.50',
        nilaiMax: '10.00',
        nilaiHuruf: 'A',
        bobotIndeks: '4.00',
        predikat: 'Sangat Baik',
        programStudiId: null,
      },
      {
        nilaiMin: '8.00',
        nilaiMax: '8.49',
        nilaiHuruf: 'A-',
        bobotIndeks: '3.70',
        predikat: 'Baik Sekali',
        programStudiId: null,
      },
      {
        nilaiMin: '7.50',
        nilaiMax: '7.99',
        nilaiHuruf: 'B+',
        bobotIndeks: '3.30',
        predikat: 'Lebih dari Baik',
        programStudiId: null,
      },
      {
        nilaiMin: '0.00',
        nilaiMax: '7.49',
        nilaiHuruf: 'C',
        bobotIndeks: '2.00',
        predikat: 'Cukup',
        programStudiId: null,
      },
    ]);

    await db.insert(periodeAkademik).values({ id: periodeId, nama: 'Ganjil 2025/2026', aktif: true });

    const [dsnTi] = await db
      .insert(dosen)
      .values({
        nidn: '00112233',
        nip: '198801012015011001',
        nama: 'Dosen TI',
        email: 'dosen.ti@recalc.test',
        programStudiId: prodiTiId,
      })
      .returning();
    await db.insert(dosen).values({
      nidn: '00445566',
      nip: '198801012015011002',
      nama: 'Dosen Lain',
      email: 'dosen.other@recalc.test',
      programStudiId: prodiTmId,
    });

    const [mkTi] = await db
      .insert(mataKuliah)
      .values({ kode: 'TI101', nama: 'Praktik Proyek', sksTotal: 4, programStudiId: prodiTiId })
      .returning();
    const [mkTm] = await db
      .insert(mataKuliah)
      .values({ kode: 'TM101', nama: 'Mekanika', sksTotal: 3, programStudiId: prodiTmId })
      .returning();

    const [kelasTi] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkTi.id, periodeId, namaKelas: 'TI-1A', isLocked: false })
      .returning();
    const [kelasTm] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkTm.id, periodeId, namaKelas: 'TM-1A', isLocked: false })
      .returning();
    kelasTiId = kelasTi.id;
    kelasTmId = kelasTm.id;

    await db.insert(dosenPengajarKelas).values({
      dosenId: dsnTi.id,
      kelasKuliahId: kelasTiId,
      rencanaTatapMuka: 16,
      realisasiTatapMuka: 16,
      jenisEvaluasi: 'UTS',
    });

    const [mhs1, mhs2, mhs3, mhs4] = await db
      .insert(mahasiswa)
      .values([
        {
          nim: '20250001',
          nama: 'Mhs Float',
          email: 'm1@recalc.test',
          programStudiId: prodiTiId,
          status: 'aktif',
          namaIbuKandung: 'Ibu 1',
          nik: '1000000000000001',
          jenisKelamin: 'L',
          tanggalLahir: '2005-01-01',
        },
        {
          nim: '20250002',
          nama: 'Mhs Huruf',
          email: 'm2@recalc.test',
          programStudiId: prodiTiId,
          status: 'aktif',
          namaIbuKandung: 'Ibu 2',
          nik: '1000000000000002',
          jenisKelamin: 'P',
          tanggalLahir: '2005-02-02',
        },
        {
          nim: '20250003',
          nama: 'Mhs Override',
          email: 'm3@recalc.test',
          programStudiId: prodiTiId,
          status: 'aktif',
          namaIbuKandung: 'Ibu 3',
          nik: '1000000000000003',
          jenisKelamin: 'L',
          tanggalLahir: '2005-03-03',
        },
        {
          nim: '20250004',
          nama: 'Mhs TM',
          email: 'm4@recalc.test',
          programStudiId: prodiTmId,
          status: 'aktif',
          namaIbuKandung: 'Ibu 4',
          nik: '1000000000000004',
          jenisKelamin: 'L',
          tanggalLahir: '2005-04-04',
        },
      ])
      .returning();

    const [k1, k2, k3, k4] = await db
      .insert(krs)
      .values([
        // 8.20*70% + 8.50*5% + 9.40*10% + 7.80*15% = 8.275 -> legacy 8.27 -> exact 8.28 (A- -> A-)
        {
          mahasiswaId: mhs1.id,
          kelasKuliahId: kelasTiId,
          isApproved: true,
          nilaiAngka: '8.27',
          nilaiHuruf: 'A-',
          nilaiIndeks: '3.70',
        },
        // 7.99*70% + 8.00*5% + 8.00*10% + 8.01*15% = 7.9945... pakai kasus eksak 7.995:
        // 7.99*70% (5.593) + 8.00*5% (0.400) + 8.00*10% (0.800) + 8.0133... -> pakai 8.00*50%+7.99*50% = 7.995!
        // Dengan 70/5/10/15: 7.90*70% (5.53) + 8.20*5% (0.41) + 8.30*10% (0.83) + 8.17*15% (1.2255)...
        // Cek: 8.20*70%(5.74) + 7.50*5%(0.375) + 7.80*10%(0.78) + 7.33... -> 8.00*70%(5.60)+8.10*5%(0.405)+7.90*10%(0.79)+8.00*15%(1.20)=7.995!
        {
          mahasiswaId: mhs2.id,
          kelasKuliahId: kelasTiId,
          isApproved: true,
          nilaiAngka: '7.99',
          nilaiHuruf: 'B+',
          nilaiIndeks: '3.30',
        },
        // Override M1 manual 9.50 (komponen sama dengan mhs1 -> eksak 8.28)
        {
          mahasiswaId: mhs3.id,
          kelasKuliahId: kelasTiId,
          isApproved: true,
          nilaiAngka: '9.50',
          nilaiHuruf: 'A',
          nilaiIndeks: '4.00',
        },
        // Kelas prodi lain (TM)
        {
          mahasiswaId: mhs4.id,
          kelasKuliahId: kelasTmId,
          isApproved: true,
          nilaiAngka: '8.27',
          nilaiHuruf: 'A-',
          nilaiIndeks: '3.70',
        },
      ])
      .returning();
    krsFloatId = k1.id;
    krsHurufId = k2.id;
    krsOverrideId = k3.id;
    krsTmId = k4.id;

    const [c1, c2, c3, c4] = await db
      .insert(komponenNilai)
      .values([
        { kelasKuliahId: kelasTiId, nama: 'Kualitas', bobot: 70 },
        { kelasKuliahId: kelasTiId, nama: 'Kreativitas', bobot: 5 },
        { kelasKuliahId: kelasTiId, nama: 'Sikap', bobot: 10 },
        { kelasKuliahId: kelasTiId, nama: 'Laporan', bobot: 15 },
      ])
      .returning();

    const [tm1, tm2, tm3, tm4] = await db
      .insert(komponenNilai)
      .values([
        { kelasKuliahId: kelasTmId, nama: 'Kualitas', bobot: 70 },
        { kelasKuliahId: kelasTmId, nama: 'Kreativitas', bobot: 5 },
        { kelasKuliahId: kelasTmId, nama: 'Sikap', bobot: 10 },
        { kelasKuliahId: kelasTmId, nama: 'Laporan', bobot: 15 },
      ])
      .returning();

    await db.insert(nilaiKomponenMahasiswa).values([
      // mhs1 (8.275 -> legacy 8.27, exact 8.28)
      { krsId: krsFloatId, komponenNilaiId: c1.id, nilai: '8.20' },
      { krsId: krsFloatId, komponenNilaiId: c2.id, nilai: '8.50' },
      { krsId: krsFloatId, komponenNilaiId: c3.id, nilai: '9.40' },
      { krsId: krsFloatId, komponenNilaiId: c4.id, nilai: '7.80' },
      // mhs2 (7.80*70% + 7.80*5% + 7.95*10% + 9.00*15% = 7.995 -> IEEE 754 float 7.994999999999999 -> legacy 7.99 B+, exact 8.00 A-)
      { krsId: krsHurufId, komponenNilaiId: c1.id, nilai: '7.80' },
      { krsId: krsHurufId, komponenNilaiId: c2.id, nilai: '7.80' },
      { krsId: krsHurufId, komponenNilaiId: c3.id, nilai: '7.95' },
      { krsId: krsHurufId, komponenNilaiId: c4.id, nilai: '9.00' },
      // mhs3 (override manual 9.50)
      { krsId: krsOverrideId, komponenNilaiId: c1.id, nilai: '8.20' },
      { krsId: krsOverrideId, komponenNilaiId: c2.id, nilai: '8.50' },
      { krsId: krsOverrideId, komponenNilaiId: c3.id, nilai: '9.40' },
      { krsId: krsOverrideId, komponenNilaiId: c4.id, nilai: '7.80' },
      // mhs4 TM
      { krsId: krsTmId, komponenNilaiId: tm1.id, nilai: '8.20' },
      { krsId: krsTmId, komponenNilaiId: tm2.id, nilai: '8.50' },
      { krsId: krsTmId, komponenNilaiId: tm3.id, nilai: '9.40' },
      { krsId: krsTmId, komponenNilaiId: tm4.id, nilai: '7.80' },
    ]);
  });

  it('preview mengklasifikasikan PRESISI_FLOAT, perubahan huruf, dan NON_PRESISI_OVERRIDE secara akurat', async () => {
    const res = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?kelasKuliahId=${kelasTiId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      summary: {
        totalAudited: number;
        precisionFloatCount: number;
        overrideCount: number;
        hurufChangedCount: number;
      };
      items: Array<{
        krsId: number;
        kategori: string;
        nilaiLama: string;
        nilaiBaru: string;
        selisih: string;
        hurufLama: string;
        hurufBaru: string;
        berubahHuruf: boolean;
      }>;
    };

    expect(data.summary.totalAudited).toBe(3);
    expect(data.summary.precisionFloatCount).toBe(2);
    expect(data.summary.overrideCount).toBe(1);
    expect(data.summary.hurufChangedCount).toBe(1);

    const floatItem = data.items.find((i) => i.krsId === krsFloatId);
    expect(floatItem?.kategori).toBe('PRESISI_FLOAT');
    expect(floatItem?.nilaiLama).toBe('8.27');
    expect(floatItem?.nilaiBaru).toBe('8.28');
    expect(floatItem?.selisih).toBe('+0.01');
    expect(floatItem?.berubahHuruf).toBe(false);

    const hurufItem = data.items.find((i) => i.krsId === krsHurufId);
    expect(hurufItem?.kategori).toBe('PRESISI_FLOAT');
    expect(hurufItem?.nilaiLama).toBe('7.99');
    expect(hurufItem?.nilaiBaru).toBe('8.00');
    expect(hurufItem?.hurufLama).toBe('B+');
    expect(hurufItem?.hurufBaru).toBe('A-');
    expect(hurufItem?.berubahHuruf).toBe(true);

    const overrideItem = data.items.find((i) => i.krsId === krsOverrideId);
    expect(overrideItem?.kategori).toBe('NON_PRESISI_OVERRIDE');
  });

  it('menegakkan RBAC dan prodi scope pada preview & apply', async () => {
    // Prodi TI tidak boleh preview prodi TM
    const prodiCross = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?periodeId=${periodeId}&prodiId=${prodiTmId}`, {
        headers: { Authorization: `Bearer ${prodiTiToken}` },
      }),
    );
    expect(prodiCross.status).toBe(403);

    // Prodi TI batch hanya melihat kelas TI
    const prodiScoped = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?periodeId=${periodeId}`, {
        headers: { Authorization: `Bearer ${prodiTiToken}` },
      }),
    );
    expect(prodiScoped.status).toBe(200);
    const scopedBody = (await prodiScoped.json()) as { items: Array<{ kelasKuliahId: number }> };
    expect(scopedBody.items.every((i) => i.kelasKuliahId === kelasTiId)).toBe(true);

    // Dosen boleh preview kelas ampuannya
    const dosenOwn = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?kelasKuliahId=${kelasTiId}`, {
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(dosenOwn.status).toBe(200);

    // Dosen tidak boleh preview batch tanpa kelasKuliahId atau kelas lain
    const dosenBatch = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?periodeId=${periodeId}`, {
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(dosenBatch.status).toBe(403);

    const otherDosen = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?kelasKuliahId=${kelasTiId}`, {
        headers: { Authorization: `Bearer ${otherDosenToken}` },
      }),
    );
    expect(otherDosen.status).toBe(403);

    // Dosen & mahasiswa ditolak apply
    const dosenApply = await app.handle(
      new Request('http://localhost/yudisium/nilai/recalc-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
        body: JSON.stringify({ krsIds: [krsFloatId], allowLocked: false, reason: 'test' }),
      }),
    );
    expect(dosenApply.status).toBe(403);

    const mhsPreview = await app.handle(
      new Request(`http://localhost/yudisium/nilai/recalc-preview?kelasKuliahId=${kelasTiId}`, {
        headers: { Authorization: `Bearer ${mhsToken}` },
      }),
    );
    expect(mhsPreview.status).toBe(403);
  });

  it('apply hanya mengubah PRESISI_FLOAT, melindungi override M1, menulis audit log & notifikasi dosen, dan ack idempoten', async () => {
    const applyRes = await app.handle(
      new Request('http://localhost/yudisium/nilai/recalc-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${prodiTiToken}` },
        body: JSON.stringify({
          krsIds: [krsFloatId, krsHurufId, krsOverrideId],
          allowLocked: false,
          reason: 'Penyesuaian pembulatan Round Half Up',
          notifyDosen: true,
        }),
      }),
    );
    expect(applyRes.status).toBe(200);
    const applied = (await applyRes.json()) as {
      updatedCount: number;
      hurufChangedCount: number;
      skippedCount: number;
      notifiedDosenCount: number;
      logs: Array<{ auditLogId: string }>;
    };
    expect(applied.updatedCount).toBe(2);
    expect(applied.hurufChangedCount).toBe(1);
    expect(applied.skippedCount).toBe(1); // override M1 dilewati
    expect(applied.notifiedDosenCount).toBe(1);

    const [updatedFloat] = await db.select().from(krs).where(eq(krs.id, krsFloatId));
    expect(updatedFloat.nilaiAngka).toBe('8.28');
    expect(updatedFloat.nilaiHuruf).toBe('A-');

    const [updatedHuruf] = await db.select().from(krs).where(eq(krs.id, krsHurufId));
    expect(updatedHuruf.nilaiAngka).toBe('8.00');
    expect(updatedHuruf.nilaiHuruf).toBe('A-');
    expect(updatedHuruf.nilaiIndeks).toBe('3.70');

    const [untouchedOverride] = await db.select().from(krs).where(eq(krs.id, krsOverrideId));
    expect(untouchedOverride.nilaiAngka).toBe('9.50');
    expect(untouchedOverride.nilaiHuruf).toBe('A');

    const notifs = await db.select().from(notifications).where(eq(notifications.userId, dosenUserId));
    expect(notifs.length).toBe(1);
    expect(notifs[0].link).toContain(`/input-nilai?kelasId=${kelasTiId}&recalcLogId=${applied.logs[0].auditLogId}`);

    // Dosen membaca history -> belum acknowledge
    const hist1 = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasTiId}/recalc-history`, {
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(hist1.status).toBe(200);
    const histBody1 = (await hist1.json()) as {
      latest: { id: string; acknowledgedByCurrentUser: boolean; totalUpdated: number };
    };
    expect(histBody1.latest.totalUpdated).toBe(2);
    expect(histBody1.latest.acknowledgedByCurrentUser).toBe(false);

    // Dosen acknowledge -> idempoten
    const ack1 = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasTiId}/recalc-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
        body: JSON.stringify({ recalcLogId: histBody1.latest.id }),
      }),
    );
    expect(ack1.status).toBe(200);
    expect(((await ack1.json()) as { alreadyAcknowledged: boolean }).alreadyAcknowledged).toBe(false);

    const ack2 = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasTiId}/recalc-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
        body: JSON.stringify({ recalcLogId: histBody1.latest.id }),
      }),
    );
    expect(ack2.status).toBe(200);
    expect(((await ack2.json()) as { alreadyAcknowledged: boolean }).alreadyAcknowledged).toBe(true);

    const hist2 = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasTiId}/recalc-history`, {
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    const histBody2 = (await hist2.json()) as { latest: { acknowledgedByCurrentUser: boolean } };
    expect(histBody2.latest.acknowledgedByCurrentUser).toBe(true);

    // Format recalcLogId non-UUID harus ditolak bersih dengan 400
    const badAck = await app.handle(
      new Request(`http://localhost/yudisium/kelas/${kelasTiId}/recalc-ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dosenToken}` },
        body: JSON.stringify({ recalcLogId: 'bukan-uuid-valid' }),
      }),
    );
    expect(badAck.status).toBe(400);

    const auditEntries = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.module, 'nilai'), eq(auditLogs.entityId, String(kelasTiId))));
    expect(auditEntries.filter((e) => e.actionType === 'RECALC_PRECISION').length).toBe(1);
    expect(auditEntries.filter((e) => e.actionType === 'RECALC_ACK').length).toBe(1);
  });

  it('menolak kelas terkunci (FINAL) tanpa opt-in & alasan, lalu mengizinkan bila opt-in + alasan valid', async () => {
    await db.update(kelasKuliah).set({ isLocked: true }).where(eq(kelasKuliah.id, kelasTiId));

    const blockedNoOptIn = await app.handle(
      new Request('http://localhost/yudisium/nilai/recalc-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ krsIds: [krsFloatId], allowLocked: false, reason: 'Koreksi presisi' }),
      }),
    );
    expect(blockedNoOptIn.status).toBe(400);

    const blockedNoReason = await app.handle(
      new Request('http://localhost/yudisium/nilai/recalc-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ krsIds: [krsFloatId], allowLocked: true, reason: 'ok' }),
      }),
    );
    expect(blockedNoReason.status).toBe(400);

    const okLocked = await app.handle(
      new Request('http://localhost/yudisium/nilai/recalc-apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          krsIds: [krsFloatId],
          allowLocked: true,
          reason: 'Koreksi pembulatan Round Half Up sesuai audit',
          notifyDosen: true,
        }),
      }),
    );
    expect(okLocked.status).toBe(200);
    const [updated] = await db.select().from(krs).where(eq(krs.id, krsFloatId));
    expect(updated.nilaiAngka).toBe('8.28');
  });
});
