const enumResult = Bun.spawnSync(['bun', 'run', 'src/scripts/ensure-enums.ts'], {
  env: { ...process.env },
  stdio: ['inherit', 'inherit', 'inherit'],
});

if (enumResult.exitCode !== 0) {
  console.error('[PRE-TEST] ensure-enums failed.');
  process.exit(enumResult.exitCode);
}

// Sinkronkan skema test dari schema.ts + cbt-schema.ts. Tanpa langkah ini,
// migrasi baru (mis. kolom snapshot CBT) tidak tersedia di database test.
// Push tanpa --force akan gagal (bukan menghapus data) bila terdeteksi drift.
const pushResult = Bun.spawnSync(['bun', 'x', 'drizzle-kit', 'push'], {
  env: { ...process.env },
  stdio: ['inherit', 'inherit', 'inherit'],
});

if (pushResult.exitCode !== 0) {
  console.error('[PRE-TEST] drizzle-kit push failed.');
  process.exit(pushResult.exitCode);
}

console.log('[PRE-TEST] Schema synced (schema.ts + cbt-schema.ts).');
process.exit(0);
