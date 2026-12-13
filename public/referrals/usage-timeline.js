// Partner Usage timeline: small multiples (one bar chart per measure) sharing one time axis.
// Each measure has its own scale (they differ by orders of magnitude), so no dual axis.
const W = 1000, PANEL_H = 74, GAP = 26, LEFT = 150, RIGHT = 16, TOP = 8;
const INK = '#191919', MUTED = '#78808b', GRID = '#ececf0', BAR = '#d80000', BAR_HOVER = '#8f0000';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const METRICS = [
  ['lead', 'Leads', 'full history'],
  ['portal_open', 'Portal opens', 'tracked'],
  ['flyer_download', 'Flyer downloads', 'tracked'],
  ['link_click', 'QR / link clicks', 'tracked'],
  ['form_open', 'Form opens', 'tracked']
];
const FLYER_METRICS = METRICS.filter(([k]) => ['link_click', 'form_open', 'lead'].includes(k));

const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const fmt = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', {day: 'numeric', month: 'short', timeZone: 'UTC'});

/** Buckets: daily up to 90 days, weekly beyond. Returns [{start, end, label}]. */
function buckets(days) {
  const end = istToday(), start = addDays(end, -(days - 1)), step = days > 90 ? 7 : 1, out = [];
  for (let d = start; d <= end; d = addDays(d, step)) {
    const e = step === 1 ? d : (addDays(d, step - 1) > end ? end : addDays(d, step - 1));
    out.push({start: d, end: e, label: step === 1 ? fmt(d) : `${fmt(d)} – ${fmt(e)}`});
  }
  return out;
}

/** Aggregate timeline rows ([day, code, flyer, metric, n]) for the scope into series per metric. */
export function series(timeline, days, scope = {}) {
  const bs = buckets(days), metrics = scope.flyer ? FLYER_METRICS : METRICS;
  const idx = d => { let lo = 0, hi = bs.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (d < bs[m].start) hi = m - 1; else if (d > bs[m].end) lo = m + 1; else return m; } return -1; };
  const data = Object.fromEntries(metrics.map(([k]) => [k, bs.map(() => 0)]));
  for (const [day, code, flyer, metric, n] of timeline || []) {
    if (!(metric in data)) continue;
    if (scope.code && code !== scope.code) continue;
    if (scope.flyer && flyer !== scope.flyer) continue;
    if (scope.codes && !scope.codes.has(code)) continue;
    const i = idx(day); if (i >= 0) data[metric][i] += n;
  }
  return {buckets: bs, metrics, data};
}

/** SVG markup for the small multiples. */
export function timelineSvg(s, {title = ''} = {}) {
  const n = s.buckets.length, plotW = W - LEFT - RIGHT, bw = plotW / n, barW = Math.max(1, bw - 2);
  const H = TOP + s.metrics.length * (PANEL_H + GAP) + 18;
  let g = '';
  s.metrics.forEach(([key, label, kind], p) => {
    const vals = s.data[key], max = Math.max(1, ...vals), total = vals.reduce((a, b) => a + b, 0);
    const y0 = TOP + p * (PANEL_H + GAP), base = y0 + PANEL_H;
    g += `<text x="0" y="${y0 + 16}" font-size="13" font-weight="700" fill="${INK}">${esc(label)}</text>`;
    g += `<text x="0" y="${y0 + 34}" font-size="20" font-weight="700" fill="${INK}">${total.toLocaleString('en-IN')}</text>`;
    g += `<text x="0" y="${y0 + 50}" font-size="10.5" fill="${MUTED}">${kind === 'tracked' ? 'since tracking began' : 'full history'}</text>`;
    g += `<line x1="${LEFT}" x2="${W - RIGHT}" y1="${base}" y2="${base}" stroke="${GRID}" stroke-width="1"/>`;
    g += `<text x="${LEFT - 6}" y="${y0 + 9}" font-size="10" fill="${MUTED}" text-anchor="end">${max}</text>`;
    vals.forEach((v, i) => {
      const h = v ? Math.max(2, (v / max) * (PANEL_H - 6)) : 0, x = LEFT + i * bw + 1;
      if (h) g += `<path d="M${x},${base}V${base - h + 2}q0,-2 2,-2h${Math.max(0, barW - 4)}q2,0 2,2V${base}Z" fill="${BAR}" class="ut-bar"/>`;
      g += `<rect x="${LEFT + i * bw}" y="${y0}" width="${bw}" height="${PANEL_H}" fill="transparent" class="ut-hit" data-tip="${esc(s.buckets[i].label)} · ${v.toLocaleString('en-IN')} ${esc(label.toLowerCase())}"/>`;
    });
  });
  const ticks = Math.min(n, 6);
  for (let t = 0; t < ticks; t++) {
    const i = Math.round(t * (n - 1) / Math.max(1, ticks - 1)), x = LEFT + i * bw + bw / 2;
    g += `<text x="${x}" y="${H - 4}" font-size="10.5" fill="${MUTED}" text-anchor="${t === 0 ? 'start' : t === ticks - 1 ? 'end' : 'middle'}">${esc(s.buckets[i].label.split(' – ')[0])}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arimo, Arial, sans-serif" role="img" aria-label="${esc(title || 'Usage timeline')}">${g}</svg>`;
}

/** Render into a host element with a hover tooltip. */
export function renderTimeline(host, s, opts) {
  host.innerHTML = `<div class="ut-wrap">${timelineSvg(s, opts)}<div class="ut-tip" hidden></div></div>`;
  const svg = host.querySelector('svg'), tip = host.querySelector('.ut-tip');
  svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.width = '100%'; svg.style.height = 'auto';
  svg.addEventListener('mousemove', e => {
    const hit = e.target.closest('.ut-hit');
    host.querySelectorAll('.ut-bar.hover').forEach(b => b.classList.remove('hover'));
    if (!hit) { tip.hidden = true; return; }
    const prev = hit.previousElementSibling; if (prev && prev.classList.contains('ut-bar')) prev.classList.add('hover');
    const box = host.getBoundingClientRect();
    tip.textContent = hit.dataset.tip; tip.hidden = false;
    tip.style.left = Math.min(e.clientX - box.left + 12, box.width - 190) + 'px'; tip.style.top = (e.clientY - box.top + 12) + 'px';
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; host.querySelectorAll('.ut-bar.hover').forEach(b => b.classList.remove('hover')); });
}

/** Compressed JPEG data URL of the timeline (for the PDF; white background, so JPEG is lossless enough). */
export function timelinePng(s, opts, scale = 2) {
  return new Promise((resolve, reject) => {
    const svg = timelineSvg(s, opts), m = svg.match(/viewBox="0 0 (\d+) (\d+(?:\.\d+)?)"/), w = +m[1], h = +m[2];
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); resolve({data: c.toDataURL('image/jpeg', 0.9), w, h}); };
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
