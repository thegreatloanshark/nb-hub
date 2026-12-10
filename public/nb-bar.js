/*
 * NB bar: the shared NoBroker Loans top bar with an app switcher.
 * Any NB app can show it by adding one line to its pages:
 *
 *   <script src="https://nbloans-hub.vercel.app/nb-bar.js" data-current="catalog" defer></script>
 *
 * data-current is that app's "id" in apps.json, so it shows as the current app.
 * The app list is read from the hub's apps.json, so a new app appears in every bar automatically.
 * Everything is scoped under .nbbar and ids prefixed nbbar- to avoid clashing with the host page.
 */
(function () {
  var script = document.currentScript;
  var base = new URL(script ? script.src : '/nb-bar.js', location.href);
  var hubOrigin = base.origin;
  var current = (script && script.getAttribute('data-current')) || '';

  var css =
    '.nbbar{all:initial;display:block;position:sticky;top:0;z-index:2147483000;background:#fff;border-bottom:1px solid #e6e6e6;font:500 14px/1.2 Inter,Arial,Helvetica,sans-serif;color:#111}' +
    '.nbbar *{box-sizing:border-box;font:inherit;color:inherit}' +
    '.nbbar-in{max-width:1120px;margin:0 auto;padding:0 16px;height:52px;display:flex;align-items:center;gap:12px}' +
    '.nbbar-logo{display:flex;align-items:center;text-decoration:none}' +
    '.nbbar-logo img{height:34px;width:auto;display:block}' +
    '.nbbar-cur{color:#555;padding-left:12px;border-left:1px solid #e6e6e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.nbbar-sp{flex:1}' +
    '.nbbar-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border:1px solid #e0e0e0;border-radius:8px;background:#fff;cursor:pointer}' +
    '.nbbar-btn:hover,.nbbar-btn[aria-expanded=true]{border-color:#d80000;color:#d80000}' +
    '.nbbar-btn svg{width:18px;height:18px}' +
    '.nbbar-menu{position:absolute;right:16px;top:50px;width:300px;max-width:calc(100vw - 32px);background:#fff;border:1px solid #e6e6e6;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.12);padding:8px;display:none}' +
    '.nbbar-menu.open{display:block}' +
    '.nbbar-item{display:flex;gap:12px;align-items:center;padding:10px;border-radius:8px;text-decoration:none}' +
    '.nbbar-item:hover,.nbbar-item:focus{background:#fff3f3;outline:none}' +
    '.nbbar-item[aria-current=page]{background:#fff3f3}' +
    '.nbbar-ic{flex:none;width:36px;height:36px;border-radius:8px;background:#fff3f3;color:#d80000;display:flex;align-items:center;justify-content:center}' +
    '.nbbar-ic svg{width:20px;height:20px}' +
    '.nbbar-t{display:block;font-weight:600}' +
    '.nbbar-s{display:block;color:#666;font-size:12px;margin-top:2px;font-weight:400}' +
    '.nbbar-all{display:block;text-align:center;padding:10px;margin-top:4px;border-top:1px solid #eee;color:#d80000;text-decoration:none;font-weight:600}' +
    '.nbbar-wrap{position:relative}' +
    '@media (max-width:480px){.nbbar-lbl{display:none}.nbbar-btn{padding:0 10px}}';

  var gridIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(name) {
    return window.NB_ICON ? window.NB_ICON(name) : gridIcon;
  }

  function mount(apps) {
    if (document.querySelector('.nbbar')) return;
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    var cur = apps.filter(function (a) { return a.id === current; })[0];
    var bar = document.createElement('div');
    bar.className = 'nbbar';
    bar.setAttribute('role', 'banner');
    bar.innerHTML =
      '<div class="nbbar-in">' +
        '<a class="nbbar-logo" href="' + hubOrigin + '/" aria-label="NoBroker Loans apps home"><img src="' + hubOrigin + '/assets/nbl-logo.png" alt="NoBroker Loans"></a>' +
        (cur ? '<span class="nbbar-cur">' + esc(cur.name) + '</span>' : '') +
        '<span class="nbbar-sp"></span>' +
        '<div class="nbbar-wrap">' +
          '<button type="button" class="nbbar-btn" aria-haspopup="true" aria-expanded="false" aria-controls="nbbar-menu">' + gridIcon + '<span class="nbbar-lbl">Apps</span></button>' +
          '<div class="nbbar-menu" id="nbbar-menu">' +
            apps.map(function (a) {
              return '<a class="nbbar-item" href="' + esc(a.url) + '"' + (a.id === current ? ' aria-current="page"' : '') + ' data-app="' + esc(a.id) + '">' +
                '<span class="nbbar-ic">' + icon(a.icon) + '</span>' +
                '<span><span class="nbbar-t">' + esc(a.name) + '</span><span class="nbbar-s">' + esc(a.tagline) + '</span></span></a>';
            }).join('') +
            '<a class="nbbar-all" href="' + hubOrigin + '/">All apps</a>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.insertBefore(bar, document.body.firstChild);

    var btn = bar.querySelector('.nbbar-btn');
    var menu = bar.querySelector('.nbbar-menu');
    function setOpen(open) {
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    }
    btn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!menu.classList.contains('open')); });
    document.addEventListener('click', function (e) { if (!bar.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    menu.addEventListener('click', function (e) {
      var item = e.target.closest('.nbbar-item');
      if (item) (window.dataLayer = window.dataLayer || []).push({ event: 'nbbar_app_open', app_id: item.getAttribute('data-app'), from_app: current || 'unknown' });
    });
  }

  function start() {
    var load = window.NB_ICON ? Promise.resolve() : new Promise(function (res) {
      var s = document.createElement('script');
      s.src = hubOrigin + '/icons.js';
      s.onload = s.onerror = res;
      document.head.appendChild(s);
    });
    Promise.all([
      load,
      fetch(hubOrigin + '/apps.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
    ]).then(function (out) {
      mount((out[1].apps || []).filter(function (a) { return !a.hidden; }));
    }).catch(function () { /* the bar is optional: never break the host page */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
