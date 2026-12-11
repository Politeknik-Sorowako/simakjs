import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { kelasMahasiswa, mahasiswa, periodeAkademik, programStudi } from '../models/schema';
import { KelasMahasiswaService } from '../services/kelas-mahasiswa.service';
import { db } from '../utils/db';
import { clearDatabase } from './test-helper';

const PERIODE = '20261';
const PERIODE_BERIKUT = '20262';

async function seed() {
  const [prodi] = await db
    .insert(programStudi)
    .values({ kode: `KM${Date.now()}`, nama: 'Teknik Mesin', jenjang: 'D4' })
    .returning();
  await db.insert(periodeAkademik).values([
    { id: PERIODE, nama: 'Ganjil 2026/2027', aktif: true },
    { id: PERIODE_BERIKUT, nama: 'Genap 2026/2027', aktif: false },
  ]);
  const stamp = Date.now();
  const [mhsA] = await db
    .insert(mahasiswa)
    .values({
      nim: `KM${stamp}A`,
      nama: 'Mahasiswa A',
      email: `km${stamp}a@test.com`,
      programStudiId: prodi.id,
      angkatan: '2026',
      jenisKelamin: 'L' as const,
    })
    .returning();
  const [mhsB] = await db
    .insert(mahasiswa)
    .values({
      nim: `KM${stamp}B`,
      nama: 'Mahasiswa B',
      email: `km${stamp}b@test.com`,
      programStudiId: prodi.id,
      angkatan: '2026',
      jenisKelamin: 'L' as const,
    })
    .returning();
  return { prodi, mhsA, mhsB };
}

describe('KelasMahasiswaService', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('mengimpor definisi kelas dan melewati duplikat', async () => {
    const { prodi } = await seed();
    const result = await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [
      { tingkat: 1, huruf: 'A', spesialisasi: '' },
      { tingkat: 1, huruf: 'a', spesialisasi: '' },
      { tingkat: 1, huruf: 'A', spesialisasi: 'Pengelasan' },
      { tingkat: 9, huruf: 'A' },
    ]);

    expect(result.success).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors[0].pesan).toContain('1 sampai 8');

    const rows = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.periodeId, PERIODE));
    expect(rows).toHaveLength(2);
  });

  it('menolak anggota pada kelas XY ambigu tanpa spesialisasi', async () => {
    const { prodi, mhsA, mhsB } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [
      { tingkat: 1, huruf: 'A', spesialisasi: '' },
      { tingkat: 1, huruf: 'A', spesialisasi: 'Pengelasan' },
    ]);

    const tanpaSpesialisasi = await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [
      { nim: mhsA.nim, tingkat: 1, huruf: 'A' },
    ]);
    expect(tanpaSpesialisasi.failed).toBe(1);
    expect(tanpaSpesialisasi.errors[0].pesan).toContain('ambigu');

    const denganSpesialisasi = await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [
      { nim: mhsA.nim, tingkat: 1, huruf: 'A', spesialisasi: 'pengelasan' },
      { nim: mhsB.nim, tingkat: 1, huruf: 'A' },
    ]);
    // mhsB tetap ambigu, mhsA cocok case-insensitive.
    expect(denganSpesialisasi.success).toBe(1);
    expect(denganSpesialisasi.failed).toBe(1);

    const labelMap = await KelasMahasiswaService.getLabelMap(PERIODE, [mhsA.id, mhsB.id]);
    expect(labelMap.get(mhsA.id)).toBe('1A · Pengelasan');
    expect(labelMap.get(mhsB.id)).toBeUndefined();
  });

  it('menyalin kelas & anggota dengan offset tingkat', async () => {
    const { prodi, mhsA } = await seed();
    await KelasMahasiswaService.importDefinisi(PERIODE, prodi.id, [{ tingkat: 1, huruf: 'A', spesialisasi: '' }]);
    await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [{ nim: mhsA.nim, tingkat: 1, huruf: 'A' }]);

    const result = await KelasMahasiswaService.copyFromPeriode({
      sourcePeriodeId: PERIODE,
      targetPeriodeId: PERIODE_BERIKUT,
      programStudiId: prodi.id,
      tingkatOffset: 1,
      includeAnggota: true,
      mode: 'merge',
    });

    expect(result.kelasDibuat).toBe(1);
    expect(result.anggotaDibuat).toBe(1);

    const target = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.periodeId, PERIODE_BERIKUT));
    expect(target).toHaveLength(1);
    expect(target[0].tingkat).toBe(2);

    const labelMap = await KelasMahasiswaService.getLabelMap(PERIODE_BERIKUT, [mhsA.id]);
    expect(labelMap.get(mhsA.id)).toBe('2A');
  });

  it('menonaktifkan kelas yang masih punya anggota', async () => {
    const { prodi, mhsA } = await seed();
    const created = await KelasMahasiswaService.create({
      periodeId: PERIODE,
      programStudiId: prodi.id,
      tingkat: 1,
      huruf: 'A',
    });
    await KelasMahasiswaService.importAnggota(PERIODE, prodi.id, [{ nim: mhsA.nim, tingkat: 1, huruf: 'A' }]);

    const deleted = await KelasMahasiswaService.delete(created.id);
    expect(deleted.deactivated).toBe(true);

    const [row] = await db.select().from(kelasMahasiswa).where(eq(kelasMahasiswa.id, created.id));
    expect(row.isActive).toBe(false);
  });
});
