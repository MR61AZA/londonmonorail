// The rest of the buildings in zones 1 and 2 on the 3D Underground, fetched a square at a time as you move about. The larger ones come
// in squares of 4 km and are drawn from far off; the houses and the like in squares of 1 km, only when you are near enough to see them.
// The files are made by tools/zones.py, which says how they are laid out.
import { ROOF, KINDS, code, sunOn } from './underground-walls.js';
const SIZE = { w: 4000, n: 1000 }, UNIT = .5;

export function blocks(T, scene, { version, height, materials, small, changed }) {
  const squares = [], REACH = { w: 11000, n: small ? 3200 : 4600 }, MOST = small ? 30 : 60;            // MOST: how many small squares to hold at once
  const ball = new T.Sphere(), cone = new T.Frustum(), pv = new T.Matrix4(); let busy = 0, job = null, tick = 0, failed = 0;
  const ready = fetch('data/blocks/index.json' + version).then(r => r.json()).then(i => { for (const [kind, x, y] of i.squares) {
    const s = SIZE[kind], q = { kind, name: `${kind}_${x}_${y}`, x: x * s, z: -y * s, cx: (x + .5) * s, cz: -(y + .5) * s, r: s * .7072 + 60, state: 0, used: 0 };
    q.ground = height(q.cx, q.cz); squares.push(q); } changed(); }).catch(e => { console.error(e); });

  // Builds one square, handing back control every so often so that the picture keeps moving.
  function* raise(q, data) {
    const end = data.byteLength, all = [], some = (a, b) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1; let p = 0;
    const next = () => { if (data.getUint8(p) !== 128) return data.getInt8(p++); p += 3; return data.getInt16(p - 2, true); };
    while (p < end) {                    // read it all first, to know how much room to make
      const tall = data.getUint16(p, true), face = String.fromCharCode(data.getUint8(p + 2)), rings = []; let n = data.getUint8(p + 3); p += 4;
      while (n--) { let k = data.getUint16(p, true), x = data.getInt16(p + 2, true), y = data.getInt16(p + 4, true); p += 6; const r = [new T.Vector2(x, y)];
        while (--k) { x += next(); y += next(); r.push(new T.Vector2(x, y)); } rings.push(r); }
      if (all.push([tall, face, rings]) % 400 === 0) yield;
    }
    let corners = 0, faces = 0; for (const [, , rings] of all) { const c = rings.reduce((n, r) => n + r.length, 0); corners += c; faces += c * 2 + c + 2 * rings.length - 4; }
    const n = corners * 5, pos = new Int16Array(n * 4), base = new Float32Array(n), wall = new Uint16Array(n * 4), shade = new Uint8Array(n), sun = new Uint8Array(n), index = new Uint32Array(faces * 3), lines = new Uint32Array(corners * 3 + 3);
    let v = 0, i = 0, l = 0, done = 0;
    for (const [tall, face, rings] of all) {
      const [first] = rings[0], lo = height(q.x + first.x * UNIT, q.z - first.y * UNIT), mine = code(KINDS[face], some(first.x + q.x, first.y + q.z)), roof = code(ROOF, 0);
      rings.forEach((r, h) => { const out = (T.ShapeUtils.area(r) < 0 ? -1 : 1) * (h ? -1 : 1);
        r.forEach((a, k) => { const c = r[(k + 1) % r.length], dx = c.x - a.x, dy = c.y - a.y, long = Math.hypot(dx, dy) || 1, lit = Math.min(255, sunOn(dy * out / long, -dx * out / long) * 255), pale = (.74 + .14 * Math.abs(dx) / long) * 255, m = Math.max(1, long * UNIT * 10);
          for (const [e, y, u] of [[a, 0, 0], [c, 0, 1], [c, tall, 1], [a, tall, 0]]) { pos.set([e.x, y, -e.y], v * 4); base[v] = lo; wall.set([u * m, m, tall * UNIT * 10, mine], v * 4); shade[v] = pale; sun[v++] = lit; }
          index.set([v - 4, v - 3, v - 2, v - 4, v - 2, v - 1], i); i += 6; lines.set([v - 1, v - 2], l); l += 2; }); });
      const flat = rings.flat(); for (const f of T.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) { if (i + 3 > index.length) break; index.set(f.map(k => k + v), i); i += 3; }
      for (const e of flat) { pos.set([e.x, tall, -e.y], v * 4); base[v] = lo; wall[v * 4 + 3] = roof; shade[v] = 255; sun[v++] = 247; }
      if (++done % 60 === 0) yield;
    }
    const g = new T.BufferGeometry(), put = (name, array, size, normal) => g.setAttribute(name, new T.BufferAttribute(array, size, normal));
    put('position', pos, 4); put('base', base, 1); put('wall', wall, 4); put('shade', shade, 1, true); put('sun', sun, 1, true); put('full', new Uint8Array(n), 1, true); g.setIndex(new T.BufferAttribute(index.subarray(0, i), 1));
    const e = new T.BufferGeometry(); for (const name of ['position', 'base']) e.setAttribute(name, g.attributes[name]); e.setIndex(new T.BufferAttribute(lines.subarray(0, l), 1));
    q.group = new T.Group(); const { first, then, outline } = materials[q.kind];
    for (const [mesh, order] of [[new T.Mesh(g, first), 3], [new T.Mesh(g, then), 4], [new T.LineSegments(e, outline), 4.5]]) { mesh.renderOrder = order; mesh.frustumCulled = false; q.group.add(mesh); }
    q.group.position.set(q.x, 0, q.z); q.group.scale.setScalar(UNIT); q.group.visible = false; q.parts = [g, e]; scene.add(q.group); q.state = 3;
  }
  const drop = q => { q.parts.forEach(g => g.dispose()); scene.remove(q.group); q.group = q.parts = null; q.state = 0; };
  const away = (q, c) => Math.hypot(Math.max(0, Math.abs(c.x - q.cx) - SIZE[q.kind] / 2), Math.max(0, Math.abs(c.z - q.cz) - SIZE[q.kind] / 2));
  return {
    squares, ready, get busy() { return busy > 0 || !!job || squares.some(q => q.state === 2 || q.wanted && !q.state); },
    // for a phone that cannot keep up: draw the small buildings less far off
    ease() { if (REACH.n < 1300) return; REACH.n *= .75; for (const k of ['first', 'then']) materials.n[k].uniforms.uReach.value.set(REACH.n * .75, REACH.n); },
    hide() { for (const q of squares) if (q.group) q.group.visible = false; },
    // stretch: how much heights of the ground are multiplied. Returns true while there is more to come.
    update(camera, stretch, moving) {
      cone.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); tick++; const c = camera.position, want = [];
      for (const q of squares) {
        ball.center.set(q.cx, q.ground * stretch, q.cz); ball.radius = q.r + 25 * stretch; q.d = away(q, c);
        q.wanted = Math.hypot(q.d, Math.max(0, c.y - q.ground * stretch)) < REACH[q.kind] && cone.intersectsSphere(ball);
        if (q.group) { q.group.visible = q.wanted; q.group.children[2].visible = q.d < 2600; } if (q.wanted) { q.used = tick; if (!q.state) want.push(q); }
      }
      if (failed < 8) for (const q of want.sort((a, b) => (a.kind < b.kind) - (a.kind > b.kind) || a.d - b.d)) { if (busy >= (moving ? 2 : 4)) break;
        q.state = 1; busy++;
        fetch(`data/blocks/${q.name}.bin${version}`).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(b => { q.data = new DataView(b); q.state = 2; failed = 0; }).catch(() => { q.state = 0; failed++; }).finally(() => { busy--; changed(); }); }
      const until = performance.now() + (moving ? 4 : 7);            // milliseconds of building in one frame
      do {
        if (!job) { const q = squares.filter(q => q.state === 2).sort((a, b) => a.d - b.d)[0]; if (!q) break; if (!q.wanted) { q.data = null; q.state = 0; continue; } job = [q, raise(q, q.data)]; q.data = null; q.state = 2.5; }
        if (job[1].next().done) { job[0].group.visible = job[0].wanted; job = null; }
      } while (performance.now() < until);
      const held = squares.filter(q => q.kind === 'n' && q.group); if (held.length > MOST) held.filter(q => !q.wanted).sort((a, b) => a.used - b.used).slice(0, held.length - MOST).forEach(drop);
      return busy > 0 || !!job || squares.some(q => q.state === 2) || (failed < 8 && want.length > 0);
    },
  };
}
