/** How long ago, the way one says it. */
export function ago(at: number, now: number): string {
  const m = Math.max(0, (now - at) / 60_000), h = m / 60, d = h / 24;
  if (m < 2) return 'just now';
  if (m < 60) return `${Math.round(m)} minutes ago`;
  if (h < 24) return Math.round(h) === 1 ? 'an hour ago' : `${Math.round(h)} hours ago`;
  if (d < 14) return Math.round(d) === 1 ? 'yesterday' : `${Math.round(d)} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  return `${Math.round(d / 30)} months ago`;
}
