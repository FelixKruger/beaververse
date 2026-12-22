// Private Markdown, with revisions so an offline edit never overwrites an unseen one.
export const NOTE_LIMITS = { count: 300, letters: 8000, bytes: 400_000 } as const;
export interface Note { id: string; title: string; text: string; rev: number; at: number; by: string; /** Written by an agent. */ agent?: true }
export interface Notebook { rev: number; notes: Note[]; undo: { id: string; before: Note | null; after: number; /** The person's own last version, kept until they write it again. */ own?: true }[]; agent: boolean }
export type NoteEdit = { action: 'put'; id: string; title: string; text: string; base: number } | { action: 'delete' | 'undo'; id: string; base: number };
export const emptyNotebook = (): Notebook => ({ rev: 0, notes: [], undo: [], agent: false });
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
export function checkNotebook(b: Notebook): void {
  if (b.notes.length > NOTE_LIMITS.count || bytes(b) > NOTE_LIMITS.bytes) throw new Error('The notebook is full. Download it, or clear a few notes.');
  for (const n of b.notes) if (!/^[a-zA-Z0-9_-]{1,80}$/.test(n.id) || !n.title.trim() || n.title.length > 100 || /[\[\]#|/\\:*?"<>\x00-\x1f]/.test(n.title) || /[. ]$/.test(n.title) || n.title.startsWith('.') || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(n.title) || n.text.length > NOTE_LIMITS.letters) throw new Error('Use a short title and no more than 8,000 letters.');
  if (new Set(b.notes.map(n => n.title.toLowerCase())).size !== b.notes.length) throw new Error('There is already a note with that title.');
}
export const links = (text: string): string[] => [...new Set([...text.matchAll(/\[\[([^\]\n|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map(m => m[1]!))];
const recent = (undo: Notebook['undo']): Notebook['undo'] => undo.filter((u, i) => i >= undo.length - 8 || u.own);
export function editNotebook(book: Notebook, op: NoteEdit, by: string, at: number, conflictId: string, agent = false): Notebook {
  const b: Notebook = JSON.parse(JSON.stringify(book)), old = b.notes.find(n => n.id === op.id);
  if (!op || !['put', 'delete', 'undo'].includes(op.action) || typeof op.id !== 'string' || !Number.isInteger(op.base)) throw new Error('That note change is unreadable.');
  if (op.action === 'undo') {
    const i = b.undo.findLastIndex(u => u.id === op.id), u = b.undo[i];
    if (!u || (old?.rev ?? 0) !== op.base || (old?.rev ?? 0) !== u.after) throw new Error('This note changed again. Open it before undoing.');
    b.undo.splice(i, 1); b.notes = b.notes.filter(n => n.id !== op.id); b.rev++;
    if (u.before) b.notes.push({ ...u.before, rev: b.rev });
    // The step before this one now follows from what stands here, so undoing can go on.
    const earlier = b.undo.findLast(q => q.id === op.id); if (earlier) earlier.after = u.before ? b.rev : 0;
    if(old && u.before && old.title!==u.before.title)for(const n of b.notes){const text=n.text.replace(/\[\[([^\]\n|#]+)([^\]]*)\]\]/g,(all,target:string,rest:string)=>target.toLowerCase()===old.title.toLowerCase()?`[[${u.before!.title}${rest}]]`:all);if(text!==n.text){n.text=text;n.rev=b.rev;}}
  } else {
    const stale = (old?.rev ?? 0) !== op.base;
    if (stale && op.action === 'delete') throw new Error('This note changed. Open it before deleting.');
    const id = stale ? conflictId : op.id;
    if (op.action === 'put' && (typeof op.title !== 'string' || typeof op.text !== 'string')) throw new Error('A note needs a title and words.');
    b.rev++;
    if (!agent) for (const u of b.undo) if (u.id === id) delete u.own;
    b.undo.push({ id, before: stale ? null : old ?? null, after: op.action === 'delete' ? 0 : b.rev, ...(agent && !stale && old && !old.agent ? { own: true as const } : {}) });
    b.undo = recent(b.undo);
    b.notes = b.notes.filter(n => n.id !== id);
    if (op.action === 'put') {
      let title = op.title.trim();
      if (stale) { let n = 1; while (b.notes.some(q => q.title.toLowerCase() === `${title} (${n})`.toLowerCase())) n++; title = `${title} (${n})`; }
      b.notes.push({ id, title, text: op.text, rev: b.rev, at, by, ...(agent ? { agent: true as const } : {}) });
      if (old && !stale && old.title !== title) {
        for (const n of b.notes) {
          const changed = n.text.replace(/\[\[([^\]\n|#]+)([^\]]*)\]\]/g, (all, target: string, rest: string) => target.toLowerCase() === old.title.toLowerCase() ? `[[${title}${rest}]]` : all);
          if (changed !== n.text) { b.undo.push({ id: n.id, before: { ...n }, after: b.rev }); n.text = changed; n.rev = b.rev; }
        }
        b.undo = recent(b.undo);
      }
    }
  }
  checkNotebook(b); return b;
}
