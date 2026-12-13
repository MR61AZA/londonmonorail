"""Build the London Monorail Board's Report No. 1 (1964) as a typewritten PDF.

Usage: python3 build.py LINES_JSON HISTORY_JSON FONT_DIR OUT_PDF
"""
import json, math, re, random, sys, textwrap
from reportlab.pdfgen import canvas
from reportlab.lib.colors import Color, HexColor
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

LINES_JSON, HISTORY_JSON, FONT_DIR, OUT = sys.argv[1:5]
pdfmetrics.registerFont(TTFont('Type', f'{FONT_DIR}/courier-prime-latin-400-normal.ttf'))
pdfmetrics.registerFont(TTFont('TypeB', f'{FONT_DIR}/courier-prime-latin-700-normal.ttf'))
pdfmetrics.registerFont(TTFont('Sans', f'{FONT_DIR}/archivo-latin-800-normal.ttf'))
pdfmetrics.registerFont(TTFont('Cond', f'{FONT_DIR}/archivo-cond-800.ttf'))
pdfmetrics.registerFont(TTFont('CondB', f'{FONT_DIR}/archivo-cond-700.ttf'))
pdfmetrics.registerFont(TTFont('Body', f'{FONT_DIR}/archivo-400.ttf'))
pdfmetrics.registerFont(TTFont('BodyB', f'{FONT_DIR}/archivo-600.ttf'))
pdfmetrics.registerFont(TTFont('Mono', f'{FONT_DIR}/plex-mono-400.ttf'))
pdfmetrics.registerFont(TTFont('Jost', f'{FONT_DIR}/jost-500.ttf'))
pdfmetrics.registerFont(TTFont('JostB', f'{FONT_DIR}/jost-700.ttf'))
pdfmetrics.registerFont(TTFont('MonoM', f'{FONT_DIR}/plex-mono-500.ttf'))
ASSETS = sys.argv[5] if len(sys.argv) > 5 else '.'

W, H = 595.28, 841.89
PAPER = (0.98, 0.968, 0.933)
INK = (0.11, 0.12, 0.17)
RED = (0.70, 0.15, 0.12)
COVER = HexColor('#d6e4ee')
NAVY = HexColor('#1d2b44')
LEFT, NUMX, TOP, BOTTOM = 86, 56, 770, 72
SIZE, LEAD, CPL = 11.5, 15.5, 62  # Courier at 11.5pt: 6.9pt a character, 62 to the line

data = json.load(open(LINES_JSON))
hist = json.load(open(HISTORY_JSON))
LINES = data['lines']

# ---------- period text (written for the 1964 report, not copied from the site) ----------
RENAME = {'Canary Wharf': 'West India Docks', "King's Cross St Pancras": "King's Cross St. Pancras",
          "St Paul's": "St. Paul's", "St James's Park": "St. James's Park"}
NOTES = {
 'l1': ["Bishop's Road, the first western end of the Metropolitan, beside the Great Western terminus.",
        "Head of the Marylebone Road.", "One of the stations of 1863.", "Marylebone Road, by Regent's Park.",
        "For Euston, now being rebuilt, and University College.", "Two main-line termini side by side.",
        "Eastern terminus of the Metropolitan in 1863. Smithfield.",
        "Aldersgate on the Underground. Serves the new Barbican.", "For the City and the Bank.",
        "Great Eastern terminus.", "Metropolitan terminus from 1876, at the old east gate of the City.",
        "By the Tower of London."],
 'l2': ["Houses of Parliament.", "Charing Cross on the Underground. Hungerford Bridge.",
        "Somerset House and the Inns of Court.", "For Ludgate Hill and Fleet Street.",
        "Along Upper Thames Street.", "For London Bridge and Wren's Monument.", "By the Tower of London."],
 'l3': ["For Ludgate Hill and Fleet Street.", "For the Cathedral.",
        "At the heart of the new Barbican, joined to the highwalks.", "City Road and Old Street."],
 'l4': ["Near the old Minories terminus of 1840.", "For Wapping and the Thames Tunnel.",
        "Limehouse Basin, where the Regent's Canal meets the river.",
        "Near the old Limehouse station of the Blackwall line.", "Terminus, at the dock gates."],
 'l6': ["Main-line terminus and coach station.", "Before the Palace, by the Victoria Memorial. A royal waiting room is proposed.",
        "Apsley House and the Wellington Arch.", "For the Ritz and the Green Park.", "Eros and the illuminated signs.",
        "For the theatres and cinemas.", "Trafalgar Square and the National Gallery."],
 'l7': ["Cumberland Gate of Hyde Park.", "For Selfridges and New Bond Street.", "Regent Street crosses Oxford Street.",
        "Centre Point, now going up.", "For the British Museum.", "The Inns of Court.", "For the Cathedral.",
        "The Bank of England and the Royal Exchange."],
 'l8': ["Houses of Parliament.", "Main-line terminus and the Royal Festival Hall.", "For Bankside.",
        "Borough High Street.", "The oldest terminus in London, of 1836.", "Back over the river into the City."],
 'l9': ["Main-line terminus, now being rebuilt.", "Foot of Tottenham Court Road.", "For Goodge Street.",
        "Centre Point, now going up.", "For the theatres and cinemas.", "Trafalgar Square.", "Charing Cross on the Underground."],
 'l5': ["Praed Street.", "For Queensway.", "For the Portobello Road market.", "Kensington Palace and Gardens.",
        "Brompton (Gloucester Road) of 1868.", "The museums of Exhibition Road.", "Chelsea and the King's Road.",
        "Main-line terminus and coach station.", "For the Park and Buckingham Palace.", "Houses of Parliament."],
}
TEXT = {
 'l1': "The first line follows the Metropolitan Railway, the world's first underground railway, opened "
       "between Paddington and Farringdon Street on 10th January, 1863. The Metropolitan was built beneath "
       "the New Road, now the Marylebone Road and Euston Road, and the beam is carried above those same "
       "roads, then by King's Cross Road and Farringdon Road into the City, and on by Aldgate to Tower Hill.",
 'l2': "A riverside line from Westminster to Tower Hill, carried above the Victoria Embankment and Upper and "
       "Lower Thames Street, in the footsteps of the Metropolitan District Railway, which opened from "
       "Westminster Bridge in 1868.",
 'l3': "A short line from Blackfriars to Old Street by way of St. Paul's and the Barbican, named for the "
       "high-level walkways now being built in the City. It is intended that Barbican station shall open "
       "directly on to the highwalks.",
 'l4': "An eastern line from Tower Hill to the West India Docks, beside the London and Blackwall Railway, "
       "which opened on a brick viaduct in 1840 and was at first worked by cable. The line would serve "
       "Shadwell, Limehouse and the docks.",
 'l6': "A royal line from Victoria, passing before Buckingham Palace by the Victoria Memorial and rising up "
       "Constitution Hill to Hyde Park Corner, then along Piccadilly to Charing Cross, above the Piccadilly tube of 1906. "
       "The Board is mindful of the Palace's views and proposes a royal waiting room at Buckingham Palace station.",
 'l7': "A line along Oxford Street, High Holborn and Cheapside from Marble Arch to the Bank, above the Central London "
       "Railway of 1900, the Twopenny Tube. It joins the shops of the West End to the City.",
 'l8': "The first line south of the river, from Westminster over the bridge to Waterloo, along the South Bank by the "
       "Royal Festival Hall to Borough and London Bridge, and back across the Thames to the Monument. It follows the City "
       "and South London Railway of 1890, the first deep-level electric tube.",
 'l9': "A north to south line from Euston down Tottenham Court Road and Charing Cross Road to the river, above the "
       "Charing Cross, Euston and Hampstead Railway of 1907, joining the top of the ring to Lines 6, 7 and 2.",
 'l5': "A western line from Paddington to Westminster by Kensington and Victoria, following the "
       "Metropolitan's extension of 1868 and the District Railway. With Lines 1 and 2 it completes a ring "
       "round the central area.",
}

def km(l):
    pts = l['route'] or [s['ll'] for s in l['stations']]
    m = 0
    for a, b in zip(pts, pts[1:]):
        k = math.cos(math.radians(a[0]))
        m += math.hypot((b[1] - a[1]) * k * 111320, (b[0] - a[0]) * 110540)
    return m / 1000

def miles(l): return km(l) * 0.621371

def name(s): return RENAME.get(s['name'], s['name'])

served = {}
for l in LINES:
    for s in l['stations']: served.setdefault(name(s), []).append(l['short'].replace('Line ', ''))

# ---------- typewriter ----------
class Doc:
    def __init__(self, path, toc=None):
        self.c = canvas.Canvas(path, pagesize=(W, H))
        self.c.setTitle('London Monorail Board: Report No. 1 (1964)')
        self.c.setAuthor('London Monorail Board')
        self.rng = random.Random(1964)
        self.page = 0
        self.para_no = 0
        self.toc = toc or {}
        self.found = {}

    def paper(self, col=PAPER):
        self.c.setFillColorRGB(*col); self.c.rect(0, 0, W, H, stroke=0, fill=1)

    def type(self, x, y, text, size=SIZE, ink=INK, bold=False, spacing=None):
        """Strike each character separately, with a little wobble and uneven ink, like a worn machine."""
        c, r = self.c, self.rng
        font = 'TypeB' if bold else 'Type'
        adv = spacing or pdfmetrics.stringWidth('M', font, size)
        for i, ch in enumerate(text):
            if ch != ' ':
                k = r.uniform(0.72, 1.0) if r.random() > 0.04 else r.uniform(0.5, 0.65)
                col = [p + (q - p) * k for p, q in zip(PAPER, ink)]
                c.setFillColorRGB(*col)
                c.setFont(font, size)
                c.drawString(x + i * adv + r.uniform(-0.18, 0.18), y + r.uniform(-0.35, 0.35), ch)
        return x + len(text) * adv

    def underline(self, x, y, n, ink=INK, size=SIZE):
        adv = pdfmetrics.stringWidth('M', 'Type', size)
        self.c.setStrokeColorRGB(*[p + (q - p) * 0.85 for p, q in zip(PAPER, ink)])
        self.c.setLineWidth(0.7)
        for i in range(n):  # typed underscores: one short stroke each, never quite level
            yy = y - 2.4 + self.rng.uniform(-0.25, 0.25)
            self.c.line(x + i * adv - 0.2, yy, x + (i + 1) * adv + 0.2, yy)

    def new_page(self, folio=True, landscape=False):
        if self.page: self.c.showPage()
        self.page += 1
        pw, ph = (H, W) if landscape else (W, H)
        self.c.setPageSize((pw, ph))
        self.c.setFillColorRGB(*PAPER); self.c.rect(0, 0, pw, ph, stroke=0, fill=1)
        self.y = TOP
        if folio:
            t = f'- {self.page} -'
            self.type(pw / 2 - len(t) * 3.45, ph - 44, t)

    def need(self, h):
        if self.y - h < BOTTOM: self.new_page()

    def gap(self, n=1): self.y -= LEAD * n

    def heading(self, text, toc_key=None):
        self.need(LEAD * 5)
        self.gap(0.5)
        t = text.upper()
        self.type(LEFT, self.y, t, bold=True)
        self.underline(LEFT, self.y, len(t))
        if toc_key: self.found[toc_key] = self.page
        self.gap(2)

    def sub(self, text):
        self.need(LEAD * 4)
        self.type(LEFT, self.y, text)
        self.underline(LEFT, self.y, len(text))
        self.gap(1.6)

    def para(self, text, numbered=True, ink=INK, indent=0):
        lines = textwrap.wrap(text, CPL - indent)
        self.need(LEAD * min(len(lines), 3))
        if numbered:
            self.para_no += 1
            self.type(NUMX, self.y, f'{self.para_no}.', ink=ink)
        for ln in lines:
            self.need(LEAD)
            self.type(LEFT + indent * 6.9, self.y, ln, ink=ink)
            self.gap()
        self.gap(0.6)

    def stamp(self, x, y, lines, angle=-6, size=10.5, w=None):
        c = self.c
        c.saveState(); c.translate(x, y); c.rotate(angle)
        w = w or max(len(s) for s in lines) * size * 0.62 + 18
        h = len(lines) * (size + 3) + 10
        c.setStrokeColor(Color(*RED, alpha=0.8)); c.setFillColor(Color(*RED, alpha=0.82))
        c.setLineWidth(2.2); c.roundRect(-w / 2, -h / 2, w, h, 4, stroke=1, fill=0)
        c.setLineWidth(0.7); c.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 3, stroke=1, fill=0)
        for i, s in enumerate(lines):
            c.setFont('TypeB', size)
            c.drawCentredString(0, h / 2 - 6 - (i + 1) * (size + 3) + 4, s)
        c.restoreState()

# ---------- cover drawing: monorail passing the Barbican towers ----------
def cover_drawing(c, x0, y0, w, h):
    c.saveState()
    p = c.beginPath(); p.rect(x0, y0, w, h); c.clipPath(p, stroke=0)
    c.setStrokeColor(NAVY); c.setFillColor(NAVY)
    # three towers, triangular in plan, with the saw-tooth balcony tops
    for tx, th, tw in [(0.62, 0.92, 0.075), (0.77, 0.80, 0.07), (0.9, 0.86, 0.072)]:
        X, top = x0 + w * tx, y0 + h * th
        bw = w * tw
        c.setFillColor(HexColor('#b9cfdf')); c.rect(X, y0, bw, top - y0, stroke=0, fill=1)
        c.setStrokeColor(NAVY); c.setLineWidth(0.8); c.rect(X, y0, bw, top - y0, stroke=1, fill=0)
        c.setLineWidth(0.5)
        yy = top - 6
        while yy > y0 + 4:
            c.line(X, yy, X + bw, yy); yy -= 6.2
        c.setFillColor(NAVY)
        for i in range(4):
            c.rect(X + i * bw / 4, top, bw / 8, 5, stroke=0, fill=1)
    # terrace block with barrel-vaulted roof line
    c.setFillColor(HexColor('#c7d9e6')); c.rect(x0, y0, w * 0.6, h * 0.28, stroke=0, fill=1)
    c.setStrokeColor(NAVY); c.setLineWidth(0.8); c.line(x0, y0 + h * 0.28, x0 + w * 0.6, y0 + h * 0.28)
    c.setLineWidth(0.6)
    ax = x0 + 6
    while ax < x0 + w * 0.6 - 18:
        c.arc(ax, y0 + h * 0.28 - 7, ax + 18, y0 + h * 0.28 + 7, 0, 180); ax += 22
    for k in range(1, 4):
        c.line(x0, y0 + h * 0.07 * k, x0 + w * 0.6, y0 + h * 0.07 * k)
    # beam and pylons
    by = y0 + h * 0.42
    c.setFillColor(HexColor('#f4f1e8'))
    c.rect(x0, by - 6, w, 6, stroke=1, fill=1)
    px = x0 + 20
    while px < x0 + w:
        c.setFillColor(HexColor('#f4f1e8'))
        c.rect(px - 3, y0, 6, by - 6 - y0, stroke=1, fill=1)
        c.rect(px - 12, by - 10, 24, 4, stroke=1, fill=1)
        px += 92
    # the car, riding on top of the beam
    cx, cy, cw, ch = x0 + w * 0.12, by, w * 0.42, 30
    p = c.beginPath()
    p.moveTo(cx + 14, cy); p.lineTo(cx + cw - 4, cy)
    p.curveTo(cx + cw + 22, cy + 4, cx + cw + 12, cy + ch, cx + cw - 18, cy + ch)
    p.lineTo(cx + 22, cy + ch)
    p.curveTo(cx - 8, cy + ch, cx - 14, cy + 4, cx + 14, cy)
    p.close()
    c.setFillColor(HexColor('#ffffff')); c.setLineWidth(1.1); c.drawPath(p, stroke=1, fill=1)
    c.setFillColor(NAVY)
    wx = cx + 26
    while wx < cx + cw - 30:
        c.roundRect(wx, cy + 13, 16, 10, 2, stroke=0, fill=1); wx += 22
    c.setFillColor(HexColor('#b3261e')); c.rect(cx + 4, cy + 6, cw - 8, 2.4, stroke=0, fill=1)
    c.setStrokeColor(NAVY); c.line(x0, y0 + 0.5, x0 + w, y0 + 0.5)
    c.restoreState()

# ---------- Plate 1 ----------
SIDE = {'Paddington': 't', 'Edgware Road': 'b', 'Baker Street': 'l', 'Great Portland Street': 'b', 'Euston Square': 'r',
        "King's Cross St. Pancras": 't', 'Farringdon': 't', 'Barbican': 'r', 'Moorgate': 'b', 'Liverpool Street': 'r',
        'Aldgate': 'r', 'Tower Hill': 'br', 'Westminster': 'r', 'Embankment': 'l', 'Temple': 't', 'Blackfriars': 'b',
        'Cannon Street': 't', 'Monument': 'bl', "St. Paul's": 'l', 'Old Street': 'r', 'Shadwell': 't', 'Limehouse': 't',
        'Westferry': 'l', 'West India Docks': 'b', 'Bayswater': 'r', 'Notting Hill Gate': 'b',
        'High Street Kensington': 'r', 'Gloucester Road': 't', 'South Kensington': 'b', 'Sloane Square': 't',
        'Victoria': 'r', "St. James's Park": 't',
        'Buckingham Palace': 'l', 'Hyde Park Corner': 'l', 'Green Park': 'l', 'Piccadilly Circus': 'l', 'Leicester Square': 'r',
        'Charing Cross': 'r', 'Marble Arch': 't', 'Bond Street': 'b', 'Oxford Circus': 'b', 'Tottenham Court Road': 't',
        'Holborn': 't', 'Chancery Lane': 'b', 'Bank': 'r', 'Waterloo': 't', 'Southwark': 'b', 'Borough': 'b',
        'London Bridge': 'r', 'Euston': 'l', 'Warren Street': 'l', 'Goodge Street': 'r'}
THAMES = [(51.4826, -0.1665), (51.4845, -0.1490), (51.4857, -0.1340), (51.4875, -0.1270), (51.4943, -0.1235),
          (51.5008, -0.1218), (51.5065, -0.1203), (51.5085, -0.1168), (51.5095, -0.1045), (51.5079, -0.0877),
          (51.5055, -0.0754), (51.5040, -0.0590), (51.5068, -0.0420), (51.5080, -0.0320), (51.5062, -0.0278),
          (51.5000, -0.0262), (51.4920, -0.0240)]

def plate(doc):
    c = doc.c
    doc.new_page(landscape=True)
    doc.found['plate'] = doc.page
    PW, PH = H, W
    pts = [p for l in LINES for p in (l['route'] or [s['ll'] for s in l['stations']])]
    la0, la1 = min(p[0] for p in pts), max(p[0] for p in pts)
    lo0, lo1 = min(p[1] for p in pts), max(p[1] for p in pts)
    k = math.cos(math.radians(51.51))
    bx, by, bw, bh = 50, 106, PW - 100, PH - 174
    sx = (bw - 70) / ((lo1 - lo0) * k); sy = (bh - 60) / (la1 - la0); s = min(sx, sy)
    ox = bx + (bw - (lo1 - lo0) * k * s) / 2; oy = by + (bh - (la1 - la0) * s) / 2
    P = lambda ll: (ox + (ll[1] - lo0) * k * s, oy + (ll[0] - la0) * s)
    c.setFillColor(HexColor('#fdfbf5')); c.setStrokeColor(NAVY); c.setLineWidth(1.4)
    c.rect(bx, by, bw, bh, stroke=1, fill=1)
    c.setLineWidth(0.5); c.rect(bx + 4, by + 4, bw - 8, bh - 8, stroke=1, fill=0)
    c.saveState(); p = c.beginPath(); p.rect(bx + 4, by + 4, bw - 8, bh - 8); c.clipPath(p, stroke=0)
    # lines
    for l in LINES:
        path = l['route'] or [s['ll'] for s in l['stations']]
        col = HexColor(l['color'])
        c.setStrokeColor(HexColor('#fdfbf5')); c.setLineWidth(7.5); c.setDash()
        p = c.beginPath(); p.moveTo(*P(path[0]))
        for q in path[1:]: p.lineTo(*P(q))
        c.drawPath(p, stroke=1, fill=0)
        c.setStrokeColor(col); c.setLineWidth(4.2)
        c.drawPath(p, stroke=1, fill=0)
    c.restoreState()
    # stations
    done = set()
    for l in LINES:
        for i, st in enumerate(l['stations']):
            nm = name(st)
            x, y = P(st['ll'])
            xch = len(served[nm]) > 1
            c.setStrokeColor(NAVY); c.setFillColor(HexColor('#ffffff')); c.setLineWidth(1.3 if xch else 1)
            c.circle(x, y, 4.6 if xch else 3.2, stroke=1, fill=1)
            if nm in done: continue
            done.add(nm)
            c.setFillColor(NAVY); c.setFont('Type', 8.4)
            tw = pdfmetrics.stringWidth(nm, 'Type', 8.4)
            side = SIDE.get(nm, 't')
            tx, ty = {'r': (x + 8, y - 3), 'l': (x - 8 - tw, y - 3), 't': (x - tw / 2, y + 8), 'b': (x - tw / 2, y - 15), 'br': (x + 5, y - 15), 'bl': (x - 5 - tw, y - 15)}[side]
            tx = min(max(tx, bx + 8), bx + bw - 8 - tw)
            c.drawString(tx, ty, nm)
    # hand-written note on the withdrawn line
    l4 = next(l for l in LINES if l['id'] == 'l4')
    x, y = P(l4['stations'][3]['ll'])
    c.setStrokeColor(Color(*RED, alpha=0.8)); c.setLineWidth(1.4)
    c.line(x - 40, y - 26, x + 10, y + 26); c.line(x - 34, y + 22, x + 4, y - 22)
    doc.type(x - 150, y - 40, 'Withdrawn 1985', size=9.5, ink=RED)
    # caption and key
    doc.type(bx, by + bh + 18, 'PLATE 1.  THE PROPOSED NETWORK', bold=True)
    doc.type(bx + bw - 13 * 6.9, by + bh + 18, 'Not to scale')
    ky, kx = by - 20, bx
    for i, l in enumerate(LINES):
        c.setStrokeColor(HexColor(l['color'])); c.setLineWidth(4.2); c.line(kx, ky + 3, kx + 18, ky + 3)
        doc.type(kx + 24, ky, f"{l['short'].replace('Line ', '')}  {l['name']}", size=8.5)
        kx += bw / 4
        if i % 4 == 3: ky, kx = ky - 13, bx
    c.setStrokeColor(NAVY); c.setFillColor(HexColor('#ffffff')); c.setLineWidth(1.3)
    c.circle(kx + 11, ky + 4, 4.6, stroke=1, fill=1)
    doc.type(kx + 28, ky, 'Interchange station', size=9.5)


# ---------- cover ----------
def draw_cover(d):
    c = d.c
    OUTER, SHEET, BAND, CARD = HexColor('#1b231e'), HexColor('#efe9dc'), HexColor('#e6dfcf'), HexColor('#f6f2e8')
    INKC, SOFT, RULE, REDC = HexColor('#1f2427'), HexColor('#4f5559'), HexColor('#cbc2ae'), HexColor('#b0362a')
    c.setFillColor(OUTER); c.rect(0, 0, W, H, stroke=0, fill=1)
    m = 22; x0, x1, y0, y1 = m, W - m, m, H - m
    c.setFillColor(SHEET); c.rect(x0, y0, x1 - x0, y1 - y0, stroke=0, fill=1)
    L, R = x0 + 26, x1 - 26
    def mono(x, y, t, size=7.8, col=SOFT, font='Mono', right=False, spacing=0.4):
        c.setFillColor(col); c.setFont(font, size)
        tw = pdfmetrics.stringWidth(t, font, size) + spacing * (len(t) - 1)
        to = c.beginText(x - tw if right else x, y); to.setCharSpace(spacing); to.textLine(t); c.drawText(to)
    def hline(y): c.setStrokeColor(RULE); c.setLineWidth(0.8); c.line(x0, y, x1, y)
    # top bar
    top = y1 - 18
    c.drawImage(f'{ASSETS}/logo.png', L, top - 44, 66, 40.7, mask='auto')
    t = c.beginText(L + 78, top - 21); t.setFont('JostB', 16); t.setCharSpace(3.2); t.setFillColor(HexColor('#162447')); t.textLine('LONDON'); c.drawText(t)
    t = c.beginText(L + 78, top - 39); t.setFont('Jost', 13.4); t.setCharSpace(3.4); t.setFillColor(HexColor('#c8372d')); t.textLine('MONORAIL'); c.drawText(t)
    bw, bh = 150, 26; bx, by = R - bw, top - 38
    c.setFillColor(INKC); c.roundRect(bx + 2, by - 2, bw, bh, 6, stroke=0, fill=1)
    c.setFillColor(CARD); c.setStrokeColor(INKC); c.setLineWidth(1.6); c.roundRect(bx, by, bw, bh, 6, stroke=1, fill=1)
    c.setFillColor(INKC); c.setFont('CondB', 11.5); c.drawCentredString(bx + bw / 2, by + 9, 'LONDONMONORAIL.CO.UK')
    # band
    band_top = top - 62
    c.setFillColor(BAND); c.rect(x0, band_top - 24, x1 - x0, 24, stroke=0, fill=1); hline(band_top); hline(band_top - 24)
    mono(L, band_top - 15.5, 'EST. 1964 \u00b7 LONDON MONORAIL BOARD')
    mono(R, band_top - 15.5, 'REPORT No. 1', right=True, font='MonoM', col=INKC)
    # headline block
    y = band_top - 58
    mono(L, y, 'LONDON MONORAIL BOARD \u2022 FEASIBILITY STUDY', size=8.5)
    c.setFillColor(INKC); c.setFont('Cond', 50)
    c.drawString(L, y - 50, 'PROPOSED MONORAIL'); c.drawString(L, y - 98, 'FOR CENTRAL LONDON.')
    c.setFillColor(INKC); c.setFont('Body', 12)
    for i, t in enumerate(['Proposals for an elevated railway above the main roads of London, joining',
                           'the Barbican, the City and the West End, to be built between 1964 and 1990.']):
        c.drawString(L, y - 126 - i * 17, t)
    # red label, like the site's button
    ly = y - 182
    lw = pdfmetrics.stringWidth('PRESENTED TO THE MINISTER OF TRANSPORT', 'BodyB', 9.5) + 34
    c.setFillColor(REDC); c.roundRect(L, ly, lw, 24, 3, stroke=0, fill=1)
    c.setFillColor(HexColor('#ffffff')); c.setFont('BodyB', 9.5); c.drawString(L + 13, ly + 8.5, 'PRESENTED TO THE MINISTER OF TRANSPORT')
    mono(L + lw + 16, ly + 8.5, 'MARCH 1964', size=9, col=INKC, font='MonoM')
    # plate 042
    iy1 = ly - 22; iy0 = y0 + 118
    c.setFillColor(BAND); c.rect(x0, iy0 - 8, x1 - x0, iy1 - iy0 + 16, stroke=0, fill=1); hline(iy1 + 8); hline(iy0 - 8)
    from reportlab.lib.utils import ImageReader
    img = ImageReader(f'{ASSETS}/plate-042.jpg'); iw, ih = img.getSize()
    cap_y = iy0; iy0 = iy0 + 26
    bw, bh = x1 - x0 - 20, iy1 - iy0
    sc = max(bw / iw, bh / ih); dw, dh = iw * sc, ih * sc
    c.saveState(); p = c.beginPath(); p.rect(x0 + 10, iy0, bw, bh); c.clipPath(p, stroke=0)
    c.drawImage(img, x0 + 10 + (bw - dw) / 2, iy0 + (bh - dh) / 2, dw, dh); c.restoreState()
    c.setStrokeColor(RULE); c.setLineWidth(0.8); c.rect(x0 + 10, iy0, bw, bh)
    cap = 'PLATE 042. ELEVATED ROUTE THROUGH THE BARBICAN ESTATE, 1964 REPORT'
    cw = pdfmetrics.stringWidth(cap, 'Mono', 7.6) + 0.4 * len(cap) + 16
    c.setFillColor(CARD); c.setStrokeColor(INKC); c.setLineWidth(0.8); c.rect(x0 + 10, cap_y + 2, cw, 17, stroke=1, fill=1)
    mono(x0 + 18, cap_y + 7.5, cap, size=7.6, col=INKC)
    d.stamp(R - 58, iy1 - 34, ['RECEIVED', '14 MAR 1964'], angle=8, size=9.5)
    # three points
    py = cap_y - 34
    for i, (n, t) in enumerate([('01 /', 'NINE ELEVATED LINES'), ('02 /', 'BARBICAN INTERCHANGE'), ('03 /', 'STREETS OVERHEAD')]):
        px = L + i * (R - L) / 3
        if i:
            c.setStrokeColor(RULE); c.line(px - 12, py - 16, px - 12, py + 10)
        mono(px, py, n, size=8); mono(px, py - 12, t, size=8)
    # foot bar
    c.setFillColor(BAND); c.rect(x0, y0, x1 - x0, 30, stroke=0, fill=1); hline(y0 + 30)
    mono(L, y0 + 11.5, 'PRINTED FOR THE LONDON MONORAIL BOARD \u00b7 LONDON 1964', size=7.6)
    mono(R, y0 + 11.5, 'PRICE 2s. 6d. NET', size=7.6, right=True, col=INKC, font='MonoM')

# ---------- the report ----------
def build(path, toc):
    d = Doc(path, toc)
    c = d.c
    # cover, in the style of the website
    d.page = 1
    draw_cover(d)

    # letter of transmittal
    d.new_page()
    d.type(LEFT + 260, d.y, 'London Monorail Board,'); d.gap()
    d.type(LEFT + 260, d.y, 'Aldersgate Street,'); d.gap()
    d.type(LEFT + 260, d.y, 'London, E.C.1.'); d.gap(2)
    d.type(LEFT + 260, d.y, '2nd March, 1964.'); d.gap(3)
    d.type(LEFT, d.y, 'The Rt. Hon. the Minister of Transport.'); d.gap(2.5)
    d.type(LEFT, d.y, 'Sir,'); d.gap(1.6)
    for t in [
        "I have the honour to submit the first Report of the London Monorail Board, setting out proposals for "
        "an elevated railway of the straddle type for the central area of London, to be built in stages "
        "between 1964 and 1990.",
        "The Board has kept in view throughout the great example of 1863, when London gave the world its "
        "first underground railway, and the work now in hand at the Barbican, where the City is building a "
        "new level of streets in the air. It believes the time has come to build upward as boldly as our "
        "predecessors built down.",
        "The routes proposed follow the main roads, so that the columns may stand on pavements and central "
        "reservations, and the beam pass above the traffic without the demolition of property. Detailed "
        "surveys of each route are given in Part III.",
        "I am, Sir, your obedient Servant,"]:
        d.para(t, numbered=False)
    d.gap(2.5)
    d.type(LEFT + 260, d.y, 'Chairman.'); d.underline(LEFT + 200, d.y + 22, 22)

    # contents
    d.new_page()
    d.heading('Contents')
    rows = [('Part I', 'Introduction', 'p1'), ('Part II', 'The proposed network', 'p2'),
            ('', 'Plate 1. The proposed network', 'plate'), ('Part III', 'Schedule of routes', 'p3'),
            ('Part IV', 'The Barbican and the high walks', 'p4'), ('Part V', 'Engineering principles', 'p5'),
            ('Part VI', 'Summary of recommendations', 'p6'),
            ('Appendix', 'Notes from the history of the Underground', 'app')]
    for a, b, k in rows:
        pg = str(toc.get(k, '0'))
        d.type(LEFT, d.y, a); d.type(LEFT + 72, d.y, b)
        dots = '.' * max(2, CPL - 10 - len(b) - len(pg) - 2)
        d.type(LEFT + 72 + (len(b) + 1) * 6.9, d.y, dots, ink=(0.5, 0.5, 0.55))
        d.type(LEFT + (CPL - len(pg)) * 6.9, d.y, pg)
        d.gap(1.5)

    # Part I
    d.new_page()
    d.heading('Part I.  Introduction', 'p1')
    for t in [
        "The traffic of central London has grown beyond the capacity of its streets. Omnibuses and private "
        "cars move at little more than walking pace at the busiest hours, and the Underground, for all its "
        "achievements, cannot be extended beneath the City without great cost and many years of disturbance.",
        "The Board was asked to consider whether a railway carried on a single beam above the main roads "
        "might relieve the streets at a fraction of the cost of new tube railways. Systems of this kind are "
        "already at work abroad, and the Board's members have inspected examples on the Continent and in "
        "America.",
        "The Board is satisfied that such a railway is practicable in London, provided it keeps to the wide "
        "main roads, and recommends a network of nine lines, to be built in stages over the next quarter "
        "of a century. The lines are described in Part III and shown on Plate 1.",
        "Each line has been named for the older railway whose route it follows, so that the monorail may "
        "be seen as the next chapter in a story London began in 1863."]:
        d.para(t)

    # Part II
    d.heading('Part II.  The proposed network', 'p2')
    d.para("The network proposed comprises nine lines with a total length of about "
           f"{sum(miles(l) for l in LINES):.0f} route miles and {len(served)} stations, of which "
           f"{sum(1 for v in served.values() if len(v) > 1)} are interchanges between lines. Lines 1, 2 and 5 "
           "together form a ring round the central area, within which no point is more than a short walk "
           "from a station.")
    d.need(LEAD * 9)
    d.type(LEFT, d.y, 'Line  Title              From - To                       Miles', bold=True)
    d.underline(LEFT, d.y, 61); d.gap(1.4)
    for l in LINES:
        st = l['stations']
        tt = f"{name(st[0])} - {name(st[-1])}"
        row = f"{l['short'].replace('Line ', ''):<6}{l['name']:<19}{tt[:31]:<32}{miles(l):>4.1f}"
        d.type(LEFT, d.y, row); d.gap()
    d.gap(0.6)
    d.type(LEFT + 51 * 6.9, d.y, f"Total {sum(miles(l) for l in LINES):>4.1f}", bold=True); d.gap(2)
    d.para("The routes have been surveyed street by street. At every 33 ft along each route the Board's "
           "surveyors have measured the distance from the beam to the nearest building, and the results are "
           "given for each line in Part III.")

    plate(d)

    # Part III
    d.new_page()
    d.heading('Part III.  Schedule of routes', 'p3')
    for l in LINES:
        st = l['stations']
        d.need(LEAD * 12)
        d.sub(f"{l['short']}.  {l['name']}  ({name(st[0])} to {name(st[-1])})")
        top_y, top_page = d.y, d.page
        d.para(TEXT[l['id']])
        if l['id'] == 'l4':
            d.para("NOTE ADDED 1985. Proposal withdrawn. The London Docklands Development Corporation has "
                   "adopted a light railway for this corridor, to use the old Blackwall viaduct. File closed.",
                   numbered=False, ink=RED, indent=4)
        d.need(LEAD * (len(st) + 3))
        d.type(LEFT, d.y, 'No.  Station                    Notes', bold=True); d.underline(LEFT, d.y, 56); d.gap(1.3)
        for i, s in enumerate(st):
            nm = name(s)
            others = [x for x in served[nm] if x != l['short'].replace('Line ', '')]
            note = NOTES[l['id']][i] + (f" Change for Line{'s' if len(others) > 1 else ''} {' and '.join(others)}." if others else '')
            wrapped = textwrap.wrap(note, CPL - 32)
            d.type(LEFT, d.y, f"{i + 1:>2}.  {nm}")
            for j, w in enumerate(wrapped):
                d.type(LEFT + 32 * 6.9, d.y, w)
                d.gap()
        d.gap(0.5)
        S = l['stats']
        d.need(LEAD * 5)
        stats_y, stats_page = d.y, d.page
        d.type(LEFT, d.y, f"Length about {miles(l):.1f} miles.  Clearance to nearest building:"); d.gap()
        d.type(LEFT + 4 * 6.9, d.y, f"33 ft or more ............ {S['clear']:>3} per cent"); d.gap()
        d.type(LEFT + 4 * 6.9, d.y, f"13 ft to 33 ft ........... {S['amber']:>3} per cent"); d.gap()
        d.type(LEFT + 4 * 6.9, d.y, f"under 13 ft .............. {S['red']:>3} per cent", ink=RED if S['red'] else INK)
        d.gap(2.2)
        if l['id'] == 'l4' and d.page == stats_page:
            d.stamp(W - 130, stats_y - 20, ['WITHDRAWN', '1985'], angle=-9, size=13)
    d.para("Where the clearance falls below 13 ft the Board proposes either the setting back of frontages "
           "when the buildings concerned are next rebuilt, or local deviations of the beam into the "
           "carriageway.")

    # Part IV
    d.heading('Part IV.  The Barbican and the high walks', 'p4')
    for t in [
        "Since the war the Corporation of the City of London has adopted the policy, first set out in 1947, "
        "of a second level of footways above the streets, to be provided as each new building goes up. "
        "Footbridges and high walks are already open on London Wall.",
        "At the Barbican, to designs by Chamberlin, Powell and Bon, a whole new quarter is being built on "
        "this principle, with three towers, terraces of flats, a lake and walkways at podium level, all "
        "clear of the traffic below.",
        "The Board proposes that the monorail should take up the same idea. Line 3, The Highwalk Line, is "
        "named for the City's walkways, and its station at the Barbican will open directly on to them, so "
        "that a passenger may travel from the river to Old Street without once crossing a road."]:
        d.para(t)

    # Part V
    d.heading('Part V.  Engineering principles', 'p5')
    for head, t in [
        ('Wide, straight streets.', "A train on a beam cannot turn as sharply as a tramcar, and the routes "
         "therefore keep to the main roads: the Marylebone Road and Euston Road, King's Cross Road, "
         "Farringdon Road and the Embankment."),
        ('Headroom.', "A London double-deck omnibus stands about 14 ft 6 in high, and road bridges commonly "
         "allow some 17 ft. The underside of the beam shall nowhere be less than 20 ft above the road."),
        ('Columns.', "Columns shall stand on pavements or central reservations, at intervals of about 100 ft, "
         "and never in the middle of a junction."),
        ('Stations.', "Stations shall be raised platforms reached by stairs and escalators, and where "
         "possible joined to the high walks and to the Underground below.")]:
        d.need(LEAD * 4)
        d.para(head.upper() + '  ' + t)

    # Part VI
    d.heading('Part VI.  Summary of recommendations', 'p6')
    for t in [
        "That an elevated railway of the straddle-beam type be adopted for central London.",
        "That Line 1, The 1863 Line, be built first, from Paddington to Liverpool Street, with an "
        "extension by Aldgate to Tower Hill.",
        "That Lines 2, 3, 4 and 5 follow in that order, and Lines 6 to 9 thereafter, as funds allow, the whole to be complete by 1990.",
        "That the City Corporation be invited to join the stations of Line 3 to its high walks.",
        "That the Board be constituted a permanent body to build and work the railway."]:
        d.para(t)

    # Appendix
    d.new_page()
    d.heading('Appendix.  Notes from the history of the Underground', 'app')
    d.para("The following notes were prepared for the Board's members and are reproduced here for the "
           "general reader.", numbered=False)
    seen = set()
    for l in LINES:
        for h in hist.get(l['id'], []):
            if not h['year'].isdigit() or int(h['year']) > 1964 or h['title'] in seen or 'Canary Wharf' in h['text'] or any(int(y) > 1964 for y in re.findall(r'\b(1[89]\d\d|20\d\d)\b', h['text'])): continue
            seen.add(h['title'])
            d.need(LEAD * 5)
            d.type(LEFT, d.y, h['year'], bold=True); d.type(LEFT + 8 * 6.9, d.y, h['title'].upper(), bold=True)
            d.gap(1.2)
            text = h['text'].replace('Charing Cross (now Embankment)', 'Charing Cross')
            for ln in textwrap.wrap(text, CPL - 8):
                d.need(LEAD); d.type(LEFT + 8 * 6.9, d.y, ln); d.gap()
            d.gap(0.8)

    # colophon at the foot of the last page
    d.need(LEAD * 5)
    c.setFillColorRGB(0.45, 0.47, 0.52); c.setFont('Type', 7)
    c.drawString(LEFT, 46, 'Fan fiction, written in 2026. The London Monorail Board never existed. Not connected to, or endorsed by,')
    c.drawString(LEFT, 37, 'Transport for London. Route surveys from OpenStreetMap data (c) OpenStreetMap contributors. londonmonorail.co.uk')
    c.showPage(); c.save()
    return d.found

toc = build('/tmp/pass1.pdf', {})
build(OUT, toc)
print(toc)
