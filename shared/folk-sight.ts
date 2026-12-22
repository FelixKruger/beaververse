// Town sight without loading the navigation graph into a connected browser.
import { FOLK_SOLIDS } from './folk-map.ts';
import type { P3 } from './plan.ts';
import { groundHeight } from './plan.ts';
import type { Block } from './folk-nav.ts';
import type { Solid } from './walk.ts';

// The judges' sign is drawn by FlopJudges rather than a town Part, so it is absent from Walk.
// Keep its actual board bounds here as a sight obstacle; do not mistake a decorative sign for clear air.
const SIGHT: Solid[] = [...FOLK_SOLIDS, {x:4.7,z:5.5,y0:0.875,y1:2.125,r:1.66,hw:1.65,hd:0.09}];

export function folkSees(a: P3, b: P3, blocks: readonly Block[] = []): boolean {
  const n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/0.3);
  for(let i=1;i<n;i++){
    const t=i/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,z=a[2]+(b[2]-a[2])*t;
    if(groundHeight(x,z)>y || blocks.some(s=>Math.abs(s.y-y)<1 && Math.hypot(x-s.x,z-s.z)<s.r))return false;
    for(const s of SIGHT){
      if(y<s.y0 || y>s.y1)continue;
      if(s.hw===undefined || s.hd===undefined){if(Math.hypot(x-s.x,z-s.z)<s.r)return false;}
      else {const c=Math.cos(s.yaw??0),q=Math.sin(s.yaw??0),dx=x-s.x,dz=z-s.z;if(Math.abs(dx*c-dz*q)<s.hw && Math.abs(dx*q+dz*c)<s.hd)return false;}
    }
  }
  return true;
}
