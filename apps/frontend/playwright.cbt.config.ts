import { defineConfig, devices } from '@playwright/test';

/**
 * Konfigurasi E2E ringan khusus regresi kompatibilitas CBT di perangkat mobile.
 *
 * Berbeda dari `playwright.config.ts` (yang menyalakan backend + database untuk
 * suite penuh), spec ini memalsukan seluruh endpoint portal CBT sehingga cukup
 * menjalankan dev server frontend. Cocok dipakai sebagai job CI cepat.
 *
 * Jalankan: `bunx playwright test --config=playwright.cbt.config.ts`
 */
export default defineConfig({
  testDir: './tests',
  testMatch: /cbt-(ios-fullscreen|essay-typing)\.spec\.ts/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'line',
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'bun run dev',
      // HMR dimatikan: klien Vite akan reload halaman saat port HMR default
      // (8080) dipakai layanan lain, dan itu merusak pengujian.
      env: { VITE_DISABLE_HMR: '1' },
      url: 'http://localhost:3001',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
