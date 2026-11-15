export type PaletteGroupType = 'passage' | 'topic' | 'standalone';

export interface PaletteGroupItem<T> {
  item: T;
  globalIndex: number;
}

export interface PaletteGroup<T> {
  key: string;
  title: string;
  groupType: PaletteGroupType;
  isPassageGroup: boolean;
  isContiguous: boolean;
  startNumber: number;
  endNumber: number;
  items: PaletteGroupItem<T>[];
}

/**
 * Menentukan kunci, judul, dan tipe segmen kelompok soal berdasarkan wacana maupun topik/kelompok.
 */
export function resolveQuestionGroupMeta(q: {
  passageId?: number | null;
  passageJudul?: string | null;
  passage?: { id?: number | null; judul?: string | null } | null;
  topicId?: number | null;
  topicNama?: string | null;
}): { key: string | null; title: string | null; groupType: PaletteGroupType } {
  const pId = q.passageId ?? q.passage?.id ?? null;
  const pTitle = (q.passageJudul ?? q.passage?.judul ?? '').trim();
  const tId = q.topicId ?? null;
  const tName = (q.topicNama ?? '').trim();

  if (pId != null || pTitle) {
    const baseTitle = pTitle || 'Grup Wacana';
    return {
      key: pId != null ? `passage-${pId}` : `passage-title-${baseTitle}`,
      title: tName ? `${tName} • ${baseTitle}` : baseTitle,
      groupType: 'passage',
    };
  }

  if (tId != null || tName) {
    const baseTitle = tName || 'Kelompok Soal';
    return {
      key: tId != null ? `topic-${tId}` : `topic-title-${baseTitle}`,
      title: baseTitle,
      groupType: 'topic',
    };
  }

  return { key: null, title: null, groupType: 'standalone' };
}

/**
 * Mengelompokkan butir soal untuk panel navigasi soal berdasarkan topik/kelompok maupun wacana.
 * Butir dengan kunci grup yang sama dikonsolidasikan dalam satu segmen agar tidak terpecah,
 * sembari mempertahankan nomor urut global (1..N) masing-masing soal.
 */
export function groupQuestionsForPalette<T>(
  items: T[],
  getGroupMeta: (item: T) => { key: string | null; title: string | null; groupType?: PaletteGroupType },
): { groups: PaletteGroup<T>[]; hasPassageGroups: boolean } {
  const groups: PaletteGroup<T>[] = [];
  const groupMap = new Map<string, PaletteGroup<T>>();
  let hasPassageGroups = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const meta = getGroupMeta(item);
    const hasGroup = meta.key !== null;
    if (hasGroup) hasPassageGroups = true;

    const groupType: PaletteGroupType = meta.groupType ?? (hasGroup ? 'passage' : 'standalone');
    const groupKey = meta.key ?? '__standalone__';
    const existingGroup = groupMap.get(groupKey);

    if (existingGroup) {
      existingGroup.items.push({ item, globalIndex: i });
      existingGroup.endNumber = i + 1;
      existingGroup.isContiguous =
        existingGroup.endNumber - existingGroup.startNumber + 1 === existingGroup.items.length;
    } else {
      const defaultTitle = groupType === 'topic' ? 'Kelompok Soal' : 'Grup Wacana';
      const newGroup: PaletteGroup<T> = {
        key: groupKey,
        title: hasGroup ? meta.title || defaultTitle : 'Soal Umum / Mandiri',
        groupType,
        isPassageGroup: groupType === 'passage',
        isContiguous: true,
        startNumber: i + 1,
        endNumber: i + 1,
        items: [{ item, globalIndex: i }],
      };
      groupMap.set(groupKey, newGroup);
      groups.push(newGroup);
    }
  }

  return { groups, hasPassageGroups };
}

/**
 * Mengonsolidasikan urutan butir soal berdasarkan kunci kelompok tanpa mengacak urutan di dalam grup.
 */
export function consolidateItemsByGroup<T>(items: T[], getGroupKey: (item: T) => string | null): T[] {
  type Bucket = { key: string | null; items: T[] };
  const buckets: Bucket[] = [];
  const keyedBuckets = new Map<string, Bucket>();

  for (const item of items) {
    const key = getGroupKey(item);
    if (key !== null) {
      let existing = keyedBuckets.get(key);
      if (!existing) {
        existing = { key, items: [] };
        keyedBuckets.set(key, existing);
        buckets.push(existing);
      }
      existing.items.push(item);
    } else {
      buckets.push({ key: null, items: [item] });
    }
  }

  return buckets.flatMap((bucket) => bucket.items);
}

/**
 * Mengacak butir soal hanya di dalam masing-masing grup wacana (`passageKey` sama)
 * dengan menjaga urutan antar-grup tetap konstan (untuk simulasi pratinjau paket soal).
 */
export function shuffleItemsWithinGroups<T>(
  items: T[],
  getGroupKey: (item: T) => string | null,
  rng: () => number = Math.random,
): T[] {
  type Bucket = { key: string | null; items: T[] };
  const buckets: Bucket[] = [];
  const keyedBuckets = new Map<string, Bucket>();

  for (const item of items) {
    const key = getGroupKey(item);
    if (key !== null) {
      let existing = keyedBuckets.get(key);
      if (!existing) {
        existing = { key, items: [] };
        keyedBuckets.set(key, existing);
        buckets.push(existing);
      }
      existing.items.push(item);
    } else {
      buckets.push({ key: null, items: [item] });
    }
  }

  const result: T[] = [];
  for (const bucket of buckets) {
    const arr = [...bucket.items];
    if (arr.length > 1) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    }
    result.push(...arr);
  }
  return result;
}
