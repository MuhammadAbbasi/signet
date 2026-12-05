export function formatEur(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`;
}

export function formatShortHash(hash: string, prefixLen = 14): string {
  if (!hash) return '—';
  if (hash.length <= prefixLen + 4) return hash;
  return `${hash.slice(0, prefixLen)}…${hash.slice(-4)}`;
}

export function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}
