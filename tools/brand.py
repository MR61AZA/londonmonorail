"""Draw the London Monorail Board's seal and logo as SVG.

The seal's lettering is turned into outlines from EB Garamond, so it looks the same wherever the
SVG is shown (an <img> cannot load the site's web fonts).

Usage: python3 tools/brand.py   (writes public/brand/seal.svg and public/brand/logo.svg)
"""
import math, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, 'public', 'brand')
INK, PAPER = '#23292c', '#efe9dc'

font = TTFont(os.path.join(ROOT, 'public', 'fonts', 'eb-garamond-latin-600-normal.woff2'))
glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font['hmtx']
UPM = font['head'].unitsPerEm


def glyph(ch):
    name = cmap[ord(ch)]
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(pen)
    return pen.getCommands(), hmtx[name][0]


def arc_text(text, cx, cy, r, size, track, bottom=False):
    """Letters standing on a circle: across the top reading clockwise, or across the bottom reading left to right."""
    s = size / UPM
    items = [glyph(ch) for ch in text]
    widths = [adv * s + track for _, adv in items]
    total = sum(widths) - track
    out, pos = [], -total / 2
    for (d, adv), w in zip(items, widths):
        mid = pos + adv * s / 2
        theta = math.degrees(mid / r)
        if d:
            if bottom:
                tf = f'translate({cx} {cy}) rotate({-theta:.3f}) translate(0 {r}) scale({s:.5f} {-s:.5f}) translate({-adv / 2:.1f} 0)'
            else:
                tf = f'translate({cx} {cy}) rotate({theta:.3f}) translate(0 {-r}) scale({s:.5f} {-s:.5f}) translate({-adv / 2:.1f} 0)'
            out.append(f'<path transform="{tf}" d="{d}"/>')
        pos += w
    return '\n'.join(out)


def line_text(text, x, y, size, track):
    s = size / UPM
    items = [glyph(ch) for ch in text]
    total = sum(adv * s + track for _, adv in items) - track
    out, pos = [], x - total / 2
    for d, adv in items:
        if d:
            out.append(f'<path transform="translate({pos:.2f} {y}) scale({s:.5f} {-s:.5f})" d="{d}"/>')
        pos += adv * s + track
    return '\n'.join(out)


def laurel(cx, cy, R, side):
    """One laurel branch curving up beside the shield; side is -1 for left, 1 for right."""
    parts = []
    pts = []
    for i in range(0, 60):
        phi = math.radians(22 + i * 1.9)
        pts.append((cx + side * R * math.sin(phi), cy + R * math.cos(phi)))
    stem = 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in pts)
    parts.append(f'<path d="{stem}" fill="none" stroke="{INK}" stroke-width="1.1" stroke-linecap="round"/>')
    for k, i in enumerate(range(3, 58, 5)):
        x, y = pts[i]
        x2, y2 = pts[i + 1]
        ang = math.degrees(math.atan2(y2 - y, x2 - x))
        for flip in (1, -1):
            a = ang + flip * 38 * (1 if side > 0 else -1)
            ox, oy = 4.2 * math.cos(math.radians(a)), 4.2 * math.sin(math.radians(a))
            parts.append(f'<ellipse cx="{x + ox:.2f}" cy="{y + oy:.2f}" rx="4.6" ry="1.9" transform="rotate({a:.1f} {x + ox:.2f} {y + oy:.2f})" fill="{PAPER}" stroke="{INK}" stroke-width=".9"/>')
            parts.append(f'<line x1="{x + ox * .25:.2f}" y1="{y + oy * .25:.2f}" x2="{x + ox * 1.6:.2f}" y2="{y + oy * 1.6:.2f}" stroke="{INK}" stroke-width=".45"/>')
    x, y = pts[-1]
    parts.append(f'<ellipse cx="{x:.2f}" cy="{y - 3:.2f}" rx="1.9" ry="4.4" fill="{PAPER}" stroke="{INK}" stroke-width=".9"/>')
    return '\n'.join(parts)


def seal():
    cx = cy = 120
    ticks = []
    for i in range(0, 360, 3):
        a = math.radians(i)
        ticks.append(f'M{cx + 110.5 * math.cos(a):.2f} {cy + 110.5 * math.sin(a):.2f} L{cx + 114.5 * math.cos(a):.2f} {cy + 114.5 * math.sin(a):.2f}')
    # shield and its charges, drawn in one ink like an engraving
    shield = 'M94 98 H146 V128 C146 147 134 156 120 162 C106 156 94 147 94 128 Z'
    chief = ''.join(f'<line x1="94" y1="{y:.1f}" x2="146" y2="{y:.1f}" stroke="{INK}" stroke-width=".7"/>' for y in [99.5 + 2 * k for k in range(8)])
    towers = []
    for tx in (101, 115.5, 130):
        towers.append(f'<path d="M{tx} 114 V104 H{tx + 1.8} V102.2 H{tx + 3.6} V104 H{tx + 5.4} V102.2 H{tx + 7.2} V104 H{tx + 9} V114 Z" fill="{PAPER}" stroke="{INK}" stroke-width="1"/>'
                      f'<path d="M{tx + 3} 114 V110.5 A1.5 1.5 0 0 1 {tx + 6} 110.5 V114" fill="{INK}"/>')
    train = (f'<rect x="94" y="132" width="52" height="3.2" fill="{INK}"/>'
             f'<rect x="104" y="135" width="3" height="9" fill="{INK}"/><rect x="133" y="135" width="3" height="9" fill="{INK}"/>'
             f'<path d="M100 132 V125.5 C100 123.8 101 123 103 123 H132 C137 123 140 126.5 141 132 Z" fill="{PAPER}" stroke="{INK}" stroke-width="1.1"/>'
             + ''.join(f'<rect x="{x}" y="125.2" width="4.2" height="2.6" fill="{INK}"/>' for x in (104, 110, 116, 122, 128))
             + f'<line x1="101" y1="130" x2="139.5" y2="130" stroke="{INK}" stroke-width=".6"/>')
    waves = ''.join(f'<path d="M92 {y} q3 -2.2 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0" fill="none" stroke="{INK}" stroke-width="1.1"/>' for y in (148, 152.5, 157))
    crown = (f'<path d="M104 96 V88 H107 V85 H110 V88 H114 V85 H117 V88 H123 V85 H126 V88 H130 V85 H133 V88 H136 V96 Z" fill="{PAPER}" stroke="{INK}" stroke-width="1"/>'
             f'<line x1="104" y1="92" x2="136" y2="92" stroke="{INK}" stroke-width=".6"/>'
             + ''.join(f'<line x1="{x}" y1="{88 if i % 2 else 92}" x2="{x}" y2="{92 if i % 2 else 96}" stroke="{INK}" stroke-width=".5"/>' for i, x in enumerate(range(108, 134, 5))))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="Seal of the London Monorail Board">
<title>Seal of the London Monorail Board</title>
<defs><clipPath id="sh"><path d="{shield}"/></clipPath></defs>
<circle cx="{cx}" cy="{cy}" r="118" fill="{PAPER}"/>
<circle cx="{cx}" cy="{cy}" r="116.5" fill="none" stroke="{INK}" stroke-width="2.2"/>
<path d="{' '.join(ticks)}" stroke="{INK}" stroke-width=".9"/>
<circle cx="{cx}" cy="{cy}" r="108.5" fill="none" stroke="{INK}" stroke-width="1"/>
<circle cx="{cx}" cy="{cy}" r="85" fill="none" stroke="{INK}" stroke-width="1"/>
<circle cx="{cx}" cy="{cy}" r="82" fill="none" stroke="{INK}" stroke-width=".5"/>
<g fill="{INK}">
{arc_text('LONDON MONORAIL BOARD', cx, cy, 92, 15.5, 2.4)}
{arc_text('SUPRA VIAS  MCMLXIV', cx, cy, 102.5, 13, 2.2, bottom=True)}
</g>
<g fill="{INK}"><path d="M{cx - 97} {cy} l3 -3 l3 3 l-3 3 z"/><path d="M{cx + 91} {cy} l3 -3 l3 3 l-3 3 z"/></g>
<g transform="translate(120 124) scale(1.3) translate(-120 -128)">
{laurel(120, 128, 48, -1)}
{laurel(120, 128, 48, 1)}
<g clip-path="url(#sh)">
<rect x="90" y="95" width="60" height="70" fill="{PAPER}"/>
{chief}
<line x1="94" y1="115" x2="146" y2="115" stroke="{INK}" stroke-width="1"/>
{''.join(towers)}
{train}
{waves}
</g>
<path d="{shield}" fill="none" stroke="{INK}" stroke-width="1.8"/>
{crown}
</g>
</svg>
'''


def logo():
    lines = ''.join(f'<line x1="16" y1="{y}" x2="34" y2="{y}" stroke="{INK}" stroke-width="1.6"/>' for y in range(14, 82, 5))
    slab = ''.join(f'<line x1="38" y1="{y}" x2="58" y2="{y}" stroke="{INK}" stroke-width="1.4"/>' for y in range(60, 82, 5))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 90" role="img" aria-label="London Monorail">
<title>London Monorail</title>
<g fill="none" stroke="{INK}" stroke-linejoin="round">
<rect x="14" y="8" width="22" height="76" stroke-width="2.4"/>
<path d="M15 8 V3 H19 V8 M24 8 V3 H28 V8 M31 8 V4 H35 V8" stroke-width="2"/>
<rect x="36" y="55" width="24" height="29" stroke-width="2.2"/>
</g>
{lines}{slab}
<rect x="30" y="48" width="108" height="6" fill="{INK}"/>
<path d="M72 54 V84 M118 54 V84" stroke="{INK}" stroke-width="6"/>
<path d="M64 56 H80 M110 56 H126" stroke="{INK}" stroke-width="3"/>
<path d="M44 48 V36 C44 32.5 46 31 50 31 H118 C127 31 132 38 134 48 Z" fill="{PAPER}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>
<g fill="{INK}">{''.join(f'<rect x="{x}" y="35" width="8" height="5" rx=".8"/>' for x in (51, 63, 75, 87, 99, 111))}</g>
<line x1="46" y1="43.5" x2="131" y2="43.5" stroke="{INK}" stroke-width="1.4"/>
<line x1="4" y1="85" x2="138" y2="85" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"/>
</svg>
'''


open(os.path.join(BRAND, 'seal.svg'), 'w').write(seal())
open(os.path.join(BRAND, 'logo.svg'), 'w').write(logo())
print('wrote seal.svg and logo.svg')
