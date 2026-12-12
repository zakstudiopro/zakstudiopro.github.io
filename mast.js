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

  /* day / night switch: Auto, Day, Night */
  var MODES = ['auto', 'light', 'dark'];
  var LABEL = { auto: 'Auto', light: 'Day', dark: 'Night' };
  var ICON = { auto: '\u25D0', light: '\u2600', dark: '\u263E' };
  var themeBtn = document.createElement('button');
  themeBtn.id = 'zs-theme-btn';
  themeBtn.className = 'theme-btn';
  themeBtn.type = 'button';

  function currentMode() {
    var m = document.documentElement.getAttribute('data-theme-mode');
    return MODES.indexOf(m) >= 0 ? m : 'auto';
  }
  function systemDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme(theme, mode) {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-theme-mode', mode);
    themeBtn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', 'Colour theme: ' + LABEL[mode] + '. Switch to ' + LABEL[MODES[(MODES.indexOf(mode) + 1) % 3]] + '.');
    themeBtn.title = 'Colour theme: ' + LABEL[mode];
    themeBtn.innerHTML = '<span aria-hidden="true">' + ICON[mode] + '</span><span class="tb-txt">' + LABEL[mode] + '</span>';
  }
  function setMode(mode, remember) {
    var theme = mode === 'auto' ? (systemDark() ? 'dark' : 'light') : mode;
    applyTheme(theme, mode);
    if (remember) { try { localStorage.setItem('zs-theme', mode); } catch (e) {} }
  }
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light', currentMode());
  themeBtn.addEventListener('click', function () {
    var next = MODES[(MODES.indexOf(currentMode()) + 1) % 3];
    setMode(next, true);
  });

  /* ambient light, only in Auto and only where the browser offers it */
  var sensor = null, lastLux = null;
  function stopSensor() { if (sensor) { try { sensor.stop(); } catch (e) {} sensor = null; } }
  function startSensor() {
    if (currentMode() !== 'auto' || sensor || !('AmbientLightSensor' in window)) return;
    try {
      sensor = new window.AmbientLightSensor({ frequency: 1 });
      sensor.addEventListener('reading', function () {
        if (currentMode() !== 'auto') return;
        lastLux = sensor.illuminance;
        var dark = document.documentElement.getAttribute('data-theme') === 'dark';
        if (!dark && lastLux < 40) applyTheme('dark', 'auto');
        else if (dark && lastLux > 80) applyTheme('light', 'auto');
      });
      sensor.addEventListener('error', function () { stopSensor(); });
      sensor.start();
    } catch (e) { sensor = null; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopSensor(); else startSensor();
  });
  startSensor();

  var brandRow = document.querySelector('.mast-in') || document.querySelector('.mast') || document.querySelector('.mast-navrow');
  if (brandRow) brandRow.appendChild(themeBtn);

  var fab = document.querySelector('.book-fab');
  if (fab) {
    var lastY = window.scrollY, idle = null;
    var wake = function () { fab.classList.remove('fab-quiet'); };
    window.addEventListener('scroll', function () {
      var y = window.scrollY;
      if (y > lastY + 8) fab.classList.add('fab-quiet');
      else if (y < lastY - 8) wake();
      lastY = y;
      clearTimeout(idle); idle = setTimeout(wake, 700);
    }, { passive: true });
  }

  var fabEl = document.querySelector('.book-fab');
  if (fabEl && 'IntersectionObserver' in window) {
    var seen = [];
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var i = seen.indexOf(e.target);
        if (e.isIntersecting && i < 0) seen.push(e.target);
        if (!e.isIntersecting && i >= 0) seen.splice(i, 1);
      });
      fabEl.classList.toggle('fab-hidden', seen.length > 0);
    }, { rootMargin: '-40px 0px -40px 0px' });
    [].slice.call(document.querySelectorAll('#demo-video, .headliner-media, #clients .acts, video')).forEach(function (el) { io.observe(el); });
  }

  var fabEl2 = document.querySelector('.book-fab');
  if (fabEl2) {
    var anyActiveUnder = function () {
      var f = fabEl2.getBoundingClientRect();
      var hit = false;
      var list = document.querySelectorAll('a,button,input,select,textarea,[role="button"]');
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (e === fabEl2 || fabEl2.contains(e)) continue;
        var r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.bottom < f.top || r.top > f.bottom || r.right < f.left || r.left > f.right) continue;
        hit = true; break;
      }
      fabEl2.classList.toggle('fab-hidden', hit);
    };
    window.addEventListener('scroll', anyActiveUnder, { passive: true });
    window.addEventListener('resize', anyActiveUnder);
    window.addEventListener('load', anyActiveUnder);
    setTimeout(anyActiveUnder, 200);
    setTimeout(anyActiveUnder, 700);
    setTimeout(anyActiveUnder, 1500);
    setTimeout(anyActiveUnder, 3000);
    setInterval(anyActiveUnder, 700);
  }
})();
