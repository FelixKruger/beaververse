// The seams between modules. Each part of the world is built by one function that returns a Part.
import type { Object3D } from 'three';
import type { Lamp } from './engine/stage.ts';
import type { P3 } from '../shared/plan.ts';

/** Something you bump into. Give `hw`/`hd` for a turned box, or only `r` for a round one. */
export interface Solid { x: number; z: number; y0: number; y1: number; r: number; hw?: number; hd?: number; yaw?: number }
/** Something you can stand on, above the ground: a ribbon along points, or a disc. */
export type Deck =
  | { kind: 'ribbon'; points: P3[]; width: number }
  | { kind: 'disc'; x: number; y: number; z: number; r: number; hole?: number };

export interface Part {
  group: Object3D;
  tick?: (dt: number, time: number) => void;
  lamps?: Lamp[];
  solids?: Solid[];
  decks?: Deck[];
  /** Too small or too busy to draw in the water's mirror. */
  unmirrored?: Object3D[];
}

/** Sounds the game asks for. The sound module makes them; nothing else touches WebAudio. */
export interface Ears {
  /** Must be called from inside a tap or key press, or browsers keep the world silent. */
  wake(): void;
  readonly awake: boolean;
  mute(on: boolean): void;
  /** Turn the pond's music down without turning the world off. */
  hush(on: boolean): void;
  /** Where the listener is and which way they look, once a frame. */
  listen(at: P3, forward: P3): void;
  /** Slow beds: 0 to 1 each. */
  beds(levels: { water?: number; falls?: number; night?: number; wind?: number; ride?: number; under?: number; tunnel?: number }): void;
  /** `when` is seconds from now, so notes can be booked early and land exactly on the beat. */
  log(midi: number, at: P3, strength: number, when?: number): void;
  bell(at: P3, strength: number, when?: number): void;
  slap(at: P3, strength: number, on: 'water' | 'wood' | 'ground'): void;
  splash(at: P3, size: number): void;
  /** The ring closing: a hiss that climbs until it lands. */
  closing(at: P3, seconds: number): void;
  whomp(at: P3, strength: number): void;
  roar(): void;
  chew(hum: number, depth: number): void;
  thunk(at: P3, strength: number): void;
  creak(at: P3, strength: number): void;
  step(at: P3, on: 'wood' | 'grass' | 'stone' | 'water', speed: number): void;
  voice(at: P3, mood: 'effort' | 'yelp' | 'happy' | 'huh' | 'sneeze' | 'hello'): void;
  companion(at: P3, mood: 'chirp' | 'think' | 'glad' | 'hello' | 'bye'): void;
  frog(at: P3): void;
  ui(kind: 'tap' | 'open' | 'close' | 'yes' | 'ghost'): void;
  /** The tree answering when a ring is raised. */
  chord(strength: number): void;
}
