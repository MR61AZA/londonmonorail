// The photograph from the air on the 3D Underground: laid over the roofs, and over the ground if asked for. The idea of putting
// a photograph on the roofs is from Raruto's 3D Paris (leaflet-city-mapper); the code here is our own.
//
// Three square windows on the photograph follow the camera, each 8 by 8 map tiles: a wide coarse one, a middle one and a small
// sharp one. A tile's place in its window is its number modulo 8, so when you move only the tiles that are new are fetched.
export const PHOTO = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const N = 8, SIZE = 256, REACH = [Infinity, 6500, 1900];       // how near the camera must be, in metres, before each window is filled

export function photograph(T, renderer, { LAT, LNG, KX, KY }, changed) {
  const mask = new T.DataTexture(new Uint8Array(N * N * 4), N, N); mask.needsUpdate = true;          // how much of each tile to show: one colour channel for each window
  const levels = [14, 16, 18].map((z, k) => {
    const tex = new T.DataTexture(null, N * SIZE, N * SIZE); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.minFilter = tex.magFilter = T.LinearFilter; tex.source.dataReady = false; tex.needsUpdate = true;       // room for the picture, filled in a tile at a time
    return { z, k, tex, at: new T.Vector4(0, 0, 1, 1), slot: new T.Vector2(), held: Array(N * N).fill(null), ox: NaN, oy: NaN, on: false };
  });
  const uniforms = { uMask: { value: mask }, uP0: { value: levels[0].tex }, uP1: { value: levels[1].tex }, uP2: { value: levels[2].tex },
    uAt: { value: levels.map(l => l.at) }, uSlot: { value: levels.map(l => l.slot) }, uFine: { value: new T.Vector3(1, 0, 0) } };
  const lngAt = (z, x) => x / 2 ** z * 360 - 180, latAt = (z, y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
  const queue = [], ready = [], spot = new T.Vector2(); let busy = 0, failed = 0;

  function centre(l, x, z) {             // move a window so that it is centred on a place, and ask for the tiles it lacks
    const n = 2 ** l.z, lat = (LAT - z / KY) * Math.PI / 180;
    const fx = (LNG + x / KX + 180) / 360 * n - N / 2, fy = (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n - N / 2;
    if (Math.abs(fx - l.ox) < .8 && Math.abs(fy - l.oy) < .8) return;
    l.ox = Math.round(fx); l.oy = Math.round(fy);
    const x0 = (lngAt(l.z, l.ox) - LNG) * KX, x1 = (lngAt(l.z, l.ox + N) - LNG) * KX, z0 = -(latAt(l.z, l.oy) - LAT) * KY, z1 = -(latAt(l.z, l.oy + N) - LAT) * KY;
    l.at.set(x0, z0, N / (x1 - x0), N / (z1 - z0)); l.slot.set(l.ox % N, l.oy % N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const tx = l.ox + i, ty = l.oy + j, s = (ty % N) * N + tx % N, key = tx + '/' + ty;
      if (l.held[s]?.key === key) continue;
      const t = l.held[s] = { key, l, s, tx, ty, far: Math.hypot(i - N / 2 + .5, j - N / 2 + .5), up: false };
      mask.image.data[s * 4 + l.k] = 0; queue.push(t);
    }
    mask.needsUpdate = true; queue.sort((a, b) => a.l.k - b.l.k || a.far - b.far);
  }
  const wanted = t => t.l.held[t.s] === t;
  function fetchNext() {
    while (busy < 8 && queue.length) {
      const t = queue.shift(); if (!wanted(t)) continue;
      const img = new Image(); img.crossOrigin = 'anonymous'; busy++;
      img.onload = () => { busy--; failed = 0; if (wanted(t)) ready.push([t, img]); changed(); };
      img.onerror = () => { busy--; failed++; if (wanted(t)) t.l.held[t.s] = null; changed(); };
      img.src = PHOTO(t.l.z, t.tx, t.ty);
    }
  }
  return {
    uniforms, levels,
    get busy() { return busy + queue.length + ready.length; },
    // x, z: the middle of the view. dist: how far off the camera is. pixel: how much of the ground one dot of the screen covers, for each metre away.
    update(x, z, dist, pixel, dt) {
      uniforms.uFine.value.set(pixel, 0, 0);
      if (failed > 12) return false;     // no photograph to be had: the roofs stay the plain colours they start with
      for (const l of levels) if (dist < REACH[l.k]) centre(l, x, z);
      fetchNext();
      for (let k = 0; k < 2 && ready.length; k++) {        // two a frame, so that a phone does not stutter
        const [t, img] = ready.shift(); if (!wanted(t)) continue;
        const from = new T.Texture(img); from.flipY = false; from.generateMipmaps = false; from.minFilter = T.LinearFilter; from.needsUpdate = true;
        renderer.copyTextureToTexture(from, t.l.tex, null, spot.set(t.s % N * SIZE, Math.floor(t.s / N) * SIZE)); from.dispose(); t.up = true;
      }
      let fading = false; const m = mask.image.data;
      for (const l of levels) for (const t of l.held) if (t?.up && m[t.s * 4 + l.k] < 255) { m[t.s * 4 + l.k] = Math.min(255, m[t.s * 4 + l.k] + Math.max(20, dt * 700)); fading = true; }
      if (fading) mask.needsUpdate = true;
      return fading || busy + queue.length + ready.length > 0;
    },
    // photo(place on the ground, distance from the camera, colour to start from): that colour, with as much of the photograph as there is over it
    glsl: `uniform sampler2D uMask, uP0, uP1, uP2; uniform vec4 uAt[3]; uniform vec2 uSlot[3]; uniform vec3 uFine;
      vec2 inWindow(int k, vec2 p, out float in1) { vec2 q = (p - uAt[k].xy) * uAt[k].zw, e = min(q, 8. - q); in1 = clamp(min(e.x, e.y) * 4., 0., 1.); return mod(q + uSlot[k], 8.) / 8.; }
      vec3 photo(vec2 p, float d, vec3 c) { float a; vec2 s; float dot1 = d * uFine.x;
        s = inWindow(0, p, a); c = mix(c, textureLod(uP0, s, 0.).rgb, a * texture(uMask, s).r);
        s = inWindow(1, p, a); c = mix(c, textureLod(uP1, s, 0.).rgb, a * texture(uMask, s).g * (1. - smoothstep(3., 6., dot1)));
        s = inWindow(2, p, a); c = mix(c, textureLod(uP2, s, 0.).rgb, a * texture(uMask, s).b * (1. - smoothstep(.8, 1.6, dot1)));
        return c; }`,
  };
}
