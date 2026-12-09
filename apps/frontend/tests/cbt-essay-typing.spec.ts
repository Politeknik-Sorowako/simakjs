import { expect, test } from '@playwright/test';

/**
 * Regresi editor jawaban esai (rich markdown) CBT.
 *
 * Dulu `CbtEssayEditor` menyinkronkan `props.value` ke signal `content` melalui
 * `createEffect`, sementara setiap ketukan memanggil `onContentChange` yang
 * mengubah `props.value`. Rantai sirkular itu me-reset textarea di tengah
 * pengetikan sehingga karakter acak ("oienksrwk") dan jawaban yang sudah
 * dikosongkan bisa terisi kembali dari draf lokal basi.
 *
 * Spec ini memalsukan endpoint portal CBT sehingga cukup dev server frontend.
 */

test.setTimeout(90_000);

const SESSION_DATA = {
  sessionToken: 'cbt_sess_essay',
  participant: {
    id: 1,
    nomorPeserta: 'PW-ESSAY',
    namaLengkap: 'Peserta Esai',
    participantType: 'MAHASISWA',
    extraTimeMinutes: 0,
  },
  schedule: {
    id: 1,
    namaSesi: 'Sesi Esai Playwright',
    ruangan: 'LAB-1',
    waktuMulai: '2026-12-07T08:00:00.000Z',
    waktuSelesai: '2026-12-07T12:00:00.000Z',
  },
  exam: {
    id: 1,
    judul: 'Ujian Esai',
    deskripsi: null,
    durasiMenit: 120,
    totalWaktuMenit: 120,
    requireFullscreen: false,
    navigationMode: 'FREE',
    passingGrade: 60,
  },
  proctorSettings: {
    allowedBrowsers: ['CHROME', 'SAFARI'],
    blockMobile: false,
    maxCheatViolations: 5,
    requireFullscreen: false,
    disableRightClick: false,
    preventAppSwitch: false,
    preventScreenCapture: false,
    requireCamera: false,
  },
};

const ESSAY_QUESTION = (id: number, urutan: number, pertanyaan: string) => ({
  id,
  urutan,
  tipeSoal: 'ESSAY',
  pertanyaanMarkdown: pertanyaan,
  mediaUrl: null,
  bobot: 10,
  opsi: [],
});

const START_RESPONSE = {
  attemptId: 1,
  questions: [ESSAY_QUESTION(11, 1, 'Jelaskan asal institusi Anda.'), ESSAY_QUESTION(12, 2, 'Tuliskan ringkasan.')],
  remainingSeconds: 7200,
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
        remainingSeconds: 7100,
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
  await page.route('**/cbt/portal/session/answer', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) }),
  );
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((session) => {
    sessionStorage.setItem('cbt_session_data', JSON.stringify(session));
    localStorage.setItem('simak_pwa_install_dismissed', String(Date.now()));
  }, SESSION_DATA);
  await mockPortalApi(page);
  await page.goto('/cbt/exam');
  await expect(page.getByText('Kesiapan Perangkat', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /Mulai Pengerjaan Ujian Sekarang/i }).click();
  await expect(page.getByText('Soal No. 1')).toBeVisible({ timeout: 20_000 });
});

test('mengetik cepat pada jawaban esai tidak mengacak karakter', async ({ page }) => {
  const editor = page.locator('textarea').first();
  await editor.click();
  await page.keyboard.type('politeknik sorowako', { delay: 10 });

  await expect(editor).toHaveValue('politeknik sorowako');
});

test('jawaban esai yang dikosongkan tetap kosong setelah pindah soal', async ({ page }) => {
  const editor = page.locator('textarea').first();
  await editor.click();
  await page.keyboard.type('jawaban sementara', { delay: 10 });
  await expect(editor).toHaveValue('jawaban sementara');

  // Kosongkan jawaban (select all + hapus).
  await editor.press('ControlOrMeta+a');
  await editor.press('Backspace');
  await expect(editor).toHaveValue('');

  // Pindah soal lalu kembali: draf lokal tidak boleh menghidupkan kembali teks lama.
  await page.getByRole('button', { name: /Selanjutnya/i }).click();
  await expect(page.getByText('Soal No. 2')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Sebelumnya/i }).click();
  await expect(page.getByText('Soal No. 1')).toBeVisible({ timeout: 10_000 });

  await expect(page.locator('textarea').first()).toHaveValue('');
});
