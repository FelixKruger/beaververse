// What stands over a light in town: the name people know their AI by, or one it chose itself.
import { aiNamed, hueFor } from '../shared/ais.ts';
import { readName } from '../shared/words.ts';

export interface Form { wings: number; hue: number; beat: number }

/** What a program calls itself, cut down to what may hang over a head in town. "Claude Code (nearly)" is Claude Code. */
export function agentName(label: string): string {
  const plain = label.replace(/\s*\([^()]*\)\s*$/u, ' ').trim(), known = aiNamed(plain.replace(/_/g, ' '));
  if (known) return known.name;
  const name = readName([...plain.replace(/[^\p{L}\p{M}' .-]+/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, 20).join('').replace(/[^\p{L}]+$/u, ''));
  return name.ok && name.name.toLowerCase() !== 'nearly' ? name.name : 'An agent';
}
/** A look for a light that did not choose one, always the same for the same name. */
export const plainForm = (name: string): Form => ({ wings: 4, hue: hueFor(name), beat: 4 });
