#!/usr/bin/env python3
"""Every other building in zones 1 and 2, for the 3D Underground (/underground).

public/data/buildings.js and public/data/landmarks3d.js hold the buildings beside the monorail's lines, round the places on its
posters and at Canary Wharf. This fills in the rest from OpenStreetMap, as republished by Overture Maps, cut into squares that the
page fetches as you move about. The larger buildings go in squares of 4 km (w), to be seen from far off, and the rest in squares
of 1 km (n). A building is in if the nearest Tube, DLR, Overground or Elizabeth line station to it is in zone 1 or 2, and no more
than a mile away. Outbuildings under 40 square metres are left out.
Needs: pip install pyarrow shapely scipy. Run it again whenever either of those two files is rebuilt.

Usage: python3 tools/zones.py 2026-12-16.0      (an Overture release)
Data out: public/data/blocks/*.bin and public/data/blocks/index.json

A square: for each building, its height in half metres (2 bytes), what it is faced with (1 byte: b, s, p, g or c), how many
outlines (1 byte; the second and later are courtyards), and for each outline the number of corners (2 bytes) and the corners, in
half metres east and north of the square's south-west corner: 2 bytes each for the first, then 1 for the change to each of the
rest, or 128 and 2 bytes where the change is too large for 1. All little-endian.
Map data (c) OpenStreetMap contributors, ODbL. Station zones: TfL Unified API.
"""
import json
import math
import os
import shutil
import struct
import sys
import urllib.request
from collections import defaultdict

import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import Polygon

from facades import CODE, HOMES, NEAR, guess, held

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'data', 'blocks')
LAT0, LNG0 = 51.5074, -0.1278           # as D.origin in public/data/tube.js
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111220
MILE, SMALLEST, WIDE, CLOSE = 1609, 40, 4000, 1000
SHEDS = {'garage', 'garages', 'shed', 'outbuilding', 'roof', 'carport', 'service', 'kiosk', 'shelter'}


def metres(a):
    return (np.asarray(a) - [LNG0, LAT0]) * [KX, KY]


def stations():
    out = {}
    for mode in ('tube', 'dlr', 'overground', 'elizabeth-line'):
        ask = urllib.request.Request(f'https://api.tfl.gov.uk/StopPoint/Mode/{mode}', headers={'User-Agent': 'station-zones-script/1.0'})
        with urllib.request.urlopen(ask, timeout=90) as r:
            for s in json.load(r)['stopPoints']:
                zone = [p['value'] for p in s['additionalProperties'] if p['key'] == 'Zone']
                if zone and s['stopType'] in ('NaptanMetroStation', 'NaptanRailStation'):
                    out[s['id']] = (s['lon'], s['lat'], bool({'1', '2'} & set(zone[0].replace('/', '+').split('+'))))
    return metres([v[:2] for v in out.values()]), np.array([v[2] for v in out.values()])


def read(release):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=os.environ.get('HTTPS_PROXY') or None)
    data = ds.dataset(f'overturemaps-us-west-2/release/{release}/theme=buildings/type=building/', filesystem=s3, format='parquet')
    b = lambda k: pc.field('bbox', k)
    rows = data.to_table(columns=['geometry', 'sources', 'height', 'num_floors', 'class', 'facade_material', 'is_underground'],
                         filter=(b('xmin') < 0.03) & (b('xmax') > -0.27) & (b('ymin') < 51.59) & (b('ymax') > 51.42)).to_pylist()
    return [r for r in rows if not r['is_underground'] and any(s['dataset'] == 'OpenStreetMap' for s in r['sources'])]


def there_already():
    """Outlines the page has from its other two files."""
    out = [[[(o[i + 1] / 1e5, o[i] / 1e5 + 51.5) for i in range(0, len(o), 2)]] for *_, o in held('buildings.js')['b']]
    more = held('landmarks3d.js')
    for rings in [r for _, r in more['plain']] + [p[6] for _, parts in more['detail'] for p in parts]:
        out.append([[(o[i + 1] / 1e6, o[i] / 1e6 + 51.5) for i in range(0, len(o), 2)] for o in rings])
    return shapely.make_valid(np.array([Polygon(metres(r[0])) for r in out]))


def pack(tall, letter, rings, x0, y0):
    out = [struct.pack('<HcB', max(4, round(tall * 2)), letter.encode(), len(rings))]
    for r in rings:
        q = [(round((x - x0) * 2), round((y - y0) * 2)) for x, y in r]
        out.append(struct.pack('<Hhh', len(q), *q[0]))
        for (a, b), (c, d) in zip(q, q[1:]):
            for v in (c - a, d - b):
                out.append(struct.pack('b', v) if -128 < v < 128 else struct.pack('<Bh', 128, v))
    return b''.join(out)


def main(release):
    rows = read(release)
    g = shapely.make_valid(shapely.transform(shapely.from_wkb([r['geometry'] for r in rows]), metres))
    centre, area = shapely.get_coordinates(shapely.centroid(g)), shapely.area(g)
    at, inner = stations()
    far, i = cKDTree(at).query(centre)
    wanted = inner[i] & (far < MILE) & (area > SMALLEST)
    have = there_already()
    a, b = shapely.STRtree(have).query(g, predicate='intersects')
    over = np.zeros(len(g))
    np.add.at(over, a, shapely.area(shapely.intersection(g[a], have[b])))
    wanted &= over < .3 * area

    tall = np.array([r['height'] or (r['num_floors'] or 0) * 3.3 for r in rows], dtype=float)
    known, homes, sheds = tall > 0, np.array([r['class'] in HOMES for r in rows]), np.array([r['class'] in SHEDS for r in rows])
    pool = np.flatnonzero(known & (area > SMALLEST) & (tall < 45) & ~sheds)
    d, near = cKDTree(centre[pool]).query(centre, k=7, distance_upper_bound=120)
    typical = np.array([np.median(tall[pool[n[n < len(pool)]]]) if (n < len(pool)).sum() > 2 else 9 for n in near])
    typical[homes] = np.clip(typical[homes], 6, 18)
    tall = np.where(known, tall, np.where(sheds, 3, typical))
    told = np.flatnonzero([r['facade_material'] in CODE for r in rows])
    letters = np.array([CODE.get(r['facade_material'], '') for r in rows])
    d, by = cKDTree(centre[told]).query(centre, k=5, distance_upper_bound=NEAR)

    squares, count, count_wide = defaultdict(list), 0, 0
    recorded = measured = 0
    for k in np.flatnonzero(wanted):
        faced = letters[k] or guess(rows[k]['class'], tall[k], area[k], [letters[told[n]] for n in by[k] if n < len(told)])
        for p in getattr(shapely.simplify(g[k], .5), 'geoms', [shapely.simplify(g[k], .5)]):
            if p.geom_type != 'Polygon' or p.area < SMALLEST:
                continue
            wide = p.area > 350 and tall[k] > 7 or tall[k] > 24
            size = WIDE if wide else CLOSE
            c = p.centroid
            key = ('w' if wide else 'n', math.floor(c.x / size), math.floor(c.y / size))
            rings = [list(r.coords)[:-1] for r in [p.exterior, *(h for h in p.interiors if Polygon(h).area > 40)]][:255]
            squares[key].append(pack(tall[k], faced.lower(), rings, key[1] * size, key[2] * size))
            count_wide += wide
        count += 1
        recorded += faced.isupper()
        measured += bool(known[k])
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    for (kind, x, y), parts in squares.items():
        with open(os.path.join(OUT, f'{kind}_{x}_{y}.bin'), 'wb') as f:
            f.write(b''.join(parts))
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump({'release': release, 'buildings': count, 'heights': measured, 'walls': recorded,
                   'squares': sorted([k, x, y, len(v)] for (k, x, y), v in squares.items())}, f, separators=(',', ':'))
    sizes = [sum(map(len, v)) for v in squares.values()]
    print(count, 'buildings,', count_wide, 'large;', measured, 'heights and', recorded, 'walls recorded;', len(squares), 'squares,',
          sum(sizes) // 1000, 'KB, the largest', max(sizes) // 1000, 'KB')


if __name__ == '__main__':
    main(sys.argv[1])
