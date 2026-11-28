/* Loads Google Tag Manager only when config.js sets a container ID. The hub pushes
   hub_app_open and nbbar_app_open events (app id and URL only, no personal data). */
(function () {
  var id = (window.NB_HUB_CONFIG || {}).GTM_ID;
  if (!/^GTM-[A-Z0-9]+$/.test(id || '')) return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtm.js?id=' + id;
  document.head.appendChild(s);
})();
