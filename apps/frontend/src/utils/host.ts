/**
 * Utility untuk mendeteksi apakah aplikasi dibuka melalui domain khusus
 * misal: cbt.politekniksorowako.ac.id atau subdomain cbt.*
 */

export function isCbtDomain(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.startsWith('cbt.') || host === 'cbt.politekniksorowako.ac.id' || window.location.search.includes('domain=cbt')
  );
}

export function isPmbDomain(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.startsWith('pmb.') || host === 'pmb.politekniksorowako.ac.id' || window.location.search.includes('domain=pmb')
  );
}
