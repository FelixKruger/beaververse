import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { Kit } from '../../engine/kit.ts';
import { paint } from '../../engine/paint.ts';
import { ground } from '../../../shared/far-solids.ts';
import { dark, egg, fire, gold, sides, site, tau, white, type Yard } from '../patches/joinery.ts';
import { sculpt } from './folk.ts';
import type { Places } from '../patches/places.ts';

const homes=[
  ['deer',-48,135,5],['heron',-40,285,3],['frog',-183,224,9],['fireflies',-193,271,118],
  ['squirrel',160,169,5],['hare',-203,550,6],['wind-fish',222,503,18],
] as const;
type Kind=typeof homes[number][0];
function* animals(y:Yard,kind:Kind,x:number,z:number,count:number) {
  const q=new Kit(x+z*5), flying=kind==='wind-fish'||kind==='fireflies', small=kind==='squirrel'||kind==='hare';
  if(kind==='heron'){
    for(const s of sides) q.tube([[s*.14,0,0],[s*.18,1,0]],.035,dark,5);
    egg(q,0,1,0,.32,.34,.66,white);
    q.tube([[0,1,.41],[0,1.5,.12],[0,2,.46]],.116,white);
    egg(q,0,2,.48,.176,.19,.32,white);
    q.log([0,2,.64],[0,1.96,1.36],.11,.003,gold);
  } else if(small){
    const fur=kind==='hare'?'#f5f2dd':'#bc4822';
    egg(q,0,.21,0,.23,.29,.41,fur);
    egg(q,0,.48,.28,.24,.24,.25,fur);
    for(const s of sides) {
      egg(q,s*.11,.72,.28,.074,kind==='hare'?.29:.14,.09,fur);
      egg(q,s*.131,.52,.47,.043,.062,.04,dark);
    }
    if(kind==='squirrel')q.tube([[0,.16,-.27],[0,.56,-.51],[0,.87,-.36],[0,.72,-.19]],t=>.091+.12*Math.sin(t*3),{color:fur});
  } else if(kind==='fireflies') egg(q,0,0,0,.053,.07,.053,{...fire,glow:8},4);
  else if(kind==='wind-fish'){
    egg(q,0,0,0,.56,.72,1.84,'#f2a751',8);
    for(const s of sides) q.tube([[0,0,-.86],[s*.61,.27,-2.37],[s*.84,-.72,-3.9]],t=>.32*(1-t)+.021,white);
    for(const s of sides) egg(q,s*.42,.2,.84,.097,.144,.15,dark);
  } else sculpt(q,kind);
  yield;
  const m=new InstancedMesh(q.build(),paint({},true),count), origins:ReturnType<typeof ground>[]=[];
  for(let i=0;i<count;i++){
    const d=flying?q.r(6,38):q.r(2,12);
    origins.push(ground(x+d*Math.cos(i*2.4),z+d*Math.sin(i*2.4)));
    if(i%10===0)yield;
  }
  const matrix=new Matrix4(), point=new Vector3(), rotation=new Quaternion(), up=new Vector3(0,1,0), size=new Vector3();
  m.name=kind; m.frustumCulled=false;y.group.add(m);
  y.updates.push((dt,t)=>{
    for(let i=0;i<count;i++){
      const [u,h,v]=origins[i], phase=i*2.4+t*(kind==='frog'?5:2), a=t*.23+tau*i/count;
      let s=kind==='frog'?.38:1, yaw=i*2.71+.28*Math.sin(phase*.6);
      point.set(u,h,v);
      if(kind==='wind-fish'){
        point.set(u+14*Math.sin(a),34+i+6*Math.sin(a*.87),v+14*Math.cos(a));yaw=a+Math.PI/2;
      } else if(kind==='fireflies'){
        point.addScaledVector(up,1.32+Math.sin(phase)*.61);point.x+=Math.sin(a)*2;s=.72+.49*Math.sin(phase);
      } else if((kind==='frog'&&point.distanceToSquared(y.play.at)>36)||small)point.y+=Math.max(0,Math.sin(phase))**6*.49;
      m.setMatrixAt(i,matrix.compose(point,rotation.setFromAxisAngle(up,yaw),size.set(s,s*(1+.03*Math.sin(phase)),s)));
    }
    m.instanceMatrix.needsUpdate=true;
  });
}
export function life(p:Places){
  return homes.map(([id,x,z,n])=>site(p,id,y=>animals(y,id,x,z,n),id==='wind-fish'?145:61,14,ground(x,z)));
}
