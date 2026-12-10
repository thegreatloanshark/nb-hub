# NB Hub

The NoBroker Loans launcher: one home page with a tile for every NB app, plus a shared top bar (the NB bar) that any app can show. Each app keeps its own repository and Vercel deployment. Nothing is merged.

Plain HTML, CSS and JavaScript. No build step.

## Files

- `index.html`, `hub.js`, `styles.css`: the launcher page with search.
- `apps.json`: **the list of apps.** The launcher and every NB bar read it.
- `icons.js`: tile icons.
- `nb-bar.js`: the shared top bar and app switcher.
- `config.js`, `analytics.js`: optional Google Tag Manager for the hub.
- `assets/`: NB Loans logo and favicons.
- `vercel.json`: lets other NB apps load `apps.json`, `nb-bar.js`, `icons.js` and the logo.

## Add a new app

Add one entry to `apps.json` and deploy:

```json
{
  "id": "newapp",
  "name": "NB New App",
  "tagline": "One short line for the tile",
  "url": "https://newapp.vercel.app",
  "icon": "app"
}
```

`id` is a short name with no spaces. `icon` is a key in `icons.js` (`app` is the default grid icon). Add `"hidden": true` to keep an app in the list but off the page. The new tile shows on the hub, and the app appears in every NB bar within about five minutes (the cache time in `vercel.json`).

## Tile layout

The tiles always form an even grid centered on the page, at every screen size and for any number of apps. On desktop there are at most 3 tiles per row: 1, 2 or 3 tiles sit in one row, 4 show as 2x2, 5 as 3 + 2, 6 as 3x2, 7 as 3 + 3 + 1, and so on. Any short last row is centered. Tablets drop to 2 per row and phones to 1. No changes are needed when you add an app.

## Show the NB bar in an app

Add one line to the app's pages, just after `<body>`:

```html
<script src="https://nbloans-hub.vercel.app/nb-bar.js" data-current="catalog" defer></script>
```

Set `data-current` to that app's `id` in `apps.json`. The bar sits at the top of the page, styled on its own, and if the hub can't be reached the bar is skipped without affecting the app.

## Deploy on Vercel

1. In Vercel, **Add New → Project**, import `thegreatloanshark/nb-hub`.
2. Framework preset **Other**, no build command, output directory left as the root.
3. Name the project `nbloans-hub` so it gets `nbloans-hub.vercel.app`. If you choose another name, update the address in the NB bar line above.

## Analytics

The hub pushes `hub_app_open` (tile clicks) and `nbbar_app_open` (switcher clicks) to the dataLayer, with the app id and URL only. To load Tag Manager on the hub, put a container ID in `config.js`. To follow visitors from the hub into each app in GA4, add the app addresses under GA4 **Admin → Data streams → Configure tag settings → Configure your domains**.

## Later: your own domain

With a custom domain, point the hub at the root (for example `apps.<domain>`) and each app at a subdomain, update the `url` values in `apps.json` and the NB bar address, and one Clerk sign-in can then cover every app.
