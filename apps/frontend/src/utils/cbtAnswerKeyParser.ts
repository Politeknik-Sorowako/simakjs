export interface ParsedAnswerKeyResult {
  mode: 'numbered' | 'sequential';
  keyed: Record<number, string[]>;
  sequential: string[][];
  totalDetected: number;
}

const VALID_OPTION_LABELS = new Set(['A', 'B', 'C', 'D', 'E']);

function normalizeAnswerTokens(rawToken: string): string[] {
  const cleaned = rawToken.trim();
  if (!cleaned) return [];
  const parts =
    cleaned.includes(',') || cleaned.includes('+') || cleaned.includes('&') || cleaned.includes('/')
      ? cleaned.split(/[,+&/]+/).map((p) => p.trim().toUpperCase())
      : cleaned.length === 1
        ? [cleaned.toUpperCase()]
        : cleaned.split('').map((c) => c.toUpperCase());

  const unique: string[] = [];
  for (const label of parts) {
    if (VALID_OPTION_LABELS.has(label) && !unique.includes(label)) {
      unique.push(label);
    }
  }
  return unique;
}

/**
 * Mem-parse teks daftar kunci jawaban CBT (format bernomor maupun deret berurutan).
 * Mendukung notasi umum seperti:
 * - "1. A", "2) B", "3: C", "4 - D", "1.A 2.B 3.C"
 * - Copy-paste Excel/CSV ("1\tA", "1,A"), multi-kunci ("5. A,C" atau "5. AC")
 * - Deret berurutan tanpa nomor ("A, B, C, D", "ABCD", atau satu huruf per baris)
 */
export function parseAnswerKeyText(rawText: string): ParsedAnswerKeyResult {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 0 &&
        !/^(?:#{1,3}\s*)?(?:\*\*|__)?(?:KUNCI\s+JAWABAN(?:\s+PILIHAN\s+GANDA)?|DAFTAR\s+KUNCI(?:\s+JAWABAN)?|ANSWER\s+KEY|KUNCI)(?:\*\*|__)?\s*[:\-]?$/i.test(
          l,
        ) &&
        !/^(?:NO|NOMOR)\s*[,;\t|\s]+\s*(?:KUNCI|JAWABAN|ANSWER)(?:\s*[,;\t|\s]+.*)?$/i.test(l),
    )
    .join('\n');

  if (!normalized.trim()) {
    return { mode: 'numbered', keyed: {}, sequential: [], totalDetected: 0 };
  }

  const numberedRegex =
    /(?:^|[\s,;|(]+)(?:NO\.?\s*|SOAL\s+)?(\d{1,4})\s*(?:[\.\):\-\t,;|\s]+)\s*([A-Ea-e](?:\s*[,+&/]\s*[A-Ea-e](?![A-Za-z0-9]))*|[A-E]{2,5})(?=$|[\s,.;|)])/g;

  const keyed: Record<number, string[]> = {};
  let match: RegExpExecArray | null = numberedRegex.exec(normalized);
  while (match !== null) {
    const qNo = Number.parseInt(match[1], 10);
    const labels = normalizeAnswerTokens(match[2]);
    if (qNo > 0 && labels.length > 0) {
      keyed[qNo] = labels;
    }
    match = numberedRegex.exec(normalized);
  }

  const keyedCount = Object.keys(keyed).length;
  if (keyedCount > 0) {
    return {
      mode: 'numbered',
      keyed,
      sequential: [],
      totalDetected: keyedCount,
    };
  }

  const tokens = normalized
    .split(/[\s,;|\t\n]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, '').trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
  }

  if (tokens.length === 1 && /^[A-Ea-e]{2,}$/.test(tokens[0]) && !/[+&/,]/.test(tokens[0])) {
    const chars = tokens[0]
      .toUpperCase()
      .split('')
      .filter((c) => VALID_OPTION_LABELS.has(c))
      .map((c) => [c]);
    return {
      mode: 'sequential',
      keyed: {},
      sequential: chars,
      totalDetected: chars.length,
    };
  }

  const sequential: string[][] = [];
  for (const tok of tokens) {
    if (!/^[A-Ea-e](?:[,+&/][A-Ea-e])*$/i.test(tok) && !/^[A-E]{2,5}$/.test(tok)) {
      return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
    }
    const labels = normalizeAnswerTokens(tok);
    if (labels.length === 0) {
      return { mode: 'sequential', keyed: {}, sequential: [], totalDetected: 0 };
    }
    sequential.push(labels);
  }

  return {
    mode: 'sequential',
    keyed: {},
    sequential,
    totalDetected: sequential.length,
  };
}

/**
 * Baca & parse berkas kunci jawaban (.txt, .csv, .md di klien; .docx via endpoint backend).
 */
export async function parseAnswerKeyFileClient(file: File, apiUrl: string): Promise<ParsedAnswerKeyResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.csv') || lower.endsWith('.md')) {
    const text = await file.text();
    return parseAnswerKeyText(text);
  }

  if (lower.endsWith('.docx')) {
    const token = localStorage.getItem('token');
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(`${apiUrl}/cbt/import/parse-keys`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal membaca berkas kunci jawaban .docx.');
    }

    return {
      mode: data.mode,
      keyed: data.keyed || {},
      sequential: data.sequential || [],
      totalDetected: data.totalDetected || 0,
    };
  }

  throw new Error('Format berkas kunci tidak didukung. Gunakan .txt, .csv, atau .docx.');
}

/**
 * Cocokkan kunci hasil parsing terhadap satu butir soal pilihan ganda berdasarkan nomor / urutan pilihan.
 */
export function resolveKeyLabelsForQuestion(
  parsed: ParsedAnswerKeyResult,
  questionNo: number | undefined,
  fallbackIndex: number,
  choiceSeqIndex: number,
  availableLabels: string[],
  isMultiple: boolean,
): string[] | null {
  const rawLabels =
    parsed.mode === 'numbered'
      ? (parsed.keyed[questionNo ?? fallbackIndex] ??
        (questionNo !== undefined && questionNo !== fallbackIndex ? parsed.keyed[fallbackIndex] : undefined))
      : parsed.sequential[choiceSeqIndex];

  if (!rawLabels || rawLabels.length === 0) {
    return null;
  }

  const availableSet = new Set(availableLabels.map((l) => l.toUpperCase()));
  const matched = rawLabels.map((l) => l.toUpperCase()).filter((l) => availableSet.has(l));
  if (matched.length === 0) {
    return null;
  }

  return isMultiple ? matched : [matched[0]];
}
