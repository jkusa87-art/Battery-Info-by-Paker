/* Dopasowanie zawartości ekranu głównego do wysokości okna: skaluje, zamiast przewijać (do 60 %). */
(function () {
  'use strict';
  var home = document.getElementById('home'); if (!home) return;
  var raf = 0;
  function fit() {
    raf = 0;
    home.style.zoom = '';
    if (home.hidden || home.offsetParent === null) return;
    var ad = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--paker-ad-h')) || 0;
    var avail = window.innerHeight - home.getBoundingClientRect().top - ad, nat = home.scrollHeight;
    if (nat > avail && avail > 0) home.style.zoom = String(Math.max(0.6, avail / nat));
  }
  function later() { if (!raf) raf = requestAnimationFrame(fit); }
  window.addEventListener('resize', later);
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
  new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  later();
})();
