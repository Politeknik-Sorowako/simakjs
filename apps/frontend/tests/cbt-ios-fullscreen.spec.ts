import { expect, test } from '@playwright/test';

/**
 * Regresi kompatibilitas fullscreen iPhone/WKWebView.
 *
 * Perangkat iPhone (Safari 18/26, Chrome iOS) tidak menyediakan
 * `Element.requestFullscreen()` untuk elemen umum. Aplikasi tidak boleh
 * menganggap kondisi itu sebagai pelanggaran atau menampilkan instruksi
 * yang mustahil dipenuhi ("nonaktifkan mode situs desktop").
 *
 * Pengujian memakai emulasi iPhone (viewport + UA + touch) dan memalsukan
 * endpoint portal CBT sehingga tidak membutuhkan seed database.
 */

test.setTimeout(90_000);

test.use({
  // Emulasi iPhone pada Chromium (WebKit tidak tersedia di lingkungan ini).
  // Yang diuji adalah logika kapabilitas klien, bukan rendering WebKit.
  browserName: 'chromium',
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  // Artefak Playwright ditulis ke test-results/ di dalam proyek frontend dan
  // memicu reload HMR Vite saat pengujian berjalan. Matikan untuk spec ini.
  trace: 'off',
  video: 'off',
  screenshot: 'off',
  // Service worker `autoUpdate` juga dapat memuat ulang halaman di tengah ujian.
  serviceWorkers: 'block',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
});

// Pemanasan dev server: Vite melakukan "new dependencies optimized" + full reload
// pada navigasi pertama. Tanpa pemanasan ini, reload dapat terjadi di tengah
// pengujian dan menghancurkan execution context.
test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.waitForTimeout(1500);
});

const SESSION_DATA = {  sessionToken: 'cbt_sess_playwright',
  participant: {
    id: 1,
    nomorPeserta: 'PW-001',
    namaLengkap: 'Peserta Playwright',
    participantType: 'MAHASISWA',
    extraTimeMinutes: 0,
  },
  schedule: {
    id: 1,
    namaSesi: 'Sesi Playwright',
    ruangan: 'LAB-1',
    waktuMulai: '2026-12-07T08:00:00.000Z',
    waktuSelesai: '2026-12-07T10:00:00.000Z',
  },
  exam: {
    id: 1,
    judul: 'Ujian Kompatibilitas Perangkat',
    deskripsi: null,
    durasiMenit: 60,
    totalWaktuMenit: 60,
    requireFullscreen: true,
    navigationMode: 'FREE',
    passingGrade: 60,
  },
  proctorSettings: {
    allowedBrowsers: ['CHROME', 'SAFARI'],
    blockMobile: false,
    maxCheatViolations: 5,
    requireFullscreen: true,
    disableRightClick: true,
    preventAppSwitch: true,
    preventScreenCapture: true,
    requireCamera: false,
  },
};

const START_RESPONSE = {
  attemptId: 1,
  questions: [
    {
      id: 11,
      urutan: 1,
      tipeSoal: 'SINGLE_CHOICE',
      pertanyaanMarkdown: 'Pilih jawaban yang benar.',
      mediaUrl: null,
      bobot: 1,
      opsi: [{ id: 101, label: 'A', teksMarkdown: 'Jawaban A', mediaUrl: null }],
    },
  ],
  remainingSeconds: 600,
  cheatViolationCount: 0,
  proctorSettings: SESSION_DATA.proctorSettings,
};

async function mockPortalApi(page: import('@playwright/test').Page) {
  await page.route('**/cbt/portal/session/start', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(START_RESPONSE) }),
  );
  await page.route('**/cbt/portal/session/heartbeat', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        remainingSeconds: 590,
        violationCount: 0,
        maxCheatViolations: 5,
        isLocked: false,
        syncedEventIds: [],
      }),
    }),
  );
  await page.route('**/cbt/portal/session/answers', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) }),
  );
}

async function startExam(page: import('@playwright/test').Page) {
  await page.goto('/cbt/exam');
  await expect(page.getByText('Kesiapan Perangkat', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Mulai Pengerjaan Ujian Sekarang/i }).click();
  await expect(page.getByText('Soal No. 1')).toBeVisible({ timeout: 20_000 });
}

function pendingEventTypes(page: import('@playwright/test').Page) {
  return page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem('cbt_pending_violations_1') || '[]') as Array<{ eventType: string }>).map(
        (event) => event.eventType,
      ),
  );
}

test('iPhone tanpa Fullscreen API: tidak ada pelanggaran, panduan tampil, bukan instruksi mode desktop', async ({
  page,
}) => {
  await page.addInitScript((session) => {
    sessionStorage.setItem('cbt_session_data', JSON.stringify(session));
    // Sembunyikan banner instalasi PWA agar tidak menutupi tombol "Mulai".
    localStorage.setItem('simak_pwa_install_dismissed', String(Date.now()));
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined });
    Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { configurable: true, value: undefined });
  }, SESSION_DATA);
  await mockPortalApi(page);

  // Pra-ujian: kartu kesiapan tampil dengan panduan, tanpa instruksi mode desktop.
  await page.goto('/cbt/exam');
  await expect(page.getByText('Kesiapan Perangkat', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Belum diperiksa', { exact: true })).toBeVisible();
  await page.getByText('Cara mengaktifkan pengawasan setara (iPhone/iPad)').click();
  await expect(page.getByText(/A\. Guided Access/i)).toBeVisible();
  await expect(page.getByText(/Tambah ke Layar Utama/i).first()).toBeVisible();
  await expect(page.getByText(/Mode Situs Desktop terdeteksi/i)).toHaveCount(0);
  await expect(page.getByText(/Mode layar penuh akan diaktifkan otomatis/i)).toBeVisible();
  await expect(page.getByText(/Ujian dijalankan dalam mode layar penuh/i)).toHaveCount(0);

  await page.getByRole('button', { name: /Mulai Pengerjaan Ujian Sekarang/i }).click();
  await expect(page.getByText('Soal No. 1')).toBeVisible({ timeout: 20_000 });

  // Banner di dalam ujian menjelaskan kondisi iPhone, bukan meminta hal mustahil.
  await expect(page.getByText(/iPhone\/iPad tidak menyediakan layar penuh/i)).toBeVisible();
  await expect(page.getByText('Layar penuh tidak tersedia di perangkat ini', { exact: true })).toBeVisible();
  await expect(page.getByText(/Mode layar penuh terlepas/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Ketuk untuk Layar Penuh/i })).toHaveCount(0);

  // Seluruh simulasi dijalankan dalam satu evaluasi agar tahan terhadap reload
  // dev server: blur tanpa hidden = observasi, hidden = satu TAB_SWITCH.
  const result = await page.evaluate(async () => {
    const readTypes = () =>
      (JSON.parse(localStorage.getItem('cbt_pending_violations_1') || '[]') as Array<{ eventType: string }>).map(
        (event) => event.eventType,
      );
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const baseline = readTypes();
    window.dispatchEvent(new Event('blur'));
    await sleep(250);
    const afterVisibleBlur = readTypes();

    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    await sleep(250);
    const afterHidden = readTypes();

    window.dispatchEvent(new Event('blur'));
    await sleep(250);
    const afterHiddenBlur = readTypes();

    return { baseline, afterVisibleBlur, afterHidden, afterHiddenBlur };
  });

  // Control Center / notifikasi / keyboard: blur saat halaman terlihat bukan pelanggaran.
  expect(result.afterVisibleBlur).toHaveLength(result.baseline.length);
  // Pindah aplikasi: satu TAB_SWITCH, tanpa WINDOW_BLUR ganda.
  expect(result.afterHidden.filter((type) => type === 'TAB_SWITCH')).toHaveLength(
    result.baseline.filter((type) => type === 'TAB_SWITCH').length + 1,
  );
  expect(result.afterHidden.filter((type) => type === 'WINDOW_BLUR')).toHaveLength(0);
  expect(result.afterHiddenBlur).toEqual(result.afterHidden);

  // Watchdog (3 detik) tidak boleh mencatat EXIT_FULLSCREEN pada perangkat tanpa kapabilitas.
  await page.waitForTimeout(6500);
  expect((await pendingEventTypes(page)).filter((type) => type === 'EXIT_FULLSCREEN')).toHaveLength(0);
});

test('Perangkat yang menolak requestFullscreen (WKWebView) tetap boleh ujian tanpa auto-lock', async ({ page }) => {
  await page.addInitScript((session) => {
    sessionStorage.setItem('cbt_session_data', JSON.stringify(session));
    localStorage.setItem('simak_pwa_install_dismissed', String(Date.now()));
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      configurable: true,
      value: () => Promise.reject(new Error('NotAllowedError')),
    });
  }, SESSION_DATA);
  await mockPortalApi(page);
  await startExam(page);

  // Kapabilitas 'rejected' dijelaskan apa adanya, tanpa menyalahkan peserta.
  await expect(page.getByText(/Browser ini menolak mode layar penuh/i)).toBeVisible();
  await expect(page.getByText('Layar penuh ditolak browser', { exact: true })).toBeVisible();
  await expect(page.getByText(/Mode layar penuh terlepas/i)).toHaveCount(0);

  await page.waitForTimeout(6500);
  expect((await pendingEventTypes(page)).filter((type) => type === 'EXIT_FULLSCREEN')).toHaveLength(0);
});

test('Pindah aplikasi yang ikut menutup fullscreen hanya dihitung satu pelanggaran', async ({ page }) => {
  await page.addInitScript((session) => {
    sessionStorage.setItem('cbt_session_data', JSON.stringify(session));
    localStorage.setItem('simak_pwa_install_dismissed', String(Date.now()));

    // Simulasi perangkat yang mendukung Fullscreen API (mis. Android/desktop).
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => true });
    Element.prototype.requestFullscreen = function requestFullscreen() {
      fullscreenElement = this;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };

    (window as unknown as { __cbtExitFullscreen: () => void }).__cbtExitFullscreen = () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    (window as unknown as { __cbtHidePage: () => void }).__cbtHidePage = () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
  }, SESSION_DATA);
  await mockPortalApi(page);
  await startExam(page);

  // Lewati grace 10 detik setelah masuk fullscreen agar exit benar-benar dinilai.
  await page.waitForTimeout(10500);

  await page.evaluate(() => {
    const appWindow = window as unknown as { __cbtHidePage: () => void; __cbtExitFullscreen: () => void };
    appWindow.__cbtHidePage();
    appWindow.__cbtExitFullscreen();
  });
  await page.waitForTimeout(500);

  const types = await pendingEventTypes(page);
  expect(types.filter((type) => type === 'TAB_SWITCH')).toHaveLength(1);
  expect(types.filter((type) => type === 'EXIT_FULLSCREEN')).toHaveLength(0);
  // Peserta tetap diberi tombol pemulihan tanpa penalti kedua.
  await expect(page.getByRole('button', { name: /Ketuk untuk Layar Penuh/i })).toBeVisible();
});
