// The walls of the buildings on the 3D Underground, drawn by the graphics chip: brick, stone, plaster, glass or concrete, with a row
// of windows for each floor. What a wall is made of comes from data/facades.js. The windows are a drawing: nobody has recorded those.
export const ROOF = 0, KINDS = { b: 1, s: 2, p: 3, g: 4, c: 5 }, BARE = 6;       // BARE: stone with no windows, for churches, towers and bridges
export const code = (kind, seed) => kind * 8192 + Math.floor(seed * 8191);

// How brightly the sun lights a wall facing (east, north), for one fixed late morning.
export const sunOn = (e, n) => .66 + .34 * Math.max(0, e * .56 - n * .83) + .05 * e;

// wall: distance along the wall, its length (0 if not known), the height of the building, and code(), in tenths of a metre.
export const glsl = `
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // how much of this dot of the screen lies between a and b, where the pattern repeats from 0 to 1 and a dot covers w of it
  float bar(float x, float a, float b, float w) { w = max(w, .001); float f = clamp((x - a) / w + .5, 0., 1.) * clamp((b - x) / w + .5, 0., 1.); return mix(f, b - a, smoothstep(.45, 1.1, w)); }
  vec3 wallColour(vec4 wall, float y, float kind, float seed, float sun) {
    float s1 = fract(seed * 7.31), s2 = fract(seed * 23.7), s3 = fract(seed * 71.9), tall = max(wall.z, 2.5);
    vec3 c, trim; float bay, a, b, lo, hi, storey = 3.3;
    if (kind < 1.5) { c = s1 < .48 ? vec3(.69, .59, .45) : s1 < .74 ? vec3(.61, .39, .30) : s1 < .9 ? vec3(.55, .46, .37) : vec3(.68, .47, .36); trim = vec3(.87, .83, .75); bay = 2.7; a = .29; b = .71; lo = .24; hi = .80; }
    else if (kind < 2.5) { c = vec3(.83, .79, .70); trim = vec3(.90, .87, .79); bay = 3.2; a = .28; b = .72; lo = .20; hi = .80; }
    else if (kind < 3.5) { c = vec3(.92, .89, .82); trim = vec3(.96, .94, .89); bay = 3.; a = .31; b = .69; lo = .18; hi = .80; }
    else if (kind < 4.5) { c = vec3(.60, .64, .63); trim = c; bay = 1.6; a = .04; b = .96; lo = .16; hi = .98; storey = 3.8; }
    else { c = vec3(.71, .68, .62); trim = vec3(.78, .75, .69); bay = 3.4; a = .10; b = .90; lo = .34; hi = .84; }
    c *= .93 + .14 * s2;
    if (kind > 5.5) return vec3(.84, .79, .69) * sun;
    float floors = max(1., floor(tall / storey + .5)), bays = wall.y > 0. ? max(1., floor(wall.y / bay + .5)) : 0.;
    vec2 q = vec2(bays > 0. ? wall.x / wall.y * bays : wall.x / bay, y / tall * floors), w = fwidth(q), f = fract(q), id = floor(q);
    float street = 1. - step(1., q.y), top = tall - y;
    bool shop = kind != 4. && s3 > .45 && floors > 2.5;                             // a shop or a grand ground floor
    if (shop) { a = mix(a, .10, street); b = mix(b, .90, street); lo = mix(lo, .08, street); hi = mix(hi, .78, street); c = mix(c, trim, street * step(.7, s3)); }
    if (kind < 3.5) c = mix(c, trim, .8 * max(bar(top, .15, .75, fwidth(top)), floors > 2.5 ? bar(y, tall / floors - .12, tall / floors + .16, fwidth(y)) : 0.));   // cornice and string course
    float open = wall.y > 0. && wall.y < 1.8 ? 0. : 1., r = hash(id + floor(seed * 911.)), detail = 1. - smoothstep(.05, .16, w.x);
    float win = bar(f.x, a, b, w.x) * bar(f.y, lo, hi, w.y) * open;
    float px = (b - a) * .10, py = (hi - lo) * .07, pane = bar(f.x, a + px, b - px, w.x) * bar(f.y, lo + py, hi - py, w.y) * open;
    vec3 sky = mix(vec3(.20, .24, .27), vec3(.47, .54, .58), clamp(.15 + .5 * y / 60. + .55 * r * r, 0., 1.));
    if (kind > 3.5 && kind < 4.5) sky = mix(vec3(.38, .47, .49), vec3(.70, .77, .77), clamp(.2 + y / 150. + .28 * r + .3 * s1, 0., 1.));
    else {
      sky = mix(sky, vec3(.74, .70, .62), step(.86, r) * .7);                        // a blind drawn down
      float mid = (a + b) * .5, half1 = (lo + hi) * .5;
      sky = mix(sky, trim * .95, detail * .8 * (1. - street) * max(bar(f.x, mid - .012, mid + .012, w.x), bar(f.y, half1 - .014, half1 + .014, w.y)));    // glazing bars
    }
    c = mix(c, trim * (kind < 3.5 ? .97 : .8), win); c *= 1. - .22 * open * bar(f.x, a, b, w.x) * bar(f.y, hi - .02, hi + .05, w.y) * detail;            // frame, and the shade under the lintel
    if (kind < 3.5 || kind > 4.5) sky = mix(sky, c * .74, .45 * smoothstep(.12, .6, w.x));            // from far off, windows are softer than they are close to
    c = mix(c, sky, pane);
    c *= (.97 + .06 * hash(floor(vec2(wall.x * .7, y * .9)) + seed * 57.)) * (.80 + .20 * smoothstep(0., 9., y));      // weather, and less light down in the street
    return c * sun;
  }`;
