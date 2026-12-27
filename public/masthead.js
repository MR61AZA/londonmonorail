// Once the main bar sticks to the top of the window it slims down to the menu alone.
(() => {
  const strip = document.querySelector('.beam-strip'), bar = document.querySelector('.navbar');
  if (!strip || !bar || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => bar.classList.toggle('stuck', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(strip);
})();

// The unique view counter in the footer (functions/api/views.js). Each visitor is counted once.
// If the count cannot be had, the footer stays as it was.
(async () => {
  const foot = document.querySelector('.footbar'), fine = document.querySelector('p.fine');
  if (!foot) return;
  try {
    const reply = await fetch('/api/views', { method: navigator.webdriver ? 'GET' : 'POST' });
    if (!reply.ok) return;
    const { views } = await reply.json();
    if (!Number.isInteger(views) || views < 1) return;
    const line = document.createElement('span');
    line.textContent = `Unique views: ${views.toLocaleString('en-GB')}`;
    foot.append(line);
    if (fine) fine.append(' Each visitor is counted once, by a scrambled code. No cookies are used and no address is kept.');
  } catch { /* offline, or no counter here */ }
})();
