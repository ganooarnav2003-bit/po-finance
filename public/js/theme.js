(function () {
  var ORDER = ['light', 'dark', 'auto'];
  var ICON = { light: '☀️', dark: '🌙', auto: '🖥️' };
  var LABEL = { light: 'Light', dark: 'Dark', auto: 'Auto' };

  function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function applyTheme(pref) {
    var applied = pref === 'auto' ? (systemPrefersDark() ? 'dark' : 'light') : pref;
    document.documentElement.setAttribute('data-theme', applied);
    document.documentElement.setAttribute('data-theme-pref', pref);
  }

  function setTheme(pref) {
    try { localStorage.setItem('pobill_theme', pref); } catch (e) {}
    applyTheme(pref);
    updateToggleButtons();
  }
  window.setPobillTheme = setTheme;

  function currentPref() {
    return document.documentElement.getAttribute('data-theme-pref') || 'auto';
  }

  function updateToggleButtons() {
    var pref = currentPref();
    document.querySelectorAll('[data-theme-cycle]').forEach(function (btn) {
      btn.textContent = ICON[pref];
      btn.title = 'Theme: ' + LABEL[pref] + ' (click to change)';
    });
  }

  function cycleTheme() {
    var pref = currentPref();
    var next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];
    setTheme(next);
  }

  document.addEventListener('DOMContentLoaded', function () {
    updateToggleButtons();
    document.querySelectorAll('[data-theme-cycle]').forEach(function (btn) {
      btn.addEventListener('click', cycleTheme);
    });
  });

  // If the user has it set to "auto", keep it live in sync with OS-level changes
  // without needing a reload.
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
      if (currentPref() === 'auto') applyTheme('auto');
    });
  }
})();
