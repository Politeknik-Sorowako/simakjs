export const DEFAULT_EMAIL_DOMAIN =
  (process.env.DEFAULT_EMAIL_DOMAIN || 'politekniksorowako.ac.id').replace(/^@+/, '').trim().toLowerCase() ||
  'politekniksorowako.ac.id';

/**
 * Menormalisasi input email/username:
 * - Trim & lowercase
 * - Bila tidak mengandung '@' dan tidak kosong, otomatis melengkapi dengan `@${defaultDomain}`
 */
export function normalizeEmailInput(raw: string | undefined | null, defaultDomain = DEFAULT_EMAIL_DOMAIN): string {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const cleanDomain = defaultDomain.replace(/^@+/, '').trim().toLowerCase() || 'politekniksorowako.ac.id';
  return `${trimmed}@${cleanDomain}`;
}

export function isValidNormalizedEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
