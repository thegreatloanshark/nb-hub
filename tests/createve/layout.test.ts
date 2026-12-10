import { describe, expect, it } from "vitest";
import { canEdit, canUseTemplate, graphicTitle, statusOnSubmit, canCreate } from "../../convex/createve/lib/graphics";
import { BLOCK_IDS, checkLayout, clampBlock, collisions, freeSpot, grid, starterLayout, type Layout } from "../../convex/createve/lib/layout";
import { cleanCopy } from "../../convex/createve/lib/createAi";

const FORMATS = ["portrait", "square", "story", "landscape"] as const;
const STYLES = ["minimal", "infographic", "info"] as const;

describe("charter grid", () => {
  it("has 12 columns on posts and stories, 24 on the banner, with near-square cells", () => {
    for (const f of FORMATS) {
      const g = grid(f);
      expect(g.cols).toBe(f === "landscape" ? 24 : 12);
      expect(g.cellH / g.cellW).toBeGreaterThan(0.85);
      expect(g.cellH / g.cellW).toBeLessThan(1.15);
      expect(g.area.y + g.area.h).toBeLessThan(g.footer.y);
    }
  });

  it("starts every format and style with a valid layout", () => {
    for (const f of FORMATS) {
      for (const s of STYLES) {
        const l = starterLayout(f, s);
        const r = checkLayout(l);
        expect(r.ok, `${f} ${s}: ${!r.ok && r.errors.join(" ")}`).toBe(true);
        expect(l.blocks.map((b) => b.id).sort()).toEqual([...BLOCK_IDS].sort());
      }
    }
  });
});

describe("checkLayout", () => {
  const base = () => starterLayout("portrait", "minimal");

  it("refuses overlaps, a hidden logo, no message, and blocks off the page", () => {
    const l = base();
    const head = l.blocks.find((b) => b.id === "headline")!;
    const pic = l.blocks.find((b) => b.id === "picture")!;
    const overlap: Layout = { ...l, blocks: l.blocks.map((b) => (b.id === "headline" ? { ...b, y: pic.y } : b)) };
    expect(checkLayout(overlap)).toMatchObject({ ok: false });

    const noLogo: Layout = { ...l, blocks: l.blocks.map((b) => (b.id === "logo" ? { ...b, hidden: true } : b)) };
    expect(checkLayout(noLogo)).toEqual({ ok: false, errors: ["The logo is on every graphic: it can move, not hide."] });

    const silent: Layout = { ...l, blocks: l.blocks.map((b) => (b.id === "headline" || b.id === "highlight" ? { ...b, hidden: true } : b)) };
    expect(checkLayout(silent)).toEqual({ ok: false, errors: ["Show the headline or the big line."] });

    const off: Layout = { ...l, blocks: l.blocks.map((b) => (b.id === "headline" ? { ...b, x: 10 } : b)) };
    expect(checkLayout(off).ok).toBe(false);
    expect(head.w).toBe(12);
  });

  it("refuses missing or duplicate blocks and fractional positions", () => {
    const l = base();
    expect(checkLayout({ ...l, blocks: l.blocks.slice(1) }).ok).toBe(false);
    expect(checkLayout({ ...l, blocks: [...l.blocks, l.blocks[0]] }).ok).toBe(false);
    expect(checkLayout({ ...l, blocks: l.blocks.map((b) => (b.id === "qr" ? { ...b, x: 0.5 } : b)) }).ok).toBe(false);
    expect(checkLayout({ format: "poster", blocks: [] }).ok).toBe(false);
  });

  it("drops unknown options and keeps only the charter's fills", () => {
    const l = base();
    const r = checkLayout({ ...l, blocks: l.blocks.map((b) => (b.id === "headline" ? { ...b, fill: "gold", colour: "#00f" } : b)) });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const h = r.layout.blocks.find((b) => b.id === "headline")!;
      expect(h.fill).toBe("none");
      expect(h).not.toHaveProperty("colour");
    }
  });
});

describe("moving blocks", () => {
  it("clamps to the grid and the minimum size", () => {
    const g = grid("square");
    const b = clampBlock("square", { id: "qr", x: 20, y: -3, w: 1, h: 1 });
    expect(b).toMatchObject({ x: g.cols - 2, y: 0, w: 2, h: 2 });
  });

  it("finds a free spot for a block being shown, or none when the grid is full", () => {
    const l = starterLayout("portrait", "minimal");
    // The starter fills the page: nothing fits until something makes room.
    expect(freeSpot("portrait", l.blocks, "qr")).toBeNull();
    const roomy = l.blocks.map((b) => (b.id === "picture" ? { ...b, w: 8 } : b));
    const spot = freeSpot("portrait", roomy, "qr");
    expect(spot).toMatchObject({ x: 8, w: 2, h: 2 });
    expect(collisions(roomy, spot!)).toEqual([]);
  });
});

describe("graphics rules", () => {
  it("approves the Brand lead's own graphics on submit", () => {
    expect(statusOnSubmit("branding_lead")).toBe("approved");
    expect(statusOnSubmit("graphics")).toBe("pending");
    expect(statusOnSubmit("video")).toBe("pending");
  });

  it("is for the Brand team only", () => {
    expect(canCreate("graphics")).toBe(true);
    expect(canCreate("video")).toBe(true);
    expect(canCreate("leadership")).toBe(false);
    expect(canCreate("internal")).toBe(false);
  });

  it("lets the maker or the Brand lead edit, but not while it waits", () => {
    expect(canEdit({ role: "graphics", isMaker: true, status: "changes" }).ok).toBe(true);
    expect(canEdit({ role: "video", isMaker: false, status: "draft" }).ok).toBe(false);
    expect(canEdit({ role: "branding_lead", isMaker: false, status: "approved" }).ok).toBe(true);
    expect(canEdit({ role: "graphics", isMaker: true, status: "pending" }).ok).toBe(false);
  });

  it("keeps a template private to its maker until approved", () => {
    expect(canUseTemplate({ status: "pending", makerId: "a" }, "a")).toBe(true);
    expect(canUseTemplate({ status: "pending", makerId: "a" }, "b")).toBe(false);
    expect(canUseTemplate({ status: "approved", makerId: "a" }, "b")).toBe(true);
    expect(canUseTemplate({ status: "approved", makerId: "a", archived: true }, "a")).toBe(false);
    expect(canUseTemplate({ status: "rejected", makerId: "a" }, "a")).toBe(false);
  });

  it("titles a graphic from its lines", () => {
    expect(graphicTitle({ headline: "  A   new lender " })).toBe("A new lender");
    expect(graphicTitle({})).toBe("Untitled graphic");
    expect(graphicTitle({ headline: "x".repeat(100) }).length).toBe(78);
  });
});

describe("pictures", () => {
  it("keeps the model's scene unless it breaks the rules", () => {
    expect(cleanCopy({ scene: "  A family  outside their new home " }).scene).toBe("A family outside their new home");
    expect(cleanCopy({ scene: "The best home loan!" }).scene).toBe("");
    expect(cleanCopy({}).scene).toBe("");
  });
});
