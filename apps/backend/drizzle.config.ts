import { defineConfig } from 'drizzle-kit'

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL environment variable is required');
}

export default defineConfig({
  // Sertakan skema CBT agar `push`/`generate` tidak menganggap tabel CBT
  // sebagai tabel yatim (sebelumnya push mencoba menghapus seluruh tabel CBT).
  schema: ['./src/models/schema.ts', './src/models/cbt-schema.ts'],
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
