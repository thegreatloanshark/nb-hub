"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { TEMPLATE_STATUS_LABEL, type TemplateStatus } from "@convex/createve/lib/graphics";
import {
  BLOCK_IDS,
  BLOCK_LABEL,
  FILLABLE,
  checkLayout,
  clampBlock,
  collisions,
  freeSpot,
  grid,
  starterLayout,
  type Block,
  type BlockId,
  type Fill,
  type Layout,
  type StarterStyle,
} from "@convex/createve/lib/layout";
import { FORMATS, STYLES, sampleDesign, type FormatId } from "@/lib/create/presets";
import { render, type Img, type Qr } from "@/lib/create/render";
import { errorMessage } from "@/lib/cvformat";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";

// "Arrange blocks": the Brand team saves its own layouts as templates. Blocks move, resize and
// show or hide on the charter grid, per format; colours, type, the logo artwork, the footer and the
// brand filter stay locked. A new template is private to its maker until the Brand lead approves it.

const FILL_LABEL: Record<Fill, string> = { none: "On white", red: "Red panel", pink: "Pink panel" };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

type Drag = { id: BlockId; mode: "move" | "resize"; startX: number; startY: number; orig: Block; pxPerCol: number; pxPerRow: number };

export default function TemplatesPage() {
  const data = useStaffQuery(api.createve.templates.list);
  const save = useStaffMutation(api.createve.templates.save);
  const archive = useStaffMutation(api.createve.templates.archive);

  const [layout, setLayout] = useState<Layout>(() => starterLayout("portrait", "minimal"));
  const [editingId, setEditingId] = useState<Id<"layoutTemplates"> | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<BlockId | null>("headline");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [logo, setLogo] = useState<Img | null>(null);
  const [font, setFont] = useState("Arial");
  const [qr, setQr] = useState<Qr | null>(null);

  useEffect(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-arimo").split(",")[0]?.trim();
    if (family) void Promise.all([document.fonts.load(`800 40px ${family}`), document.fonts.load(`500 40px ${family}`)]).then(() => setFont(family));
    loadImage("/assets/nbl-logo-trim.png").then(setLogo, () => setLogo(null));
    const m = QRCode.create(sampleDesign("portrait").link, { errorCorrectionLevel: "M" }).modules;
    setQr({ size: m.size, get: (x, y) => Boolean(m.get(y, x)) });
  }, []);

  const format = layout.format;
  const g = grid(format);
  const design = sampleDesign(format);

  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (c) render(c, design, { logo, art: null, photo: null, qr, font }, layout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, logo, qr, font]);

  const check = checkLayout(layout);

  function update(id: BlockId, next: Partial<Block>) {
    setLayout((l) => ({ ...l, blocks: l.blocks.map((b) => (b.id === id ? { ...b, ...next } : b)) }));
  }

  /** Moves or resizes a block, if it stays on the grid and doesn't land on another block. */
  function place(b: Block): boolean {
    const next = clampBlock(format, b);
    if (collisions(layout.blocks, next).length) return false;
    update(b.id, { x: next.x, y: next.y, w: next.w, h: next.h });
    return true;
  }

  function startDrag(e: ReactPointerEvent, b: Block, mode: Drag["mode"]) {
    const box = overlay.current?.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setSelected(b.id);
    const scale = box.width / g.W;
    drag.current = { id: b.id, mode, startX: e.clientX, startY: e.clientY, orig: b, pxPerCol: g.cellW * scale, pxPerRow: g.cellH * scale };
  }

  function onMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = Math.round((e.clientX - d.startX) / d.pxPerCol);
    const dy = Math.round((e.clientY - d.startY) / d.pxPerRow);
    const o = d.orig;
    place(d.mode === "move" ? { ...o, x: o.x + dx, y: o.y + dy } : { ...o, w: o.w + dx, h: o.h + dy });
  }

  function endDrag() {
    drag.current = null;
  }

  function onKey(e: React.KeyboardEvent, b: Block) {
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const s = step[e.key];
    if (!s) return;
    e.preventDefault();
    place(e.shiftKey ? { ...b, w: b.w + s[0], h: b.h + s[1] } : { ...b, x: b.x + s[0], y: b.y + s[1] });
  }

  function toggle(b: Block) {
    setError("");
    if (!b.hidden) {
      if (b.id === "logo") return setError("The logo is on every graphic: it can move, not hide.");
      update(b.id, { hidden: true });
      return;
    }
    const fits = clampBlock(format, { ...b, hidden: false });
    if (!collisions(layout.blocks, fits).length) return update(b.id, { hidden: undefined, x: fits.x, y: fits.y, w: fits.w, h: fits.h });
    const spot = freeSpot(format, layout.blocks, b.id);
    if (!spot) return setError(`No room for the ${BLOCK_LABEL[b.id].toLowerCase()}. Make some space first.`);
    update(b.id, { hidden: undefined, x: spot.x, y: spot.y, w: spot.w, h: spot.h });
    setSelected(b.id);
  }

  function start(fmt: FormatId, style: StarterStyle) {
    setLayout(starterLayout(fmt, style));
    setEditingId(null);
    setName("");
    setError("");
    setNotice("");
  }

  async function onSave() {
    setError("");
    setNotice("");
    if (!check.ok) return setError(check.errors.join(" "));
    setBusy(true);
    try {
      const res = await save({ id: editingId ?? undefined, name, layout });
      setEditingId(res.id);
      setNotice(res.status === "approved" ? "Saved and shared with the team." : "Saved. You can use it now; the team can once the Brand lead approves it.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const pct = (b: Block) => ({
    left: `${((g.area.x + b.x * g.cellW) / g.W) * 100}%`,
    top: `${((g.area.y + b.y * g.cellH) / g.H) * 100}%`,
    width: `${((b.w * g.cellW) / g.W) * 100}%`,
    height: `${((b.h * g.cellH) / g.H) * 100}%`,
  });
  const sel = layout.blocks.find((b) => b.id === selected) ?? null;

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Templates</h1>
        <Link href="/createve/create/studio" className="small">
          Back to the studio
        </Link>
      </div>
      <p className="muted small">
        Arrange the charter&apos;s blocks on the grid: drag to move, drag the corner to resize, or select a block and use the arrow keys
        (Shift and arrows to resize). Colours, type, logo artwork and the footer are fixed. A new template is yours to use straight away
        and goes to the Brand lead; the team sees it once approved.
      </p>

      <div className="tpl">
        <section className="card tpl-tools">
          <label>Format</label>
          <div className="segmented" role="group">
            {(Object.keys(FORMATS) as FormatId[]).map((f) => (
              <button key={f} type="button" aria-pressed={f === format} onClick={() => start(f, "minimal")}>
                {FORMATS[f].label}
              </button>
            ))}
          </div>
          <label>Start from</label>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {(Object.keys(STYLES) as StarterStyle[]).map((s) => (
              <button key={s} type="button" className="secondary small" onClick={() => start(format, s)}>
                {STYLES[s].label}
              </button>
            ))}
          </div>

          <label style={{ marginTop: 14 }}>Blocks</label>
          <ul className="tpl-blocks">
            {BLOCK_IDS.map((id) => {
              const b = layout.blocks.find((x) => x.id === id)!;
              return (
                <li key={id} className={selected === id ? "on" : ""}>
                  <label className="small" style={{ display: "flex", gap: 8, alignItems: "center", margin: 0 }}>
                    <input type="checkbox" style={{ width: "auto" }} checked={!b.hidden} disabled={id === "logo"} onChange={() => toggle(b)} />
                    {BLOCK_LABEL[id]}
                  </label>
                  {!b.hidden && (
                    <button type="button" className="link small" onClick={() => setSelected(id)}>
                      {selected === id ? "Selected" : "Select"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {sel && !sel.hidden && (FILLABLE.includes(sel.id) || sel.id === "points") && (
            <div style={{ marginTop: 10 }}>
              <label>{BLOCK_LABEL[sel.id]}</label>
              {FILLABLE.includes(sel.id) && (
                <div className="segmented" role="group">
                  {(Object.keys(FILL_LABEL) as Fill[]).map((f) => (
                    <button key={f} type="button" aria-pressed={(sel.fill ?? "none") === f} onClick={() => update(sel.id, { fill: f })}>
                      {FILL_LABEL[f]}
                    </button>
                  ))}
                </div>
              )}
              {sel.id === "points" && (
                <div className="segmented" role="group">
                  <button type="button" aria-pressed={Boolean(sel.numbered)} onClick={() => update("points", { numbered: true })}>
                    Numbered
                  </button>
                  <button type="button" aria-pressed={!sel.numbered} onClick={() => update("points", { numbered: false })}>
                    Bullets
                  </button>
                </div>
              )}
            </div>
          )}

          <label htmlFor="tpl-name" style={{ marginTop: 14 }}>
            Template name
          </label>
          <input id="tpl-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lender live, photo left" />
          {!check.ok && (
            <ul className="small error" style={{ paddingLeft: 18 }}>
              {check.errors.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="small chip ok" role="status" style={{ display: "block" }}>
              {notice}
            </p>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" disabled={busy || !check.ok || name.trim().length < 2} onClick={() => void onSave()}>
              {busy ? "Saving…" : editingId ? "Save changes" : data?.isLead ? "Save and share" : "Save template"}
            </button>
            {editingId && (
              <button type="button" className="secondary" onClick={() => start(format, "minimal")}>
                New template
              </button>
            )}
          </div>
        </section>

        <section className="card tpl-stage">
          <div className="tpl-canvas" style={{ aspectRatio: `${g.W} / ${g.H}`, width: `min(100%, calc(75vh * ${(g.W / g.H).toFixed(4)}))` }}>
            <canvas ref={canvas} width={g.W} height={g.H} aria-label="Template preview with sample words" />
            <div
              ref={overlay}
              className="tpl-overlay"
              onPointerMove={onMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onPointerDown={() => setSelected(null)}
            >
              <div
                className="tpl-grid"
                style={{
                  left: `${(g.area.x / g.W) * 100}%`,
                  top: `${(g.area.y / g.H) * 100}%`,
                  width: `${(g.area.w / g.W) * 100}%`,
                  height: `${(g.area.h / g.H) * 100}%`,
                  backgroundSize: `${100 / g.cols}% ${100 / g.rows}%`,
                }}
              />
              {layout.blocks
                .filter((b) => !b.hidden)
                .map((b) => (
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${BLOCK_LABEL[b.id]}: column ${b.x + 1}, row ${b.y + 1}, ${b.w} by ${b.h}`}
                    className={`tpl-block${selected === b.id ? " on" : ""}`}
                    style={pct(b)}
                    onPointerDown={(e) => startDrag(e, b, "move")}
                    onKeyDown={(e) => onKey(e, b)}
                    onFocus={() => setSelected(b.id)}
                  >
                    <span className="tpl-tag">{BLOCK_LABEL[b.id]}</span>
                    <span className="tpl-handle" aria-hidden onPointerDown={(e) => startDrag(e, b, "resize")} />
                  </div>
                ))}
            </div>
          </div>
          <p className="small muted">
            {FORMATS[format].label}: {g.cols} × {g.rows} grid. Sample words shown; the footer with the audience line and small print is fixed.
          </p>
        </section>
      </div>

      <section className="card">
        <h2>Saved templates</h2>
        {data === undefined ? (
          <p className="muted">Loading…</p>
        ) : data.templates.length === 0 ? (
          <p className="muted">None yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Format</th>
                <th>By</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.templates.map((t) => (
                <tr key={t._id}>
                  <td>{t.name}</td>
                  <td>{FORMATS[t.format as FormatId]?.label ?? t.format}</td>
                  <td>{t.maker}</td>
                  <td>
                    <span className={`chip ${t.status === "approved" ? "ok" : t.status === "rejected" ? "warn" : ""}`}>
                      {TEMPLATE_STATUS_LABEL[t.status as TemplateStatus]}
                    </span>
                    {t.note && <div className="small muted">{t.note}</div>}
                  </td>
                  <td className="row" style={{ gap: 6 }}>
                    {(t.mine || data.isLead) && (
                      <>
                        <button
                          type="button"
                          className="secondary small"
                          onClick={() => {
                            setLayout(t.layout as Layout);
                            setEditingId(t._id);
                            setName(t.name);
                            setNotice("");
                            setError("");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="secondary small"
                          onClick={() => {
                            if (window.confirm(`Remove "${t.name}"? Graphics made with it keep their layout.`)) void archive({ id: t._id });
                          }}
                        >
                          Remove
                        </button>
                      </>
                    )}
                    {t.usable && (
                      <Link className="small" href={`/createve/create/studio?template=${t._id}`}>
                        Use
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
