#!/usr/bin/env python3
"""Clean and smooth the monorail routes, then check them.

The surveyed routes follow OpenStreetMap road centre lines node by node, so they carry the
road data's noise: spikes where a route doubles back on itself, tiny zigzags, and sharp corners.
A beam can't do any of that. This script, for every line with a route:

  1. drops repeated and near-repeated points (under 2 m apart),
  2. cuts spurs and small loops: where the route comes back within 4 m of where it was (often a
     detour down a side street to where a station was first placed), and single-point spikes,
  3. straightens zigzags (Douglas-Peucker, 3 m tolerance),
  4. smooths the line, letting it move no more than 3 m off the street centre line, so the
     clearance figures stay honest; street corners stay as tight as the streets make them,
  5. moves each station onto the smoothed beam,
  6. works out the clearances again with the same buildings as the survey.

It needs no network: it reads data-src/lines.json and public/data/buildings.js.

Usage:
  python3 tools/smooth.py            smooth every line, rewrite the data, print the check
  python3 tools/smooth.py --check    only check the current routes; exits 1 if any spike is left
"""
import json
import math
import sys

sys.path.insert(0, __file__.rsplit('/', 1)[0])
import survey  # noqa: E402  (same folder: projection helpers, clearance, file paths)

MIN_STEP = 2.0        # m: points closer than this are merged
LOOP_GAP = 4.0        # m: a route that comes back this close to itself has a loop or spike
LOOP_MAX = 600.0      # m: only loops and spurs shorter than this are cut
LOOP_REACH = 130.0    # m: and only if they reach no further than this from where they start
SPIKE_DEG = 150.0     # a turn sharper than this is a spike
DP_TOL = 3.0          # m: zigzag tolerance
MAX_SWING = 3.0       # m: how far the beam may move off the street centre line
STEP = 5.0            # m: sample spacing while smoothing
SMOOTH_ROUNDS = 300   # smoothing passes
FREE_STATIONS = True  # stations may move a few metres onto the smoothed beam

# What the check reports.
TIGHT_R = 25.0        # m: curves tighter than this are listed


def xy(p):
    return survey.to_m(p[0], p[1])


def ll(q):
    return list(survey.to_ll(q[0], q[1]))


def turn(a, b, c):
    """Turn at b in degrees (0 = straight on, 180 = straight back)."""
    v1 = (b[0] - a[0], b[1] - a[1])
    v2 = (c[0] - b[0], c[1] - b[1])
    n1, n2 = math.hypot(*v1), math.hypot(*v2)
    if not n1 or not n2:
        return 0.0
    cos = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (n1 * n2)))
    return math.degrees(math.acos(cos))


def radius(a, b, c):
    ab, bc, ac = math.dist(a, b), math.dist(b, c), math.dist(a, c)
    area = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
    return ab * bc * ac / (4 * area) if area > 1e-9 else math.inf


def dedupe(P, keep):
    out, kept = [P[0]], [0 in keep]
    for i in range(1, len(P)):
        if math.dist(P[i], out[-1]) < MIN_STEP and not (i in keep and kept[-1]):
            if i in keep:          # a station point wins over the point before it
                out[-1], kept[-1] = P[i], True
            continue
        out.append(P[i])
        kept.append(i in keep)
    return out, {i for i, k in enumerate(kept) if k}


def retraces(P, i, j):
    """True if the stretch i..j goes out and comes back the same way (a spur, often down a side
    street to where a station was first placed), rather than round a block."""
    mid = max(range(i, j + 1), key=lambda k: math.dist(P[i], P[k]))
    out_leg = P[i:mid + 1]
    back = P[mid:j + 1]
    def d(q):
        return min(math.dist(q, a) for a in out_leg)
    return all(d(q) < 20 for q in back)


def cut_loops(P, keep):
    """Remove short out-and-back spikes and little loops, in one pass along the line.
    A cut never removes a stretch that reaches more than LOOP_REACH from where it starts,
    unless it is a spur that comes straight back the way it went."""
    out, i = [], 0
    while i < len(P):
        out.append(P[i])
        run, cut_to = 0.0, None
        for j in range(i + 1, len(P)):
            run += math.dist(P[j - 1], P[j])
            if run > LOOP_MAX:
                break
            if run > 2 * LOOP_GAP and math.dist(P[i], P[j]) < LOOP_GAP:
                if max(math.dist(P[i], P[k]) for k in range(i + 1, j)) <= LOOP_REACH or retraces(P, i, j):
                    cut_to = j
        i = cut_to + 1 if cut_to is not None else i + 1
    # Single-point spikes left over: a vertex where the route turns straight back.
    k = 1
    while k < len(out) - 1:
        if turn(out[k - 1], out[k], out[k + 1]) > SPIKE_DEG and math.dist(out[k - 1], out[k]) < 40 and math.dist(out[k], out[k + 1]) < 40:
            del out[k]
            k = max(1, k - 1)
        else:
            k += 1
    return out, set()


def dp(P, keep, tol):
    """Douglas-Peucker, never dropping a kept point."""
    def seg_d(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = dx * dx + dy * dy
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) if L else 0
        return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)

    marks = sorted({0, len(P) - 1} | set(keep))
    out_idx = set(marks)
    stack = list(zip(marks, marks[1:]))
    while stack:
        s, e = stack.pop()
        best, bi = 0.0, None
        for i in range(s + 1, e):
            d = seg_d(P[i], P[s], P[e])
            if d > best:
                best, bi = d, i
        if bi is not None and best > tol:
            out_idx.add(bi)
            stack += [(s, bi), (bi, e)]
    idx = sorted(out_idx)
    remap = {old: new for new, old in enumerate(idx)}
    return [P[i] for i in idx], {remap[k] for k in keep}


def nearest_on(P, q):
    best, bp = math.inf, None
    for a, b in zip(P, P[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = dx * dx + dy * dy
        t = max(0, min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) if L else 0
        p = (a[0] + t * dx, a[1] + t * dy)
        d = math.dist(p, q)
        if d < best:
            best, bp = d, p
    return bp, best


def check(route):
    """Counts of what would look wrong on a beam."""
    P = [xy(p) for p in route]
    spikes = loops = kinks = tiny = 0
    tight = []
    for i in range(1, len(P)):
        if math.dist(P[i - 1], P[i]) < MIN_STEP - 1e-6:
            tiny += 1
    for i in range(1, len(P) - 1):
        t = turn(P[i - 1], P[i], P[i + 1])
        if t > SPIKE_DEG:
            spikes += 1
        elif t > 45 and min(math.dist(P[i - 1], P[i]), math.dist(P[i], P[i + 1])) > 3:
            kinks += 1
    S = resample(P, STEP)
    for i in range(2, len(S) - 2):
        r = radius(S[i - 2], S[i], S[i + 2])
        if r < TIGHT_R:
            tight.append((r, i))
    for i in range(len(P)):
        run = 0.0
        for j in range(i + 1, len(P)):
            run += math.dist(P[j - 1], P[j])
            if run > LOOP_MAX:
                break
            if run > 25 and math.dist(P[i], P[j]) < LOOP_GAP:
                loops += 1
                break
    return {'points': len(P), 'spikes': spikes, 'loops': loops, 'kinks': kinks, 'tiny': tiny,
            'tight': len(tight), 'min_r': round(min([r for r, _ in tight], default=math.inf), 1)}


def resample(P, step):
    out = [P[0]]
    carry = 0.0
    for a, b in zip(P, P[1:]):
        L = math.dist(a, b)
        d = step - carry
        while d <= L:
            t = d / L
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            d += step
        carry = (carry + L) % step if L else carry
        carry = L - (d - step)
    if math.dist(out[-1], P[-1]) > 0.5:
        out.append(P[-1])
    return out


def relax(P, pins):
    """Iterative smoothing of a densely sampled line. Every point stays within MAX_SWING of where
    it started, and the end points and stations (pins) stay put, so the beam keeps to the street."""
    O = list(P)
    Q = list(P)
    for _ in range(SMOOTH_ROUNDS):
        R = [Q[0]]
        for i in range(1, len(Q) - 1):
            if i in pins:
                R.append(Q[i])
                continue
            mx, my = (Q[i - 1][0] + Q[i + 1][0]) / 2, (Q[i - 1][1] + Q[i + 1][1]) / 2
            x, y = Q[i][0] + 0.5 * (mx - Q[i][0]), Q[i][1] + 0.5 * (my - Q[i][1])
            dx, dy = x - O[i][0], y - O[i][1]
            d = math.hypot(dx, dy)
            if d > MAX_SWING:
                x, y = O[i][0] + dx / d * MAX_SWING, O[i][1] + dy / d * MAX_SWING
            R.append((x, y))
        R.append(Q[-1])
        Q = R
    return Q


def smooth_line(line):
    route = line['route']
    if len(route) < 3:
        return 0.0
    P = [xy(p) for p in route]
    P, _ = dedupe(P, set())
    P, _ = cut_loops(P, set())          # spikes at a station go too; the station moves onto the beam
    P, _ = dp(P, set(), DP_TOL)         # straighten zigzags
    P = resample(P, STEP)
    pins = set()
    for s in line['stations']:
        q = xy(s['ll'])
        pins.add(min(range(len(P)), key=lambda i: math.dist(P[i], q)))
    pins.discard(0)
    pins.discard(len(P) - 1)
    P = relax(P, set() if FREE_STATIONS else pins)
    P, _ = dp(P, {0, len(P) - 1}, 0.1)   # drop points the curve does not need
    line['route'] = [ll(q) for q in P]
    moved = []
    for s in line['stations']:
        p, d = nearest_on(P, xy(s['ll']))
        s['ll'] = ll(p)
        moved.append(d)
    return max(moved)


def main(args):
    data = json.load(open(survey.SRC))
    lines = [l for l in data['lines'] if len(l.get('route') or []) > 2]
    if '--check' in args:
        bad = 0
        for l in lines:
            c = check(l['route'])
            bad += c['spikes'] + c['loops']
            print(f"{l['short']}: {c}")
        sys.exit(1 if bad else 0)

    bld = survey.load_buildings()
    for l in lines:
        before = check(l['route'])
        moved = smooth_line(l)
        after = check(l['route'])
        old = dict(l['stats'])
        l['clearance'], l['stats'] = survey.clearance(l['route'], bld)
        print(f"{l['short']}: spikes {before['spikes']}->{after['spikes']}, loops {before['loops']}->{after['loops']}, "
              f"kinks {before['kinks']}->{after['kinks']}, points {before['points']}->{after['points']}, "
              f"tightest curve {after['min_r']} m, stations moved up to {moved:.1f} m")
        print(f"    clearance {old} -> {l['stats']}")
    # Write the line data only; buildings are unchanged.
    open(survey.SRC, 'w').write(json.dumps(data, indent=1, ensure_ascii=False))
    clean = json.loads(json.dumps(data))
    for line in clean['lines']:
        for s in line['stations']:
            s.pop('_shared', None)
    text = open(survey.LINES_JS).read()
    head = text[:text.index('window.LM = ')]
    open(survey.LINES_JS, 'w').write(head + 'window.LM = ' + json.dumps(clean, separators=(',', ':'), ensure_ascii=False) + ';\n')


if __name__ == '__main__':
    main(sys.argv[1:])
