// Hidden way in: five quick taps on the logo open the live train times dashboard.
// A single tap still goes home, just after a short pause to see if more taps follow.
(() => {
  const logo = document.querySelector('a.brand'); if (!logo) return;
  let taps = 0, timer = null;
  logo.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // new tab etc: leave alone
    e.preventDefault(); taps++; clearTimeout(timer);
    if (taps >= 5) { location.href = 'https://dashboard.londonmonorail.co.uk/'; return; }
    timer = setTimeout(() => { if (taps === 1) location.href = logo.href; taps = 0; }, 450);
  });
})();
