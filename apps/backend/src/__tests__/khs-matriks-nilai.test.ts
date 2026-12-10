import { beforeEach, describe, expect, it } from 'bun:test';
import { kelasKuliah, krs, mahasiswa, mataKuliah, periodeAkademik, programStudi } from '../models/schema';
import { HURUF_MUTU, KhsService } from '../services/khs.service';
import { db } from '../utils/db';
import { clearDatabase } from './test-helper';

let prodiId: number;
let kelasId: number;

async function seedMahasiswa(nim: string) {
  const [mhs] = await db
    .insert(mahasiswa)
    .values({
      nim,
      nama: `Mahasiswa ${nim}`,
      email: `${nim}@test.com`,
      angkatan: '2026',
      programStudiId: prodiId,
      status: 'aktif',
      namaIbuKandung: 'Ibu',
      nik: `nik${nim}`,
      jenisKelamin: 'L',
      tanggalLahir: '2003-01-01',
    })
    .returning();
  return mhs;
}

async function seedNilaiHuruf(nim: string, huruf: string | null) {
  const mhs = await seedMahasiswa(nim);
  await db.insert(krs).values({
    mahasiswaId: mhs.id,
    kelasKuliahId: kelasId,
    nilaiHuruf: huruf,
    nilaiIndeks: huruf === null ? null : '3.00',
    isApproved: true,
  });
}

describe('KhsService.getMatriksNilaiMataKuliah (sebaran huruf)', () => {
  beforeEach(async () => {
    await clearDatabase();
    await db.insert(periodeAkademik).values({ id: '20261', nama: 'Ganjil 2026/2027', aktif: true });
    const [prodi] = await db
      .insert(programStudi)
      .values({ kode: 'TRPF', nama: 'Teknologi Rekayasa Pengelasan dan Fabrikasi', jenjang: 'D4' })
      .returning();
    prodiId = prodi.id;

    const [mk] = await db
      .insert(mataKuliah)
      .values({ kode: '101PF1T', nama: 'BHI 1', sksTotal: 3, programStudiId: prodiId })
      .returning();
    const [kelas] = await db
      .insert(kelasKuliah)
      .values({ mataKuliahId: mk.id, periodeId: '20261', namaKelas: '1D', isLocked: true })
      .returning();
    kelasId = kelas.id;
  });

  it('mengembalikan gradeCounts lengkap, null, dan huruf di luar daftar', async () => {
    let urut = 1;
    for (const huruf of HURUF_MUTU) {
      await seedNilaiHuruf(`22602${String(urut++).padStart(3, '0')}`, huruf);
    }
    // Tambahan: satu nilai kosong dan satu huruf tidak dikenal.
    await seedNilaiHuruf('22602901', null);
    await seedNilaiHuruf('22602902', 'Z');

    const result = await KhsService.getMatriksNilaiMataKuliah({ periodeId: '20261', prodiId });

    expect(Array.isArray(result)).toBe(true);
    const data = result as Array<{
      gradeCounts: Record<string, number>;
      gradeNull: number;
      gradeLainnya: number;
      totalPeserta: number;
      persenLulus: number;
    }>;
    expect(data).toHaveLength(1);

    const row = data[0];
    expect(row.totalPeserta).toBe(HURUF_MUTU.length + 2);
    for (const huruf of HURUF_MUTU) {
      expect(row.gradeCounts[huruf]).toBe(1);
    }
    expect(row.gradeNull).toBe(1);
    expect(row.gradeLainnya).toBe(1);
    // E + kosong + huruf tak dikenal tidak dihitung lulus.
    const lulus = HURUF_MUTU.length - 1;
    expect(row.persenLulus).toBe(Math.round((lulus / row.totalPeserta) * 100));
  });

  it('mendukung paginasi dan tetap mengirim gradeCounts', async () => {
    await seedNilaiHuruf('22602903', 'A');

    const result = await KhsService.getMatriksNilaiMataKuliah({ periodeId: '20261', prodiId, page: 1, limit: 1 });

    expect(Array.isArray(result)).toBe(false);
    const paginated = result as {
      data: Array<{ gradeCounts: Record<string, number> }>;
      pagination: { total: number; totalPages: number };
    };
    expect(paginated.pagination.total).toBe(1);
    expect(paginated.data[0].gradeCounts.A).toBe(1);
  });
});
