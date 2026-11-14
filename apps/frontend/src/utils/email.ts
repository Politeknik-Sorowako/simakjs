export const DEFAULT_EMAIL_DOMAIN =
  (import.meta.env.VITE_DEFAULT_EMAIL_DOMAIN as string | undefined)?.replace(/^@+/, '').trim().toLowerCase() ||
  'politekniksorowako.ac.id';

/**
 * Menormalisasi input email/username di frontend:
 * - Trim & lowercase
 * - Bila tidak mengandung '@', otomatis melengkapi dengan `@${DEFAULT_EMAIL_DOMAIN}`
 */
export function normalizeEmailInput(raw: string): string {
  const trimmed = (raw || '').trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  return `${trimmed}@${DEFAULT_EMAIL_DOMAIN}`;
}

export function isValidEmailOrUsername(raw: string): boolean {
  const normalized = normalizeEmailInput(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}
