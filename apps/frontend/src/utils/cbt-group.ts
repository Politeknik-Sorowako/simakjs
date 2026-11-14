export interface PaletteGroupItem<T> {
  item: T;
  globalIndex: number;
}

export interface PaletteGroup<T> {
  key: string;
  title: string;
  isPassageGroup: boolean;
  startNumber: number;
  endNumber: number;
  items: PaletteGroupItem<T>[];
}

/**
 * Mengelompokkan butir soal secara berurutan untuk panel navigasi soal berdasarkan wacana/grup.
 * Menjaga penomoran global (1..N) tetap berurutan.
 */
export function groupQuestionsForPalette<T>(
  items: T[],
  getGroupMeta: (item: T) => { key: string | null; title: string | null },
): { groups: PaletteGroup<T>[]; hasPassageGroups: boolean } {
  const groups: PaletteGroup<T>[] = [];
  let hasPassageGroups = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const meta = getGroupMeta(item);
    const isPassage = meta.key !== null;
    if (isPassage) hasPassageGroups = true;

    const groupKey = meta.key ?? '__standalone__';
    const lastGroup = groups[groups.length - 1];

    if (lastGroup && lastGroup.key === groupKey) {
      lastGroup.items.push({ item, globalIndex: i });
      lastGroup.endNumber = i + 1;
    } else {
      groups.push({
        key: groupKey,
        title: isPassage ? meta.title || 'Grup Wacana' : 'Soal Mandiri',
        isPassageGroup: isPassage,
        startNumber: i + 1,
        endNumber: i + 1,
        items: [{ item, globalIndex: i }],
      });
    }
  }

  return { groups, hasPassageGroups };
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
