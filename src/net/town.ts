// Identity belongs to one server origin. Query strings can never move it to another.
export function serverOrigin(page: string, configured?: string | null): string | null {
  const here = new URL(page), asked = here.searchParams.get('server') ?? configured;
  try { const u = asked ? new URL(asked) : here; return ['http:','https:'].includes(u.protocol) ? u.origin : null; } catch { return null; }
}
export const configuredTown = (): string | null => document.querySelector<HTMLMetaElement>('meta[name="beaver-server"]')?.content ?? null;
export const currentTown = (): string | null => serverOrigin(location.href, configuredTown());
export const usualTown = (): string | null => serverOrigin(location.origin + location.pathname, configuredTown());
/** Set when a link has led to a town that is not this page's own. The player should always be able to see that. */
export const elsewhere = (): string | null => { const town = currentTown(); return town && town !== usualTown() ? new URL(town).host : null; };
export const saveKey = (): string => `beaver.save:${currentTown() ?? 'alone'}`;
export function linkedKey(page: string, town: string | null, usual: string | null): string | null {
  const hash = new URL(page).hash.slice(1), fields = new URLSearchParams(hash), key = fields.get('beaver'), bound = fields.get('town');
  return key && /^[\w-]{16,100}$/.test(key) && (bound ? bound === town : town === usual) ? key : null;
}
export function beaverLink(key: string): string {
  const u = new URL(location.origin + location.pathname), town = currentTown();
  if (town && town !== location.origin) u.searchParams.set('server',town);
  u.hash = new URLSearchParams({ beaver:key, ...(town ? {town} : {}) }).toString(); return u.href;
}
