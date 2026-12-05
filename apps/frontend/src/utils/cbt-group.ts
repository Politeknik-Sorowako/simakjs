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
 * Mengacak array menggunakan algoritma Fisher-Yates
 */
export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Mendeteksi apakah teks opsi jawaban merupakan opsi yang wajib ditahan di posisi paling bawah
 * (misalnya "Semua benar", "Semua salah", "Tidak ada yang benar", "All of the above", dsb.)
 */
export function isPinnedOption(text: string | null | undefined): boolean {
  if (!text) return false;

  // Bersihkan format markdown (bold, italic, code, dsb.)
  const raw = text.replace(/[*_~`#]/g, '').trim();

  // Bersihkan awalan huruf label seperti "A. ", "d) ", "E: ", "(A) "
  const strippedPrefix = raw.replace(/^\(?[a-zA-Z0-9]\)?[\.\)\:\-]\s*/, '').trim();

  // Bersihkan tanda baca di akhir seperti ".", "!", ";", ":"
  const cleaned = strippedPrefix
    .replace(/[.;:,!?]+$/, '')
    .trim()
    .toLowerCase();

  return (
    // Pola 1: Semua (jawaban / pilihan / opsi / pernyataan) (di atas) (benar / salah)
    /^(semua(\s+(jawaban|pilihan|opsi|pernyataan))?(\s+di\s*atas(nya)?)?\s+(benar|salah))$/i.test(cleaned) ||
    // Pola 2: Semua di atas benar / Semua di atas salah
    /^(semua\s+di\s*atas(nya)?\s+(benar|salah))$/i.test(cleaned) ||
    // Pola 3: Tidak ada (jawaban / pilihan / opsi / satupun) (yang) (benar / salah)
    /^(tidak\s+ada(\s+(jawaban|pilihan|opsi|satupun))?(\s*yang)?\s+(benar|salah))$/i.test(cleaned) ||
    // Pola 4: Bukan salah satu di atas
    /^(bukan\s+salah\s+satu(\s+(jawaban|pilihan))?\s+di\s*atas(nya)?)$/i.test(cleaned) ||
    // Pola 5: All / None of the above
    /^(all\s+(of\s+)?the\s+above(\s+are\s+(correct|true))?)$/i.test(cleaned) ||
    /^(none\s+(of\s+)?the\s+above(\s+is\s+correct)?)$/i.test(cleaned)
  );
}

/**
 * Mengacak pilihan jawaban dengan menahan opsi seperti "Semua benar" di urutan paling bawah
 */
export function shuffleOptionsWithPinned<T extends { text?: string | null; teksMarkdown?: string | null }>(
  options: T[],
  rng: () => number = Math.random,
): T[] {
  if (options.length <= 1) return [...options];

  const regularOptions: T[] = [];
  const pinnedOptions: T[] = [];

  for (const opt of options) {
    const text = opt.teksMarkdown ?? opt.text ?? '';
    if (isPinnedOption(text)) {
      pinnedOptions.push(opt);
    } else {
      regularOptions.push(opt);
    }
  }

  if (regularOptions.length <= 1) {
    return [...regularOptions, ...pinnedOptions];
  }

  const shuffledRegular = shuffleArray(regularOptions, rng);
  return [...shuffledRegular, ...pinnedOptions];
}

/**
 * Mengacak butir soal berbasis grup wacana/topik (Opsi A) untuk simulasi pratinjau:
 * - Soal dalam grup wacana/topik yang sama diacak hanya di dalam grupnya.
 * - Seluruh butir soal mandiri (tanpa grup) diacak bersama dan mengisi slot-slot mandiri.
 * - Urutan blok antar-grup tetap dipertahankan.
 */
export function shuffleItemsWithinGroups<T>(
  items: T[],
  getGroupKey: (item: T) => string | null,
  rng: () => number = Math.random,
  isPinned?: (item: T) => boolean,
): T[] {
  type Bucket = { type: 'group'; key: string; items: T[] } | { type: 'standalone'; item: T };

  const buckets: Bucket[] = [];
  const keyedBuckets = new Map<string, { type: 'group'; key: string; items: T[] }>();

  for (const item of items) {
    const key = getGroupKey(item);
    if (key !== null) {
      let existing = keyedBuckets.get(key);
      if (!existing) {
        existing = { type: 'group', key, items: [] };
        keyedBuckets.set(key, existing);
        buckets.push(existing);
      }
      existing.items.push(item);
    } else {
      buckets.push({ type: 'standalone', item });
    }
  }

  const shuffleWithPinned = (baseItems: T[]): T[] => {
    if (baseItems.length <= 1) return [...baseItems];
    if (!isPinned) return shuffleArray(baseItems, rng);

    const pinned = baseItems.filter((item) => isPinned(item));
    if (pinned.length === 0) return shuffleArray(baseItems, rng);

    const unpinned = baseItems.filter((item) => !isPinned(item));
    const shuffledUnpinned = shuffleArray(unpinned, rng);
    let unpinnedIdx = 0;
    return baseItems.map((item) => (isPinned(item) ? item : shuffledUnpinned[unpinnedIdx++]));
  };

  // Kumpulkan seluruh item mandiri dan acak bersama (kecuali yang di-pin)
  const standaloneItems = buckets
    .filter((b): b is { type: 'standalone'; item: T } => b.type === 'standalone')
    .map((b) => b.item);
  const shuffledStandalone = shuffleWithPinned(standaloneItems);

  let standaloneIdx = 0;
  const result: T[] = [];

  for (const bucket of buckets) {
    if (bucket.type === 'group') {
      result.push(...shuffleWithPinned(bucket.items));
    } else {
      result.push(shuffledStandalone[standaloneIdx++]);
    }
  }

  return result;
}
