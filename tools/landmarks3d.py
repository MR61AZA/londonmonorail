#!/usr/bin/env python3
"""The landmarks on the monorail posters, and the towers at Canary Wharf, in detail, for the 3D Underground (/underground).

public/data/buildings.js holds one plain block for each building beside the monorail's lines. That leaves out
Buckingham Palace, Parliament and Tower Bridge, and turns St Paul's into a box. OpenStreetMap has these places
mapped part by part, with towers, domes and spires. This reads those parts, and the ordinary buildings round about
that buildings.js lacks, from OpenStreetMap's data as republished by Overture Maps (needs: pip install pyarrow shapely).

Usage: python3 tools/landmarks3d.py 2026-12-16.0      (an Overture release)
Data in:  public/data/buildings.js
Data out: public/data/landmarks3d.js
Map data (c) OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import re
import sys
from collections import defaultdict

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely
from shapely.geometry import LineString, Point, Polygon

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data')
LAT0, LNG0 = 51.51, -0.11
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111220
PLACES = {'Buckingham Palace': (51.50110, -0.14190), 'Westminster': (51.49950, -0.12470), 'The Barbican': (51.51970, -0.09400),
          'Tower Bridge': (51.50554, -0.07534), "St Paul's": (51.51377, -0.09848), "St Pancras and King's Cross": (51.53030, -0.12430),
          'Canary Wharf': (51.50490, -0.01950)}
DETAIL, AROUND = 450, 600       # metres: buildings drawn part by part, and plain blocks to fill the gaps
FLOOR = 3.3
GUESS, SHED = 15, 100           # as tools/survey.py: 15 metres where OpenStreetMap gives no height; anything under 100 square metres is left out
FLAT, HIP, DOME, GABLE, ROUND, SLOPE, MANSARD = range(7)
SHAPES = {'pyramidal': HIP, 'hipped': HIP, 'half_hipped': HIP, 'dome': DOME, 'onion': DOME, 'gabled': GABLE, 'saltbox': GABLE,
          'round': ROUND, 'skillion': SLOPE, 'mansard': MANSARD, 'gambrel': MANSARD}

# Kept as the plain blocks they are, but drawn as solidly as the landmarks: two stations, and the Barbican estate by its bounds.
SOLID = {'St Pancras International Station', 'St Pancras Renaissance London Hotel', "London King's Cross Railway Station"}
ESTATE = Polygon([(-0.0974, 51.5184), (-0.0907, 51.5184), (-0.0907, 51.51985), (-0.0918, 51.51985), (-0.0918, 51.5211), (-0.0974, 51.5211)])


# Not in OpenStreetMap as parts, so added by hand: (name, corners in degrees, wall top, roof top, shape, ridge bearing).
# St Pancras clock tower, 82 m to the tip: skyscrapercenter.com/building/wd/19521. Position from the hotel's outline, to a few metres.
# Tower Bridge, walkways 44 m above the river: en.wikipedia.org/wiki/Tower_Bridge. The road is laid by eye along the map's, at the towers' own footings.
# King's Cross, two sheds 800 ft by 105 ft by 71 ft, and a clock tower of 112 ft: gracesguide.co.uk/King's_Cross_Railway_Station


def metres(lng, lat):
    return (lng - LNG0) * KX, (lat - LAT0) * KY


def flat(geometry):
    return shapely.transform(geometry, lambda a: [metres(*p) for p in a])


def box(cx, cy, along, across, bearing):
    s, c = math.sin(math.radians(bearing)), math.cos(math.radians(bearing))
    return Polygon([(cx + u * s + v * c, cy + u * c - v * s) for u, v in
                    [(-along / 2, -across / 2), (along / 2, -across / 2), (along / 2, across / 2), (-along / 2, across / 2)]])


def by_hand():
    x, y = metres(-0.1250, 51.5297)
    n, s = metres(-0.07514, 51.50586), metres(-0.07557, 51.50517)
    mx, my, bearing = (n[0] + s[0]) / 2, (n[1] + s[1]) / 2, math.degrees(math.atan2(n[0] - s[0], n[1] - s[1]))
    side = lambda d: (mx + d * math.cos(math.radians(bearing)), my - d * math.sin(math.radians(bearing)))
    return [
        ('Tower Bridge road and walkways', [(box(mx, my, 262, 15, bearing), 7.6, 9, 9, FLAT, 0, 0)]
         + [(box(*side(d), 72, 3.6, bearing), 41, 45, 45, FLAT, 0, 0) for d in (-6.5, 6.5)]),
        ('St Pancras clock tower', [(box(x + 32, y + 52, 10, 10, 65), 0, 56, 82, HIP, 0, 0)]),
        ("King's Cross", [(box(x + 115, y + 259, 244, 32, 2.5), 0, 5.6, 21.6, ROUND, 2.5, 0),
                          (box(x + 148, y + 258, 244, 32, 2.5), 0, 5.6, 21.6, ROUND, 2.5, 0),
                          (box(x + 126, y + 137, 8, 8, 2.5), 0, 29, 34.1, HIP, 0, 0)]),
    ]


def read(release, kind):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY') or None)
    data = ds.dataset(f'overturemaps-us-west-2/release/{release}/theme=buildings/type={kind}/', filesystem=s3, format='parquet')
    b = lambda k: pc.field('bbox', k)
    want = ['id', 'building_id', 'geometry', 'names', 'sources', 'height', 'min_height', 'num_floors', 'min_floor', 'is_underground',
            'roof_shape', 'roof_height', 'roof_direction', 'roof_orientation']
    rows = data.to_table(columns=[c for c in want if c in data.schema.names],
                         filter=(b('xmin') < -0.008) & (b('xmax') > -0.155) & (b('ymin') < 51.540) & (b('ymax') > 51.490)).to_pylist()
    for r in rows:
        r['g'] = shapely.make_valid(flat(shapely.from_wkb(r['geometry'])))
    return [r for r in rows if not r['is_underground'] and any(s['dataset'] == 'OpenStreetMap' for s in r['sources'])]


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0.3]


def long_side(g):
    """Bearing, length and width of the tightest box round a shape."""
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    a, b = LineString(c[:2]), LineString(c[1:3])
    (p, q), length, width = (c[:2], a.length, b.length) if a.length >= b.length else (c[1:3], b.length, a.length)
    return math.degrees(math.atan2(q[0] - p[0], q[1] - p[1])) % 180, length, width


def shaped(p, fallback):
    """One part as (outline, foot, top of walls, top of roof, shape, bearing, half length of ridge)."""
    top = p['height'] or (p['num_floors'] and p['num_floors'] * FLOOR) or fallback
    if not top:
        return
    foot = p['min_height'] or (p['min_floor'] or 0) * FLOOR
    if foot >= top:
        return
    shape = SHAPES.get(p['roof_shape'], FLAT)
    for g in polygons(p['g']):
        bearing, length, width = long_side(g)
        ridge = 0
        rise = 0
        if shape != FLAT:
            rise = min(p['roof_height'] or width / 2, top - foot)
        if shape == HIP and p['roof_shape'] != 'pyramidal':
            ridge = (length - width) / 2
        elif shape == SLOPE:
            if p['roof_direction'] is None:
                shape, rise = FLAT, 0
            else:
                bearing = p['roof_direction']
        elif shape in (GABLE, ROUND, MANSARD):
            if p['roof_direction'] is not None:
                bearing = p['roof_direction'] + 90
            elif p['roof_orientation'] == 'across':
                bearing += 90
        yield g, foot, top - rise, top, shape, bearing % 360, ridge


def rings(g):
    out = []
    for r in [g.exterior, *g.interiors]:
        line = shapely.simplify(LineString(r.coords), 0.25)
        pts = list(line.coords)[:-1]
        if len(pts) >= 3:
            out.append([v for x, y in pts for v in (round((y / KY + LAT0 - 51.5) * 1e6), round((x / KX + LNG0) * 1e6))])
    return out


def main(release):
    parts = defaultdict(list)
    for p in read(release, 'building_part'):
        parts[p['building_id']].append(p)
    buildings = read(release, 'building')
    text = open(os.path.join(DATA, 'buildings.js'), encoding='utf-8').read()
    have = []
    for m in re.finditer(r'\[[\d.]+,"\w","(?:[^"\\]|\\.)*",\[([-\d,]+)\]\]', text):
        o = [int(v) for v in m[1].split(',')]
        have.append((o[:2], shapely.make_valid(Polygon([metres(o[i + 1] / 1e5, (o[i] + 5150000) / 1e5) for i in range(0, len(o), 2)]))))
    print(len(have), 'blocks already in buildings.js')
    tree = shapely.STRtree([g for _, g in have])
    centres = [Point(metres(lng, lat)) for lat, lng in PLACES.values()]
    detail, plain, hide, guessed = [], [], set(), 0
    for b in buildings:
        away = min(b['g'].distance(c) for c in centres)
        if away > AROUND:
            continue
        over = [i for i in tree.query(b['g']) if have[i][1].intersection(b['g']).area > 0.4 * min(have[i][1].area, b['g'].area)]
        some = [p for p in parts[b['id']] if p['height']]
        name = (b['names'] or {}).get('primary') or ''
        if some and away < DETAIL:
            got = [s for p in parts[b['id']] for s in shaped(p, None)]
            if got and b['height'] and b['height'] <= min(g[1] for g in got):      # parts that start in the air stand on the building itself
                got += [(g, 0, b['height'], b['height'], FLAT, 0, 0) for g in polygons(b['g'])]
            if got:
                detail.append((name, got))
                hide.update(i for i in over if have[i][1].area < 1.5 * b['g'].area)
                continue
        if over:
            continue
        top = b['height'] or (b['num_floors'] and b['num_floors'] * FLOOR + 1)
        if not top:
            if b['g'].area < SHED:
                continue
            top, guessed = GUESS, guessed + 1
        plain += [(g, top) for g in polygons(b['g'])]
    estate = flat(ESTATE)
    full = [o for o, g in have if g.area > 500 and estate.contains(g.centroid)]
    names = re.findall(r'\[[\d.]+,"\w","((?:[^"\\]|\\.)*)",\[(-?\d+),(-?\d+)', text)
    full += [[int(a), int(b)] for n, a, b in names if n in SOLID]
    detail += by_hand()
    out = {'release': release,
           'detail': [[n, [[round(f, 1), round(w, 1), round(t, 1), s, round(a), round(r, 1), rings(g)] for g, f, w, t, s, a, r in ps if rings(g)]] for n, ps in detail],
           'plain': [[round(t, 1), rings(g)] for g, t in plain if rings(g)],
           'full': full, 'hide': [have[i][0] for i in sorted(hide)]}
    with open(os.path.join(DATA, 'landmarks3d.js'), 'w', encoding='utf-8') as f:
        f.write('// The landmarks on the monorail posters, part by part, and the buildings round them. Generated by tools/landmarks3d.py; do not edit.\n'
                f'// Map data (c) OpenStreetMap contributors, ODbL, via Overture Maps {release}. Part: foot, top of walls, top of roof, roof shape,\n'
                '// bearing, half length of ridge, outlines in millionths of a degree from 51.5, 0.\nwindow.LM_DETAIL = '
                + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(len(detail), 'buildings in detail,', sum(len(p) for _, p in detail), 'parts;', len(plain), 'plain;', len(hide), 'blocks replaced;', guessed, 'plain heights estimated')


if __name__ == '__main__':
    main(sys.argv[1])
