#!/usr/bin/env python3
"""Survey London Monorail lines from OpenStreetMap.

Runs on GitHub Actions (which can reach OpenStreetMap), so no laptop is needed.

For each line to survey it:
  1. finds the real station positions (OSM railway stations, nearest match by name),
  2. routes the beam along trunk, primary and secondary roads between them,
  3. fetches buildings within ~75 m of the route, with heights,
  4. works out the clearance to the nearest building every ~10 m.

Data in:  data-src/lines.json, public/data/buildings.js
Data out: data-src/lines.json, public/data/lines.js, public/data/buildings.js

Usage: python3 tools/survey.py l2 l3
Map data (c) OpenStreetMap contributors, ODbL.
"""
import heapq
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

ROOT = __file__.rsplit('/tools/', 1)[0]
SRC = f'{ROOT}/data-src/lines.json'
LINES_JS = f'{ROOT}/public/data/lines.js'
BLD_JS = f'{ROOT}/public/data/buildings.js'

SERVERS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
]
ROAD_WEIGHT = {'trunk': 1.0, 'primary': 1.0, 'secondary': 1.25, 'tertiary': 1.8, 'unclassified': 2.5, 'residential': 3.0}

LAT0 = 51.52
K = math.cos(math.radians(LAT0))


def to_m(la, lo):
    return ((lo + 0.13) * K * 111320, (la - LAT0) * 110540)


def to_ll(x, y):
    return (round(y / 110540 + LAT0, 6), round(x / (K * 111320) - 0.13, 6))


def dm(a, b):
    return math.hypot((a[1] - b[1]) * K * 111320, (a[0] - b[0]) * 110540)


def overpass(q, tries=6):
    body = urllib.parse.urlencode({'data': q}).encode()
    last = None
    for attempt in range(tries):
        for url in SERVERS:
            try:
                req = urllib.request.Request(url, data=body, headers={'User-Agent': 'londonmonorail-survey (github.com/MR61AZA/londonmonorail)'})
                with urllib.request.urlopen(req, timeout=200) as r:
                    text = r.read().decode('utf-8')
                if text.lstrip().startswith('{'):
                    return json.loads(text)['elements']
                last = f'{url}: not JSON: {text[:80]!r}'
            except Exception as e:  # noqa: BLE001 - try the next server
                last = f'{url}: {e}'
            print('  overpass retry:', last, flush=True)
        time.sleep(20 * (attempt + 1))  # busy public servers usually recover within a minute or two
    raise RuntimeError(f'All Overpass servers failed: {last}')


def norm(name):
    n = name.lower().replace('st.', 'st').replace("'", '').replace('’', '')
    n = re.sub(r'\(.*?\)', '', n)
    n = re.sub(r'\b(underground|station|tube)\b', '', n)
    return re.sub(r'\s+', ' ', n).strip()


def bbox(points, pad):
    la = [p[0] for p in points]
    lo = [p[1] for p in points]
    return f'{min(la) - pad:.5f},{min(lo) - pad:.5f},{max(la) + pad:.5f},{max(lo) + pad:.5f}'


def survey_stations(line, surveyed_xchg):
    pts = [s['ll'] for s in line['stations']]
    els = overpass(f'[out:json][timeout:120];(node["railway"="station"]({bbox(pts, 0.006)});node["public_transport"="station"]({bbox(pts, 0.006)}););out;')
    for s in line['stations']:
        key = norm(s['name'])
        if key in surveyed_xchg:
            s['ll'] = surveyed_xchg[key]
            s['_shared'] = True
            print(f"  {s['name']}: shared with a surveyed line", flush=True)
            continue
        best, bd = None, 1e9
        for e in els:
            if norm(e.get('tags', {}).get('name', '')) == key:
                d = dm(s['ll'], (e['lat'], e['lon']))
                if d < bd:
                    best, bd = e, d
        if best and bd < 500:
            s['ll'] = [round(best['lat'], 6), round(best['lon'], 6)]
            print(f"  {s['name']}: OSM station, {bd:.0f} m from the draft position", flush=True)
        else:
            print(f"  {s['name']}: no OSM match, keeping the draft position", flush=True)


def road_graph(points):
    els = overpass(f'[out:json][timeout:180];way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential)(_link)?$"]({bbox(points, 0.01)});out tags geom;')
    nodes, adj, names = {}, {}, {}
    for w in els:
        g = w.get('geometry')
        if not g:
            continue
        cls = w['tags']['highway'].replace('_link', '')
        f = ROAD_WEIGHT.get(cls, 2.0) * (3.0 if w['tags'].get('tunnel') == 'yes' else 1.0)
        keys = []
        for p in g:
            k = (round(p['lat'], 7), round(p['lon'], 7))
            nodes[k] = k
            names.setdefault(k, w['tags'].get('name') or w['tags'].get('ref') or w['tags']['highway'])
            adj.setdefault(k, [])
            keys.append(k)
        for a, b in zip(keys, keys[1:]):
            L = dm(a, b)
            adj[a].append((b, L * f))
            adj[b].append((a, L * f))
    print(f'  road graph: {len(nodes)} points from {len(els)} roads', flush=True)
    return nodes, adj, names


def snap(nodes, p):
    return min(nodes, key=lambda k: dm(p, k))


def dijkstra(adj, s, t):
    dist, prev, done, heap = {s: 0.0}, {}, set(), [(0.0, s)]
    while heap:
        d, u = heapq.heappop(heap)
        if u in done:
            continue
        done.add(u)
        if u == t:
            break
        for v, w in adj[u]:
            nd = d + w
            if nd < dist.get(v, 1e18):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(heap, (nd, v))
    if t not in done:
        raise RuntimeError('No road route found between two stations')
    path, c = [], t
    while c is not None:
        path.append(c)
        c = prev.get(c)
    return path[::-1]


def fetch_buildings(route):
    thin = [route[0]]
    for p in route:
        if dm(p, thin[-1]) > 90:
            thin.append(p)
    thin.append(route[-1])
    out = {}
    size = 12  # small requests are less likely to time out on busy Overpass servers
    for i in range(0, len(thin), size - 1):
        seg = thin[i:i + size]
        if len(seg) < 2:
            continue
        coords = ','.join(f'{p[0]:.5f},{p[1]:.5f}' for p in seg)
        els = overpass(f'[out:json][timeout:120];way["building"](around:75,{coords});out tags geom;')
        for e in els:
            out[e['id']] = e
        print(f'  buildings: {len(out)} so far', flush=True)
    return list(out.values())


def height(tags):
    try:
        h = float(tags.get('height', '').replace('m', '').strip())
        if h > 0:
            return round(h), 'h'
    except ValueError:
        pass
    try:
        lv = float(tags.get('building:levels', ''))
        if lv > 0:
            return round(lv * 3.3 + 1), 'l'
    except ValueError:
        pass
    default = {'church': 20, 'cathedral': 30, 'train_station': 18, 'house': 9, 'terrace': 11,
               'garage': 4, 'shed': 3, 'roof': 6, 'kiosk': 3}.get(tags.get('building'), 15)
    return default, 'e'


def clean_ring(coords):
    """coords: list of (lat_offset_int, lng_int). Returns cleaned rings (list of lists)."""
    from shapely.geometry import Polygon
    from shapely.validation import make_valid
    ded = [coords[0]] + [p for i, p in enumerate(coords[1:], 1) if p != coords[i - 1]]
    if len(ded) < 4:
        return []
    poly = Polygon(ded)
    if not poly.is_valid:
        g = make_valid(poly)
        polys = [g] if g.geom_type == 'Polygon' else [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']
    else:
        polys = [poly]
    return [[(int(round(x)), int(round(y))) for x, y in q.exterior.coords] for q in polys if q.area > 4]


def clearance(route, bld):
    cell, grid = 40, {}
    for h, s, n, c in bld:
        pts = [to_m((c[i] + 5150000) / 1e5, c[i + 1] / 1e5) for i in range(0, len(c), 2)]
        for a, b in zip(pts, pts[1:]):
            for gx in range(int(min(a[0], b[0]) // cell), int(max(a[0], b[0]) // cell) + 1):
                for gy in range(int(min(a[1], b[1]) // cell), int(max(a[1], b[1]) // cell) + 1):
                    grid.setdefault((gx, gy), []).append((a, b))

    def seg_d(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = dx * dx + dy * dy
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) if L else 0
        return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)

    def near(p):
        gx, gy = int(p[0] // cell), int(p[1] // cell)
        best = 99.0
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for a, b in grid.get((gx + i, gy + j), []):
                    best = min(best, seg_d(p, a, b))
        return best

    R = [to_m(*p) for p in route]
    samples, total = [], 0.0
    for a, b in zip(R, R[1:]):
        L = math.dist(a, b)
        total += L
        n = max(1, int(L // 10))
        for k in range(n):
            p = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
            samples.append([*to_ll(*p), round(near(p), 1)])
    samples.append([*to_ll(*R[-1]), round(near(R[-1]), 1)])
    cl = [s[2] for s in samples]
    pct = lambda f: round(100 * sum(1 for c in cl if f(c)) / len(cl))  # noqa: E731
    stats = {'km': round(total / 1000, 2), 'clear': pct(lambda c: c >= 10), 'amber': pct(lambda c: 4 <= c < 10), 'red': pct(lambda c: c < 4)}
    return samples, stats


def load_buildings():
    text = open(BLD_JS).read()
    return json.loads(text[text.index('window.LM_BLD = ') + len('window.LM_BLD = '):].rstrip().rstrip(';'))['b']


def write_outputs(data, bld):
    today = date.today().isoformat()
    open(SRC, 'w').write(json.dumps(data, indent=1, ensure_ascii=False))
    clean = json.loads(json.dumps(data))
    for line in clean['lines']:
        for s in line['stations']:
            s.pop('_shared', None)
    open(LINES_JS, 'w').write(
        '// London Monorail line data. Generated by tools/survey.py from data-src/lines.json; edit that file, not this one.\n'
        '// Surveyed lines: station positions on the street, a route along main roads, and clearance to the nearest\n'
        '// building every ~10 m ([lat, lng, metres]). Map data (c) OpenStreetMap contributors, ODbL.\n'
        'window.LM = ' + json.dumps(clean, separators=(',', ':'), ensure_ascii=False) + ';\n')
    open(BLD_JS, 'w').write(
        f'// Building outlines and heights near the London Monorail lines. OpenStreetMap contributors (ODbL), updated {today}.\n'
        '// Each entry: [height m, source (h = tagged height, l = from floor count, e = estimate), name, [lat offset, lng, ...]]\n'
        '// where lat = (offset + 5150000) / 1e5 and lng = value / 1e5. Outlines are cleaned: repeated points removed, self-crossings repaired.\n'
        'window.LM_BLD = ' + json.dumps({'b': bld}, separators=(',', ':'), ensure_ascii=False) + ';\n')


def main(ids):
    data = json.load(open(SRC))
    bld = load_buildings()
    seen = {(b[3][0], b[3][1], len(b[3])) for b in bld}
    # Street positions of stations on lines already surveyed, for interchanges.
    xchg = {}
    for line in data['lines']:
        if line.get('survey') and line['id'] not in ids:
            for s in line['stations']:
                xchg.setdefault(norm(s['name']), s['ll'])

    for line in data['lines']:
        if line['id'] not in ids:
            continue
        print(f"Surveying {line['short']}: {line['name']}", flush=True)
        survey_stations(line, xchg)
        pts = [s['ll'] for s in line['stations']]
        nodes, adj, names = road_graph(pts)
        snaps = []
        for s in line['stations']:
            k = snap(nodes, s['ll'])
            snaps.append(k)
            if not s.get('_shared'):
                print(f"  {s['name']}: street point {dm(s['ll'], k):.0f} m away", flush=True)
                s['ll'] = [round(k[0], 6), round(k[1], 6)]
        # Optional 'via' points per leg force the beam along a chosen street, and optional 'direct' points
        # run a leg straight across open ground;
        # e.g. {"blf3>stp": [[51.5139, -0.1018]]} sends Line 3 up Ludgate Hill.
        via = line.get('via', {})
        route = []
        for i, (a, b) in enumerate(zip(snaps, snaps[1:])):
            key = line['stations'][i]['id'] + '>' + line['stations'][i + 1]['id']
            # 'direct' legs run straight through the given points, for a beam over a park
            # where there is no road to follow (Line 6 along Constitution Hill).
            if key in line.get('direct', {}):
                leg = [a] + [tuple(v) for v in line['direct'][key]] + [b]
                route += leg if not route else leg[1:]
                print(f'  {key}: direct, over open ground', flush=True)
                continue
            stops = [a] + [snap(nodes, v) for v in via.get(key, [])] + [b]
            if len(stops) > 2:
                print(f'  {key}: via {len(stops) - 2} point(s)', flush=True)
            seq = []
            for x, y in zip(stops, stops[1:]):
                leg = dijkstra(adj, x, y)
                route += leg if not route else leg[1:]
                for k in leg:
                    if names.get(k) and (not seq or seq[-1] != names[k]):
                        seq.append(names[k])
            print(f'  {key}: ' + ' > '.join(seq), flush=True)
        if line['stations'][0].get('_shared'):
            route.insert(0, tuple(line['stations'][0]['ll']))
        if line['stations'][-1].get('_shared'):
            route.append(tuple(line['stations'][-1]['ll']))
        line['route'] = [[round(p[0], 6), round(p[1], 6)] for p in route]
        # Clean spurs, loops and zigzags out of the road-network route (tools/smooth.py).
        import smooth
        smooth.smooth_line(line)

        added = 0
        for e in fetch_buildings(line['route']):
            g = e.get('geometry')
            if not g or len(g) < 4:
                continue
            h, src = height(e.get('tags', {}))
            raw = [(round(p['lat'] * 1e5) - 5150000, round(p['lon'] * 1e5)) for p in g]
            for ring in clean_ring(raw):
                flat = [v for xy in ring for v in xy]
                sig = (flat[0], flat[1], len(flat))
                if sig in seen:
                    continue
                seen.add(sig)
                bld.append([h, src, e.get('tags', {}).get('name', ''), flat])
                added += 1
        print(f'  added {added} buildings (total {len(bld)})', flush=True)

        line['clearance'], line['stats'] = clearance(line['route'], bld)
        line['survey'] = True
        print(f"  {line['stats']}", flush=True)
        for s in line['stations']:
            xchg.setdefault(norm(s['name']), s['ll'])

    write_outputs(data, bld)
    print('Done.', flush=True)


if __name__ == '__main__':
    main(sys.argv[1:] or ['l2', 'l3'])
