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
  }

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
