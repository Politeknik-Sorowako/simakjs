/**
 * Normalisasi teks jawaban: ubah ke huruf kecil dan hapus seluruh karakter whitespace/spasi
 */
export function normalizeAnswerText(text: string | null | undefined): string {
  if (!text) return '';
  return text.toLowerCase().replace(/\s+/g, '');
}

/**
 * Menghitung jarak Levenshtein antara dua string
 */
export function levenshteinDistance(a: string, b: string): number {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;

  const matrix: number[][] = [];
  for (let i = 0; i <= bn; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= an; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitusi
          matrix[i][j - 1] + 1, // penyisipan
          matrix[i - 1][j] + 1, // penghapusan
        );
      }
    }
  }

  return matrix[bn][an];
}

/**
 * Menghitung rasio kemiripan antara dua teks (0.0 sampai 1.0)
 * Mengabaikan spasi dan huruf kapital secara otomatis
 */
export function calculateStringSimilarity(str1: string, str2: string): number {
  const s1 = normalizeAnswerText(str1);
  const s2 = normalizeAnswerText(str2);

  if (!s1 && !s2) return 1.0;
  if (!s1 || !s2) return 0.0;
  if (s1 === s2) return 1.0;

  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1.0;

  const dist = levenshteinDistance(s1, s2);
  return Math.max(0, (maxLen - dist) / maxLen);
}

/**
 * Evaluasi jawaban isian singkat terhadap kumpulan alternatif kunci jawaban
 */
export function evaluateShortAnswer(
  studentAnswer: string | null | undefined,
  rawKeys: string[] | string | null | undefined,
  maxScore: number,
): {
  similarity: number;
  scoreEarned: number;
  isCorrect: boolean;
  bestMatchedKey: string | null;
} {
  if (!studentAnswer || !studentAnswer.trim()) {
    return { similarity: 0, scoreEarned: 0, isCorrect: false, bestMatchedKey: null };
  }

  // Pecah alternatif kunci (jika string dipisahkan baris baru atau koma)
  let keysList: string[] = [];
  if (Array.isArray(rawKeys)) {
    keysList = rawKeys.flatMap((k) => (typeof k === 'string' ? k.split(/[\n,;]+/) : []));
  } else if (typeof rawKeys === 'string') {
    keysList = rawKeys.split(/[\n,;]+/);
  }

  const cleanedKeys = keysList.map((k) => k.trim()).filter((k) => k.length > 0);
  if (cleanedKeys.length === 0) {
    return { similarity: 0, scoreEarned: 0, isCorrect: false, bestMatchedKey: null };
  }

  let maxSimilarity = 0;
  let bestKey: string | null = null;

  for (const key of cleanedKeys) {
    const sim = calculateStringSimilarity(studentAnswer, key);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
      bestKey = key;
    }
    if (maxSimilarity >= 1.0) break;
  }

  let scoreEarned = 0;
  if (maxSimilarity >= 0.95) {
    // Hampir identik (misal typo 1 huruf kecil) -> skor penuh
    scoreEarned = maxScore;
  } else if (maxSimilarity >= 0.5) {
    // Proporsional kemiripan
    scoreEarned = Math.round(maxScore * maxSimilarity * 100) / 100;
  } else {
    scoreEarned = 0;
  }

  return {
    similarity: Math.round(maxSimilarity * 1000) / 1000,
    scoreEarned,
    isCorrect: maxSimilarity >= 0.75,
    bestMatchedKey: bestKey,
  };
}

/**
 * Nilai maksimal sesi CBT (`cbt_schedules.nilai_max`). Kosong/tidak valid = 100.
 * Nilai dibatasi 1..100 karena menjadi skala nilai CBT resmi.
 */
export function resolveNilaiMax(value?: number | string | null): number {
  const num = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
  if (!Number.isFinite(num) || num <= 0) return 100;
  return Math.min(100, num);
}

/**
 * Konversi skor mentah menjadi nilai CBT: `nilai_max * skor / skor_max`.
 * Untuk sesi remedial, `nilai_max` (mis. 70) menurunkan plafon nilai akhir.
 */
export function scaleRawScoreToNilaiMax(rawScore: number, maxScore: number, nilaiMax?: number | string | null): number {
  const nm = resolveNilaiMax(nilaiMax);
  if (!Number.isFinite(maxScore) || maxScore <= 0) return 0;
  const scaled = (rawScore / maxScore) * nm;
  return Number(Math.min(nm, Math.max(0, scaled)).toFixed(2));
}
