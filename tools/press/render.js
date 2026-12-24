// Renders the invented press covers to PNG.
// Usage: node render.js FONTSOURCE_DIR OUT_DIR   (needs playwright)
// FONTSOURCE_DIR is node_modules/@fontsource holding tinos, old-standard-tt, playfair-display,
// league-gothic, anton and oswald (all SIL Open Font Licence, except Tinos: Apache 2.0).
const { chromium } = require('playwright'), path = require('path');
const [fonts, out] = process.argv.slice(2).map(p => path.resolve(p));
const F = [['Tinos', 'tinos', 400], ['Tinos', 'tinos', 700], ['Tinos', 'tinos', 400, 'italic'], ['Playfair', 'playfair-display', 900],
  ['Gothic', 'league-gothic', 400], ['Anton', 'anton', 400], ['Oswald', 'oswald', 500], ['Oswald', 'oswald', 700]];
(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  for (const n of ['evening-lantern-1973', 'earful-1995']) {
    const p = await b.newPage({ viewport: { width: 1500, height: 2000 }, deviceScaleFactor: 1.2 });
    await p.goto('file://' + path.join(__dirname, n + '.html'));
    await p.addStyleTag({ content: F.map(([f, d, w, s = 'normal']) => `@font-face{font-family:"${f}";font-weight:${w};font-style:${s};src:url("file://${fonts}/${d}/files/${d}-latin-${w}-${s}.woff2")}`).join('') });
    await p.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await document.fonts.ready; });
    const over = await p.evaluate(() => [...document.querySelectorAll('[data-fit]')].filter(e => e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2).map(e => `${e.className}: ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`));
    if (over.length) console.log(n, 'overflows:', over);
    await p.screenshot({ path: path.join(out, n + '.png') });
  }
  await b.close();
})();
