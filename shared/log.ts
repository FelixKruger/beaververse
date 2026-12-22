// A chewed log. Its shape is its sound: thin the middle and it drops, thin the ends and it climbs, as real bars do.

export const RINGS = 32;
export const WOODS = ['alder', 'birch', 'willow', 'cherry', 'spruce', 'driftwood'] as const;
/** D major pentatonic. Nothing can clash. */
export const SCALE = [38, 40, 42, 45, 47, 50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76, 78, 81] as const;

export interface LogShape {
  v: 1;
  /** Thickness at 32 places along the log, 20 to 100. */
  cut: number[];
  wood: number;
}

const BETA = 4.73004, SIGMA = 0.982502;
const mode = Array.from({ length: RINGS }, (_, i) => {
  const x = ((i + 0.5) / RINGS) * BETA;
  const w = Math.cosh(x) + Math.cos(x) - SIGMA * (Math.sinh(x) + Math.sin(x));
  const bend = Math.cosh(x) - Math.cos(x) - SIGMA * (Math.sinh(x) - Math.sin(x));
  return [w, bend] as const;
});

export const plainLog = (wood = 0): LogShape => ({ v: 1, cut: Array.from({ length: RINGS }, () => 100), wood });

/** Pitch relative to an uncut log, from the bending energy of its first ringing mode. */
export function pitchRatio(cut: readonly number[]): number {
  let stiff = 0, heavy = 0, stiff0 = 0, heavy0 = 0;
  for (let i = 0; i < RINGS; i++) {
    const d = (cut[i] ?? 100) / 100, [w, bend] = mode[i]!;
    stiff += d ** 4 * bend * bend; heavy += d * d * w * w;
    stiff0 += bend * bend; heavy0 += w * w;
  }
  return Math.sqrt(stiff / heavy / (stiff0 / heavy0));
}

/** The raw hum while you chew, as a MIDI number. An uncut log hums at D3. */
export function humOf(cut: readonly number[]): number {
  const steps = 12 * Math.log2(Math.max(0.2, pitchRatio(cut)));
  // Thinning the ends lifts a real bar only slightly. Ears want it to matter as much as thinning the middle.
  return 50 + steps * (steps > 0 ? 12 : 1.6);
}
/** The note it settles on once it is part of the ring. */
export function noteOf(cut: readonly number[]): number {
  const hum = humOf(cut);
  return SCALE.reduce((best, n) => (Math.abs(n - hum) < Math.abs(best - hum) ? n : best), SCALE[0] as number);
}

/** Bite at `place` (0 to 1 along the log). Neighbours smooth over, so it always looks turned and never broken. */
export function bite(shape: LogShape, place: number, depth: number, reach = 2.4): LogShape {
  const cut = shape.cut.map((d, i) => {
    const far = (i - place * (RINGS - 1)) / reach;
    // The outer ends stay thick enough to seat in the rim.
    const floor = i < 2 || i >= RINGS - 2 ? 82 : 24;
    return Math.max(floor, d - depth * Math.exp(-far * far));
  });
  return { ...shape, cut: cut.map((d, i) => Math.round((d * 0.86 + ((cut[i - 1] ?? d) + (cut[i + 1] ?? d)) * 0.07) * 10) / 10) };
}

export function readLog(raw: unknown): LogShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const { v, cut, wood } = raw as Record<string, unknown>;
  if (v !== 1 || !Array.isArray(cut) || cut.length !== RINGS || !Number.isInteger(wood) || (wood as number) < 0 || (wood as number) >= WOODS.length) return null;
  const clean: number[] = [];
  for (let i = 0; i < RINGS; i++) {
    const d = cut[i];
    if (typeof d !== 'number' || !Number.isFinite(d)) return null;
    clean.push(Math.round(Math.min(100, Math.max(i < 2 || i >= RINGS - 2 ? 82 : 20, d)) * 10) / 10);
  }
  return { v: 1, cut: clean, wood: wood as number };
}
