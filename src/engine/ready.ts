// Slow shapes are carved in a worker while you hold the log. Whoever needs one asks here first.
import { BufferAttribute, BufferGeometry } from 'three';

type Packed = { attributes: [name: string, array: Float32Array | Uint16Array | Uint8Array | Int8Array, size: number, normalized: boolean][]; index: Uint32Array | Uint16Array | null };
const shapes = new Map<string, BufferGeometry>();

/** The carved shape if the worker finished it, otherwise carve it now. */
export function ready(name: string, carve: () => BufferGeometry): BufferGeometry {
  return takeCarving(name) ?? carve();
}

export function takeCarving(name: string): BufferGeometry | undefined {
  const hit = shapes.get(name);
  shapes.delete(name);
  return hit;
}

export function pack(g: BufferGeometry): [Packed, Transferable[]] {
  const attributes = Object.entries(g.attributes).map(([k, a]) => [k, a.array, a.itemSize, a.normalized] as Packed['attributes'][number]), index = (g.index?.array ?? null) as Packed['index'];
  return [{ attributes, index }, [...attributes.map((a) => a[1].buffer as ArrayBuffer), ...(index ? [index.buffer as ArrayBuffer] : [])]];
}
function unpack(p: Packed): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, array, size, normalized] of p.attributes) g.setAttribute(name, new BufferAttribute(array, size, normalized));
  if (p.index) g.setIndex(new BufferAttribute(p.index, 1));
  return g;
}

export type Job = { name: string; args: number[]; hand?: 0 | 1 };
/** Start carving. Each promise settles when that shape can be used; failing is fine, it is carved on the spot instead. */
export function carveAhead(jobs: Job[]): Map<string, Promise<void>> {
  const waits = new Map<string, Promise<void>>();
  try {
    // Two hands: the trunk alone takes as long as everything else together.
    const hands = [0, 1].map(() => new Worker(new URL('./carver.js', import.meta.url), { type: 'module' }));
    jobs.forEach((job, i) => {
      const hand = hands[job.hand ?? (i === 0 ? 0 : 1)]!;
      waits.set(job.name, new Promise((ok) => {
        const hear = (e: MessageEvent<{ name: string; shape: Packed | null }>) => { if (e.data.name !== job.name) return; hand.removeEventListener('message', hear); if (e.data.shape) shapes.set(job.name, unpack(e.data.shape)); ok(); };
        hand.addEventListener('message', hear);
        hand.addEventListener('error', () => ok());
        hand.postMessage(job);
      }));
    });
    void Promise.all(waits.values()).then(() => hands.forEach((h) => h.terminate()));
  } catch { /* no workers here */ }
  return waits;
}
