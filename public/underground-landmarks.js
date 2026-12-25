// The shapes of the landmarks on the 3D Underground, from data/landmarks3d.js: each part's walls, and a roof that is flat,
// hipped or pointed, domed, gabled, rounded, sloping or mansard. Plain geometry, handed back a triangle and an edge at a time.
const [FLAT, HIP, DOME, GABLE, ROUND, SLOPE, MANSARD] = [0, 1, 2, 3, 4, 5, 6];
// Roofs with one ridge, seen end-on: how high each stands, from 0 at the walls to 1 at the top, at points from one side (0) to the other (1).
const PROFILE = {
  [GABLE]: [[0, 0], [.5, 1], [1, 0]], [SLOPE]: [[0, 1], [1, 0]], [MANSARD]: [[0, 0], [.18, .75], [.5, 1], [.82, .75], [1, 0]],
  [ROUND]: Array.from({ length: 9 }, (_, i) => { const a = Math.PI * i / 8; return [(1 - Math.cos(a)) / 2, Math.sin(a)]; }),
};
const area = r => r.reduce((s, [x, y], i) => { const [p, q] = r[(i + 1) % r.length]; return s + x * q - p * y; }, 0) / 2;
function centre(r) {
  const [ox, oy] = r[0]; let x = 0, y = 0, s = 0;
  r.forEach(([a, b], i) => { const [c, d] = r[(i + 1) % r.length], k = (a - ox) * (d - oy) - (c - ox) * (b - oy); x += k * (a + c - 2 * ox); y += k * (b + d - 2 * oy); s += k; });
  return [ox + x / (3 * s), oy + y / (3 * s)];
}
// The piece of an outline on one side of a line: keep is above zero on the side to keep.
const cut = (r, keep) => r.flatMap((p, i) => { const q = r[(i + 1) % r.length], a = keep(p), b = keep(q), out = a >= 0 ? [p] : [];
  if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } return out; });

// part: [foot, top of walls, top of roof, shape, bearing, half length of ridge, outlines in metres, x east and y north]
// fill(outline, holes): three.js's triangles for a flat shape. face(a, b, c) and edge(a, b) take points as [x, height, y].
export function solid([foot, wall, top, shape, bearing, ridge, rings], fill, face, line) {
  const outer = area(rings[0]) < 0 ? [...rings[0]].reverse() : rings[0], n = outer.length, big = Math.abs(area(outer)) > 12;
  const edge = big ? line : () => {};     // no outline on pinnacles and the like: finer than a pixel, it only shimmers
  const at = ([x, y], h) => [x, h, y], quad = (a, b, c, d) => { face(a, b, c); face(a, c, d); };
  const walls = (r, h) => r.forEach((a, i) => { const b = r[(i + 1) % r.length], p = h(a), q = h(b);
    if (p > foot || q > foot) quad(at(a, foot), at(b, foot), at(b, q), at(a, p));
    edge(at(a, p), at(b, q)); if (big && i % 2 === 0) edge(at(a, foot), at(a, p)); });
  if (shape === FLAT) {
    const holes = rings.slice(1), all = [outer, ...holes].flat();
    [outer, ...holes].forEach(r => walls(r, () => top));
    for (const f of fill(outer, holes)) face(...f.map(i => at(all[i], top)));
    return;
  }
  const a = bearing * Math.PI / 180, along = [Math.sin(a), Math.cos(a)], c = centre(outer);
  if (shape === HIP) {
    walls(outer, () => wall);
    const crest = p => { const u = Math.max(-ridge, Math.min(ridge, (p[0] - c[0]) * along[0] + (p[1] - c[1]) * along[1])); return at([c[0] + u * along[0], c[1] + u * along[1]], top); };
    outer.forEach((p, i) => { const q = outer[(i + 1) % n], r = crest(p), s = crest(q); face(at(p, wall), at(q, wall), s); if (ridge) face(at(p, wall), s, r); edge(at(p, wall), r); });
    return;
  }
  if (shape === DOME) {
    walls(outer, () => wall);
    const STEPS = 6, hoop = k => { const t = k / STEPS * Math.PI / 2; return outer.map(p => at([c[0] + (p[0] - c[0]) * Math.cos(t), c[1] + (p[1] - c[1]) * Math.cos(t)], wall + (top - wall) * Math.sin(t))); };
    for (let k = 0, low = hoop(0); k < STEPS; k++) { const high = hoop(k + 1); low.forEach((p, i) => { const j = (i + 1) % n; quad(p, low[j], high[j], high[i]); if (n < 9 || i % 4 === 0) edge(p, high[i]); }); low = high; }
    return;
  }
  // one ridge: slice the outline into strips along it
  const across = shape === SLOPE ? along : [along[1], -along[0]], u = p => p[0] * across[0] + p[1] * across[1];
  const lo = Math.min(...outer.map(u)), wide = Math.max(...outer.map(u)) - lo || 1, rise = PROFILE[shape];
  const h = p => { const t = Math.max(0, Math.min(1, (u(p) - lo) / wide)); let i = 1; while (i < rise.length - 1 && rise[i][0] < t) i++;
    const [[a, b], [c, d]] = [rise[i - 1], rise[i]]; return wall + (top - wall) * (b + (d - b) * (t - a) / (c - a)); };
  const split = outer.flatMap((p, i) => { const q = outer[(i + 1) % n], a = (u(p) - lo) / wide, b = (u(q) - lo) / wide;
    const on = rise.map(r => (r[0] - a) / (b - a)).filter(t => t > .001 && t < .999).sort((x, y) => x - y); return [p, ...on.map(t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])]; });
  walls(split, h);
  for (let i = 1; i < rise.length; i++) {
    const from = lo + rise[i - 1][0] * wide, to = lo + rise[i][0] * wide, strip = cut(cut(outer, p => u(p) - from), p => to - u(p));
    if (strip.length < 3 || Math.abs(area(strip)) < .01) continue;
    for (const f of fill(strip, [])) face(...f.map(k => at(strip[k], h(strip[k]))));
    if (shape === GABLE && i === 1) { const r = strip.filter(p => Math.abs(u(p) - to) < .01); if (r.length === 2) edge(at(r[0], top), at(r[1], top)); }
  }
}
