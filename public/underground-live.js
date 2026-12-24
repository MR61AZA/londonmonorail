// Live trains for the 3D Underground: turns TfL's arrival predictions into places on the track.
// TfL says when each train will reach its next stations and, in words, roughly where it is ("Between Bank and
// Moorgate"). It does not publish exact positions, so what comes out of here is a close estimate.
// No drawing in this file, so it can be run and checked on its own.

const LINE_IDS = ['circle', 'district', 'hammersmith-city', 'metropolitan', 'piccadilly', 'jubilee', 'bakerloo', 'central', 'northern', 'victoria', 'waterloo-city'];
export const FEED = `https://api.tfl.gov.uk/Line/${LINE_IDS.join(',')}/Arrivals`;
const SHARED = new Set([0, 1, 2, 3]);          // these four share tracks and one set of train numbers
const DWELL = 25, SPEED = 11;                  // seconds at a platform; metres a second between them, stops included
const plain = s => s.toLowerCase().replace(/\(.*?\)|underground station|\bplatforms? .*$|\bplat .*$/g, '').replace(/&/g, 'and').replace(/\bst\b\.?/g, 'st').replace(/[^a-z0-9]/g, '');

export function railway(D) {
  const names = D.stations.map(s => plain(s[0])), byCode = new Map(D.stations.map((s, i) => [s[7], i]));
  // Every hop between neighbouring stations, for each line, on the track that trains use in that direction.
  const hops = LINE_IDS.map(() => new Map());
  for (const t of D.tracks) for (let k = 0; k + 1 < t.s.length; k++) {
    const [a, i] = t.s[k], [b, j] = t.s[k + 1], [from, to, p, q] = t.f ? [a, b, i, j] : [b, a, j, i], m = hops[t.l];
    if (!m.has(from)) m.set(from, []);
    if (!m.get(from).some(h => h.to === to)) m.get(from).push({ from, to, t, i: p, j: q, len: Math.abs(q - p) * D.step });
  }
  const known = new Map();
  function route(l, a, b) {                    // the shortest way along one line: { hops, len }, or null
    const key = l * 1e6 + a * 1e3 + b; if (known.has(key)) return known.get(key);
    const cost = new Map([[a, 0]]), via = new Map(), done = new Set(); let r = null;
    for (;;) {
      let n = -1, c = Infinity; for (const [k, v] of cost) if (!done.has(k) && v < c) { c = v; n = k; }
      if (n < 0) break;
      if (n === b) { const path = []; for (let k = b; k !== a; k = via.get(k).from) path.unshift(via.get(k)); r = { hops: path, len: c }; break; }
      done.add(n);
      for (const h of hops[l].get(n) || []) if (c + h.len < (cost.get(h.to) ?? Infinity)) { cost.set(h.to, c + h.len); via.set(h.to, h); }
    }
    known.set(key, r); return r;
  }
  const into = (l, n) => [...hops[l].values()].flat().filter(h => h.to === n);
  const ALSO = { stjohnwood: 'stjohnswood', heathrowterminal23: 'heathrowterminals2and3', heathrowterminals123: 'heathrowterminals2and3', dagenham: 'dagenhamheathway' };
  const stationOn = (l, text) => { let q = plain(text); q = ALSO[q] || q; if (!q) return -1;
    const on = [...hops[l].keys()], hit = on.filter(i => names[i] === q);
    if (hit.length) return hit[0];
    const near = on.filter(i => q.length > 4 && (names[i].startsWith(q) || q.startsWith(names[i]))); return near.length === 1 ? near[0] : -1; };

  // ---------- reading the feed ----------
  function read(rows, received) {
    // TfL's reports reach us 30 to 90 seconds old, and the same one can come twice. So each train is placed as at the time of
    // the report, and where() plays it on from there. Only if the device's clock is plainly wrong is the report taken as fresh.
    const stamp = Math.max(...rows.map(r => Date.parse(r.timestamp))), lag = received - stamp, shift = lag > -30000 && lag < 300000 ? 0 : lag, groups = new Map();
    for (const r of rows) {
      const l = LINE_IDS.indexOf(r.lineId), n = byCode.get(r.naptanId), id = String(r.vehicleId || '');
      if (l < 0 || n === undefined || !/[1-9]/.test(id)) continue;
      const key = (SHARED.has(l) ? 's' : l) + ':' + id; if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ l, n, at: Date.parse(r.expectedArrival) + shift, loc: r.currentLocation || '', dest: r.destinationName || '', towards: r.towards || '' });
    }
    const trains = [];
    for (const [key, all] of groups) {
      all.sort((a, b) => a.at - b.at);
      const first = all.find(x => x.dest) || all[0], l = first.l, seen = new Set(), stops = [];
      for (const x of all) {
        if (x.l !== l) continue;
        if (seen.has(x.n)) { if (stops.length && stops.at(-1).n === x.n) continue; break; }      // coming back the other way
        if (stops.length && !route(l, stops.at(-1).n, x.n)) continue;
        seen.add(x.n); stops.push({ n: x.n, at: x.at });
      }
      const train = settle({ key, l, stops, dest: first.dest, towards: first.towards, loc: first.loc }, stamp + shift);
      if (train) trains.push(train);
    }
    return trains;
  }

  // Where the train is coming from, and when it left.
  function settle(t, now) {
    const { l, stops } = t; if (!stops.length) return null;
    // "Approaching X" or "Between W and X", when the first prediction is for somewhere beyond X: X comes first
    const ahead = /^approaching (.+)$/i.exec(t.loc) || /^between .+? and (.+)$/i.exec(t.loc), x = ahead ? stationOn(l, ahead[1]) : -1;
    if (x >= 0 && x !== stops[0].n) {
      const p = route(l, x, stops[0].n);
      if (p && p.hops.length < 4 && !p.hops.some(h => h.from === stops[1]?.n)) stops.unshift({ n: x, at: Math.max(now + 8000, Math.min(now + 90000, stops[0].at - 1000 * (p.len / SPEED + DWELL))) });
    }
    const n1 = stops[0].n, n2 = stops[1]?.n, wait = (stops[0].at - now) / 1000;
    let from = -1, least = 0, most = 1, m;
    if ((m = /^between (.+?) and (.+)$/i.exec(t.loc))) { from = stationOn(l, m[1]); least = .12; most = .88; }
    else if ((m = /^(?:left|leaving|departed|departing) (.+)$/i.exec(t.loc))) { from = stationOn(l, m[1]); least = .06; }
    else if ((m = /^at (.+)$/i.exec(t.loc)) && !/^platform/i.test(m[1])) { from = stationOn(l, m[1]); most = wait > 45 ? .04 : 1; }
    else if (/^approaching/i.test(t.loc)) least = .75;
    else if (/^at platform/i.test(t.loc)) least = 1;
    if (from === n1) { from = -1; least = 1; }
    let path = from >= 0 ? route(l, from, n1) : null;
    if (path && (path.hops.length > 4 || (n2 !== undefined && path.hops.some(h => h.from === n2)))) path = null;
    if (!path && from >= 0 && wait > 400) return null;            // still elsewhere, or not yet set off
    if (!path) {
      if (wait > 600) return null;
      // the neighbour that this train must have come through, given where it goes next
      const on = n2 === undefined ? null : route(l, n1, n2)?.hops[0];
      const back = into(l, n1).filter(h => !on || h.from !== on.to);
      const best = back.find(h => on && h.t === on.t) || back[0]; if (!best) return null;
      path = { hops: [best], len: best.len }; if (least === 0 && from >= 0) least = 0;
    }
    const run = Math.max(30, path.len / SPEED), guess = Math.min(most, Math.max(least, 1 - wait / run));
    // from this share of the way now, to all of it when TfL expects the train to arrive
    t.legs = [{ path, a: guess, from: now, to: Math.max(now, stops[0].at) }];
    for (let k = 1; k < Math.min(stops.length, 6); k++) {
      const p = route(l, stops[k - 1].n, stops[k].n), leave = Math.max(t.legs.at(-1).to + 1000 * Math.min(DWELL, Math.max(8, (stops[k].at - t.legs.at(-1).to) / 4000)), stops[k].at - 1000 * p.len / SPEED);
      t.legs.push({ path: p, a: 0, from: leave, to: Math.max(leave + 5000, stops[k].at) });
    }
    return t;
  }

  // { t: track, i: place on it (in points), way: +1 or -1 }
  function where(train, now) {
    let leg = train.legs[0]; for (const g of train.legs) if (g.from <= now) leg = g;
    const f = leg.to > leg.from ? Math.min(1, Math.max(0, (now - leg.from) / (leg.to - leg.from))) : 1;
    let d = leg.path.len * (leg.a + (1 - leg.a) * (leg.a ? 1 - (1 - f) ** 1.3 : f * f * (3 - 2 * f) * .5 + f * .5));
    for (const h of leg.path.hops) { if (d <= h.len || h === leg.path.hops.at(-1)) { const g = h.len ? Math.min(1, d / h.len) : 1; return { t: h.t, i: h.i + (h.j - h.i) * g, way: Math.sign(h.j - h.i) || 1 }; } d -= h.len; }
  }
  const next = (train, now) => train.stops.filter(s => s.at > now - 5000);
  return { read, where, next, route, stationOn };
}
