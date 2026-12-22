// Court-space footprints at playing height. The glass is a plane; only its two uprights have depth.
export const courtSpace = {
  scale: 1.4, shieldY: 28, split: 2.4, tunnelHalf: 4.95, windowHalf: 3.8,
  ricochet: [['rot', 13, 18.5, 5.2, 1.3, .55], ['rot', 16.8, 10, 3.8, 1.2, -.45]],
};

export function courtOutline(outline) {
  // The original side-wall recess protrudes through the outer tunnel
  // wall. Bridge the recess so its visible inner face is the only stop.
  return outline.filter(([y]) => Math.abs(y) > courtSpace.tunnelHalf)
    .map(([y, x]) => [x * courtSpace.scale, y]);
}

export function goalShields(barriers) {
  return barriers.map(({ top, t }) => {
    const edges = top.map(([y]) => y);
    const y = Math.sign(edges[0]) * courtSpace.shieldY;
    const half = (Math.max(...edges) - Math.min(...edges)) / 2;
    return { y0: y - half, y1: y + half, t };
  });
}

export function classicBlocks(blocks) {
  // The two stacked bow-tie footprints touch at a single point. Use one
  // continuous bank surface on each end instead of a snag between them.
  const result = blocks.filter(b => b.h[0] <= .2 && b.h[1] >= -.2 && b.name !== 'Bow-Tie');
  for (const sign of [-1, 1]) {
    const y = sign * 17.5, r = 1.85;
    result.push({
      ...part([[0, y-r], [r, y], [0, y+r], [-r, y]], `diamond${sign}`),
      team: sign > 0 ? 'b' : 'o', name: 'Diamond', ids: [], h: [0, 2.5],
    });
  }
  return result;
}

function part(poly, key) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  const bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const edges = poly.map(([x, y], i) => {
    const [ex, ey] = poly[(i + 1) % poly.length], len = Math.hypot(ex - x, ey - y);
    return { x, y, tx: (ex - x) / len, ty: (ey - y) / len, len };
  });
  return { poly, bb, edges, key };
}

export function makeField(x0, y0, x1, y1, key, t = '') {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, alongX = x1 - x0 >= y1 - y0;
  const width = Math.max(x1 - x0, y1 - y0) + 0.5, depth = Math.min(x1 - x0, y1 - y0, 0.45);
  const bevel = 0.04, rail = 0.3, outer = width / 2, inner = outer - rail, d = depth / 2;
  const at = (u, v) => alongX ? [cx + u, cy + v] : [cx - v, cy + u];
  const field = part([at(-inner, 0), at(inner, 0)], key);
  const posts = [-1, 1].map(side => {
    const lo = side < 0 ? -outer : inner, hi = side < 0 ? -inner : outer;
    return part([at(lo, -d - bevel), at(hi, -d - bevel), at(hi + bevel, -d), at(hi + bevel, d),
      at(hi, d + bevel), at(lo, d + bevel), at(lo - bevel, d), at(lo - bevel, -d)], 'fieldpost');
  });
  const hx = (alongX ? outer : d) + bevel, hy = (alongX ? d : outer) + bevel;
  return Object.assign(field, { t, cx, cy, alongX, width, depth, bevel, rail, posts, bounds: [cx-hx, cy-hy, cx+hx, cy+hy] });
}

export function courtBarriers(refs, map) {
  if (map.barrMode === 'none') return [];
  const w = map.barrW || 4.6, fields = [];
  for (const { y0, y1, t } of refs) {
    const spans = map.barrMode === 'split' ? [[-w, -courtSpace.split], [courtSpace.split, w]] : [[-w, w]];
    for (const [x0, x1] of spans) fields.push(makeField(x0, y0, x1, y1, 'goalfield' + fields.length, t));
  }
  if (map.barrMode === 'midgate') fields.push(makeField(-6.5, -0.22, 6.5, 0.22, 'midgate'));
  return fields;
}

// First contact of a moving circle with the offset faces or rounded corners of a convex footprint.
function sweep(b, ox, oy, dx, dy, r, best) {
  const [x0, y0, x1, y1] = b.bb, ex = ox + dx, ey = oy + dy;
  if (Math.max(ox, ex) < x0-r || Math.min(ox, ex) > x1+r || Math.max(oy, ey) < y0-r || Math.min(oy, ey) > y1+r) return best;
  const speed2 = dx*dx + dy*dy;
  let nearest2 = Infinity, qx, qy, plane = -Infinity, face;
  for (const e of b.edges) {
    const x = ox-e.x, y = oy-e.y, u = Math.max(0, Math.min(e.len, x*e.tx + y*e.ty));
    const rx = x-u*e.tx, ry = y-u*e.ty, dist2 = rx*rx + ry*ry;
    if (dist2 < nearest2) { nearest2 = dist2; qx = rx; qy = ry; }
    const side = x*e.ty - y*e.tx;
    if (side > plane || (side === plane && dx*e.ty - dy*e.tx < 0)) { plane = side; face = e; }
  }
  const inside = b.edges.length > 2 && plane <= 0;
  if (inside || nearest2 <= r*r) {
    const len = Math.sqrt(nearest2), nx = inside || !len ? face.ty : qx/len, ny = inside || !len ? -face.tx : qy/len;
    const penetration = inside ? r-plane : r-len;
    const vn = dx*nx + dy*ny;
    if (vn > 0 || (vn === 0 && penetration <= 1e-9)) return best;
    return best?.time === 0 ? best : { b, time: 0, nx, ny, px: ox + nx*penetration, py: oy + ny*penetration };
  }
  if (!speed2) return best;
  function contact(time, nx, ny) {
    if (time >= 0 && time <= 1 && (!best || time < best.time)) best = { b, time, nx, ny, px: ox + time*dx, py: oy + time*dy };
  }
  for (const { x, y, tx, ty, len } of b.edges) {
    const rx = ox-x, ry = oy-y, vn = dx*ty - dy*tx;
    if (vn < 0) {
      const time = (r - (rx*ty - ry*tx)) / vn;
      const u = (rx + time*dx)*tx + (ry + time*dy)*ty;
      if (u >= 0 && u <= len) contact(time, ty, -tx);
    }
    const dot = rx*dx + ry*dy, discriminant = dot*dot - speed2*(rx*rx + ry*ry - r*r);
    if (r > 0 && dot < 0 && discriminant > 0) {
      const time = (-dot - Math.sqrt(discriminant)) / speed2;
      contact(time, (rx + time*dx)/r, (ry + time*dy)/r);
    }
  }
  return best;
}

export function sweepFields(fields, ox, oy, ex, ey, r) {
  const dx = ex-ox, dy = ey-oy;
  const left = Math.min(ox, ex)-r, right = Math.max(ox, ex)+r, top = Math.min(oy, ey)-r, bottom = Math.max(oy, ey)+r;
  let best = null;
  for (const f of fields) {
    const bb = f.bounds;
    if (right < bb[0] || bottom < bb[1] || left > bb[2] || top > bb[3]) continue;
    best = sweep(f, ox, oy, dx, dy, r, best);
    for (const post of f.posts) best = sweep(post, ox, oy, dx, dy, r, best);
  }
  return best;
}
