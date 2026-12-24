// Every patch of the far valley. One file per zone, one list here.
import type { Patch } from '../patch.ts';

import { Places } from './places.ts';
import { longgrass } from './longgrass.ts';
import { sogwood } from './sogwood.ts';
import { redleaf } from './redleaf.ts';
import { oldDam } from './olddam.ts';
import { whitetooth } from './whitetooth.ts';
import { windySteps } from './windysteps.ts';
import { drop } from './drop.ts';
import { signposts } from './signs.ts';
import { life } from '../bodies/life.ts';
import { folk } from '../bodies/folk.ts';
import { surprises } from './toys.ts';

export function allPatches(play:Places):Patch[] {
  return [longgrass,sogwood,redleaf,oldDam,whitetooth,windySteps,drop,surprises,folk,life,signposts].flatMap(part=>part(play));
}

// Loaded only on demand by a carver. No DOM or drawing context needed.
let patterns:Patch[]|undefined;
export function carvePlace(id:string){
  patterns??=allPatches(new Places());
  const pattern=patterns.find(p=>p.id===id);
  if(!pattern?.carve) throw Error('No carving for '+id);
  return pattern.carve();
}
