// Reynolds' separation, alignment and cohesion, with a fading splash fear. Browser only, one mesh per kind.
import { Group, InstancedMesh, Object3D } from 'three';
import { Kit } from '../engine/kit.ts';
import { paint } from '../engine/paint.ts';
import { CREEK_LEVEL } from '../../shared/plan.ts';
import { POND } from '../../shared/pond.ts';

interface Bird { x: number; z: number; vx: number; vz: number; homeX: number; homeZ: number; y: number }
export class Flocks {
  readonly group = new Group();
  private schools: { mesh: InstancedMesh; list: Bird[]; birds: boolean }[] = [];
  private dummy = new Object3D();
  private fear = { x: 0, z: 0, left: 0 };
  private clock = 0;
  private left = 0;
  constructor(low: boolean) {
    for (const birds of [false, true]) {
      const k = new Kit(93);
      if (birds) { k.rock(0,0,0,0.07,0.07,0.2,{color:'#c8bda8',kind:'fur'},7); k.tube([[-0.6,0.1,-0.05],[0,0,0],[0.6,0.1,-0.05]],0.04,{color:'#b2aca1'},5); }
      else { k.rock(0,0,0,0.06,0.1,0.23,{color:'#b39c66',kind:'wet'},7); k.log([0,0,-0.18],[0,0,-0.35],0.045,0.11,{color:'#927c4f'},5); }
      const n = birds ? (low ? 8 : 16) : (low ? 16 : 32), mesh = new InstancedMesh(k.build(), paint({}, true), n), list: Bird[] = [];
      for(let i=0;i<n;i++) { const creek = !birds && i%3===0, a=i*2.39996, r=birds?8:creek?0.35:2; const x=birds?0:creek?9.4:0, z=birds?-60:creek?17:0; list.push({x:x+Math.sin(a)*r,z:z+Math.cos(a)*r,vx:Math.cos(a)*0.6,vz:-Math.sin(a)*0.6,homeX:x,homeZ:z,y:birds?19+(i%4)*0.7:creek?CREEK_LEVEL-0.22:POND.water-0.3}); }
      mesh.frustumCulled = false; this.group.add(mesh); this.schools.push({mesh,list,birds});
    }
  }
  scatter(x: number,z: number): void { this.fear={x,z,left:4}; }
  tick(dt: number): void {
    this.clock+=dt; this.left+=dt; if(this.left<0.05)return; const step=Math.min(0.1,this.left);this.left=0;this.fear.left=Math.max(0,this.fear.left-step);
    for(const {mesh,list,birds} of this.schools) {
      const next=list.map(a=>{let sx=0,sz=0,ax=0,az=0,cx=0,cz=0,n=0;
        for(const b of list)if(a!==b&&a.homeZ===b.homeZ){const dx=a.x-b.x,dz=a.z-b.z,d=Math.hypot(dx,dz);if(d<3){n++;ax+=b.vx;az+=b.vz;cx+=b.x;cz+=b.z;if(d<0.7){sx+=dx/(d*d+0.01);sz+=dz/(d*d+0.01);}}}
        let vx=a.vx+(sx*0.5+(n?ax/n-a.vx:0)*0.7+(n?cx/n-a.x:0)*0.15+(a.homeX-a.x)*0.08)*step;
        let vz=a.vz+(sz*0.5+(n?az/n-a.vz:0)*0.7+(n?cz/n-a.z:0)*0.15+(a.homeZ-a.z)*0.08)*step;
        const dx=a.x-this.fear.x,dz=a.z-this.fear.z,d=Math.hypot(dx,dz);if(this.fear.left&&d<(birds?24:10)){vx+=dx/(d+0.1)*step*5;vz+=dz/(d+0.1)*step*5;}
        const speed=Math.hypot(vx,vz)||1,limit=birds?2.2:this.fear.left?2:0.65;vx=vx/speed*Math.min(limit,speed);vz=vz/speed*Math.min(limit,speed);
        let x=a.x+vx*step,z=a.z+vz*step;
        const rx=a.homeZ===17?0.7:birds?22:3.5,rz=a.homeZ===17?2.2:birds?14:5;
        if(Math.abs(x-a.homeX)>rx){vx=-vx;x=a.x;}if(Math.abs(z-a.homeZ)>rz){vz=-vz;z=a.z;}
        return {...a,x,z,vx,vz};});
      next.forEach((a,i)=>{Object.assign(list[i]!,a);this.dummy.position.set(a.x,a.y+(birds?Math.sin(this.clock*2+i)*0.15:0),a.z);this.dummy.rotation.set(birds?Math.sin(this.clock*7+i)*0.15:0,Math.atan2(a.vx,a.vz),birds?Math.sin(this.clock*7+i)*0.12:0);this.dummy.updateMatrix();mesh.setMatrixAt(i,this.dummy.matrix);});mesh.instanceMatrix.needsUpdate=true;
    }
  }
}
