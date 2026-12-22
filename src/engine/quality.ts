/** Picked once at start-up. `?q=low|mid|high` overrides, so a phone tier can be checked on a desktop. */
export type Tier = 'low' | 'mid' | 'high';

function pickTier(): Tier {
  if (typeof matchMedia === 'undefined') return 'high';
  const asked = new URLSearchParams(location.search).get('q');
  if (asked === 'low' || asked === 'mid' || asked === 'high') return asked;
  // Core counts say nothing useful about phones, so every phone starts light. A tablet or phone that proved
  // smooth last time remembers it.
  if (!matchMedia('(pointer: coarse)').matches) return 'high';
  return localStorage.getItem('beaver.tier') === 'mid' ? 'mid' : 'low';
}

const TIERS = {
  low: { land: 112, pixelRatio: 1.15, shadow: 1024, lamps: 5, samples: 0, ao: false, rays: false, mirror: false, grass: 14000, leaves: 0.45 },
  mid: { land: 160, pixelRatio: 1.5, shadow: 1536, lamps: 8, samples: 2, ao: false, rays: true, mirror: false, grass: 32000, leaves: 0.7 },
  high: { land: 288, pixelRatio: 2, shadow: 3072, lamps: 14, samples: 4, ao: true, rays: true, mirror: true, grass: 130000, leaves: 1 },
} as const;

export const tier: Tier = pickTier();
export const quality = TIERS[tier];
