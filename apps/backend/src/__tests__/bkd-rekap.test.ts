import { beforeEach, describe, expect, it } from 'bun:test';
import { app } from '../app';
import {
  bap,
  bapPraktikum,
  dosen,
  dosenPengajarKelas,
  kelasKuliah,
  mahasiswa,
  mataKuliah,
  periodeAkademik,
  presensi,
  presensiPraktikum,
  programStudi,
  rombelPraktikum,
  rombelPraktikumMahasiswa,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import { clearDatabase, getAuthToken } from './test-helper';

describe('BKD Rekap', () => {
  let adminToken: string;
  let dosenToken: string;
  let dosenId: number;
  let mhsId: number;
  let kelasId: number;
  const periodeId = '20251';

  beforeEach(async () => {
    await clearDatabase();

    adminToken = await getAuthToken('admin_bkd@test.com', 'admin');
    dosenToken = await getAuthToken('dosen_bkd@test.com', 'dosen');

    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: `BKD_${Date.now()}`, nama: 'Teknik Mesin', jenjang: 'D4' })
      .returning();

    const [dosenRow] = await db
      .insert(dosen)
      .values({
        nip: `NIP_${Date.now()}`,
        nama: 'Dosen BKD',
        email: 'dosen_bkd@test.com',
        programStudiId: prodi.id,
        nidn: `NIDN_${Date.now()}`,
      })
      .returning();
    dosenId = dosenRow.id;

    const [mhs] = await db
      .insert(mahasiswa)
      .values({
        nim: '20250099',
        nama: 'Mahasiswa BKD',
        email: 'mhs_bkd@test.com',
        programStudiId: prodi.id,
        status: 'aktif',
        namaIbuKandung: 'Ibu BKD',
        nik: '1234567890123599',
        jenisKelamin: 'L',
        tanggalLahir: '2003-01-01',
      })
      .returning();
    mhsId = mhs.id;

    await db.insert(periodeAkademik).values({ id: periodeId, nama: 'Ganjil 2025/2026', aktif: true });

    const [mk] = await db
      .insert(mataKuliah)
      .values({ programStudiId: prodi.id, kode: `MKB_${Date.now()}`, nama: 'Matematika', sksTotal: 3 })
      .returning();
    const [kelas] = await db.insert(kelasKuliah).values({ mataKuliahId: mk.id, periodeId, namaKelas: 'A' }).returning();
    kelasId = kelas.id;
    await db.insert(dosenPengajarKelas).values({ dosenId, kelasKuliahId: kelas.id, sksBebanMengajar: 3 });

    const [bapRow] = await db
      .insert(bap)
      .values({
        kelasKuliahId: kelas.id,
        tanggal: '2025-09-01',
        pertemuanKe: 1,
        tema: 'Kontrak Kuliah',
        materi: 'Pengantar',
        catatan: 'Sesi pertama',
        durasiMenit: 100,
        dosenId,
      })
      .returning();
    await db.insert(presensi).values({ bapId: bapRow.id, mahasiswaId: mhsId, status: 'hadir', durasiMangkir: 0 });

    // Data praktikum: rombel dengan instruktur = dosen + BAP + presensi praktikum.
    const [rombel] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelas.id, namaGroup: 'Prak-A', instrukturId: dosenId })
      .returning();
    await db.insert(rombelPraktikumMahasiswa).values({ rombelPraktikumId: rombel.id, mahasiswaId: mhsId });

    const [bapPrakRow] = await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombel.id,
        tanggal: '2025-09-03',
        sesiKe: 1,
        materi: 'Praktik Pengantar',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();
    await db.insert(presensiPraktikum).values({ bapPraktikumId: bapPrakRow.id, mahasiswaId: mhsId, status: 'hadir' });
  });

  it('BKD rekap: admin bisa filter dosenId manapun', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajar: unknown[];
        ringkasan: { totalSks: number };
      };
    };
    expect(body.data.mengajar).toHaveLength(1);
    expect(body.data.ringkasan.totalSks).toBe(3);
  });

  it('BKD rekap: pertemuan membawa detail BAP & rekap presensi agregat per mahasiswa', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajar: {
          kelasId: number;
          pertemuan: {
            bapId: number;
            tema: string | null;
            catatan: string | null;
            presensiRingkasan: { hadir: number; total: number };
          }[];
        }[];
        rekapPresensi: {
          kelasId: number;
          mahasiswa: { nim: string; nama: string; hadir: number; totalKehadiran: number; persentaseHadir: number }[];
        }[];
      };
    };

    const kelas = body.data.mengajar[0];
    expect(kelas.pertemuan).toHaveLength(1);
    expect(kelas.pertemuan[0]).toMatchObject({
      tema: 'Kontrak Kuliah',
      catatan: 'Sesi pertama',
      presensiRingkasan: { hadir: 1, total: 1 },
    });
    expect(kelas.pertemuan[0].bapId).toBeGreaterThan(0);

    const rekap = body.data.rekapPresensi[0];
    expect(rekap.mahasiswa).toHaveLength(1);
    expect(rekap.mahasiswa[0]).toMatchObject({
      nim: '20250099',
      nama: 'Mahasiswa BKD',
      hadir: 1,
      totalKehadiran: 1,
      persentaseHadir: 100,
    });
  });

  it('BKD rekap: dosen dipaksa self dan tetap berhasil', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { ringkasan: { totalSks: number } } };
    expect(body.data.ringkasan.totalSks).toBe(3);
  });

  it('BKD rekap: dosen mengabaikan dosenId query orang lain (self-only)', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=999999&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { ringkasan: { totalSks: number } } };
    expect(body.data.ringkasan.totalSks).toBe(3);
  });

  it('BKD rekap: dosen dengan dosenId=0 (placeholder) tetap memuat data sendiri', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=0&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${dosenToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { ringkasan: { totalSks: number } } };
    expect(body.data.ringkasan.totalSks).toBe(3);
  });

  it('BKD rekap: prodi bisa mereview laporan dosen manapun', async () => {
    const prodiToken = await getAuthToken('prodi_bkd@test.com', 'prodi');
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${prodiToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { ringkasan: { totalSks: number } } };
    expect(body.data.ringkasan.totalSks).toBe(3);
  });

  it('BKD rekap: non-dosen tanpa dosenId ditolak (400)', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(400);
  });

  it('BKD rekap: periode wajib (422 bila kosong dari schema)', async () => {
    const res = await app.handle(
      new Request('http://localhost/bkd/rekap', {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(422);
  });

  it('BKD rekap: mahasiswa ditolak (403)', async () => {
    const mhsToken = await getAuthToken('mhs_bkd@test.com', 'mahasiswa');
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${mhsToken}` },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('BKD rekap: rekap praktikum (instruktur rombel) membawa rombel, riwayat BAP & presensi', async () => {
    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajarPraktikum: {
          rombelId: number;
          namaGroup: string;
          jumlahPertemuan: number;
          totalMenit: number;
          pertemuan: {
            bapId: number;
            sesiKe: number;
            tanggal: string;
            materi: string;
            presensiRingkasan: { hadir: number; total: number };
          }[];
          presensi: { hadir: number; persen: number };
        }[];
        rekapPresensiPraktikum: {
          rombelId: number;
          jumlahPertemuan: number;
          mahasiswa: { nim: string; nama: string; hadir: number; totalKehadiran: number; persentaseHadir: number }[];
        }[];
        ringkasan: {
          totalRombelPraktikum: number;
          totalPertemuanPraktikum: number;
          totalMenitPraktikum: number;
          grandPertemuan: number;
          grandMenit: number;
        };
      };
    };

    expect(body.data.mengajarPraktikum).toHaveLength(1);
    const rombel = body.data.mengajarPraktikum[0];
    expect(rombel.namaGroup).toBe('Prak-A');
    expect(rombel.jumlahPertemuan).toBe(1);
    expect(rombel.totalMenit).toBe(100);
    expect(rombel.pertemuan[0]).toMatchObject({
      sesiKe: 1,
      tanggal: '2025-09-03',
      materi: 'Praktik Pengantar',
      presensiRingkasan: { hadir: 1, total: 1 },
    });
    expect(rombel.presensi.persen).toBe(100);

    const rekap = body.data.rekapPresensiPraktikum[0];
    expect(rekap.mahasiswa).toHaveLength(1);
    expect(rekap.mahasiswa[0]).toMatchObject({
      nim: '20250099',
      nama: 'Mahasiswa BKD',
      hadir: 1,
      totalKehadiran: 1,
      persentaseHadir: 100,
    });

    expect(body.data.ringkasan).toMatchObject({
      totalRombelPraktikum: 1,
      totalPertemuanPraktikum: 1,
      totalMenitPraktikum: 100,
      grandPertemuan: 2,
      grandMenit: 200,
    });
  });

  it('BKD rekap: dosen pengisi BAP (bukan instruktur rombel) tetap masuk rekap praktikum', async () => {
    const [dosenLain] = await db
      .insert(dosen)
      .values({
        nip: `NIPL_${Date.now()}`,
        nama: 'Dosen Pengisi',
        email: `pengisi_${Date.now()}@test.com`,
        programStudiId: (await db.query.programStudi.findFirst())?.id,
        nidn: `NIDNL_${Date.now()}`,
      })
      .returning();

    // Rombel milik dosen lain, tapi sesi diisi dosenLain.
    const [mkPrak] = await db
      .insert(mataKuliah)
      .values({
        programStudiId: (await db.query.programStudi.findFirst())?.id,
        kode: `MKP_${Date.now()}`,
        nama: 'Praktikum Lab',
        sksTotal: 1,
      })
      .returning();
    const [kelasPrak] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkPrak.id, periodeId, namaKelas: 'B' })
      .returning();
    const [rombelLain] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelasPrak.id, namaGroup: 'Prak-B', instrukturId: dosenId })
      .returning();
    await db.insert(rombelPraktikumMahasiswa).values({ rombelPraktikumId: rombelLain.id, mahasiswaId: mhsId });
    await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombelLain.id,
        tanggal: '2025-09-04',
        sesiKe: 1,
        materi: 'Praktik Diisi Lain',
        durasiMenit: 100,
        instrukturId: dosenLain.id,
      })
      .returning();

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenLain.id}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { mengajarPraktikum: { namaGroup: string; jumlahPertemuan: number }[] };
    };
    expect(body.data.mengajarPraktikum).toHaveLength(1);
    expect(body.data.mengajarPraktikum[0]).toMatchObject({ namaGroup: 'Prak-B', jumlahPertemuan: 1 });
  });

  it('BKD rekap: dosen tanpa rombel praktikum mendapat list praktikum kosong', async () => {
    const [dosenTanpa] = await db
      .insert(dosen)
      .values({
        nip: `NIPT_${Date.now()}`,
        nama: 'Dosen Tanpa Praktikum',
        email: `tanpa_${Date.now()}@test.com`,
        programStudiId: (await db.query.programStudi.findFirst())?.id,
        nidn: `NIDNT_${Date.now()}`,
      })
      .returning();

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenTanpa.id}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { mengajarPraktikum: unknown[]; rekapPresensiPraktikum: unknown[] } };
    expect(body.data.mengajarPraktikum).toHaveLength(0);
    expect(body.data.rekapPresensiPraktikum).toHaveLength(0);
  });

  it('BKD rekap: baris BAP hasil sync [Praktikum] tidak dihitung ganda di seksi teori', async () => {
    // Simulasi syncPresensiPraktikumToKelas: baris di kelas induk dengan prefix [Praktikum].
    const [bapSync] = await db
      .insert(bap)
      .values({
        kelasKuliahId: kelasId,
        tanggal: '2025-09-03',
        pertemuanKe: 2,
        materi: '[Praktikum] Praktik Pengantar',
        durasiMenit: 100,
        dosenId,
      })
      .returning();
    await db.insert(presensi).values({ bapId: bapSync.id, mahasiswaId: mhsId, status: 'hadir', durasiMangkir: 0 });

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajar: { jumlahPertemuan: number; totalMenit: number; presensi: { hadir: number } }[];
        mengajarPraktikum: { jumlahPertemuan: number }[];
        rekapPresensi: { mahasiswa: { hadir: number; persentaseHadir: number }[] }[];
        ringkasan: {
          totalPertemuan: number;
          totalMenit: number;
          totalPertemuanPraktikum: number;
          grandPertemuan: number;
          grandMenit: number;
        };
      };
    };

    // Teori: hanya BAP asli (2025-09-01) — baris sync [Praktikum] dikeluarkan.
    expect(body.data.mengajar[0].jumlahPertemuan).toBe(1);
    expect(body.data.mengajar[0].totalMenit).toBe(100);
    expect(body.data.mengajar[0].presensi.hadir).toBe(1);
    expect(body.data.rekapPresensi[0].mahasiswa[0].hadir).toBe(1);
    expect(body.data.rekapPresensi[0].mahasiswa[0].persentaseHadir).toBe(100);

    // Praktikum tetap terhitung persis sekali, grand total tidak ganda.
    expect(body.data.mengajarPraktikum[0].jumlahPertemuan).toBe(1);
    expect(body.data.ringkasan).toMatchObject({
      totalPertemuan: 1,
      totalPertemuanPraktikum: 1,
      grandPertemuan: 2,
      grandMenit: 200,
    });
  });

  it('BKD rekap: scoping periode BAP praktikum & kalkulasi sksPraktek', async () => {
    const prodiId = (await db.query.programStudi.findFirst())?.id;

    // MK praktikum dengan sksPraktek pada periode aktif.
    const [mkPrakSks] = await db
      .insert(mataKuliah)
      .values({
        programStudiId: prodiId,
        kode: `MKPS_${Date.now()}`,
        nama: 'Praktikum Mesin',
        sksTotal: 2,
        sksPraktek: 1,
      })
      .returning();
    const [kelasPrakSks] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkPrakSks.id, periodeId, namaKelas: 'C' })
      .returning();
    const [rombelPrakSks] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelasPrakSks.id, namaGroup: 'Prak-C', instrukturId: dosenId })
      .returning();
    await db.insert(rombelPraktikumMahasiswa).values({ rombelPraktikumId: rombelPrakSks.id, mahasiswaId: mhsId });
    await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombelPrakSks.id,
        tanggal: '2025-09-05',
        sesiKe: 1,
        materi: 'Praktik Mesin Dasar',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();

    // BAP praktikum periode lampau — tidak boleh bocor ke rekap periode aktif.
    await db.insert(periodeAkademik).values({ id: '20241', nama: 'Ganjil 2024/2025', aktif: false });
    const [kelasLama] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkPrakSks.id, periodeId: '20241', namaKelas: 'L' })
      .returning();
    const [rombelLama] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelasLama.id, namaGroup: 'Prak-L', instrukturId: dosenId })
      .returning();
    await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombelLama.id,
        tanggal: '2024-09-01',
        sesiKe: 1,
        materi: 'Praktik Lama',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajarPraktikum: {
          namaGroup: string;
          mataKuliah: { sks: number; sksPraktek: number | null };
        }[];
        ringkasan: {
          totalSksTeori: number;
          totalSksPraktikum: number;
          grandSks: number;
          totalRombelPraktikum: number;
        };
      };
    };

    const groups = body.data.mengajarPraktikum.map((r) => r.namaGroup).sort();
    expect(groups).toEqual(['Prak-A', 'Prak-C']);

    const prakC = body.data.mengajarPraktikum.find((r) => r.namaGroup === 'Prak-C');
    expect(prakC?.mataKuliah).toMatchObject({ sks: 2, sksPraktek: 1 });

    expect(body.data.ringkasan).toMatchObject({
      totalSksTeori: 3,
      totalSksPraktikum: 1,
      grandSks: 4,
      totalRombelPraktikum: 2,
    });
  });

  it('BKD rekap: sesi BAP praktikum otomatis menyumbang 100% kehadiran tanpa savePresensi manual & mendukung fallback kelas induk', async () => {
    const prodiId = (await db.query.programStudi.findFirst())?.id;
    const [mhs2] = await db
      .insert(mahasiswa)
      .values({
        nim: '20250100',
        nama: 'Mahasiswa Auto 2',
        email: 'mhs_bkd2@test.com',
        programStudiId: prodiId,
        status: 'aktif',
        namaIbuKandung: 'Ibu BKD 2',
        nik: '1234567890123600',
        jenisKelamin: 'P',
        tanggalLahir: '2003-02-02',
      })
      .returning();

    const [mkAuto] = await db
      .insert(mataKuliah)
      .values({
        programStudiId: prodiId,
        kode: `MKA_${Date.now()}`,
        nama: 'Praktikum Otomatis',
        sksTotal: 2,
        sksPraktek: 1,
      })
      .returning();
    const [kelasAuto] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mkAuto.id, periodeId, namaKelas: 'D' })
      .returning();
    await db.insert(dosenPengajarKelas).values({ dosenId, kelasKuliahId: kelasAuto.id, sksBebanMengajar: 2 });

    // Sengaja instrukturId rombel null untuk memverifikasi fallback ke dosenPengajarKelas
    const [rombelAuto] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelasAuto.id, namaGroup: 'Prak-Auto', instrukturId: null })
      .returning();
    await db.insert(rombelPraktikumMahasiswa).values([
      { rombelPraktikumId: rombelAuto.id, mahasiswaId: mhsId },
      { rombelPraktikumId: rombelAuto.id, mahasiswaId: mhs2.id },
    ]);

    // Sesi 1 via API createBap (auto-init presensi) + Sesi 2 langsung di DB tanpa presensi_praktikum
    const createBapRes = await app.handle(
      new Request('http://localhost/rombel-praktikum/bap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          rombelPraktikumId: rombelAuto.id,
          tanggal: '2025-09-10',
          sesiKe: 1,
          materi: 'Sesi Auto via API',
          durasiMenit: 100,
        }),
      }),
    );
    expect(createBapRes.status).toBe(200);

    await db.insert(bapPraktikum).values({
      rombelPraktikumId: rombelAuto.id,
      tanggal: '2025-09-11',
      sesiKe: 2,
      materi: 'Sesi Empty Historis',
      durasiMenit: 100,
    });

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        mengajarPraktikum: Array<{
          namaGroup: string;
          jumlahPertemuan: number;
          totalMenit: number;
          presensi: { hadir: number; alpa: number; persen: number };
        }>;
        rekapPresensiPraktikum: Array<{
          namaGroup: string;
          mahasiswa: Array<{ mahasiswaId: number; hadir: number; totalKehadiran: number; persentaseHadir: number }>;
        }>;
      };
    };

    const mengajarAuto = body.data.mengajarPraktikum.find((r) => r.namaGroup === 'Prak-Auto');
    expect(mengajarAuto).toBeDefined();
    expect(mengajarAuto).toMatchObject({
      jumlahPertemuan: 2,
      totalMenit: 200,
      presensi: { hadir: 4, alpa: 0, persen: 100 },
    });

    const rekapAuto = body.data.rekapPresensiPraktikum.find((r) => r.namaGroup === 'Prak-Auto');
    expect(rekapAuto?.mahasiswa).toHaveLength(2);
    for (const m of rekapAuto?.mahasiswa || []) {
      expect(m).toMatchObject({ hadir: 2, totalKehadiran: 2, persentaseHadir: 100 });
    }
  });

  it('BKD rekap: role instruktur dapat melihat BKD miliknya sendiri & aman dari IDOR dosenId', async () => {
    const prodiId = (await db.query.programStudi.findFirst())?.id;
    const hashedPassword = await Bun.password.hash('password123', { algorithm: 'bcrypt', cost: 10 });
    await db
      .insert(users)
      .values({
        email: 'instruktur_bkd@test.com',
        password: hashedPassword,
        nama: 'Instruktur Lab',
        role: 'instruktur',
        isActive: true,
      })
      .onConflictDoNothing();
    const loginRes = await app.handle(
      new Request('http://localhost/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'instruktur_bkd@test.com', password: 'password123' }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const { token: instrukturToken } = (await loginRes.json()) as { token: string };
    const [instrukturRow] = await db
      .insert(dosen)
      .values({
        nip: `INST_${Date.now()}`,
        nama: 'Instruktur Lab',
        email: 'instruktur_bkd@test.com',
        programStudiId: prodiId,
      })
      .returning();

    const [rombelInst] = await db
      .insert(rombelPraktikum)
      .values({ kelasKuliahId: kelasId, namaGroup: 'Prak-Instruktur', instrukturId: instrukturRow.id })
      .returning();
    await db.insert(rombelPraktikumMahasiswa).values({ rombelPraktikumId: rombelInst.id, mahasiswaId: mhsId });
    await db.insert(bapPraktikum).values({
      rombelPraktikumId: rombelInst.id,
      tanggal: '2025-09-12',
      sesiKe: 1,
      materi: 'Praktikum Bengkel',
      durasiMenit: 150,
      instrukturId: instrukturRow.id,
    });

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${instrukturToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        dosen: { id: number; nama: string };
        mengajarPraktikum: Array<{
          namaGroup: string;
          totalMenit: number;
          presensi: { hadir: number; persen: number };
        }>;
      };
    };

    expect(body.data.dosen.id).toBe(instrukturRow.id);
    expect(body.data.mengajarPraktikum.map((r) => r.namaGroup)).toEqual(['Prak-Instruktur']);
    expect(body.data.mengajarPraktikum[0]).toMatchObject({
      totalMenit: 150,
      presensi: { hadir: 1, persen: 100 },
    });
  });

  it('BKD rekap: sakit dan izin mengurangi persentase kehadiran, telat dihitung hadir', async () => {
    // Tambah 3 BAP teori lagi (sehingga total 4 sesi: 1 hadir dari beforeEach + 1 telat + 1 sakit + 1 izin)
    const [bap2] = await db
      .insert(bap)
      .values({
        kelasKuliahId: kelasId,
        tanggal: '2025-09-02',
        pertemuanKe: 2,
        materi: 'Materi Telat',
        durasiMenit: 100,
        dosenId,
      })
      .returning();
    const [bap3] = await db
      .insert(bap)
      .values({
        kelasKuliahId: kelasId,
        tanggal: '2025-09-04',
        pertemuanKe: 3,
        materi: 'Materi Sakit',
        durasiMenit: 100,
        dosenId,
      })
      .returning();
    const [bap4] = await db
      .insert(bap)
      .values({
        kelasKuliahId: kelasId,
        tanggal: '2025-09-05',
        pertemuanKe: 4,
        materi: 'Materi Izin',
        durasiMenit: 100,
        dosenId,
      })
      .returning();

    await db.insert(presensi).values([
      { bapId: bap2.id, mahasiswaId: mhsId, status: 'telat', durasiMangkir: 15 },
      { bapId: bap3.id, mahasiswaId: mhsId, status: 'sakit', durasiMangkir: 100 },
      { bapId: bap4.id, mahasiswaId: mhsId, status: 'izin', durasiMangkir: 100 },
    ]);

    // Tambah 3 BAP praktikum pada rombel dari beforeEach (total 4 sesi: 1 hadir + 1 telat + 1 sakit + 1 izin)
    const rombel = await db.query.rombelPraktikum.findFirst();
    expect(rombel).toBeDefined();
    const [bp2] = await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombel!.id,
        tanggal: '2025-09-06',
        sesiKe: 2,
        materi: 'Prak Telat',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();
    const [bp3] = await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombel!.id,
        tanggal: '2025-09-07',
        sesiKe: 3,
        materi: 'Prak Sakit',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();
    const [bp4] = await db
      .insert(bapPraktikum)
      .values({
        rombelPraktikumId: rombel!.id,
        tanggal: '2025-09-08',
        sesiKe: 4,
        materi: 'Prak Izin',
        durasiMenit: 100,
        instrukturId: dosenId,
      })
      .returning();

    await db.insert(presensiPraktikum).values([
      { bapPraktikumId: bp2.id, mahasiswaId: mhsId, status: 'telat', durasiMangkir: 10 },
      { bapPraktikumId: bp3.id, mahasiswaId: mhsId, status: 'sakit', durasiMangkir: 100 },
      { bapPraktikumId: bp4.id, mahasiswaId: mhsId, status: 'izin', durasiMangkir: 100 },
    ]);

    const res = await app.handle(
      new Request(`http://localhost/bkd/rekap?dosenId=${dosenId}&periodeId=${periodeId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        rekapPresensi: Array<{
          mahasiswa: Array<{
            hadir: number;
            sakit: number;
            izin: number;
            telat: number;
            totalKehadiran: number;
            persentaseHadir: number;
          }>;
        }>;
        rekapPresensiPraktikum: Array<{
          mahasiswa: Array<{
            hadir: number;
            sakit: number;
            izin: number;
            telat: number;
            totalKehadiran: number;
            persentaseHadir: number;
          }>;
        }>;
      };
    };

    expect(body.data.rekapPresensi[0].mahasiswa[0]).toMatchObject({
      hadir: 2,
      sakit: 1,
      izin: 1,
      telat: 0,
      totalKehadiran: 2,
      persentaseHadir: 50,
    });
    expect(body.data.rekapPresensiPraktikum[0].mahasiswa[0]).toMatchObject({
      hadir: 2,
      sakit: 1,
      izin: 1,
      telat: 0,
      totalKehadiran: 2,
      persentaseHadir: 50,
    });
  });
});
