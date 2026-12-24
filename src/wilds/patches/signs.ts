import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three';
import { OLD_SHORE, SLINGS } from '../../../shared/far-places.ts';
import { ground, here } from '../../../shared/far-solids.ts';
import { cut, dark, egg, gold, ring, rope, white, sides, site, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

export const words:Record<string,[string,string]>={
  "longgrass": ["Longgrass", "Longgrass. Keep to the paths if you want to be seen."],
  "sogwood": ["Sogwood", "Sogwood. Wet feet ahead. Big toadstools bounce."],
  "redleaf": ["Redleaf", "Redleaf. Steep going up, easy gliding down."],
  "olddam": ["The Old Dam", "The Old Dam. Mind the gap. Wind sings through here."],
  "whitetooth": ["Whitetooth", "Whitetooth. Walk the winding path up. Slide straight down."],
  "windysteps": ["Windy Steps", "Windy Steps. Hold your hat. Rising wind carries you across."],
  "drop": ["The Drop", "The Drop. Ground ends ahead. Mind the edge."],
  "south-gate": ["South Gate", "Road to the valley. Town stays behind you."],
  "crossroads": ["Crossroads", "West: Sogwood. East: Redleaf. South: Old Dam. Slings nearby."],
  "crossroads-bridge": ["Crossroads Bridge", "Mind the third plank. Somebody knocks from below."],
  "scarecrow-field": ["Scarecrow Field", "Crows welcome only if the post is empty."],
  "footprints": ["Odd Footprints", "Tracks start right here. Nobody walked up to them."],
  "moose-bridge": ["Narrow Boardwalk", "Fits one beaver or half a moose. Sort it out politely."],
  "toadstools": ["Tall Toadstools", "Jump on the caps. They throw you high."],
  "flat-frog": ["Singing Pool", "Burt sings at dusk. Please do not throw pebbles."],
  "boat-tree": ["Boat Tree", "Rowing boat overhead. Owner says it is tied fine."],
  "still-pool": ["Still Pool", "Quiet bank. Good water for sitting."],
  "upside-down": ["Upside-Down House", "Front door on the roof. Wipe your paws on the chimney."],
  "hill-jetty": ["Hill Jetty", "Dry jetty. No water for a mile. One rod left set."],
  "great-maple": ["Great Maple", "Tallest red tree here. Climb up to jump with a leaf."],
  "badger-ladder": ["Painter's Ladder", "Wet red paint. Do not bump the ladder."],
  "dam-west": ["Old Dam, West", "Walk the dam top from here. Whitetooth lies south."],
  "dam-gap": ["Dam Gap", "Where the old lake went out. Mind the sleeping toad."],
  "dam-east": ["Old Dam, East", "Road to Windy Steps. Hold your hat."],
  "wet-clay": ["Wet Clay", "Soft lake-bed mud. Takes a clean bite mark."],
  "old-bath": ["The Bathtub", "Gideon's tub. Still waiting for a pipe."],
  "sofa": ["The Sofa", "Wants the view from the top. Push it a bit if you can."],
  "snore-cave": ["Snoring Cave", "Strong gusts every few seconds. Watch your feet."],
  "ice-pond": ["Frozen Pond", "Clear thick ice. A fish is staring up at you."],
  "peak": ["Whitetooth Top", "Whole valley below. Light the lamp if wind took it."],
  "fish-bowl": ["Bowl on a Rock", "One fish in a glass bowl. Carry level."],
  "hat-wind": ["Highest Step", "Lost hats spin up here. Jump the wind to grab one."],
  "echo-step": ["Echo Step", "Slap and listen. The cliff adds its own beat."],
  "last-stump": ["Last Stump", "Final stump before cloud. Slap once and count."],
  "drop-bench": ["End of the Road", "One bench, lots of sky. Sitting here counts."],
};

type Direction=[id:string,dx:number,dz:number];
export const crossings:[x:number,z:number,...arrows:Direction[]][]=[
  [-5,60,['longgrass',-8,32]],[-19,175,['sogwood',-44,10],['crossroads',16,30]],
  [-4,205,['redleaf',29,-32],['olddam',-12,34],['sogwood',-100,4]],
  [29,174,['crossroads-bridge',-17,20],['redleaf',42,4]],
  [-87,394,['whitetooth',-28,16],['drop',-12,32],['dam-gap',20,16]],
  [78,394,['windysteps',28,16],['dam-gap',-18,14]],
];
for(const {id,from:[x,z],to:[u,v]} of SLINGS){
  const place=id==='to-town'?'south-gate':id.startsWith('from-')?(id==='from-drop'?'olddam':'crossroads'):id.slice(3);
  crossings.push([x+1.65,z,[place,u-x,v-z]]);
}
function* signs({k,group}:Yard){
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=2048;
  const ctx=canvas.getContext('2d')!;
  ctx.clearRect(0,0,1,1);
  yield;
  let row=0;
  function* post(x:number,z:number,arrows:Direction[]){
    const [,y]=ground(x,z);
    k.log([x,y-.49,z],[x,y+.97+arrows.length*.74,z],.136,.103,dark,7);
    for(const [i,[id,dx,dz]] of arrows.entries()){
      const a=Math.atan2(-dz,dx),c=Math.cos(a),s=Math.sin(a),b=y+1.23+i*.74;
      const [name,sign]=words[id],u=row%4*512,v=Math.floor(row/4)*128;
      row++;
      ctx.fillStyle='#fee4a2';ctx.fillRect(u,v,512,128);
      ctx.fillStyle='#4b261a';ctx.textAlign='center';ctx.font='bold 47px Georgia';
      ctx.fillText(name,u+256,v+49,472);
      ctx.font='bold 24px Arial';
      let split=sign.indexOf(' ',Math.floor(sign.length*.45));
      if(split<0)split=sign.length;
      ctx.fillText(sign.slice(0,split),u+256,v+85,485);
      ctx.fillText(sign.slice(split+1),u+256,v+115,485);
      k.at(x,b,z,a,()=>{
        k.board(0,0,0,2.76,.72,.24,dark);
        k.at(1.37,0,0,0,()=>k.board(0,0,0,.45,.45,.22,gold),0,.785);
      });
      for(const side of sides){
        const j=pos.length/3;
        for(const q of [-1,1])for(const t of [-1,1]){
          pos.push(x+side*(c*t*1.33+s*.128),b+q*.32,z+side*(-s*t*1.33+c*.128));
          uv.push((u+256+254*t)/2048,1-(v+64-62*q)/2048);
        }
        idx.push(j,j+1,j+2,j+2,j+1,j+3);
      }
      yield;
    }
  }
  for(const [x,z,...arrows] of crossings)yield* post(x,z,arrows);
  for(const id of ['footprints','scarecrow-field','moose-bridge','toadstools','flat-frog','boat-tree','still-pool','upside-down','hill-jetty','great-maple','badger-ladder','wet-clay','old-bath','sofa','snore-cave','ice-pond','peak','fish-bowl','hat-wind','echo-step','last-stump','drop-bench']){
    const dx=id==='last-stump'?-3:-4.5,dz=id==='last-stump'?-5:-1.5;
    const [x,,z]=here(id,dx,dz);
    yield* post(x,z,[[id,-dx,-dz]]);
  }
  // Abandoned moorings on the same contour, even where the lake bed is now far below.
  for(const [x,z] of [[39,208],[-180,263],[159,149],[-99,376],[-128,418],[146,455],[-64,607]]){
    const [,b]=ground(x,z);
    k.log([x,b-.75,z],[x,OLD_SHORE+1.21,z],.92,.42,dark,9);
    k.log([x-1.53,OLD_SHORE+.55,z],[x+1.42,OLD_SHORE+.76,z],.21,.149,cut,8);
    ring(k,x,OLD_SHORE,z,.49,.113,rope);
    for(let i=0;i<12;i++)egg(k,x+Math.sin(i)*.51,OLD_SHORE-.18,z+Math.cos(i)*.51,.17,.21,.13,white);
    k.tube([[x-1.21,OLD_SHORE+.6,z],[x-1.61,OLD_SHORE-1,z],[x-1.32,OLD_SHORE-2.2,z]],.055,rope,6);
    yield;
  }
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(idx);
  const m=new MeshBasicMaterial({map});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying float signDistance;\n'+shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nsignDistance=length(mvPosition.xyz);');
    shader.fragmentShader='varying float signDistance;\n'+shader.fragmentShader.replace('#include <map_fragment>', 'if(signDistance>31.)discard;\n#include <map_fragment>');
  };
  group.add(new Mesh(g,m));
}
export function signposts(p:Places){return [site(p,'signposts',signs,900,0,[0,0,295])];}
