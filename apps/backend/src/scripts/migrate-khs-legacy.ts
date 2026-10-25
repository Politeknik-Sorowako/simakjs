import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { CsvImportService, type ImportResult } from '../services/csv-import.service';

interface CliArgs {
  file?: string;
  periodeId?: string;
  namaKelas: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { namaKelas: 'LEGACY' };
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const [key, ...rest] = raw.slice(2).split('=');
    const value = rest.join('=');
    switch (key) {
      case 'file':
      case 'nilai':
      case 'csv':
        args.file = value;
        break;
      case 'periodeId':
      case 'periode':
        args.periodeId = value;
        break;
      case 'namaKelas':
      case 'kelas':
        args.namaKelas = value || 'LEGACY';
        break;
      default:
        break;
    }
  }
  return args;
}

async function report(filePath: string, result: ImportResult): Promise<void> {
  console.log(`\n========================================`);
  console.log(`[HASIL MIGRASI KHS LEGACY] ${basename(filePath)}`);
  console.log(`========================================`);
  console.log(`✓ Berhasil diimpor : ${result.successCount} data`);
  console.log(`- Dilewati         : ${result.skippedCount} data`);
  console.log(`✗ Error            : ${result.errors.length} baris`);

  if (result.errors.length > 0) {
    console.log(`\nRincian Error (maks. 50 baris pertama):`);
    for (const err of result.errors.slice(0, 50)) {
      console.warn(`  • Baris ${err.line}: ${err.error}`);
    }
    if (result.errors.length > 50) {
      console.warn(`  ... dan ${result.errors.length - 50} error lainnya.`);
    }
  }

  const outPath = `${filePath.replace(/\.[^.]+$/, '')}.result.json`;
  await writeFile(outPath, JSON.stringify(result, null, 2), 'utf8');
  console.log(`\nLaporan lengkap tersimpan di: ${outPath}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (!args.file) {
    console.error(
      'Penggunaan: bun run src/scripts/migrate-khs-legacy.ts --file=<DAFTARNILAI.csv> [--periodeId=20241] [--namaKelas=LEGACY]\n' +
        'Catatan: Jika --periodeId dihilangkan, sistem akan otomatis menentukan periode per baris berdasarkan tahun angkatan mahasiswa dan semester mata kuliah.',
    );
    process.exit(1);
  }

  console.log(`Memulai migrasi nilai KHS dari berkas: ${args.file}`);
  if (args.periodeId) {
    console.log(`Mode Periode: Spesifik (${args.periodeId})`);
  } else {
    console.log(`Mode Periode: Auto-Resolusi (Angkatan Mahasiswa + Semester MK)`);
  }
  console.log(`Nama Kelas  : ${args.namaKelas}`);

  const rawText = await readFile(resolve(args.file), 'utf8');
  const result = await CsvImportService.importNilaiLegacy(rawText, args.periodeId, {
    namaKelas: args.namaKelas,
  });

  await report(args.file, result);

  console.log('\nProses migrasi selesai.');
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error('Terjadi kegagalan saat migrasi:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
