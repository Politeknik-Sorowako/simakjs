/**
 * Audit read-only: nilai/KRS yang berada pada periode akademik yang belum
 * dimulai. Dipakai untuk memutuskan koreksi data lama (pindah periode atau
 * impor ulang dengan periode eksplisit) sebelum menjalankan perubahan apa pun.
 *
 * Jalankan: bun run src/scripts/audit-nilai-periode-masa-depan.ts
 * Tidak menulis ke database.
 */
import { eq } from 'drizzle-orm';
import { kelasKuliah, krs, mahasiswa, mataKuliah, periodeAkademik, programStudi } from '../models/schema';
import { db } from '../utils/db';
import { getPeriodeStartDate, isPeriodeStarted } from '../utils/periode-akademik';

async function main() {
  const rows = await db
    .select({
      periodeId: periodeAkademik.id,
      periodeNama: periodeAkademik.nama,
      prodiKode: programStudi.kode,
      kodeMk: mataKuliah.kode,
      namaMk: mataKuliah.nama,
      nim: mahasiswa.nim,
      nilaiHuruf: krs.nilaiHuruf,
      nilaiAngka: krs.nilaiAngka,
      isApproved: krs.isApproved,
      isLocked: kelasKuliah.isLocked,
    })
    .from(krs)
    .innerJoin(kelasKuliah, eq(krs.kelasKuliahId, kelasKuliah.id))
    .innerJoin(periodeAkademik, eq(kelasKuliah.periodeId, periodeAkademik.id))
    .innerJoin(mataKuliah, eq(kelasKuliah.mataKuliahId, mataKuliah.id))
    .innerJoin(programStudi, eq(mataKuliah.programStudiId, programStudi.id))
    .innerJoin(mahasiswa, eq(krs.mahasiswaId, mahasiswa.id));

  const future = rows.filter((row) => !isPeriodeStarted(row.periodeId));
  if (future.length === 0) {
    console.log('Tidak ada nilai pada periode yang belum dimulai.');
    process.exit(0);
  }

  const byPeriode = new Map<string, typeof future>();
  for (const row of future) {
    const list = byPeriode.get(row.periodeId) ?? [];
    list.push(row);
    byPeriode.set(row.periodeId, list);
  }

  console.log(`Ditemukan ${future.length} baris KRS pada ${byPeriode.size} periode yang belum dimulai.\n`);
  for (const [periodeId, list] of [...byPeriode.entries()].sort()) {
    const start = getPeriodeStartDate(periodeId);
    console.log(
      `PERIODE ${periodeId} (${list[0].periodeNama}) — mulai ${start ? start.toISOString().slice(0, 10) : '?'} — ${list.length} baris`,
    );
    const byMk = new Map<
      string,
      { kodeMk: string; namaMk: string; prodiKode: string; jumlah: number; dinilai: number }
    >();
    for (const row of list) {
      const key = `${row.prodiKode}:${row.kodeMk}`;
      const entry = byMk.get(key) ?? {
        kodeMk: row.kodeMk,
        namaMk: row.namaMk,
        prodiKode: row.prodiKode,
        jumlah: 0,
        dinilai: 0,
      };
      entry.jumlah++;
      if (row.nilaiHuruf || row.nilaiAngka !== null) entry.dinilai++;
      byMk.set(key, entry);
    }
    for (const entry of [...byMk.values()].sort((a, b) => a.kodeMk.localeCompare(b.kodeMk))) {
      console.log(
        `  [${entry.prodiKode}] ${entry.kodeMk} ${entry.namaMk} — ${entry.jumlah} peserta, ${entry.dinilai} sudah bernilai`,
      );
    }
    console.log('');
  }

  console.log('Tindak lanjut: putuskan per kelompok apakah dipindah ke periode yang benar atau dihapus lalu');
  console.log('diimpor ulang dengan kolom periode eksplisit. Backup database sebelum eksekusi.');
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('Gagal menjalankan audit:', err instanceof Error ? err.message : err);
  process.exit(1);
});
