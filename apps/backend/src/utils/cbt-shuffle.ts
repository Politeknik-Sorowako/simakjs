export interface GroupShuffleItem {
  questionId: number;
  passageId?: number | null;
  topicId?: number | null;
  urutan?: number | null;
}

/**
 * Menentukan apakah opsi jawaban butir soal harus diacak.
 * `override` null/undefined berarti mengikuti pengaturan paket.
 */
export function resolveShuffleOptions(
  override: boolean | null | undefined,
  examSetting: boolean | null | undefined,
): boolean {
  if (override === null || override === undefined) return Boolean(examSetting);
  return Boolean(override);
}

/** Tipe soal yang opsinya boleh diacak (Benar/Salah tetap dipertahankan). */
export const SHUFFLEABLE_OPTION_TYPES = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'WEIGHTED_CHOICE'] as const;

/**
 * Hash string ke integer 32-bit unsigned menggunakan algoritma FNV-1a
 */
export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/**
 * Generator PRNG deterministik Mulberry32 berbasis seed 32-bit
 */
export function createSeededRng(seed: number | string): () => number {
  let s = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mengacak array menggunakan algoritma Fisher-Yates shuffle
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
 * Mendeteksi apakah teks opsi jawaban merupakan opsi yang wajib ditahan di urutan paling bawah
 * (misalnya "Semua benar", "Semua jawaban benar", "Tidak ada yang benar", "All of the above", dsb.)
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
 * Menyusun urutan butir soal berbasis grup wacana (`passageId`) atau topik/kelompok (`topicId`) (Opsi A):
 * - Soal dengan grup yang sama (prioritas wacana, lalu topik/kelompok) dikonsolidasikan di posisi
 *   kemunculan pertama agar butir soal dalam satu grup tidak terpecah oleh soal lain.
 * - Soal tanpa wacana maupun topik diperlakukan sebagai slot soal mandiri (standalone).
 * - Urutan antar-grup tetap sesuai susunan paket soal.
 * - Jika `shuffle === true`:
 *   1. Butir soal di dalam masing-masing grup diacak menggunakan Fisher-Yates (tidak pernah melintas ke grup lain).
 *   2. Seluruh butir soal mandiri (tanpa grup wacana/topik) diacak bersama dan ditempatkan ke slot-slot soal mandiri.
 *   Jika ujian 100% soal mandiri, seluruh soal akan diacak penuh.
 * - Butir di `pinnedQuestionIds` mempertahankan posisinya di dalam slot/bucket asalnya
 *   (soal mandiri tetap di slot mandiri asal; anggota grup tetap di posisi asalnya dalam grup).
 */
export function buildGroupedQuestionOrder(
  items: GroupShuffleItem[],
  shuffle: boolean,
  rng: () => number = Math.random,
  pinnedQuestionIds?: ReadonlySet<number> | null,
): number[] {
  type Bucket = { type: 'group'; groupKey: string; questionIds: number[] } | { type: 'standalone'; questionId: number };

  const buckets: Bucket[] = [];
  const groupBucketMap = new Map<string, { type: 'group'; groupKey: string; questionIds: number[] }>();

  for (const item of items) {
    const groupKey =
      item.passageId != null ? `passage:${item.passageId}` : item.topicId != null ? `topic:${item.topicId}` : null;

    if (groupKey !== null) {
      let existing = groupBucketMap.get(groupKey);
      if (!existing) {
        existing = { type: 'group', groupKey, questionIds: [] };
        groupBucketMap.set(groupKey, existing);
        buckets.push(existing);
      }
      existing.questionIds.push(item.questionId);
    } else {
      buckets.push({ type: 'standalone', questionId: item.questionId });
    }
  }

  const shuffleWithPinned = (baseIds: number[]): number[] => {
    if (baseIds.length <= 1) return [...baseIds];
    if (!pinnedQuestionIds || pinnedQuestionIds.size === 0) return shuffleArray(baseIds, rng);

    const unpinned = baseIds.filter((id) => !pinnedQuestionIds.has(id));
    const shuffledUnpinned = shuffleArray(unpinned, rng);
    let unpinnedIdx = 0;
    return baseIds.map((id) => (pinnedQuestionIds.has(id) ? id : shuffledUnpinned[unpinnedIdx++]));
  };

  // Jika shuffle aktif, kumpulkan semua soal mandiri dan acak bersama (kecuali yang dikunci).
  let shuffledStandaloneIds: number[] = [];
  if (shuffle) {
    const standaloneIds = buckets
      .filter((b): b is { type: 'standalone'; questionId: number } => b.type === 'standalone')
      .map((b) => b.questionId);
    shuffledStandaloneIds = shuffleWithPinned(standaloneIds);
  }

  let standaloneIdx = 0;
  const result: number[] = [];

  for (const bucket of buckets) {
    if (bucket.type === 'group') {
      const ids = shuffle ? shuffleWithPinned(bucket.questionIds) : [...bucket.questionIds];
      result.push(...ids);
    } else {
      if (shuffle) {
        result.push(shuffledStandaloneIds[standaloneIdx++]);
      } else {
        result.push(bucket.questionId);
      }
    }
  }

  return result;
}

/**
 * Mengacak pilihan jawaban butir soal secara deterministik per attempt dan question:
 * - Opsi yang bernilai "Semua benar", "Semua salah", "Tidak ada yang benar", dsb. ditahan di posisi paling bawah.
 * - Sisa opsi reguler diacak secara merata menggunakan seeded Fisher-Yates PRNG.
 * - Hasil acak konsisten pada reload/reconnect peserta dalam sesi attempt yang sama.
 */
export function shuffleOptionsForAttempt<T extends { teksMarkdown?: string | null; text?: string | null }>(
  options: T[],
  attemptId: number | string,
  participantId: number | string,
  questionId: number | string,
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

  // Jika regular options <= 1, tidak perlu diacak
  if (regularOptions.length <= 1) {
    return [...regularOptions, ...pinnedOptions];
  }

  const seed = `attempt_${attemptId}_p_${participantId}_q_${questionId}`;
  const rng = createSeededRng(seed);
  const shuffledRegular = shuffleArray(regularOptions, rng);

  return [...shuffledRegular, ...pinnedOptions];
}
