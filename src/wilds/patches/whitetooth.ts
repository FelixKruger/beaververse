import { Mesh, MeshBasicMaterial, CircleGeometry, DoubleSide } from 'three';
import { ICE_RAMP, here } from '../../../shared/far-solids.ts';
import { Kit } from '../../engine/kit.ts';
import { boards, cut, dark, egg, fire, gold, iron, moss, ring, sides, site, stone, tau, white, wood, type Yard } from './joinery.ts';
import type { Places } from './places.ts';

function* peak(y:Yard){
  const {k}=y,[x,,z]=here('peak'),b=112.35;
  k.at(x,b,z,0,()=>{
    k.turned([[3.85,-5],[4.53,-.34],[4.53,0],[0,0]],stone,18);
    k.turned([[2.39,0],[2.27,.45],[1.7,3.88],[2.67,4],[2.73,4.31],[0,4.34]],iron,16);
    k.turned([[2.7,3.97],[2.78,4.11],[2.9,4.22],[2.68,4.42],[1.62,4.48]],white);
    k.turned([[0,7.36],[2.73,7.36],[2.75,7.55],[.57,9.33],[.23,10.33],[0,10.39]],iron,16);
    k.turned([[2.76,7.56],[2.5,8.05],[.65,9.38],[.17,9.64]],white,16);
    k.board(0,1,2.18,1.34,2.1,.29,wood);k.board(0,1,2.37,.9,1.75,.18,dark);
    egg(k,.27,.96,2.52,.097,.097,.1,gold);
    for(let i=0;i<8;i++){
      const a=(i+.5)*tau/8;
      k.at(0,0,0,a,()=>{
        k.board(0,5.89,1.88,.19,3.18,.18,iron);
        k.board(0,2.63,2,.28,.65,.21,cut);
      });
    }
    ring(k,0,7.34,0,2,.16,gold);
    k.log([0,9,0],[0,12,0],.13,.068,iron);
    k.board(1.18,11.45,0,2.42,.84,.12,{color:'#e54325',kind:'cloth'});
  });
  yield;
}
function* beaconLight(y:Yard){
  const [x,,z]=here('peak'),b=112.35,q=new Kit();
  egg(q,0,0,0,1.63,1.52,1.63,{...fire,glow:16},12);
  const flame=y.piece(q,[x,b+5.9,z],'peak-flame');
  // The distant point stays bright through atmospheric haze, but terrain still occludes it.
  const beacon=new Mesh(new CircleGeometry(1,16),new MeshBasicMaterial({color:0xffbc44}));
  beacon.position.copy(flame.position);
  y.group.add(beacon);
  y.updates.push((_,t)=>{
    const d=beacon.position.distanceTo(y.play.at);
    flame.visible=y.play.lit&&d<=65;beacon.visible=y.play.lit&&d>65;
    beacon.lookAt(y.play.at);beacon.scale.setScalar(Math.max(1.5,d*.0055)*(1+.04*Math.sin(t*4)));
  });
}
function* pond(y:Yard){
  const {k}=y;
  yield* boards(k,ICE_RAMP,'stair');
  k.turned([[5.4,30],[6.68,40.31],[6.54,40.94],[6.34,41],[6.2,39.61],[0,39.52]],{color:'#5080af',kind:'wet'},30,-128,0,520);
  const ice=new Mesh(new CircleGeometry(6.6,36),new MeshBasicMaterial({color:'#94dbed',opacity:.29,transparent:true,side:DoubleSide}));
  ice.position.set(-128,41,520);ice.rotation.x=-Math.PI/2;y.group.add(ice);
  for(let i=0;i<32;i++){
    const a=i*2.4, r=k.r(1.54,5.7);
    egg(k,-128+r*Math.cos(a),40.95,520+r*Math.sin(a),.085,.028,.09,white,4);
  }
  yield;
  for(let i=0;i<19;i++){
    const a=i*tau/19,x=-128+Math.sin(a)*6.49,z=520+Math.cos(a)*6.49;
    if(Math.abs(x+128)>1.25||z>520) k.rock(x,40.74,z,1.21,k.r(.5,1.33),1.18,white,4);
    yield;
  }
}
function* cave(y:Yard){
  const {k}=y,[x,b,z]=here('snore-cave');
  for(let j=-1;j<=1;j++) for(let i=0;i<9;i++){
    const a=i*Math.PI/8,u=x+Math.cos(a)*4,v=b+Math.sin(a)*3.94,w=z+j*2.05;
    k.rock(u,v,w,1.8,1.96,1.77,stone,4);
    if(i>0&&i<8) k.rock(u,v+1.29,w,1.65,1.06,1.62,white,4);
    yield;
  }
  k.rock(x,b+1.44,z-3,3,3,2,stone,4);
  const q=new Kit();
  for(let i=0;i<12;i++) egg(q,q.r(-1.3,1.3),q.r(.3,1.7),q.r(-1,1),.055,.07,.16,white);
  const breath=y.piece(q,[x,b,z],'snore');
  y.updates.push((_,t)=>{breath.position.z=z+3.2-3*Math.cos(t*1.7);breath.scale.setScalar(.8-.47*Math.cos(t*1.7));});
}
function* carving({k}:Yard){
  k.at(...here('giant-carving'),.81,()=>{
    k.turned([[3.4,-5],[3.13,.25],[2.66,.57],[0,.63]],stone,9);
    egg(k,0,2.56,0,1.8,2.52,1.65,stone,10);
    egg(k,0,5,.48,1.67,1.45,1.45,stone,10);
    for(const s of sides) {
      egg(k,s*1.15,6,.24,.5,.61,.34,stone);
      egg(k,s*.64,5.37,1.71,.13,.14,.13,dark);
      egg(k,s*.5,4.72,1.74,.74,.47,.65,stone);
      k.board(s*.26,4.15,2.13,.47,.7,.32,white);
      k.tube([[s*1.45,1.5,1.54],[s*1.34,3.4,2.4],[s*.46,3.93,2.4]],.16,moss);
    }
  });
}
export function whitetooth(p:Places){return [
  site(p,'peak',{fixed:peak,moving:beaconLight},910),
  site(p,'snore-cave',cave),site(p,'ice-pond',pond),site(p,'giant-carving',carving),
];}
