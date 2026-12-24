import { ground } from './far-solids.ts';
import type { ZoneId } from './wilds.ts';

export type ToyKind='fan'|'bell'|'drum'|'reed'|'balance'|'well'|'bloom'|'flock';
export type Trigger='slap'|'still'|'jump'|'pass'|'swim';
function toy(zone:ZoneId,id:string,x:number,z:number,kind:ToyKind,on:Trigger,pair=false) {
  return {zone,id,at:ground(x,z),kind,on,pair};
}
export const TOYS=[
  toy('longgrass','windmill',-19,91,'fan','pass'),
  toy('longgrass','crow-bush',-37,144,'flock','slap'),
  toy('longgrass','polite-daisies',23,125,'bloom','still'),
  toy('longgrass','tipping-log',-25,239,'balance','pass',true),
  toy('sogwood','bowing-rushes',-141,209,'reed','pass'),
  toy('sogwood','diving-bell',-132,266,'bell','swim'),
  toy('sogwood','frog-drum',-194,231,'drum','jump',true),
  toy('sogwood','lily-lamps',-254,228,'bloom','still'),
  toy('redleaf','leaf-storm',90,173,'flock','jump'),
  toy('redleaf','cherry-well',181,169,'well','slap'),
  toy('redleaf','turning-leaves',250,149,'fan','pass'),
  toy('redleaf','woodpecker',271,209,'drum','slap',true),
  toy('olddam','mud-bubbles',-67,321,'well','jump'),
  toy('olddam','reed-organ',-86,362,'reed','pass'),
  toy('olddam','twin-bells',-69,389,'bell','slap',true),
  toy('olddam','dust-devil',50,412,'flock','still'),
  toy('whitetooth','frost-flower',-135,470,'bloom','still'),
  toy('whitetooth','snowball-well',-201,563,'well','jump'),
  toy('whitetooth','icicle-chimes',-243,465,'bell','pass',true),
  toy('whitetooth','snow-geese',-181,498,'flock','slap'),
  toy('windysteps','first-wind',121,422,'fan','pass'),
  toy('windysteps','kite-spar',201,502,'balance','jump',true),
  toy('windysteps','dancing-flutes',218,534,'reed','slap'),
  toy('windysteps','skylarks',195,585,'flock','still'),
  toy('drop','river-drum',-81,469,'drum','slap',true),
  toy('drop','feather-grass',-53,508,'reed','pass'),
  toy('drop','last-bucket',-49,565,'well','jump'),
  toy('drop','cloud-bells',-40,610,'bell','still',true),
];
export type Toy = typeof TOYS[number];
export interface Paw { x:number; y:number; z:number }
export function answer(toy:Toy,body:Paw,action:Trigger,company:Iterable<Paw>) {
  const [x,y,z]=toy.at;
  const near=(p:Paw)=>Math.abs(p.y-y)<3.6 && Math.hypot(p.x-x,p.z-z)<4.6;
  if(toy.on!==action || !near(body)) return 0;
  if(toy.pair) for(const other of company) if(near(other) && (body.x-x)*(other.x-x)<0) return 2;
  return 1;
}
