import { plainIsle } from '../../shared/isle.ts';
import type { Isle } from '../../shared/isle.ts';
export const ISLE_STARTERS: { words: string }[] = [];
export const dream = (_w: string, seed: number, from?: Isle) => ({ isle: from ?? plainIsle(seed), got: ['x'], missed: [], surprise: '' });
