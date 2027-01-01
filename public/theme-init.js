(function () {
  try {
    var root = document.documentElement;
    var theme = null;
    var vars = {};
    var customBackground = false;
    var glass = true;
    var cachedRaw =
      localStorage.getItem('tabquay.theme.applied.v1') ||
      localStorage.getItem('tabdock.theme.applied.v1');
    var preferenceRaw =
      localStorage.getItem('tabquay.theme.v1') || localStorage.getItem('tabdock.theme.v1');

    if (cachedRaw) {
      var cached = JSON.parse(cachedRaw);
      if (cached && (cached.theme === 'light' || cached.theme === 'dark')) {
        theme = cached.theme;
        vars = cached.vars || {};
        customBackground = cached.customBackground === true;
      }
      if (cached && typeof cached.glass === 'boolean') {
        glass = cached.glass;
      }
    }

    if (!theme) {
      var mode = 'auto';
      if (preferenceRaw) {
        var preference = JSON.parse(preferenceRaw);
        if (preference && (preference.mode === 'light' || preference.mode === 'dark')) {
          mode = preference.mode;
        }
        if (preference && typeof preference.glass === 'boolean') {
          glass = preference.glass;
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

    if (!customBackground && preferenceRaw) {
      var savedPreference = JSON.parse(preferenceRaw);
      var savedBackground = savedPreference && savedPreference.backgroundUrl;
      if (savedPreference && typeof savedPreference.glass === 'boolean') {
        glass = savedPreference.glass;
      }
      if (
        typeof savedBackground === 'string' &&
        savedBackground.length <= 2048 &&
        /^https?:\/\//i.test(savedBackground)
      ) {
        customBackground = true;
        vars['--custom-bg-image'] =
          'url(' + JSON.stringify(savedBackground) + ') center / cover no-repeat';
      }
    }

    root.dataset.theme = theme;
    root.dataset.glass = glass ? 'true' : 'false';
    root.style.colorScheme = theme;
    if (customBackground) {
      root.dataset.customBackground = 'true';
    }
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
