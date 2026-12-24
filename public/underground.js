// The real London Underground in 3D, for /underground. Data from tools/tube3d.py.
// One unit is one metre: x east, y up, z south. Without WebGL the same network is drawn on a flat map.
const D = window.LM_TUBE, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const PAPER = '#efe9dc', INK = '#1f2427';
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
row.addEventListener('click', e => { const id = e.target.getAttribute('aria-controls'); if (id) open($('#' + id).hidden ? id : null); });
$('.dock').addEventListener('click', e => { if (e.target.classList.contains('close')) { open(null); api?.mark(null); } });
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
  chosen = i;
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
  open('card'); api.mark(s);
}

// ---------- which map ----------
const flatAsked = new URLSearchParams(location.search).has('flat');
const gl = flatAsked ? null : document.createElement('canvas').getContext('webgl2');
(gl ? solid() : flat()).catch(e => { console.error(e); if (gl) { $('#view').replaceChildren(); flat(); } });

async function flat() {
  await new Promise((ok, no) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' }));
    document.head.append(Object.assign(document.createElement('script'), { src: 'vendor/leaflet/leaflet.js', onload: ok, onerror: no }));
  });
  $('#wait').remove(); $('#flat').hidden = false; $('#labels').hidden = true;
  $$('[data-3d]').forEach(b => b.remove());
  $('#sub').textContent = 'Flat map. The 3D view needs WebGL.';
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
  api = { mark() {}, go(s) { map.setView([s.lat, s.lng], 15); }, line(i) {
    drawn.forEach(([l, p]) => p.setStyle({ opacity: i < 0 || l === i ? 1 : .12 }));
    pins.forEach((p, k) => p.setOpacity(i < 0 || stations[k].calls.some(c => c.line === i) ? 1 : .15));
    if (i >= 0) map.fitBounds(L.featureGroup(drawn.filter(d => d[0] === i).map(d => d[1])).getBounds().pad(.1));
  } };
}

async function solid() {
  const T = await import('three'), { MapControls } = await import('./vendor/three/MapControls.js');
  T.ColorManagement.enabled = false;     // colours go to the screen exactly as written
  const box = $('#view'), renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setClearColor(PAPER); box.append(renderer.domElement);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 1, 10, 200000);
  const world = new T.Group(); scene.add(world);          // everything drawn at true height, stretched by world.scale.y
  const U = { uX: { value: 12 }, uPx: { value: 1 }, uTime: { value: 0 }, uFog: { value: 1 }, uOn: { value: new Float32Array(11).fill(1) },
    uPaper: { value: new T.Color(PAPER) }, uCol: { value: D.lines.map(l => new T.Color(l[2])) }, uTrains: { value: calm ? 0 : 1 } };

  // ---------- the lines: a tube round every track, never thinner than a few pixels ----------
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
          extra.set([t.n[i] / 4, t.l, (t.w ? t.len - i : i) * D.step + t.l * 700 + t.b * 1300, t.w], v * 4);
          if (i < t.len - 1) { const c = v - k + (k + 1) % SIDES; idx.push(v, v + SIDES, c, c, v + SIDES, c + SIDES); }
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('side', new T.BufferAttribute(side, 3)); g.setAttribute('extra', new T.BufferAttribute(extra, 4)); g.setIndex(idx);
    const mesh = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, side: T.DoubleSide,
      vertexShader: `attribute vec3 side; attribute vec4 extra; uniform float uX, uPx, uTime; uniform float uOn[11]; uniform vec3 uCol[11];
        varying vec3 vC; varying vec3 vN; varying float vS, vD, vOn, vW;
        void main() { int l = int(extra.y + .5); vec3 c = vec3(position.x, position.y * uX, position.z);
          float d = length(cameraPosition - c), on = uOn[l], r = max(2.6, d * uPx * mix(1.1, 2.5, on)) * (1. - .08 * extra.w);
          vec3 s = vec3(side.x, 0., side.y); c += s * extra.x * r * 2.;
          vN = s * cos(side.z) + vec3(0., sin(side.z), 0.);
          vC = uCol[l]; vS = extra.z - uTime * 130.; vD = d; vOn = on; vW = extra.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(c + vN * r, 1.); }`,
      fragmentShader: `uniform vec3 uPaper; uniform float uFog, uTrains; varying vec3 vC; varying vec3 vN; varying float vS, vD, vOn, vW;
        void main() { vec3 n = normalize(vN); vec3 c = vC * (.80 + .2 * n.y) + .05 * max(n.y, 0.);
          float m = mod(vS, 2600.), len = clamp(vD * .012, 130., 420.);
          if (uTrains > .5 && m < len && vOn > .5 && (vW < .5 || vD < 3500.)) c = mix(c, vec3(1.), .85);
          c = mix(uPaper, c, mix(.16, 1., vOn));
          c = mix(c, uPaper, .72 * smoothstep(uFog, uFog * 3.2, vD));
          gl_FragColor = vec4(c, 1.); }` }));
    mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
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
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#8d8571', transparent: true, opacity: .2, depthWrite: false })); m.renderOrder = 0; world.add(m);
    const lay = (list, color, opacity, order) => {
      const pos = [], idx = [];
      for (const rings of list) {
        const v = rings.map(r => r.map(([x, y]) => new T.Vector2(x, y))), base = pos.length / 3, all = v.flat();
        const low = order ? Math.min(...all.map(q => height(q.x, -q.y))) : 0;
        for (const f of T.ShapeUtils.triangulateShape(v[0], v.slice(1))) idx.push(...f.map(i => i + base));
        for (const q of all) pos.push(q.x, rings[0].length < 120 && order ? low : height(q.x, -q.y), -q.y);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity, side: T.DoubleSide, depthWrite: false })); m.renderOrder = order; world.add(m);
    };
    lay(D.parks, '#b9c79c', .42, 0); lay(D.water, '#8fb9cf', .6, 1);
  }

  // ---------- stations: a roundel at the street, a stem down to each platform ----------
  const sprite = draw => { const c = document.createElement('canvas'); c.width = c.height = 96; draw(c.getContext('2d')); const t = new T.CanvasTexture(c); return t; };
  const points = (list, tex, near, far, order) => {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap(p => [p.x, p.y, p.z]), 3));
    const on = new T.Float32BufferAttribute(list.map(() => 1), 1); g.setAttribute('on', on);
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uX: U.uX, uT: { value: tex }, uS: { value: renderer.getPixelRatio() }, uR: { value: new T.Vector2(near, far) } },
      vertexShader: `attribute float on; uniform float uX, uS; uniform vec2 uR; varying float vA;
        void main() { vec3 c = vec3(position.x, position.y * uX, position.z); float d = length(cameraPosition - c);
          gl_PointSize = uS * mix(uR.x, uR.y, smoothstep(2500., 42000., d)) * mix(.55, 1., on); vA = on < .5 ? .25 : 1.;
          gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.); }`,
      fragmentShader: `uniform sampler2D uT; varying float vA; void main() { vec4 c = texture2D(uT, gl_PointCoord); if (c.a < .02) discard; gl_FragColor = vec4(c.rgb, c.a * vA); }` }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(m); return on;
  };
  // two discs where a pair of platforms lies well apart, one between them where it does not
  const platforms = stations.flatMap(s => s.calls.flatMap(k => { const [a, b] = k.at, far = Math.hypot(a.x - b.x, a.z - b.z) > 45 || Math.abs(a.y - b.y) > 2;
    return (far ? [a, b] : [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }]).map(p => ({ ...p, line: k.line, s })); }));
  const platOn = points(platforms, sprite(c => { c.beginPath(); c.arc(48, 48, 34, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = INK; c.stroke(); }), 13, 2.5, 4);
  const stnOn = points(stations, sprite(c => {
    c.beginPath(); c.arc(48, 48, 30, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = '#dc241f'; c.stroke(); c.fillStyle = '#0019a8'; c.fillRect(1, 40, 94, 16); }), 27, 7, 5);
  { const p = []; for (const k of platforms) p.push(k.s.x, k.s.y, k.s.z, k.x, k.y, k.z);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: INK, transparent: true, opacity: .5 })); m.renderOrder = 3; world.add(m); }

  // ---------- moving about ----------
  const controls = new MapControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: !calm, dampingFactor: .09, minDistance: 250, maxDistance: 95000, maxPolarAngle: 1.75, zoomToCursor: true, rotateSpeed: .7 });
  let w = 1, h = 1, dirty = true, flight = null, ride = null, marked = null;
  controls.addEventListener('change', () => dirty = true);
  controls.addEventListener('start', () => { flight = null; if (ride) stop(); });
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
  const pool = [], holder = $('#labels'), v3 = new T.Vector3();
  const rank = stations.map((s, i) => i).sort((a, b) => stations[b].calls.length - stations[a].calls.length || stations[a].name.length - stations[b].name.length);
  const screen = p => { v3.set(p.x, p.y * U.uX.value, p.z).project(camera); return v3.z > 1 || v3.z < -1 ? null : [(v3.x + 1) / 2 * w, (1 - v3.y) / 2 * h]; };
  function names() {
    const taken = [[0, 0, w, 58], [0, h - 70, Math.min(w, 490), h]], out = [], most = w < 700 ? 22 : 60;
    const order = marked ? [stations.indexOf(marked), ...rank] : rank;
    for (const i of order) {
      if (out.length >= most) break;
      const s = stations[i]; if (stnOn.getX(i) < .5 && s !== marked) continue;
      const q = screen(s); if (!q || q[0] < 0 || q[0] > w || q[1] < 0 || q[1] > h) continue;
      s.w ??= s.label.length * 7.4 + 4;
      const b = [q[0] + 13, q[1] - 9, q[0] + 13 + s.w, q[1] + 9]; if (b[2] > w - 4) { b[0] = q[0] - 13 - s.w; b[2] = q[0] - 13; }
      if (taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
      taken.push([b[0] - 6, b[1] - 3, b[2] + 6, b[3] + 3]); out.push([s, b]);
    }
    out.forEach(([s, b], k) => {
      const el = pool[k] ??= holder.appendChild(document.createElement('span'));
      if (el.textContent !== s.label) el.textContent = s.label;
      el.style.transform = `translate(${b[0].toFixed(1)}px,${(b[1] + 2).toFixed(1)}px)`; el.hidden = false;
    });
    for (let k = out.length; k < pool.length; k++) pool[k].hidden = true;
  }

  // ---------- a tap on a station ----------
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => down = e.isPrimary ? [e.clientX, e.clientY, e.timeStamp] : null);
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8 || e.timeStamp - down[2] > 600) return;
    let best = null, near = 30;
    const test = (p, s, less) => { const q = screen(p); if (!q) return; const d = Math.hypot(q[0] - e.clientX, q[1] - e.clientY) + less; if (d < near) { near = d; best = s; } };
    stations.forEach((s, i) => test(s, s, stnOn.getX(i) < .5 ? 12 : 0)); platforms.forEach(k => test(k, k.s, 4));
    if (best) { card(best); goTo(best); }
  });

  // ---------- riding a line ----------
  const at = (t, s, out) => { const f = Math.min(t.len - 1.001, Math.max(0, s / D.step)), i = Math.floor(f), a = f - i, p = t.xyz;
    return out.set(p[i * 3] * (1 - a) + p[i * 3 + 3] * a, (p[i * 3 + 1] * (1 - a) + p[i * 3 + 4] * a) * U.uX.value, p[i * 3 + 2] * (1 - a) + p[i * 3 + 5] * a); };
  function stop() { ride = null; $('#ride').hidden = true; row.hidden = false; controls.enabled = true; }
  $('#r-stop').addEventListener('click', stop);
  $('#r-pause').addEventListener('click', e => { ride.paused = !ride.paused; e.target.textContent = ride.paused ? 'Go on' : 'Pause'; });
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

  // ---------- buildings, fetched only when asked for ----------
  let buildings = null;
  $('#b-bld').addEventListener('click', async e => {
    const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on);
    if (on && !buildings) {
      if (!window.LM_BLD) await new Promise(ok => document.head.append(Object.assign(document.createElement('script'), { src: 'data/buildings.js', onload: ok, onerror: ok })));
      if (!window.LM_BLD) { b.setAttribute('aria-pressed', false); return; }
      const kx = 111320 * Math.cos(D.origin[0] * Math.PI / 180), pos = [], col = [], roof = new T.Color('#d8cfbb'), wall = new T.Color('#b5ab95'), dark = new T.Color('#a0967f');
      for (const [tall, , , o] of window.LM_BLD.b) {
        const ring = []; for (let i = 0; i < o.length; i += 2) ring.push(new T.Vector2((o[i + 1] / 1e5 - D.origin[1]) * kx, ((o[i] + 5150000) / 1e5 - D.origin[0]) * 111220));
        if (ring.length < 3) continue;
        const lo = height(ring[0].x, -ring[0].y), hi = lo + tall, put = (c, ...q) => { for (const [a, y] of q) { pos.push(a.x, y, -a.y); col.push(c.r, c.g, c.b); } };
        for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], s = Math.abs(a.x - c.x) > Math.abs(a.y - c.y) ? wall : dark; put(s, [a, lo], [c, lo], [c, hi], [a, lo], [c, hi], [a, hi]); }
        for (const f of T.ShapeUtils.triangulateShape(ring, [])) put(roof, ...f.map(i => [ring[i], hi]));
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      buildings = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: .5, depthWrite: false })); buildings.renderOrder = 3; world.add(buildings);
    }
    if (buildings) buildings.visible = b.getAttribute('aria-pressed') === 'true';
    dirty = true;
    if (on && U.uX.value > 5) stretch(5);              // taller than this and the City turns to needles
    if (on && camera.position.distanceTo(controls.target) > 9000) fly(place([0, 0, -600], 4200 * wide(), 1.12, .3));
  });

  // ---------- depth ----------
  const stretch = x => { const was = U.uX.value; U.uX.value = world.scale.y = x; controls.target.y *= x / was; camera.position.y += controls.target.y * (1 - was / x);
    $$('#seg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.x === x)); controls.update(); dirty = true; };
  $('#seg').addEventListener('click', e => { if (e.target.dataset.x) { flight = null; stretch(+e.target.dataset.x); } });

  api = {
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
      flight = null; if (U.uX.value > 5) stretch(5);
      ride = { t: D.tracks.find(t => t.l === i && !t.b && !t.w), s: 0, fresh: true, paused: false };
      controls.enabled = false; row.hidden = true; $('#ride').hidden = false; $('#ride').style.setProperty('--c', D.lines[i][2]); $('#r-pause').textContent = 'Pause';
    },
  };

  // ---------- frames ----------
  let last = 0, lastNames = 0;
  function frame(now) {
    const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
    if (!dirty && !flight && !ride && now - last < 32) return;      // half rate while nobody is touching it
    if (!dirty && !flight && !ride && calm && Math.abs(room() - lift) < .5) { last = now; controls.update(); return; }
    last = now;
    if (flight) { const k = Math.min(1, (now - flight.at) / flight.ms), e = k * k * (3 - 2 * k); camera.position.lerpVectors(flight.p, flight.v.p, e); controls.target.lerpVectors(flight.t, flight.v.t, e); if (k === 1) flight = null; dirty = true; }
    if (ride) step(dt); else controls.update();
    const d = Math.max(60, camera.position.distanceTo(controls.target));
    const want = room(); if (Math.abs(want - lift) > .5) { lift = calm ? want : lift + (want - lift) * (1 - Math.exp(-dt * 9)); dirty = true; }
    camera.setViewOffset(w, h, 0, lift, w, h);
    camera.near = Math.max(2, d / 60); camera.far = d * 12 + 60000; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / h; U.uFog.value = d * 1.5 + 3000; if (!calm) U.uTime.value += dt;
    renderer.render(scene, camera);
    if (dirty && now - lastNames > 60) { names(); lastNames = now; dirty = false; }
  }
  stretch(12);
  const start = place([0, 0, -1200], 13500 * wide(), .92, .35), afar = place([-6000, 0, -4000], 62000 * wide(), .7, 0);
  if (calm || flatAsked) jump(start); else { jump(afar); fly(start, 3800); }
  $('#wait').remove();
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => renderer.setAnimationLoop(document.hidden ? null : frame));
  window.LM_TEST = { frame, renderer, U, stop: () => renderer.setAnimationLoop(null), jump: (...a) => { flight = null; jump(place(...a)); }, card: n => { const s = stations.find(q => q.name === n); card(s); goTo(s); if (flight) { jump(flight.v); flight = null; } }, names, stretch, api, get ride() { return ride; } };
}
