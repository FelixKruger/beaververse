// The same cuts of wood for the carpenter, the feet and the quest book. All points are in world metres.
import { groundHeight as h, TREE, type P3 } from './plan.ts';
import { FAR_PLACES, farPlace, OLD_SHORE } from './far-places.ts';
import { OLD_DAM as D, oldDamPoint as dam, STEPS, TRAILS } from './wilds.ts';
import type { Deck, Solid, Walk } from './walk.ts';

export type Ribbon = Extract<Deck, {kind:'ribbon'}>;
export const ground = (x:number,z:number):P3 => [x,h(x,z),z];
export function here(id:string, dx=0, dz=0):P3 {
  const {x,z}=farPlace(id);
  return ground(x+dx,z+dz);
}
export const path = (width:number,...points:P3[]):Ribbon => ({kind:'ribbon',width,points,straightEnds:true});
const arc = (start:number,end:number,steps:number,at:(a:number,t:number)=>P3) =>
  Array.from({length:steps+1},(_,i)=>at(start+(end-start)*i/steps,i/steps));

function ford(way:number,start:number,end:number,width:number,high:number) {
  const line=TRAILS[way].slice(start,end+1);
  const a=h(line[0][0],line[0][1])+.1, b=h(line.at(-1)![0],line.at(-1)![1])+.1;
  return path(width,...line.map(([x,z],i):P3=>{
    const t=i/(line.length-1);
    return [x,Math.max(h(x,z)+.08,a+(b-a)*t+4*t*(1-t)*high),z];
  }));
}
export const CROSSING=ford(1,22,27,4.2,1.12);
export const SOUTH=ford(0,48,54,3,1);
export const CREEK=ford(3,46,51,3.1,1.35);
export const MARSH=path(2,...TRAILS[2].slice(12).map(([x,z],i,line):P3=>[x,h(x,z)+(i===0||i===line.length-1 ? .1 : .32),z]));
export const HATCH=CROSSING.points[2];
const alongHatch=(t:number,s=0):P3=>[HATCH[0]-.707*t+.707*s,HATCH[1],HATCH[2]+.707*t+.707*s];
// The round terminal caps of the two broad ribbons stop at the edges of the hatch.
export const OPEN_BRIDGE=[
  path(4.2,...CROSSING.points.slice(0,2),alongHatch(-3.02)),
  path(4.2,alongHatch(3.02),...CROSSING.points.slice(3)),
  ...[-1.48,1.48].map(s=>path(1.24,alongHatch(-3.1,s),alongHatch(3.1,s))),
];
export const ROOM=path(3.6,[HATCH[0]-2,-.94,HATCH[2]-2],[HATCH[0]+2,-.94,HATCH[2]+2]);
export const JETTY=path(2.6,ground(176,240),[176,OLD_SHORE,246],[176,OLD_SHORE,254]);
export const PIER=path(2,ground(-182,278),[-184,-.38,282],[-189,-.38,289]);

export const WEST=path(9,...arc(D.from,D.gap[0],16,a=>dam(a)));
export const EAST=path(9,...arc(D.to,D.gap[1],9,a=>dam(a)));
export const PLANK=path(1.85,dam(.075),dam(.235));
export const STAIRS=path(2.3,ground(-65,399),dam(-.45,96,7.5),dam(-.22,96,14.95),dam(-.20));
export const DAM_SOLIDS:Solid[]=[WEST,EAST].flatMap(({points})=>points.slice(1).map(([x,,z],i)=>{
  const [a,,b]=points[i];
  return {x:(x+a)/2,z:(z+b)/2,y0:D.foot,y1:D.crest-.18,r:6,hw:Math.hypot(x-a,z-b)/2+.1,hd:4.4,yaw:Math.atan2(b-z,x-a)};
}));

// Each course has two named logs with staggered joints. The top course carries feet too.
export const MENDS=Array.from({length:52},(_,i)=>{
  const row=Math.floor(i/2), east=i%2, start=D.gap[east], joint=.235+.017*Math.sin(row*2);
  const y=D.foot+row+.5, a=dam(start,104,y), b=dam(joint,104,y);
  const solid:Solid={x:(a[0]+b[0])/2,z:(a[2]+b[2])/2,y0:y-.5,y1:y+.5,r:8,hw:Math.hypot(a[0]-b[0],a[2]-b[2])/2,hd:2.1,yaw:Math.atan2(a[2]-b[2],b[0]-a[0])};
  return {id:(east?'east-':'west-')+(row+1),a,b,solid,deck:path(4.2,dam(start,104,y+.5),dam(joint,104,y+.5))};
});
export class Repair {
  count=0;
  set(walk:Walk,fraction:number) {
    if(!Number.isFinite(fraction)) return;
    const n=Math.round(Math.max(0,Math.min(1,fraction))*MENDS.length);
    while(this.count!==n){
      const add=this.count<n, log=MENDS[add?this.count++:--this.count];
      if(add) walk.add([log.deck],[log.solid]); else walk.remove([log.deck],[log.solid]);
    }
  }
}

const maple=h(236,244);
function coil(x:number,z:number,r:number,top:number,turns:number,width:number,landing=0) {
  const foot=h(x,z+r);
  return path(width,...arc(0,turns*Math.PI*2,turns*22,(a,t)=>[x+r*Math.sin(a),foot+(top-foot)*Math.min(1,t/(1-landing)),z+r*Math.cos(a)]));
}
export const INNER=coil(236,244,1.66,maple+20,4,1.55,.041);
export const OUTER=coil(236,244,4.55,maple+20,2,2.12,.035);
export const CROWN=path(2.5,INNER.points.at(-1)!,OUTER.points.at(-1)!);
export const BOAT=coil(-246,262,2.2,OLD_SHORE,2,1.7,.08);
export const HULL=path(2.35,[-248.4,OLD_SHORE,264.2],[-243.6,OLD_SHORE,264.2]);
export const CAPS=([
  [-207,218, .38,1.7],[-202,214, 6,3],[-209,208, 9,3.65],[-218,205, 12,4.6],
  [-226,198,14,5.1],[-222,214,7,3.5],[-215,193,10,3.4],
] as const).map(([x,z,rise,r])=>({kind:'disc' as const,x,y:h(x,z)+rise,z,r,rise}));
export const STEMS:Solid[]=CAPS.slice(1).map(({x,y,z,r})=>({x,z,y0:h(x,z)-1,y1:y-1,r:r*.23}));
export const ICE:Extract<Deck,{kind:'disc'}>={kind:'disc',x:-128,z:520,y:41,r:6.6};
export const ICE_RAMP=path(2.25,ground(-128,506),[-128,41,513],[-128,41,514]);
export const TIP:Extract<Deck,{kind:'disc'}>={kind:'disc',x:-217,z:505,y:112.35,r:4.5};
export const PORCH=path(3,[148,21,187],[152,21,187]);
export const ROOF_STEPS=path(1.55,ground(144,192),[144,17.5,184],[148,21,184],[148,21,187]);
export const LADDER=path(1.45,ground(211,147),[214,29.5,150]);
export const STUMP:Extract<Deck,{kind:'disc'}>={kind:'disc',x:-16,z:640,y:h(-16,640)+1.15,r:2.1};
export const SEAT=path(1.12,[-37.5,-13.12,638],[-34.5,-13.12,638]);
function span(i:number,j:number) {
  const [x,z,r,y]=STEPS[i], [u,v,s,b]=STEPS[j], len=Math.hypot(u-x,v-z);
  return path(2.15,...arc((r-4)/len,1-(s-4)/len,12,(f,t)=>{
    const a=x+(u-x)*f,c=z+(v-z)*f;
    const progress=Math.max(0,Math.min(1,(t-.18)/.64));
    return [a,Math.max(h(a,c),y+(b-y)*progress-6*progress*(1-progress))+.18,c];
  }));
}
export const ROPES=[span(0,1),span(2,8),span(3,4)];
export const RUNGS=[path(2,ground(168,407),[168,15.15,423]),path(2,ground(264,436),[281,27.15,443])];
export const HUT=ROPES[0].points[6];

export interface Sockets { giver:P3; start:P3; land:P3; look:P3 }
const bite: P3=[TREE.x,16,TREE.z];
export const SOCKETS:Record<string,Sockets>=Object.fromEntries(FAR_PLACES.map(({id})=>{
  const at=here(id);
  return [id,{giver:at,start:here(id,-2,2),land:here(id,0,2),look:at}];
}));
function sockets(id:string,giver:P3,start:P3,land:P3,look:P3=giver) { SOCKETS[id]={giver,start,land,look}; }
sockets('crossroads',here('crossroads',-2,1),here('crossroads',-2,2),here('crossroads',-2,2.4));
sockets('crossroads-bridge',HATCH,CROSSING.points[1],ROOM.points[0],ROOM.points[1]);
sockets('footprints',here('footprints'),here('footprints',-5,0),here('footprints'));
sockets('moose-bridge',MARSH.points[3],MARSH.points[2],MARSH.points[4]);
sockets('toadstools',here('toadstools'),[-207,CAPS[0].y,218],[-226,CAPS[4].y,198]);
sockets('boat-tree',[-247.3,OLD_SHORE,264.2],here('boat-tree',3,2),BOAT.points.at(-1)!,bite);
sockets('still-pool',PIER.points[2],PIER.points[0],PIER.points[2]);
sockets('upside-down',here('upside-down',3,3),here('upside-down',0,4),[150,21,187]);
sockets('hill-jetty',JETTY.points[2],JETTY.points[0],JETTY.points[2],[182,OLD_SHORE,257]);
sockets('great-maple',here('great-maple'),OUTER.points[0],OUTER.points.at(-1)!);
sockets('badger-ladder',here('badger-ladder',-2,-2),LADDER.points[0],LADDER.points[1]);
sockets('dam-west',WEST.points[0],here('dam-west'),WEST.points.at(-1)!);
sockets('dam-east',EAST.points[0],here('dam-east'),EAST.points.at(-1)!);
sockets('dam-gap',dam(.223),dam(.11),dam(.194),dam(.34));
sockets('wet-clay',here('wet-clay'),here('wet-clay'),bite,bite);
sockets('peak',[-214.5,TIP.y,506],here('peak',-1,6),[-217,TIP.y,507.5],[-217,118,505]);
sockets('sofa',here('sofa'),here('sofa'),SOCKETS.peak.land);
sockets('ice-pond',[-128,39.74,520],ICE_RAMP.points[0],[-128,41,520]);
sockets('fish-bowl',[158,h(158,462)+1,462],here('fish-bowl'),here('hat-wind'));
sockets('last-stump',[-16,STUMP.y,640],here('last-stump',-3,0),[-16,STUMP.y,640],[-14,-29,665]);
sockets('drop-bench',SEAT.points[0],here('drop-bench',0,-2),[-36,-13.12,638],[-36,-25,670]);
sockets('picnic',[222,19.5,199],[222,19.5,199],[204,19,206]);
/** The first branch of the great maple: it reaches out over the road, with a hive on a rope. */
export const BRANCH:readonly P3[]=[[238,40.1,242],[241.4,40.9,238.6],[245.6,40.3,234.4]];
export const HIVE:P3=[243.4,37.7,236.6];
export const PEOPLE:Record<string,P3>={
  scarecrow:here('scarecrow-field'), bees:here('scarecrow-field',-3,1),
  'racing-snail-a':SOCKETS.crossroads.giver,'racing-snail-b':here('crossroads',-.7,.75),
  'flat-frog':here('flat-frog'),'marsh-frogs':here('flat-frog',2,-1),moose:SOCKETS['moose-bridge'].giver,
  'boat-owner':SOCKETS['boat-tree'].giver,'upside-down-cousin':SOCKETS['upside-down'].giver,
  'dinner-hedgehog':here('upside-down',-2,4),'dinner-vole':here('upside-down',0,4),'dinner-snail':here('upside-down',2,4),
  'badger-painter':SOCKETS['badger-ladder'].giver,'stove-toad':SOCKETS['dam-gap'].giver,
  'bath-beaver':here('old-bath'),'lamp-keeper':SOCKETS.peak.giver,'the-sofa':here('sofa'),
  'ice-fish':SOCKETS['ice-pond'].giver,'snore-vole':here('snore-cave'),'bowl-fish':SOCKETS['fish-bowl'].giver,
  echo:here('echo-step'),'drop-wren':[-37.35,-12.6,638],
};

// One list for any host that needs to construct a Walk without a renderer.
export const FOOTING:Record<string,{decks:Deck[]; solids?:Solid[]}>={
  'crossroads-bridge':{decks:[CROSSING,ROOM]},
  ford:{decks:[SOUTH]},
  'moose-bridge':{decks:[MARSH]},
  'still-pool':{decks:[PIER]},
  toadstools:{decks:CAPS,solids:STEMS},
  'boat-tree':{decks:[BOAT,HULL],solids:[{x:-246,z:262,y0:-3,y1:18,r:1}]},
  'red-creek':{decks:[CREEK]},
  'great-maple':{decks:[INNER,OUTER,CROWN],solids:arc(Math.PI/8,Math.PI*15/8,14,a=>[236+3*Math.sin(a),maple,244+3*Math.cos(a)])
    .map(([x,y,z])=>({x,z,r:.56,y0:y-3,y1:y+19.5}))},
  'hill-jetty':{decks:[JETTY]},
  'badger-ladder':{decks:[LADDER]},
  'upside-down':{decks:[ROOF_STEPS,PORCH],solids:[{x:150,z:186,r:1.3,y0:13,y1:17.7}]},
  'dam-gap':{decks:[WEST,EAST,PLANK,STAIRS],solids:DAM_SOLIDS},
  peak:{decks:[TIP],solids:[{x:-217,z:505,r:2.11,y0:106,y1:120}]},
  'ice-pond':{decks:[ICE,ICE_RAMP]},
  ropeways:{decks:[...ROPES,...RUNGS]},
  'last-stump':{decks:[STUMP]},
  'drop-bench':{decks:[SEAT]},
};
