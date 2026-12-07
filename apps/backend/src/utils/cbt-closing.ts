/**
 * Grace period saat sesi CBT ditutup. Peserta diberi waktu singkat untuk
 * mengirim jawaban terakhir sebelum server memfinalisasi seluruh attempt.
 */
export function getCbtClosingGraceMs(): number {
  const configured = Number(process.env.CBT_CLOSING_GRACE_MS);
  if (Number.isFinite(configured) && configured >= 3000) {
    return Math.min(configured, 60_000);
  }
  return 10_000;
}

export function isCbtClosingGraceActive(
  schedule: { closingAt: Date | null; finalizedAt: Date | null },
  now: Date = new Date(),
): boolean {
  if (!schedule.closingAt || schedule.finalizedAt) return false;
  return now.getTime() < schedule.closingAt.getTime() + getCbtClosingGraceMs();
}

export function getCbtClosingGraceEndsAt(schedule: { closingAt: Date | null }): Date | null {
  if (!schedule.closingAt) return null;
  return new Date(schedule.closingAt.getTime() + getCbtClosingGraceMs());
}
