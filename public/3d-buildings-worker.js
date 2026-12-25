// Prepares the buildings of the 3D map away from the page, so that the map keeps moving while they are made: reads the outlines,
// cuts the roofs into triangles and hands back lists of numbers ready for the graphics chip. Used by 3d-buildings.js.
import earcut from './vendor/earcut/earcut.js';
import { solid as shape } from './underground-landmarks.js?v=70';
import { ROOF, KINDS, BARE, code, sunOn } from './underground-walls.js?v=70';

const R = 6378137, RAD = Math.PI / 180, UNIT = .5;
const SQUARES = { lat: 51.5074, lng: -.1278, w: 4000, n: 1000 }, KX = 111320 * Math.cos(SQUARES.lat * RAD), KY = 111220;       // as tools/zones.py lays them out
let LAT, LNG, COS, NORTH;                // the middle of the map, and the engine's metres about it: x east, y north
const merc = lat => R * Math.asinh(Math.tan(lat * RAD));
const place = (lat, lng) => [(lng - LNG) * RAD * R * COS, (merc(lat) - NORTH) * COS];
const some = (a, b) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;
const area = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
const fill = (r, holes) => { const flat = [...r, ...holes.flat()].flat(), at = []; let n = r.length; for (const h of holes) { at.push(n); n += h.length; }
  const t = earcut(flat, at), out = []; for (let i = 0; i < t.length; i += 3) out.push([t[i], t[i + 1], t[i + 2]]); return out; };

// One batch of buildings. A corner is its place (x, height, z), four numbers about its wall (how far along, how long, how high, in
// tenths of a metre, and what it is made of), and how brightly it is lit in the real look and in the plain one.
class Batch {
  pos = []; wall = []; tint = []; index = []; faces = []; names = [];
  corner(x, h, y, u, long, tall, mine, sun, shade) { this.pos.push(x, h, -y); this.wall.push(u, long, tall, mine); this.tint.push(sun * 255, shade * 255, 0, 0); }
  get at() { return this.pos.length / 3; }
  block(rings, tall, mine) {             // straight up from the street, with a flat roof
    rings.forEach((r, h) => { const out = (area(r) < 0 ? -1 : 1) * (h ? -1 : 1);
      r.forEach((a, k) => { const c = r[(k + 1) % r.length], dx = c[0] - a[0], dy = c[1] - a[1], long = Math.hypot(dx, dy) || 1, v = this.at;
        const sun = sunOn(dy * out / long, -dx * out / long), shade = .74 + .14 * Math.abs(dx) / long;
        for (const [p, y, u] of [[a, 0, 0], [c, 0, long], [c, tall, long], [a, tall, 0]]) this.corner(p[0], y, p[1], u * 10, Math.max(1, long * 10), tall * 10, mine, sun, shade);
        this.index.push(v, v + 1, v + 2, v, v + 2, v + 3); }); });
    const v = this.at; for (const p of rings.flat()) this.corner(p[0], tall, p[1], 0, 0, 0, code(ROOF, 0), .97, 1);
    for (const f of fill(rings[0], rings.slice(1))) this.index.push(...f.map(k => k + v));
  }
  detail(part, kind, roll) {             // one part of a landmark, with its own shape of roof. As on the 3D Underground
    const [x, y] = part[6][0][0], tall = part[2], mine = code(Math.abs(area(part[6][0])) < 60 ? BARE : kind, roll);
    shape(part, fill, (a, b, c) => {
      const ux = b[0] - a[0], uh = b[1] - a[1], uy = b[2] - a[2], vx = c[0] - a[0], vh = c[1] - a[1], vy = c[2] - a[2];
      const nx = uy * vh - uh * vy, nh = ux * vy - uy * vx, ny = uh * vx - ux * vh, l = Math.hypot(nx, nh, ny) || 1, up = Math.abs(nh) / l, v = this.at;
      const shade = Math.min(1, up < .05 ? .74 + .14 * Math.abs(ny) / l : .8 + .2 * up - .1 * (1 - up) * Math.sign(nh) * ny / l), flip = nh < 0 ? -1 : 1, k = Math.hypot(nx, ny) || 1;
      for (const p of [a, b, c]) if (up < .3) this.corner(p[0], p[1], p[2], ((p[0] - x) * -ny / k + (p[2] - y) * nx / k + 1000) * 10, 0, tall * 10, mine, sunOn(nx / k, ny / k), shade);
        else this.corner(p[0], p[1], p[2], 0, 0, 0, code(ROOF, 0), up > .98 ? .97 : .74 + .2 * up + .2 * flip * (nx / l * .56 - ny / l * .83), shade);
      this.index.push(v, v + 1, v + 2);
    }, () => {});
  }
  named(name, make) { const vertexStart = this.at, faceStart = this.index.length / 3; make(); this.faces.push({ vertexStart, vertexEnd: this.at, faceStart, faceEnd: this.index.length / 3 }); this.names.push(name); }
  send(about) {
    const n = this.at, pos = Float32Array.from(this.pos), wall = new Uint16Array(n * 4), tint = new Uint8Array(n * 4), index = Uint32Array.from(this.index);
    for (let i = 0; i < n * 4; i++) { wall[i] = Math.min(65535, Math.round(this.wall[i])); tint[i] = Math.min(255, Math.round(this.tint[i])); }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < min[k]) min[k] = pos[i]; if (pos[i] > max[k]) max[k] = pos[i]; }
    const center = min.map((v, k) => (v + max[k]) / 2);
    postMessage({ ...about, pos, wall, tint, index, faces: this.faces, names: this.names, bounds: { min, max, center, radius: Math.hypot(...max.map((v, k) => v - center[k])) } }, [pos.buffer, wall.buffer, tint.buffer, index.buffer]);
  }
}

// ---------- the buildings beside the lines, and the landmarks ----------
const table = async (name, version) => { const r = await fetch('data/' + name + version); if (!r.ok) throw Error(name + ' ' + r.status); const t = await r.text(); return JSON.parse(t.slice(t.indexOf('{', t.indexOf('window.')), t.lastIndexOf('}') + 1)); };
async function near({ version, first }) {
  const [B, F, L] = await Promise.all([table('buildings.js', '?v=20261213'), table('facades.js', version).catch(() => ({ b: '', plain: '' })), table('landmarks3d.js', version).catch(() => ({ detail: [], plain: [], hide: [] }))]);
  const kindOf = letter => KINDS[(letter || 'b').toLowerCase()], fine = o => { const r = []; for (let i = 0; i < o.length; i += 2) r.push(place(o[i] / 1e6 + 51.5, o[i + 1] / 1e6)); return r; };
  const cells = new Map(), start = place(...first), CELL = 800;
  const cell = ([x, y]) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL), k = i + '/' + j; if (!cells.has(k)) cells.set(k, { far: Math.hypot((i + .5) * CELL - start[0], (j + .5) * CELL - start[1]), jobs: [] }); return cells.get(k).jobs; };
  const hide = new Set(L.hide.map(String)), height = h => Math.round(h) + ' m';
  const glassy = /Canada Square|HSBC|City Hall|CityPoint|Conservatory/, windowed = /Palace$|Hall$|House|Court|Hotel|Faraday|Station|Armouries|Headquarters|^3 Queen/;
  const stone = /Memorial$|Memorial Fountain|Wellington (Arch|Monument)|Column$|^Marble Arch$/;          // monuments: no windows
  const office = (name, parts) => !name && parts.some(p => p[2] > 24) && (Math.abs(parts[0][6][0][1] / 1e6 + .0942) < .0158 || parts[0][6][0][1] > -30000);
  for (const [name, raw] of L.detail) { const parts = raw.map(p => [...p.slice(0, 6), p[6].map(fine)]), at = parts[0][6][0][0];
    const kind = glassy.test(name) || office(name, raw) ? KINDS.g : windowed.test(name) && !/Westminster|Stephen/.test(name) ? KINDS.s : BARE, roll = some(raw[0][6][0][0], raw[0][6][0][1]);
    cell(at).push(b => b.named(name ? name + ', ' + height(Math.max(...raw.map(p => p[2]))) : 'Building', () => parts.forEach(p => b.detail(p, kind, roll)))); }
  L.plain.forEach(([tall, rings], i) => { const r = rings.map(fine); cell(r[0][0]).push(b => b.named('Building', () => b.block(r, tall, code(Math.abs(area(r[0])) < 60 ? BARE : kindOf(F.plain[i]), some(rings[0][0], rings[0][1]))))); });
  B.b.forEach(([tall, src, name, o], i) => { if (o.length < 6 || hide.has(o[0] + ',' + o[1])) return;
    const r = []; for (let k = 0; k < o.length; k += 2) r.push(place((o[k] + 5150000) / 1e5, o[k + 1] / 1e5));
    cell(r[0]).push(b => b.named((name ? name + ', ' : '') + tall + ' m' + (src === 'e' ? ' (estimated)' : ''), () => b.block([r], tall, code(Math.abs(area(r)) < 80 || stone.test(name) ? BARE : kindOf(F.b[i]), some(o[0], o[1]))))); });
  for (const c of [...cells.values()].sort((a, b) => a.far - b.far)) { const b = new Batch(); c.jobs.forEach(job => job(b)); b.send({ type: 'near' }); }
  postMessage({ type: 'near-done' });
}

// ---------- the rest of zones 1 and 2, a square at a time ----------
async function square({ version, name }) {
  const [kind, i, j] = name.split('_'), x0 = i * SQUARES[kind], y0 = j * SQUARES[kind], reply = await fetch(`data/blocks/${name}.bin${version}`); if (!reply.ok) throw Error(name + ' ' + reply.status);
  const data = new DataView(await reply.arrayBuffer()), b = new Batch(); let p = 0;
  const next = () => { if (data.getUint8(p) !== 128) return data.getInt8(p++); p += 3; return data.getInt16(p - 2, true); };
  while (p < data.byteLength) {
    const tall = data.getUint16(p, true) * UNIT, face = String.fromCharCode(data.getUint8(p + 2)), rings = []; let n = data.getUint8(p + 3), roll; p += 4;
    while (n--) { let k = data.getUint16(p, true), x = data.getInt16(p + 2, true), y = data.getInt16(p + 4, true); p += 6; roll ??= some(x + x0, y - y0); const r = [];
      for (;;) { r.push(place(SQUARES.lat + (y0 + y * UNIT) / KY, SQUARES.lng + (x0 + x * UNIT) / KX)); if (!--k) break; x += next(); y += next(); } rings.push(r); }
    b.block(rings, tall, code(KINDS[face], roll));
  }
  b.send({ type: 'square', name });
}

onmessage = async ({ data }) => {
  if (data.origin) { [LAT, LNG] = data.origin; COS = Math.cos(LAT * RAD); NORTH = merc(LAT); }
  try { await (data.type === 'near' ? near(data) : square(data)); } catch (e) { postMessage({ type: 'failed', of: data.type, name: data.name, why: String(e) }); }
};
