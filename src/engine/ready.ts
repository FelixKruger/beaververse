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
type Order = Job & { ok(shape: BufferGeometry | null): void };
type Hand = { worker: Worker; orders: Order[] };
/** Two hands, kept while there is work and for a while after, because hiring one again costs more than keeping it. */
const hands: (Hand | null)[] = [null, null];
const orders: Order[] = [];
let idle: ReturnType<typeof setTimeout> | undefined;

function hire(n: 0 | 1): Hand {
  const worker = new Worker(new URL('./carver.js', import.meta.url), { type: 'module' }), hand: Hand = { worker, orders: [] };
  worker.addEventListener('message', (e: MessageEvent<{ name: string; shape: Packed | null }>) => {
    const i = hand.orders.findIndex((o) => o.name === e.data.name);
    if (i >= 0) hand.orders.splice(i, 1)[0]!.ok(e.data.shape && unpack(e.data.shape));
    handOut();
  });
  worker.addEventListener('error', () => { hands[n] = null; for (const o of hand.orders.splice(0)) o.ok(null); handOut(); });
  return hands[n] = hand;
}
/** Each hand holds one shape and has the next one lying ready. Whatever is wanted soon can still go before the rest. */
function handOut(): void {
  for (const full of [1, 2]) for (const n of [0, 1] as const) if ((hands[n]?.orders.length ?? 0) < full) {
    const i = orders.findIndex((o) => (o.hand ?? n) === n);
    if (i < 0) continue;
    const [order] = orders.splice(i, 1) as [Order], hand = hands[n] ?? hire(n);
    hand.orders.push(order);
    hand.worker.postMessage({ name: order.name, args: order.args });
  }
  clearTimeout(idle);
  if (hands.every((h) => !h?.orders.length)) idle = setTimeout(() => { hands.forEach((h) => h?.worker.terminate()); hands.fill(null); }, 30_000);
}

/** Have one shape carved by whichever hand is free. Null means it could not be done there, so carve it here. */
export function carved(job: Job, soon = false): Promise<BufferGeometry | null> {
  return new Promise((ok) => {
    if (typeof Worker === 'undefined') { ok(null); return; }
    orders[soon ? 'unshift' : 'push']({ ...job, ok });
    try { handOut(); } catch { for (const o of orders.splice(0)) o.ok(null); }
  });
}
/** Start carving. Each promise settles when that shape can be used; failing is fine, it is carved on the spot instead. */
export function carveAhead(jobs: Job[]): Map<string, Promise<void>> {
  // The trunk alone takes as long as everything else together, so it gets a hand to itself.
  return new Map(jobs.map((job, i) => [job.name, carved({ ...job, hand: job.hand ?? (i === 0 ? 0 : 1) }).then((shape) => { if (shape) shapes.set(job.name, shape); })]));
}
