(function () {
  try {
    var raw = localStorage.getItem('tabdock.theme.applied.v1');
    if (!raw) {
      return;
    }
    var cached = JSON.parse(raw);
    if (!cached || (cached.theme !== 'light' && cached.theme !== 'dark')) {
      return;
    }
    var root = document.documentElement;
    root.dataset.theme = cached.theme;
    root.style.colorScheme = cached.theme;
    var vars = cached.vars || {};
    Object.keys(vars).forEach(function (name) {
      if (name.indexOf('--') === 0 && typeof vars[name] === 'string') {
        root.style.setProperty(name, vars[name]);
      }
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', cached.theme === 'light' ? '#f3f6fb' : '#070b14');
    }
  } catch (_error) {
    // Theme preferences are best-effort; the app will recover on boot.
  }
})();
