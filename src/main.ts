import { Game } from './game/game.ts';

const canvas = document.getElementById('world') as HTMLCanvasElement, root = document.getElementById('ui') as HTMLElement;
const game = new Game(canvas, root);
// For screenshots, tests and the curious.
Object.assign(window, { beaver: game });
