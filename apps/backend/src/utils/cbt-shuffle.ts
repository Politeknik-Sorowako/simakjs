export interface GroupShuffleItem {
  questionId: number;
  passageId: number | null;
  urutan?: number | null;
}

/**
 * Menyusun urutan butir soal berbasis grup wacana (`passageId`):
 * - Soal dengan `passageId` yang sama dikonsolidasikan di posisi kemunculan pertama
 *   agar butir soal dalam satu wacana tidak pernah terpecah oleh soal lain.
 * - Soal tanpa wacana (`passageId === null`) diperlakukan sebagai grup tunggal pada posisinya.
 * - Urutan antar-grup tetap sesuai susunan paket soal.
 * - Jika `shuffle === true`, hanya butir soal di dalam masing-masing grup wacana yang diacak
 *   menggunakan Fisher-Yates (tidak pernah melintas ke grup lain).
 */
export function buildGroupedQuestionOrder(
  items: GroupShuffleItem[],
  shuffle: boolean,
  rng: () => number = Math.random,
): number[] {
  type Bucket = { passageId: number | null; questionIds: number[] };
  const buckets: Bucket[] = [];
  const passageBucketMap = new Map<number, Bucket>();

  for (const item of items) {
    const pid = item.passageId ?? null;
    if (pid !== null) {
      let existing = passageBucketMap.get(pid);
      if (!existing) {
        existing = { passageId: pid, questionIds: [] };
        passageBucketMap.set(pid, existing);
        buckets.push(existing);
      }
      existing.questionIds.push(item.questionId);
    } else {
      buckets.push({ passageId: null, questionIds: [item.questionId] });
    }
  }

  const result: number[] = [];
  for (const bucket of buckets) {
    const ids = [...bucket.questionIds];
    if (shuffle && ids.length > 1) {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = ids[i];
        ids[i] = ids[j];
        ids[j] = tmp;
      }
    }
    result.push(...ids);
  }
  return result;
}
