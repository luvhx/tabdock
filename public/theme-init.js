(function () {
  try {
    var root = document.documentElement;
    var theme = null;
    var vars = {};
    var cachedRaw = localStorage.getItem('tabdock.theme.applied.v1');

    if (cachedRaw) {
      var cached = JSON.parse(cachedRaw);
      if (cached && (cached.theme === 'light' || cached.theme === 'dark')) {
        theme = cached.theme;
        vars = cached.vars || {};
      }
    }

    if (!theme) {
      var mode = 'auto';
      var preferenceRaw = localStorage.getItem('tabdock.theme.v1');
      if (preferenceRaw) {
        var preference = JSON.parse(preferenceRaw);
        if (preference && (preference.mode === 'light' || preference.mode === 'dark')) {
          mode = preference.mode;
        }
      }
      if (mode === 'auto') {
        mode = window.matchMedia
          ? window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : 'dark';
      }
      theme = mode;
    }

    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    Object.keys(vars).forEach(function (name) {
      if (name.indexOf('--') === 0 && typeof vars[name] === 'string') {
        root.style.setProperty(name, vars[name]);
      }
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f3f6fb' : '#070b14');
    }
  } catch (_error) {
    // Theme preferences are best-effort; the app will recover on boot.
  }
})();
