// The least that is needed to write DOM by hand.
type Props = Record<string, string | number | boolean | null | undefined | ((e: never) => void)>;
type Kid = Node | string | null | undefined | false;

/** `on…` keys become listeners, everything else an attribute. False, null and undefined are left off. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2), v as unknown as EventListener);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...kids.filter((k): k is Node | string => k !== null && k !== undefined && k !== false));
  return el;
}

/** Copy to the clipboard. False means the caller must show the words so they can be copied by hand. */
export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* no permission, or not a secure page */ }
  const box = h('textarea', { readonly: true, style: 'position:fixed;opacity:0;inset:0 auto auto 0' });
  box.value = text;
  document.body.append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* very old browser */ }
  box.remove();
  return ok;
}
export const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), Math.max(lo, hi));
