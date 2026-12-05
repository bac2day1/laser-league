// Lean post-processing for an iGPU: scene -> (optionally multisampled) half-float target, a two-level low-res bloom chain, and ONE full-res
// composite pass that adds the bloom, applies ACES + sRGB and (when MSAA is off) a cheap FXAA. This replaces EffectComposer/UnrealBloom/Output
// (about 3 full-resolution half-float passes and an additive full-res blend) with a single full-resolution pass.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const DOWN = `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh; varying vec2 vUv;
  vec3 tap(vec2 o) { vec3 c = texture2D(tSrc, vUv + o * uTexel).rgb; if (any(isnan(c)) || any(isinf(c))) return vec3(0.0); return clamp(c, 0.0, 6.0); }
  void main() {
    vec3 c = (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.25;
    float l = max(c.r, max(c.g, c.b)); c *= max(l - uThresh, 0.0) / max(l, 1e-4);
    gl_FragColor = vec4(c, 1.0);
  }`;

const BLUR = `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
    c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.3162162;
    c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.0702703;
    gl_FragColor = vec4(c, 1.0);
  }`;

const FINAL = `uniform sampler2D tScene, tB1, tB2; uniform vec2 uTexel; uniform float uStrength, uExposure, uFxaa, uTone; varying vec2 vUv;
  vec3 neutral(vec3 c) { // Khronos PBR Neutral: keeps toy colours saturated and true
    c *= uExposure; float x = min(c.r, min(c.g, c.b)), off = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= off; float pk = max(c.r, max(c.g, c.b));
    if (pk < 0.76) return c; float d = 0.24, np = 1.0 - d * d / (pk + d - 0.76); c *= np / pk; float g = 1.0 - 1.0 / (0.15 * (pk - np) + 1.0); return mix(c, vec3(np), g);
  }
  vec3 aces(vec3 c) {
    c *= uExposure / 0.6;
    c = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777)) * c;
    vec3 a = c * (c + 0.0245786) - 0.000090537, b = c * (0.983729 * c + 0.4329510) + 0.238081; c = a / b;
    c = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602)) * c;
    c = clamp(c, 0.0, 1.0);
    return clamp(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.2), 0.0, 1.0); // ACES desaturates bright saturated colours: win some of it back
  }
  vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(vec3(0.0031308), c)); }
  vec3 bl;
  vec3 tm(vec2 uv) { vec3 c = texture2D(tScene, uv).rgb + bl; return srgb(uTone > 0.5 ? clamp(neutral(c), 0.0, 1.0) : aces(c)); }
  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  void main() {
    bl = (texture2D(tB1, vUv).rgb * 0.75 + texture2D(tB2, vUv).rgb * 0.9) * uStrength;
    vec3 cM = tm(vUv);
    if (uFxaa < 0.5) { gl_FragColor = vec4(cM, 1.0); return; }
    vec3 cN = tm(vUv + vec2(0.0, uTexel.y)), cS = tm(vUv - vec2(0.0, uTexel.y)), cE = tm(vUv + vec2(uTexel.x, 0.0)), cW = tm(vUv - vec2(uTexel.x, 0.0));
    float lM = lum(cM), lN = lum(cN), lS = lum(cS), lE = lum(cE), lW = lum(cW);
    float mn = min(lM, min(min(lN, lS), min(lE, lW))), mx = max(lM, max(max(lN, lS), max(lE, lW)));
    if (mx - mn < max(0.04, mx * 0.12)) { gl_FragColor = vec4(cM, 1.0); return; }
    vec2 dir = vec2(-(lN - lS), (lW - lE));
    float red = max((lN + lS + lE + lW) * 0.03125, 0.0078);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -6.0, 6.0) * uTexel;
    vec3 a = 0.5 * (tm(vUv + dir * -0.1667) + tm(vUv + dir * 0.1667));
    vec3 b = a * 0.5 + 0.25 * (tm(vUv + dir * -0.5) + tm(vUv + dir * 0.5));
    float lb = lum(b);
    gl_FragColor = vec4((lb < mn || lb > mx) ? a : b, 1.0);
  }`;

export class FastPost {
  constructor(gl, scene, camera) {
    this.gl = gl; this.scene = scene; this.camera = camera;
    this.tone = 0; this.strength = 0.2; this.bloom = true; this.fxaa = false; this.samples = 0; this.d1 = 4; this.d2 = 8; this.thresh = 1.15;
    const rt = (w, h, s = 0, depth = false) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: s, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.rtS = rt(4, 4, 0, true); this.b1a = rt(4, 4); this.b1b = rt(4, 4); this.b2a = rt(4, 4); this.b2b = rt(4, 4);
    const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.mDown = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 1 } });
    this.mBlur = mat(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.mFinal = mat(FINAL, { tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, uTexel: { value: new THREE.Vector2() }, uStrength: { value: 0.2 }, uExposure: { value: 1.1 }, uFxaa: { value: 0 }, uTone: { value: 0 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mDown); this.quad.frustumCulled = false;
    this.pscene = new THREE.Scene(); this.pscene.add(this.quad); this.pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.w = 4; this.h = 4;
  }

  setSize(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    this.w = w; this.h = h;
    const s1 = [Math.max(2, Math.round(w / this.d1)), Math.max(2, Math.round(h / this.d1))], s2 = [Math.max(2, Math.round(w / this.d2)), Math.max(2, Math.round(h / this.d2))];
    if (this.rtS.width !== w || this.rtS.height !== h) this.rtS.setSize(w, h);
    if (this.b1a.width !== s1[0] || this.b1a.height !== s1[1]) { this.b1a.setSize(...s1); this.b1b.setSize(...s1); }
    if (this.b2a.width !== s2[0] || this.b2a.height !== s2[1]) { this.b2a.setSize(...s2); this.b2b.setSize(...s2); }
    this.mFinal.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  setSamples(n) { if (this.rtS.samples !== n) { this.rtS.samples = n; this.rtS.dispose(); } this.samples = n; }

  pass(mat, target) { this.quad.material = mat; this.gl.setRenderTarget(target); this.gl.render(this.pscene, this.pcam); }

  render() {
    const gl = this.gl, ac = gl.autoClear; gl.autoClear = true;
    gl.setRenderTarget(this.rtS); gl.render(this.scene, this.camera);
    if (this.bloom) {
      const d = this.mDown.uniforms, b = this.mBlur.uniforms;
      d.tSrc.value = this.rtS.texture; d.uTexel.value.set(1 / this.w, 1 / this.h); d.uThresh.value = this.thresh; this.pass(this.mDown, this.b1a);
      b.tSrc.value = this.b1a.texture; b.uDir.value.set(1 / this.b1a.width, 0); this.pass(this.mBlur, this.b1b);
      b.tSrc.value = this.b1b.texture; b.uDir.value.set(0, 1 / this.b1a.height); this.pass(this.mBlur, this.b1a);
      d.tSrc.value = this.b1a.texture; d.uTexel.value.set(1 / this.b1a.width, 1 / this.b1a.height); d.uThresh.value = 0; this.pass(this.mDown, this.b2a);
      b.tSrc.value = this.b2a.texture; b.uDir.value.set(1 / this.b2a.width, 0); this.pass(this.mBlur, this.b2b);
      b.tSrc.value = this.b2b.texture; b.uDir.value.set(0, 1 / this.b2a.height); this.pass(this.mBlur, this.b2a);
    }
    const f = this.mFinal.uniforms;
    f.tScene.value = this.rtS.texture; f.tB1.value = this.b1a.texture; f.tB2.value = this.b2a.texture;
    f.uTone.value = this.tone; f.uStrength.value = this.bloom ? this.strength : 0; f.uExposure.value = gl.toneMappingExposure; f.uFxaa.value = this.fxaa ? 1 : 0;
    this.pass(this.mFinal, null);
    gl.autoClear = ac;
  }
}
