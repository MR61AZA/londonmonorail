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
  // full sharpness, unless the phone cannot keep up (see frame)
  let sharp = Math.min(devicePixelRatio, 3); renderer.setPixelRatio(sharp); renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setClearColor(PAPER); box.append(renderer.domElement);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 1, 10, 200000);
  const world = new T.Group(); scene.add(world);          // everything drawn at true height, stretched by world.scale.y
  const U = { uX: { value: 12 }, uPx: { value: 1 }, uTime: { value: 0 }, uFog: { value: 1 }, uOn: { value: new Float32Array(11).fill(1) },
    uPaper: { value: new T.Color(PAPER) }, uCol: { value: D.lines.map(l => new T.Color(l[2])) }, uTrains: { value: calm ? 0 : 1 }, uS: { value: sharp }, uB: { value: 3 } };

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
    const img = new Image(); img.crossOrigin = 'anonymous'; const from = server;
    img.onload = () => {
      busy--; good++;
      const tex = new T.Texture(img); tex.anisotropy = 4; tex.needsUpdate = true;
      const n = t.z < 13 ? 12 : t.z < 15 ? 6 : 3, pos = [], uv = [], idx = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = t.x0 + (t.x1 - t.x0) * i / n, z = t.z0 + (t.z1 - t.z0) * j / n; pos.push(x, height(x, z), z); uv.push(i / n, 1 - j / n); }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      t.mesh = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uT: { value: tex }, uPaper: U.uPaper, uFog: U.uFog },
        vertexShader: 'varying vec2 vU; varying float vD; void main() { vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vD = length(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D uT; uniform vec3 uPaper; uniform float uFog; varying vec2 vU; varying float vD;
          void main() { vec3 c = texture2D(uT, vU).rgb; c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .55) * mix(vec3(1.), uPaper, .75);
            float k = mix(.86, .46, smoothstep(7000., 45000., vD)) * (1. - .85 * smoothstep(uFog, uFog * 3.2, vD));
            gl_FragColor = vec4(mix(uPaper, c, k), 1.); }` }));
      t.mesh.renderOrder = t.z - 26; t.mesh.visible = false; streets.add(t.mesh); t.state = 2; dirty = true;
    };
    img.onerror = () => { busy--; bad++; t.state = 3; if (!good && bad > 3 && from === server && server < SERVERS.length - 1) { server++; bad = 0; for (const q of tiles.values()) if (q.state === 3) q.state = 0; } dirty = true; };
    img.src = SERVERS[server](t.z, t.x, t.y);
  }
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
    if (kept.length > 260) for (const t of kept.filter(t => !t.mesh.visible && t.z > 10).sort((a, b) => a.used - b.used).slice(0, kept.length - 220)) { t.mesh.material.uniforms.uT.value.dispose(); t.mesh.material.dispose(); t.mesh.geometry.dispose(); streets.remove(t.mesh); tiles.delete(t.key); }
    return busy > 0 || want.some(([, t]) => !t.state);
  }

  // ---------- stations: a roundel at the street, a stem down to each platform ----------
  const sprite = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.scale(128 / 96, 128 / 96); draw(g); const t = new T.CanvasTexture(c); return t; };
  const points = (list, tex, near, far, order) => {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap(p => [p.x, p.y, p.z]), 3));
    const on = new T.Float32BufferAttribute(list.map(() => 1), 1); g.setAttribute('on', on);
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uX: U.uX, uT: { value: tex }, uS: U.uS, uR: { value: new T.Vector2(near, far) } },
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
  const platOn = points(platforms, sprite(c => { c.beginPath(); c.arc(48, 48, 34, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = INK; c.stroke(); }), 13, 2.5, 5);
  const stnOn = points(stations, sprite(c => {
    c.beginPath(); c.arc(48, 48, 30, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 14; c.strokeStyle = '#dc241f'; c.stroke(); c.fillStyle = '#0019a8'; c.fillRect(1, 40, 94, 16); }), 27, 7, 6);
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
  const marks = (window.LM_MARKS || []).map(([label, lat, lng]) => { const x = (lng - LNG) * KX, z = -(lat - LAT) * KY; return { label, x, y: height(x, z), z, mark: true }; });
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
    if (camera.position.distanceTo(controls.target) < 9000) for (const m of marks) {        // then landmarks, where there is still room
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

  // ---------- buildings: fetched once the page has settled, and drawn when you are close enough to see them ----------
  // Glassy, so the lines show through. They are stretched less than the tunnels, or the City turns to needles.
  let buildings = null, bldOn = true, bldAsked = false;
  async function build() {
    bldAsked = true;
    if (!window.LM_BLD) await new Promise(ok => document.head.append(Object.assign(document.createElement('script'), { src: 'data/buildings.js', onload: ok, onerror: ok })));
    if (!window.LM_BLD) return;
    const pos = [], base = [], shade = [], edge = [], foot = [];
    for (const [tall, , , o] of window.LM_BLD.b) {
      const ring = []; for (let i = 0; i < o.length; i += 2) ring.push(new T.Vector2((o[i + 1] / 1e5 - LNG) * KX, ((o[i] + 5150000) / 1e5 - LAT) * KY));
      if (ring.length < 3) continue;
      const lo = height(ring[0].x, -ring[0].y), put = (c, ...q) => { for (const [a, y] of q) { pos.push(a.x, y, -a.y); base.push(lo); shade.push(c); } };
      for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], s = .74 + .14 * Math.abs(a.x - c.x) / (Math.hypot(a.x - c.x, a.y - c.y) || 1); put(s, [a, 0], [c, 0], [c, tall], [a, 0], [c, tall], [a, tall]);
        edge.push(a.x, tall, -a.y, c.x, tall, -c.y); foot.push(lo, lo); if (i % 2 === 0) { edge.push(a.x, 0, -a.y, a.x, tall, -a.y); foot.push(lo, lo); } }
      for (const f of T.ShapeUtils.triangulateShape(ring, [])) put(1, ...f.map(i => [ring[i], tall]));
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('base', new T.Float32BufferAttribute(base, 1)); g.setAttribute('shade', new T.Float32BufferAttribute(shade, 1));
    const make = extra => new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: { ...U, uSee: { value: .46 } },
      vertexShader: 'attribute float base, shade; uniform float uX, uB; varying float vS, vD, vH; void main() { vec3 p = vec3(position.x, base * uX + position.y * uB, position.z); vS = shade; vH = position.y; vD = length(cameraPosition - p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
      fragmentShader: `uniform float uSee; varying float vS, vD, vH; void main() { vec3 c = vec3(.97, .94, .87) * vS; gl_FragColor = vec4(c, uSee * (1. - smoothstep(7000., 11000., vD))); }`, ...extra });
    const first = new T.Mesh(g, make({ colorWrite: false })), then = new T.Mesh(g, make({ depthWrite: false, depthFunc: T.EqualDepth }));
    first.renderOrder = 3; then.renderOrder = 4; first.frustumCulled = then.frustumCulled = false;
    buildings = new T.Group(); // a fine outline round each roof and down its corners keeps the buildings crisp
    const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(edge, 3)); e.setAttribute('base', new T.Float32BufferAttribute(foot, 1));
    const outline = new T.LineSegments(e, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U,
      vertexShader: 'attribute float base; uniform float uX, uB; varying float vD; void main() { vec3 p = vec3(position.x, base * uX + position.y * uB, position.z); vD = length(cameraPosition - p); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_Position.z -= .0004 * gl_Position.w; }',
      fragmentShader: 'varying float vD; void main() { gl_FragColor = vec4(.33, .29, .22, .5 * (1. - smoothstep(1400., 4500., vD))); }' }));
    outline.renderOrder = 4.5; outline.frustumCulled = false; buildings.add(first, then, outline); scene.add(buildings); dirty = true;
  }
  $('#b-bld').addEventListener('click', e => {
    bldOn = !bldOn; e.currentTarget.setAttribute('aria-pressed', bldOn); dirty = true;
    if (bldOn && !bldAsked) build();
    if (bldOn && camera.position.distanceTo(controls.target) > 9000) fly(place([0, 0, -600], 4200 * wide(), 1.12, .3));
  });

  // ---------- depth ----------
  const stretch = x => { const was = U.uX.value; U.uX.value = world.scale.y = x; U.uB.value = Math.min(x, 3); controls.target.y *= x / was; camera.position.y += controls.target.y * (1 - was / x);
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
  let last = 0, lastNames = 0, lastLay = 0, more = true, slow = .016, late = 0;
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
    if (dirty || more) { if (now - lastLay > 120) { more = lay(); lastLay = now; } }
    if (buildings) buildings.visible = bldOn && d < 12000;
    else if (!bldAsked && bldOn && d < 12000 && !flight && !busy) build();
    renderer.render(scene, camera);
    // a phone that cannot keep up at full sharpness gets a little less of it
    if (dirty && dt < .1) { slow = slow * .95 + dt * .05; if (slow > .03 && sharp > 1.5 && ++late > 40) { late = 0; slow = .016; sharp = Math.max(1.5, sharp - .5); U.uS.value = sharp; renderer.setPixelRatio(sharp); renderer.setSize(w, h); } }
    if (dirty && now - lastNames > 60) { names(); lastNames = now; dirty = false; }
  }
  stretch(12);
  const start = place([0, 0, -1200], 13500 * wide(), .92, .35), afar = place([-6000, 0, -4000], 62000 * wide(), .7, 0);
  if (calm || flatAsked) jump(start); else { jump(afar); fly(start, 3800); }
  $('#wait').remove();
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => renderer.setAnimationLoop(document.hidden ? null : frame));
  window.LM_TEST = { tiles, frame, renderer, U, stop: () => renderer.setAnimationLoop(null), jump: (...a) => { flight = null; jump(place(...a)); }, card: n => { const s = stations.find(q => q.name === n); card(s); goTo(s); if (flight) { jump(flight.v); flight = null; } }, names, stretch, api, get ride() { return ride; } };
}
