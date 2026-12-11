/* P1-3: one-row mobile header with a menu button, and the bottom book bar only after scrolling */
(function () {
  var h = document.querySelector('header.mast');
  if (!h) return;
  var inner = h.querySelector('.mast-in') || h.querySelector('.mast-navrow') || h;
  var mini = h.querySelector('.mast-mini');
  if (inner && mini && !inner.querySelector('.mast-burger')) {
    mini.id = 'mast-menu';
    var btn = document.createElement('button');
    btn.className = 'mast-burger';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'mast-menu');
    btn.innerHTML = '<span></span><span></span><span></span>';
    inner.appendChild(btn);
    var close = function () {
      h.classList.remove('menu-open');
      btn.setAttribute('aria-expanded', 'false');
    };
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = h.classList.toggle('menu-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    mini.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  var sb = document.querySelector('.sticky-book');
  if (sb) {
    var upd = function () {
      var on = window.scrollY > 8; sb.classList.toggle('sb-on', on); document.body.classList.toggle('sb-shown', on);
    };
    upd();
    window.addEventListener('scroll', upd, { passive: true });
  }
})();
