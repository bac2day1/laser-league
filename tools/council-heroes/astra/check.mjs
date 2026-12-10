// Uses the same loader, decoder, skinned mesh and animation mixer as the game.
// `node check.mjs --render` also records exact sampled skin matrices for the Blender sheet.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'meshoptimizer';
import {AnimationMixer, LoopOnce, Vector3, Matrix4} from 'three';

const here=path.dirname(fileURLToPath(import.meta.url)), root=path.resolve(here,'../../..');
const output=path.join(root,'assets','council-heroes','astra');
const manifest=JSON.parse(readFileSync(path.join(output,'manifest.json')));
const reference=readFileSync(path.join(root,'assets_src','kaykit','_build','protagonist-a.glb'));
function glb(buf) {
  const len=buf.readUInt32LE(12);
  return [JSON.parse(buf.toString('utf8',20,20+len)),buf.subarray(28+len)];
}
const [original,sourceBin]=glb(reference);
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load=async file=>{
  const b=readFileSync(file);
  return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
};
const animations=(await load(path.join(root,'assets','kk','anims.glb'))).animations;
assert.equal(animations.length,49);
const samplePoses={
  titan:['Melee_Unarmed_Idle',.35],pulse:['Running_B',.50],shade:['Ranged_1H_Aiming',.50],
  striker:['Throw',.55],blaze:['Waving',.42],volt:['Crouching',.74],phantom:['Ranged_Magic_Raise',.73],
};
const frames={};
function invbind(j,bin,i) {
  const acc=j.accessors[j.skins[0].inverseBindMatrices],bv=j.bufferViews[acc.bufferView];
  const start=(acc.byteOffset||0)+(bv.byteOffset||0)+(bv.byteStride||64)*i;
  return bin.subarray(start,start+64);
}
for(const {id,glb:filename} of manifest.heroes) {
  const file=path.join(output,filename);
  const [g,bin]=glb(readFileSync(file));
  assert.equal(g.animations,undefined);
  assert.equal(g.meshes.length,1); assert.equal(g.skins.length,1);
  assert.equal(g.skins[0].joints.length,23);
  assert(g.buffers.every(b=>!b.uri)&&(g.images||[]).every(im=>!im.uri));
  assert(g.nodes.some(n=>n.name==='Rig_Medium'));
  for(const [i,index] of g.skins[0].joints.entries()) {
    const node=g.nodes[index],native=original.nodes.find(n=>n.name===node.name);
    for (const attr of ['translation','rotation','scale','matrix']) assert.deepEqual(node[attr],native[attr],node.name);
    assert.deepEqual((node.children||[]).map(k=>g.nodes[k].name).sort(),(native.children||[]).map(k=>original.nodes[k].name).sort());
    const k=original.skins[0].joints.indexOf(original.nodes.indexOf(native));
    assert.deepEqual(invbind(g,bin,i),invbind(original,sourceBin,k));
  }
  assert(g.materials.some(m=>m.emissiveFactor?.some(v=>v>0)));
  if(!['shade','phantom'].includes(id)) assert(g.materials.some(m=>m.alphaMode==='BLEND'&&m.pbrMetallicRoughness.baseColorFactor[3]<1));
  assert(g.meshes[0].primitives.every(p=>Number.isInteger(p.attributes.JOINTS_0)&&Number.isInteger(p.attributes.WEIGHTS_0)&&p.attributes.WEIGHTS_1===undefined));
  const {scene}=await load(file);
  const skins=[];
  scene.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)});
  assert(skins.length>0);
  const sk=skins[0].skeleton;
  const boneName=n=>n.userData.name||g.nodes[g.skins[0].joints[sk.bones.indexOf(n)]].name;
  const pos=new Vector3(),raw=new Vector3();
  scene.updateMatrixWorld(true);
  let vertexCount=0;
  for(const m of skins) {
    const geo=m.geometry,{skinWeight:w,skinIndex:j,position:p}=geo.attributes;
    for(let i=0;i<p.count;i++) {
      let sum=0;
      for(let k=0;k<4;k++){
        const weight=w.getComponent(i,k),joint=j.getComponent(i,k);
        assert(weight>=0&&weight<=1&&joint<23);sum+=weight;
      }
      assert(Math.abs(sum-1)<.0002);
      m.getVertexPosition(i,pos);raw.fromBufferAttribute(p,i);
      assert(pos.distanceTo(raw)<.00002,`${id}: rest bind mismatch`);
    }
    vertexCount+=p.count;
  }
  const mixer=new AnimationMixer(scene);
  const bones=new Set(sk.bones.map(b=>b.name));
  let maxSpan=0,sampleCount=0;
  for(const clip of animations) {
    assert(clip.tracks.every(t=>bones.has(t.name.split('.')[0])),`${clip.name}: unbound channel`);
    const action=mixer.clipAction(clip);
    action.reset().setLoop(LoopOnce,1).play();action.clampWhenFinished=true;
    const [selected,phase]=samplePoses[id];
    const authorTimes=new Set(clip.tracks.flatMap(track=>Array.from(track.times)));
    for(let i=0;i<=8;i++)authorTimes.add(i*clip.duration/8);
    if(clip.name===selected)authorTimes.add(phase*clip.duration);
    for(const seconds of [...authorTimes].sort((a,b)=>a-b)) {
      mixer.setTime(seconds);scene.updateMatrixWorld(true);sampleCount++;
      assert(sk.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)));
      const lo=new Vector3(Infinity,Infinity,Infinity),hi=new Vector3(-Infinity,-Infinity,-Infinity);
      for(const m of skins) {
        const cnt=m.geometry.attributes.position.count;
        for(let i=0;i<cnt;i+=Math.max(1,Math.floor(cnt/40))) {
          m.getVertexPosition(i,pos);
          assert(Number.isFinite(pos.lengthSq()),`${id}: ${clip.name} has an invalid vertex`);
          lo.min(pos);hi.max(pos);
        }
      }
      const span=lo.distanceTo(hi);
      // Spawn clips intentionally scale the entire skeleton from zero.
      const authoredScale=sk.bones.find(b=>b.name==='hips').matrixWorld.getMaxScaleOnAxis();
      assert((span>.4||authoredScale<.3)&&span<5,`${id}/${clip.name}: implausible posed bounds ${span}`);
      maxSpan=Math.max(maxSpan,span);
      if(clip.name===selected&&seconds===phase*clip.duration){
        const bones=Object.fromEntries(sk.bones.map((b,k)=>[boneName(b),new Matrix4().multiplyMatrices(b.matrixWorld,sk.boneInverses[k]).toArray()]));
        frames[id]={clip:clip.name,phase,seconds,bones};
      }
    }
    action.stop();
  }
  console.log(`${id}: 23 native joints, ${vertexCount} verified bind vertices, all 49 clips at ${sampleCount} authored + intermediate times; max posed diagonal ${maxSpan.toFixed(2)} m`);
}
if(process.argv.includes('--render')) writeFileSync(path.join(here,'pose-samples.json'),JSON.stringify(frames));
