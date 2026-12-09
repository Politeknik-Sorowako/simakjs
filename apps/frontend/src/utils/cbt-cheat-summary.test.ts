import { describe, expect, it } from 'bun:test';
import { type CbtCheatLogLike, summarizeCheatLogs } from './cbt-cheat-summary';

const log = (
  eventType: string,
  createdAt: string,
  metadata: Record<string, unknown> | null = null,
): CbtCheatLogLike => ({ eventType, createdAt, metadata });

describe('cbt-cheat-summary', () => {
  it('menjumlahkan interval kembali mengerjakan dan menghitung pelanggaran', () => {
    const logs: CbtCheatLogLike[] = [
      log('WINDOW_BLUR', '2026-12-09T10:00:00.000Z'),
      log('RETURN_TO_EXAM', '2026-12-09T10:00:10.000Z', {
        awayStartedAt: '2026-12-09T10:00:00.000Z',
        durationMs: 10_000,
      }),
      log('TAB_SWITCH', '2026-12-09T10:01:00.000Z'),
      log('RETURN_TO_EXAM', '2026-12-09T10:01:20.000Z', {
        awayStartedAt: '2026-12-09T10:01:00.000Z',
        durationMs: 20_000,
      }),
    ];

    const summary = summarizeCheatLogs(logs);
    expect(summary.totalAwayMs).toBe(30_000);
    expect(summary.longestAwayMs).toBe(20_000);
    expect(summary.violationCount).toBe(2);
    expect(summary.returnCount).toBe(2);
  });

  it('menggabungkan interval terkunci dengan interval kembali agar tidak dihitung ganda', () => {
    const logs: CbtCheatLogLike[] = [
      // Kembali 10:00:00 setelah 60 dtk di luar (interval 09:59:00-10:00:00).
      log('RETURN_TO_EXAM', '2026-12-09T10:00:00.000Z', {
        awayStartedAt: '2026-12-09T09:59:00.000Z',
        durationMs: 60_000,
      }),
      // Terkunci 09:59:00 sampai dibuka 10:00:30 (interval 09:59:00-10:00:30).
      log('PROCTOR_UNLOCK', '2026-12-09T10:00:30.000Z', {
        lockedAt: '2026-12-09T09:59:00.000Z',
        lockedDurationMs: 90_000,
      }),
    ];

    const summary = summarizeCheatLogs(logs);
    expect(summary.totalAwayMs).toBe(90_000);
    expect(summary.longestAwayMs).toBe(90_000);
  });

  it('menghitung interval terkunci terpisah saat peserta menunggu pengawas', () => {
    const logs: CbtCheatLogLike[] = [
      log('WINDOW_BLUR', '2026-12-09T10:00:05.000Z'),
      log('PROCTOR_UNLOCK', '2026-12-09T10:02:30.000Z', {
        lockedAt: '2026-12-09T10:00:10.000Z',
        lockedDurationMs: 140_000,
      }),
      log('PROCTOR_UNLOCK', '2026-12-09T10:05:00.000Z', {
        lockedAt: '2026-12-09T10:03:00.000Z',
        lockedDurationMs: 120_000,
      }),
    ];

    const summary = summarizeCheatLogs(logs);
    expect(summary.totalAwayMs).toBe(260_000);
    expect(summary.longestAwayMs).toBe(140_000);
  });

  it('mengabaikan metadata durasi tidak valid dan log tanpa durasi', () => {
    const logs: CbtCheatLogLike[] = [
      log('RETURN_TO_EXAM', '2026-12-09T10:00:00.000Z', { durationMs: Number.NaN }),
      log('RETURN_TO_EXAM', '2026-12-09T10:01:00.000Z', { durationMs: -5 }),
      log('PROCTOR_UNLOCK', '2026-12-09T10:02:00.000Z', { lockedDurationMs: '120000' }),
      log('WINDOW_BLUR', '2026-12-09T10:03:00.000Z'),
    ];

    const summary = summarizeCheatLogs(logs);
    expect(summary.totalAwayMs).toBe(0);
    expect(summary.longestAwayMs).toBe(0);
    expect(summary.violationCount).toBe(1);
    expect(summary.returnCount).toBe(0);
  });

  it('memakai createdAt - durasi bila metadata waktu awal tidak ada', () => {
    const logs: CbtCheatLogLike[] = [
      log('RETURN_TO_EXAM', '2026-12-09T10:00:30.000Z', { durationMs: 30_000 }),
      log('PROCTOR_UNLOCK', '2026-12-09T10:02:00.000Z', { lockedDurationMs: 60_000 }),
    ];

    const summary = summarizeCheatLogs(logs);
    expect(summary.totalAwayMs).toBe(90_000);
  });

  it('menyertakan periode terkunci yang masih berjalan', () => {
    const lockedAt = Date.now() - 5_000;
    const summary = summarizeCheatLogs([], lockedAt);
    expect(summary.totalAwayMs).toBeGreaterThanOrEqual(5_000);
  });
});
