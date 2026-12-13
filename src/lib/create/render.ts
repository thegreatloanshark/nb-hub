// Direct Create Engine renderer. The layout follows the NoBroker Loans Master Brand Charter
// (section 13): clean, modern fintech presentation on white, a strong hierarchy, sufficient
// whitespace, realistic imagery in its own frame, red #D80000 / white / black, gold only as a thin
// accent, pale pink only as an editorial tone, Arimo, and the exact approved logo.
// Three styles from the CreateE brief: minimal, infographic and information-heavy; or a saved
// template, which arranges the same blocks on the charter grid (convex/lib/layout.ts).
import { grid, type Block, type Layout } from "@convex/createve/lib/layout";
import { FORMATS, audienceLine, formatPhone, type Design } from "./presets";
import { drawArt } from "./art";

const RED = "#D80000";
const BLACK = "#111111";
const GREY = "#55595F";
const WHITE = "#FFFFFF";
const GOLD = "#FFD700";
const PINK = "#FFF1F2";
const RULE = "#E4E4E4";

export type Img = CanvasImageSource & { width: number; height: number };
export type Qr = { size: number; get: (x: number, y: number) => boolean };
/** art: an uploaded picture, which replaces the drawn art (d.art). logo: the approved logo, trimmed of transparent padding. */
export type Assets = { logo: Img | null; art: Img | null; photo: Img | null; qr: Qr | null; font: string };

/** Draws the design. With a layout (a saved template), its blocks; else the built-in style. */
export function render(c: CanvasRenderingContext2D, d: Design, a: Assets, layout?: Layout | null) {
  const { w: W, h: H } = FORMATS[d.format];
  if (c.canvas.width !== W) c.canvas.width = W;
  if (c.canvas.height !== H) c.canvas.height = H;
  const k = kit(c, a.font);
  c.clearRect(0, 0, W, H);
  k.box(0, 0, W, H, 0, WHITE);
  if (layout && layout.format === d.format) blocks(k, d, a, layout);
  else if (d.format === "landscape") landscape(k, d, a, W, H);
  else vertical(k, d, a, W, H);
}

/** "DRAFT – not for use" across a graphic that isn't approved yet. */
export function watermark(c: CanvasRenderingContext2D) {
  const { width: W, height: H } = c.canvas;
  const size = Math.round(Math.min(W, H) * 0.075);
  c.save();
  c.translate(W / 2, H / 2);
  c.rotate(-Math.atan2(H, W));
  c.font = `800 ${size}px Arimo, Arial, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "rgba(17,17,17,0.18)";
  for (let i = -3; i <= 3; i++) c.fillText("DRAFT – not for use", 0, i * size * 2.6);
  c.restore();
}

// ---------- Drawing kit ----------

function kit(c: CanvasRenderingContext2D, font: string) {
  const fam = `${font}, Arimo, Arial, sans-serif`;
  const setFont = (size: number, weight: number) => (c.font = `${weight} ${size}px ${fam}`);
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const text = (s: string, x: number, y: number, size: number, color: string, weight = 700, align: CanvasTextAlign = "left", max?: number) => {
    c.fillStyle = color;
    setFont(size, weight);
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    c.fillText(s, x, y, max);
  };
  const measure = (s: string, size: number, weight: number) => {
    setFont(size, weight);
    return c.measureText(s).width;
  };
  /** Wraps s into the box, shrinking until it fits. Returns the height used. */
  const fit = (
    s: string,
    x: number,
    y: number,
    w: number,
    h: number,
    maxSize: number,
    color: string,
    weight = 700,
    opts: { align?: CanvasTextAlign; valign?: "top" | "middle" | "bottom"; lead?: number; minSize?: number } = {},
  ) => {
    const words = String(s).trim().split(/\s+/).filter(Boolean);
    if (!words.length || h <= 0) return 0;
    const lead = opts.lead ?? 1.18;
    let size = maxSize;
    let lines: string[] = [];
    for (; size >= (opts.minSize ?? 12); size -= 1) {
      setFont(size, weight);
      lines = [""];
      for (const word of words) {
        const n = lines.length - 1;
        const next = (lines[n] + " " + word).trim();
        if (lines[n] && c.measureText(next).width > w) lines.push(word);
        else lines[n] = next;
      }
      const widest = Math.max(...lines.map((l) => c.measureText(l).width));
      if (lines.length * size * lead <= h && widest <= w) break;
    }
    const total = lines.length * size * lead;
    const top = opts.valign === "middle" ? y + (h - total) / 2 : opts.valign === "bottom" ? y + h - total : y;
    const ax = opts.align === "center" ? x + w / 2 : opts.align === "right" ? x + w : x;
    lines.forEach((line, i) => text(line, ax, top + size * 0.92 + i * size * lead, size, color, weight, opts.align ?? "left", w));
    return total;
  };
  /** Small capitals with letter spacing, for kickers. */
  const kicker = (s: string, x: number, y: number, size: number, color: string, max: number) => {
    if (!s.trim()) return;
    c.save();
    try {
      (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(size * 0.12).toFixed(1)}px`;
    } catch {
      // Older browsers: no letter spacing.
    }
    let size2 = size;
    while (size2 > 10 && measure(s.toUpperCase(), size2, 800) > max) size2 -= 1;
    text(s.toUpperCase(), x, y, size2, color, 800, "left");
    c.restore();
  };
  return { c, box, text, fit, measure, kicker };
}
type Kit = ReturnType<typeof kit>;

function drawLogo(k: Kit, logo: Img | null, x: number, y: number, h: number, maxW: number) {
  if (logo) {
    const scale = Math.min(h / logo.height, maxW / logo.width);
    k.c.drawImage(logo, x, y + (h - logo.height * scale) / 2, logo.width * scale, logo.height * scale);
  } else {
    k.text("NoBroker Loans", x, y + h * 0.72, h * 0.5, BLACK, 800, "left", maxW);
  }
}

/** Draws img to cover the frame, cropped from the centre. */
function cover(k: Kit, img: Img, x: number, y: number, w: number, h: number, r: number) {
  k.c.save();
  k.c.beginPath();
  k.c.roundRect(x, y, w, h, r);
  k.c.clip();
  const scale = Math.max(w / img.width, h / img.height);
  k.c.drawImage(img, x + (w - img.width * scale) / 2, y + (h - img.height * scale) / 2, img.width * scale, img.height * scale);
  k.c.restore();
}

/** The big line as a red tag on the picture's lower-left corner. */
function tag(k: Kit, d: Design, x: number, y: number, h: number, w: number, s: number) {
  if (!d.highlight.trim()) return;
  const size = Math.min(44 * s, h * 0.14);
  const tw = Math.min(k.measure(d.highlight, size, 800) + 48 * s, w - 48 * s);
  const th = size * 1.8;
  k.box(x + 24 * s, y + h - th - 24 * s, tw, th, 8 * s, RED);
  k.fit(d.highlight, x + 48 * s, y + h - th - 24 * s, tw - 48 * s, th, size, WHITE, 800, { valign: "middle", lead: 1 });
}

/** The picture frame: an uploaded picture, else the drawn art; with no art, a pale pink panel carrying the big line. */
function frame(k: Kit, d: Design, a: Assets, x: number, y: number, w: number, h: number, r: number, s: number) {
  if (h < 40 * s) return;
  if (a.art) {
    cover(k, a.art, x, y, w, h, r);
    tag(k, d, x, y, h, w, s);
  } else if (d.art !== "none") {
    drawArt(k.c, d.art, x, y, w, h, r);
    tag(k, d, x, y, h, w, s);
  } else {
    k.box(x, y, w, h, r, PINK);
    k.box(x + 40 * s, y + 40 * s, 90 * s, 6 * s, 3 * s, GOLD);
    if (d.highlight.trim()) k.fit(d.highlight, x + 40 * s, y + 70 * s, w - 80 * s, h - 110 * s, 150 * s, RED, 800, { valign: "middle", lead: 1.05 });
  }
}

function drawQr(k: Kit, qr: Qr, x: number, y: number, size: number) {
  k.box(x, y, size, size, size * 0.04, WHITE);
  const cell = size / (qr.size + 2);
  k.c.fillStyle = BLACK;
  for (let r = 0; r < qr.size; r++) {
    for (let col = 0; col < qr.size; col++) {
      if (qr.get(col, r)) k.c.fillRect(x + cell * (col + 1), y + cell * (r + 1), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

function drawPhoto(k: Kit, photo: Img, cx: number, cy: number, r: number) {
  k.c.save();
  k.c.beginPath();
  k.c.arc(cx, cy, r, 0, Math.PI * 2);
  k.c.clip();
  const scale = Math.max((2 * r) / photo.width, (2 * r) / photo.height);
  k.c.drawImage(photo, cx - (photo.width * scale) / 2, cy - (photo.height * scale) / 2, photo.width * scale, photo.height * scale);
  k.c.restore();
}

function button(k: Kit, label: string, x: number, y: number, maxW: number, h: number, s: number): number {
  if (!label.trim()) return 0;
  const size = h * 0.4;
  const w = Math.min(maxW, k.measure(label, size, 800) + 72 * s);
  k.box(x, y, w, h, h * 0.16, RED);
  k.fit(label, x + 24 * s, y, w - 48 * s, h, size, WHITE, 800, { align: "center", valign: "middle", lead: 1 });
  return w;
}

/** Numbered rows (infographic) or bulleted rows (information-heavy). */
function points(k: Kit, list: string[], numbered: boolean, x: number, y: number, w: number, h: number, s: number, maxSize: number) {
  const items = list.map((p) => p.trim()).filter(Boolean).slice(0, 4);
  if (!items.length || h <= 0) return;
  const rowH = h / items.length;
  items.forEach((p, i) => {
    const ry = y + i * rowH;
    if (i > 0) k.box(x, ry, w, 1.5 * s, 0, RULE);
    if (numbered) {
      const r = Math.min(30 * s, rowH * 0.3);
      k.c.fillStyle = RED;
      k.c.beginPath();
      k.c.arc(x + r, ry + rowH / 2, r, 0, Math.PI * 2);
      k.c.fill();
      k.text(String(i + 1), x + r, ry + rowH / 2 + r * 0.38, r * 1.05, WHITE, 800, "center");
      k.fit(p, x + 2 * r + 26 * s, ry + 8 * s, w - 2 * r - 26 * s, rowH - 16 * s, maxSize, BLACK, 700, { valign: "middle" });
    } else {
      const b = 12 * s;
      k.box(x, ry + rowH / 2 - b / 2, b, b, 2 * s, RED);
      k.fit(p, x + b + 22 * s, ry + 6 * s, w - b - 22 * s, rowH - 12 * s, maxSize, BLACK, 500, { valign: "middle" });
    }
  });
}

/** Footer: a rule, the audience line in red, and any small print. */
function footer(k: Kit, d: Design, x: number, y: number, w: number, h: number, s: number) {
  k.box(x, y, w, 1.5 * s, 0, RULE);
  const line = audienceLine(d.audience);
  const size = Math.min(22 * s, h * 0.34);
  const lw = k.measure(line, size, 800);
  k.text(line, x, y + h * 0.62, size, RED, 800, "left", w * 0.5);
  if (d.disclaimer.trim()) {
    k.fit(d.disclaimer, x + Math.min(lw, w * 0.5) + 30 * s, y + 8 * s, w - Math.min(lw, w * 0.5) - 30 * s, h - 12 * s, 17 * s, GREY, 500, {
      align: "right",
      valign: "middle",
    });
  }
}

/** The action row: call to action, optional contact person and QR code. Returns nothing. */
function actionRow(k: Kit, d: Design, a: Assets, x: number, y: number, w: number, h: number, s: number) {
  const qrSize = a.qr ? Math.min(h, 170 * s) : 0;
  const leftW = w - (a.qr ? qrSize + 30 * s : 0);
  const person = Boolean(d.name.trim() || a.photo);
  const btnH = Math.min(84 * s, person ? h * 0.46 : h * 0.75);
  if (person) {
    const ph = h - btnH - 16 * s;
    let tx = x;
    if (a.photo) {
      const r = Math.min(ph / 2, 52 * s);
      drawPhoto(k, a.photo, x + r, y + ph / 2, r);
      tx = x + 2 * r + 22 * s;
    }
    const lines = [d.designation.trim(), formatPhone(d.phone)].filter(Boolean);
    const nameH = d.name.trim() ? Math.min(44 * s, ph * 0.5) : 0;
    const blockH = nameH + lines.length * 30 * s;
    let ty = y + (ph - blockH) / 2;
    if (nameH) {
      k.fit(d.name, tx, ty, leftW - (tx - x), nameH, 36 * s, BLACK, 800, { valign: "middle" });
      ty += nameH;
    }
    lines.forEach((l, i) => k.text(l, tx, ty + 24 * s + i * 30 * s, 22 * s, i === 0 ? GREY : BLACK, i === 0 ? 500 : 700, "left", leftW - (tx - x)));
    button(k, d.cta, x, y + h - btnH, leftW, btnH, s);
  } else {
    button(k, d.cta, x, y + (h - btnH) / 2, leftW, btnH, s);
  }
  if (a.qr) {
    drawQr(k, a.qr, x + w - qrSize, y + (h - qrSize) / 2, qrSize);
    k.c.strokeStyle = RULE;
    k.c.lineWidth = 2 * s;
    k.c.strokeRect(x + w - qrSize, y + (h - qrSize) / 2, qrSize, qrSize);
  }
}

// ---------- Portrait, square and story ----------

function vertical(k: Kit, d: Design, a: Assets, W: number, H: number) {
  const s = W / 1080;
  const m = 64 * s;
  const cw = W - 2 * m;
  const square = H <= W * 1.05;
  const hasPerson = Boolean(d.name.trim() || a.photo);
  const actH = (hasPerson ? 200 : a.qr ? 160 : 110) * s * (square ? 0.85 : 1);
  const footH = 70 * s;
  const gap = (square ? 26 : 40) * s;

  // Header: logo on white, a thin gold accent to the right.
  const logoH = (square ? 70 : 84) * s;
  drawLogo(k, a.logo, m, 48 * s, logoH, 360 * s);
  k.box(W - m - 70 * s, 48 * s + logoH / 2 - 3 * s, 70 * s, 6 * s, 3 * s, GOLD);
  let y = 48 * s + logoH + gap;

  const footY = H - footH - 28 * s;
  const actY = footY - gap - actH;
  const pts = d.points.map((p) => p.trim()).filter(Boolean);

  if (d.style === "minimal") {
    const textH = (square ? 300 : 360) * s + (H > 1500 ? 300 * s : 0);
    const imgH = actY - gap - textH - y;
    frame(k, d, a, m, y, cw, imgH, 20 * s, s);
    y += Math.max(0, imgH) + gap;
    k.kicker(d.label, m, y + 26 * s, (H > 1500 ? 32 : 26) * s, RED, cw);
    const headH = textH - 50 * s - (d.callout.trim() ? textH * 0.3 : 0);
    const used = k.fit(d.headline, m, y + 44 * s, cw, headH, (H > 1500 ? 96 : 66) * s, BLACK, 800, { lead: 1.12 });
    if (d.callout.trim()) k.fit(d.callout, m, y + 44 * s + used + 16 * s, cw, textH - used - 60 * s, (H > 1500 ? 46 : 32) * s, GREY, 500);
  } else if (d.style === "infographic") {
    // Kicker and headline first, then a picture strip, then the numbered points.
    k.kicker(d.label, m, y + 24 * s, 26 * s, RED, cw);
    const headH = (square ? 120 : 160) * s + (H > 1500 ? 60 * s : 0);
    k.fit(d.headline, m, y + 40 * s, cw, headH, (H > 1500 ? 72 : 58) * s, BLACK, 800, { lead: 1.12 });
    y += 40 * s + headH + gap * 0.8;
    const ptsH = Math.min((square ? 300 : 390) * s, Math.max(0, pts.length) * (square ? 100 : 130) * s) + (H > 1500 ? 150 * s : 0);
    const imgH = actY - gap - ptsH - y;
    frame(k, d, a, m, y, cw, imgH, 20 * s, s);
    y += Math.max(0, imgH) + gap;
    points(k, pts, true, m, y, cw, ptsH, s, (H > 1500 ? 40 : 34) * s);
  } else {
    // Information-heavy: a red block for the message, then picture, detail and bullets.
    const blockH = (square ? 250 : 300) * s + (H > 1500 ? 80 * s : 0);
    k.box(0, y - gap * 0.4, W, blockH, 0, RED);
    k.kicker(d.label, m, y - gap * 0.4 + 54 * s, 24 * s, GOLD, cw);
    const highlight = d.highlight.trim();
    const headTop = y - gap * 0.4 + 74 * s;
    const usedH = k.fit(d.headline, m, headTop, cw, blockH * (highlight ? 0.5 : 0.62), (H > 1500 ? 66 : 54) * s, WHITE, 800, { lead: 1.12 });
    if (highlight) k.fit(highlight, m, headTop + usedH + 12 * s, cw, blockH - usedH - 100 * s, 34 * s, WHITE, 500);
    y += blockH - gap * 0.4 + gap;
    const detailH = d.callout.trim() ? (square ? 70 : 90) * s : 0;
    const ptsH = Math.min((square ? 180 : 230) * s, pts.length * (square ? 60 : 78) * s) + (H > 1500 ? 160 * s : 0);
    const imgH = actY - gap - ptsH - detailH - y;
    if (imgH > 200 * s) {
      frame(k, { ...d, highlight: "" }, a, m, y, cw, imgH, 16 * s, s);
      y += imgH + gap * 0.8;
    }
    if (detailH) {
      k.fit(d.callout, m, y, cw, detailH, 30 * s, BLACK, 500, { valign: "middle" });
      y += detailH + 8 * s;
    }
    points(k, pts, false, m, y, cw, actY - gap - y, s, (H > 1500 ? 34 : 28) * s);
  }

  actionRow(k, d, a, m, actY, cw, actH, s);
  footer(k, d, m, footY, cw, footH, s);
}

// ---------- Landscape banner ----------

function landscape(k: Kit, d: Design, a: Assets, W: number, H: number) {
  const s = H / 627;
  const m = 52 * s;
  const imgX = W * 0.56;
  const colW = imgX - 2 * m;

  // The picture takes the right side, edge to edge.
  frame(k, d, a, imgX, 0, W - imgX, H, 0, s);
  k.box(imgX - 6 * s, 0, 6 * s, H, 0, RED);
  if (a.qr) {
    const q = 128 * s;
    k.box(W - q - 44 * s, H - q - 44 * s, q + 20 * s, q + 20 * s, 10 * s, WHITE);
    drawQr(k, a.qr, W - q - 34 * s, H - q - 34 * s, q);
  }

  drawLogo(k, a.logo, m, 36 * s, 58 * s, 260 * s);
  let y = 136 * s;
  k.kicker(d.label, m, y, 20 * s, RED, colW);
  y += 16 * s;
  const footY = H - 64 * s;
  const btnH = 60 * s;
  const btnY = footY - 24 * s - btnH;
  const pts = d.points.map((p) => p.trim()).filter(Boolean);

  if (d.style === "minimal" || !pts.length) {
    const used = k.fit(d.headline, m, y, colW, 190 * s, 50 * s, BLACK, 800, { lead: 1.1 });
    if (d.callout.trim()) k.fit(d.callout, m, y + used + 14 * s, colW, btnY - 24 * s - (y + used + 14 * s), 25 * s, GREY, 500);
  } else {
    const used = k.fit(d.headline, m, y, colW, 120 * s, 40 * s, BLACK, 800, { lead: 1.1 });
    let py = y + used + 14 * s;
    if (d.style === "info" && d.callout.trim()) {
      py += k.fit(d.callout, m, py, colW, 56 * s, 20 * s, GREY, 500) + 10 * s;
    }
    points(k, pts, d.style === "infographic", m, py, colW, btnY - 16 * s - py, s, 22 * s);
  }
  const person = d.name.trim();
  const bw = button(k, d.cta, m, btnY, person ? colW * 0.55 : colW, btnH, s);
  if (person) {
    const px = m + bw + 22 * s;
    const pw = colW - bw - 22 * s;
    k.fit(person, px, btnY, pw, 32 * s, 22 * s, BLACK, 800, { valign: "middle" });
    const sub = [d.designation.trim(), formatPhone(d.phone)].filter(Boolean).join(" · ");
    if (sub) k.fit(sub, px, btnY + 32 * s, pw, 28 * s, 16 * s, GREY, 500, { valign: "middle" });
  }
  footer(k, d, m, footY, colW, 52 * s, s);
}

// ---------- Saved templates: blocks on the charter grid ----------

function blocks(k: Kit, d: Design, a: Assets, layout: Layout) {
  const g = grid(d.format);
  const s = g.s;
  const rect = (b: Block) => ({
    x: g.area.x + b.x * g.cellW + g.gutter,
    y: g.area.y + b.y * g.cellH + g.gutter,
    w: b.w * g.cellW - 2 * g.gutter,
    h: b.h * g.cellH - 2 * g.gutter,
  });
  const pts = d.points.map((p) => p.trim()).filter(Boolean);
  for (const b of layout.blocks) {
    if (b.hidden) continue;
    const { x, y, w, h } = rect(b);
    switch (b.id) {
      case "logo": {
        const lh = Math.min(h, 84 * s);
        drawLogo(k, a.logo, x, y + (h - lh) / 2, lh, Math.min(w, 360 * s));
        // The thin gold accent at the end of a wide logo row.
        if (w > 480 * s) k.box(x + w - 70 * s, y + h / 2 - 3 * s, 70 * s, 6 * s, 3 * s, GOLD);
        break;
      }
      case "picture":
        frame(k, { ...d, highlight: "" }, a, x, y, w, h, 20 * s, s);
        break;
      case "highlight":
        if (d.highlight.trim()) panelText(k, b, d.highlight, "", x, y, w, h, s, { size: 150 * s, color: RED, weight: 800, lead: 1.04 });
        break;
      case "headline":
        if (d.headline.trim() || d.label.trim()) panelText(k, b, d.headline, d.label, x, y, w, h, s, { size: 96 * s, color: BLACK, weight: 800, lead: 1.12 });
        break;
      case "callout":
        if (d.callout.trim()) panelText(k, b, d.callout, "", x, y, w, h, s, { size: 46 * s, color: GREY, weight: 500, lead: 1.18 });
        break;
      case "points":
        points(k, pts, Boolean(b.numbered), x, y, w, h, s, Math.min(40 * s, (h / Math.max(1, pts.length)) * 0.42));
        break;
      case "button": {
        const bh = Math.min(h, 84 * s);
        button(k, d.cta, x, y + (h - bh) / 2, w, bh, s);
        break;
      }
      case "contact":
        contact(k, d, a, x, y, w, h, s);
        break;
      case "qr":
        if (a.qr) {
          const q = Math.min(w, h);
          drawQr(k, a.qr, x + (w - q) / 2, y + (h - q) / 2, q);
          k.c.strokeStyle = RULE;
          k.c.lineWidth = 2 * s;
          k.c.strokeRect(x + (w - q) / 2, y + (h - q) / 2, q, q);
        }
        break;
    }
  }
  footer(k, d, g.footer.x, g.footer.y, g.footer.w, g.footer.h, s);
}

/** A text block, plain or on a red or pink panel, with an optional kicker above it. */
function panelText(
  k: Kit,
  b: Block,
  text: string,
  kicker: string,
  x: number,
  y: number,
  w: number,
  h: number,
  s: number,
  t: { size: number; color: string; weight: number; lead: number },
) {
  const fill = b.fill ?? "none";
  let pad = 0;
  let color = t.color;
  let kickColor = RED;
  if (fill === "red") {
    k.box(x, y, w, h, 16 * s, RED);
    pad = Math.min(36 * s, h * 0.2);
    color = WHITE;
    kickColor = GOLD;
  } else if (fill === "pink") {
    k.box(x, y, w, h, 16 * s, PINK);
    pad = Math.min(36 * s, h * 0.2);
    if (t.color === BLACK) color = BLACK;
    k.box(x + pad, y + pad * 0.6, 70 * s, 5 * s, 2.5 * s, GOLD);
  }
  let ty = y + pad;
  let th = h - 2 * pad;
  if (kicker.trim()) {
    const ks = Math.min(28 * s, th * 0.18);
    k.kicker(kicker, x + pad, ty + ks, ks, kickColor, w - 2 * pad);
    ty += ks * 1.9;
    th -= ks * 1.9;
  }
  if (text.trim()) k.fit(text, x + pad, ty, w - 2 * pad, th, t.size, color, t.weight, { lead: t.lead, valign: fill === "none" ? "top" : "middle" });
}

/** The contact person: photo, name, designation and mobile. */
function contact(k: Kit, d: Design, a: Assets, x: number, y: number, w: number, h: number, s: number) {
  if (!d.name.trim() && !a.photo) return;
  let tx = x;
  if (a.photo) {
    const r = Math.min(h / 2, 60 * s);
    drawPhoto(k, a.photo, x + r, y + h / 2, r);
    tx = x + 2 * r + 22 * s;
  }
  const tw = w - (tx - x);
  const lines = [d.designation.trim(), formatPhone(d.phone)].filter(Boolean);
  const nameH = d.name.trim() ? Math.min(44 * s, h * 0.45) : 0;
  const lineH = Math.min(30 * s, (h - nameH) / Math.max(1, lines.length));
  let ty = y + (h - nameH - lines.length * lineH) / 2;
  if (nameH) {
    k.fit(d.name, tx, ty, tw, nameH, 36 * s, BLACK, 800, { valign: "middle" });
    ty += nameH;
  }
  lines.forEach((l, i) => k.text(l, tx, ty + lineH * 0.8 + i * lineH, lineH * 0.74, i === 0 ? GREY : BLACK, i === 0 ? 500 : 700, "left", tw));
}
