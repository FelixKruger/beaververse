// Changing a thing by hand before it is kept: tap a piece, and then colour it, drag it, make it bigger, copy it or take it away.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import { doubled, dyed, DYES, movedBy, pieceAt, sizedBy, without } from '../../shared/hand.ts';
import type { Thing } from '../../shared/thing.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { HAND as W } from '../ui/words.ts';
import type { Compose } from '../ui/contract.ts';
import type { Game } from './game.ts';

export interface Bench { thing: Thing; view: ThingView }

export class ByHand {
  private readonly g: Game;
  /** What is on the bench, a new version of it, and the paper that says what can be done. */
  private readonly bench: () => Bench | null;
  private readonly change: (t: Thing) => void;
  private readonly show: (c: Pick<Compose, 'title' | 'note' | 'choices' | 'swatches'>) => void;
  on = false;
  private picked: number | null = null;
  private outline: ThingView | null = null;
  private drag: { from: Vector3; plane: Plane; by: Vector3 } | null = null;
  private before: Thing[] = [];
  private readonly ray = new Raycaster();

  constructor(game: Game, bench: () => Bench | null, change: (t: Thing) => void, show: ByHand['show']) {
    this.g = game; this.bench = bench; this.change = change; this.show = show;
    const canvas = game.stage.gl.domElement;
    canvas.addEventListener('pointerdown', (e) => { if (this.on) { this.down(e); e.preventDefault(); } });
    canvas.addEventListener('pointermove', (e) => { if (this.on && this.drag) this.pull(e); });
    for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, () => { if (this.on && this.drag) this.drop(); });
  }

  start(): void { this.on = true; this.picked = null; this.before = []; this.paper(); }
  stop(): void { this.on = false; this.picked = null; this.drag = null; this.mark(); }

  private look(e: PointerEvent, into: Object3D): { from: Vector3; way: Vector3 } {
    this.ray.setFromCamera(new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), this.g.stage.camera);
    into.updateMatrixWorld(true);
    const inv = into.matrixWorld.clone().invert();
    return { from: this.ray.ray.origin.clone().applyMatrix4(inv), way: this.ray.ray.direction.clone().transformDirection(inv) };
  }
  private down(e: PointerEvent): void {
    const b = this.bench();
    if (!b) return;
    const { from, way } = this.look(e, b.view.group), hit = pieceAt(b.thing, [from.x, from.y, from.z], [way.x, way.y, way.z]);
    if (hit !== this.picked) { this.picked = hit; this.g.ears.ui(hit === null ? 'ghost' : 'open'); this.mark(); this.paper(); }
    if (hit === null) return;
    // It moves in the plane you are looking at, the way things do on a table seen from there.
    const at = b.view.group.localToWorld(new Vector3(...b.thing.parts[hit]!.p)), n = this.g.stage.camera.getWorldDirection(new Vector3()).negate(), plane = new Plane().setFromNormalAndCoplanarPoint(n, at), p = this.ray.ray.intersectPlane(plane, new Vector3());
    this.drag = p ? { from: p, plane, by: new Vector3() } : null;
  }
  private pull(e: PointerEvent): void {
    const b = this.bench(), d = this.drag;
    if (!b || !d || !this.outline) return;
    this.look(e, b.view.group);
    const p = this.ray.ray.intersectPlane(d.plane, new Vector3());
    if (!p) return;
    d.by.copy(b.view.group.worldToLocal(p)).sub(b.view.group.worldToLocal(d.from.clone()));
    this.outline.group.position.copy(b.view.group.localToWorld(d.by.clone()));
  }
  private drop(): void {
    const d = this.drag, b = this.bench(); this.drag = null;
    if (!d || !b || this.picked === null || d.by.length() < 0.02) { this.mark(); return; }
    this.take(movedBy(b.thing, this.picked, [d.by.x, d.by.y, d.by.z]));
  }

  /** A button on the paper. True if it was one of ours. */
  choose(id: string): boolean {
    if (!this.on) return false;
    const b = this.bench(), i = this.picked;
    if (id === 'undo') { const t = this.before.pop(); if (t) { this.picked = null; this.change(t); this.mark(); this.paper(); } return true; }
    if (!b || i === null) return ['big', 'small', 'copy', 'off'].includes(id);
    if (id.startsWith('c:')) this.take(dyed(b.thing, i, id.slice(2)));
    else if (id === 'big') this.take(sizedBy(b.thing, i, 1.18));
    else if (id === 'small') this.take(sizedBy(b.thing, i, 1 / 1.18));
    else if (id === 'copy') { const t = doubled(b.thing, i); if (t) this.picked = t.parts.length - 1; this.take(t); }
    else if (id === 'off') { const t = without(b.thing, i); if (t) this.picked = null; this.take(t); }
    else return false;
    return true;
  }
  private take(t: Thing | null): void {
    const b = this.bench();
    if (!t || !b) { this.g.ui.line(W.no, 4); this.mark(); return; }
    this.before.push(b.thing); if (this.before.length > 40) this.before.shift();
    this.change(t); this.g.ears.log(64 + (this.before.length % 5) * 2, this.g.p3(b.view.group.position), 0.35);
    this.mark(); this.paper();
  }
  /** The piece you have hold of is drawn round in chalk. */
  private mark(): void {
    if (this.outline) { this.outline.group.removeFromParent(); this.outline.dispose(); this.outline = null; }
    const b = this.bench(), q = this.picked === null ? null : b?.thing.parts[this.picked];
    if (!b || !q) return;
    const { limb: _, ...piece } = q, one = buildThing({ v: 1, kind: 'thing', name: 'piece', parts: [{ ...piece, z: piece.z.map((v) => v * 1.04 + 0.012) as typeof piece.z }], habits: [] }, { ghost: true });
    one.fill(0); b.view.group.updateMatrixWorld(true);
    one.group.position.copy(b.view.group.position); one.group.rotation.copy(b.view.group.rotation); this.g.stage.scene.add(one.group);
    this.outline = one;
  }
  tick(dt: number, beat: number): void { this.outline?.update(dt, beat); }
  private paper(): void {
    const undo = this.before.length ? [{ id: 'undo', label: W.undo, quiet: true }] : [], full = (this.bench()?.thing.parts.length ?? 0) >= 40;
    if (this.picked === null) this.show({ title: W.tap, note: W.tapMore, choices: [{ id: 'hand-done', label: W.done }, ...undo] });
    else this.show({ title: W.piece, note: W.pieceMore, swatches: DYES, choices: [{ id: 'hand-done', label: W.done }, { id: 'big', label: W.big, quiet: true }, { id: 'small', label: W.small, quiet: true }, ...(full ? [] : [{ id: 'copy', label: W.copy, quiet: true }]), { id: 'off', label: W.off, quiet: true }, ...undo] });
  }
}
