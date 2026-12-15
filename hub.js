(function () {
  var grid = document.getElementById('grid');
  var empty = document.getElementById('empty');
  var q = document.getElementById('q');
  var apps = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function tile(app) {
    var a = document.createElement('a');
    a.className = 'tile';
    a.href = app.url;
    a.dataset.app = app.id;
    a.innerHTML =
      '<span class="tile-icon">' + window.NB_ICON(app.icon) + '</span>' +
      '<span class="tile-body">' +
        '<span class="tile-name">' + esc(app.name) + '</span>' +
        '<span class="tile-line">' + esc(app.tagline) + '</span>' +
        (app.about ? '<span class="tile-about">' + esc(app.about) + '</span>' : '') +
        (app['for'] ? '<span class="tile-for">For ' + esc(app['for']).replace(/^./, function (c) { return c.toLowerCase(); }) + '</span>' : '') +
      '</span>' +
      '<span class="tile-go" aria-hidden="true">Open →</span>';
    a.addEventListener('click', function () {
      (window.dataLayer = window.dataLayer || []).push({ event: 'hub_app_open', app_id: app.id, app_url: app.url });
    });
    return a;
  }

  function render() {
    var term = (q.value || '').trim().toLowerCase();
    var shown = apps.filter(function (app) {
      if (!term) return true;
      return [app.name, app.tagline, app.about, app['for']].join(' ').toLowerCase().indexOf(term) !== -1;
    });
    grid.replaceChildren.apply(grid, shown.map(tile));
    empty.hidden = shown.length > 0;
    layout();
  }

  // Even grid, at most 3 tiles per row: 1, 2, 3 in one row; 4 as 2x2; 5 as 3 + 2; 6 as 3x2;
  // 7 as 3 + 3 + 1; and so on. Narrower screens use fewer columns (tiles at least 260px wide).
  // Short last rows are centered by styles.css.
  var MAX_COLS = 3, MIN_TILE = 260, GAP = 16;
  function layout() {
    var n = grid.children.length;
    var width = grid.parentElement.clientWidth;
    var fit = Math.min(MAX_COLS, Math.max(1, Math.floor((width + GAP) / (MIN_TILE + GAP))));
    var cols = Math.min(fit, Math.max(n, 1));
    var rows = Math.ceil(n / cols) || 1;
    cols = Math.ceil(n / rows) || 1;
    grid.style.setProperty('--cols', cols);
  }
  window.addEventListener('resize', layout);

  q.addEventListener('input', render);

  fetch('/apps.json', { cache: 'no-cache' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      apps = (data.apps || []).filter(function (a) { return !a.hidden; });
      render();
    })
    .catch(function () {
      empty.textContent = 'The app list could not be loaded. Please refresh.';
      empty.hidden = false;
    });
})();
