import { DoubleSide, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { PEOPLE } from '../../../shared/far-solids.ts';
import { Kit, type Look } from '../../engine/kit.ts';
import { lite, cut, dark, egg, fire, gold, iron, moss, ring, sides, site, stone, tau, white, wood, type Yard } from '../patches/joinery.ts';
import type { Places } from '../patches/places.ts';

const pupil='#161629', cream='#ffe5bc', scarlet='#c23727';
function eyes(k:Kit,w:number,h:number,z:number,r=.072){
  for(const s of sides){
    egg(k,s*w,h,z,r,r*1.27,r,pupil);
    egg(k,s*w-r*.3,h+r*.47,z+r*.85,r*.29,r*.34,r*.22,white,4);
  }
}
function snail(k:Kit,id:string){
  const shell=id.endsWith('a')?'#d35b26':id.endsWith('b')?'#77457a':'#2c8179';
  egg(k,0,.17,0,.34,.19,.66,cream); egg(k,0,.42,.41,.29,.28,.27,cream);
  egg(k,0,.55,-.18,.41,.48,.47,shell,9);
  for(const s of sides){
    k.tube([[s*.12,.53,.48],[s*.21,.89,.55]],.047,cut,5);
    egg(k,s*.21,.89,.55,.12,.115,.115,cream);
    k.tube(Array.from({length:16},(_,i)=>[s*(.42-.006*i),.55+.02*i*Math.sin(i*.64),-.18+.02*i*Math.cos(i*.64)]),.039,cut,4);
  }
  eyes(k,.21,.9,.639,.061);
}
function frog(k:Kit,toad:boolean) {
  const green=toad?'#ba7745':'#86b83a';
  egg(k,0,.4,0,.61,.45,.56,green,9);egg(k,0,.44,.36,.48,.37,.29,cream,8);
  egg(k,0,.84,.11,.69,.32,.51,green,9);
  for(const s of sides){
    egg(k,s*.35,1.08,.24,.23,.25,.24,green);
    egg(k,s*.53,.24,-.14,.29,.22,.31,green);
    egg(k,s*.31,.12,.39,.15,.105,.32,green);
  }
  eyes(k,.35,1.14,.44,.112);
  egg(k,0,.82,.616,.28,toad?.015:.119,.05,'#662134');
  if(!toad) k.at(.33,.64,.41,.33,()=>egg(k,0,0,0,.18,.15,.12,scarlet));
}
function ungulate(k:Kit,moose:boolean){
  const hide=moose?'#814232':'#cd7632';
  egg(k,0,1.05,0,.61,.66,1.03,hide,9);
  egg(k,0,1.64,.59,.53,.82,.5,hide,8);
  egg(k,0,2.15,.81,.69,.64,.64,hide,9);
  for(const s of sides){
    for(const t of sides) k.tube([[s*.34,1,t*.6],[s*.42,.14,t*.62],[s*.42,.02,t*.63]],.136,dark,6);
    k.tube([[s*.36,2.43,.7],[s*1.15,2.8,.71],[s*1.33,3.28,.56]],.13,cut,6);
    if(moose)egg(k,s*1.19,2.99,.66,.41,.38,.13,cut);
    for(let j=0;j<3;j++) k.log([s*(.78+j*.27),2.72,.71],[s*(.84+j*.34),3.41-.11*Math.cos(j),.52],.107,.025,cut,5);
    egg(k,s*.62,2.2,.73,.31,.18,.12,hide);
  }
  egg(k,0,1.97,1.37,.7,.36,.43,'#c88759',8);
  eyes(k,.37,2.39,1.29,.084);
  for(const s of sides) egg(k,s*.37,2.04,1.73,.084,.058,.05,pupil);
  if(moose) k.at(0,1.47,1.11,0,()=>{for(const s of sides) egg(k,s*.21,0,0,.24,.19,.08,scarlet);});
}
function mammal(k:Kit,id:string) {
  const badger=id==='badger-painter',mole=id==='upside-down-cousin',keeper=id==='lamp-keeper',captain=id==='boat-owner',beaver=id==='bath-beaver';
  const fur=badger?'#554d57':mole?'#714952':beaver?'#ad7a53':keeper?'#c37f48':captain?'#89503e':'#bd774b';
  egg(k,0,.48,0,.46,.52,.4,fur,8);egg(k,0,.45,.27,.3,.41,.19,cream);
  egg(k,0,1.01,.06,.48,.44,.415,badger?cream:fur,9);
  for(const s of sides){
    egg(k,s*.28,.115,.13,.2,.12,.26,fur);
    egg(k,s*.45,.49,.18,.14,.23,.14,fur);
    egg(k,s*.32,1.3,.01,.17,.175,.104,fur);
    egg(k,s*.32,1.3,.09,.103,.11,.044,'#f0957b');
    if(badger) egg(k,s*.24,1.08,.394,.13,.29,.09,pupil);
    if(mole) for(let i=0;i<3;i++)egg(k,s*.45+i*.058,.46,.3,.045,.061,.108,cream);
  }
  egg(k,0,.934,.42,.285,.19,.17,cream);
  egg(k,0,1,.58,mole?.19:.101,mole?.15:.075,.082,mole?'#f47d7f':pupil);
  // She sleeps through all of it, so hers are two closed lids.
  if(id==='snore-vole') for(const s of sides) egg(k,s*.2,1.13,.43,.085,.02,.03,pupil,5);
  else eyes(k,.216,1.14,badger?.484:.421,.066);
  if(beaver) {
    for(const s of sides) k.board(s*.077,.81,.55,.13,.22,.073,white);
    egg(k,0,1.41,-.03,.32,.14,.29,white);
  }
  if(captain||badger||keeper) {
    egg(k,0,1.43,.02,.5,.18,.44,keeper?scarlet:captain?white:'#244d43',8);
    egg(k,0,1.39,.37,.41,.063,.29,captain?iron:keeper?scarlet:'#244d43');
    if(keeper) {egg(k,0,1.64,0,.137,.141,.14,white);k.lantern(.58,.29,.35,.61,0);}
    if(captain) egg(k,0,1.48,.469,.097,.093,.04,gold);
    if(badger) {
      k.log([.53,.31,.3],[.71,1.42,.2],.052,.077,wood,5);
      egg(k,.72,1.53,.2,.13,.21,.12,scarlet);
    }
  }
  if(id==='dinner-vole'){
    ring(k,0,.77,0,.41,.08,{color:scarlet});
    k.board(.31,.59,.34,.14,.44,.084,{color:scarlet});
  }
  if(id==='dinner-hedgehog'){
    k.turned([[0,.27],[.38,.34],[.41,.42],[0,.48]],cut,10,0,0,.62);
    for(let i=0;i<5;i++) egg(k,Math.sin(i)*.19,.48,.62+Math.cos(i)*.18,.08,.09,.1,scarlet);
    egg(k,0,1.43,0,.46,.111,.44,moss);
  }
  if(id==='dinner-hedgehog') for(let i=0;i<20;i++){
    const a=i*2.4;
    k.tube([[Math.sin(a)*.4,.79+Math.cos(a)*.47,-.17],[Math.sin(a)* .81,.88+Math.cos(a)*.77,-.39]],t=>.135-.13*t,dark,5);
  }
}
function scarecrow(k:Kit) {
  k.log([0,-.46,0],[0,2,0],.15,.091,dark);
  k.log([-1.4,1.49,0],[1.4,1.49,0],.089,.082,cut);
  k.turned([[.67,.61],[.48,1.58],[.27,1.76]],{kind:'cloth',color:'#34777a'});
  for(const s of sides){
    egg(k,s*.73,1.51,0,.56,.21,.26,'#34777a');
    for(let j=-2;j<=2;j++) k.tube([[s*1.04,1.49,0],[s*1.54,1.49+j*.112,0]],.049,cut,4);
  }
  egg(k,0,2.07,.08,.48,.53,.46,cut,9);
  k.turned([[0,2.36],[.87,2.37],[.93,2.48],[.41,2.53],[.26,2.94],[0,2.98]],gold,11);
  ring(k,0,2.61,0,.39,.065,{color:scarlet});
  k.log([0,2,.43],[.16,1.89,.96],.128,.01,{color:'#f0641e'});
  eyes(k,.21,2.15,.48,.08);ring(k,0,1.69,0,.45,.11,{color:scarlet});
  k.board(.34,1.39,.46,.28,.61,.085,{color:scarlet});
}
function sofa(k:Kit){
  const velvet:Look={color:'#377658',kind:'cloth'}, plush:Look={...velvet,color:'#61935c'};
  k.block(0,.33,0,3.43,.26,1.53,dark);
  for(const s of sides) {
    for(const t of sides) k.log([s*1.52,-.22,t*.66],[s*1.43,.46,t*.53],.087,.136,wood,6);
    k.block(s*.69,.6,.17,1.37,.39,1.33,plush,.18);
    k.block(s*1.58,.76,.05,.49,.86,1.69,velvet,.22);
    egg(k,s*1.58,1.06,.07,.31,.31,.95,plush,9);
    ring(k,s*1.58,1.11,.914,.11,.028,gold);
    k.at(s*.98,1.07,.09,0,()=>k.block(0,0,0,.74,.71,.29,s===1?cut:{color:'#d46635',kind:'cloth'},.135),-.34,s*.21);
  }
  k.block(0,1.14,-.54,3.29,1.4,.51,velvet,.24);
  egg(k,0,1.67,-.54,1.73,.38,.31,velvet,12);
  for(let j=0;j<2;j++) for(let i=-2;i<=2;i++)egg(k,i*.48+j*.2,1.19+j*.34,-.277,.058,.058,.031,gold);
  k.tube([[-1.51,1.71,-.45],[-.61,1.99,-.42],[.16,2.06,-.42],[1.43,1.76,-.45]],.035,cut);
}
function fish(k:Kit,bowl:boolean){
  egg(k,0,.32,0,.4,.3,.25,'#ff8034',9);egg(k,-.39,.32,0,.21,.29,.058,scarlet);
  egg(k,0,.55,0,.21,.16,.067,gold);eyes(k,.156,.394,.22,.067);
  if(bowl){
    ring(k,0,.82,0,.46,.046,white);ring(k,0,-.09,0,.39,.047,white);
    for(const s of sides) k.tube([[s*.36,-.1,0],[s*.58,.14,0],[s*.59,.51,0],[s*.43,.81,0]],.022,white,5);
  }
}
/** One bee, nose to the front. */
export function bee(k:Kit,x:number,y:number,z:number){
  egg(k,x,y,z,.125,.112,.15,gold,6);
  for(const d of [-.075,.02]) egg(k,x,y,z+d,.129,.117,.03,pupil,6);
  for(const s of sides){ egg(k,x+s*.12,y+.13,z-.02,.11,.02,.06,white,5); egg(k,x+s*.055,y+.035,z+.125,.026,.03,.02,pupil,5); }
}
export function sculpt(k:Kit,id:string){
  if(id.includes('snail')) snail(k,id);
  else if(id==='moose'||id==='deer') ungulate(k,id==='moose');
  else if(id.includes('frog')||id==='stove-toad') frog(k,id==='stove-toad');
  else if(id==='scarecrow') scarecrow(k);
  else if(id==='the-sofa') sofa(k);
  else if(id.includes('fish')) fish(k,id==='bowl-fish');
  else if(id==='drop-wren'){
    egg(k,0,.21,0,.22,.23,.29,wood);egg(k,0,.39,.14,.18,.16,.21,cut);
    k.log([0,.36,.29],[0,.37,.55],.072,.01,gold);eyes(k,.116,.437,.295,.039);
    k.log([0,.16,-.15],[0,.42,-.42],.094,.03,dark);
  } else if(id==='bees'){
    for(let i=0;i<9;i++){
      const x=Math.sin(i*2.4)*.66,z=Math.cos(i*2.4)*.66,h=1+i*.096;
      bee(k,x,h,z);
    }
  } else if(id==='echo'){
    for(const s of sides) egg(k,s*1.2,1.5,-1,1.22,2.35,1.23,stone,9);
    for(let i=0;i<3;i++) k.tube(Array.from({length:13},(_,j)=>[Math.cos(j*tau/12)*(.54+.17*i),1.64+Math.sin(j*tau/12)*(.62+.21*i),.21*i]),.087,i===2?gold:dark,5);
    eyes(k,.66,2.95,.01,.19);
  } else mammal(k,id);
}
function body(y:Yard,id:string,m:Mesh) {
  const at=PEOPLE[id];
  m.name=id;m.position.set(...at);
  y.play.props.set(id,m);
  const s=id==='moose'?1.15:id==='stove-toad'?1.61:id==='snore-vole'?.44:id==='marsh-frogs'?.64:id==='ice-fish'?1.6:1;
  const yaw=id==='boat-owner'?2.42:id==='moose'?1.94:id==='drop-wren'?.51:0;
  if(id==='ice-fish') m.rotation.x=-.66;
  if(id==='bowl-fish'){
    const glass=new Mesh(new SphereGeometry(.607,16,10),new MeshBasicMaterial({color:'#73cffc',side:DoubleSide,transparent:true,opacity:.17}));
    glass.position.y=.37;m.add(glass);
  }
  y.updates.push((_,t)=>{
    const mood=y.play.moods.get(id), talking=mood==='talking',happy=mood==='pleased';
    const phase=t*(talking?14:happy?9:2.3)+at[0];
    const bob=Math.sin(phase), still=id==='the-sofa'||id==='echo', swarm=id==='bees';
    const breath=still&&!talking&&!happy?.003:happy?.11:talking?.085:id.includes('frog')?.078:.023;
    m.scale.set(s*(1-bob*breath*.38),s*(1+bob*breath),s);
    m.rotation.y=yaw+(swarm?t*1.51:still?0:Math.sin(phase*.53)*.19);
    m.rotation.z=bob*(talking?.09:happy?.17:still?0:.025);
    if(!still)m.position.y=at[1]+(happy?.43*Math.abs(bob):swarm?.24*bob:0);
  });
}
export function folk(p:Places){
  return Object.entries(PEOPLE).map(([id,at])=>site(p,'folk-'+id,{
    fixed:function*({k}){sculpt(k,id);},pose:(y,m)=>body(y,id,m),
  },id==='moose'||id==='the-sofa'?67:lite?35:45,2,at));
}
