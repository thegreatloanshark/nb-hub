// Block layouts for the Direct Create Engine's saved templates. A template arranges the charter's
// blocks on a snapping grid, per format; colours, type, the logo artwork, the footer (audience line
// and small print) and the brand filter stay locked. Pure module: no Convex imports, so the page,
// the renderer and the server share the same rules.
import type { CreateFormat } from "./createAi";

export type BlockId = "logo" | "picture" | "highlight" | "headline" | "callout" | "points" | "button" | "contact" | "qr";
export type Fill = "none" | "red" | "pink";

export type Block = {
  id: BlockId;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden?: boolean;
  /** Text blocks only: plain on white, a red panel (white text) or a pale pink panel. */
  fill?: Fill;
  /** Points only: numbered (infographic) or bulleted (information-heavy). */
  numbered?: boolean;
};

export type Layout = { format: CreateFormat; blocks: Block[] };

export const BLOCK_IDS: BlockId[] = ["logo", "picture", "highlight", "headline", "callout", "points", "button", "contact", "qr"];

export const BLOCK_LABEL: Record<BlockId, string> = {
  logo: "Logo",
  picture: "Picture",
  highlight: "Big line",
  headline: "Headline (with kicker)",
  callout: "Supporting line",
  points: "Key points",
  button: "Button",
  contact: "Contact person",
  qr: "QR code",
};

/** Blocks whose text can sit on a red or pink panel. */
export const FILLABLE: BlockId[] = ["highlight", "headline", "callout"];

type Size = { w: number; h: number };
const FMT = {
  portrait: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
  landscape: { w: 1200, h: 627 },
} satisfies Record<CreateFormat, Size>;

/**
 * The grid for a format, in pixels: the content area between the top margin and the locked footer,
 * split into square-ish cells (12 columns on posts and stories, 24 on the landscape banner).
 */
export function grid(format: CreateFormat) {
  const { w: W, h: H } = FMT[format];
  if (format === "landscape") {
    const s = H / 627;
    const m = 52 * s;
    const top = 36 * s;
    const footY = H - 64 * s;
    const area = { x: m, y: top, w: W - 2 * m, h: footY - 16 * s - top };
    const cols = 24;
    const rows = Math.round(area.h / (area.w / cols));
    return { W, H, s, cols, rows, area, cellW: area.w / cols, cellH: area.h / rows, gutter: 10 * s, footer: { x: m, y: footY, w: W - 2 * m, h: 52 * s } };
  }
  const s = W / 1080;
  const m = 64 * s;
  const top = 48 * s;
  const footH = 70 * s;
  const footY = H - footH - 28 * s;
  const area = { x: m, y: top, w: W - 2 * m, h: footY - 24 * s - top };
  const cols = 12;
  const rows = Math.round(area.h / (area.w / cols));
  return { W, H, s, cols, rows, area, cellW: area.w / cols, cellH: area.h / rows, gutter: 12 * s, footer: { x: m, y: footY, w: W - 2 * m, h: footH } };
}
export type Grid = ReturnType<typeof grid>;

/** The smallest a block may be, in a 12-column grid (doubled across for the 24-column banner). */
const MIN: Record<BlockId, Size> = {
  logo: { w: 3, h: 1 },
  picture: { w: 3, h: 2 },
  highlight: { w: 3, h: 1 },
  headline: { w: 4, h: 2 },
  callout: { w: 4, h: 1 },
  points: { w: 4, h: 2 },
  button: { w: 3, h: 1 },
  contact: { w: 4, h: 2 },
  qr: { w: 2, h: 2 },
};

export function minSize(format: CreateFormat, id: BlockId): Size {
  const m = MIN[id];
  return format === "landscape" ? { w: m.w * 2, h: Math.max(m.h, id === "logo" || id === "button" ? 2 : m.h) } : m;
}

const overlaps = (a: Block, b: Block) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Visible blocks that overlap b. */
export function collisions(blocks: Block[], b: Block): Block[] {
  return blocks.filter((o) => o.id !== b.id && !o.hidden && !b.hidden && overlaps(o, b));
}

/** Keeps a block inside the grid and at least its minimum size. */
export function clampBlock(format: CreateFormat, b: Block): Block {
  const g = grid(format);
  const min = minSize(format, b.id);
  const w = Math.min(g.cols, Math.max(min.w, Math.round(b.w)));
  const h = Math.min(g.rows, Math.max(min.h, Math.round(b.h)));
  const x = Math.min(g.cols - w, Math.max(0, Math.round(b.x)));
  const y = Math.min(g.rows - h, Math.max(0, Math.round(b.y)));
  return { ...b, x, y, w, h };
}

/** A free spot for a block being shown again: its minimum size, top-left first. Null if the grid is full. */
export function freeSpot(format: CreateFormat, blocks: Block[], id: BlockId): Block | null {
  const g = grid(format);
  const { w, h } = minSize(format, id);
  for (let y = 0; y + h <= g.rows; y++) {
    for (let x = 0; x + w <= g.cols; x++) {
      const b: Block = { id, x, y, w, h };
      if (collisions(blocks, b).length === 0) return b;
    }
  }
  return null;
}

/**
 * Checks a layout against the charter's rules and returns a clean copy, or the problems.
 * Every block appears once; blocks stay on the grid, at least their minimum size, and don't
 * overlap; the logo is always shown; a headline or a big line carries the message.
 */
export function checkLayout(raw: unknown): { ok: true; layout: Layout } | { ok: false; errors: string[] } {
  const r = (raw ?? {}) as { format?: unknown; blocks?: unknown };
  const format = r.format as CreateFormat;
  if (!(format in FMT)) return { ok: false, errors: ["Pick a format."] };
  const list = Array.isArray(r.blocks) ? (r.blocks as Partial<Block>[]) : [];
  const g = grid(format);
  const errors: string[] = [];
  const blocks: Block[] = [];
  for (const id of BLOCK_IDS) {
    const found = list.filter((b) => b && b.id === id);
    if (found.length > 1) errors.push(`${BLOCK_LABEL[id]} appears more than once.`);
    const b = found[0];
    if (!b) {
      errors.push(`${BLOCK_LABEL[id]} is missing.`);
      continue;
    }
    const nums = [b.x, b.y, b.w, b.h];
    if (!nums.every((n) => typeof n === "number" && Number.isInteger(n))) {
      errors.push(`${BLOCK_LABEL[id]} isn't on the grid.`);
      continue;
    }
    const out: Block = { id, x: b.x!, y: b.y!, w: b.w!, h: b.h!, hidden: Boolean(b.hidden) || undefined };
    if (FILLABLE.includes(id)) out.fill = b.fill === "red" || b.fill === "pink" ? b.fill : "none";
    if (id === "points") out.numbered = Boolean(b.numbered);
    const min = minSize(format, id);
    if (!out.hidden) {
      if (out.x < 0 || out.y < 0 || out.x + out.w > g.cols || out.y + out.h > g.rows) errors.push(`${BLOCK_LABEL[id]} goes off the page.`);
      if (out.w < min.w || out.h < min.h) errors.push(`${BLOCK_LABEL[id]} is too small.`);
    }
    blocks.push(out);
  }
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i];
      const b = blocks[j];
      if (!a.hidden && !b.hidden && overlaps(a, b)) errors.push(`${BLOCK_LABEL[a.id]} and ${BLOCK_LABEL[b.id]} overlap.`);
    }
  }
  if (blocks.find((b) => b.id === "logo")?.hidden) errors.push("The logo is on every graphic: it can move, not hide.");
  if (blocks.filter((b) => b.id === "headline" || b.id === "highlight").every((b) => b.hidden)) {
    errors.push("Show the headline or the big line.");
  }
  return errors.length ? { ok: false, errors } : { ok: true, layout: { format, blocks } };
}

// ---------- Starting points ----------

export type StarterStyle = "minimal" | "infographic" | "info";

type Row = { id: BlockId; rows: number | "flex"; w?: number; fill?: Fill; numbered?: boolean };

const STACKS: Record<StarterStyle, Row[]> = {
  minimal: [
    { id: "logo", rows: 1, w: 5 },
    { id: "picture", rows: "flex" },
    { id: "highlight", rows: 1, w: 7, fill: "red" },
    { id: "headline", rows: 3 },
    { id: "callout", rows: 2 },
    { id: "button", rows: 1, w: 5 },
  ],
  infographic: [
    { id: "logo", rows: 1, w: 5 },
    { id: "headline", rows: 3 },
    { id: "picture", rows: "flex" },
    { id: "points", rows: 4, numbered: true },
    { id: "button", rows: 1, w: 5 },
  ],
  info: [
    { id: "logo", rows: 1, w: 5 },
    { id: "headline", rows: 3, fill: "red" },
    { id: "picture", rows: "flex" },
    { id: "callout", rows: 1 },
    { id: "points", rows: 3 },
    { id: "button", rows: 1, w: 5 },
  ],
};

const LANDSCAPE: Record<StarterStyle, Block[]> = {
  minimal: [
    { id: "logo", x: 0, y: 0, w: 8, h: 2 },
    { id: "headline", x: 0, y: 2, w: 13, h: 4, fill: "none" },
    { id: "callout", x: 0, y: 6, w: 13, h: 3, fill: "none" },
    { id: "button", x: 0, y: 9, w: 8, h: 2 },
  ],
  infographic: [
    { id: "logo", x: 0, y: 0, w: 8, h: 2 },
    { id: "headline", x: 0, y: 2, w: 13, h: 3, fill: "none" },
    { id: "points", x: 0, y: 5, w: 13, h: 4, numbered: true },
    { id: "button", x: 0, y: 9, w: 8, h: 2 },
  ],
  info: [
    { id: "logo", x: 0, y: 0, w: 8, h: 2 },
    { id: "headline", x: 0, y: 2, w: 13, h: 3, fill: "red" },
    { id: "callout", x: 0, y: 5, w: 13, h: 2, fill: "none" },
    { id: "points", x: 0, y: 7, w: 13, h: 2, numbered: false },
    { id: "button", x: 0, y: 9, w: 8, h: 2 },
  ],
};

/** The rest of the blocks, hidden, so every layout lists all of them. */
function withHidden(format: CreateFormat, shown: Block[]): Block[] {
  return BLOCK_IDS.map((id) => {
    const b = shown.find((s) => s.id === id);
    if (b) return { ...b, ...(FILLABLE.includes(id) ? { fill: b.fill ?? "none" } : {}), ...(id === "points" ? { numbered: Boolean(b.numbered) } : {}) };
    const min = minSize(format, id);
    return {
      id,
      x: 0,
      y: 0,
      w: min.w,
      h: min.h,
      hidden: true,
      ...(FILLABLE.includes(id) ? { fill: "none" as Fill } : {}),
      ...(id === "points" ? { numbered: false } : {}),
    };
  });
}

/** A starting arrangement for the template editor, close to the built-in style. */
export function starterLayout(format: CreateFormat, style: StarterStyle): Layout {
  const g = grid(format);
  if (format === "landscape") {
    return { format, blocks: withHidden(format, [...LANDSCAPE[style], { id: "picture", x: 13, y: 0, w: 11, h: g.rows }]) };
  }
  const scale = g.rows / 15;
  const stack = STACKS[style];
  const fixed = stack.map((r) => (r.rows === "flex" ? 0 : Math.max(1, Math.round(r.rows * scale))));
  const flex = Math.max(2, g.rows - fixed.reduce((a, b) => a + b, 0));
  let y = 0;
  const shown: Block[] = stack.map((r, i) => {
    const h = r.rows === "flex" ? flex : fixed[i];
    const b: Block = { id: r.id, x: 0, y, w: r.w ?? g.cols, h, fill: r.fill, numbered: r.numbered };
    y += h;
    return b;
  });
  return { format, blocks: withHidden(format, shown) };
}

/** Which copy a layout needs: key points only if the points block shows. */
export function shows(layout: Layout, id: BlockId): boolean {
  return layout.blocks.some((b) => b.id === id && !b.hidden);
}
