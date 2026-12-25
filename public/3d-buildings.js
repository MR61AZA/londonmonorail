// The buildings on the 3D map (/3d): the ones beside the lines, the landmarks, and the rest of zones 1 and 2, fetched as you move
// about. Real look: a photograph from the air on every roof, and drawn walls. Plain look: all one cream. Drawn by the map's own
// WebGPU engine (vendor/city-mapper, through L.CityMesh); the shapes are made in 3d-buildings-worker.js. The look, and the data, are
// the 3D Underground's: see underground-photo.js, underground-walls.js and underground-blocks.js for the same in WebGL.

export const PHOTO = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const DATA = '?v=20261225', RAD = Math.PI / 180, SIZE = { w: 4000, n: 1000 }, SQUARES = { lat: 51.5074, lng: -.1278 };
const LEVELS = [14, 16, 18], REACH = [Infinity, 6500, 1900], N = 8, TILE = 256;     // the photograph: how near the camera must be, in metres, before each level is fetched

// ---------- the graphics chip's part ----------
const HEAD = `struct Mesh { world: mat4x4f, base: vec4f, material: vec4f, emissive: vec4f, terrain: vec4f, highlight: vec4f, cutout: vec4f, stroke: vec4f };
struct Frame { view: mat4x4f, projection: mat4x4f, roof: mat4x4f, light: vec4f, sky: vec4f, tint: vec4f };
@group(0) @binding(0) var<uniform> u: Mesh; @group(0) @binding(1) var<uniform> frame: Frame;
struct Out { @builtin(position) position: vec4f, @location(0) place: vec3f, @location(1) along: f32, @location(2) far: f32, @location(3) tint: vec2f,
  @location(4) @interpolate(flat) wall: vec3f, @location(5) @interpolate(flat) kind: vec2f };\n`;
const VERTEX = HEAD + `@vertex fn vertexMain(@location(0) p: vec3f, @location(1) wall: vec4<u32>, @location(2) tint: vec4f, @builtin(vertex_index) i: u32) -> Out {
  var o: Out; let seen = frame.view * u.world * vec4f(p, 1.); let picked = f32(i) >= u.highlight.x && f32(i) < u.highlight.y;
  o.position = frame.projection * seen; o.place = p; o.along = f32(wall.x) * .1; o.far = length(seen.xyz); o.tint = tint.xy;
  o.wall = vec3f(f32(wall.y) * .1, f32(wall.z) * .1, select(0., 1., picked)); o.kind = vec2f(f32(wall.w / 8192u), f32(wall.w % 8192u) / 8191.); return o; }`;

// Where a place falls on the map tiles of each level. Whole tiles are counted apart from the fraction, to keep the sums exact.
const windows = (lat, lng) => LEVELS.map((z, k) => { const n = 2 ** z, x = (lng + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n, s = n / (2 * Math.PI * 6378137 * Math.cos(lat * RAD));
  return `{ let t = vec2f(${x % 1}, ${y % 1}) + p * ${s}; let c = vec2i(floor(t)); let id = c + vec2i(${Math.floor(x)}, ${Math.floor(y)}); let slot = id & vec2i(7); let m = textureLoad(mask, vec2i(slot.x, slot.y + ${k * N}), 0);
    let here = all(vec2i(round(m.xy * 255.)) == ((id >> vec2u(3)) & vec2i(255))); let q = clamp(t - vec2f(c), vec2f(.002), vec2f(.998));
    c0 = mix(c0, textureSampleLevel(photo${k}, photo${k}Sampler, (vec2f(slot) + q) / 8., 0.).rgb, select(0., m.z, here)${['', ' * (1. - smoothstep(3., 6., dot1))', ' * (1. - smoothstep(.8, 1.6, dot1))'][k]}); }`; }).join('\n');

const fragment = (lat, lng, comes) => HEAD + `${[0, 1, 2].map(k => `@group(0) @binding(${3 + k * 2}) var photo${k}: texture_2d<f32>; @group(0) @binding(${4 + k * 2}) var photo${k}Sampler: sampler;`).join('\n')}
@group(0) @binding(9) var mask: texture_2d<f32>;
fn photograph(p: vec2f, dot1: f32) -> vec3f { var c0 = vec3f(.62, .59, .53); ${windows(lat, lng)} return c0; }
fn hash(p: vec2f) -> f32 { var q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// how much of this dot of the screen lies between a and b, where the pattern repeats from 0 to 1 and a dot covers w of it
fn bar(x: f32, a: f32, b: f32, w0: f32) -> f32 { let w = max(w0, .001); let f = saturate((x - a) / w + .5) * saturate((b - x) / w + .5); return mix(f, b - a, smoothstep(.45, 1.1, w)); }
// A wall, with a row of windows for each floor. The windows are a drawing: nobody has recorded those.
fn wallColour(x: f32, long: f32, high: f32, y: f32, kind: f32, seed: f32, wx0: f32, wy0: f32) -> vec3f {
  let s1 = fract(seed * 7.31); let s2 = fract(seed * 23.7); let s3 = fract(seed * 71.9); let tall = max(high, 2.5);
  var c: vec3f; var trim: vec3f; var bay: f32; var a: f32; var b: f32; var lo: f32; var hi: f32; var storey = 3.3;
  if (kind < 1.5) { c = select(select(select(vec3f(.68, .47, .36), vec3f(.55, .46, .37), s1 < .9), vec3f(.61, .39, .30), s1 < .74), vec3f(.69, .59, .45), s1 < .48); trim = vec3f(.87, .83, .75); bay = 2.7; a = .29; b = .71; lo = .24; hi = .80; }
  else if (kind < 2.5) { c = vec3f(.83, .79, .70); trim = vec3f(.90, .87, .79); bay = 3.2; a = .28; b = .72; lo = .20; hi = .80; }
  else if (kind < 3.5) { c = vec3f(.92, .89, .82); trim = vec3f(.96, .94, .89); bay = 3.; a = .31; b = .69; lo = .18; hi = .80; }
  else if (kind < 4.5) { c = vec3f(.60, .64, .63); trim = c; bay = 1.6; a = .04; b = .96; lo = .16; hi = .98; storey = 3.8; }
  else { c = vec3f(.71, .68, .62); trim = vec3f(.78, .75, .69); bay = 3.4; a = .10; b = .90; lo = .34; hi = .84; }
  c *= .93 + .14 * s2;
  if (kind > 5.5) { return vec3f(.84, .79, .69); }
  let glass = kind > 3.5 && kind < 4.5; let floors = max(1., floor(tall / storey + .5)); let perX = select(1. / bay, max(1., floor(long / bay + .5)) / max(long, .1), long > 0.);
  let q = vec2f(x * perX, y / tall * floors); let w = vec2f(wx0 * perX, wy0 * floors / tall); let f = fract(q); let id = floor(q);
  let street = 1. - step(1., q.y); let top = tall - y;
  if (!glass && s3 > .45 && floors > 2.5) { a = mix(a, .10, street); b = mix(b, .90, street); lo = mix(lo, .08, street); hi = mix(hi, .78, street); c = mix(c, trim, street * step(.7, s3)); }      // a shop or a grand ground floor
  if (kind < 3.5) { c = mix(c, trim, .8 * max(bar(top, .15, .75, wy0), select(0., bar(y, tall / floors - .12, tall / floors + .16, wy0), floors > 2.5))); }     // cornice and string course
  let open = select(1., 0., long > 0. && long < 1.8); let r = hash(id + floor(seed * 911.)); let detail = 1. - smoothstep(.05, .16, w.x);
  let win = bar(f.x, a, b, w.x) * bar(f.y, lo, hi, w.y) * open; let px = (b - a) * .10; let py = (hi - lo) * .07;
  let pane = bar(f.x, a + px, b - px, w.x) * bar(f.y, lo + py, hi - py, w.y) * open;
  var sky = mix(vec3f(.20, .24, .27), vec3f(.47, .54, .58), saturate(.15 + .5 * y / 60. + .55 * r * r));
  if (glass) { sky = mix(vec3f(.38, .47, .49), vec3f(.70, .77, .77), saturate(.2 + y / 150. + .28 * r + .3 * s1)); }
  else { sky = mix(sky, vec3f(.74, .70, .62), step(.86, r) * .7); let mid = (a + b) * .5; let half1 = (lo + hi) * .5;            // a blind drawn down, and glazing bars
    sky = mix(sky, trim * .95, detail * .8 * (1. - street) * max(bar(f.x, mid - .012, mid + .012, w.x), bar(f.y, half1 - .014, half1 + .014, w.y))); }
  c = mix(c, trim * select(.8, .97, kind < 3.5), win); c *= 1. - .22 * open * bar(f.x, a, b, w.x) * bar(f.y, hi - .02, hi + .05, w.y) * detail;       // frame, and the shade under the lintel
  if (!glass) { sky = mix(sky, c * .74, .45 * smoothstep(.12, .6, w.x)); }           // from far off, windows are softer than they are close to
  c = mix(c, sky, pane);
  return c * (.97 + .06 * hash(floor(vec2f(x * .7, y * .9)) + seed * 57.)) * (.80 + .20 * smoothstep(0., 9., y)); }                                 // weather, and less light down in the street
@fragment fn fragmentMain(i: Out) -> @location(0) vec4f {
  let wx = fwidth(i.along); let wy = fwidth(i.place.y); let dx = dpdx(i.place.xz); let dy = dpdy(i.place.xz);
  ${comes ? `let reach = u.material.y; let shown = u.highlight.w * (1. - smoothstep(reach * .75, reach, i.far));             // things come and go as a fine grain, not all at once. Not for the nearest ones, which the chip draws faster without
  if (shown < .999 && fract(52.9829189 * fract(dot(floor(i.position.xy), vec2f(.06711056, .00583715)))) >= shown) { discard; }` : ''}
  var c: vec3f;
  if (u.material.x > .5) { c = vec3f(.905, .868, .785) * i.tint.y; }
  else if (i.kind.x < .5) { c = (pow(photograph(i.place.xz, min(length(dx), length(dy))), vec3f(.70)) * 1.04 + vec3f(.05, .045, .03)) * i.tint.x; }
  else { c = wallColour(i.along, i.wall.x, i.wall.y, i.place.y, i.kind.x, i.kind.y, wx, wy) * i.tint.x; }
  c = mix(c, vec3f(.941, .914, .855), .6 * smoothstep(1200., 9000., i.far));                                       // distance fades into the paper
  return vec4f(mix(c, vec3f(.28, .85, 1.), i.wall.z * .45), 1.); }`;

// The lines again, over everything: the beam runs lower than most roofs, and would be lost among buildings too solid to see through.
const TRACE = `${HEAD.slice(0, HEAD.indexOf('struct Out'))}struct Line { @builtin(position) position: vec4f, @location(0) colour: vec3f, @location(1) far: f32 };
@vertex fn vertexMain(@location(0) p: vec3f, @location(1) side: vec3f, @location(2) colour: vec4f) -> Line { var o: Line; let far = length((frame.view * u.world * vec4f(p, 1.)).xyz);
  let wide = max(1.3, far * u.material.y); o.position = frame.projection * frame.view * u.world * vec4f(p + side * wide, 1.); o.colour = colour.rgb; o.far = far; return o; }
@fragment fn fragmentMain(i: Line) -> @location(0) vec4f { return vec4f(i.colour, .6 * (1. - .6 * smoothstep(1500., 9000., i.far))); }`;
function trace(lines, place) {           // a flat ribbon down the middle of each beam. lines: [route, colour]
  const pos = [], side = [], colour = [], index = [];
  for (const [route, hex] of lines) { const P = route.map(place), rgb = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));
    P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, v = pos.length / 3;
      for (const s of [1, -1]) { pos.push(p[0], 8.7, p[1]); side.push(s * dz / l, 0, -s * dx / l); colour.push(...rgb, 255); }
      if (i) index.push(v - 2, v - 1, v, v, v - 1, v + 1); }); }
  return { position: { size: 3, data: Float32Array.from(pos) }, normal: { size: 3, data: Float32Array.from(side) }, color: { size: 4, data: Uint8Array.from(colour) }, index: { size: 1, data: Uint32Array.from(index) } };
}

// ---------- the photograph ----------
// Three square windows on it follow the camera, each 8 by 8 map tiles: wide and coarse, middling, and small and sharp. A tile's place
// in its window is its number modulo 8, so only new tiles are fetched. mask holds, for each place, which tile is there and how far it has faded in.
function photograph(device, redraw) {
  const make = (w, h) => device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' }), held = LEVELS.map(() => Array(N * N).fill(null)), corner = LEVELS.map(() => [NaN, NaN]);
  const pictures = LEVELS.map(() => ({ texture: make(N * TILE, N * TILE), sampler })), mask = { texture: make(N, N * 3), sampler }, bytes = new Uint8Array(N * N * 3 * 4);
  let queue = [], busy = 0, failed = 0, last = 0; const wanted = t => held[t.k][t.s] === t;
  const store = () => device.queue.writeTexture({ texture: mask.texture }, bytes, { bytesPerRow: N * 4 }, [N, N * 3]); store();
  function next() {
    while (busy < 8 && queue.length && failed < 12) {
      const t = queue.shift(); if (!wanted(t)) continue; busy++;
      fetch(PHOTO(LEVELS[t.k], t.x, t.y)).then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }).then(createImageBitmap).then(image => {
        failed = 0; if (!wanted(t)) return;
        device.queue.copyExternalImageToTexture({ source: image }, { texture: pictures[t.k].texture, origin: [t.s % N * TILE, Math.floor(t.s / N) * TILE] }, [TILE, TILE]); image.close(); t.up = true; redraw();
      }).catch(() => { failed++; if (wanted(t)) held[t.k][t.s] = null; }).finally(() => { busy--; next(); });       // none to be had: the roofs stay plain
    }
  }
  return { textures: { photo0: pictures[0], photo1: pictures[1], photo2: pictures[2], mask }, get busy() { return failed < 12 && busy + queue.length > 0; },
    follow(lat, lng, dist) {
      let fresh = false;
      LEVELS.forEach((z, k) => { if (dist > REACH[k]) return; const n = 2 ** z, fx = (lng + 180) / 360 * n - N / 2, fy = (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n - N / 2;
        if (Math.abs(fx - corner[k][0]) < .8 && Math.abs(fy - corner[k][1]) < .8) return; const [ox, oy] = corner[k] = [Math.round(fx), Math.round(fy)];
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = ox + i, y = oy + j, s = y % N * N + x % N; if (held[k][s]?.x === x && held[k][s]?.y === y) continue;
          const t = held[k][s] = { k, s, x, y, far: Math.hypot(i - N / 2 + .5, j - N / 2 + .5) * [1, .6, .4][k] + k, up: false }; bytes.set([x >> 3 & 255, y >> 3 & 255, 0, 255], (k * N * N + s) * 4); queue.push(t); fresh = true; } });
      if (fresh) { store(); queue = queue.filter(wanted).sort((a, b) => a.far - b.far); } next();
    },
    fade(now) {                          // true while any tile is still coming up
      const step = Math.max(20, Math.min(100, now - last) * .7); last = now; let on = false;
      held.forEach((list, k) => list.forEach(t => { if (!t?.up) return; const at = (k * N * N + t.s) * 4 + 2; if (bytes[at] < 255) { bytes[at] = Math.min(255, bytes[at] + step); on = true; } }));
      if (on) store(); return on;
    } };
}

// ---------- putting it together ----------
// first: where the visitor will be looking first. lines: the monorail's routes and colours. Hands back { layer, first, all, look(v), busy }, where first and all are promises.
export function buildings(L, map, { origin, first, lines }) {
  const M = L.CityMesh, [LAT, LNG] = origin, crs = map.options.crs, middle = crs.project(L.latLng(LAT, LNG)), scale = Math.cos(LAT * RAD);
  const place = ([lat, lng]) => { const p = crs.project(L.latLng(lat, lng)); return [(p.x - middle.x) * scale, -(p.y - middle.y) * scale]; };        // the engine's metres: east, south
  const small = Math.min(innerWidth, innerHeight) < 700, reach = { w: small ? 11000 : 13000, n: small ? 3200 : 4600 }, MOST = small ? 30 : 60;
  // two layers: the buildings beside the lines say their names under a mouse, the rest are nameless
  const beside = new L.Layer({ source: { type: 'vector', data: { type: 'FeatureCollection', features: [] }, style: () => null, tooltip: ({ properties: p }) => p.n }, center: origin }), rest = new L.Layer({ source: { type: 'vector' }, center: origin });
  const worker = new Worker('3d-buildings-worker.js' + DATA, { type: 'module' }), up = l => new Promise(ok => { const t = setInterval(() => { if (M.device(l) && M.group(l)) { clearInterval(t); ok(); } }, 30); });
  let look = 'real', programs, photo, squares = [], tick = 0, asked = 0, failed = 0, timer = 0, late = 0, slow = 16, was = 0, one, every; const opening = new Promise(ok => one = ok), all = new Promise(ok => every = ok);
  beside.addTo(map); rest.addTo(map);
  const stage = up(beside).then(() => up(rest)).then(() => {
    const buffer = ([format, arrayStride], shaderLocation) => ({ arrayStride, attributes: [{ shaderLocation, offset: 0, format }] }), device = M.device(beside); photo = photograph(device, () => soon());
    const material = comes => ({ wgsl: { vertex: VERTEX, fragment: fragment(LAT, LNG, comes) }, doubleSided: true, textures: photo.textures, bindings: ['photo0', 'photo1', 'photo2', 'mask'].map((name, k) => ({ name, texture: 3 + k * 2, sampler: 4 + k * 2 })),
      buffers: [['float32x3', 12], ['uint16x4', 8], ['unorm8x4', 4]].map(buffer) });
    programs = { near: M.program(beside, material(false)), w: M.program(rest, material(true)), n: M.program(rest, material(true)) };
    for (const k of ['w', 'n']) programs[k].uniforms.roughness.value = reach[k]; dress();
    const line = M.program(rest, { wgsl: { vertex: TRACE, fragment: TRACE }, doubleSided: true, alphaMode: 'BLEND', depthTest: false, bindings: [], textures: {}, buffers: [['float32x3', 12], ['float32x3', 12], ['unorm8x4', 4]].map(buffer) });
    const thin = () => { line.uniforms.roughness.value = 1.5 / (1.5 * map.getSize().y); }; thin(); map.on('resize', thin);          // never less than about 3 dots across
    const list = trace(lines, place), all = list.position.data; let r = 0; for (const n of all) r = Math.max(r, Math.abs(n)); M.add(rest, line, list, { noShadow: true, bounds: { min: [-r, 0, -r], max: [r, 9, r], center: [0, 0, 0], radius: r * 1.5 } });
  });
  const dress = () => { for (const p of Object.values(programs || {})) p.uniforms.metallic.value = look === 'plain' ? 1 : 0; };
  const mesh = (layer, program, d, more) => M.add(layer, program, { position: { size: 3, data: d.pos }, normal: { size: 4, data: d.wall }, color: { size: 4, data: d.tint }, index: { size: 1, data: d.index } }, { bounds: d.bounds, ...more });
  worker.onmessage = async ({ data: d }) => { await stage;
    if (d.type === 'near') { if (d.index.length) mesh(beside, programs.near, d, { extras: { featureFaces: d.faces.map((f, i) => ({ ...f, id: i, properties: { n: d.names[i] }, polygon: true })) } }); one(); }
    else if (d.type === 'near-done') { every(); soon(); }
    else if (d.type === 'square') { const q = squares.find(q => q.name === d.name); asked--; failed = 0; q.state = 2; q.mesh = mesh(rest, programs[q.kind], d, { noShadow: true }); for (const a of Object.values(q.mesh.geometry.attributes)) a.data = { length: a.data.length }; soon(); }
    else { console.warn('3D buildings:', d.why); if (d.of === 'near') { one(); every(); } else { asked--; failed++; squares.find(q => q.name === d.name).state = 0; soon(); } } };
  worker.onerror = e => { console.warn('3D buildings:', e.message); one(); every(); };
  worker.postMessage({ type: 'near', origin, first, version: DATA });
  fetch('data/blocks/index.json' + DATA).then(r => r.json()).then(i => all.then(() => {
    const kx = 111320 * Math.cos(SQUARES.lat * RAD);
    squares = i.squares.map(([kind, x, y]) => { const s = SIZE[kind], p = place([SQUARES.lat + (y + .5) * s / 111220, SQUARES.lng + (x + .5) * s / kx]); return { kind, name: `${kind}_${x}_${y}`, x: p[0], z: p[1], half: s / 2, state: 0, used: 0 }; });
    soon(); })).catch(e => console.warn('3D buildings:', e.message));

  // Which squares are wanted from here, and which part of the photograph. Runs after the map has moved, a few times a second at most.
  function survey() {
    const v = M.view(beside), g = M.group(rest); if (!v || !programs || look === 'off') return; tick++;
    const m = v.projectionViewMatrix, c = v.position, [gx, , gz] = g.position, planes = [0, 1].flatMap(a => [1, -1].map(s => [0, 4, 8, 12].map(j => m[j + 3] + s * m[j + a]))).map(p => { const l = Math.hypot(p[0], p[1], p[2]); return p.map(n => n / l); }), want = [];
    for (const q of squares) { const x = q.x + gx, z = q.z + gz, r = q.half * 1.42 + 60; q.d = Math.hypot(Math.max(0, Math.abs(c[0] - x) - q.half), Math.max(0, Math.abs(c[2] - z) - q.half));
      const wanted = Math.hypot(q.d, c[1]) < reach[q.kind] && planes.every(p => p[0] * x + p[2] * z + p[3] > -r); if (wanted) { q.used = tick; if (!q.state) want.push(q); } if (q.mesh) q.mesh.visible = wanted; }
    if (failed < 8) for (const q of want.sort((a, b) => (a.kind < b.kind) - (a.kind > b.kind) || a.d - b.d)) { if (asked >= 3) break; q.state = 1; asked++; worker.postMessage({ type: 'square', name: q.name, version: DATA }); }
    const kept = squares.filter(q => q.kind === 'n' && q.mesh); if (kept.length > MOST) kept.filter(q => q.used !== tick).sort((a, b) => a.used - b.used).slice(0, kept.length - MOST).forEach(q => { M.remove(rest, q.mesh); q.mesh = null; q.state = 0; });
    if (look === 'real') {               // the photograph follows a point a little nearer than the middle of the view
      const mid = map.getCenter(), dist = Math.hypot(...c.map((n, i) => n - v.target[i])) || 1, eye = Math.min(.3, 250 / dist), k = Math.cos(LAT * RAD);
      photo.follow(mid.lat - (c[2] - v.target[2]) * eye / 111220, mid.lng + (c[0] - v.target[0]) * eye / (111320 * k), dist);
    }
    M.redraw(rest);
  }
  function soon() { if (!timer) timer = setTimeout(() => { timer = 0; survey(); fading(); }, 120); }
  let raising = 0; function fading() { if (!raising && photo) raising = requestAnimationFrame(function up(now) { raising = 0; if (photo.fade(now)) { M.redraw(rest); raising = requestAnimationFrame(up); } }); }
  // A phone that cannot keep up gets its smaller buildings drawn less far off.
  map.on('move rotate pitch', () => { const now = performance.now(), gap = now - was; was = now; if (gap > 1 && gap < 250) { slow = slow * .95 + gap * .05; if (slow > 34 && ++late > 60 && reach.n > 1300) { late = 0; slow = 16; reach.n *= .75; programs.n.uniforms.roughness.value = reach.n; } } });
  map.on('move zoom rotate pitch resize', soon);
  return { first: opening, all, get busy() { return !programs || asked > 0 || photo.busy || squares.some(q => q.used === tick && q.state !== 2); }, squares: () => squares,
    look(v) { look = v; for (const l of [beside, rest]) if (M.group(l)) M.group(l).visible = v !== 'off'; dress(); soon(); M.redraw(rest); } };
}
