import { DataTexture, HalfFloatType, InstancedMesh, LinearFilter, Matrix4, MeshLambertMaterial, PlaneGeometry, RGBAFormat } from 'three';
import type { Group, Vector3 } from 'three';
import { carveAhead, takeCarving } from '../engine/ready.ts';
import { GROUND_LIGHT, VALLEY_GLSL, valleyMaps } from '../engine/land.ts';
import { quality } from '../engine/quality.ts';
import { mowing } from '../home/grounds.ts';

import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { inTurn, sliced } from '../engine/slices.ts';
import { OLD_SHORE } from '../../shared/far-places.ts';
import { carveTile, TILE, SIDE } from './relief.ts';

function soil(): MeshLambertMaterial {
  const m = new MeshLambertMaterial();
  m.defines = { LAMPS: quality.lamps };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms,U,valleyMaps);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${VALLEY_GLSL}
      varying vec3 vWPos;
      uniform vec3 uPlayer;`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vec2 p = (instanceMatrix * vec4(position,1.)).xz;
        float d = distance(p,uPlayer.xz);
        float y = texture2D(uRelief,valleyUv(p)).x;
        // Morph onto the next grid before dropping its spare triangles.
        if(d>80.) y = mix(y,bed(p,2.),smoothstep(80.,108.,d));
        if(d>192.) y = mix(y,bed(p,4.),smoothstep(192.,244.,d));
        transformed.y = y;
        vWPos = vec3(p.x,y,p.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${GLSL_WORLD}
      ${VALLEY_GLSL}
      varying vec3 vWPos;
      vec3 slope;`)
      .replace('#include <lights_lambert_pars_fragment>', GROUND_LIGHT)
      .replace('#include <color_fragment>', `
        vec2 p = vWPos.xz;
        if(max(abs(p.x),abs(p.y)) < 95.92) discard;
        vec2 uvLand = valleyUv(p);
        vec4 dye = texture2D(uDye,uvLand);
        vec4 map = texture2D(uRelief,uvLand);
        slope = vec3(map.y,sqrt(max(.0001,1.-dot(map.yz,map.yz))),map.z);
        vec4 big = texture2D(uDetail,p*.012);
        vec2 brush = p*.23+(big.rg-.5)*.22;
        vec4 fine = texture2D(uDetail,brush);
        float rag = fine.r*.6+big.b*.3+fine.g*.1-.5;
        float rock = 1.-smoothstep(.52,.87,slope.y+rag*.33);
        float snow = smoothstep(.3,.65,dye.b);
        float red = smoothstep(.06,.26,dye.r-dye.g);
        float y = vWPos.y;
        vec3 c = dye.rgb * (.87 + .42*fine.r + .46*rag);
        // Hairline fissures in the exposed bed, and gold flakes of fallen maple.
        float bowl = 1.-smoothstep(45.,78.,length((p-vec2(-4.,366.))*vec2(.86,1.)));
        c *= 1.-.45*bowl*(1.-smoothstep(.009,.048,texture2D(uDetail,p*.061+rag*.018).b));
        c += vec3(.29,.085,.005)*red*smoothstep(.63,.7,fine.b);
        float bands = y*.41+big.r*3.+rag*.7+p.x*.024;
        float strata = smoothstep(.25,.96,fract(bands))*(1.-smoothstep(.25,.55,fwidth(bands)));
        vec3 stone = mix(vec3(.19,.145,.14),vec3(.17,.235,.32),snow);
        stone = mix(stone,vec3(.36,.13,.065),red*.7)*(.65+.46*strata+.35*big.r+rag);
        stone += vec3(.34,.26,.15)*(1.-smoothstep(.09,.44,abs(y-${OLD_SHORE}+rag*.56)));
        c = mix(c,stone,rock);
        float trail = smoothstep(.17,.77,dye.a+rag*.9);
        vec3 path = mix(vec3(.54,.30,.122),vec3(.4,.52,.64),snow);
        c = mix(c,path*(.89+.48*rag+.2*fine.g),.92*trail);
        c *= 1. + map.w*.19*smoothstep(.42,.65,texture2D(uDetail,p*.0125-uWind.xy*uTime*.024).r);
        // Stroked land shines like velvet: pale where it lies away from you, deep where it lies towards you.
        vec4 nap = texture2D(uStroke,uvLand);
        vec2 lay = nap.rg*2.-1., from = normalize(cameraPosition.xz-p+vec2(.01)+uSunDir.xz*60.);
        float shine = .46-.8*dot(lay,from), firm = nap.b*(1.-.7*rock);
        c = mix(c, c*2.3+vec3(.26,.29,.13), firm*(.62+.38*smoothstep(-.4,.8,shine))); c *= 1.-.55*smoothstep(.12,.42,firm)*smoothstep(.75,.42,firm);
        c = turned(c,p);
        diffuseColor.rgb = c;
        slope.xz += (texture2D(uDetailN,brush).xy-.5)*.28;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix)*slope);')
      .replace('#include <fog_fragment>', `gl_FragColor.rgb = air(gl_FragColor.rgb + diffuseColor.rgb * (DUSK_FILL + lampLight(vWPos,slope)),vWPos,cameraPosition);`);
  };
  return m;
}

export async function earth(group: Group, focus: Vector3, places:string[] = []) {
  const jobs = Array.from({length:36}, (_,i) => {
    const x = i%6*TILE-384, z = Math.floor(i/6)*TILE-64;
    return { name: 'valley-'+i, args: [x,z], d: Math.hypot(x+64-focus.x,z+64-focus.z) };
  }).sort((a,b) => a.d-b.d).map((job,i) => ({...job, hand: (i%2) as 0|1}));
  const work = carveAhead([...jobs,...places.map((id,i)=>({name:'place/'+id,args:[],hand:(i%2) as 0|1}))]);
  const relief = new Uint16Array(SIDE*SIDE*4), dye = new Uint8Array(relief.length);
  for (const {name,args:[x,z]} of jobs) {
    await work.get(name);
    const tile = takeCarving(name) ?? await sliced(carveTile(x,z));
    await inTurn(() => {
      const n = (TILE+1)*4, r = tile.getAttribute('relief').array, c = tile.getAttribute('dye').array;
      for (let i = 0; i <= TILE; i++) {
        const o = ((z+64+i)*SIDE+x+384)*4;
        relief.set(r.subarray(i*n,i*n+n),o);
        dye.set(c.subarray(i*n,i*n+n),o);
      }
    });
  }
  const a = new DataTexture(relief,SIDE,SIDE,RGBAFormat,HalfFloatType), b = new DataTexture(dye,SIDE,SIDE);
  for (const t of [a,b]) { t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true; }
  valleyMaps.uRelief.value = a; valleyMaps.uDye.value = b;
  // Mow round the homes before the first upload, so the maps only travel once.
  await sliced(mowing());
  const mat = soil(), matrix = new Matrix4();
  const levels = [64,32,16].map(cells => {
    const grid = new PlaneGeometry(64,64,cells,cells).rotateX(-Math.PI/2);
    const mesh = new InstancedMesh(grid,mat,144);
    mesh.name = 'wild-land'; mesh.receiveShadow = true; mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  let lastX=Infinity, lastZ=Infinity;
  return (at: Vector3) => {
    // Keep a six metre guard outside each morph band. Most frames upload nothing.
    if (Math.abs(at.x-lastX)+Math.abs(at.z-lastZ)<6) return;
    lastX=at.x; lastZ=at.z;
    for (const m of levels) m.count = 0;
    for (let z = -32; z < 704; z += 64) for (let x = -352; x < 384; x += 64) {
      if (Math.max(Math.abs(x),Math.abs(z)) < 64) continue;
      const d = Math.hypot(Math.max(0,Math.abs(x-at.x)-32),Math.max(0,Math.abs(z-at.z)-32));
      const m = levels[d < 114 ? 0 : d < 250 ? 1 : 2];
      m.setMatrixAt(m.count++,matrix.makeTranslation(x,0,z));
    }
    for (const m of levels) m.instanceMatrix.needsUpdate = true;
  };
}
