/* P1-3: one-row mobile header with a menu button, and the bottom book bar only after scrolling */
(function () {
  var h = document.querySelector('header.mast');
  var inner = h ? (h.querySelector('.mast-in') || h.querySelector('.mast-navrow') || h) : null;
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
    themeBtn.innerHTML = (theme === 'dark'
      ? '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M20.7 14.3A8.5 8.5 0 0 1 9.7 3.3a8.5 8.5 0 1 0 11 11z"/></svg>'
      : '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="4.4" fill="currentColor"/><g stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 2.6v2.4M12 19v2.4M2.6 12h2.4M19 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"/></g></svg>');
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




  var fabHit = document.querySelector('.book-fab');
  if (fabHit) {
    var pending = false;
    var checkFab = function () {
      pending = false;
      var r = fabHit.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var els = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      var blocked = false;
      for (var i = 0; i < els.length; i++) {
        var e = els[i];
        if (e === fabHit || fabHit.contains(e) || e.closest('.book-fab')) continue;
        if (/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) { blocked = true; break; }
        if (e.getAttribute && (e.getAttribute('role') === 'button' || e.hasAttribute('onclick'))) { blocked = true; break; }
        if (e.textContent && e.textContent.trim()) { blocked = true; break; }
      }
      fabHit.classList.toggle('fab-hidden', blocked);
    };
    var queueFab = function () { if (!pending) { pending = true; requestAnimationFrame(checkFab); } };
    window.addEventListener('scroll', queueFab, { passive: true });
    window.addEventListener('resize', queueFab);
    window.addEventListener('load', queueFab);
    setInterval(queueFab, 600);
    setTimeout(queueFab, 200);
    setTimeout(queueFab, 1000);
  }
})();
