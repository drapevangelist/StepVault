export function shortenAddress(address: string, lead = 4, tail = 4): string {
  if (!address || address.length <= lead + tail + 3) return address;
  return `${address.slice(0, lead)}...${address.slice(-tail)}`;
}

export function formatUsdc(amount: number): string {
  if (!Number.isFinite(amount)) return '$0.00 USDC';
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)} USDC`;
}

export function formatSteps(steps: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(steps));
}

export function formatUnixDate(unixSec: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(unixSec * 1000));
  } catch {
    return '—';
  }
}

export function formatTimeRemaining(targetUnixSec: number): string {
  const diffSec = Math.max(0, targetUnixSec - Math.floor(Date.now() / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatRelativeTimestamp(ms: number | null): string {
  if (!ms) return 'Never';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(ms));
}
