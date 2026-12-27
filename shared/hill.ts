// The old lake has one more shore. It takes the hill a day to follow it.
// Metres, +z towards the nose. Only the town clock is in milliseconds.
import { groundHeight } from './plan.ts';
import { clamp, lerp, smoothstep as ease } from './noise.ts';

export const ROUND = 2400000;
const TAU = 2 * Math.PI, LEG = 352, RISE = 20, FIRST_LIGHT = 2208;
const wrap = (t: number, period: number) => ((t % period) + period) % period;
interface Point { x: number; z: number }
interface Frame extends Point { yaw: number }
export interface Foot extends Frame {
  y: number; lift: number; age: number; target: Point; swing: number;
}
export interface Hill extends Frame {
  y: number; time: number; awake: number; walking: boolean; breath: number; blink: number;
  feet: Foot[]; root: number; beat: number; bed: number; since: number;
}
export function world(h: Frame, x: number, z: number): Point {
  const s = Math.sin(h.yaw), c = Math.cos(h.yaw);
  return { x: h.x + c*x + s*z, z: h.z - s*x + c*z };
}
export function local(h: Frame, p: Point): Point {
  const s = Math.sin(h.yaw), c = Math.cos(h.yaw), x = p.x-h.x, z = p.z-h.z;
  return { x: c*x - s*z, z: s*x + c*z };
}

// A few seconds to gather speed at each end. The last foothold of a leg
// is also the first of the next, even if the page was asleep for the nap.
function route(t: number): Frame {
  const u = wrap(t, LEG), ramp = 14;
  const d = u < ramp ? u*u/(2*ramp) : u > LEG-ramp ? LEG-ramp-(LEG-u)**2/(2*ramp) : u-ramp/2;
  const a = -.68 + (Math.floor(t/LEG) + d/(LEG-ramp)) * TAU/3;
  return { x: -4 + 49*Math.sin(a), z: 352 - 49*Math.cos(a), yaw: Math.PI/2-a };
}
export const BEDS = [0, 1, 2].map(i => route(i * LEG));
export const HIPS = [[7,-9], [7,8], [-7,-9], [-7,8]] as const;

function plant(i: number, t: number) {
  const h = route(wrap(t, LEG*3)), p = world(h, HIPS[i][0], HIPS[i][1]);
  return { ...p, y: groundHeight(p.x, p.z), yaw: h.yaw };
}
function foot(t: number, i: number): Foot {
  // Hind then fore. Each paw swings for six seconds, then bears weight
  // for twenty-six. Plant at the midpoint of the coming stance.
  const phase = wrap(t - 8*i, 32), start = Math.floor((t - 8*i)/32)*32 + 8*i;
  const a = plant(i, start - 13), b = plant(i, start + 19);
  const swing = clamp((phase - 1)/6), k = ease(0, 1, swing);
  const x = lerp(a.x,b.x,k), z = lerp(a.z,b.z,k), lift = 2.7*Math.sin(Math.PI*swing)**2;
  const yaw = a.yaw + k*Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
  const y = swing === 1 ? b.y : swing === 0 ? a.y : Math.max(groundHeight(x,z), lerp(a.y,b.y,k)) + lift;
  return { x, y, z, yaw, lift: swing === 1 ? 0 : lift, age: wrap(phase-7,32), swing, target: b };
}
const height = (p: Point) => groundHeight(p.x,p.z);
// The river bank has sharp ledges. A forty-five metre body averages
// them over its stride, even though each individual foot follows them.
function level(t:number):number {
  const h=route(t);
  return Math.max((2*height(h)+height(world(h,0,14))+height(world(h,0,-14)))/4, height(world(h,0,22))-2.3);
}
export function hillAt(now: number): Hill {
  const time = wrap(now, ROUND)/1000, day = wrap(time-FIRST_LIGHT,2400);
  const bed = Math.floor(day/800), since = day - 800*bed;
  const awake = ease(0,RISE,since) * (1-ease(RISE+LEG,RISE*2+LEG,since));
  const t = bed*LEG + clamp(since-RISE,0,LEG), h = route(t), beat = t%8;
  const walking = since >= RISE && since < RISE+LEG;
  const breath = Math.sin(time*TAU/16), blink = 1-ease(.09,.63,Math.abs(time%24-9));
  const mark = t-t%8, u = (t-mark)/8;
  const floor = lerp(level(mark),level(mark+8),u);
  const weight = Math.sin(beat*Math.PI/4);
  // Tuck the rim into the low side of the bank too, so the last
  // metre of the sleeping flank is a slope instead of a ledge.
  const y = floor - (1-awake)*14.4 + (.24-.10*awake)*breath - .26*weight;
  return { ...h, y, time, bed, since, beat, awake, walking, breath, blink,
    root: height(world(h,24,0)), feet: HIPS.map((_,i)=>foot(t,i)) };
}

// Top skin, also used to grow the wood. An indentation takes the pond.
// The long root goes all the way down, even on the high side of the bank.
export const pondRadius = (x:number,z:number) => Math.hypot((x+2)/3.35, (z-1)/2.5);
export function moss(x: number, z: number): number {
  const r = Math.hypot(x/15,z/19);
  const lumps = .33*Math.sin(x*.65+z*.37)+.22*Math.cos(z*.9)-.13*Math.sin(x*1.2-z*.3);
  return 24 - 15*ease(.32,1.08,r) + lumps*ease(.35,.84,r) - .52*(1-ease(.78,1.13,pondRadius(x,z)));
}
export const rootTop = (x:number, bottom:number) => lerp(moss(8,0), bottom, (x-8)/16);
export function back(h: Hill, x: number, z: number): number {
  let y = Math.hypot(x/15,z/19) <= 1 ? moss(x,z) : -Infinity;
  if (x >= 8 && x <= 24 && Math.abs(z) <= 1.35) y = Math.max(y, rootTop(x,h.root-h.y));
  if (z>11 && z<=27) {
    const skull = 1-(x/6.8)**2-((z-18)/7.3)**2, snout = 1-(x/4.6)**2-((z-23)/4.5)**2;
    if (skull>=0) y = Math.max(y, 8.7+6.4*Math.sqrt(skull));
    if (snout>=0) y = Math.max(y, 7.15+3.9*Math.sqrt(snout));
  }
  return h.y + y;
}
export function hillFloor(h: Hill, p: Point): number {
  if (Math.abs(p.x-h.x)>29 || Math.abs(p.z-h.z)>29) return -Infinity;
  const q = local(h,p);
  return back(h,q.x,q.z);
}

/** Move in the hill's frame while feet are down. The next walking step
 * is still in the camera's frame. No velocity or integration drift. */
export function ride(from: Hill, to: Hill, p: Point & {y:number}, yaw: number): number {
  const q = local(from,p);
  if (Math.abs(back(from,q.x,q.z)-p.y) > .18) return yaw;
  const next = world(to,q.x,q.z);
  p.x = next.x; p.z = next.z; p.y = back(to,q.x,q.z);
  return yaw + Math.atan2(Math.sin(to.yaw-from.yaw),Math.cos(to.yaw-from.yaw));
}

/** Clear the landing before the foot gets there. Below the folding
 * belly the last draught of air carries a visitor out into the light. */
export function breeze(h: Hill, p: Point & {y:number}, dt: number): void {
  if (!h.awake || Math.abs(p.x-h.x)>31 || Math.abs(p.z-h.z)>31 || p.y>=h.y+16) return;
  const q = local(h,p), r = Math.hypot(q.x/15,q.z/19);
  if (Math.abs(back(h,q.x,q.z)-p.y)<.6) return;
  if (!h.walking && h.since >= RISE+LEG && r<1.08) {
    const v = world(h, q.x || .01, q.z);
    const d = Math.hypot(v.x-h.x,v.z-h.z);
    p.x += (v.x-h.x)/d*dt*3.1; p.z += (v.z-h.z)/d*dt*3.1;
  }
  for (const f of h.feet) {
    for (const c of [f.target,f]) {
      const x = p.x-c.x, z = p.z-c.z, d = Math.hypot(x,z);
      if (d >= 5.7) continue;
      const k = Math.min(5.7-d, (5.7-d)*dt*1.7);
      p.x += (d ? x/d : 1)*k; p.z += (d ? z/d : 0)*k;
    }
  }
}
