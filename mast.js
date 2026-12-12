/* P1-3: one-row mobile header with a menu button, and the bottom book bar only after scrolling */
(function () {
  var fabBtn = document.querySelector('.book-fab');
  if (fabBtn) {
    var lastY = window.scrollY, idle = null, away = false;
    var show = function () { if (away) { away = false; fabBtn.classList.remove('fab-away'); } };
    window.addEventListener('scroll', function () {
      var y = window.scrollY, d = y - lastY;
      if (d > 6 && y > 120) { if (!away) { away = true; fabBtn.classList.add('fab-away'); } }
      else if (d < -6) { show(); }
      lastY = y;
      clearTimeout(idle); idle = setTimeout(show, 600);
    }, { passive: true });
  }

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

  /* day / night switch: the icon shows the theme in use, a tap flips it */
  var ICON = {
    light: '<svg class="tb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4.1"/><path d="M12 2.9v2.5M12 18.6v2.5M2.9 12h2.5M18.6 12h2.5M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"/></svg>',
    dark: '<svg class="tb-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
  };
  var themeBtn = document.createElement('button');
  themeBtn.id = 'zs-theme-btn';
  themeBtn.className = 'theme-btn';
  themeBtn.type = 'button';

  function currentMode() {
    var m = document.documentElement.getAttribute('data-theme-mode');
    return (m === 'light' || m === 'dark') ? m : 'auto';
  }
  function systemDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function applyTheme(theme, mode) {
    var dark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-theme-mode', mode);
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', dark ? 'Night mode on. Switch to day.' : 'Day mode on. Switch to night.');
    themeBtn.title = dark ? 'Night' : 'Day';
    themeBtn.innerHTML = dark ? ICON.dark : ICON.light;
  }
  function setTheme(theme, remember) {
    applyTheme(theme, theme);
    if (remember) { try { localStorage.setItem('zs-theme', theme); } catch (e) {} }
  }
  /* before anyone taps, the page's own script has already resolved the device default */
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', currentMode());
  themeBtn.addEventListener('click', function () {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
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





})();
