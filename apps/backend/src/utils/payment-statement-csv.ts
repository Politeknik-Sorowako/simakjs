/**
 * Utilitas parsing CSV mutasi/statement bank (Kopra Livin / Mandiri) secara
 * karakter-per-karakter. Menghormati field berkutip dan newline di dalam kutip
 * (tidak memakai `split(',')` / `split('\n')` naif).
 */

export interface StatementRow {
  tanggal: string;
  vaNumber: string;
  nominal: number;
  direction: 'debit' | 'credit';
  status?: string;
  berita?: string;
}

export interface ParsedStatementEntry {
  rowNumber: number;
  raw: Record<string, string>;
  row: StatementRow | null;
  error: string | null;
}

export interface ParseStatementResult {
  entries: ParsedStatementEntry[];
  headerError: string | null;
}

/** Pecah CSV menjadi matriks string, menghormati quote dan newline di dalam quote. */
export function parseCsvMatrix(raw: string): string[][] {
  const input = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      row.push(field);
      field = '';
      if (ch === '\r' && input[i + 1] === '\n') i += 2;
      else i += 1;
      rows.push(row);
      row = [];
      continue;
    }
    field += ch;
    i += 1;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function normalizeHeader(header: string): string {
  return header
    .replace(/^\ufeff/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

const DATE_ALIASES = new Set(['tanggal', 'tgl', 'date', 'transactiondate', 'tanggaltransaksi', 'tgltransaksi']);
const VA_ALIASES = new Set([
  'vanumber',
  'va',
  'nova',
  'nomorva',
  'nonova',
  'nomor',
  'vanomor',
  'billkey',
  'virtualaccount',
]);
const NOMINAL_ALIASES = new Set(['nominal', 'amount', 'jumlah', 'nominalidr', 'jumlahrp', 'amountidr', 'nilai']);
const CREDIT_ALIASES = new Set(['kredit', 'credit', 'masuk']);
const DEBIT_ALIASES = new Set(['debit', 'keluar']);
const STATUS_ALIASES = new Set(['status', 'statusmutasi', 'transactionstatus']);
const DIRECTION_ALIASES = new Set(['direction', 'arah', 'debitcredit', 'jenis', 'dk', 'tipe', 'type']);
const BERITA_ALIASES = new Set([
  'berita',
  'description',
  'keterangan',
  'remark',
  'uraian',
  'deskripsi',
  'note',
  'catatan',
]);

function parseDateValue(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  let y = 0;
  let m = 0;
  let d = 0;

  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.slice(0, 10).split('-').map(Number);
    [y, m, d] = parts;
  } else if (/^\d{4}\/\d{2}\/\d{2}/.test(s)) {
    const parts = s.slice(0, 10).split('/').map(Number);
    [y, m, d] = parts;
  } else if (/^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}/.test(s)) {
    const parts = s.slice(0, 10).split(/[/-]/).map(Number);
    [d, m, y] = parts;
  } else {
    return null;
  }

  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Normalisasi nominal rupiah: dukung "Rp 1.500.000", "1,500,000", "1500000.00". */
export function parseRupiahAmount(input: string): number | null {
  let s = input.trim().replace(/rp\.?/gi, '').replace(/\s/g, '');
  if (!s) return null;

  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  }
  if (!/^\d[\d.,]*$/.test(s)) return null;

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    if (lastComma > lastDot) {
      // Format Indonesia: 1.500.000,00
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // Format Inggris: 1,500,000.00
      s = s.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    const parts = s.split(',');
    const isThousandGroups =
      parts.length > 1 && parts[parts.length - 1].length === 3 && parts.every((p) => /^\d{1,3}$/.test(p));
    s = isThousandGroups ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (lastDot >= 0) {
    const parts = s.split('.');
    const isThousandGroups =
      parts.length > 1 && parts[parts.length - 1].length === 3 && parts.every((p) => /^\d{1,3}$/.test(p));
    if (isThousandGroups) s = s.replace(/\./g, '');
  }

  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return negative ? -rounded : rounded;
}

function parseDirection(input: string | undefined, fallback: 'debit' | 'credit'): 'debit' | 'credit' {
  const norm = (input ?? '').trim().toLowerCase();
  if (!norm) return fallback;
  if (['debit', 'd', 'dr', 'keluar', 'out', 'outflow'].includes(norm)) return 'debit';
  if (['credit', 'kredit', 'c', 'cr', 'masuk', 'in', 'inflow'].includes(norm)) return 'credit';
  if (norm.includes('debit') || norm.includes('keluar')) return 'debit';
  if (norm.includes('kredit') || norm.includes('credit') || norm.includes('masuk')) return 'credit';
  return fallback;
}

interface HeaderIndexes {
  date: number;
  va: number;
  nominal: number;
  credit: number;
  debit: number;
  status: number;
  direction: number;
  berita: number;
}

function detectHeaderIndexes(headers: string[]): HeaderIndexes {
  const normalized = headers.map(normalizeHeader);
  const find = (aliases: Set<string>) => normalized.findIndex((h) => aliases.has(h));
  return {
    date: find(DATE_ALIASES),
    va: find(VA_ALIASES),
    nominal: find(NOMINAL_ALIASES),
    credit: find(CREDIT_ALIASES),
    debit: find(DEBIT_ALIASES),
    status: find(STATUS_ALIASES),
    direction: find(DIRECTION_ALIASES),
    berita: find(BERITA_ALIASES),
  };
}

/** Parse CSV mutasi menjadi baris ternormalisasi + error granular per baris. */
export function parseStatementCsv(raw: string): ParseStatementResult {
  const matrix = parseCsvMatrix(raw);
  if (matrix.length === 0) {
    return { entries: [], headerError: 'File CSV kosong atau tidak memiliki header.' };
  }

  const headers = matrix[0];
  const idx = detectHeaderIndexes(headers);
  const hasAmountHeader = idx.nominal >= 0 || idx.credit >= 0 || idx.debit >= 0;
  if (idx.va < 0 || !hasAmountHeader) {
    const missing: string[] = [];
    if (idx.va < 0) missing.push('VA/nomor');
    if (!hasAmountHeader) missing.push('nominal');
    return {
      entries: [],
      headerError: `Format CSV tidak valid: kolom wajib tidak ditemukan (${missing.join(', ')}).`,
    };
  }

  const entries: ParsedStatementEntry[] = [];

  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r];
    const rowNumber = r + 1;
    const original: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      original[headers[c].trim()] = (cells[c] ?? '').trim();
    }

    const get = (index: number): string => (index >= 0 ? (cells[index] ?? '').trim() : '');

    try {
      const tanggalRaw = get(idx.date);
      const tanggal = parseDateValue(tanggalRaw);
      if (!tanggal) {
        entries.push({
          rowNumber,
          raw: original,
          row: null,
          error: tanggalRaw ? `Tanggal tidak valid: "${tanggalRaw}"` : 'Tanggal wajib diisi',
        });
        continue;
      }

      const vaNumber = get(idx.va);
      if (!vaNumber) {
        entries.push({ rowNumber, raw: original, row: null, error: 'Nomor VA/nomor transaksi wajib diisi' });
        continue;
      }

      let nominalRaw = '';
      let fallbackDirection: 'debit' | 'credit' = 'credit';
      if (idx.nominal >= 0) {
        nominalRaw = get(idx.nominal);
      } else if (idx.credit >= 0 && get(idx.credit)) {
        nominalRaw = get(idx.credit);
      } else if (idx.debit >= 0 && get(idx.debit)) {
        nominalRaw = get(idx.debit);
        fallbackDirection = 'debit';
      }
      const nominal = parseRupiahAmount(nominalRaw);
      if (nominal === null) {
        entries.push({
          rowNumber,
          raw: original,
          row: null,
          error: nominalRaw ? `Nominal tidak valid: "${nominalRaw}"` : 'Nominal wajib diisi',
        });
        continue;
      }
      if (nominal <= 0) {
        entries.push({ rowNumber, raw: original, row: null, error: 'Nominal harus lebih besar dari 0' });
        continue;
      }

      const direction = parseDirection(get(idx.direction), fallbackDirection);
      const status = get(idx.status) || undefined;
      const berita = get(idx.berita) || undefined;

      entries.push({
        rowNumber,
        raw: original,
        row: {
          tanggal,
          vaNumber,
          nominal,
          direction,
          ...(status ? { status } : {}),
          ...(berita ? { berita } : {}),
        },
        error: null,
      });
    } catch (e: unknown) {
      entries.push({
        rowNumber,
        raw: original,
        row: null,
        error: e instanceof Error ? e.message : 'Baris tidak dapat diproses',
      });
    }
  }

  return { entries, headerError: null };
}
