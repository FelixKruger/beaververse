// Who has to hear about whom, and how often. Town and valley are cut into squares; everybody in one square is sent the same words.
export const CELL = 32;
/** One tick of steps, in milliseconds. */
export const TICK = 80;
/** Metres. Closer than `close`: every tick. Closer than `middling`: every fourth. Everybody else: every two seconds, for the map and the arrows at the edge. */
export const NEAR = { close: 46, middling: 170 } as const;
export const RATE = { close: 1, middling: 4, far: 25 } as const;

export const cellOf = (x: number, z: number): number => (Math.floor(x / CELL) + 64) * 128 + Math.floor(z / CELL) + 64;
/** Metres between the nearest edges of two squares. Touching squares are zero apart. */
export function cellGap(a: number, b: number): number {
  const dx = Math.abs((a >> 7) - (b >> 7)), dz = Math.abs((a & 127) - (b & 127));
  return Math.hypot(Math.max(0, dx - 1), Math.max(0, dz - 1)) * CELL;
}
/** In how many ticks a square is told about another. */
export const rateOf = (gap: number): number => (gap < NEAR.close ? RATE.close : gap < NEAR.middling ? RATE.middling : RATE.far);
/** Is it time? Squares take turns, so the far ones never all come at once. */
export const due = (tick: number, rate: number, cell: number): boolean => (tick + cell * 7) % rate === 0;

/** How often a browser should send: every step beside others and at the pond, four steps in one message at a distance, a second's worth when nobody is near.
 * A message costs the town the same however many steps are in it. */
export const SEND = { close: 80, middling: 320, alone: 1000 } as const;
export function paceFor(x: number, z: number, nearest: number, now: number = SEND.close): number {
  // Leaving a ring takes a few metres more than entering it.
  const slack = (ms: number) => (now <= ms ? 8 : 0);
  if (Math.hypot(x, z) < 34 || nearest < NEAR.close + slack(SEND.close)) return SEND.close;
  return nearest < NEAR.middling + slack(SEND.middling) ? SEND.middling : SEND.alone;
}
/** The most steps one message may carry. */
export const STEPS_AT_ONCE = 16;
/** Further than this nobody is drawn, only the lantern they carry. */
export const SIGHT = 150;
