// Once the main bar sticks to the top of the window it slims down to the menu alone.
(() => {
  const strip = document.querySelector('.beam-strip'), bar = document.querySelector('.navbar');
  if (!strip || !bar || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => bar.classList.toggle('stuck', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(strip);
})();
