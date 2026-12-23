import * as THREE from 'three';
import { HEROES } from '../shared/kkroster.js';
import { flightKit } from './flight-kit.js';
import { beastKit, circuitKit, vectorKit } from './vector-kit.js';
import { orbitKit } from './orbit-kit.js';
import { signalKit } from './signal-kit.js';
import { tailor } from './tailor.js';
import { ace, jet, uniform } from './quaternius.js';
import { accents, hairColors, patterns, prints, skinTones } from './athlete-profile.js';
import { applyGear, fitCircuit, gearStyles } from './signature-gear.js';

// The trial outfits share the same arm, leg and shoe construction.
const bases = { saint: 'gym', sparkles: 'yosemite-sport', paradochs: 'beach-red' };
export const athletes = Object.keys(bases);
const shirtNumbers = { saint: 7, sparkles: 14, paradochs: 23, ace: 7 };
const complexion = { saint: '#efb996', sparkles: '#f0c1a0', paradochs: '#f2bfa0' };
const makers = { orbit: orbitKit, signal: signalKit, flight: flightKit, vector: vectorKit };
export const collections = Object.keys(makers);
export const builds = {
  original: { head: 1, legs: 1, body: 1, width: 1 },
  sport: { head: .84, legs: 1.44, body: 1.07, width: .96 },
  sprint: { head: .72, legs: 1.84, body: 1.14, width: .9 },
  pro: { head: .51, legs: 2.52, body: 1.14, width: .93 },
};
export const jerseys = ['relay', 'apogee', 'slipstream'];

export const exhibitionTeams = {
  A: [
    { number: 1, name: 'Atlas', height: 2.23, skin: '#b07e68', hair: '#251e20', shaved: true, beard: true },
    { number: 7, name: 'Ace', height: 2.1, skin: '#ffffff', hair: '#34232a', beard: true },
    { number: 14, name: 'Jet', body: 'jet', height: 1.97, skin: '#e9bc9d', hair: '#211d27', lefty: true },
    { number: 23, name: 'Finn', height: 2.15, skin: '#fff6ec', hair: '#ab5434' },
  ],
  B: [
    { number: 12, name: 'Brick', height: 2.2, skin: '#f5ccaf', hair: '#754226', beard: true, cropped: true },
    { number: 8, name: 'Rush', body: 'jet', height: 2.04, skin: '#bd8870', hair: '#1d171c', lefty: true, cropped: true },
    { number: 17, name: 'Remy', height: 2.13, skin: '#ffefe4', hair: '#34252a', shaved: true },
    { number: 25, name: 'Dash', height: 1.99, skin: '#dfaa88', hair: '#302428', cropped: true },
  ],
};

export function customPlayer(profile) {
  const p = profile.look;
  return {
    name: profile.name, number: p.number, body: p.body ? 'jet' : 'ace', height: p.body ? 2.04 : 2.1,
    cut: p.cut, cropped: p.cut === 1 || p.cut >= 5, shaved: p.cut === 2 || p.cut === 4,
    beard: p.beard === 1, facialHair: p.beard, star: profile.star,
    skin: profile.star?.beast ? profile.star.dye : skinTones[p.tone],
    hair: profile.star?.dye || hairColors[p.hair], accent: accents[p.accent],
    print: prints[p.print], design: patterns[p.print][p.pattern], reward: profile.reward, gear: gearStyles[p.gear],
  };
}

export function dressExhibition(R, design, player) {
  if (player.print === 'pulse' || player.print === 'heirloom') {
    const kit = circuitKit(R.team, player.number, design);
    uniform(R, kit, print(kit.shirt), print(kit.shorts));
  } else if (player.star?.beast) {
    const kit = beastKit(R.team, player.number, player.reward);
    uniform(R, kit, print(kit.shirt), print(kit.shorts));
  } else dress(R, design, player.print || 'signal', 'pro', player.number);
  const alternate = R.hero === jet;
  if (!alternate) R.rig.getObjectByName('Hair_Beard').visible = !!player.beard;
  R.rig.getObjectByName(alternate ? 'Hair_Buns' : 'Hair_SimpleParted').visible = !player.shaved && !player.cropped;
  R.rig.getObjectByName(alternate ? 'Hair_BuzzedFemale' : 'Hair_Buzzed').visible = !!player.cropped;
  for (const material of R.materials()) {
    if (material.name.startsWith('MI_Hair_')) material.color.set(player.hair);
    if (material.name.startsWith('MI_Superhero_')) material.color.set(player.skin);
    if (!player.star?.beast && player.accent && ['Binding', 'Outsole', 'Sneaker'].includes(material.name)) material.color.set(player.accent);
    if (player.reward && material.name === 'Jersey') {
      const canvas = material.map.image, ctx = canvas.getContext('2d');
      ctx.save();
      ctx.resetTransform();
      ctx.scale(canvas.width / 1024, canvas.height / 512);
      ctx.textAlign = 'center';
      ctx.font = '700 30px Rajdhani, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0a1420';
      ctx.fillStyle = '#ffdf78';
      const word = player.name.toUpperCase();
      ctx.strokeText(word, 768, 103, 176);
      ctx.fillText(word, 768, 103, 176);
      ctx.restore();
      material.map.needsUpdate = true;
    }
  }
  if (player.gear && player.gear !== 'none') applyGear(R, player.star?.armor || player.gear, player.star && player.accent);
  if (player.cut != null) fitCircuit(R, player);
}

export function trialHero(id, player) {
  if (id === 'ace') return player?.body === 'jet' ? jet : ace;
  const hero = HEROES.find(h => h.id === id);
  return { ...hero, skins: 1, skinGlbs: [`custom/${id}__${bases[id]}.glb`] };
}

// Cancel the parent's stretch before rotating the joint, so the soles stay level
// and the calf doesn't shear sideways as the knee bends.
function compensate(bone, parentLength, length) {
  bone.matrixAutoUpdate = false;
  bone.scale.y = length;
  bone.updateMatrix();
  const e = bone.matrix.elements;
  e[1] /= parentLength; e[5] /= parentLength; e[9] /= parentLength;
}

// Apply only after animation sampling, on the preview instance, never to the shared clips.
export function fitBuild(R, build) {
  if (R.hero.motion) return;
  const { head, legs, body, width } = builds[build];
  const b = R.bones;
  b.spine.scale.y = body;
  b.head.scale.set(head / width, head / body, head);
  b.legL.scale.y = b.legR.scale.y = legs;
  compensate(b.shinL, legs, legs);
  compensate(b.shinR, legs, legs);
  compensate(b.footL, legs, 1);
  compensate(b.footR, legs, 1);
  const pro = build === 'pro', scale = pro ? .89 : 1;
  if (pro) {
    b.armL.scale.y = b.armR.scale.y = 1.22;
    compensate(b.foreL, 1.22, 1.15);
    compensate(b.foreR, 1.22, 1.15);
  }
  R.rig.scale.set(width * scale, scale, scale);
  R.rig.position.y = scale * (legs - 1) * (b.shinL.position.y + b.footL.position.y);
}

function print(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function dress(R, design, collection, cut, number = shirtNumbers[R.hero.id]) {
  const flight = collection === 'flight' || collection === 'orbit';
  const kit = makers[collection](R.team, number, design);
  const shirt = print(kit.shirt), shorts = print(kit.shorts);
  if (R.hero.motion) {
    kit.sleeve ??= design === 'apogee' ? '#f6f8ff' : design === 'slipstream' ? '#0a1420' : R.team ? '#ff8a1f' : '#19e3ff';
    kit.tights ??= kit.sock;
    uniform(R, kit, shirt, shorts);
    return;
  }
  const mat = R.mesh.material;
  const geometry = tailor(R.mesh.geometry, flight, cut === 'pro');
  R.mesh.geometry = geometry;
  const skin = new THREE.Color(complexion[R.hero.id]);
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uShirt: { value: shirt }, uShorts: { value: shorts }, uSkin: { value: skin },
      uTrim: { value: new THREE.Color(kit.trim) }, uShoe: { value: new THREE.Color(kit.shoe) },
      uSole: { value: new THREE.Color(kit.sole) }, uLeg: { value: flight ? skin : new THREE.Color(kit.tights) },
      uSock: { value: new THREE.Color(flight ? kit.sock : kit.tights) },
      uSleeve: { value: flight ? skin : new THREE.Color(kit.sleeve) },
    });
    shader.vertexShader = `attribute float kitPart; varying vec3 vRest; varying float vPart;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRest = position;
        vPart = kitPart;`);
    shader.fragmentShader = `varying vec3 vRest; varying float vPart;
      uniform sampler2D uShirt, uShorts;
      uniform vec3 uSkin, uTrim, uSleeve, uLeg, uSock, uShoe, uSole;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        float x = abs(vRest.x), y = vRest.y;
        // Measure the fabric before switching atlas halves at the side seam.
        vec2 sheet = vec2(clamp(.5 + vRest.x / .66, .002, .998) * .5, clamp((y - .354) / .216, .001, .999));
        vec2 direction = vec2(vRest.z < 0. ? -1. : 1., 1.);
        vec2 dx = dFdx(sheet) * direction, dy = dFdy(sheet) * direction;
        if (vPart > 3.5) diffuseColor.rgb = uSkin;
        else if (vPart > 2.5) diffuseColor.rgb = uTrim;
        else if (vPart > 1.5) {
          if (y >= .354) {
            if (vRest.z < 0.) sheet.x = 1. - sheet.x;
            diffuseColor.rgb = textureGrad(uShorts, sheet, dx, dy).rgb;
          } else if (y > .257) diffuseColor.rgb = uLeg;
          else if (y > .145) diffuseColor.rgb = uSock;
          else if (y < .042) diffuseColor.rgb = uSole;
          else if (y < .051 || (vRest.z < -.075 && y > .084)) diffuseColor.rgb = uTrim;
          else if (vRest.z > .095 && vRest.z < .19 && y > .105 && abs(x - .171) < .049
              && fract(vRest.z * 45.) < .34) diffuseColor.rgb = uTrim;
          else diffuseColor.rgb = uShoe;
        } else if (vPart > .5) {
          diffuseColor.rgb = ${flight ? 'x < .265 ? uTrim : uSkin' : 'x < .49 ? uSleeve : x < .52 ? uTrim : uSkin'};
        } else if (vPart < -.5) {
          diffuseColor.rgb = texture2D(uShirt, vMapUv).rgb;
        }`);
  };
  mat.customProgramCacheKey = () => 'vyro-cut-' + collection;
  mat.needsUpdate = true;
  mat.addEventListener('dispose', () => { shirt.dispose(); shorts.dispose(); geometry.dispose(); });
}
