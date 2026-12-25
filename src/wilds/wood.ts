import { Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget } from 'three';
import { Vector3, type BufferGeometry, type WebGLRenderer } from 'three';
import { outskirts } from '../../shared/plan.ts';
import { forest, type Species, type ValleyTree } from '../../shared/wilds.ts';
import { canopy, canopyGeometry, CARD_VERT, leafAtlas, type Puff } from '../engine/foliage.ts';
import { Kit } from '../engine/kit.ts';
import { makePaint } from '../engine/paint.ts';
import { valleyMaps } from '../engine/land.ts';
import { quality, tier } from '../engine/quality.ts';
import { inTurn, sliced } from '../engine/slices.ts';

import { U, GLSL_WORLD } from '../engine/uniforms.ts';
import type { Walk } from '../engine/walk.ts';
import { OAK, MAPLE, trunkGeometry } from '../town/wild.ts';

const species: Species[] = ['oak','maple','pine','snag','birch'];
const lite = tier === 'low';
const needles: Puff[] = Array.from({length: 8},(_,i)=>({c:[0,3+i*1.14,0],r:2.92-i*.31,squash:.64+i*.14}));

function birch() {
  const k=new Kit(27), pale={color:'#e3d7b9',kind:'bark'} as const;
  k.tube([[0,-.7,0],[0,3,0],[.28,6,0],[-.2,11,0]], t=>.33-.26*t,pale,7);
  k.log([.15,4.7,0],[-1.24,7,.4],.13,.035,pale,5);
  k.log([.25,6,0],[1.54,8.1,-.2],.1,.035,pale,5);
  for(let i=0;i<13;i++) {
    const y=.4+.42*i, x=Math.max(0,y-3)*.093, r=.31-.026*y;
    k.rock(x+Math.cos(i*2)*r*.75,y,Math.sin(i*2)*r*.75,r*.8,k.r(.035,.09),r*.7,{color:'#514334'},3);
  }
  return k.build();
}

function drowned() {
  const k = new Kit(551), bark = {color:'#67504a',kind:'bark',moss:.74} as const;
  k.tube([[0,-1,0],[0,2,0],[.6,5,0],[.3,7,.3],[1,10,.4]],t => .86-.72*t,bark,7);
  k.log([.45,4,0],[-2,6,0],.35,.21,bark,6);
  k.log([-2,6,0],[-2.4,8,-.3],.22,.06,bark,5);
  k.log([.4,6,.3],[2,7,-1.8],.25,.12,bark,6);
  for(let j=0;j<6;j++) {
    const x=Math.cos(j*1.047), z=Math.sin(j*1.047);
    k.tube([[0,3,0],[x,1,z],[x*2.4,1.3,z*2.4],[x*3.3,-1,z*3.3]],t=>.48-.32*t,bark,5);
    k.rock(x*1.13,1.36,z*1.13,.24,.12,.25,{kind:'glow',color:'#47caaa',glow:2.3},3);
  }
  return k.build();
}

type Specimen = { bark: BufferGeometry; leaves?: BufferGeometry };
function* specimens() {
  const shapes: Specimen[]=[];
  for(const name of species) {
    if(name==='snag') shapes.push({bark:drowned()});
    else {
      const leaves=canopyGeometry(name==='oak'?OAK:name==='pine'?needles:MAPLE,{
        dark:'#637a87',mid:'#c7d0af',light:'#fff7cc',leaf:name==='pine'?'pine':'broad',
        size:lite?1.77:1.17, density:2.15, seed:51,
      });
      const bark=name==='birch'?birch():trunkGeometry(name);
      shapes.push({bark,leaves});
    }
    yield;
  }
  return shapes;
}

/** Four portraits per species. Red and green store the normal in camera space, blue the
 * leaf value (zero for wood). Light and mist are evaluated out in the valley, every frame. */
async function portraits(gl: WebGLRenderer, shapes: Specimen[]) {
  const height=8*shapes.length;
  const scene=new Scene(), camera=new OrthographicCamera(-32,32,height,-height,.1,100);
  camera.position.z=50;
  const wood=new ShaderMaterial({
    vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'void main(){gl_FragColor=vec4(.5,.5,0.,1.);}',
  });
  const foliage=new ShaderMaterial({
    uniforms:{...U,uLeaf:{value:leafAtlas()},uShake:{value:0}},defines:{LAMPS:quality.lamps,SWAY_M:'0.0'},side:DoubleSide,
    vertexShader:`${GLSL_WORLD}
      ${CARD_VERT}
      varying vec3 outwards;
      void main(){vec3 w; gl_Position=projectionMatrix*cardPosition(w,outwards);}`,
    fragmentShader:`uniform sampler2D uLeaf; varying vec3 vUv2,outwards; varying float vShade;
      void main(){
        float cell=floor(vUv2.z+.5);
        vec2 tile=vec2(mod(cell,2.),1.-floor(cell/2.));
        vec4 t=texture2D(uLeaf,(tile+clamp(vUv2.xy,.01,.99))*.5);
        if(t.a<.42) discard;
        gl_FragColor=vec4(.5+.5*normalize(outwards).xy,.24+.76*t.r*vShade,1.);
      }`,
  });
  shapes.forEach(({bark,leaves},row)=>{
    for(let i=0;i<4;i++) {
      const tree=new Group();
      tree.add(new Mesh(bark,wood));
      if(leaves) tree.add(new Mesh(leaves,foliage));
      tree.position.set(-24+16*i,1-height+16*row,0);
      tree.rotation.y=i*Math.PI/2;
      scene.add(tree);
    }
  });
  const side=lite?512:1024, target=new WebGLRenderTarget(side,side*shapes.length/4,{generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
  const previousTarget = gl.getRenderTarget();
  gl.setRenderTarget(target);
  const compiled = gl.compileAsync(scene, camera);
  gl.setRenderTarget(previousTarget);
  await compiled;

  // Upload and draw one row between game frames. The rows occupy disjoint parts of the atlas.
  const trees = scene.children.slice();
  scene.clear();
  for (let row = 0; row < shapes.length; row++) await inTurn(() => {
    const alpha = gl.getClearAlpha(), previous = gl.getRenderTarget(), clear = gl.autoClear;
    target.texture.generateMipmaps = row === shapes.length - 1;
    scene.add(...trees.slice(row * 4, row * 4 + 4));
    const start = performance.now();
    try {
      gl.setClearAlpha(0); gl.setRenderTarget(target);
      gl.autoClear = row === 0;
      gl.render(scene, camera);
    } finally {
      gl.setRenderTarget(previous); gl.setClearAlpha(alpha); gl.autoClear = clear;
      scene.clear();
    }
    performance.measure('build-tree-portraits', { start, end: performance.now() });
  });
  wood.dispose(); foliage.dispose();
  return target.texture;
}

function pigment(t: ValleyTree) {
  const tones = t.species==='birch' ? ['#d27e17','#ffbc18','#e39516','#ffdd42'] : t.zone==='redleaf' ? ['#9c1521','#d63819','#ec5921','#ffc22b'] :
    t.zone==='sogwood' ? ['#255053','#276457','#3a8882','#66649b'] :
    t.zone==='whitetooth' ? ['#315163','#426370','#66939c','#9bc1c2'] : ['#386644','#63913a','#92a535','#d99732'];
  return new Color(tones[Math.floor(t.tint*4)]);
}

// Bark has the painted material, which leaves the world's own words to its fragments.
const BOW = GLSL_WORLD.slice(GLSL_WORLD.indexOf('uniform vec4 uPaw[3]'), GLSL_WORLD.indexOf('// Bend a leaf over'));

// The same screen-door pattern in both materials gives each pixel to just one version.
const fade = `float grain = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float fade=smoothstep(38.,57.,distance(uPlayer.xz,root));`;

function* farWood(trees: ValleyTree[], atlas: Awaited<ReturnType<typeof portraits>>) {
  const g=new PlaneGeometry(1,1), labels=new Float32Array(trees.length*2);
  const mat = new ShaderMaterial({
    uniforms:{...U,uStroke:valleyMaps.uStroke,atlas:{value:atlas}},defines:{LAMPS:quality.lamps},alphaToCoverage:true,
    vertexShader:`${GLSL_WORLD}
      attribute vec2 label; varying vec2 st,root; varying vec3 pos,dye,right; uniform sampler2D uStroke;
      void main(){
        vec3 base=instanceMatrix[3].xyz;
        root=base.xz; dye=instanceColor;
        vec3 dir=normalize(cameraPosition-base);
        right=normalize(vec3(dir.z,0.,-dir.x));
        float angle=label.y-atan(dir.x,dir.z);
        float turn=mod(floor(.5+angle*.63661977),4.);
        st=(uv+vec2(turn,label.x))/vec2(4.,${species.length}.);
        float size=length(instanceMatrix[0].xyz);
        pos=base+size*(position.x*16.*right+vec3(0.,uv.y*16.-1.,0.));
        vec3 bow=pressed(root); float tall=max(0.,pos.y-base.y);
        // A wood that has been stroked stays combed for a while.
        vec4 nap=texture2D(uStroke,(root+vec2(384.5,64.5))/769.); vec2 lay=(nap.rg*2.-1.)*nap.b;
        bow.xy+=lay*.62; bow.z+=nap.b*.16; dye=mix(dye,dye*1.7+vec3(.16,.15,.07),nap.b*.85); dye=turned(dye,root);
        pos.xz+=bow.xy*tall*.62; pos.y-=tall*(bow.z*.34+.2*min(1.,length(bow.xy)));
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
        if(distance(root,uPlayer.xz)<38.)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`${GLSL_WORLD}
      uniform sampler2D atlas; varying vec2 st,root; varying vec3 pos,dye,right;
      void main(){
        ${fade}
        if(grain>=fade) discard;
        vec4 card=texture2D(atlas,st);
        if(card.a<.30) discard;
        vec3 packedNormal=card.rgb/card.a;
        vec2 xy=packedNormal.xy*2.-1.;
        vec3 n=right*xy.x+vec3(0.,xy.y,0.)+vec3(-right.z,0.,right.x)*sqrt(max(.01,1.-dot(xy,xy)));
        vec3 wood=st.y>.8 ? vec3(.62,.52,.41) : vec3(.19,.11,.065);
        vec3 base=packedNormal.b<.12 ? wood : dye*packedNormal.b;
        float sun=paintRamp(dot(n,uSunDir))*sunlight(pos);
        vec3 c=base*(uSkyMid*.54+uSunCol*(.11+.38*sun)+uRimCol*.12);
        gl_FragColor=vec4(air(c,pos,cameraPosition),min(1.,card.a*1.7));
      }`,
  });
  const mesh=new InstancedMesh(g,mat,trees.length), matrix=new Matrix4();
  for (const [i,t] of trees.entries()) {
    labels.set([species.indexOf(t.species),t.yaw],i*2);
    mesh.setMatrixAt(i,matrix.makeScale(t.size,t.size,t.size).setPosition(t.x,t.y-.18,t.z));
    mesh.setColorAt(i,pigment(t));
    yield;
  }
  g.setAttribute('label',new InstancedBufferAttribute(labels,2));
  mesh.frustumCulled=false;
  return mesh;
}

function nearWood(group: Group, bark: BufferGeometry, leaves?: BufferGeometry) {
  const capacity=640, material=makePaint(), old=material.onBeforeCompile.bind(material);
  material.onBeforeCompile=(s,r)=>{
    old(s,r);
    s.vertexShader='varying vec2 root;\n'+s.vertexShader.replace('uniform vec4 uWind;',`uniform vec4 uWind;\n${BOW}`).replace('#include <begin_vertex>','#include <begin_vertex>\nroot=instanceMatrix[3].xz;')
      .replace('#include <project_vertex>', `vec4 stood=instanceMatrix*vec4(transformed,1.); vec3 bow=pressed(root); float tall=max(0.,stood.y-instanceMatrix[3].y);
        stood.xz+=bow.xy*tall*.62; stood.y-=tall*(bow.z*.34+.2*min(1.,length(bow.xy))); vWPos=stood.xyz;
        vec4 mvPosition=viewMatrix*stood; gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader='varying vec2 root;\n'+s.fragmentShader.replace('void main() {',`void main() { ${fade} if(grain<fade) discard;`);
  };
  material.customProgramCacheKey=()=> 'valley-bark';
  const trunk=new InstancedMesh(bark,material,capacity);
  trunk.receiveShadow=trunk.castShadow=true;
  const meshes: InstancedMesh[]=[trunk];
  if(leaves){
    const sample=canopy(leaves,'broad');
    const crown=new InstancedMesh(leaves,sample.material,capacity);
    crown.customDepthMaterial=sample.customDepthMaterial;
    crown.castShadow=true;
    const source=crown.material as ShaderMaterial, mat=source.clone();
    mat.uniforms=source.uniforms;
    mat.defines={...source.defines,BOW_M:'0.62'};
    mat.vertexShader='varying vec2 root;\n'+source.vertexShader.replace('vC = color;', 'root=instanceMatrix[3].xz; vC=turned(color*instanceColor,root);');
    mat.fragmentShader='varying vec2 root;\n'+source.fragmentShader.replace('vec4 t = leafTexel();',`${fade} if(grain<fade) discard; vec4 t = leafTexel();`);
    crown.material=mat;
    crown.setColorAt(0,new Color());
    meshes.push(crown);
  }
  for(const m of meshes) { m.frustumCulled=false; m.count=0; group.add(m); }
  return meshes;
}

function* allTrees() { yield* forest(); yield* outskirts(); }

export async function woods(group: Group, gl: WebGLRenderer, walk: Walk) {
  const shapes=await sliced(specimens()), trees: ValleyTree[]=[];
  const transforms: Matrix4[]=[], pigments: Color[]=[], scale=new Vector3();
  const cells = new Map<number,number[]>();
  const key = (x: number, z: number) => Math.floor(x/64)*32+Math.floor(z/64);
  function* grow(){
    for(const t of allTrees()) {
      const k=key(t.x,t.z);
      if(!cells.has(k)) cells.set(k,[]);
      cells.get(k)!.push(trees.length);
      trees.push(t);
      transforms.push(new Matrix4().makeRotationY(t.yaw).scale(scale.setScalar(t.size)).setPosition(t.x,t.y-.18,t.z));
      pigments.push(pigment(t));
      yield;
    }
    for(const {bark,leaves} of shapes) { yield; near.push(nearWood(group,bark,leaves)); }
  }
  const near: InstancedMesh[][]=[];
  await sliced(grow());
  group.add(await sliced(farWood(trees, await portraits(gl, shapes))));
  let x=Infinity,z=Infinity;
  let solids: ValleyTree['solid'][]=[];
  return (at: Vector3) => {
    if(Math.abs(at.x-x)+Math.abs(at.z-z)<5) return;
    x=at.x; z=at.z;
    for(const pair of near) for(const m of pair) m.count=0;
    walk.remove([],solids); solids=[];
    for(let dx=-64;dx<=64;dx+=64) for(let dz=-64;dz<=64;dz+=64) for(const i of cells.get(key(x+dx,z+dz)) ?? []) {
      const t=trees[i];
      const d=(t.x-x)**2+(t.z-z)**2;
      if(d>63*63) continue;
      if(d<24*24) solids.push(t.solid);
      const pair=near[species.indexOf(t.species)];
      for(const m of pair) {
        m.setMatrixAt(m.count,transforms[i]);
        if(m.instanceColor) m.setColorAt(m.count,pigments[i]);
        m.count++;
      }
    }
    walk.add([],solids);
    for(const pair of near) for(const m of pair) {
      m.visible=m.count>0;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor) m.instanceColor.needsUpdate=true;
    }
  };
}
