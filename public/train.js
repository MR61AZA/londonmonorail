// The monorail in the header stops above the menu option you are on. When you change
// page it starts from the last page's option and glides along the beam to the new one.
(() => {
  const strip = document.querySelector('.beam-strip'), train = strip && strip.querySelector('.train');
  if (!train) return;
  const links = [...document.querySelectorAll('.navbar nav a')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // Read once: on the home page the menu marks change as you scroll, and the train should not follow them.
  const here = (links.find(a => a.getAttribute('aria-current') === 'page') || { pathname: 'home' }).pathname;
  const KEY = 'lm-train';
  let run = null;

  // Distance along the beam, in pixels, for a menu option or for the home page.
  function place(stop) {
    const beam = strip.getBoundingClientRect(), length = train.offsetWidth;
    const above = a => {
      const r = a.getBoundingClientRect();
      return Math.max(0, Math.min(beam.width - length, r.left + r.width / 2 - beam.left - length / 2));
    };
    const link = links.find(a => a.pathname === stop);
    if (link) return above(link);
    // Home waits at the left end, or part way off it where the first option is already there (phones).
    return above(links[0]) < length / 4 ? -length * .42 : 0;
  }
  const at = x => `translateX(${x.toFixed(1)}px)`;
  const park = () => { train.style.transform = at(place(here)); };

  function arrive() {
    let last = null;
    try { last = sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, here); } catch (e) { /* storage off: no glide */ }
    if (run) run.cancel();
    run = null;
    park();
    if (!last || last === here || calm.matches || !train.animate) return;
    const from = place(last), to = place(here), far = Math.abs(to - from) / strip.offsetWidth;
    run = train.animate([{ transform: at(from) }, { transform: at(to) }],
      { duration: 650 + 650 * Math.min(1, far), delay: 120, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'backwards' });
    // Hold at the last stop until the picture is ready to draw.
    if (train.decode) { const r = run; r.pause(); train.decode().catch(() => {}).then(() => { if (r === run) r.play(); }); }
  }

  arrive();
  addEventListener('pageshow', e => { if (e.persisted) arrive(); });   // back and forward
  addEventListener('resize', park);
  if (document.fonts) document.fonts.ready.then(park);                 // the menu shifts slightly when its font loads
})();
