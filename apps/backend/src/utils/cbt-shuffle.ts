export interface GroupShuffleItem {
  questionId: number;
  passageId?: number | null;
  topicId?: number | null;
  urutan?: number | null;
}

/**
 * Menyusun urutan butir soal berbasis grup wacana (`passageId`) atau topik/kelompok (`topicId`):
 * - Soal dengan grup yang sama (prioritas wacana, lalu topik/kelompok) dikonsolidasikan di posisi
 *   kemunculan pertama agar butir soal dalam satu grup tidak terpecah oleh soal lain.
 * - Soal tanpa wacana maupun topik diperlakukan sebagai grup tunggal pada posisinya.
 * - Urutan antar-grup tetap sesuai susunan paket soal.
 * - Jika `shuffle === true`, hanya butir soal di dalam masing-masing grup yang diacak
 *   menggunakan Fisher-Yates (tidak pernah melintas ke grup lain).
 */
export function buildGroupedQuestionOrder(
  items: GroupShuffleItem[],
  shuffle: boolean,
  rng: () => number = Math.random,
): number[] {
  type Bucket = { groupKey: string | null; questionIds: number[] };
  const buckets: Bucket[] = [];
  const groupBucketMap = new Map<string, Bucket>();

  for (const item of items) {
    const groupKey =
      item.passageId != null ? `passage:${item.passageId}` : item.topicId != null ? `topic:${item.topicId}` : null;

    if (groupKey !== null) {
      let existing = groupBucketMap.get(groupKey);
      if (!existing) {
        existing = { groupKey, questionIds: [] };
        groupBucketMap.set(groupKey, existing);
        buckets.push(existing);
      }
      existing.questionIds.push(item.questionId);
    } else {
      buckets.push({ groupKey: null, questionIds: [item.questionId] });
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
