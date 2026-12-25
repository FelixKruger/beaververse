// The far valley, seen and stood on. It is fetched after the town is up, so nobody waits for it at the gate.
import { Group, Mesh, ShaderMaterial } from 'three';
import type { Vector3 } from 'three';
import { quality } from '../engine/quality.ts';
import type { Stage } from '../engine/stage.ts';
import type { Walk } from '../engine/walk.ts';
import { Patches } from './patch.ts';
import { allPatches } from './patches/index.ts';
import { Places } from './patches/places.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { auroraAt, bankAt, lakeLevel, zoneAt, zonesAt } from '../../shared/wilds.ts';
import { inTurn, sliced } from '../engine/slices.ts';

import { banks, spray } from './banks.ts';
import { woods } from './wood.ts';
import { riverSteps } from './river.ts';
import { valleyMaps } from '../engine/land.ts';
import type { ZoneId } from '../../shared/wilds.ts';

import { clouds, mood, weather } from './air.ts';
import { earth } from './earth.ts';
import { Kit } from '../engine/kit.ts';
import { makeRidges } from '../engine/sky.ts';
import { TREE, damPoint } from '../../shared/plan.ts';

/** The familiar bite and a few windows survive long after the town is too far away to visit. */
function* skyline(): Generator<void, Mesh> {
  const k = new Kit(91), wood = { color: '#713d2a' }, leaf = { color: '#456643' };
  const { x, z } = TREE;
  k.log([x,0,z],[x,16,z],7,2,wood);
  k.log([x,16,z],[x,34,z],2,6,wood);
  for(let i=0; i<14; i++) k.rock(x+k.r(-10,10),k.r(29,40),z+k.r(-9,9),8,7,8,leaf,4);
  for(let i=-10; i<10; i++) {
    yield;
    k.beam(damPoint(i*.16,42,5),damPoint((i+1)*.16,42,5),5,18,wood,0,0);
    const [a,,b] = damPoint(i*.16,33);
    k.rock(a,3,b,5,k.r(5,11),5,leaf,3);
    k.rock(a,6,b+4,1,.9,1,{kind:'glow',color:'#ffbc56',glow:9},3);
  }
  return new Mesh(k.build(), new ShaderMaterial({
    vertexColors: true, uniforms: U, defines: { LAMPS: quality.lamps },
    vertexShader: `attribute vec4 aSurf; varying vec3 p, tint; varying float lamp;
      void main(){ p=position; tint=color; lamp=aSurf.z; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `${GLSL_WORLD} varying vec3 p,tint; varying float lamp;
      void main(){
        vec3 c=air(tint*(uSunCol*.14+uSkyMid*.46),p,cameraPosition);
        gl_FragColor=vec4(c+tint*lamp*uNight,1.);
      }`,
  }));
}

export class Wilds {
  readonly group = new Group();
  readonly places=new Places();
  patches!: Patches;
  built = false;
  private fill = 0;
  get lakeFill() { return this.fill; }
  /** The shared clock can drive the rise without rebuilding a single triangle. */
  setLake(fraction: number): void {
    if (!Number.isFinite(fraction)) return;
    this.fill = Math.min(1,Math.max(0,fraction));
    this.places.fill=this.fill;
    valleyMaps.uLake.value = lakeLevel(this.fill);
  }

  onEnter?: (zone: ZoneId) => void;
  private visited = new Set<ZoneId>();
  private breath = 0;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  readonly auroraAt = auroraAt;
  private snow!: ReturnType<typeof weather>;
  private sea!: ReturnType<typeof clouds>;
  /** Zoom only. Turning the camera cancels the sweep, as does a preference for steady views. */
  vista(dt: number, cancel: boolean): number {
    this.breath = cancel || this.reduced.matches ? 0 : Math.max(0, this.breath-dt);
    return 1-.115*Math.sin(Math.PI*this.breath/2.8)**2;
  }

  beds(x: number, z: number) {
    const w = zonesAt(x,z), river = Math.max(0,1-Math.max(0,bankAt(x,z))/30);
    return { water: .08+.52*river+.24*w.sogwood, falls: river*(w.drop+.46*w.redleaf), wind: .16+.64*w.windysteps+.27*w.whitetooth };
  }
  private distant!: Mesh;
  private trees!: Awaited<ReturnType<typeof woods>>;
  private land!: Awaited<ReturnType<typeof earth>>;

  async build(stage: Stage, walk: Walk): Promise<void> {
    const patches=await inTurn(() => allPatches(this.places));
    this.land = await earth(this.group,stage.focus,patches.filter(p=>p.carve).map(p=>p.id));
    this.land(stage.focus);
    this.trees = await woods(this.group,stage.gl,walk);
    this.trees(stage.focus);
    await sliced(this.setting());
    stage.afterHour = () => { if (valleyMaps.uValley.value) mood(stage,stage.focus); };
    this.patches = new Patches(stage, walk, patches);
    this.group.add(this.patches.group);
    await stage.prepare(this.group);
    this.built = true;
  }
  /** Everything between the ground and the sky that nobody can walk up to. */
  private *setting(): Generator<void> {
    this.distant = yield* skyline();
    this.distant.visible = false;
    yield;
    const ridges = new Group(); ridges.name = 'ridges';
    for (const ring of [{radius: 515, height: 110, seed: 31, color:'#537682'}, {radius:580,height:158,seed:9,color:'#687598'}]) {
      ridges.add(...makeRidges([ring]).children);
      yield;
    }
    ridges.position.z = 255;
    // Leave the south end open to the sky.
    for(const ring of ridges.children as Mesh[]) {
      const g=ring.geometry, a=g.getAttribute('position');
      for(let i=0;i<a.count;i++) a.setY(i,a.getY(i)-320*Math.max(0,a.getZ(i)/520));
    }
    yield;
    const water = yield* riverSteps();
    yield;
    const high = clouds(false);
    yield;
    this.sea = clouds(true);
    this.snow = weather();
    yield;
    const mist = spray();
    yield;
    this.group.add(this.distant,water,ridges,high,this.sea,this.snow.mesh,mist,yield* banks());
  }
  tick(at: Vector3, dt: number, time: number): void {
    this.distant.visible = at.x*at.x + at.z*at.z >= 185*185;
    if(at.z > 70) {
      const zone = zoneAt(at.x,at.z);
      if(zone && !this.visited.has(zone)) {
        this.visited.add(zone);
        this.breath = 2.8;
        this.onEnter?.(zone);
      }
    }
    this.snow.focus(at);
    this.sea.visible = at.z > 315;
    this.trees(at);
    this.land(at);
    this.places.at.copy(at);
    this.patches.tick(at,dt,time);
  }
}
