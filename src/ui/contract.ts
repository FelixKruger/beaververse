// What the game asks of the screen, and what the screen tells the game. The interface is plain DOM over the canvas.
import type { Coat, IsleCard, News, Wish } from '../../shared/protocol.ts';

export interface Choice { id: string; label: string; quiet?: boolean }
/** A tag tied to something in the world. One at a time. Walking away is a full answer. */
export interface Prompt { key: string; text: string; small?: string; choices: Choice[]; /** Screen position of the thing, or null to sit at the lower middle. */ at: { x: number; y: number } | null }
export interface Tag { id: string; x: number; y: number; /** 0 far to 1 near */ near: number; name: string; kind: 'person' | 'companion' | 'town'; live?: boolean; says?: string; mine?: boolean; announced?: boolean }

export type ComposeKind = 'folk' | 'alter' | 'thing' | 'hat' | 'isle' | 'wish' | 'tell' | 'chat';
export interface Compose {
  kind: ComposeKind;
  title: string;
  /** Already written, by themselves, a moment ago. */
  draft?: string;
  /** Grey words that finish themselves. The first shows; the rest rotate. Tab or a tap takes the one on show. */
  ghosts: string[];
  /** Called while typing, so grey words can follow what is already written. */
  more?: (typed: string) => string | null;
  /** Shown after a sketch: what it is, honestly. */
  note?: string;
  /** Only the choices. There is nothing to type until somebody asks to change it. */
  plain?: boolean;
  choices?: Choice[];
  /** Colours to pick from, for the piece that is being held. */
  swatches?: readonly string[];
  shareWish?: string;
}
/** Where something a chat AI made would stand. */
export interface AgentBench { kind: 'spot' | 'hat' | 'isle'; spot: string | null; where: string; size: number; hangs?: boolean; asks?: string }
export interface AgentCard {
  state: 'none' | 'invited' | 'knocking' | 'here' | 'quiet'; name?: string; hue?: number; /** Which of the AIs in shared/ais.ts it is, if we can tell. */ ai?: string;
  code?: string; invitation?: string; door?: { name: string; match?: string }; left?: number; remembered?: boolean; listens?: boolean;
  meet: boolean; friends: boolean;
  /** This town's address, and whether nobody answers there. */
  address: string; alone: boolean;
  /** Ideas that wait for a yes or a no. */
  waiting?: number;
  first: string[]; bench: AgentBench;
}
export interface Bead { id: string; label: string; why: string; strength: number }
export interface Settings { sound: boolean; quietPond: boolean; steady: boolean; tapToHold: boolean; quality: 'low' | 'mid' | 'high'; bigText: boolean; pulse?: boolean; chat?: boolean }
export type IsleAction = 'start' | 'select' | 'list' | 'change' | 'rename' | 'copy' | 'delete' | 'restore' | 'go' | 'door-me' | 'door-link' | 'door-open' | 'save-file' | 'open-file' | 'link' | 'leave';
export interface MyIsle { islands: (import('../../shared/protocol.ts').OwnIsle & { pending?: boolean })[]; removed: import('../../shared/protocol.ts').RemovedIsle | null; selected: string | null; here: string | null; fresh: boolean; exists: boolean; name: string; door: 'me' | 'link' | 'open'; repo: string | null; json: string | null }

export type PanelKind = 'invite' | 'build' | 'people' | 'menu' | 'agent' | 'notebook' | 'isle' | 'lake' | 'beads' | 'me' | 'settings' | 'news' | 'say' | 'about' | 'wishes' | 'journal' | 'map';
export interface PanelData {
  agent: AgentCard;
  beads: Bead[];
  guessing?: boolean;
  settings: Settings;
  me: { name: string; coat: Coat; keyLink: string; friendLink: string; friends: boolean; /** Names of the other beavers this browser knows. */ others?: string[] };
  isle: MyIsle;
  isles: IsleCard[];
  news: News[];
  wishes: Wish[];
  phrases: readonly string[];
  /** Honest status, for example 'Just you right now' or 'Playing alone. The town is not reachable.' */
  company: string;
  people: import('./people.ts').PeopleData;
  made?: import('./contributions.ts').ContributionsData;
}

/** Everything the player can do through the screen. */
export interface UiEvents {
  build(what: string, id?: string): void;
  /** Be another of the beavers this browser knows. */
  swap(n: number): void;
  meet(what: 'invite' | 'come' | 'watch' | 'wave' | 'go' | 'card' | 'paw' | 'release' | 'hide' | 'report' | 'whisper', id?: string, text?: string): void;
  /** A picture of what the camera sees. */
  photo(): void;
  jump(): void;
  jumpRelease(): void;
  use(): void;
  light(): void;
  press(): void;
  release(): void;
  quiet(): void;
  choose(prompt: string, choice: string): void;
  ghost(taken: boolean): void;
  submit(kind: ComposeKind, text: string, share?: boolean): void;
  backWish?(id: string): void;
  composeChoice(kind: ComposeKind, choice: string): void;
  composeClose(kind: ComposeKind): void;
  open(panel: PanelKind): void;
  close(): void;
  reportLine(line: import('../../shared/chat.ts').ChatLine): void;
  phrase(n: number): void;
  setting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  dress(coat: Coat, name: string | null): void;
  agent(what: 'invite' | 'mine' | 'not-mine' | 'talk' | 'say' | 'see' | 'home' | 'remember' | 'meet-on' | 'meet-off' | 'sketch' | 'wish', text?: string): void;
  /** Something a chat AI wrote, pasted by hand. Null when it stands in town as an outline, else what is wrong with it. */
  borrow(text: string, hat: boolean): { say: string; fix: string[] } | null;
  isle(what: IsleAction, text?: string): void;
  sail(isle: string): void;
  bead(id: string, what: 'not-me' | 'forget-all' | 'stop' | 'start'): void;
  copied(what: 'friend' | 'key' | 'gap'): void;
}

export interface Ui {
  /** What goes on a sheet that is drawn by a part of the game that arrives later. */
  sheet(kind: PanelKind, draw: () => Node[]): void;
  /** Draw the open sheet again. */
  redraw(): void;
  /** Out in the valley the map is within reach. */
  outside(yes: boolean): void;
  chat: import('./chat.ts').ChatView;
  bring: import('./agent-panel.ts').AgentPanel;
  /** The tail button, or the gate action before arriving. `label` changes with what a press would do; `charge` fills its ring; null hides it. */
  button(look: { label: string; icon: 'paw' | 'tail' | 'hop' | 'bite' | 'drop' | 'none'; charge?: number; small?: string; now?: boolean } | null): void;
  /** What the jump button does now, when it is not a jump. */
  jump(label: string | null): void;
  cards(show: boolean): void;
  markers(list: { label: string; x: number; y: number }[]): void;
  lightTarget(at: { x: number; y: number } | null, name: string): void;
  readonly lightNear: boolean;
  prompt(p: Prompt | null): void;
  ghost(text: string | null): void;
  /** A quiet line at the lower middle that fades by itself. Newer lines replace older ones. */
  line(text: string, seconds?: number): void;
  tags(list: Tag[]): void;
  compose(c: Compose | null): void;
  panel(kind: PanelKind | null, data?: PanelData): void;
  /** Refresh whatever is open. */
  data(data: PanelData): void;
  /** Water sheeting off the lens, 0 to 1. */
  lens(wet: number): void;
  /** Fade to or from black or white, for journeys. */
  veil(amount: number, tone?: 'dark' | 'mist'): void;
  /** Left thumb on a touch screen, -1 to 1 each way. */
  readonly stick: { x: number; y: number };
  /** True while typing or in a panel, so keys do not move the beaver. */
  readonly busy: boolean;
  hud(on: boolean): void;
  /** A moment to look at: everything steps back except what people say and what can be done. */
  still(on: boolean): void;
}
export type CreateUi = (root: HTMLElement, on: UiEvents) => Ui;
