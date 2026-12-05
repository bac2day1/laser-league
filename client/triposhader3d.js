// Robot paint shader chunks (injected into MeshStandardMaterial by tripobot3d.js).
//   region paint: every vertex carries region weights aReg = (head, torso, arms, legs); each region has its own pattern / 3 colours / scale / metal / rough / glow (uniform arrays packed by skinart3d.js)
//   patterns live in OBJECT space (bind-pose position * 905 = robot world units) so a livery stays glued to the armour while the robot animates
//   team colour: the texture's teal texels (eyes are redrawn, headphone rings, chest light, boot soles) are remapped to uTeam and glow; a team-colour fresnel rim is added on top
//   face: the black screen is replaced by cell uExpr of the skin's face atlas (R = features in team colour, G = accent colour); back decal from the same atlas
export const SKIN_FS_HEAD = /* glsl */`uniform vec3 uTeam, uFaceCol, uFaceAcc; uniform float uGlow, uTime, uTint, uSkRim, uExpr, uFaceSty, uPhase, uHit, uFlare, uFlow, uFlick, uPh; uniform vec3 uRC[12]; uniform vec4 uRP[4]; uniform vec2 uRS[4]; uniform vec2 uDecal; uniform vec4 uFaceBox; uniform sampler2D uSkinTex, uFaceTex;
varying vec3 vBind; varying vec4 vReg;
float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float bnd(float x, float a, float b) { return smoothstep(a - 0.03, a, x) * (1.0 - smoothstep(b, b + 0.03, x)); }
float edge3(vec3 f) { vec3 e = min(f, 1.0 - f); return min(e.x, min(e.y, e.z)); }
// face colour styles (p = position on the screen 0..1): 0 plain, 1 gold, 2 chrome, 3 sparkle, 4 rainbow, 5 gradient, 6 neon pulse, 7 holo, 8 fire, 9 ice, 10 galaxy, 11 matrix, 12 plasma
vec3 faceColor(float sty, vec3 base, vec2 p, float t) {
  if (sty < 0.5) return base;
  if (sty < 1.5) { float b = 0.5 + 0.5 * sin(p.y * 9.0 + p.x * 3.0 + t * 1.2); return mix(vec3(0.75, 0.42, 0.04), vec3(1.0, 0.85, 0.3), b) * 1.15; }
  if (sty < 2.5) { float b = 0.5 + 0.5 * sin(p.y * 15.0 - p.x * 4.0 + t * 0.9); return mix(vec3(0.45, 0.52, 0.62), vec3(1.0), b * b) * 1.1; }
  if (sty < 3.5) { float s = step(0.94, h3(vec3(floor(p * vec2(44.0, 34.0)), floor(t * 9.0)))); return base * (0.8 + 0.4 * h3(vec3(floor(p * 20.0), 3.0))) + vec3(1.2) * s; }
  if (sty < 4.5) { return 0.55 + 0.45 * cos(6.2832 * (p.x * 0.8 + t * 0.35 + vec3(0.0, 0.33, 0.67))); }
  if (sty < 5.5) { return mix(base, base.gbr * 1.1, smoothstep(0.15, 0.95, p.y)); }
  if (sty < 6.5) { float k = 0.65 + 0.55 * sin(t * 3.2); return base * k + vec3(0.5) * k * k * 0.5; }
  if (sty < 7.5) { return mix(vec3(0.85), 0.6 + 0.4 * cos(6.2832 * (p.x * 0.7 + p.y * 0.5 + t * 0.25 + vec3(0.0, 0.33, 0.67))), 0.7); }
  if (sty < 8.5) { float n = vn(vec3(p * vec2(6.0, 5.0), t * 2.4)); float k = clamp(p.y * 1.1 + (n - 0.5) * 0.6, 0.0, 1.0); return mix(vec3(1.0, 0.12, 0.0), mix(vec3(1.0, 0.55, 0.0), vec3(1.0, 0.95, 0.45), smoothstep(0.5, 1.0, k)), smoothstep(0.0, 0.6, k)); }
  if (sty < 9.5) { float s = 0.5 + 0.5 * sin(p.x * 9.0 + p.y * 4.0 + t * 1.4); return mix(vec3(0.45, 0.8, 1.0), vec3(0.95, 1.0, 1.0), s) + vec3(1.0) * step(0.96, h3(vec3(floor(p * 38.0), floor(t * 6.0)))); }
  if (sty < 10.5) { float n = vn(vec3(p * 5.0, t * 0.5)); vec3 c = mix(vec3(0.35, 0.2, 1.0), vec3(1.0, 0.3, 0.85), n); return c + vec3(1.0) * step(0.965, h3(vec3(floor(p * 40.0), floor(t * 5.0)))); }
  if (sty < 11.5) { float k = 0.55 + 0.45 * sin(p.y * 26.0 - t * 9.0 + p.x * 3.0); return vec3(0.1, 1.0, 0.3) * k + vec3(0.2, 0.5, 0.2) * step(0.9, k); }
  return 0.5 + 0.5 * sin(vec3(p.x * 8.0 + t * 1.5, p.y * 9.0 + t * 1.9, (p.x + p.y) * 7.0 - t * 1.3) + vec3(0.0, 2.1, 4.2));
}
vec3 livery(int pid, vec3 p, vec3 c1, vec3 c2, vec3 c3, float s, float a, float t, out float emi) {
  emi = 0.0; vec3 col = c1;
  if (pid == 1) { float d = p.x * cos(a) + p.y * sin(a); col = mix(c1, c2, step(0.5, fract(d * s))); }
  else if (pid == 2) { float w = abs(p.x) * s; col = mix(c1, c2, bnd(w, 0.10, 0.34)); col = mix(col, c3, bnd(w, 0.46, 0.55)); }
  else if (pid == 3) { col = mix(c1, c2, mod(floor(p.x * s) + floor(p.y * s) + floor(p.z * s), 2.0)); }
  else if (pid == 4) { col = mix(c1, c2, step(0.5, fract((p.y + p.x * 0.6 + p.z * 0.6) * s * 0.5))); }
  else if (pid == 5) { float n = vn(p * s), n2 = vn(p * s * 1.7 + 9.0); col = mix(c1, c2, step(0.5, n)); col = mix(col, c3, step(0.6, n2) * step(0.35, n)); }
  else if (pid == 6) { float n = vn(vec3(p.x * s * 1.4, p.y * s * 0.9 - t * 1.6, p.z * s * 1.4)) * 0.7 + vn(vec3(p.x * s * 3.0, p.y * s * 2.0 - t * 2.6, p.z * s * 3.0)) * 0.3; float f = n * 1.3 - p.y * 0.3 * s;
    col = mix(c1, c2, step(0.0, f)); col = mix(col, c3, step(0.34, f)); emi = step(0.0, f) * 0.8 + step(0.34, f) * 0.5;
    vec3 eg = vec3(p.x * s * 2.2 + p.z * s * 2.2, p.y * s * 2.2 - t * 1.6, 0.0); vec2 ec = floor(eg.xy), ef = fract(eg.xy) - 0.5 + vec2(sin(t * 2.5 + ec.y) * 0.22, 0.0); float ember = step(0.68, h3(vec3(ec, 21.0))) * (1.0 - smoothstep(0.05, 0.12, length(ef))) * step(0.0, 0.9 - p.y * 0.1);
    col = mix(col, c3, ember); emi += ember * 2.2; col *= 0.94 + 0.06 * sin(p.y * 9.0 - t * 6.0 + vn(p * 2.0) * 4.0); } // embers rising off the plating + a faint heat shimmer
  else if (pid == 7) { float n = vn(p * s * 0.6) * 0.6 + vn(p * s * 1.4 + 4.0) * 0.4; col = mix(c1, c2, smoothstep(0.35, 0.75, n)); col = mix(col, c3, smoothstep(0.62, 0.9, vn(p * s * 0.9 + 20.0)) * 0.75);
    float h = h3(floor(p * 7.0)), st = step(0.955, h) * (0.55 + 0.45 * sin(t * 3.0 + h * 60.0)); col = mix(col, vec3(1.0), st); float dd = (p.x + p.y * 0.8) * 0.3 - t * 0.8, shs = smoothstep(0.97, 1.0, fract(dd)) * step(0.75, h3(vec3(floor(dd), 5.0, 1.0))); col = mix(col, vec3(1.0), shs); emi = 0.12 + st * 2.0 + shs * 2.2; }
  else if (pid == 8) { float ph = dot(p, vec3(0.35, 0.55, 0.25)) * s + t * 0.22; col = mix(c1, 0.55 + 0.45 * cos(6.2832 * (ph + vec3(0.0, 0.33, 0.67))), 0.88); emi = 0.25; }
  else if (pid == 9) { vec2 hp = vec2(p.x + p.z, p.y) * s, r = vec2(1.0, 1.7320508), h = r * 0.5, a2 = mod(hp, r) - h, b2 = mod(hp - h, r) - h, gv = dot(a2, a2) < dot(b2, b2) ? a2 : b2;
    float ed = max(abs(gv.y) * 0.866 + abs(gv.x) * 0.5, abs(gv.x)), ln = smoothstep(0.4, 0.46, ed); col = mix(c1, c2, ln); emi = ln; }
  else if (pid == 10) { vec2 g = abs(fract(p.xy * s) - 0.5), g2 = abs(fract(vec2(p.z * s + p.y * s * 0.5, p.x * s)) - 0.5); float ln = 1.0 - smoothstep(0.0, 0.06, min(min(g.x, g.y), min(g2.x, g2.y)));
    float pad = 1.0 - smoothstep(0.1, 0.16, length(fract(p.xy * s * 0.5 + 0.25) - 0.5)); col = mix(c1, c2, ln); col = mix(col, c3, pad); emi = ln * 0.6 + pad; }
  else if (pid == 11) { float k = clamp(p.y * s * 0.14 + (vn(p * 0.8) - 0.5) * 0.12, 0.0, 1.0); col = mix(c1, c2, smoothstep(0.0, 1.0, k)); col = mix(col, c3, smoothstep(0.78, 1.0, k)); emi = 0.0; }
  else if (pid == 12) { vec3 u = vec3(p.x * s + p.z * s * 0.8, p.y * s * 0.9, 0.0); vec2 cell = floor(u.xy), f = fract(u.xy); float rnd = h3(vec3(cell, 3.0)), seam = 1.0 - smoothstep(0.0, 0.07, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    col = mix(c1, c3, step(0.72, rnd)); col = mix(col, c2, seam); emi = seam * 0.4; }
  else if (pid == 13) { vec3 q = p * s; q += (vec3(vn(q * 0.7), vn(q * 0.7 + 5.0), vn(q * 0.7 + 9.0)) - 0.5) * 2.4; vec3 cell = floor(q); float idx = floor(h3(cell) * 3.0); col = idx < 0.5 ? c1 : (idx < 1.5 ? c2 : c3);
    float ed = 1.0 - smoothstep(0.0, 0.1, edge3(fract(q))); col = mix(col, vec3(0.04), ed * 0.85); }
  else if (pid == 14) { vec2 g = fract(vec2(p.x * s + p.z * s, p.y * s)) - 0.5; float d1 = length(g), d2 = length(fract(vec2(p.x * s + p.z * s, p.y * s) + 0.5) - 0.5); col = mix(c1, c2, 1.0 - smoothstep(0.24, 0.29, d1)); col = mix(col, c3, 1.0 - smoothstep(0.14, 0.18, d2)); }
  else if (pid == 15) { float w = p.x * s + vn(p * vec3(0.8, 0.2, 0.8) * s) * 2.6; float r = 0.5 + 0.5 * sin(w * 9.0); col = mix(c1, c2, r); col = mix(col, c3, step(0.93, vn(p * vec3(3.0, 0.5, 3.0) * s)) * 0.55); }
  else if (pid == 16) { float d = p.x * cos(a) + p.y * sin(a); float k = floor(fract(d * s) * 3.0); col = k < 0.5 ? c1 : (k < 1.5 ? c2 : c3); }
  else if (pid == 17) { float d = p.y * s + abs(p.x) * s * 0.9; col = mix(c1, c2, step(0.5, fract(d))); }
  else if (pid == 18) { float w = abs(fract((p.x + p.y) * s) - 0.5) * 2.0, w2 = abs(fract((p.x - p.y) * s + p.z * 0.5) - 0.5) * 2.0, wv = mix(w, w2, step(0.5, fract(p.x * s * 0.5 + 0.25))); col = mix(c1, c2, wv); emi = 0.08; }
  else if (pid == 19) { float row = floor(p.y * s * 2.6 + floor(t * 6.0) * 7.0), on = step(0.86, fract(sin(row * 91.7) * 4375.5)); col = mix(c1, c2, on); col = mix(col, c3, step(0.93, fract(sin(row * 37.1) * 911.7)));
    col = mix(col, c2, step(0.97, h3(floor(vec3(p.xy * s * 5.0, floor(t * 4.0)))))); emi = on * 1.1 + uHit * 1.5; col = mix(col, c3, uHit * step(0.5, fract(p.y * 4.0 + t * 20.0))); }
  // ---- animated surfaces (t = per-robot phase: runs faster with speed). Storm, Lava, Toxic, Aurora, Ocean, Glacier, Code rain, Rift, Gilded pulse, Tokyo, Sakura, Heartbeat, Circuit flow, Embers
  else if (pid == 20) { float fl = floor(t * 7.0), n = vn(p * s * 0.9 + vec3(0.0, 0.0, fl * 3.1)), cl = vn(p * s * 0.35 + vec3(0.0, t * 0.15, 0.0)); float bolt = (1.0 - smoothstep(0.0, 0.028, abs(n - 0.5))) * step(0.55, h3(vec3(fl, 2.0, floor(p.y * 0.8)))) ;
    col = mix(c1, c3, cl * 0.45); col = mix(col, c2, bolt); emi = bolt * 2.0 + cl * 0.25 * step(0.97, fract(t * 0.37)) + uFlare * 0.5; }
  else if (pid == 21) { float n = vn(p * s * 0.75 + vec3(0.0, t * 0.12, 0.0)) * 0.65 + vn(p * s * 1.9 + 7.0) * 0.35, r = 1.0 - smoothstep(0.0, 0.075, abs(n - 0.5)), cool = vn(p * s * 3.0 + vec3(0.0, -t * 0.5, 0.0)); col = mix(c1, mix(c2, c3, cool), r); emi = r * (1.1 + 0.5 * sin(t * 2.0 + n * 9.0)) + 0.06; }
  else if (pid == 22) { float rise = p.y * 0.35 - t * 0.35, n = vn(vec3(p.x * s, rise * 3.0, p.z * s)) * 0.7 + vn(vec3(p.x * s * 2.3, rise * 6.0, p.z * s * 2.3)) * 0.3; vec3 g = vec3(p.x * s * 1.6 + p.z * s * 1.6, p.y * s * 1.6 - t * 1.2, 0.0); vec2 cell = floor(g.xy), f = fract(g.xy) - 0.5;
    float bub = step(0.62, h3(vec3(cell, 4.0))) * (smoothstep(0.34, 0.3, length(f)) - smoothstep(0.3, 0.2, length(f)) * 0.6); col = mix(c1, c2, smoothstep(0.35, 0.8, n)); col = mix(col, c3, bub); emi = smoothstep(0.5, 0.9, n) * 0.5 + bub * 0.9; }
  else if (pid == 23) { float w = p.y * s * 0.7 + vn(p * 0.55 + vec3(0.0, t * 0.12, 0.0)) * 3.2 + t * 0.35, b1 = 0.5 + 0.5 * sin(w * 1.6), b2 = 0.5 + 0.5 * sin(w * 2.7 + 1.5); col = mix(c1, c2, smoothstep(0.3, 0.9, b1)); col = mix(col, c3, smoothstep(0.55, 1.0, b2) * 0.8); emi = (smoothstep(0.4, 1.0, b1) * 0.8 + 0.2) ; }
  else if (pid == 24) { float cs = sin(p.x * s * 3.0 + t * 1.1 + vn(p * s) * 2.0) + sin(p.y * s * 3.3 - t * 0.9) + sin((p.x + p.z) * s * 2.7 + t * 0.8), caus = smoothstep(1.2, 2.5, cs); vec3 g = vec3(p.x * s * 2.0 + p.z * s * 2.0, p.y * s * 2.0 - t * 1.4, 0.0); vec2 cell = floor(g.xy), f = fract(g.xy) - 0.5; float bub = step(0.7, h3(vec3(cell, 9.0))) * (1.0 - smoothstep(0.08, 0.16, length(f + vec2(sin(t + cell.x) * 0.1, 0.0))));
    col = mix(c1, c2, 0.08 + 0.2 * p.y / 8.6); col = mix(col, c3, caus * 0.85); col = mix(col, vec3(1.0), bub); emi = caus * 0.9 + bub * 0.8; }
  else if (pid == 25) { float creep = 0.64 + 0.22 * sin(t * 0.25), n = vn(p * s * 0.9) * 0.7 + vn(p * s * 2.2 + 3.0) * 0.3, fr = smoothstep(creep - 0.12, creep + 0.12, n); vec2 hp = vec2(p.x + p.z, p.y) * s * 1.3, r2 = vec2(1.0, 1.7320508), h2 = r2 * 0.5, a2 = mod(hp, r2) - h2, b2 = mod(hp - h2, r2) - h2, gv = dot(a2, a2) < dot(b2, b2) ? a2 : b2;
    float ed = max(abs(gv.y) * 0.866 + abs(gv.x) * 0.5, abs(gv.x)), cr = smoothstep(0.42, 0.47, ed), tw = step(0.965, h3(vec3(floor(p.xy * 18.0), floor(t * 5.0)))); col = mix(c1, c2, fr); col = mix(col, c3, cr * 0.7 * fr); col = mix(col, vec3(1.0), tw); emi = cr * 0.4 * fr + tw * 1.6 + 0.08; }
  else if (pid == 26) { vec2 g = vec2(floor(p.x * s * 2.2 + p.z * s * 2.2), p.y * s * 2.4); float colH = h3(vec3(g.x, 1.0, 0.0)), sp = 0.7 + colH * 1.6, fall = g.y + t * sp * 2.0, row = floor(fall), fy = fract(fall); float glyph = step(0.45, h3(vec3(g.x, row, floor(t * 3.0 + colH * 9.0)))) * step(0.15, fy) * step(fy, 0.85);
    float head = step(0.93, fract(fall * 0.12 + colH * 7.0)); col = mix(c1, c2, glyph * (0.4 + 0.6 * fract(row * 0.137 + colH))); col = mix(col, c3, glyph * head); emi = glyph * (0.7 + head * 1.4); }
  else if (pid == 27) { float ang = t * 0.25 + p.y * 0.45; vec3 q = vec3(cos(ang) * p.x - sin(ang) * p.z, p.y, sin(ang) * p.x + cos(ang) * p.z); float n = vn(q * s * 0.55) * 0.6 + vn(q * s * 1.3 + 4.0) * 0.4; col = mix(c1, c2, smoothstep(0.35, 0.75, n)); col = mix(col, c3, smoothstep(0.62, 0.9, vn(q * s * 0.8 + 13.0)) * 0.8);
    float st = step(0.9965, h3(floor(q * 8.0))) * (0.5 + 0.5 * sin(t * 4.0 + h3(floor(q * 8.0)) * 40.0)), d = (p.x + p.y * 0.8) * 0.3 - t * 0.9, sh = smoothstep(0.97, 1.0, fract(d)) * step(0.72, h3(vec3(floor(d), 5.0, 1.0))); col = mix(col, vec3(1.0), max(st, sh)); emi = 0.12 + st * 2.0 + sh * 2.2; }
  else if (pid == 28) { float n = vn(p * s * 0.9) * 0.65 + vn(p * s * 2.1 + 5.0) * 0.35, vein = 1.0 - smoothstep(0.0, 0.05, abs(n - 0.5)), pulse = pow(max(0.0, sin(p.y * 1.7 + p.x * 0.8 - t * 3.2)), 6.0); col = mix(c1, c2, vein * (0.45 + pulse)); emi = vein * (0.35 + pulse * 2.4) + uFlare; col = mix(col, c3, vein * pulse); }
  else if (pid == 29) { float row = floor(p.y * s * 1.6), dir = h3(vec3(row, 1.0, 0.0)) > 0.5 ? 1.0 : -1.0, sc = p.x * s * 1.3 + p.z * s * 1.3 + t * (0.6 + h3(vec3(row, 2.0, 0.0))) * dir; float blk = step(0.5, h3(vec3(floor(sc * 2.0), row, 3.0))), scan = 0.7 + 0.3 * step(0.5, fract(p.y * s * 7.0));
    float hue = h3(vec3(row, 4.0, 0.0)); col = mix(c1, hue > 0.5 ? c2 : c3, blk * scan); emi = blk * scan * 1.3 + step(0.985, h3(vec3(floor(sc * 8.0), row, floor(t * 3.0)))) * 1.5; }
  else if (pid == 30) { vec3 g = vec3(p.x * s + p.z * s * 0.7 + sin(t * 0.8 + p.y) * 0.5, p.y * s - t * 0.5, 0.0); vec2 cell = floor(g.xy), f = fract(g.xy) - 0.5; float gate = step(0.55, h3(vec3(cell, 6.0))), ca = cos(h3(vec3(cell, 7.0)) * 6.28 + t), sa = sin(h3(vec3(cell, 7.0)) * 6.28 + t);
    vec2 pr = vec2(ca * f.x - sa * f.y, sa * f.x + ca * f.y) * vec2(1.0, 1.9); float petal = gate * (1.0 - smoothstep(0.2, 0.32, length(pr))); col = mix(c1, c2, petal); col = mix(col, c3, petal * step(0.5, h3(vec3(cell, 8.0)))); emi = petal * 0.25; }
  else if (pid == 31) { vec3 q = p * s; float v = sin(q.x * 1.3 + t) + sin(q.y * 1.7 - t * 1.2) + sin((q.x + q.z) * 1.1 + t * 0.7) + sin(length(q.xy) * 1.9 - t * 1.5); float k = 0.5 + 0.25 * v; col = mix(mix(c1, c2, smoothstep(0.0, 0.5, k)), c3, smoothstep(0.5, 1.0, k)); emi = 0.55 + 0.3 * sin(v + t); }
  else if (pid == 32) { vec2 g = abs(fract(p.xy * s) - 0.5), g2 = abs(fract(vec2(p.z * s + p.y * s * 0.5, p.x * s)) - 0.5); float ln = 1.0 - smoothstep(0.0, 0.06, min(min(g.x, g.y), min(g2.x, g2.y))), pad = 1.0 - smoothstep(0.1, 0.16, length(fract(p.xy * s * 0.5 + 0.25) - 0.5));
    vec2 cid = floor(p.xy * s); float cur = smoothstep(0.82, 1.0, fract(p.y * s * 0.5 - t * 2.4 + h3(vec3(cid.x, 3.0, 1.0)) * 5.0)) + smoothstep(0.82, 1.0, fract(p.x * s * 0.5 + t * 2.0 + h3(vec3(cid.y, 5.0, 1.0)) * 5.0)); col = mix(c1, c2, ln); col = mix(col, c3, pad); col = mix(col, vec3(1.0), clamp(cur, 0.0, 1.0) * ln); emi = ln * 0.45 + pad * 0.9 + clamp(cur, 0.0, 1.0) * ln * 2.2; }
  else if (pid == 33) { float sm = vn(p * s * 0.7 + vec3(0.0, -t * 0.35, 0.0)) * 0.6 + vn(p * s * 1.6 + vec3(0.0, -t * 0.7, 4.0)) * 0.4; vec3 g = vec3(p.x * s * 2.4 + p.z * s * 2.4, p.y * s * 2.4 - t * 1.3, 0.0); vec2 cell = floor(g.xy), f = fract(g.xy) - 0.5 + vec2(sin(t * 2.0 + cell.y) * 0.2, 0.0);
    float em = step(0.6, h3(vec3(cell, 11.0))) * (1.0 - smoothstep(0.05, 0.13, length(f))); col = mix(c1, vec3(0.32), smoothstep(0.3, 0.8, sm) * 0.6); col = mix(col, mix(c2, c3, h3(vec3(cell, 12.0))), em); emi = em * 2.0 + smoothstep(0.55, 0.9, sm) * 0.08; }
  else if (pid == 34) { vec3 ch = vec3(0.0, 4.25, 0.9); float d = length((p - ch) * vec3(1.0, 0.8, 1.0)), beat = pow(max(0.0, sin(t * 2.4)), 10.0) + 0.5 * pow(max(0.0, sin(t * 2.4 - 0.9)), 10.0), ring = smoothstep(0.55, 1.0, fract(d * s * 0.35 - t * 0.7)) * (1.0 - smoothstep(0.0, 6.0, d * 0.9));
    col = mix(c1, c2, ring); col = mix(col, c3, ring * beat); emi = ring * (0.55 + beat * 2.2) + beat * (1.0 - smoothstep(0.0, 3.0, d)) * 1.3 + uHit * 0.8; }
  return col;
}
`;

export const SKIN_FS_MAP = /* glsl */`
  #ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  #else
  vec4 sampledDiffuseColor = vec4(1.0);
  #endif
  vec3 tx = sampledDiffuseColor.rgb;
  float mxc = max(tx.r, max(tx.g, tx.b)), mnc = min(tx.r, min(tx.g, tx.b)), lum = dot(tx, vec3(0.2126, 0.7152, 0.0722));
  float tealM = smoothstep(0.1, 0.4, (min(tx.g, tx.b) - tx.r) / (mxc + 1e-4)) * smoothstep(0.5, 0.8, min(tx.g, tx.b) / (max(tx.g, tx.b) + 1e-4)) * smoothstep(0.03, 0.14, mxc);
  float satc = (mxc - mnc) / (mxc + 1e-4);
  float shellM = (1.0 - smoothstep(0.3, 0.6, satc)) * smoothstep(0.16, 0.4, lum) * (1.0 - tealM);
  vec3 qp = vBind * 905.0;
  vec4 rg = vReg; float rs = max(rg.x + rg.y + rg.z + rg.w, 0.001); vec4 w4 = rg / rs;
  // ---- face screen: the baked black glass + teal eyes are replaced by the skin's face cell
  vec2 fb = (qp.xy - uFaceBox.xy) / uFaceBox.zw;
  float scr = step(abs(fb.x), 1.0) * step(abs(fb.y), 1.0) * step(0.7, qp.z) * step(0.5, rg.x) * max(1.0 - smoothstep(0.1, 0.3, lum), tealM);
  tealM *= (1.0 - scr);
  vec2 fuv = clamp(fb * 0.5 + 0.5, 0.012, 0.988);
  vec2 fr = texture2D(uFaceTex, fuv).rg;
  fr = smoothstep(0.08, 0.55, fr); // crisper glyphs so faces survive mip-minification at gameplay size
  vec3 fcol = scr > 0.01 ? faceColor(uFaceSty, uFaceCol, fuv, uTime) : uFaceCol;
  vec3 baseC = mix(tx, uTeam * min(1.3, mxc / 0.8), tealM);
  baseC = mix(baseC, vec3(0.006, 0.008, 0.014) + fcol * fr.r * 0.5 + uFaceAcc * fr.g * 0.5, scr);
  // ---- region paint
  vec3 c1 = uRC[0] * w4.x + uRC[3] * w4.y + uRC[6] * w4.z + uRC[9] * w4.w;
  vec3 c2 = uRC[1] * w4.x + uRC[4] * w4.y + uRC[7] * w4.z + uRC[10] * w4.w;
  vec3 c3 = uRC[2] * w4.x + uRC[5] * w4.y + uRC[8] * w4.z + uRC[11] * w4.w;
  int ri = 1; float bw = rg.y; if (rg.x > bw) { ri = 0; bw = rg.x; } if (rg.z > bw) { ri = 2; bw = rg.z; } if (rg.w > bw) { ri = 3; }
  vec4 rp = uRP[ri]; vec2 rsf = uRS[ri];
  float emi; vec3 lc = livery(int(rp.x + 0.5), qp, c1, c2, c3, rp.y, rp.z, uPh, emi);
  lc *= 1.0 - uFlick * 0.55 * step(0.5, fract(uTime * 11.0)); emi += uHit * 0.6 + uFlare * 0.35; // state reactions on every skin: hit flash, stun flicker, dash flare
  vec3 paintC = lc * (0.42 + 0.78 * lum);
  paintC *= mix(vec3(1.0), uTeam * 1.2 + 0.12, uTint);
  // back plate decal (number / logo)
  float backM = step(0.5, rg.y) * step(qp.z, -0.45);
  if (uDecal.x > 0.5 && backM > 0.5) {
    vec2 du = vec2(0.5 - qp.x / 1.2, (qp.y - 4.2) / 0.6 + 0.5);
    float inside = step(0.0, du.x) * step(du.x, 1.0) * step(0.0, du.y) * step(du.y, 1.0);
    vec4 dc = texture2D(uSkinTex, vec2(clamp(du.x, 0.0, 1.0) * 0.25, 0.5 + clamp(du.y, 0.0, 1.0) * 0.5));
    paintC = mix(paintC, dc.rgb * (0.5 + 0.7 * lum), dc.a * inside);
  }
  float skMet = rsf.x, skRou = rsf.y; vec3 skEm = lc * emi * rp.w;
  baseC = mix(baseC, paintC, shellM);
  float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0);
  vec3 teamFill = skEm * shellM + uTeam * fres * uSkRim * 0.9 * (1.0 - scr) + (fcol * fr.r * 1.25 + uFaceAcc * fr.g * 1.0) * scr;
  float paintM = shellM;
  // phase (Ghost): the body dissolves into smoke at its edges while uPhase > 0 (needs a transparent material, set by R.setGhost)
  float phaseA = 1.0;
  if (uPhase > 0.002) {
    float pn = vn(qp * 1.5 + vec3(0.0, -uTime * 0.9, 0.0)) * 0.65 + vn(qp * 3.6 + 5.0 + vec3(0.0, -uTime * 1.8, 0.0)) * 0.35;
    float keep = smoothstep(uPhase * 0.9 - 0.14, uPhase * 0.9 + 0.04, pn), rim = 1.0 - smoothstep(0.0, 0.2, abs(pn - uPhase * 0.9));
    phaseA = mix(1.0, keep * 0.9 + 0.06, smoothstep(0.0, 0.25, uPhase));
    baseC = mix(baseC, vec3(0.62, 0.56, 0.85), (1.0 - keep) * 0.7 * smoothstep(0.0, 0.25, uPhase));
    teamFill += vec3(0.5, 0.42, 0.9) * rim * uPhase * 1.6;
  }
  diffuseColor *= vec4(baseC, sampledDiffuseColor.a * phaseA);
`;
