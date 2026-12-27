import crypto from 'node:crypto';

export function readEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

export function isProductionLike(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging';
}

export function normalizeHeaders(
  headers: Record<string, string | string[] | undefined> | Headers | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    for (const [key, value] of headers.entries()) {
      out[key.toLowerCase()] = value;
    }
    return out;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) {
      out[key.toLowerCase()] = value.join(', ');
    } else if (typeof value === 'string') {
      out[key.toLowerCase()] = value;
    }
  }
  return out;
}

export function getHeader(headers: Record<string, string>, name: string): string {
  return (headers[name.toLowerCase()] ?? '').trim();
}

export function readStringField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

export function readObjectField(record: Record<string, unknown>, key: string): Record<string, unknown> | null {
  const value = record[key];
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function sha512Hex(input: string): string {
  return crypto.createHash('sha512').update(input, 'utf8').digest('hex');
}

export function hmacHex(algorithm: 'sha256' | 'sha512', secret: string, message: string): string {
  return crypto.createHmac(algorithm, secret).update(message, 'utf8').digest('hex');
}

export function hmacBase64(algorithm: 'sha256' | 'sha512', secret: string, message: string): string {
  return crypto.createHmac(algorithm, secret).update(message, 'utf8').digest('base64');
}

/** Kumpulan pesan kandidat untuk verifikasi HMAC body mentah (raw body diutamakan). */
export function collectRawBodyCandidates(
  payload: Record<string, unknown>,
  rawBody: string | undefined,
  ignoredKeys: string[],
): string[] {
  const candidates: string[] = [];
  if (typeof rawBody === 'string' && rawBody.length > 0) {
    candidates.push(rawBody);
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed !== null && typeof parsed === 'object') {
        candidates.push(JSON.stringify(parsed));
      }
    } catch {
      // Bukan JSON valid — cukup raw body.
    }
  }
  if (candidates.length === 0) {
    candidates.push(JSON.stringify(payload));
    const cleaned: Record<string, unknown> = {};
    const ignored = new Set(ignoredKeys);
    for (const [key, value] of Object.entries(payload)) {
      if (!ignored.has(key)) cleaned[key] = value;
    }
    candidates.push(JSON.stringify(cleaned));
  }
  return [...new Set(candidates)];
}

function isHexOnly(value: string): boolean {
  return value.length > 0 && /^[0-9a-fA-F]+$/.test(value);
}

export function matchesAnySignature(expectedValues: string[], actual: string): boolean {
  const normalizedActual = actual.trim();
  if (!normalizedActual) return false;
  let matched = false;
  for (const expected of expectedValues) {
    if (!expected) continue;
    // Bandingkan tanpa short-circuit agar waktu pemeriksaan tidak membocorkan bentuk match.
    if (constantTimeEqual(expected, normalizedActual)) matched = true;
    // Hanya signature heksadesimal yang boleh case-insensitive; base64 bersifat case-sensitive.
    if (isHexOnly(expected) && isHexOnly(normalizedActual)) {
      if (constantTimeEqual(expected.toLowerCase(), normalizedActual.toLowerCase())) matched = true;
    }
  }
  return matched;
}

export function isTimestampWithinTolerance(
  timestamp: string,
  toleranceSeconds = 300,
  nowMs: number = Date.now(),
): boolean {
  if (!timestamp) return false;
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return false;
  return Math.abs(nowMs - parsed) <= toleranceSeconds * 1000;
}

export function formatIsoWithOffset(date: Date, offsetHours: number, withMilliseconds = false): string {
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const iso = shifted.toISOString();
  const base = withMilliseconds ? iso.slice(0, 23) : iso.slice(0, 19);
  const sign = offsetHours >= 0 ? '+' : '-';
  const abs = Math.abs(offsetHours);
  const hours = String(Math.floor(abs)).padStart(2, '0');
  const minutes = String(Math.round((abs - Math.floor(abs)) * 60)).padStart(2, '0');
  return `${base}${sign}${hours}:${minutes}`;
}

export function normalizePrivateKey(raw: string): string {
  const trimmed = raw.trim().replace(/^"|"$/g, '');
  return trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed;
}

export function isErrorResponseCode(code: string): boolean {
  const trimmed = code.trim();
  if (!trimmed) return false;
  const head = trimmed.length >= 3 ? trimmed.slice(0, 3) : trimmed;
  const numeric = Number(head);
  return (Number.isFinite(numeric) && numeric >= 400) || /^[45]/.test(head);
}

export function roundRupiah(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Format umum: "1000000", "1000000.00", "Rp 1.000.000", "1,000,000.00"
  const cleaned = trimmed.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return null;
  let normalized = cleaned;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed);
}
