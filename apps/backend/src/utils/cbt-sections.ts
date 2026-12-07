import { type GroupShuffleItem, shuffleArray } from './cbt-shuffle';

export type CbtSectionGroupType = 'PASSAGE' | 'TOPIC' | 'STANDALONE';

export interface ResolvedSectionKey {
  key: string;
  groupType: CbtSectionGroupType;
}

export interface ExamSectionOrderItem {
  sectionKey: string;
  urutan: number;
}

export interface SectionedQuestionGroup {
  sectionKey: string;
  groupType: CbtSectionGroupType;
  urutan: number;
  questionIds: number[];
}

export interface SectionedQuestionOrder {
  questionOrder: number[];
  groups: SectionedQuestionGroup[];
}

/**
 * Menentukan kunci kelompok soal dengan prioritas yang sama seperti urutan CBT:
 * wacana -> topik -> soal mandiri.
 */
export function resolveSectionKey(item: { passageId?: number | null; topicId?: number | null }): ResolvedSectionKey {
  if (item.passageId != null) {
    return { key: `passage:${item.passageId}`, groupType: 'PASSAGE' };
  }
  if (item.topicId != null) {
    return { key: `topic:${item.topicId}`, groupType: 'TOPIC' };
  }
  return { key: 'standalone', groupType: 'STANDALONE' };
}

/**
 * Menyusun urutan soal berbasis section (kelompok) untuk paket yang mengaktifkan
 * timer kelompok. Semua soal mandiri dikonsolidasikan menjadi satu kelompok.
 *
 * - Urutan kelompok mengikuti konfigurasi `urutan`; kelompok yang belum
 *   terkonfigurasi ditempatkan di akhir berdasarkan kemunculan pertama.
 * - Urutan soal di dalam kelompok dipertahankan, atau diacak jika `shuffle`.
 * - `pinnedQuestionIds` tetap berada pada slot asalnya di dalam kelompoknya.
 */
export function buildSectionedQuestionOrder(
  items: GroupShuffleItem[],
  configs: ExamSectionOrderItem[],
  shuffle: boolean,
  pinnedQuestionIds?: ReadonlySet<number> | null,
): SectionedQuestionOrder {
  const groupMap = new Map<string, SectionedQuestionGroup>();
  const firstSeen: string[] = [];

  for (const item of items) {
    const resolved = resolveSectionKey(item);
    let group = groupMap.get(resolved.key);
    if (!group) {
      group = {
        sectionKey: resolved.key,
        groupType: resolved.groupType,
        urutan: 0,
        questionIds: [],
      };
      groupMap.set(resolved.key, group);
      firstSeen.push(resolved.key);
    }
    group.questionIds.push(item.questionId);
  }

  const configByKey = new Map(configs.map((config) => [config.sectionKey, config]));
  const configuredKeys = [...configs]
    .sort((a, b) => a.urutan - b.urutan)
    .map((config) => config.sectionKey)
    .filter((key) => groupMap.has(key));
  const unconfiguredKeys = firstSeen.filter((key) => !configByKey.has(key));
  const orderedKeys = [...configuredKeys, ...unconfiguredKeys];

  const shuffleWithPinned = (baseIds: number[]): number[] => {
    if (baseIds.length <= 1) return [...baseIds];
    if (!pinnedQuestionIds || pinnedQuestionIds.size === 0) return shuffleArray(baseIds);

    const unpinned = baseIds.filter((id) => !pinnedQuestionIds.has(id));
    const shuffledUnpinned = shuffleArray(unpinned);
    let unpinnedIdx = 0;
    return baseIds.map((id) => (pinnedQuestionIds.has(id) ? id : shuffledUnpinned[unpinnedIdx++]));
  };

  const groups: SectionedQuestionGroup[] = [];
  const questionOrder: number[] = [];

  orderedKeys.forEach((key, index) => {
    const group = groupMap.get(key);
    if (!group) return;
    const orderedIds = shuffle ? shuffleWithPinned(group.questionIds) : [...group.questionIds];
    const nextGroup: SectionedQuestionGroup = {
      ...group,
      urutan: index + 1,
      questionIds: orderedIds,
    };
    groups.push(nextGroup);
    questionOrder.push(...orderedIds);
  });

  return { questionOrder, groups };
}

/**
 * Menghitung jendela waktu satu section. Section tanpa durasi memakai batas
 * total attempt. Durasi section tidak pernah melebihi batas total ujian.
 */
export function computeSectionWindow(
  startedAt: Date,
  durasiMenit: number | null | undefined,
  attemptExpiresAt: Date,
): { startedAt: Date; expiresAt: Date } {
  const normalizedDuration = Number(durasiMenit);
  if (Number.isFinite(normalizedDuration) && normalizedDuration > 0) {
    return {
      startedAt,
      expiresAt: new Date(Math.min(startedAt.getTime() + normalizedDuration * 60_000, attemptExpiresAt.getTime())),
    };
  }
  return { startedAt, expiresAt: attemptExpiresAt };
}

/**
 * Menormalkan durasi section: 0 / negatif / bukan angka -> tanpa batas (null).
 */
export function normalizeSectionDuration(value: unknown): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(Math.round(parsed), 600);
}
