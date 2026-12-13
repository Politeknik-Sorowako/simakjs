import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Konfigurasi shell kiosk CBT.
 *
 * Fase 1 memakai `server.url` (konten remote) agar login cookie/SSO/2FA/PIN
 * berjalan first-party dan UI selalu sinkron dengan web. Bila spike membuktikan
 * plugin native tidak dapat dipanggil dari konten remote, ganti ke asset
 * bundled (`webDir`) + `CapacitorHttp`.
 */
const serverBaseUrl = (process.env.CBT_KIOSK_SERVER_URL || 'https://simak.politekniksorowako.ac.id').replace(
  /\/+$/,
  '',
);

const config: CapacitorConfig = {
  appId: 'id.ac.politekniksorowako.cbtkiosk',
  appName: 'SIMAK CBT Kiosk',
  webDir: 'dist',
  server: {
    url: `${serverBaseUrl}/cbt?kiosk=1`,
    cleartext: false,
    allowNavigation: [
      'simak.politekniksorowako.ac.id',
      '*.politekniksorowako.ac.id',
      'accounts.google.com',
      '*.google.com',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: false,
  },
  ios: {
    contentInset: 'always',
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
