// Pan India leads map: state totals on India, click a state to zoom in and see city totals.
// Counting matches the State/City filter: a lead counts for each place where its referred
// partner OR its referrer is located (once per place).
import {STATE_SHAPES, CITY_COORDS, MAP_CREDIT, project} from '/referrals/india-map-data.js';

const FULL = [0, 0, 612, 696];
let svgText = null;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const sides = l => [l.geo?.referred, l.geo?.referrer].filter(Boolean);
const shade = (n, max) => {
  if (!n) return '#f3f3f5';
  const t = Math.min(1, Math.sqrt(n / Math.max(1, max)));
  const mix = (a, b) => Math.round(a + (b - a) * t);
  return `rgb(${mix(253, 200)},${mix(214, 16)},${mix(217, 32)})`;
};

function stateCounts(leads) {
  const counts = new Map(); let unmapped = 0;
  for (const l of leads) {
    const states = new Set(sides(l).map(g => g.state).filter(Boolean));
    if (sides(l).some(g => !g.state)) unmapped++;
    for (const s of states) counts.set(s, (counts.get(s) || 0) + 1);
  }
  return {counts, unmapped};
}
function cityCounts(leads, state) {
  const counts = new Map();
  for (const l of leads) {
    const cities = new Set(sides(l).filter(g => g.state === state).map(g => g.city));
    for (const c of cities) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return counts;
}

/**
 * Render (or update) the map.
 * opts: {leads, state, city, onState(state|null), onCity(city|null)}
 */
export async function renderLeadMap(host, opts) {
  if (!host) return;
  if (!svgText) {
    const r = await fetch('/referrals/india-states.svg');
    if (!r.ok) { host.hidden = true; return; }
    svgText = await r.text();
  }
  if (!host.dataset.ready) {
    host.innerHTML = `<div class="vh-geo-head"><div><h3>Leads by location</h3><p class="vh-geo-crumb"></p></div>
      <button type="button" class="vh-outline vh-geo-back" hidden>← All India</button></div>
      <div class="vh-geo-stage">${svgText.replace(/<!--[\s\S]*?-->/, '').replace('<svg', '<svg class="vh-geo-svg" role="img" preserveAspectRatio="xMidYMid meet"')}
      <div class="vh-geo-tip" hidden></div></div>
      <p class="vh-geo-note"></p><p class="vh-geo-credit">${esc(MAP_CREDIT)} · Ladakh shown within Jammu and Kashmir</p>`;
    host.dataset.ready = '1';
    const svg = host.querySelector('svg');
    svg.removeAttribute('aria-label');
    svg.insertAdjacentHTML('beforeend', '<g class="vh-geo-labels"></g><g class="vh-geo-cities"></g>');
    host.querySelector('.vh-geo-back').addEventListener('click', () => host._opts.onState(null));
    const tip = host.querySelector('.vh-geo-tip');
    const showTip = (e, html) => {
      const box = host.querySelector('.vh-geo-stage').getBoundingClientRect();
      tip.innerHTML = html; tip.hidden = false;
      tip.style.left = Math.min(e.clientX - box.left + 12, box.width - 170) + 'px';
      tip.style.top = (e.clientY - box.top + 12) + 'px';
    };
    svg.addEventListener('mousemove', e => {
      const city = e.target.closest('[data-city]'); const path = e.target.closest('path[id]');
      if (city) return showTip(e, `<strong>${esc(city.dataset.city)}</strong><br>${city.dataset.n} lead${city.dataset.n === '1' ? '' : 's'}`);
      if (path && path.dataset.state) return showTip(e, `<strong>${esc(path.dataset.state)}</strong><br>${path.dataset.n || 0} lead${path.dataset.n === '1' ? '' : 's'}`);
      tip.hidden = true;
    });
    svg.addEventListener('mouseleave', () => { tip.hidden = true; });
    svg.addEventListener('click', e => {
      const city = e.target.closest('[data-city]');
      if (city) { host._opts.onCity(host._opts.city === city.dataset.city ? null : city.dataset.city); return; }
      const path = e.target.closest('path[id]');
      if (path && path.dataset.state) host._opts.onState(path.dataset.state === 'Jammu and Kashmir and Ladakh' ? 'Jammu and Kashmir' : path.dataset.state);
    });
  }
  host._opts = opts;
  const svg = host.querySelector('svg');
  host.querySelector('.vh-geo-tip').hidden = true;
  const {counts, unmapped} = stateCounts(opts.leads);
  const max = Math.max(1, ...counts.values());
  const focus = opts.state && STATE_SHAPES[opts.state] ? opts.state : null;
  const focusIds = new Set(focus ? STATE_SHAPES[focus] : []);

  // State fills and data
  const idState = {};
  for (const [state, ids] of Object.entries(STATE_SHAPES)) for (const id of ids) if (!idState[id] || state === 'Jammu and Kashmir') idState[id] = state;
  for (const path of svg.querySelectorAll('path[id]')) {
    const state = idState[path.id];
    const n = state === 'Jammu and Kashmir' ? (counts.get('Jammu and Kashmir') || 0) + (counts.get('Ladakh') || 0) : (counts.get(state) || 0);
    path.dataset.state = state === 'Jammu and Kashmir' ? 'Jammu and Kashmir and Ladakh' : state;
    path.dataset.n = n;
    // Zoomed in: light focus state and grey surroundings, so the red city markers stand out.
    path.style.fill = focus ? (focusIds.has(path.id) ? '#fdecee' : '#f3f3f5') : shade(n, max);
    path.classList.toggle('dim', !!focus && !focusIds.has(path.id));
    path.classList.toggle('active', focusIds.has(path.id));
  }

  // Target view
  let view = FULL;
  if (focus) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const id of focusIds) { const b = svg.getElementById(id).getBBox(); x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height); }
    const pad = Math.max(8, (x2 - x1) * 0.12, (y2 - y1) * 0.12);
    let w = x2 - x1 + pad * 2, h = y2 - y1 + pad * 2;
    const ratio = FULL[2] / FULL[3];
    if (w / h < ratio) w = h * ratio; else h = w / ratio;
    view = [(x1 + x2) / 2 - w / 2, (y1 + y2) / 2 - h / 2, w, h];
  }
  const scale = view[2] / FULL[2];

  // State count labels (India view) or city markers (state view)
  const labels = svg.querySelector('.vh-geo-labels'), cities = svg.querySelector('.vh-geo-cities');
  labels.innerHTML = ''; cities.innerHTML = '';
  if (!focus) {
    for (const [state, n] of counts) {
      const ids = STATE_SHAPES[state]; if (!ids) continue;
      const b = svg.getElementById(ids[0]).getBBox();
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = 9 + Math.min(8, String(n).length * 2);
      labels.insertAdjacentHTML('beforeend', `<g class="vh-geo-count"><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + 4}">${n}</text></g>`);
    }
  } else {
    const cc = cityCounts(opts.leads, focus); const cmax = Math.max(1, ...cc.values());
    const marks = [...cc].map(([city, n]) => {
      const coord = CITY_COORDS[city]; if (!coord) return null;
      const [x, y] = project(coord); return {city, n, x, y, r: (6 + 8 * Math.sqrt(n / cmax)) * scale};
    }).filter(Boolean);
    // Label placement: biggest cities first; try above, below, right, left; skip if nothing fits.
    const fs = 10 * scale, taken = marks.map(m => [m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r]);
    const hit = b => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    for (const m of [...marks].sort((a, b) => b.n - a.n)) {
      const w = m.city.length * fs * 0.56, h = fs * 1.1, g = 3 * scale;
      const tries = [[m.x, m.y - m.r - g, 'middle'], [m.x, m.y + m.r + g + h * 0.8, 'middle'], [m.x + m.r + g, m.y + h * 0.35, 'start'], [m.x - m.r - g, m.y + h * 0.35, 'end']];
      for (const [lx, ly, anchor] of tries) {
        const x0 = anchor === 'middle' ? lx - w / 2 : anchor === 'start' ? lx : lx - w, box = [x0, ly - h * 0.8, x0 + w, ly + h * 0.2];
        if (!hit(box)) { m.label = {lx, ly, anchor}; taken.push(box); break; }
      }
    }
    for (const m of marks.sort((a, b) => a.n - b.n)) {
      const sel = opts.city === m.city, L = m.label;
      cities.insertAdjacentHTML('beforeend', `<g class="vh-geo-city${sel ? ' sel' : ''}" data-city="${esc(m.city)}" data-n="${m.n}" tabindex="0">
        <circle cx="${m.x}" cy="${m.y}" r="${m.r}" stroke-width="${1.5 * scale}"/>
        <text x="${m.x}" y="${m.y + 4 * scale}" font-size="${11 * scale}">${m.n}</text>
        ${L ? `<text class="name" x="${L.lx}" y="${L.ly}" text-anchor="${L.anchor}" font-size="${fs}">${esc(m.city)}</text>` : ''}</g>`);
    }
  }

  // Animate the view box
  const from = (svg.getAttribute('viewBox') || FULL.join(' ')).split(/\s+/).map(Number);
  const start = performance.now(), dur = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
  cancelAnimationFrame(host._raf);
  const step = t => {
    const k = dur ? Math.min(1, (t - start) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
    svg.setAttribute('viewBox', from.map((v, i) => v + (view[i] - v) * e).join(' '));
    if (k < 1) host._raf = requestAnimationFrame(step);
  };
  host._raf = requestAnimationFrame(step);

  // Header, breadcrumb and notes
  host.querySelector('.vh-geo-crumb').textContent = focus
    ? `India › ${focus}${opts.city ? ' › ' + opts.city : ''} · ${counts.get(focus) || 0} lead${counts.get(focus) === 1 ? '' : 's'} · click a city to filter`
    : 'Click a state to zoom in';
  host.querySelector('.vh-geo-back').hidden = !focus;
  host.querySelector('.vh-geo-note').textContent = !focus && unmapped
    ? `${unmapped} lead${unmapped === 1 ? ' has' : 's have'} a city that couldn't be placed on the map (choose "Unmapped city" in the State filter).`
    : 'A lead is counted where its referred partner or its referrer is located.';
}
