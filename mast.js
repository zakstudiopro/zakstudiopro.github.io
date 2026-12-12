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

  /* one floating WhatsApp button, desktop only, above the book button in the corner */
  if (!document.querySelector('.wa-fab')) {
    var waStyle = document.createElement('style');
    waStyle.textContent = '.wa-fab{position:fixed;right:24px;bottom:24px;z-index:965;display:inline-flex;width:56px;height:56px;border-radius:50%;background:#B3261E;color:#F6EFE0;border:2px solid #141414;box-shadow:0 8px 20px -10px rgba(20,20,20,.6);align-items:center;justify-content:center;text-decoration:none;transition:background 140ms ease,transform 140ms ease}'
      + '.wa-fab:hover,.wa-fab:focus-visible{background:#141414;color:#F6EFE0}'
      + '.wa-fab:focus-visible{outline:3px solid #93b4f2;outline-offset:3px}'
      + '.wa-fab svg{width:27px;height:27px;display:block}';
    document.head.appendChild(waStyle);
    var wa = document.createElement('a');
    wa.className = 'wa-fab';
    wa.href = 'https://api.whatsapp.com/send?phone=201016081474';
    wa.target = '_blank';
    wa.rel = 'noreferrer';
    wa.setAttribute('aria-label', 'Chat on WhatsApp / كلّمني على واتساب');
    wa.title = 'WhatsApp';
    wa.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="#F6EFE0"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23a8.19 8.19 0 0 1 8.24 8.24c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.87.85-.87 2.07s.89 2.4 1.02 2.56c.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29z"/></svg>';
    document.body.appendChild(wa);
    var wide = window.matchMedia('(min-width:900px)');
    var syncWa = function () { wa.style.display = wide.matches ? 'inline-flex' : 'none'; };
    syncWa();
    if (wide.addEventListener) wide.addEventListener('change', syncWa); else if (wide.addListener) wide.addListener(syncWa);
  }





})();
