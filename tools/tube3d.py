#!/usr/bin/env python3
"""The whole London Underground in three dimensions, for /underground.

Track: OpenStreetMap's own rails, as republished by Overture Maps on Amazon's open data service.
Ground: Terrain Tiles on AWS (Mapzen's terrarium set, which uses Environment Agency lidar here).
Levels at stations: data-src/tfl-station-levels.csv, TfL's own answer to FOI-0493-2223 (28 June 2022,
https://foi.tfl.gov.uk/FOI-0493-2223/Copy%20of%20Station%20depths.csv, empty rows removed). Rail levels
there are metres above London Underground Datum, which is 100 m below sea level (Ordnance Datum).
The depth of a tunnel between two stations is worked out by this script.

Usage: python3 tools/tube3d.py 2026-12-16.0 [cache-folder]      (an Overture release)
Needs: pip install pyarrow shapely numpy pillow
Station codes for the live trains: TfL's Unified API.
Data out: public/data/tube.js
Map data (c) OpenStreetMap contributors, ODbL.
"""
import csv
import heapq
import io
import json
import math
import multiprocessing
import os
import pickle
import re
import sys
import urllib.request

import numpy as np
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'data', 'tube.js')
DEPTHS = os.path.join(HERE, '..', 'data-src', 'tfl-station-levels.csv')
W, E, S, N = -0.70, 0.35, 51.36, 51.75
LAT0, LNG0 = 51.5074, -0.1278            # the origin of the model: Charing Cross
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111220
STEP = 40                                 # metres between the points kept along a tunnel

HC, DP = ' (Circle and Hammersmith & City lines)', ' (District and Piccadilly lines)'
# Each line: id, name, colour, its name in OpenStreetMap, then its branches, station by station.
LINES = [
    ('circle', 'Circle', '#ffc80a', 'Circle', [
        f'Hammersmith{HC}|Goldhawk Road|Shepherd\'s Bush Market|Wood Lane|Latimer Road|Ladbroke Grove|Westbourne Park|Royal Oak|Paddington{HC}|Edgware Road#1|Baker Street|Great Portland Street|Euston Square|King\'s Cross St Pancras|Farringdon|Barbican|Moorgate|Liverpool Street|Aldgate|Tower Hill|Monument|Cannon Street|Mansion House|Blackfriars|Temple|Embankment|Westminster|St. James\'s Park|Victoria|Sloane Square|South Kensington|Gloucester Road|High Street Kensington|Notting Hill Gate|Bayswater|Paddington|Edgware Road#1']),
    ('district', 'District', '#007d32', 'District', [
        f'Upminster|Upminster Bridge|Hornchurch|Elm Park|Dagenham East|Dagenham Heathway|Becontree|Upney|Barking|East Ham|Upton Park|Plaistow|West Ham|Bromley-by-Bow|Bow Road|Mile End|Stepney Green|Whitechapel|Aldgate East|Tower Hill|Monument|Cannon Street|Mansion House|Blackfriars|Temple|Embankment|Westminster|St. James\'s Park|Victoria|Sloane Square|South Kensington|Gloucester Road|Earl\'s Court|West Kensington|Barons Court|Hammersmith{DP}|Ravenscourt Park|Stamford Brook|Turnham Green|Chiswick Park|Acton Town|Ealing Common|Ealing Broadway',
        'Turnham Green|Gunnersbury|Kew Gardens|Richmond',
        'Earl\'s Court|West Brompton|Fulham Broadway|Parsons Green|Putney Bridge|East Putney|Southfields|Wimbledon Park|Wimbledon',
        'Earl\'s Court|High Street Kensington|Notting Hill Gate|Bayswater|Paddington|Edgware Road#1',
        'Earl\'s Court|Kensington (Olympia)']),
    ('hammersmith', 'Hammersmith & City', '#f589a6', 'Hammersmith', [
        f'Hammersmith{HC}|Goldhawk Road|Shepherd\'s Bush Market|Wood Lane|Latimer Road|Ladbroke Grove|Westbourne Park|Royal Oak|Paddington{HC}|Edgware Road#1|Baker Street|Great Portland Street|Euston Square|King\'s Cross St Pancras|Farringdon|Barbican|Moorgate|Liverpool Street|Aldgate East|Whitechapel|Stepney Green|Mile End|Bow Road|Bromley-by-Bow|West Ham|Plaistow|Upton Park|East Ham|Barking']),
    ('metropolitan', 'Metropolitan', '#9b0058', 'Metropolitan', [
        'Aldgate|Liverpool Street|Moorgate|Barbican|Farringdon|King\'s Cross St Pancras|Euston Square|Great Portland Street|Baker Street|Finchley Road|Wembley Park|Preston Road|Northwick Park|Harrow-on-the-Hill|North Harrow|Pinner|Northwood Hills|Northwood|Moor Park|Rickmansworth|Chorleywood|Chalfont & Latimer|Amersham',
        'Harrow-on-the-Hill|West Harrow|Rayners Lane|Eastcote|Ruislip Manor|Ruislip|Ickenham|Hillingdon|Uxbridge',
        'Moor Park|Croxley|Watford', 'Chalfont & Latimer|Chesham']),
    ('piccadilly', 'Piccadilly', '#0019a8', 'Piccadilly', [
        f'Cockfosters|Oakwood|Southgate|Arnos Grove|Bounds Green|Wood Green|Turnpike Lane|Manor House|Finsbury Park|Arsenal|Holloway Road|Caledonian Road|King\'s Cross St Pancras|Russell Square|Holborn|Covent Garden|Leicester Square|Piccadilly Circus|Green Park|Hyde Park Corner|Knightsbridge|South Kensington|Gloucester Road|Earl\'s Court|Barons Court|Hammersmith{DP}|Turnham Green|Acton Town|South Ealing|Northfields|Boston Manor|Osterley|Hounslow East|Hounslow Central|Hounslow West|Hatton Cross|Heathrow Terminals 2 & 3|Heathrow Terminal 5',
        'Acton Town|Ealing Common|North Ealing|Park Royal|Alperton|Sudbury Town|Sudbury Hill|South Harrow|Rayners Lane|Eastcote|Ruislip Manor|Ruislip|Ickenham|Hillingdon|Uxbridge',
        'Hatton Cross|Heathrow Terminal 4|Heathrow Terminals 2 & 3']),
    ('jubilee', 'Jubilee', '#838d93', 'Jubilee', [
        'Stanmore|Canons Park|Queensbury|Kingsbury|Wembley Park|Neasden|Dollis Hill|Willesden Green|Kilburn|West Hampstead|Finchley Road|Swiss Cottage|St. John\'s Wood|Baker Street|Bond Street|Green Park|Westminster|Waterloo|Southwark|London Bridge|Bermondsey|Canada Water|Canary Wharf|North Greenwich|Canning Town|West Ham|Stratford']),
    ('bakerloo', 'Bakerloo', '#a45a2a', 'Bakerloo', [
        'Harrow & Wealdstone|Kenton|South Kenton|North Wembley|Wembley Central|Stonebridge Park|Harlesden|Willesden Junction|Kensal Green|Queen\'s Park|Kilburn Park|Maida Vale|Warwick Avenue|Paddington|Edgware Road#2|Marylebone|Baker Street|Regent\'s Park|Oxford Circus|Piccadilly Circus|Charing Cross|Embankment|Waterloo|Lambeth North|Elephant & Castle']),
    ('central', 'Central', '#e1251b', 'Central', [
        'West Ruislip|Ruislip Gardens|South Ruislip|Northolt|Greenford|Perivale|Hanger Lane|North Acton|East Acton|White City|Shepherd\'s Bush|Holland Park|Notting Hill Gate|Queensway|Lancaster Gate|Marble Arch|Bond Street|Oxford Circus|Tottenham Court Road|Holborn|Chancery Lane|St. Paul\'s|Bank|Liverpool Street|Bethnal Green|Mile End|Stratford|Leyton|Leytonstone|Snaresbrook|South Woodford|Woodford|Buckhurst Hill|Loughton|Debden|Theydon Bois|Epping',
        'Ealing Broadway|West Acton|North Acton',
        'Leytonstone|Wanstead|Redbridge|Gants Hill|Newbury Park|Barkingside|Fairlop|Hainault|Grange Hill|Chigwell|Roding Valley|Woodford']),
    ('northern', 'Northern', '#1a1a1a', 'Northern', [
        'Edgware|Burnt Oak|Colindale|Hendon Central|Brent Cross|Golders Green|Hampstead|Belsize Park|Chalk Farm|Camden Town|Mornington Crescent|Euston|Warren Street|Goodge Street|Tottenham Court Road|Leicester Square|Charing Cross|Embankment|Waterloo|Kennington|Nine Elms|Battersea Power Station',
        'High Barnet|Totteridge & Whetstone|Woodside Park|West Finchley|Finchley Central|East Finchley|Highgate|Archway|Tufnell Park|Kentish Town|Camden Town|Euston|King\'s Cross St Pancras|Angel|Old Street|Moorgate|Bank|London Bridge|Borough|Elephant & Castle|Kennington|Oval|Stockwell|Clapham North|Clapham Common|Clapham South|Balham|Tooting Bec|Tooting Broadway|Colliers Wood|South Wimbledon|Morden',
        'Finchley Central|Mill Hill East']),
    ('victoria', 'Victoria', '#039be5', 'Victoria', [
        'Walthamstow Central|Blackhorse Road|Tottenham Hale|Seven Sisters|Finsbury Park|Highbury & Islington|King\'s Cross St Pancras|Euston|Warren Street|Oxford Circus|Green Park|Victoria|Pimlico|Vauxhall|Stockwell|Brixton']),
    ('waterloo', 'Waterloo & City', '#76d0bd', 'Waterloo & City', ['Waterloo|Bank']),
]


def xy(lng, lat):
    return (lng - LNG0) * KX, (lat - LAT0) * KY


def overture(release, theme, kind, columns, subtype, cache):
    path = os.path.join(cache, f'{release}-{kind}-{subtype}.pkl')
    if os.path.exists(path):
        return pickle.load(open(path, 'rb'))
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    import pyarrow.fs as fs
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY') or None)
    box = lambda k: pc.field('bbox', k)
    rows = ds.dataset(f'overturemaps-us-west-2/release/{release}/theme={theme}/type={kind}/', filesystem=s3,
                      format='parquet').to_table(columns=columns, filter=(box('xmax') > W) & (box('xmin') < E)
                      & (box('ymax') > S) & (box('ymin') < N) & (pc.field('subtype') == subtype)).to_pylist()
    pickle.dump(rows, open(path, 'wb'))
    return rows


# ---------- the ground ----------
class Ground:
    Z = 12

    def __init__(self, cache):
        self.cache, self.tiles = cache, {}

    def tile(self, tx, ty):
        if (tx, ty) not in self.tiles:
            from PIL import Image
            path = os.path.join(self.cache, f'terrain-{self.Z}-{tx}-{ty}.png')
            if not os.path.exists(path):
                url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{self.Z}/{tx}/{ty}.png'
                with urllib.request.urlopen(url, timeout=60) as r, open(path, 'wb') as f:
                    f.write(r.read())
            a = np.asarray(Image.open(path).convert('RGB')).astype(float)
            self.tiles[tx, ty] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.tiles[tx, ty]

    def px(self, x, y):
        a = self.tile(x // 256, y // 256)
        return a[y % 256, x % 256]

    def __call__(self, x, y):
        lng, lat = x / KX + LNG0, y / KY + LAT0
        n = 2 ** self.Z * 256
        fx = (lng + 180) / 360 * n - .5
        r = math.radians(lat)
        fy = (1 - math.asinh(math.tan(r)) / math.pi) / 2 * n - .5
        ix, iy = int(fx), int(fy)
        a, b = fx - ix, fy - iy
        return ((self.px(ix, iy) * (1 - a) + self.px(ix + 1, iy) * a) * (1 - b)
                + (self.px(ix, iy + 1) * (1 - a) + self.px(ix + 1, iy + 1) * a) * b)


# ---------- the rails ----------
def rules(rows, key):
    out = []
    for r in rows or []:
        a, b = r['between'] or (0, 1)
        out.append((a if a is not None else 0, b if b is not None else 1, r[key]))
    return out


class Rails:
    """Every rail in the area as a graph: a node at each bend, an edge for each straight."""

    def __init__(self, rows):
        self.pos, self.adj, index = [], [], {}
        for r in rows:
            if r['class'] in ('tram', 'monorail', 'funicular', 'narrow_gauge', 'light_rail'):
                continue
            name = (r['names'] or {}).get('primary') or ''
            geom = shapely.from_wkb(r['geometry'])
            if geom.geom_type != 'LineString':
                continue
            pts = [xy(*c[:2]) for c in geom.coords]
            along = np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(pts, pts[1:])])])
            level, flags = rules(r['level_rules'], 'value'), rules(r['rail_flags'], 'values')
            ids = []
            for c, p in zip(geom.coords, pts):
                k = (round(c[0], 6), round(c[1], 6))
                if k not in index:
                    index[k] = len(self.pos)
                    self.pos.append(p)
                    self.adj.append([])
                ids.append(index[k])
            for i, (a, b) in enumerate(zip(ids, ids[1:])):
                mid = (along[i] + along[i + 1]) / 2 / max(along[-1], .01)
                lv = next((v for s, e, v in level if s <= mid <= e), 0)
                fl = [f for s, e, v in flags if s <= mid <= e for f in v]
                tunnel = 'is_tunnel' in fl or 'is_covered' in fl or lv < 0
                d = math.dist(self.pos[a], self.pos[b])
                info = (name, r['class'], tunnel, 'is_bridge' in fl or lv > 0)
                self.adj[a].append((b, d, info))
                self.adj[b].append((a, d, info))
        self.xy = np.array(self.pos)

    def near(self, p, radius):
        d = np.hypot(self.xy[:, 0] - p[0], self.xy[:, 1] - p[1])
        return [(int(i), float(d[i])) for i in np.nonzero(d < radius)[0]]


def weight(info, tag):
    name, cls, _, _ = info
    if re.search(r'siding|depot|road \d|^\d+$|loop$|turn-?back|crossover', name, re.I) and 'T4' not in name:
        return 8
    if tag in name:
        return 1
    if cls == 'subway':
        return 1.6 if not name else 4
    return 5


def trace(rails, stops, tag, used, slack=700):
    """The cheapest way along the rails past every stop in order; rails in `used` cost more, so a
    second call finds the other track. Searches over (node, node before) so that the way never
    doubles back at a set of points: a turn sharper than 60 degrees is not a railway."""
    layer, history = None, []
    for k, stop in enumerate(stops):
        cand = {n: d for n, d in rails.near(stop, 330) if any(weight(i, tag) < 8 for _, _, i in rails.adj[n])}
        cand = {n: d for n, d in cand.items() if any(tag in i[0] for _, _, i in rails.adj[n])} or cand
        assert cand, f'no rails near stop {k}'
        if layer is None:
            layer = {(n, -1): d * 6 for n, d in cand.items()}
            continue
        cost, back, seen, left = dict(layer), {}, set(), None
        todo = [(c, s) for s, c in layer.items()]
        heapq.heapify(todo)
        done = {}
        while todo:
            c, s = heapq.heappop(todo)
            if s in seen:
                continue
            if left is not None and c > left:
                break
            seen.add(s)
            n, prev = s
            if n in cand:
                done[s] = c + cand[n] * 6
                left = min(left or 1e18, done[s] + slack)      # a little further, then enough
            q = rails.pos[n]
            u = (q[0] - rails.pos[prev][0], q[1] - rails.pos[prev][1]) if prev >= 0 else None
            for m, d, info in rails.adj[n]:
                if m == prev:
                    continue
                if u:
                    v = (rails.pos[m][0] - q[0], rails.pos[m][1] - q[1])
                    if u[0] * v[0] + u[1] * v[1] < .5 * math.hypot(*u) * math.hypot(*v):
                        continue
                t, w = (m, n), c + d * weight(info, tag) * (3 if (n, m) in used else 1)
                if w < cost.get(t, 1e18):
                    cost[t], back[t] = w, s
                    heapq.heappush(todo, (w, t))
        if not done:                     # the second track ran out: look for a way back to the first
            assert slack < 1e5, f'stop {k} cannot be reached'
            return trace(rails, stops, tag, used, slack * 6)
        layer = done
        history.append(back)
    s = min(layer, key=layer.get)
    path, marks = [s[0]], [0]
    for back in reversed(history):
        while s in back:
            s = back[s]
            path.append(s[0])
        marks.append(len(path) - 1)
    return path[::-1], [len(path) - 1 - m for m in marks[::-1]]


def used_edges(path):
    return {e for a, b in zip(path, path[1:]) for e in ((a, b), (b, a))}


def stations(rows):
    """{key: (name, x, y, lat, lng)}. The two stations called Edgware Road become #1 and #2."""
    out = {}
    for r in rows:
        tags = dict(r['source_tags'] or [])
        if 'station' not in (r['class'] or '') or 'London Underground' not in tags.get('network', '').split(';'):
            continue
        p = shapely.from_wkb(r['geometry']).centroid
        name = r['names']['primary']
        name = {'London Liverpool Street': 'Liverpool Street'}.get(name, name)
        if name == 'Edgware Road':
            name += '#2' if 'Bakerloo' in tags.get('line', '') else '#1'
        out[name] = (name.split('#')[0], *xy(p.x, p.y), round(p.y, 5), round(p.x, 5))
    return out


def branch(job):
    """Both tracks of one branch."""
    rails, stns, lid, tag, bi, keys = job
    pts, used, out = [stns[k][1:3] for k in keys], set(), []
    for way in (0, 1):
        nodes, marks = trace(rails, pts, tag, used)
        used |= used_edges(nodes)
        p = [rails.pos[n] for n in nodes]
        info = [min((i for n, _, i in rails.adj[a] if n == b), key=lambda i: weight(i, tag)) for a, b in zip(nodes, nodes[1:])]
        out.append(dict(line=lid, branch=bi, way=way, keys=keys, pts=p, at=marks, names=[i[0] for i in info],
                        cls=[i[1] for i in info], tunnel=[i[2] for i in info], bridge=[i[3] for i in info]))
        length = sum(math.dist(a, b) for a, b in zip(p, p[1:]))
        crow = sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
        print(f'{lid:12} {bi} {way} {len(keys):3} stops {length / 1000:6.1f} km, {length / crow:.3f} of the straight line', flush=True)
    return out


def survey(release, cache):
    """Trace every branch of every line, both tracks. Slow, so the answer is kept in the cache."""
    path = os.path.join(cache, f'{release}-traced.pkl')
    if os.path.exists(path):
        return pickle.load(open(path, 'rb'))
    cols = ['geometry', 'class', 'names']
    rails = Rails(overture(release, 'transportation', 'segment', cols + ['level_rules', 'rail_flags'], 'rail', cache))
    stns = stations(overture(release, 'base', 'infrastructure', cols + ['source_tags'], 'transit', cache))
    jobs = [(rails, stns, lid, tag, bi, text.split('|')) for lid, _, _, tag, branches in LINES for bi, text in enumerate(branches)]
    with multiprocessing.Pool() as pool:
        tracks = [t for pair in pool.imap(branch, jobs, chunksize=1) for t in pair]
    pickle.dump((stns, tracks), open(path, 'wb'))
    return stns, tracks


# ---------- heights ----------


COLUMN = dict(bakerloo=2, central=4, district=6, hammersmith=8, jubilee=10, metropolitan=12, northern=14, piccadilly=16, victoria=18, waterloo=20)
# Is a line's order of stations above the direction of its first column in TfL's table, or its second?
SECOND = {'district', 'bakerloo', 'northern', 'piccadilly', 'victoria', 'circle', 'metropolitan'}
# Lines that call at the same or neighbouring platforms. TfL's table often fills in only one of them.
# (It also lists the Bakerloo north of Queen's Park under the Piccadilly.)
SHARE = dict(circle=['hammersmith', 'district', 'metropolitan'], hammersmith=['metropolitan', 'district'], district=['hammersmith', 'metropolitan'],
             metropolitan=['hammersmith', 'jubilee'], piccadilly=['district', 'metropolitan'], bakerloo=['piccadilly'])
TFL_NAME = {f'Hammersmith{HC}': 'Hammersmith', f'Hammersmith{DP}': 'Hammersmith (District)', f'Paddington{HC}': 'Paddington',
            'Edgware Road#1': 'Edgware Road (Circle, District, H & C)', 'Edgware Road#2': 'Edgware Road (Bakerloo)',
            'Heathrow Terminals 2 & 3': 'Heathrow Airport Terminal 1, 2 & 3', 'Totteridge & Whetstone': 'Totteridge',
            'Shepherd\'s Bush': 'Shepherd\'s Bush (Central)', 'Shepherd\'s Bush Market': 'Shepherd\'s Bush Market (Hammersmith & City)'}


class Levels:
    """TfL's levels, in metres above sea level."""

    def __init__(self):
        with open(DEPTHS, encoding='utf-8') as f:
            self.rows = {self.key(r[0]): r for r in csv.reader(f) if len(r) > 5}

    @staticmethod
    def key(name):
        return re.sub('[^a-z0-9]', '', name.lower())

    def row(self, station, branch=None):
        name = TFL_NAME.get(station, station)
        if branch is not None:
            split = self.rows.get(self.key(name + (' Charing X Branch' if branch == 0 else ' City Branch')))
            if split:
                return split
        return self.rows.get(self.key(name)) or self.rows.get(self.key(name + ' City Branch'))

    def ground(self, station):
        return float(self.row(station)[1])

    def rails(self, station, line, branch):
        """(level on the line's first direction, level on its second, came from a neighbouring line)"""
        row = self.row(station, branch if line == 'northern' else None)
        order = [line] + SHARE.get(line, [])
        if station == 'Paddington' and line == 'circle':
            order = ['district']
        for other in order:
            i = COLUMN.get(other)
            if i is None:
                continue
            got = [float(v) - 100 if v.strip() else None for v in row[i:i + 2]]
            if any(v is not None for v in got):
                a, b = (got + [None])[:2]
                return (b if a is None else a), (a if b is None else b), other != line
        return None


def runs(flags):
    out, i = [], 0
    while i < len(flags):
        j = i
        while j < len(flags) and flags[j] == flags[i]:
            j += 1
        out.append((i, j, bool(flags[i])))
        i = j
    return out


def smooth(v, w):
    v = np.asarray(v, float)
    if len(v) < 2 * w + 1:
        return v
    return np.convolve(np.pad(v, w, mode='edge'), np.ones(2 * w + 1) / (2 * w + 1), 'valid')


def monotone(xk, yk, x):
    """Fritsch-Carlson interpolation: smooth, and never deeper or shallower than its two knots."""
    xk, yk = np.asarray(xk, float), np.asarray(yk, float)
    if len(xk) == 1:
        return np.full(len(x), yk[0])
    h, d = np.diff(xk), np.diff(yk) / np.diff(xk)
    m = np.zeros(len(xk))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xk) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    i = np.clip(np.searchsorted(xk, x, 'right') - 1, 0, len(h) - 1)
    t = np.clip((x - xk[i]) / h[i], 0, 1)
    return ((1 + 2 * t) * (1 - t) ** 2 * yk[i] + t * (1 - t) ** 2 * h[i] * m[i]
            + t * t * (3 - 2 * t) * yk[i + 1] + t * t * (t - 1) * h[i] * m[i + 1])


def profile(track, ground, levels):
    """Points every STEP metres with a height for each, and the point nearest each station."""
    p = np.array(track['pts'])
    seg = np.hypot(*np.diff(p, axis=0).T)
    keep = np.concatenate([[True], seg > 1e-6])
    cum = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, round(cum[-1] / STEP) + 1)
    s = np.linspace(0, cum[-1], n)
    x, y = np.interp(s, cum[keep], p[keep, 0]), np.interp(s, cum[keep], p[keep, 1])
    x[1:-1], y[1:-1] = smooth(x, 1)[1:-1], smooth(y, 1)[1:-1]
    mid = np.clip(np.searchsorted(cum, s, 'right') - 1, 0, len(seg) - 1)
    under = np.array(track['tunnel'])[mid]
    for a, b, u in runs(under):                     # a road bridge is not a tunnel, nor a vent a portal
        if (b - a) * STEP < (160 if u else 100) and a > 0 and b < n:
            under[a:b] = not u
    g = smooth([ground(a, b) for a, b in zip(x, y)], 3)
    at = [int(round(cum[i] / cum[-1] * (n - 1))) for i in track['at']]

    known, offs = {}, []
    for k, i in zip(track['keys'], at):
        z = levels.rails(k, track['line'], track['branch'])[track['column']]
        known[i] = z
        offs.append((i, float(np.clip(z - g[i], -14, 14))))
    z = g + np.interp(np.arange(n), [i for i, _ in offs], [o for _, o in offs])
    for a, b, u in runs(under):
        if u:
            knots = {i: v for i, v in known.items() if a <= i < b}
            if a > 0:
                knots.setdefault(a, g[a] - 3)
            if b < n:
                knots.setdefault(b - 1, g[b - 1] - 3)
            if not knots:
                knots = {a: g[a] - 7}
            i = sorted(knots)
            z[a:b] = np.minimum(monotone(i, [knots[j] for j in i], np.arange(a, b)),
                                g[a:b] - np.clip(3 + np.minimum(np.arange(a, b) - (a if a else -99), (b if b < n else n + 99) - np.arange(a, b)) * .5, 3, 5))
        else:                                       # ease the open track down to each tunnel mouth
            for end, way in ((a - 1, 1), (b, -1)):
                if 0 <= end < n:
                    first = a if way == 1 else b - 1
                    gap = z[first] - (g[first] - 3)
                    for q in range(min(8, b - a)):
                        z[first + way * q] -= gap * (1 - q / 8)
    for i, v in known.items():
        if under[i]:
            z[i] = v
    return dict(x=x, y=y, z=smooth(z, 2), g=g, under=under, at=at)


def columns(traced):
    """Which direction in TfL's table each traced track is. Trains here keep to the left, so of a
    pair the left-hand track runs in the order the stations are listed above."""
    for a, b in zip(traced[::2], traced[1::2]):
        p, q = np.array(a['pts']), np.array(b['pts'])
        left = 0
        for i in range(0, len(p) - 1, 3):
            j = np.argmin(np.hypot(*(q - p[i]).T))
            u, v = p[i + 1] - p[i], q[j] - p[i]
            if 1 < math.hypot(*v) < 60:
                left += np.sign(u[0] * v[1] - u[1] * v[0])
        first = (a['line'] in SECOND) == (left < 0)        # a is on the left when b lies to its right
        a['column'], b['column'] = int(first), int(not first)
        a['forward'], b['forward'] = int(left < 0), int(left >= 0)      # trains run along it in the listed order


def lanes(tracks):
    """Where lines share a formation, a place side by side for each, as London's own maps do."""
    order = [l[0] for l in LINES]
    cells = {}
    for t in tracks:
        t['dx'], t['dy'] = np.gradient(t['x']), np.gradient(t['y'])
        for i in range(len(t['x'])):
            cells.setdefault((int(t['x'][i] // 40), int(t['y'][i] // 40)), []).append((order.index(t['line']), t, i))
    for t in tracks:
        me, out = order.index(t['line']), []
        for i in range(len(t['x'])):
            x, y, z, dx, dy = (t[k][i] for k in ('x', 'y', 'z', 'dx', 'dy'))
            near = {me: (dx, dy)}
            cx, cy = int(x // 40), int(y // 40)
            for q in ((cx + a, cy + b) for a in (-1, 0, 1) for b in (-1, 0, 1)):
                for o, u, j in cells.get(q, ()):
                    if o not in near and math.hypot(u['x'][j] - x, u['y'][j] - y) < 32 and abs(u['z'][j] - z) < 9:
                        ux, uy = u['dx'][j], u['dy'][j]
                        if abs(ux * dx + uy * dy) > .92 * math.hypot(ux, uy) * math.hypot(dx, dy):
                            near[o] = (ux, uy)
            ref = near[min(near)]
            sign = 1 if ref[0] * dx + ref[1] * dy >= 0 else -1
            out.append(sign * (sorted(near).index(me) - (len(near) - 1) / 2))
        t['lane'] = smooth(np.array(out), 4)


# ---------- the lie of the land ----------
def shapes(rows, least, tol, want=lambda r: True):
    out = []
    for r in rows:
        if not want(r):
            continue
        g = shapely.from_wkb(r['geometry'])
        if g.geom_type not in ('Polygon', 'MultiPolygon'):
            continue
        g = shapely.transform(g, lambda c: np.column_stack(xy(c[:, 0], c[:, 1])))
        out.append(g)
    joined = shapely.union_all([shapely.make_valid(g) for g in out]).buffer(8).simplify(tol)
    keep = []
    for g in getattr(joined, 'geoms', [joined]):
        if g.area > least:
            keep.append([[[round(a) for a in c] for c in ring.coords[:-1]] for ring in
                         [g.exterior] + [h for h in g.interiors if shapely.Polygon(h).area > 20000]])
    return keep


def naptan(stns, calls, cache):
    """TfL's own code for each station, which its live feed uses: the nearest TfL stop served by the same line."""
    path = os.path.join(cache, 'tfl-stops.json')
    if not os.path.exists(path):
        ask = urllib.request.Request('https://api.tfl.gov.uk/StopPoint/Mode/tube', headers={'User-Agent': 'station-codes/1.0'})
        with urllib.request.urlopen(ask, timeout=90) as r:
            body = r.read()
        with open(path, 'wb') as f:
            f.write(body)
    with open(path, encoding='utf-8') as f:
        stops = [s for s in json.load(f)['stopPoints'] if s['stopType'] == 'NaptanMetroStation']
    out = {}
    for k, (_, x, y, _, _) in stns.items():
        mine = {{'hammersmith': 'hammersmith-city', 'waterloo': 'waterloo-city'}.get(LINES[lid][0], LINES[lid][0]) for lid, _ in calls[k]}
        d, code = min((math.dist(xy(s['lon'], s['lat']), (x, y)), s['naptanId']) for s in stops if mine & {l['id'] for l in s['lines']})
        assert d < 350, f'{k}: nearest TfL stop is {d:.0f} m away'
        out[k] = code
    assert len(set(out.values())) == len(out), 'two stations share a code'
    return out


def main(release, cache):
    os.makedirs(cache, exist_ok=True)
    stns, traced = survey(release, cache)
    ground, levels = Ground(cache), Levels()
    columns(traced)
    tracks = [{**t, **profile(t, ground, levels)} for t in traced]
    lanes(tracks)
    keys = sorted(stns, key=lambda k: stns[k])
    ids = {k: i for i, k in enumerate(keys)}
    calls = {k: {} for k in keys}
    out = []
    for t in tracks:
        lid = [l[0] for l in LINES].index(t['line'])
        for k, i in zip(t['keys'], t['at']):
            split = t['line'] == 'northern' and levels.row(k, 0) is not levels.row(k, 1)
            part = ('Bank branch' if t['branch'] == 1 else 'Charing Cross branch') if split else ''
            calls[k].setdefault((lid, part), {}).setdefault(t['column'], (t['x'][i], t['y'][i], bool(t['under'][i]), t['branch']))
        p = np.column_stack([np.round(t['x']), np.round(t['y']), np.round(t['z'] * 10)]).astype(int)
        out.append(dict(l=lid, b=t['branch'], w=t['way'], f=t['forward'], p=np.concatenate([p[:1], np.diff(p, axis=0)]).ravel().tolist(),
                        n=np.round(t['lane'] * 4).astype(int).tolist(),
                        u=[[a, b] for a, b, u in runs(t['under']) if u],
                        s=[[ids[k], i] for k, i in zip(t['keys'], t['at'])]))
    codes = naptan(stns, calls, cache)
    places = []
    for k in keys:
        name, x, y, lat, lng = stns[k]
        g, rows = levels.ground(k), []
        for (lid, part), at in sorted(calls[k].items()):
            level = levels.rails(k, LINES[lid][0], at[0][3])
            rows.append([lid, part, int(at[0][2] or at[1][2]), int(level[2])]
                        + [v for c in (0, 1) for v in (round(at[c][0]), round(at[c][1]), round(level[c], 1))])
        places.append([name, round(x), round(y), g, lat, lng, rows, codes[k]])
        if abs(g - ground(x, y)) > 9:
            print(f'  check the ground at {k}: TfL {g}, terrain {ground(x, y):.0f}')
    step, x0, y0, nx, ny = 350, -36000, -13500, 183, 105
    grid = [round(ground(x0 + i * step, y0 + j * step)) for j in range(ny) for i in range(nx)]
    water = shapes(overture(release, 'base', 'water', ['geometry', 'names', 'class'], 'river', cache), 150000, 14)
    lakes = [s for kind in ('reservoir', 'lake') for s in
             shapes(overture(release, 'base', 'water', ['geometry', 'names', 'class'], kind, cache), 120000, 20)]
    parks = shapes(overture(release, 'base', 'land_use', ['geometry', 'names', 'class'], 'park', cache), 400000, 25)
    data = dict(lines=[[l[0], l[1], l[2]] for l in LINES], origin=[LAT0, LNG0], step=STEP, tracks=out, stations=places,
                ground=dict(step=step, x=x0, y=y0, nx=nx, ny=ny, h=grid), water=water + lakes, parks=parks)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write('// The whole London Underground in 3D. Generated by tools/tube3d.py; do not edit.\n'
                f'// Map data (c) OpenStreetMap contributors, ODbL, via Overture Maps {release}. Ground from Terrain Tiles on AWS. Station levels from TfL, FOI-0493-2223.\n'
                'window.LM_TUBE = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    shared = sum(r[3] for p in places for r in p[6])
    print(len(places), 'stations;', sum(len(p[6]) for p in places), 'levels,', shared, 'from a line at the same platforms;', len(water), 'river', len(lakes), 'lakes', len(parks), 'parks;', os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '/tmp/tube3d')
