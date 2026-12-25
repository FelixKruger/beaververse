// Everything that crosses the wire between a browser and a room. The same room runs on the server and, alone, in the browser.
import type { FolkView } from './folk.ts';
import type { Flop } from './flop.ts';
import type { Isle, Placed } from './isle.ts';
import type { LogShape } from './log.ts';
import type { Arrival, Ripple, Stump, Wave } from './pond.ts';
import type { Thing } from './thing.ts';
import type { EarthPatch } from './earth.ts';
import type { PulseBatch } from './pulse.ts';

export const PROTOCOL = 3;

export const MODES = ['stand', 'walk', 'run', 'swim', 'air', 'flail', 'flop', 'ride', 'hold', 'rear', 'slap', 'sit', 'chew', 'carry', 'shove', 'wave', 'shake', 'dizzy',
  // Out in the valley: on the belly, slipping back down a face, rolling to a stop, under a leaf, sitting in a sling, thrown by one, carried by a cloud.
  'slide', 'slip', 'roll', 'glide', 'nest', 'fling', 'drift',
  // Flat on the planks, and sitting on something that may go anywhere.
  'lie', 'lounge',
  // Sitting on a hole in the dam.
  'plug',
  // Hanging from a thread by the teeth, and leaning over the valley in the nest with a paw in it.
  'hook', 'lean'] as const;
export type Mode = (typeof MODES)[number];
/** Things you can say to strangers. Friends who came by your link can type. */
export const PHRASES = ['Hello!', 'Come with me', 'Slap when I land', 'Again!', 'Look at this', 'Nice one', 'Thank you', 'Shall we make something?', 'I have to go. Bye!', 'Ha!'] as const;

/** One step on the way: how long ago, where, which way, how. */
export type Step = [ms: number, x: number, y: number, z: number, yaw: number, mode: Mode, vy: number, pitch: number];

export interface Coat { fur: number; scarf: string; hat: string | null }
export interface Person { id: string; name: string; coat: Coat; at: [number, number, number]; yaw: number; mode: Mode; companion: Companion | null; /** The island they are on, or nothing while they are in town. */ place?: string | null; /** Their page is asleep, and their AI is still here. */ naps?: true }
/** A flying light. `live` only while a real agent is connected. */
export interface Companion { name: string; wings: number; hue: number; beat: number; live: boolean; owner: string }

/** `by` is always a person's id (or 'river'). `maker` is the name to show, filled in by the room, because the maker is often not here. */
export interface RimLog { id: string; slot: number; log: LogShape; by: string; mark: number; at: number; plain?: boolean; maker?: string }
/** A finished ring, hoisted up to splint the tree. */
export interface Band { n: number; logs: RimLog[]; at: number }
/** Something standing in an open spot in town. */
export interface TownThing { id: string; spot: string; thing: Thing; by: string; mark: number; at: number; from?: string; /** How it was made, if it was kept with it, and the AI that helped. */ how?: 'words' | 'ai' | 'hands'; ai?: string; rings: { by: string; mark: number; maker?: string }[]; state: 'shown' | 'waiting'; maker?: string }
export interface Wish { id: string; spot: string | null; text: string; by: string; at: number; state: 'waiting' | 'building' | 'built' | 'not-this-time'; note?: string; public?: true; paws?: number; backed?: boolean }
/** What an agent suggests to its own person. Nothing exists until they say yes. */
export interface Offer { id: string; what: 'log' | 'thing' | 'hat' | 'isle'; slot?: number; spot?: string; log?: LogShape; thing?: Thing; isle?: Partial<Isle>; island?: string; why: string }
/** What happened to things you made, since you were last here. Only ever true events. */
export interface News { kind: 'answered' | 'raised' | 'changed' | 'hung' | 'thrown' | 'built' | 'visited'; at: number; text: string; go?: [number, number, number] }

export type ToRoom =
  | ({ t: 'quest' } & import('./quest-room.ts').QuestAct)
  | ({ t: 'home'; travel?: boolean } & import('./home-room.ts').HomeAction)
  | ({ t: 'leak' } & import('./leak-room.ts').LeakAction)
  | { t: 'chat-show'; yes: boolean }
  | { t: 'chat-report'; id: string }
  | { t: 'meet-hide'; id: string }
  | { t: 'meet-report'; id: string }
  | { t: 'meet-go'; to: string }
  | { t: 'meet-wave'; to: string }
  | { t: 'meet-slap' }
  | { t: 'meet-card'; flop: number; n: number }
  | PulseBatch
  | { t: 'pulse-off' }
  | { t: 'wish-paw'; id: string }
  | { t: 'folk'; what: 'talk' | 'hide' | 'tag' | 'stop'; text?: string }
  | { t: 'hello'; v: number; key: string | null; name: string | null; coat: Coat | null; room: string | null; hidden?: string[]; chat?: boolean; /** The code of a "Come to me" link. */ come?: string | null }
  /** A paw in the valley, from the nest. Without a place, it is out again. */
  | { t: 'reach'; x?: number; z?: number; press?: number; puff?: number; lean?: number; /** Held out open, this high. */ y?: number }
  | { t: 'gust'; x: number; z: number; a: number; power: number }
  /** The paw of my own giant, while it holds me. Without a place it has gone. */
  | { t: 'palm'; x?: number; y?: number; z?: number; yaw?: number }
  | { t: 'move'; at: [number, number, number]; yaw: number; mode: Mode; vy: number; pitch?: number }
  /** Several steps in one message, oldest first. `ms` is how long ago each one was. A message costs the town the same however many steps are in it. */
  | { t: 'path'; p: Step[] }
  /** Make a link that brings somebody to where you stand. The browser picks the code, so that it can be shared in the same tap. It ends after a day. */
  | { t: 'come-here'; code: string }
  /** Came by such a link, and is ready to be put down. */
  | { t: 'come-go' }
  | { t: 'slap'; stump: Stump | null; x: number; z: number; beat: number; hold: number; off: number }
  | { t: 'log'; slot: number; log: LogShape }
  | { t: 'thing'; spot: string; thing: Thing; from?: string; how?: 'words' | 'ai' | 'hands' }
  | { t: 'plonk-hat'; thing: Thing }
  | { t: 'undo'; id: string }
  | { t: 'wish'; spot: string | null; text: string; share?: boolean }
  | { t: 'phrase'; n: number }
  | { t: 'say'; text: string; to?: string }
  | { t: 'paw'; to: string; yes?: boolean; letGo?: boolean }
  | { t: 'coat'; coat: Coat; name: string | null }
  | { t: 'report'; id: string }
  | { t: 'agent-invite' }
  | { t: 'agent-mine'; yes: boolean }
  | { t: 'agent-home' }
  | { t: 'agent-remember' }
  | { t: 'agent-tell'; text: string; pointing: string | null }
  | { t: 'agent-allow'; meet: boolean }
  | { t: 'offer-answer'; id: string; yes: boolean }
  | { t: 'isle-save'; isle: Isle; id?: string; base?: number }
  | { t: 'isle-earth'; id: string; patch: EarthPatch }
  | { t: 'isle-act'; action: 'new' | 'copy' | 'rename' | 'delete' | 'restore' | 'door'; id?: string; isle?: Isle; name?: string; door?: Isle['door'] }
  /** Gone to an island, or back in town. Friends in the same room are sent the island itself, so they can follow. */
  | { t: 'place'; where: string | null; isle?: Isle }
  | { t: 'isle-link'; repo: string; id?: string }
  | { t: 'ping'; at: number };

export type ToYou =
  | ({ t: 'quest' } & import('./quest-room.ts').QuestNews)
  | import('./home-room.ts').HomeNotice
  | { t: 'home-land'; at: [number, number, number]; yaw: number }
  | import('./leak-room.ts').LeakNews
  | import('./chat.ts').ChatUpdate
  | { t: 'made'; entries: import('./contributions.ts').Made[]; empty: string[] }
  | { t: 'meet-trip'; to: string; where: string | null; at: [number, number, number]; yaw: number; isle?: Isle }
  | { t: 'meet-pair'; with: string | null }
  | { t: 'meet-coming'; by: string }
  | { t: 'meet-wave'; by: string; to: string; returned: boolean }
  | { t: 'meet-high'; by: string; to: string; at: [number, number, number] }
  | { t: 'meet-judge'; flop: number; until: number }
  | { t: 'meet-card'; by: string; diver: string; flop: number; n: number }
  | { t: 'presence'; count: number; lastLeft: number | null }
  | { t: 'folk'; folk: FolkView[] }
  | { t: 'folk-answer'; who: number; text: string; ai: boolean }
  | { t: 'welcome'; you: Person; key: string; room: string; friends: boolean; zero: number; now: number; people: Person[]; rim: RimLog[]; bands: Band[]; things: TownThing[]; hat: TownThing | null; waves: Wave[]; wishes: Wish[]; isles: IsleCard[]; isle: Isle | null; own: OwnIsle[]; removed: RemovedIsle | null; news: News[]; logs: number }
  | { t: 'join'; person: Person }
  | { t: 'leave'; id: string }
  /** `ago` is how old the step already was when it was sent, in milliseconds. */
  /** Somebody at the nest has a paw in the valley. Without a place, it has been taken out. */
  | { t: 'reach'; id: string; x?: number; z?: number; press?: number; puff?: number; lean?: number; y?: number }
  /** Somebody up there has blown. */
  | { t: 'palm'; id: string; x?: number; y?: number; z?: number; yaw?: number }
  | { t: 'gust'; by: string; x: number; z: number; a: number; power: number }
  | { t: 'moves'; m: [id: string, x: number, y: number, z: number, yaw: number, mode: number, vy: number, pitch?: number, ago?: number][] }
  /** How often to send steps, in milliseconds: often beside others, seldom when nobody is near. */
  | { t: 'pace'; every: number }
  /** Who the link you came by belongs to, and where it leads. `here` is whether they still are. */
  | { t: 'come-to'; name: string; spot: import('./where.ts').Spot; here: boolean }
  | { t: 'flops'; flop: Flop | null; best: Flop[]; dusk?: boolean }
  | { t: 'wave'; wave: Wave }
  | { t: 'ripple'; ripple: Ripple; flat?: number }
  | { t: 'arrive'; a: Arrival; who: string[] }
  | { t: 'rim'; log: RimLog }
  | { t: 'raise'; band: Band; rim: RimLog[] }
  | { t: 'thing'; thing: TownThing }
  | { t: 'gone'; id: string }
  | { t: 'place'; id: string; where: string | null; isle?: Isle }
  | { t: 'isle-earth'; id: string; patch: EarthPatch; at: number; by: string }
  | { t: 'hat'; hat: TownThing }
  | { t: 'kept'; id: string; what: string }
  /** `out` comes with a refused hello: you are in no room now. "room": that friends' room will not do. "old": this page is out of date. "moved": your beaver is in another window. "shut": not now. */
  | { t: 'no'; what: string; why: string; out?: 'room' | 'old' | 'moved' | 'shut' }
  | { t: 'said'; by: string; text: string; from: 'person' | 'companion'; line?: import('./chat.ts').ChatLine }
  | { t: 'paw'; from: string; yes?: boolean }
  | { t: 'coat'; id: string; coat: Coat; name: string }
  | AgentNews
  | { t: 'agent-said'; text: string }
  /** `back`: they have been told before, and a page that was reloaded forgot. */
  | { t: 'offer'; offer: Offer; back?: true }
  /** Taken back, or it made room for a newer one. */
  | { t: 'offer-gone'; id: string }
  | { t: 'wish'; wish: Wish }
  /** The one thing the whole town is making. `done` comes once, at the moment one is finished. */
  | { t: 'together'; theme: string; because: string; have: number; makers: number; finished: number; done?: { theme: string; makers: number } }
  | { t: 'isles'; isles: IsleCard[]; own: OwnIsle[]; removed: RemovedIsle | null }
  | { t: 'isle-home'; why: string }
  | { t: 'news'; news: News[] }
  | { t: 'pong'; at: number; now: number };

/** Everything about a person's own AI in one message, so that none of them ever has to be remembered. Somebody may be here and another one at the door. */
export interface AgentNews {
  t: 'agent'; state: 'none' | 'invited' | 'knocking' | 'here' | 'quiet'; companion?: Companion; match?: string; left?: number;
  /** The six letters, while they work, and how many seconds that is. */
  code?: string; invitation?: string; codeLeft?: number;
  /** Who is at the door. With two words to compare they wait for a yes; without them they have it and are on their way. */
  door?: { name: string; match?: string };
  /** Which of the AIs in shared/ais.ts it is, as far as its program says so. */
  ai?: string;
  /** It comes back by itself. */
  remembered?: true;
  /** It sits on an open line and hears a word in the town at once. */
  listens?: true;
  /** It has just been let in, and nobody has seen it arrive yet. */
  fresh?: true;
  /** What waited while they were away. */
  back?: { waiting: number; said: string[] };
}

/** One light on the lake. */
export interface IsleCard { id: string; name: string; by: string; hue: number; seed: number; what: string; repo?: string; door: 'link' | 'open'; maker?: string }
export type { Placed };

export interface OwnIsle { id: string; isle: Isle; at: number; repo?: string }
export interface RemovedIsle extends OwnIsle { deleted: number }
