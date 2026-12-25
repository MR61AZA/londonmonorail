// The real London Underground in 3D, for /underground. Data from tools/tube3d.py.
// Live trains: underground-live.js. One unit is one metre: x east, y up, z south. Without WebGL the same network is drawn on a flat map.
import { railway, FEED } from './underground-live.js';
import { solid as shape } from './underground-landmarks.js';
import { photograph, PHOTO } from './underground-photo.js';
import { blocks } from './underground-blocks.js';
import { ROOF, KINDS, BARE, code, sunOn, glsl as WALLS } from './underground-walls.js';
const D = window.LM_TUBE, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const PAPER = '#efe9dc', INK = '#1f2427';
let live = new URLSearchParams(location.search).get('trains') === 'on';             // live trains wait to be asked for, under Lines
const V = new URL(import.meta.url).search;                                          // the version in the page, passed on to the data files
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const plain = n => n.replace(/ \(.*\)$/, '');
const metres = v => Math.abs(v).toFixed(1).replace(/\.0$/, '') + ' m';

// ---------- unpack ----------
for (const t of D.tracks) {
  const n = t.p.length / 3; t.xyz = new Float32Array(n * 3); t.len = n;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) { x += t.p[i * 3]; y += t.p[i * 3 + 1]; z += t.p[i * 3 + 2]; t.xyz.set([x, z / 10, -y], i * 3); }
  delete t.p;
}
const stations = D.stations.map(([name, x, y, g, lat, lng, calls]) => ({ name, label: plain(name), x, y: g, z: -y, lat, lng,
  // each call: a line, and its two platforms (first and second direction in TfL's table)
  calls: calls.map(([line, part, under, shared, ...v]) => ({ line, part, under, shared, at: [0, 3].map(i => ({ x: v[i], z: -v[i + 1], y: v[i + 2] })) })) }));
const low = k => Math.min(k.at[0].y, k.at[1].y);

// ---------- panels ----------
let chosen = -1, api = null;              // api: what the 3D or the flat map can do
const row = $('#row');
function open(id) {
  $$('.sheet').forEach(s => s.hidden = s.id !== id);
  row.querySelectorAll('[aria-expanded]').forEach(b => b.setAttribute('aria-expanded', b.getAttribute('aria-controls') === id));
}
row.addEventListener('click', e => { const id = e.target.getAttribute('aria-controls'); if (id) pickTrain(null); if (id) open($('#' + id).hidden ? id : null); });
$('.dock').addEventListener('click', e => { if (e.target.classList.contains('close')) { open(null); api?.mark(null); pickTrain(null); } });
$('#lines').innerHTML = D.lines.map(([, name, c], i) => `<li><button data-l="${i}" aria-pressed="false" style="--c:${c}"><i></i>${name}</button></li>`).join('')
  + '<li><button data-l="-1" aria-pressed="true" style="--c:transparent">All lines</button></li>';
$('#lines').addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.l); });
$('#names').innerHTML = [...stations].sort((a, b) => a.name.localeCompare(b.name)).map(s => `<option value="${s.name.replace('&', '&amp;')}">`).join('');
$('#find').addEventListener('input', e => {
  const q = e.target.value.trim().toLowerCase(), s = stations.find(s => s.name.toLowerCase() === q);
  if (!s) return;
  e.target.value = ''; e.target.blur(); if (chosen >= 0 && !s.calls.some(k => k.line === chosen)) choose(-1);
  card(s); api.go(s);
});
function choose(i) {
  chosen = i; pickTrain(null);
  $$('#lines button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.l === i));
  api.line(i);
  if (i < 0) { open(null); return; }
  const [, name, c] = D.lines[i], on = stations.filter(s => s.calls.some(k => k.line === i));
  const below = on.map(s => [s, s.y - Math.min(...s.calls.filter(k => k.line === i).map(low))]).sort((a, b) => b[1] - a[1])[0];
  $('#card').innerHTML = `<button class="close" aria-label="Close">×</button><h2 style="border-left:10px solid ${c};padding-left:10px">${name}</h2>
    <p>${on.length} stations. The deepest is ${below[0].label}, where the rails are ${metres(below[1])} below the street.</p>
    <div class="acts">${api.ride ? '<button class="act" id="go">Ride it</button>' : ''}<button class="act quiet" id="all">Show all lines</button></div>`;
  open('card');
  $('#go')?.addEventListener('click', () => { open(null); api.ride(i); });
  $('#all').addEventListener('click', () => choose(-1));
}
const WAYS = i => ['Bakerloo', 'Northern', 'Victoria'].includes(D.lines[i][1]) ? ['Northbound', 'Southbound'] : ['Eastbound', 'Westbound'];
function card(s) {
  const say = d => Math.abs(d) < .5 ? 'Street level' : metres(d) + (d < 0 ? ' up' : ' down');
  $('#card').innerHTML = `<button class="close" aria-label="Close">×</button><h2>${s.label}</h2><ul class="deep">` + s.calls.map(k => {
    const [a, b] = k.at.map(p => s.y - p.y), w = WAYS(k.line), split = Math.abs(a - b) >= 1;
    return `<li style="--c:${D.lines[k.line][2]}"><i></i><span>${D.lines[k.line][1]}</span><b>${say(Math.max(a, b))}</b>`
      + (k.part || split ? `<small>${[k.part, split ? `${w[0]} ${metres(a)}, ${w[1].toLowerCase()} ${metres(b)}` : ''].filter(Boolean).join('. ')}</small>` : '') + '</li>';
  }).join('') + `</ul><p class="fine">From the street to the rails. The street here is ${metres(s.y)} above sea level.</p>`;
  pickTrain(null); open('card'); api.mark(s);
}

// ---------- live trains ----------
const R = railway(D), trains = new Map(); let picked = null, lastGood = 0, tries = 0;
const said = () => Date.now() - lastGood < 120000;
const lineName = l => D.lines[l][1] + (/(City|District|Circle)$/.test(D.lines[l][1]) ? '' : ' line');
function headline() {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'numeric' }).format(new Date());
  $('#sub').textContent = !live ? '272 stations at their real depths' : trains.size && said() ? `${trains.size} trains running now` : day === '25/12' ? 'No trains today: closed for Christmas' : lastGood && said() ? 'No trains running just now' : tries ? 'Live trains are not available' : '272 stations at their real depths';
}
async function refresh() {
  if (document.hidden || !live) return;
  try {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
    const reply = await fetch(FEED, { signal: stop.signal }); clearTimeout(timer);
    if (!reply.ok) throw new Error('TfL answered ' + reply.status);
    const rows = await reply.json(); if (!live) return;
    const now = Date.now(), fresh = rows.length ? R.read(rows, now) : [];
    lastGood = now; const old = new Map(trains); trains.clear();
    for (const t of fresh) { t.was = old.get(t.key); trains.set(t.key, t); }
    api?.moved?.(now); for (const t of trains.values()) delete t.was;
    if (picked) trains.has(picked) ? trainCard(trains.get(picked)) : pickTrain(null, true);
  } catch (e) { tries++; if (!said()) { trains.clear(); api?.moved?.(Date.now()); if (picked) pickTrain(null, true); } }
  headline();
}
function showTrains(on) {
  live = on; const b = $('#b-trains'); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Hide live trains' : 'Show live trains';
  if (on) return refresh();
  if (picked) pickTrain(null, true); trains.clear(); lastGood = 0; api?.moved?.(Date.now()); headline();
}
$('#b-trains').addEventListener('click', () => { showTrains(!live); if (live) open(null); });
function pickTrain(key, shut) { picked = key; if (shut && !$('#card').hidden) open(null); api?.follow?.(false); }
function trainCard(t) {
  const now = Date.now(), tidy = n => plain(n.replace(/ Underground Station/, '')), to = tidy(t.dest || (/check front/i.test(t.towards) ? '' : t.towards));
  const following = $('#follow')?.getAttribute('aria-pressed') === 'true';
  $('#card').innerHTML = `<button class="close" aria-label="Close">×</button><h2 style="border-left:10px solid ${D.lines[t.l][2]};padding-left:10px">${to ? 'To ' + to : lineName(t.l)}</h2>
    <p>${lineName(t.l)} train.${to ? '' : ' TfL has not said where it is going.'}</p><ul class="stops">` + R.next(t, now).slice(0, 4).map(s => {
      const m = Math.round((s.at - now) / 60000); return `<li><span>${stations[s.n].label}</span><b>${m < 1 ? 'Due' : m + ' min'}</b></li>`; }).join('') + `</ul>${api.follow ? `<button class="act${following ? ' quiet' : ''}" id="follow" aria-pressed="${following}">${following ? 'Stop following' : 'Follow it'}</button>` : ''}`;
  open('card');
  $('#follow')?.addEventListener('click', e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', on); api.follow(on); trainCard(trains.get(picked) || t); });
}
function chooseTrain(t) { api.mark(null); pickTrain(null); $('#follow')?.remove(); picked = t.key; trainCard(t); }

// ---------- which map ----------
const flatAsked = new URLSearchParams(location.search).has('flat');
const gl = flatAsked ? null : document.createElement('canvas').getContext('webgl2');
(gl ? solid() : flat()).catch(e => { console.error(e); if (gl) { $('#view').replaceChildren(); return flat(); } }).then(() => {
  showTrains(live); setInterval(refresh, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastGood > 25000) refresh(); });
});

async function flat() {
  await new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' }));
    document.head.append(Object.assign(document.createElement('script'), { src: 'vendor/leaflet/leaflet.js', onload: ok, onerror: no }));
  });
  $('#wait').remove(); $('#flat').hidden = false; $('#labels').hidden = true;
  $$('[data-3d]').forEach(b => b.remove());
  const el = document.createElement('div'); $('#flat').append(el);
  const kx = 111320 * Math.cos(D.origin[0] * Math.PI / 180), ky = 111220;
  const map = L.map(el, { zoomControl: false, preferCanvas: true }).setView(D.origin, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, opacity: .45, attribution: '© OpenStreetMap contributors' }).addTo(map);
  const drawn = D.tracks.filter(t => !t.w).map(t => {
    const p = []; for (let i = 0; i < t.len; i++) p.push([D.origin[0] - t.xyz[i * 3 + 2] / ky, D.origin[1] + t.xyz[i * 3] / kx]);
    return [t.l, L.polyline(p, { color: D.lines[t.l][2], weight: 4, interactive: false }).addTo(map)];
  });
  const icon = L.icon({ iconUrl: 'brand/underground.svg', iconSize: [20, 16] });
  const pins = stations.map(s => L.marker([s.lat, s.lng], { icon, title: s.label, alt: s.label }).addTo(map).on('click', () => card(s)));
  const ink = L.svg({ pane: 'markerPane' }), dots = new Map(), spot = t => { const p = R.where(t, Date.now()), k = Math.min(p.t.len - 1, Math.max(0, Math.round(p.i))) * 3; return [D.origin[0] - p.t.xyz[k + 2] / ky, D.origin[1] + p.t.xyz[k] / kx]; };
  const step = () => {
    for (const [k, d] of dots) if (!trains.has(k)) { d.remove(); dots.delete(k); }
    for (const [k, t] of trains) { const on = chosen < 0 || t.l === chosen;
      if (!dots.has(k)) dots.set(k, L.circleMarker(spot(t), { renderer: ink, radius: 6, weight: 3, color: INK, fillColor: '#fff', fillOpacity: 1 }).addTo(map).on('click', () => trains.has(k) && chooseTrain(trains.get(k))));
      dots.get(k).setLatLng(spot(t)).setStyle({ opacity: on ? 1 : 0, fillOpacity: on ? 1 : 0 }); }
  };
  setInterval(step, 1000);
  api = { moved: step, mark() {}, go(s) { map.setView([s.lat, s.lng], 15); }, line(i) {
    drawn.forEach(([l, p]) => p.setStyle({ opacity: i < 0 || l === i ? 1 : .12 }));
    pins.forEach((p, k) => p.setOpacity(i < 0 || stations[k].calls.some(c => c.line === i) ? 1 : .15));
    if (i >= 0) map.fitBounds(L.featureGroup(drawn.filter(d => d[0] === i).map(d => d[1])).getBounds().pad(.1));
  } };
}

async function solid() {
  const T = await import('three'), { MapControls } = await import('./vendor/three/MapControls.js');
  T.ColorManagement.enabled = false;     // colours go to the screen exactly as written
  const box = $('#view'), renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // full sharpness, unless the phone cannot keep up (see frame)
  let sharp = Math.min(devicePixelRatio, 3); renderer.setPixelRatio(sharp); renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setClearColor(PAPER); box.append(renderer.domElement);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 1, 10, 200000);
  const world = new T.Group(); scene.add(world);          // everything drawn at true height, stretched by world.scale.y
  const U = { uX: { value: 12 }, uPx: { value: 1 }, uFog: { value: 1 }, uOn: { value: new Float32Array(11).fill(1) },
    uPaper: { value: new T.Color(PAPER) }, uCol: { value: D.lines.map(l => new T.Color(l[2])) }, uS: { value: sharp }, uB: { value: 3 } };

  // ---------- the lines: a tube round every track, never thinner than a few pixels ----------
  // side: the level direction across the track, and an angle round it. extra: place among lines sharing the
  // track, line number, size. The trains are drawn with the same shader, a little fatter.
  const tube = (own = {}, also = {}) => new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, uFat: { value: 1 }, uA: { value: 1 }, uInk: { value: new T.Vector4(0, 0, 0, 0) }, ...own },
    vertexShader: `attribute vec3 side; attribute vec4 extra; uniform float uX, uPx, uFat; uniform float uOn[11]; uniform vec3 uCol[11];
      varying vec3 vC; varying vec3 vN; varying float vD, vOn;
      void main() { int l = int(extra.y + .5); vec3 c = vec3(position.x, position.y * uX, position.z);
        float d = length(cameraPosition - c), on = uOn[l], r = max(2.6, d * uPx * mix(1.1, 2.5, on));
        vec3 s = vec3(side.x, 0., side.y); c += s * extra.x * r * 2.;
        vN = s * cos(side.z) + vec3(0., sin(side.z), 0.);
        vC = uCol[l]; vD = d; vOn = on;
        gl_Position = projectionMatrix * viewMatrix * vec4(c + vN * r * uFat * (1. - .08 * extra.w) * extra.z, 1.); }`,
    fragmentShader: `uniform vec3 uPaper; uniform vec4 uInk; uniform float uFog, uA; varying vec3 vC; varying vec3 vN; varying float vD, vOn;
      void main() { vec3 n = normalize(vN); vec3 c = mix(vC, uInk.rgb, uInk.a); c = mix(c * (.80 + .2 * n.y) + .05 * max(n.y, 0.), uInk.rgb, uInk.a);
        c = mix(uPaper, c, mix(.16, 1., vOn));
        c = mix(c, uPaper, .72 * smoothstep(uFog, uFog * 3.2, vD));
        gl_FragColor = vec4(c, uA); }`, ...also });
  let ghost;                             // the lines again, faintly, over buildings too solid to see through
  {
    const SIDES = 6, total = D.tracks.reduce((n, t) => n + t.len, 0);
    const pos = new Float32Array(total * SIDES * 3), side = new Float32Array(total * SIDES * 3), extra = new Float32Array(total * SIDES * 4), idx = [];
    let v = 0;
    for (const t of D.tracks) {
      for (let i = 0; i < t.len; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(t.len - 1, i + 1) * 3, p = t.xyz;
        const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], l = Math.hypot(dx, dz) || 1;
        for (let k = 0; k < SIDES; k++, v++) {
          pos.set([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], v * 3);
          side.set([dz / l, -dx / l, k / SIDES * Math.PI * 2], v * 3);
          extra.set([t.n[i] / 4, t.l, 1, t.w], v * 4);
          if (i < t.len - 1) { const c = v - k + (k + 1) % SIDES; idx.push(v, v + SIDES, c, c, v + SIDES, c + SIDES); }
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('side', new T.BufferAttribute(side, 3)); g.setAttribute('extra', new T.BufferAttribute(extra, 4)); g.setIndex(idx);
    const mesh = new T.Mesh(g, tube());
    mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
    ghost = new T.Mesh(g, tube({ uA: { value: .34 } }, { transparent: true, depthTest: false, depthWrite: false })); ghost.frustumCulled = ghost.visible = false; ghost.renderOrder = 4.6; scene.add(ghost);
  }

  // ---------- the trains: white, outlined, true length close to and never too short to see ----------
  const TR = { most: 700, ring: 8, cuts: [[-.5, .5], [-.43, 1], [-.15, 1], [.15, 1], [.43, 1], [.5, .5]], at: new Map() };
  {
    const n = TR.most * TR.cuts.length * TR.ring, idx = [], g = TR.g = new T.BufferGeometry();
    for (const [k, c] of [['position', 3], ['side', 3], ['extra', 4]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * c), c).setUsage(T.DynamicDrawUsage));
    for (let t = 0; t < TR.most; t++) for (let c = 0; c + 1 < TR.cuts.length; c++) for (let k = 0; k < TR.ring; k++) {
      const a = (t * TR.cuts.length + c) * TR.ring + k, b = a - k + (k + 1) % TR.ring; idx.push(a, a + TR.ring, b, b, a + TR.ring, b + TR.ring); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    const rgba = (c, a) => ({ value: new T.Vector4(...new T.Color(c).toArray(), a) });
    const shell = new T.Mesh(g, tube({ uFat: { value: 2.0 }, uInk: rgba(INK, 1) }, { depthTest: false, depthWrite: false })), body = new T.Mesh(g, tube({ uFat: { value: 1.45 }, uInk: rgba('#ffffff', 1) }, { depthTest: false, depthWrite: false }));
    shell.renderOrder = 2.4; body.renderOrder = 2.5; shell.frustumCulled = body.frustumCulled = false; scene.add(shell, body);
  }
  const spotAt = (t, i, out) => { const f = Math.min(t.len - 1.001, Math.max(0, i)), k = Math.floor(f), a = f - k, p = t.xyz, q = k * 3;
    out.x = p[q] + (p[q + 3] - p[q]) * a; out.y = p[q + 1] + (p[q + 4] - p[q + 1]) * a; out.z = p[q + 2] + (p[q + 5] - p[q + 2]) * a;
    const dx = p[q + 3] - p[q], dz = p[q + 5] - p[q + 2], l = Math.hypot(dx, dz) || 1; out.sx = dz / l; out.sz = -dx / l; out.lane = (t.n[k] + (t.n[k + 1] - t.n[k]) * a) / 4; return out; };
  const here = {}, cut = {};
  function run(now) {
    const pos = TR.g.attributes.position, side = TR.g.attributes.side, extra = TR.g.attributes.extra; let n = 0, v = 0; TR.at.clear();
    if (!trains.size) return TR.g.setDrawRange(0, 0);
    for (const t of trains.values()) {
      const w = R.where(t, now); spotAt(w.t, w.i, here);
      const fade = t.off ? Math.exp(-(now - t.since) / 2500) : 0, ox = fade && t.off.x * fade, oy = fade && t.off.y * fade, oz = fade && t.off.z * fade;
      const at = { x: here.x + ox, y: here.y + oy, z: here.z + oz, t }; TR.at.set(t.key, at);
      if (U.uOn.value[t.l] < .5 || n >= TR.most) continue;
      const d = Math.hypot(camera.position.x - at.x, camera.position.y - at.y * U.uX.value, camera.position.z - at.z), long = Math.max(125, d * U.uPx.value * (t.key === picked ? 24 : 15));
      for (const [f, fat] of TR.cuts) { spotAt(w.t, w.i + f * long / D.step, cut);
        for (let k = 0; k < TR.ring; k++, v++) { pos.setXYZ(v, cut.x + ox, cut.y + oy, cut.z + oz); side.setXYZ(v, cut.sx, cut.sz, k / TR.ring * Math.PI * 2); extra.setXYZW(v, cut.lane, t.l, fat, 0); } }
      n++;
    }
    for (const a of [pos, side, extra]) { a.clearUpdateRanges(); a.addUpdateRange(0, v * a.itemSize); a.needsUpdate = true; }      // send the phone only the trains there are
    TR.g.setDrawRange(0, n * (TR.cuts.length - 1) * TR.ring * 6);
  }

  // ---------- the ground: a kilometre grid laid over the hills, the river, lakes and parks ----------
  const G = D.ground, height = (x, z) => {
    const fx = Math.min(G.nx - 1.001, Math.max(0, (x - G.x) / G.step)), fy = Math.min(G.ny - 1.001, Math.max(0, (-z - G.y) / G.step));
    const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, h = (p, q) => G.h[q * G.nx + p];
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  {
    const p = [], x1 = G.x + (G.nx - 1) * G.step, y1 = G.y + (G.ny - 1) * G.step;
    const put = (x, y, X, Y) => p.push(x, height(x, -y), -y, X, height(X, -Y), -Y);
    for (let y = Math.ceil(G.y / 1000) * 1000; y <= y1; y += 1000) for (let x = G.x; x < x1 - 1; x += G.step) put(x, y, x + G.step, y);
    for (let x = Math.ceil(G.x / 1000) * 1000; x <= x1; x += 1000) for (let y = G.y; y < y1 - 1; y += G.step) put(x, y, x, y + G.step);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#dbd5c4', depthTest: false, depthWrite: false })); m.renderOrder = -28; world.add(m);
    const area = (list, color, order) => {
      const pos = [], idx = [];
      for (const rings of list) {
        const v = rings.map(r => r.map(([x, y]) => new T.Vector2(x, y))), base = pos.length / 3, all = v.flat();
        const low = order ? Math.min(...all.map(q => height(q.x, -q.y))) : 0;
        for (const f of T.ShapeUtils.triangulateShape(v[0], v.slice(1))) idx.push(...f.map(i => i + base));
        for (const q of all) pos.push(q.x, rings[0].length < 120 && order ? low : height(q.x, -q.y), -q.y);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide, depthTest: false, depthWrite: false })); m.renderOrder = order - 30; world.add(m);
    };
    area(D.parks, '#d9dbc1', 0); area(D.water, '#b6cdd3', 1);
  }

  // ---------- the streets: OpenStreetMap's own map tiles laid over the hills, finer where you look closer ----------
  // Drawn before the lines and never in front of them, so a tunnel is always clear on the map above it.
  const LAT = D.origin[0], LNG = D.origin[1], KX = 111320 * Math.cos(LAT * Math.PI / 180), KY = 111220;
  const SERVERS = [(z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`];
  let ground = 'map', bare = 0;           // the ground is a street map or the photograph
  const photo = photograph(T, renderer, { LAT, LNG, KX, KY }, () => dirty = true);
  const tiles = new Map(), streets = new T.Group(); world.add(streets);
  let server = 0, good = 0, bad = 0, busy = 0, tick = 0;
  const lngAt = (z, x) => x / 2 ** z * 360 - 180, latAt = (z, y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
  function tile(z, x, y) {
    const key = z + '/' + x + '/' + y; let t = tiles.get(key); if (t) return t;
    const x0 = (lngAt(z, x) - LNG) * KX, x1 = (lngAt(z, x + 1) - LNG) * KX, z0 = -(latAt(z, y) - LAT) * KY, z1 = -(latAt(z, y + 1) - LAT) * KY;
    t = { key, z, x, y, x0, x1, z0, z1, h: height((x0 + x1) / 2, (z0 + z1) / 2), state: 0, used: 0 }; tiles.set(key, t); return t;
  }
  function load(t) {
    t.state = 1; busy++;
    const img = new Image(); img.crossOrigin = 'anonymous'; const from = server, air = ground === 'air';
    img.onload = () => {
      busy--; if (tiles.get(t.key) !== t) return; if (!air) good++;
      const tex = new T.Texture(img); tex.anisotropy = 4; tex.needsUpdate = true;
      const n = t.z < 13 ? 12 : t.z < 15 ? 6 : 3, pos = [], uv = [], idx = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = t.x0 + (t.x1 - t.x0) * i / n, z = t.z0 + (t.z1 - t.z0) * j / n; pos.push(x, height(x, z), z); uv.push(i / n, 1 - j / n); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      t.mesh = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uT: { value: tex }, uPaper: U.uPaper, uFog: U.uFog, uAir: { value: air ? 1 : 0 } },
        vertexShader: 'varying vec2 vU; varying float vD; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vD = length(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D uT; uniform vec3 uPaper; uniform float uFog, uAir; varying vec2 vU; varying float vD;
          void main() { vec3 c = texture2D(uT, vU).rgb, a = pow(c, vec3(.8)); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .55) * mix(vec3(1.), uPaper, .75);
            float k = mix(.86, .46, smoothstep(7000., 45000., vD)) * (1. - .85 * smoothstep(uFog, uFog * 3.2, vD));
            c = mix(c, a, uAir); k = mix(k, .9 * (1. - .85 * smoothstep(uFog, uFog * 3.2, vD)), uAir);
            gl_FragColor = vec4(mix(uPaper, c, k), 1.); }` }));
      t.mesh.renderOrder = t.z - 26; t.mesh.visible = false; streets.add(t.mesh); t.state = 2; dirty = true;
    };
    img.onerror = () => { busy--; t.state = 3; dirty = true; if (tiles.get(t.key) !== t) return; if (air) { if (++bare > 6) setGround('map'); return; } bad++; if (!good && bad > 3 && from === server && server < SERVERS.length - 1) { server++; bad = 0; for (const q of tiles.values()) if (q.state === 3) q.state = 0; } dirty = true; };
    img.src = (air ? PHOTO : SERVERS[server])(t.z, t.x, t.y);
  }
  const drop = t => { if (t.mesh) { t.mesh.material.uniforms.uT.value.dispose(); t.mesh.material.dispose(); t.mesh.geometry.dispose(); streets.remove(t.mesh); } tiles.delete(t.key); };
  function setGround(g) { if (g !== ground) { ground = g; bare = 0; for (const t of [...tiles.values()]) drop(t); } more = dirty = true; pressed('#ground', g); credit(); }
  const frustum = new T.Frustum(), pv = new T.Matrix4(), ball = new T.Sphere();
  function lay() {
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const X = U.uX.value, c = camera.position, want = [], span = 215;
    const visit = (z, x, y) => {
      const t = tile(z, x, y), w = t.x1 - t.x0; ball.center.set((t.x0 + t.x1) / 2, t.h * X, (t.z0 + t.z1) / 2); ball.radius = w * .72 + 30 * X;
      if (!frustum.intersectsSphere(ball)) return;
      const d = Math.hypot(Math.max(t.x0 - c.x, 0, c.x - t.x1), c.y - t.h * X, Math.max(t.z0 - c.z, 0, c.z - t.z1));
      const lean = Math.max(.4, Math.sqrt(Math.min(1, Math.abs(c.y - t.h * X) / d)));       // ground seen edge-on needs less detail
      if (z < 19 && w * lean / (d * U.uPx.value) > span) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(z + 1, x * 2 + a, y * 2 + b);
      else want.push([d, t]);
    };
    for (let x = 510; x <= 513; x++) for (let y = 339; y <= 341; y++) visit(10, x, y);
    want.sort((a, b) => a[0] - b[0]);
    for (const t of tiles.values()) if (t.mesh) t.mesh.visible = false;
    tick++;
    const show = t => { t.used = tick; if (t.mesh) t.mesh.visible = true; return !!t.mesh; };
    for (const [, t] of want.slice(0, w < 700 ? 110 : 170)) {
      // a coarser tile first, so that there is something readable while the fine ones come
      const up = t.z > 12 ? tile(t.z - 2, t.x >> 2, t.y >> 2) : t, next = t.state ? null : up.state ? t : up;
      if (next && !next.state && busy < 8 && (!flight || next.z < 13)) load(next);
      if (!show(t)) for (let z = t.z - 1, x = t.x >> 1, y = t.y >> 1; z >= 10; z--, x >>= 1, y >>= 1) { const p = tile(z, x, y); if (z === 10 && !p.state) load(p); if (show(p)) break; }
    }
    const kept = [...tiles.values()].filter(t => t.mesh);        // let go of the ones not seen for longest
    if (kept.length > 260) for (const t of kept.filter(t => !t.mesh.visible && t.z > 10).sort((a, b) => a.used - b.used).slice(0, kept.length - 220)) drop(t);
    return busy > 0 || want.some(([, t]) => !t.state);
  }

  // ---------- stations: a roundel at the street, a stem down to each platform ----------
  const sprite = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.scale(128 / 96, 128 / 96); draw(g); const t = new T.CanvasTexture(c); return t; };
  const points = (list, tex, near, far, order, gone = 42000) => {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap(p => [p.x, p.y, p.z]), 3));
    const on = new T.Float32BufferAttribute(list.map(() => 1), 1); g.setAttribute('on', on);
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uX: U.uX, uT: { value: tex }, uS: U.uS, uR: { value: new T.Vector2(near, far) } },
      vertexShader: `attribute float on; uniform float uX, uS; uniform vec2 uR; varying float vA;
        void main() { vec3 c = vec3(position.x, position.y * uX, position.z); float d = length(cameraPosition - c);
          gl_PointSize = uS * mix(uR.x, uR.y, smoothstep(2500., ${gone}., d)) * mix(.55, 1., on); vA = on < .5 ? .25 : 1.;
          gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.); }`,
      fragmentShader: `uniform sampler2D uT; varying float vA; void main() { vec4 c = texture2D(uT, gl_PointCoord); if (c.a < .02) discard; gl_FragColor = vec4(c.rgb, c.a * vA); }` }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(m); return on;
  };
  // two discs where a pair of platforms lies well apart, one between them where it does not
  const platforms = stations.flatMap(s => s.calls.flatMap(k => { const [a, b] = k.at, far = Math.hypot(a.x - b.x, a.z - b.z) > 45 || Math.abs(a.y - b.y) > 2;
    return (far ? [a, b] : [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }]).map(p => ({ ...p, line: k.line, s })); }));
  const platOn = points(platforms, sprite(c => { c.beginPath(); c.arc(48, 48, 34, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = INK; c.stroke(); }), 13, 2.5, 5, 14000);
  const stnOn = points(stations, sprite(c => {
    c.beginPath(); c.arc(48, 48, 30, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = '#dc241f'; c.stroke(); c.fillStyle = '#0019a8'; c.fillRect(1, 40, 94, 16); }), 27, 7, 6);
  { const p = []; for (const k of platforms) p.push(k.s.x, k.s.y, k.s.z, k.x, k.y, k.z);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: INK, transparent: true, opacity: .5 })); m.renderOrder = 3; world.add(m); }

  // ---------- moving about ----------
  const controls = new MapControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: !calm, dampingFactor: .09, minDistance: 250, maxDistance: 95000, maxPolarAngle: 1.75, zoomToCursor: true, rotateSpeed: .7 });
  let w = 1, h = 1, dirty = true, flight = null, ride = null, tour = null, marked = null;
  controls.addEventListener('change', () => dirty = true);
  controls.addEventListener('start', () => { flight = null; if (ride) stop(); pauseTour(true); });
  const size = () => { w = innerWidth; h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; };
  addEventListener('resize', size); size();
  let lift = 0;                          // on a phone, slide the picture up clear of an open panel
  const room = () => { const s = $$('.sheet').find(s => !s.hidden); return s && w < 700 ? (h - s.getBoundingClientRect().top) / 2 - 10 : 0; };
  const wide = () => Math.max(1, .82 / camera.aspect);     // stand further back on a tall phone
  const place = (t, dist, tilt, turn) => ({ t: new T.Vector3(...t), p: new T.Vector3(t[0] + dist * Math.sin(tilt) * Math.sin(turn), t[1] + dist * Math.cos(tilt), t[2] + dist * Math.sin(tilt) * Math.cos(turn)) });
  const jump = v => { camera.position.copy(v.p); controls.target.copy(v.t); controls.update(); dirty = true; };
  const fly = (v, ms = 1600) => { if (calm) return jump(v); flight = { v, p: camera.position.clone(), t: controls.target.clone(), at: performance.now(), ms }; };
  const goTo = s => { const deep = Math.min(...s.calls.map(low)); fly(place([s.x, (s.y + deep) / 2 * U.uX.value, s.z], Math.max(900, (s.y - deep) * U.uX.value * 3) * wide(), 1.2, Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z))); };

  // ---------- names: the busiest stations first, and only where there is room ----------
  const marks = [...(window.LM_MARKS || []), ['One Canada Square', 51.50490, -.01950]].map(([label, lat, lng]) => { const x = (lng - LNG) * KX, z = -(lat - LAT) * KY; return { label, x, y: height(x, z), z, mark: true }; });
  const pool = [], holder = $('#labels'), v3 = new T.Vector3();
  const rank = stations.map((s, i) => i).sort((a, b) => stations[b].calls.length - stations[a].calls.length || stations[a].name.length - stations[b].name.length);
  const screen = p => { v3.set(p.x, p.y * U.uX.value, p.z).project(camera); return v3.z > 1 || v3.z < -1 ? null : [(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]; };
  function names() {
    const taken = [[0, 0, w, 58], [0, h - 70, Math.min(w, 490), h]], out = [], most = tour ? 4 : w < 700 ? 22 : 60;
    const near = p => !tour || Math.hypot(p.x - tour.site.x, p.z - tour.site.z) < tour.site.a + 350;      // on a fly round, only the names close by
    const order = (marked ? [stations.indexOf(marked), ...rank] : rank).filter(i => near(stations[i]));
    for (const i of order) {
      if (out.length >= most) break;
      const s = stations[i]; if (stnOn.getX(i) < .5 && s !== marked) continue;
      const q = screen(s); if (!q || q[0] < 0 || q[0] > w || q[1] < 0 || q[1] > h) continue;
      s.w ??= s.label.length * 7.4 + 4;
      const b = [q[0] + 13, q[1] - 9, q[0] + 13 + s.w, q[1] + 9]; if (b[2] > w - 4) { b[0] = q[0] - 13 - s.w; b[2] = q[0] - 13; }
      if (taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      taken.push([b[0] - 6, b[1] - 3, b[2] + 6, b[3] + 3]); out.push([s, b]);
    }
    if (camera.position.distanceTo(controls.target) < 9000) for (const m of marks.filter(near)) {        // then landmarks, where there is still room
      if (out.length >= most + (w < 700 ? 6 : 16)) break;
      const q = screen(m); if (!q || q[0] < 0 || q[0] > w || q[1] < 0 || q[1] > h) continue;
      const half = m.label.length * 3.7 + 8, b = [q[0] - half, q[1] - 11, q[0] + half, q[1] + 11];
      if (b[0] < 2 || b[2] > w - 2 || taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      taken.push(b); out.push([m, b]);
    }
    out.forEach(([s, b], k) => {
      const el = pool[k] ??= holder.appendChild(document.createElement('span'));
      if (el.textContent !== s.label) el.textContent = s.label; el.className = s.mark ? 'mark' : '';
      el.style.transform = `translate(${b[0].toFixed(1)}px,${(b[1] + 2).toFixed(1)}px)`; el.hidden = false;
    });
    for (let k = out.length; k < pool.length; k++) pool[k].hidden = true;
  }

  // ---------- a tap on a station ----------
  let down = null, halt = false;         // halt: this touch is the one that paused a fly round, so it opens nothing
  box.addEventListener('pointerdown', () => halt = !!tour && !tour.paused, true);
  renderer.domElement.addEventListener('pointerdown', e => down = e.isPrimary && !halt ? [e.clientX, e.clientY, e.timeStamp] : null);
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8 || e.timeStamp - down[2] > 600) return;
    let best = null, near = 30;
    const test = (p, s, less) => { const q = screen(p); if (!q) return; const d = Math.hypot(q[0] - e.clientX, q[1] - e.clientY) + less; if (d < near) { near = d; best = s; } };
    stations.forEach((s, i) => test(s, s, stnOn.getX(i) < .5 ? 12 : 0)); platforms.forEach(k => test(k, k.s, 4));
    let train = null, close = Math.min(near, 20);
    for (const p of TR.at.values()) { if (U.uOn.value[p.t.l] < .5) continue; const q = screen(p), d = q ? Math.hypot(q[0] - e.clientX, q[1] - e.clientY) : 99; if (d < close) { close = d; train = p.t; } }
    if (train) { dirty = true; return chooseTrain(train); }
    if (best) { card(best); goTo(best); }
  });

  // ---------- riding a line ----------
  const at = (t, s, out) => { const f = Math.min(t.len - 1.001, Math.max(0, s / D.step)), i = Math.floor(f), a = f - i, p = t.xyz;
    return out.set(p[i * 3] * (1 - a) + p[i * 3 + 3] * a, (p[i * 3 + 1] * (1 - a) + p[i * 3 + 4] * a) * U.uX.value, p[i * 3 + 2] * (1 - a) + p[i * 3 + 5] * a); };
  function stop() { if (tour) endTour(); ride = null; $('#ride').hidden = true; row.hidden = false; controls.enabled = true; }
  $('#r-stop').addEventListener('click', stop);
  $('#r-pause').addEventListener('click', e => { if (tour) return tourButton(); ride.paused = !ride.paused; e.target.textContent = ride.paused ? 'Go on' : 'Pause'; });
  const p0 = new T.Vector3(), p1 = new T.Vector3(), p2 = new T.Vector3();
  function step(dt) {
    const t = ride.t, end = (t.len - 1) * D.step;
    if (!ride.paused) {
      const gap = Math.min(...t.s.map(([, i]) => Math.abs(i * D.step - ride.s)));
      ride.s = Math.min(end, ride.s + dt * (70 + 260 * Math.min(1, gap / 500)));
    }
    at(t, ride.s, p0); at(t, ride.s + 450, p1); at(t, ride.s - 500, p2);
    if (ride.s < 500) p2.addVectors(p0, p0.clone().sub(p1).setY(0));
    p2.y = Math.max(p2.y, p0.y) + 190; p1.y -= 20;
    const k = ride.fresh ? 1 : 1 - Math.exp(-dt * 2.4); ride.fresh = false;
    camera.position.lerp(p2, k); controls.target.lerp(p1, k); camera.lookAt(controls.target); dirty = true;
    const next = t.s.find(([, i]) => i * D.step > ride.s - 60), here = next && Math.abs(next[1] * D.step - ride.s) < 60, n = stations[(next ?? t.s.at(-1))[0]];
    const text = here ? n.label : 'Next: ' + n.label; if ($('#r-text').textContent !== text) $('#r-text').textContent = text;
    if (ride.s >= end) { stop(); card(n); goTo(n); }
  }

  // ---------- buildings: fetched once the page has settled, and drawn when you are close enough to see them ----------
  // Two looks. Real: solid, at true height, with the photograph on the roofs and the lines showing faintly through. Glass: pale and
  // see-through, and stretched, though less than the tunnels, or the City turns to needles.
  let buildings = null, bldOn = true, bldAsked = null, look3d = 'real';
  const LOOK = { uReal: { value: 1 } }, tallest = () => look3d === 'real' ? 1 : Math.min(U.uX.value, 3);
  const make = (reach, extra) => new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: { ...U, ...photo.uniforms, ...LOOK, uSee: { value: .46 }, uReach: { value: new T.Vector2(...reach) } },
    vertexShader: `attribute float base, shade, full, sun; attribute vec4 wall; uniform float uX, uB; varying float vS, vD, vF, vSun, vY; varying vec2 vP; varying vec3 vW; flat varying vec2 vK;
      void main() { vec3 m = (modelMatrix * vec4(position, 1.)).xyz, p = vec3(m.x, base * uX + m.y * uB, m.z); vS = shade; vF = full; vSun = sun; vY = m.y; vP = m.xz; vW = wall.xyz * .1;
        float k = floor(wall.w / 8192.); vK = vec2(k, (wall.w - k * 8192.) / 8191.); vD = length(cameraPosition - p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uSee, uReal, uFog; uniform vec2 uReach; uniform vec3 uPaper; varying float vS, vD, vF, vSun, vY; varying vec2 vP; varying vec3 vW; flat varying vec2 vK;
      ${photo.glsl} ${WALLS}
      void main() { float far = 1. - smoothstep(uReach.x, uReach.y, vD);
        if (uReal < .5) { gl_FragColor = vec4(vec3(.97, .94, .87) * vS, mix(uSee, .92, vF) * far); return; }
        vec3 c = vK.x < .5 ? (pow(photo(vP, vD, vec3(.45, .43, .39)), vec3(.70)) * 1.04 + vec3(.05, .045, .03)) * vSun : wallColour(vec4(vW, 0.), vY, vK.x, vK.y, vSun);
        c = mix(c, uPaper, .72 * smoothstep(uFog, uFog * 3.2, vD));
        gl_FragColor = vec4(c, .97 * far); }`, ...extra });
  // Drawn twice: first only how far away everything is, then the nearest faces. The first is set back a hair, because phones can round
  // the two drawings' depths differently, and asking for an exact match then makes the walls flicker.
  const pair = reach => ({ outline: outlined, then: make(reach, { depthWrite: false }), first: make(reach, { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4,
    fragmentShader: 'uniform vec2 uReach; varying float vD; void main() { if (vD > uReach.y) discard; gl_FragColor = vec4(1.); }' }) });
  const outlined = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, ...LOOK },
      vertexShader: 'attribute float base; uniform float uX, uB; varying float vD; void main() { vec3 m = (modelMatrix * vec4(position, 1.)).xyz, p = vec3(m.x, base * uX + m.y * uB, m.z); vD = length(cameraPosition - p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_Position.z -= .0004 * gl_Position.w; }',
      fragmentShader: 'uniform float uReal; varying float vD; void main() { gl_FragColor = vec4(.33, .29, .22, mix(.42, .16, uReal) * (1. - smoothstep(700., 2600., vD))); }' });
  const lite = innerWidth < 700, WIDE = pair([7000, 11000]), CLOSE = pair(lite ? [2500, 3200] : [3700, 4600]);
  const rest = blocks(T, scene, { version: V, height, small: lite, materials: { w: WIDE, n: CLOSE }, changed: () => dirty = true });
  const build = () => bldAsked ??= raise();
  const script = src => new Promise(ok => document.head.append(Object.assign(document.createElement('script'), { src: src + V, onload: ok, onerror: ok })));
  async function raise() {
    await Promise.all([window.LM_BLD || script('data/buildings.js'), window.LM_DETAIL || script('data/landmarks3d.js'), window.LM_FACADES || script('data/facades.js')]);
    if (!window.LM_BLD) return;
    const pos = [], base = [], shade = [], full = [], edge = [], foot = [], sun = [], wall = [];
    const F = window.LM_FACADES || { b: '', plain: '' }, kindOf = letter => KINDS[(letter || 'b').toLowerCase()], some = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    // the landmarks, drawn part by part and more solidly than the rest, in place of their plain blocks
    const L = window.LM_DETAIL || { detail: [], plain: [], hide: [], full: [] }, hide = new Set(L.hide.map(String)), firm = new Set(L.full.map(String));
    const metresOf = o => { const r = []; for (let i = 0; i < o.length; i += 2) r.push([(o[i + 1] / 1e6 - LNG) * KX, (o[i] / 1e6 + 51.5 - LAT) * KY]); return r; };
    const vec = r => r.map(([x, y]) => new T.Vector2(x, y)), small = r => Math.abs(T.ShapeUtils.area(r)) < 60,          // gate piers and turrets: no windows
      fill = (r, holes) => T.ShapeUtils.triangulateShape(vec(r), holes.map(vec));
    const stand = (parts, solid, kind) => {
      const [x, y] = parts[0][6][0][0], lo = height(x, -y), roll = some(x, y);
      let tall, mine;
      const face = (a, b, c) => {
        const ux = b[0] - a[0], uh = b[1] - a[1], uy = b[2] - a[2], vx = c[0] - a[0], vh = c[1] - a[1], vy = c[2] - a[2];
        const nx = uy * vh - uh * vy, nh = ux * vy - uy * vx, ny = uh * vx - ux * vh, l = Math.hypot(nx, nh, ny) || 1, up = Math.abs(nh) / l;
        // walls as on the plain blocks; roofs lighter the flatter they lie, and on their southern side
        const s = up < .05 ? .74 + .14 * Math.abs(ny) / l : .8 + .2 * up - .1 * (1 - up) * Math.sign(nh) * ny / l;
        for (const p of [a, b, c]) { pos.push(p[0], p[1], -p[2]); base.push(lo); shade.push(Math.min(1, s)); full.push(solid); }
        const flip = nh < 0 ? -1 : 1, e = nx * flip / l, n = ny * flip / l;        // a roof's normal always points up; a wall's points out
        if (up < .3) { const k = Math.hypot(nx, ny) || 1, dx = -ny / k, dy = nx / k; for (const p of [a, b, c]) { wall.push(((p[0] - x) * dx + (p[2] - y) * dy + 1000) * 10, 0, tall * 10, mine); sun.push(sunOn(nx / k, ny / k)); } }
        else for (let i = 0; i < 3; i++) { wall.push(0, 0, 0, code(ROOF, 0)); sun.push(up > .98 ? .97 : .74 + .2 * up + .2 * (e * .56 - n * .83)); }
      };
      for (const p of parts) { tall = p[2]; mine = code(small(vec(p[6][0])) ? BARE : kind, roll); shape(p, fill, face, (a, b) => { edge.push(a[0], a[1], -a[2], b[0], b[1], -b[2]); foot.push(lo, lo); }); }
    };
    const glassy = /Canada Square|HSBC|City Hall|CityPoint|Conservatory/, windowed = /Palace$|Hall$|House|Court|Hotel|Faraday|Station|Armouries|Headquarters|^3 Queen/;
    // unnamed ones are bits of old stone, apart from the taller blocks in the City and at Canary Wharf, which are modern offices
    const office = (name, parts) => !name && parts.some(p => p[2] > 24) && (Math.abs(parts[0][6][0][1] / 1e6 + .0942) < .0158 || parts[0][6][0][1] > -30000);
    for (const [name, parts] of L.detail) stand(parts.map(p => [...p.slice(0, 6), p[6].map(metresOf)]), 1, glassy.test(name) || office(name, parts) ? KINDS.g : windowed.test(name) && !/Westminster|Stephen/.test(name) ? KINDS.s : BARE);
    L.plain.forEach(([tall, rings], i) => stand([[0, tall, tall, 0, 0, 0, rings.map(metresOf)]], 0, kindOf(F.plain[i])));
    for (const [i, [tall, , , o]] of window.LM_BLD.b.entries()) {
      const key = o[0] + ',' + o[1], solid = firm.has(key) ? 1 : 0; if (hide.has(key)) continue;
      const ring = []; for (let i = 0; i < o.length; i += 2) ring.push(new T.Vector2((o[i + 1] / 1e5 - LNG) * KX, ((o[i] + 5150000) / 1e5 - LAT) * KY));
      if (ring.length < 3) continue;
      const kind = code(small(ring) ? BARE : kindOf(F.b[i]), some(o[0], o[1])), out = T.ShapeUtils.area(ring) < 0 ? -1 : 1;
      const lo = height(ring[0].x, -ring[0].y), put = (c, ...q) => { for (const [a, y] of q) { pos.push(a.x, y, -a.y); base.push(lo); shade.push(c); full.push(solid); } };
      for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], s = .74 + .14 * Math.abs(a.x - c.x) / (Math.hypot(a.x - c.x, a.y - c.y) || 1); put(s, [a, 0], [c, 0], [c, tall], [a, 0], [c, tall], [a, tall]);
        const long = Math.hypot(a.x - c.x, a.y - c.y), lit = sunOn((c.y - a.y) * out / (long || 1), (a.x - c.x) * out / (long || 1)); for (const u of [0, 1, 1, 0, 1, 0]) { wall.push(u * long * 10, Math.max(1, long * 10), tall * 10, kind); sun.push(lit); }
        edge.push(a.x, tall, -a.y, c.x, tall, -c.y); foot.push(lo, lo); if (i % 2 === 0) { edge.push(a.x, 0, -a.y, a.x, tall, -a.y); foot.push(lo, lo); } }
      for (const f of T.ShapeUtils.triangulateShape(ring, [])) { put(1, ...f.map(i => [ring[i], tall])); for (let k = 0; k < 3; k++) { wall.push(0, 0, 0, code(ROOF, 0)); sun.push(.97); } }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('base', new T.Float32BufferAttribute(base, 1)); const bytes = list => new T.BufferAttribute(Uint8Array.from(list, v => Math.round(v * 255)), 1, true); g.setAttribute('shade', bytes(shade)); g.setAttribute('full', bytes(full)); g.setAttribute('sun', bytes(sun.map(v => Math.min(1, v)))); g.setAttribute('wall', new T.BufferAttribute(Uint16Array.from(wall, v => Math.min(65535, Math.round(v))), 4));
    const first = new T.Mesh(g, WIDE.first), then = new T.Mesh(g, WIDE.then);
    first.renderOrder = 3; then.renderOrder = 4; first.frustumCulled = then.frustumCulled = false;
    buildings = new T.Group(); // a fine outline round each roof and down its corners keeps the buildings crisp
    const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(edge, 3)); e.setAttribute('base', new T.Float32BufferAttribute(foot, 1));
    const outline = new T.LineSegments(e, WIDE.outline);
    outline.renderOrder = 4.5; outline.frustumCulled = false; buildings.add(first, then, outline); scene.add(buildings); dirty = true;
  }
  const pressed = (box, v) => $$(box + ' button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  const credit = () => { $('.osm').innerHTML = '© OpenStreetMap contributors' + (ground === 'air' || (bldOn && look3d === 'real') ? '<br>Photograph: Esri, Vantor' : ''); };
  // v: 'real', 'glass' or 'off'
  function showBuildings(v) { bldOn = v !== 'off'; if (bldOn) look3d = v; LOOK.uReal.value = look3d === 'real' ? 1 : 0; U.uB.value = tallest(); pressed('#look', v); credit(); more = dirty = true; }
  $('#look').addEventListener('click', e => {
    const v = e.target.dataset.v; if (!v) return;
    showBuildings(v);
    if (bldOn) build();
    if (bldOn && camera.position.distanceTo(controls.target) > 9000) fly(place([0, 0, -600], 4200 * wide(), 1.12, .3));
  });
  $('#ground').addEventListener('click', e => e.target.dataset.v && setGround(e.target.dataset.v));

  // ---------- depth ----------
  const stretch = x => { const was = U.uX.value; U.uX.value = world.scale.y = x; U.uB.value = tallest(); controls.target.y *= x / was; camera.position.y += controls.target.y * (1 - was / x);
    $$('#seg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.x === x)); if (!tour || tour.paused) controls.update(); dirty = true; };
  $('#seg').addEventListener('click', e => { if (e.target.dataset.x) { flight = easing = null; stretch(+e.target.dataset.x); } });

  // ---------- fly round: one slow turn about each of the six places on the monorail posters ----------
  // a, b: half the length and breadth of what should stay in the picture, metres. axis: the bearing of its length. top: its height.
  // from: the side the camera starts on, which is where the poster's artist stood.
  const SITES = [
    ['Buckingham Palace', 'palace', 51.50115, -0.14180, 95, 75, 150, 26, 55], ['Westminster', 'westminster', 51.49975, -0.12460, 145, 70, 10, 96, 60],
    ['The Barbican', 'barbican', 51.51965, -0.09450, 190, 120, 70, 123, 170], ['Tower Bridge', 'bridge', 51.50545, -0.07540, 140, 40, 20, 65, 140],
    ["St Paul's", 'stpauls', 51.51377, -0.09848, 95, 60, 85, 111, 215], ["St Pancras and King's Cross", 'kingscross', 51.53060, -0.12430, 170, 130, 90, 82, 165],
  ].map(([name, id, lat, lng, a, b, axis, top, from]) => { const x = (lng - LNG) * KX, z = -(lat - LAT) * KY; return { name, id, x, z, ground: height(x, z), a, b, axis, top, from }; });
  const TILT = 1.08, LAP = 48, RAD = Math.PI / 180, smooth = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  // Where the camera is on the way round: it stands further back when a long building is side-on, and on a narrow screen.
  function lap(s, heading) {
    const turn = (heading - s.axis) * RAD, side = Math.hypot(s.a * Math.sin(turn), s.b * Math.cos(turn)), deep = Math.hypot(s.a * Math.cos(turn), s.b * Math.sin(turn));
    const up = Math.tan(camera.fov * RAD / 2), tall = (s.top * Math.sin(TILT) + 2 * deep * Math.cos(TILT)) / 2;
    return { x: s.x, z: s.z, y: s.ground + s.top * .38, dist: Math.max(300, side * 1.12 / (up * camera.aspect) + deep * .5, tall / (up * .62) + deep * .5), tilt: TILT, heading };
  }
  const whereNow = () => { const o = p0.subVectors(camera.position, controls.target), dist = o.length();
    return { x: controls.target.x, y: controls.target.y, z: controls.target.z, dist, tilt: Math.acos(o.y / dist), heading: Math.atan2(o.x, -o.z) / RAD, x1: U.uX.value }; };
  function look(v) {
    controls.target.set(v.x, v.y, v.z); const s = Math.sin(v.tilt) * v.dist, a = v.heading * RAD;
    camera.position.set(v.x + s * Math.sin(a), v.y + v.dist * Math.cos(v.tilt), v.z - s * Math.cos(a)); camera.lookAt(controls.target); dirty = true;
  }
  let easing = null;                     // after a fly round, the depths go back to the stretch they had
  function relax(dt) { easing.t = Math.min(1, easing.t + dt / 1.4); stretch(easing.t === 1 ? easing.to : easing.from * (easing.to / easing.from) ** smooth(easing.t)); if (easing?.t === 1) easing = null; }
  async function flyRound(id) {
    const site = SITES.find(s => s.id === id), was = tour ? tour.was : easing ? easing.to : U.uX.value; if (ride) stop();
    api.follow(false); pickTrain(null); api.mark(null); open(null); flight = easing = null;
    const mine = tour = { site, was, start: site.from, turned: 0, speed: 0, way: 0, held: 0, from: null, paused: true, done: false, ready: false };
    row.hidden = true; $('#ride').hidden = false; $('#ride').style.setProperty('--c', '#b0362a'); $('#r-text').textContent = site.name; tourLabel();
    if (!bldOn) showBuildings(look3d);
    await Promise.race([build(), new Promise(ok => setTimeout(ok, 8000))]);
    if (tour !== mine) return;
    tour.ready = true;
    if (calm) { stretch(1); look(lap(site, tour.start)); return tourLabel(); }
    pauseTour(false);
  }
  function tourLabel() { const b = $('#r-pause'); b.textContent = !tour.ready ? 'Wait' : calm ? 'Next' : tour.done ? 'Again' : tour.paused ? 'Go on' : 'Pause'; b.disabled = !tour.ready; }
  function pauseTour(p) {
    if (!tour || !tour.ready || calm || tour.paused === p) return;
    tour.paused = p; tour.speed = tour.way = tour.held = 0; flight = null;
    if (!p) { if (tour.done) { tour.done = false; tour.turned = 0; } open(null); api.follow(false); pickTrain(null); tour.from = whereNow(); }
    tourLabel();
  }
  function tourButton() {
    if (calm) { tour.turned = (tour.turned + 45) % 360; look(lap(tour.site, tour.start + tour.turned)); return; }    // eight still views for those who ask for less motion
    pauseTour(!tour.paused);
  }
  function endTour(now) { const { was } = tour; tour = null; if (U.uX.value === was) return; if (now || calm) stretch(was); else easing = { from: U.uX.value, to: was, t: 0 }; dirty = true; }
  addEventListener('keydown', e => { if (e.key === 'Escape') pauseTour(true); });
  function turn(dt) {
    const q = tour, to = lap(q.site, q.start + q.turned);
    if (q.way < 1) {                     // the way in, from wherever you were looking; true depth by the time it arrives
      q.way = Math.min(1, q.way + dt / 4.5); const e = smooth(q.way), a = q.from, near = Math.abs(Math.log(a.dist / to.dist)) < .7;
      const hop = near ? Math.min(3, Math.hypot(a.x - to.x, a.z - to.z) / to.dist * .35) : 0, dist = a.dist * (to.dist / a.dist) ** e;
      const k = near ? e : (a.dist - dist) / (a.dist - to.dist), x = a.x1 ** (1 - e); if (U.uX.value !== x) stretch(x);
      look({ x: mix(a.x, to.x, k), y: mix(a.y, to.y, k), z: mix(a.z, to.z, k), dist: dist * (1 + hop * Math.sin(Math.PI * e)), tilt: mix(a.tilt, to.tilt, e), heading: a.heading + (((to.heading - a.heading + 540) % 360 + 360) % 360 - 180) * e });
      return;
    }
    // gather speed gently, hold for the streets for five seconds at most, and slow to a stop as the circle closes
    if (more && q.turned === 0 && q.held < 5) { q.held += dt; dirty = true; return; }
    const left = 360 - q.turned; q.speed += (360 / LAP - q.speed) * Math.min(1, dt * 1.2);
    q.turned = Math.min(360, q.turned + Math.min(q.speed, Math.max(.8, left / 1.8)) * dt);
    look(lap(q.site, q.start + q.turned));
    if (q.turned >= 360) { q.done = q.paused = true; q.speed = 0; tourLabel(); }
  }
  $('#sites').innerHTML = SITES.map(s => `<li><button data-site="${s.id}"><img src="gallery/${s.id}-plate-480.webp" width="480" height="640" alt="" loading="lazy">${s.name}</button></li>`).join('');
  $('#sites').addEventListener('click', e => { const b = e.target.closest('button'); if (b) flyRound(b.dataset.site); });

  let following = false; const seat = new T.Vector3();
  api = {
    // a fresh report: glide each train from where it was drawn to where it is now thought to be
    moved(now) { for (const t of trains.values()) { const o = t.was && TR.at.get(t.key); if (!o) continue; const w = R.where(t, now); spotAt(w.t, w.i, here);
      const off = { x: o.x - here.x, y: o.y - here.y, z: o.z - here.z }; if (Math.hypot(off.x, off.z) < 2500) { t.off = off; t.since = now; } } dirty = true; },
    follow(on) { following = on; flight = null; const p = on && TR.at.get(picked); if (p) { seat.set(p.x, p.y * U.uX.value, p.z); fly({ t: seat.clone(), p: seat.clone().add(p0.subVectors(camera.position, controls.target).setLength(Math.min(2600 * wide(), camera.position.distanceTo(controls.target)))) }, 1200); } },
    mark(s) { marked = s; dirty = true; }, go: goTo,
    line(i) {
      const f = k => i < 0 || k === i ? 1 : 0;
      for (let k = 0; k < 11; k++) U.uOn.value[k] = f(k);
      stations.forEach((s, k) => stnOn.setX(k, i < 0 || s.calls.some(c => c.line === i) ? 1 : 0)); platforms.forEach((p, k) => platOn.setX(k, f(p.line)));
      stnOn.needsUpdate = platOn.needsUpdate = dirty = true;
      if (i < 0) return;
      const b = new T.Box3(); for (const t of D.tracks) if (t.l === i) for (let k = 0; k < t.len; k++) b.expandByPoint(p0.fromArray(t.xyz, k * 3));
      const c = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3()), fit = Math.max(r.x / camera.aspect, r.z * .9, 2500) * (w < 700 ? 1.8 : 1.5);
      fly(place([c.x, 0, c.z + fit * .08], fit, .75, 0));
    },
    ride(i) {
      if (tour) endTour(true); flight = null; if (U.uX.value > 5) stretch(5);
      ride = { t: D.tracks.find(t => t.l === i && !t.b && !t.w), s: 0, fresh: true, paused: false };
      controls.enabled = false; row.hidden = true; $('#ride').hidden = false; $('#ride').style.setProperty('--c', D.lines[i][2]); $('#r-pause').textContent = 'Pause';
    },
  };

  // ---------- frames ----------
  let lastCalm = 0, last = 0, lastNames = 0, lastLay = 0, more = true, slow = .016, late = 0;
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
    const still = !dirty && !flight && !ride && (!tour || tour.paused);
    if (still && now - last < 32) return;      // half rate while nobody is touching it
    if (still && calm && now - lastCalm < 1000 && Math.abs(room() - lift) < .5) { last = now; controls.update(); return; }
    last = lastCalm = now;
    if (flight) { const k = Math.min(1, (now - flight.at) / flight.ms), e = k * k * (3 - 2 * k); camera.position.lerpVectors(flight.p, flight.v.p, e); controls.target.lerpVectors(flight.t, flight.v.t, e); if (k === 1) flight = null; dirty = true; }
    if (following && !flight && !ride && !tour) { const p = TR.at.get(picked); if (p) { p0.set(p.x, p.y * U.uX.value, p.z).sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 5)); controls.target.add(p0); camera.position.add(p0); dirty = true; } }
    if (easing) relax(dt);
    if (ride) step(dt); else if (tour && !tour.paused) turn(dt); else controls.update();
    const d = Math.max(60, camera.position.distanceTo(controls.target));
    const want = room(); if (Math.abs(want - lift) > .5) { lift = calm ? want : lift + (want - lift) * (1 - Math.exp(-dt * 9)); dirty = true; }
    camera.setViewOffset(w, h, 0, lift, w, h);
    camera.near = Math.max(2, d / 60); camera.far = d * 12 + 60000; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / h; U.uFog.value = d * 1.5 + 3000; run(Date.now());
    if (dirty || more) { if (now - lastLay > 120) { more = lay(); lastLay = now; } }
    if (buildings) { buildings.visible = bldOn && d < 12000; ghost.visible = buildings.visible && look3d === 'real'; }
    const near = bldOn && d < 12000; if (near && !flight) { if (rest.update(camera, U.uX.value, !!(ride || tour && !tour.paused || following))) dirty = true; } else if (!near) rest.hide();
    if (ghost.visible) {                 // the photograph follows a point a little nearer than the middle of the view
      const c = camera.position, t = controls.target, k = Math.min(.3, 250 / d);
      if (photo.update(t.x + (c.x - t.x) * k, t.z + (c.z - t.z) * k, d, U.uPx.value / U.uS.value, dt)) dirty = true;
    }
    if (!buildings && !bldAsked && bldOn && d < 12000 && !flight && !tour && !busy) build();
    // a phone that cannot keep up at full sharpness gets a little less of it. Before drawing, because changing the size wipes the picture
    if (dirty && dt < .1) {
      slow = slow * .95 + dt * .05;
      if (slow > .03 && ++late > 40) {
        late = 0; slow = .016;
        if (sharp > 1.5) { sharp = Math.max(1.5, sharp - .5); U.uS.value = sharp; renderer.setPixelRatio(sharp); renderer.setSize(w, h); }
        else rest.ease();                // and after that, small buildings are drawn less far off
      }
    }
    renderer.render(scene, camera);
    if (dirty && now - lastNames > 60) { names(); lastNames = now; dirty = false; }
  }
  stretch(12); showBuildings('real');
  const start = place([0, 0, -1200], 13500 * wide(), .92, .35), afar = place([-6000, 0, -4000], 62000 * wide(), .7, 0);
  if (calm || flatAsked) jump(start); else { jump(afar); fly(start, 3800); }
  $('#wait').remove();
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => renderer.setAnimationLoop(document.hidden ? null : frame));
  window.LM_TEST = { photo, rest, camera, showBuildings, setGround, tiles, trains, TR, chooseTrain, refresh, R, screen, frame, renderer, U, stop: () => renderer.setAnimationLoop(null), jump: (...a) => { flight = null; jump(place(...a)); }, card: n => { const s = stations.find(q => q.name === n); card(s); goTo(s); if (flight) { jump(flight.v); flight = null; } }, names, stretch, api, get ride() { return ride; }, get tour() { return tour; }, flyRound };
}
