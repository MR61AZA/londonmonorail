// Full-screen picture viewer for every page: tap a picture to open it, swipe or use the
// arrows to move through the others in the same group, X (or Esc) to close.
// Groups: pictures inside an element with data-lb-group belong to that group; the rest of
// the page is one group. Add data-nolb to a picture to leave it out. Pictures that link to
// another page (not to an image) keep their link.
(() => {
  if (!window.HTMLDialogElement) return;
  const isImg = h => /\.(jpe?g|png|webp|gif|avif)(\?.*)?$/i.test(h || '');
  const skip = 'header, nav, footer, .brand, .masthead, .footbar, .lb, [data-nolb]';
  const items = [];
  document.querySelectorAll('main img, .page img, body > section img, article img').forEach(img => {
    if (items.some(it => it.img === img) || img.closest(skip) || /\.svg(\?|$)/i.test(img.getAttribute('src') || '')) return;
    const a = img.closest('a');
    if (a && !isImg(a.getAttribute('href')) && !img.dataset.full) return;   // a link to another page: leave it alone
    items.push({ img, a, group: (img.closest('[data-lb-group]') || {}).dataset?.lbGroup || 'page' });
  });
  if (!items.length) return;

  const full = it => {
    if (it.img.dataset.full) return it.img.dataset.full;
    if (it.a && isImg(it.a.getAttribute('href'))) return it.a.getAttribute('href');
    let best = it.img.currentSrc || it.img.src, bw = 0;
    const src = it.img.closest('picture')?.querySelector('source[srcset]');
    (src ? src.getAttribute('srcset') : it.img.getAttribute('srcset') || '').split(',').forEach(c => {
      const [u, w] = c.trim().split(/\s+/); const n = parseInt(w) || 0; if (u && n > bw) { bw = n; best = u; } });
    const plain = it.img.getAttribute('src'); return bw && bw < (it.img.naturalWidth || 0) ? plain : best;
  };
  const caption = it => {
    const fc = it.img.closest('figure')?.querySelector('figcaption');
    if (fc) return [...fc.cloneNode(true).childNodes];
    return [document.createTextNode(it.img.alt || '')];
  };

  const dlg = document.createElement('dialog');
  dlg.className = 'lb'; dlg.setAttribute('aria-label', 'Picture viewer');
  dlg.innerHTML = '<div class="lb-wrap"><img alt=""><p class="lb-cap"></p></div><span class="lb-count"></span>' +
    '<button class="x" type="button" aria-label="Close">&times;</button>' +
    '<button class="prev" type="button" aria-label="Previous picture">&larr;</button>' +
    '<button class="next" type="button" aria-label="Next picture">&rarr;</button>';
  document.body.appendChild(dlg);
  const big = dlg.querySelector('.lb-wrap img'), cap = dlg.querySelector('.lb-cap'), count = dlg.querySelector('.lb-count');
  let set = [], i = 0;
  const show = n => {
    i = (n + set.length) % set.length; const it = set[i];
    big.src = full(it); big.alt = it.img.alt || '';
    cap.replaceChildren(...caption(it));
    count.textContent = (i + 1) + ' / ' + set.length;
    dlg.classList.toggle('single', set.length < 2);
  };
  const open = it => { set = items.filter(x => x.group === it.group); show(set.indexOf(it)); dlg.showModal(); };

  items.forEach(it => {
    it.img.classList.add('lb-zoom');
    const target = it.a || it.img;
    if (!it.a) { it.img.tabIndex = 0; it.img.setAttribute('role', 'button'); }
    target.addEventListener('click', e => { e.preventDefault(); open(it); });
    if (!it.a) it.img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(it); } });
  });
  dlg.querySelector('.x').onclick = () => dlg.close();
  dlg.querySelector('.prev').onclick = () => show(i - 1);
  dlg.querySelector('.next').onclick = () => show(i + 1);
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.classList.contains('lb-wrap')) dlg.close(); });
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(i - 1); if (e.key === 'ArrowRight') show(i + 1); });
  let x0 = null, y0 = null;
  dlg.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  dlg.addEventListener('touchend', e => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(i + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) dlg.close();   // swipe down to close
  });
})();
