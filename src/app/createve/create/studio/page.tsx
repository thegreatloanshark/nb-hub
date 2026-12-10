"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { GRAPHIC_STATUS_LABEL, type GraphicStatus } from "@convex/createve/lib/graphics";
import { shows, type Layout } from "@convex/createve/lib/layout";
import { fullPrompt } from "@convex/createve/lib/imagePrompt";
import { PLATFORMS, PLATFORM_LABEL, type Platform } from "@convex/createve/lib/socials";
import {
  ARTS,
  AUDIENCES,
  FORMATS,
  PURPOSES,
  STYLES,
  applyCopy,
  artFor,
  blankDesign,
  fileName,
  mixed,
  qrLink,
  type ArtId,
  type Audience,
  type Copy,
  type Design,
  type FormatId,
  type StyleId,
} from "@/lib/create/presets";
import { render, watermark, type Img, type Qr } from "@/lib/create/render";
import { errorMessage, formatDateTime } from "@/lib/cvformat";
import { useStaffAction, useStaffMutation, useStaffQuery } from "@/lib/viewer";

// Direct Create Engine, for the Brand team. Layouts are frozen by the brand charter: the three
// built-in styles, or a template saved with "Arrange blocks" (/create/templates). Cloudflare Workers
// AI improves the brief and writes the copy; drawn art in the charter colours fills the picture
// frame unless someone presses "Make picture" or uploads their own. Every graphic is saved to the
// library and goes to the Brand lead for approval; until then only a watermarked draft downloads.
// Deep links (e.g. a Hub tile): /create/studio?format=story&style=infographic&audience=borrowers,
// and /create/studio?graphic=<id> reopens a saved graphic.

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("blob:") && !src.startsWith("data:") && !src.startsWith("/")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function canvasBlob(el: HTMLCanvasElement, type = "image/png"): Promise<Blob | null> {
  return new Promise((resolve) => el.toBlob(resolve, type));
}

type Busy = null | "polish" | "write" | "save" | "submit" | "other";
type Template = { _id: Id<"layoutTemplates">; name: string; format: string; layout: Layout; status: string; usable: boolean; mine: boolean };

export default function CreatePage() {
  const status = useStaffQuery(api.createve.create.status);
  const polish = useStaffAction(api.createve.create.polish);
  const write = useStaffAction(api.createve.create.write);
  const templates = useStaffQuery(api.createve.templates.list, status?.allowed ? {} : "skip");
  const uploadUrl = useStaffMutation(api.createve.graphics.generateUploadUrl);
  const saveGraphic = useStaffMutation(api.createve.graphics.save);
  const submitGraphic = useStaffMutation(api.createve.graphics.submit);
  const withdraw = useStaffMutation(api.createve.graphics.withdraw);
  const toSocials = useStaffMutation(api.createve.graphics.toSocials);
  const needsDesigner = useStaffMutation(api.createve.graphics.needsDesigner);

  const canvas = useRef<HTMLCanvasElement>(null);
  const [d, setD] = useState<Design>(blankDesign);
  const set = (patch: Partial<Design>) => setD((x) => ({ ...x, ...patch }));
  const [layout, setLayout] = useState<Layout | null>(null);
  const [templateId, setTemplateId] = useState<Id<"layoutTemplates"> | null>(null);
  const [copy, setCopy] = useState<Copy | null>(null);
  const [suggestion, setSuggestion] = useState<{ brief: string; notes: string[] } | null>(null);
  // The picture in the frame: an upload (stored), else the drawn art.
  const [art, setArt] = useState<Img | null>(null);
  const [pictureId, setPictureId] = useState<Id<"_storage"> | null>(null);
  const [photo, setPhoto] = useState<Img | null>(null);
  const [photoId, setPhotoId] = useState<Id<"_storage"> | null>(null);
  const [logo, setLogo] = useState<Img | null>(null);
  const [font, setFont] = useState("Arial");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Phones: the form folds away so the preview, which sits under it, is in reach.
  const [folded, setFolded] = useState(false);
  const preview = useRef<HTMLElement>(null);

  // The saved graphic this page is editing, and what was last saved (to tell unsaved changes).
  const [graphicId, setGraphicId] = useState<Id<"graphics"> | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const graphic = useStaffQuery(api.createve.graphics.get, graphicId ? { id: graphicId } : "skip");
  const [panel, setPanel] = useState<null | "socials" | "designer">(null);

  const on = status?.enabled === true;
  const key = useMemo(() => JSON.stringify({ d, layout, templateId, pictureId, photoId }), [d, layout, templateId, pictureId, photoId]);
  const dirty = savedKey !== key;
  const gStatus = (graphic?.status ?? null) as GraphicStatus | null;
  const approved = gStatus === "approved" && !dirty;
  const isLead = status?.me?.role === "branding_lead";

  // Deep links: the Hub's presets, or a saved graphic.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const g = q.get("graphic");
    if (g) {
      setGraphicId(g as Id<"graphics">);
      return;
    }
    const f = q.get("format");
    const st = q.get("style");
    const au = q.get("audience");
    setD((x) => ({
      ...x,
      ...(f && f in FORMATS ? { format: f as FormatId } : {}),
      ...(st && st in STYLES ? { style: st as StyleId } : {}),
      ...(au && au in AUDIENCES ? { audience: au as Audience } : {}),
    }));
  }, []);

  // ?template=<id> from the Templates page: start with that template once the list arrives.
  const [wantTemplate, setWantTemplate] = useState<string | null>(null);
  useEffect(() => {
    setWantTemplate(new URLSearchParams(window.location.search).get("template"));
  }, []);
  useEffect(() => {
    if (!wantTemplate || !templates) return;
    setWantTemplate(null);
    const t = templates.templates.find((x) => x._id === wantTemplate && x.usable);
    if (t) {
      setTemplateId(t._id);
      setLayout(t.layout as Layout);
      set({ format: t.format as FormatId });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantTemplate, templates]);

  // Reopening a saved graphic: load its working copy once.
  useEffect(() => {
    if (!graphic || loadedId === graphic._id) return;
    setLoadedId(graphic._id);
    const design = { ...blankDesign(), ...(graphic.design as Partial<Design>) };
    setD(design);
    setLayout((graphic.layout as Layout | null) ?? null);
    setTemplateId(graphic.templateId);
    setPictureId(graphic.pictureId);
    setPhotoId(graphic.photoId);
    setSavedKey(
      JSON.stringify({ d: design, layout: graphic.layout ?? null, templateId: graphic.templateId, pictureId: graphic.pictureId, photoId: graphic.photoId }),
    );
    if (graphic.pictureUrl) loadImage(graphic.pictureUrl).then(setArt, () => setArt(null));
    else setArt(null);
    if (graphic.photoUrl) loadImage(graphic.photoUrl).then(setPhoto, () => setPhoto(null));
    else setPhoto(null);
  }, [graphic, loadedId]);

  // Arimo (the charter's primary type) for the canvas, and the approved logo.
  useEffect(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-arimo").split(",")[0]?.trim();
    if (family) {
      void Promise.all([document.fonts.load(`800 40px ${family}`), document.fonts.load(`500 40px ${family}`)]).then(() => setFont(family));
    }
    loadImage("/assets/nbl-logo-trim.png").then(setLogo, () => setLogo(null));
  }, []);

  const link = qrLink(d.link);
  const [qr, setQr] = useState<Qr | null>(null);
  useEffect(() => {
    if (!link) return setQr(null);
    try {
      const m = QRCode.create(link, { errorCorrectionLevel: "M" }).modules;
      setQr({ size: m.size, get: (x, y) => Boolean(m.get(y, x)) });
    } catch {
      setQr(null);
    }
  }, [link]);

  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (c) render(c, d, { logo, art, photo, qr, font }, layout);
  }, [d, layout, logo, art, photo, qr, font]);

  async function run<T>(kind: Exclude<Busy, null>, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      return await fn();
    } catch (e) {
      setError(errorMessage(e));
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function improve() {
    const res = await run("polish", () =>
      polish({ brief: d.brief, purpose: d.purpose, audience: d.audience, output: (template?.name ?? STYLES[d.style].label).toLowerCase() + " graphic" }),
    );
    if (res) setSuggestion(res);
  }

  async function writeCopy() {
    const res = await run("write", () => write({ brief: d.brief, purpose: d.purpose, audience: d.audience }));
    if (!res) return;
    setCopy(res);
    setD((x) => applyCopy(x, res));
    showPreviewOnPhone();
  }

  /** An image prompt in the brand charter for this graphic's photo, to run in ChatGPT, Gemini or another tool. */
  async function copyImagePrompt() {
    const subject = (copy?.scene || d.brief).trim();
    const text = fullPrompt({
      format: d.format,
      audience: d.audience,
      medium: "photo",
      purpose: `the photograph for a NoBroker Loans ${d.purpose.toLowerCase()} graphic; the words and logo are added afterwards in CreateVE`,
      subject,
      composition: "one clear subject, with calm, empty space where the headline will sit",
      mood: "natural daylight, warm and neutral tones, calm and confident",
      textMode: "none",
      headline: "",
      subline: "",
      cta: "",
      details: [],
      useReference: false,
      referenceNote: "",
      followUps: [],
    });
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Image prompt copied. Paste it into ChatGPT or another image tool, then upload the photo here.");
    } catch {
      setError("Couldn't copy the prompt. Allow clipboard access and try again.");
    }
  }

  function showPreviewOnPhone() {
    if (!window.matchMedia("(max-width: 860px)").matches) return;
    setFolded(true);
    requestAnimationFrame(() => {
      const el = preview.current?.previousElementSibling; // the folded form bar, then the preview
      const bar = document.querySelector(".topbar")?.getBoundingClientRect().height ?? 0;
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - bar - 12, behavior: "smooth" });
    });
  }

  async function upload(blob: Blob): Promise<Id<"_storage">> {
    const target = await uploadUrl();
    const res = await fetch(target, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
    if (!res.ok) throw new Error("Upload failed. Try again.");
    return ((await res.json()) as { storageId: Id<"_storage"> }).storageId;
  }

  async function readImage(file: File | undefined, max: number): Promise<{ img: Img; file: File } | null> {
    setError("");
    if (!file) return null;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > max) {
      setError(`Use a JPG, PNG or WebP under ${Math.round(max / 1_000_000)} MB.`);
      return null;
    }
    try {
      return { img: await loadImage(URL.createObjectURL(file)), file };
    } catch {
      setError("That image couldn't be read.");
      return null;
    }
  }

  async function onPhoto(file: File | undefined) {
    const got = await readImage(file, 8_000_000);
    if (!got) return;
    const id = await run("other", () => upload(got.file));
    if (!id) return;
    setPhoto(got.img);
    setPhotoId(id);
  }

  async function onArt(file: File | undefined) {
    const got = await readImage(file, 15_000_000);
    if (!got) return;
    const id = await run("other", () => upload(got.file));
    if (!id) return;
    setArt(got.img);
    setPictureId(id);
  }

  function dropPicture() {
    setArt(null);
    setPictureId(null);
  }

  function save(blob: Blob, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /** A copy of the preview with the draft watermark. */
  function watermarked(): HTMLCanvasElement | null {
    const el = canvas.current;
    if (!el) return null;
    const out = document.createElement("canvas");
    out.width = el.width;
    out.height = el.height;
    const c = out.getContext("2d")!;
    c.drawImage(el, 0, 0);
    watermark(c);
    return out;
  }

  /** Saves the working copy with its clean and watermarked PNGs. Returns the graphic's id. */
  async function persist(): Promise<Id<"graphics">> {
    const el = canvas.current;
    const wm = watermarked();
    if (!el || !wm) throw new Error("The preview isn't ready.");
    const [clean, draft] = await Promise.all([canvasBlob(el), canvasBlob(wm)]);
    if (!clean || !draft) throw new Error("Couldn't make the image. Try again.");
    const [imageId, previewId] = await Promise.all([upload(clean), upload(draft)]);
    const id = await saveGraphic({
      id: graphicId ?? undefined,
      design: d,
      layout: layout ?? undefined,
      templateId: templateId ?? undefined,
      pictureId: pictureId ?? undefined,
      photoId: photoId ?? undefined,
      imageId,
      previewId,
    });
    setSavedKey(key);
    if (id !== graphicId) {
      setLoadedId(id);
      setGraphicId(id);
      window.history.replaceState(null, "", `/createve/create/studio?graphic=${id}`);
    }
    return id;
  }

  async function saveDraft() {
    if (await run("save", persist)) setNotice("Saved to the library.");
  }

  async function submit() {
    const res = await run("submit", async () => submitGraphic({ id: await persist() }));
    if (res) setNotice(res === "approved" ? "Approved and saved. Clean downloads are ready." : "Sent to the Brand lead for approval.");
  }

  async function downloadDraft() {
    const wm = watermarked();
    const blob = wm && (await canvasBlob(wm));
    if (blob) save(blob, fileName(d).replace(/\.png$/, "-DRAFT.png"));
  }

  async function downloadPng() {
    const blob = canvas.current && (await canvasBlob(canvas.current));
    if (blob) save(blob, fileName(d));
    else setError("Couldn't make the PNG. Try again.");
  }

  async function downloadPdf() {
    const el = canvas.current;
    if (!el) return;
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: el.width > el.height ? "landscape" : "portrait", unit: "px", format: [el.width, el.height], hotfixes: ["px_scaling"] });
    pdf.addImage(el.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, el.width, el.height);
    save(pdf.output("blob"), fileName(d).replace(/\.png$/, ".pdf"));
  }

  async function downloadPpt() {
    const el = canvas.current;
    if (!el) return;
    const { default: PptxGenJS } = await import("pptxgenjs");
    const ppt = new PptxGenJS();
    const wIn = 10;
    const hIn = (wIn * el.height) / el.width;
    ppt.defineLayout({ name: "CREATIVE", width: wIn, height: hIn });
    ppt.layout = "CREATIVE";
    const slide = ppt.addSlide();
    slide.addImage({ data: el.toDataURL("image/png"), x: 0, y: 0, w: wIn, h: hIn });
    slide.addNotes([d.headline, d.callout, ...d.points].filter(Boolean).join("\n"));
    const blob = (await ppt.write({ outputType: "blob" })) as Blob;
    save(blob, fileName(d).replace(/\.png$/, ".pptx"));
  }

  const usable = (templates?.templates ?? []).filter((t) => t.usable) as Template[];
  const template = templateId ? usable.find((t) => t._id === templateId) ?? null : null;

  function pickTemplate(id: string) {
    if (!id) {
      setTemplateId(null);
      setLayout(null);
      return;
    }
    const t = usable.find((x) => x._id === id);
    if (!t) return;
    setTemplateId(t._id);
    setLayout(t.layout);
    set({ format: t.format as FormatId });
  }

  if (status === undefined) return <main className="page muted">Loading…</main>;
  if (!status.allowed) {
    return (
      <main className="page narrow">
        <div className="card">
          <h1>Create Engine</h1>
          <p>The Create Engine is for the Brand team. To ask for a creative, raise a request in NB 360.</p>
        </div>
      </main>
    );
  }

  const f = FORMATS[d.format];
  const needsPoints = layout ? shows(layout, "points") : d.style !== "minimal";
  const editable = !graphic || graphic.canEdit;
  const decided = gStatus && gStatus !== "draft";

  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <span className="kicker">NoBroker Loans · Direct Create Engine</span>
          <h1>
            On-brand graphics, <em>ready to post</em>
          </h1>
          <p>
            Write a brief, let the AI shape it to the brand charter and write the words, pick the art or add a photo, and
            send it to the Brand lead. Layouts, logo, colours and type are fixed by the charter.
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <Link href="/createve/create" className="hero-link">
              Chat
            </Link>
            <Link href="/createve/library" className="hero-link">
              Library
            </Link>
            <Link href="/createve/create/templates" className="hero-link">
              Templates
            </Link>
            {graphicId && (
              // A full load, so nothing from this graphic carries over.
              <a href="/createve/create/studio" className="hero-link">
                Start a new graphic
              </a>
            )}
          </div>
        </div>
      </section>

      <main className="page create">
        <section className={`card create-form${folded ? " folded" : ""}`}>
          <button type="button" className="create-fold" aria-expanded={!folded} aria-controls="create-body" onClick={() => setFolded((x) => !x)}>
            <span>
              <strong>Brief, words and picture</strong>
              {folded && d.headline.trim() && <span className="small muted">{d.headline}</span>}
            </span>
            <span className="create-fold-act">{folded ? "Edit" : "Hide"}</span>
          </button>
          <div id="create-body" className="create-body">
            {!on && (
              <p className="chip warn" style={{ display: "block", marginTop: 0 }}>
                The AI isn&apos;t connected yet. You can still type the words yourself; everything else works.
              </p>
            )}
            {graphic && !graphic.canEdit && (
              <p className="chip warn" style={{ display: "block", marginTop: 0 }}>
                {gStatus === "pending" ? "Waiting for the Brand lead. Withdraw it to change it." : "Only its maker or the Brand lead can change this graphic."}
              </p>
            )}

            <fieldset disabled={!editable} className="create-steps">
              <Step n={1} title="Brief">
                <label>Audience</label>
                <Segmented options={Object.entries(AUDIENCES)} value={d.audience} onPick={(v) => set({ audience: v as Audience })} />
                <label htmlFor="purpose">Purpose</label>
                <select id="purpose" value={d.purpose} onChange={(e) => set({ purpose: e.target.value, art: artFor(e.target.value) })}>
                  {PURPOSES.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
                <label htmlFor="brief">What is it about?</label>
                <textarea
                  id="brief"
                  value={d.brief}
                  maxLength={1200}
                  onChange={(e) => set({ brief: e.target.value })}
                  placeholder="e.g. Bajaj Housing Finance is now live for LAP in Pune and Mumbai. Partners should log files with their RM."
                />
                <div className="row" style={{ marginTop: 10 }}>
                  <button type="button" className="secondary" disabled={!on || busy !== null || d.brief.trim().length < 3} onClick={() => void improve()}>
                    {busy === "polish" ? "Improving…" : "Improve my brief"}
                  </button>
                  <button type="button" disabled={!on || busy !== null || d.brief.trim().length < 3} onClick={() => void writeCopy()}>
                    {busy === "write" ? "Writing…" : "Write the words"}
                  </button>
                </div>
                {suggestion && (
                  <div className="suggestion">
                    <div className="small" style={{ fontWeight: 800 }}>
                      Improved brief
                    </div>
                    <p style={{ margin: "6px 0" }}>{suggestion.brief}</p>
                    {suggestion.notes.length > 0 && (
                      <ul className="small muted" style={{ margin: "0 0 8px", paddingLeft: 18 }}>
                        {suggestion.notes.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    )}
                    <div className="row">
                      <button
                        type="button"
                        className="small"
                        onClick={() => {
                          set({ brief: suggestion.brief });
                          setSuggestion(null);
                        }}
                      >
                        Use this
                      </button>
                      <button type="button" className="secondary small" onClick={() => setSuggestion(null)}>
                        Keep mine
                      </button>
                    </div>
                  </div>
                )}
              </Step>

              <Step n={2} title="Format and layout">
                <label>Where will it go?</label>
                <Segmented
                  options={Object.entries(FORMATS).map(([id, x]) => [id, x.label])}
                  value={d.format}
                  onPick={(v) => {
                    set({ format: v as FormatId });
                    if (layout && layout.format !== v) pickTemplate("");
                  }}
                />
                <p className="hint">{f.hint}</p>
                <label>Style</label>
                <Segmented
                  options={Object.entries(STYLES).map(([id, x]) => [id, x.label])}
                  value={template ? "" : d.style}
                  onPick={(v) => {
                    pickTemplate("");
                    set({ style: v as StyleId });
                  }}
                />
                <p className="hint">{template ? "Using a saved template." : STYLES[d.style].hint}</p>
                <label htmlFor="template">Or a saved template</label>
                <select id="template" value={templateId ?? ""} onChange={(e) => pickTemplate(e.target.value)}>
                  <option value="">None: use the style above</option>
                  {usable.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name} · {FORMATS[t.format as FormatId]?.label ?? t.format}
                      {t.status !== "approved" ? " (private, waiting for approval)" : ""}
                    </option>
                  ))}
                </select>
                {templateId && !template && templates !== undefined && (
                  <p className="hint">This graphic uses a template that is no longer listed; its layout is kept.</p>
                )}
                <p className="hint">
                  <Link href="/createve/create/templates">Arrange blocks into a new template</Link>
                </p>
              </Step>

              <Step n={3} title="Words">
                <Field label="Big line" value={d.highlight} options={copy?.highlight} onChange={(v) => set({ highlight: v })} max={30} />
                <Field label="Kicker" value={d.label} options={copy?.label} onChange={(v) => set({ label: v })} max={40} />
                <Field label="Headline" value={d.headline} options={copy?.headline} onChange={(v) => set({ headline: v })} max={90} />
                <Field label="Supporting line" value={d.callout} options={copy?.callout} onChange={(v) => set({ callout: v })} max={120} />
                <Field label="Button" value={d.cta} options={copy?.cta} onChange={(v) => set({ cta: v })} max={30} />
                {needsPoints && (
                  <>
                    <label>Key points</label>
                    {[0, 1, 2].map((i) => (
                      <input
                        key={i}
                        aria-label={`Key point ${i + 1}`}
                        value={d.points[i] ?? ""}
                        maxLength={70}
                        style={{ marginBottom: 6 }}
                        onChange={(e) => {
                          const next = [...d.points];
                          next[i] = e.target.value;
                          set({ points: next });
                        }}
                      />
                    ))}
                  </>
                )}
              </Step>

              <Step n={4} title="Picture">
                <label>Drawn art</label>
                <div className="art-choices" role="group" aria-label="Art">
                  {(Object.entries(ARTS) as [ArtId, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="choice"
                      aria-pressed={!art && d.art === id}
                      onClick={() => {
                        dropPicture();
                        set({ art: id });
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="hint">Drawn in the brand colours. The AI picks one when it writes the words; change it any time.</p>
                <label htmlFor="art">Or a photograph</label>
                <div className="row">
                  <button type="button" className="secondary" disabled={d.brief.trim().length < 3 && !copy?.scene} onClick={() => void copyImagePrompt()}>
                    Copy image prompt
                  </button>
                  {art && (
                    <button type="button" className="secondary small" onClick={dropPicture}>
                      Back to the drawn art
                    </button>
                  )}
                </div>
                <p className="hint">
                  A prompt in the brand charter, from the brief. Run it in ChatGPT, Gemini or another image tool, then upload the photo below.
                </p>
                <input id="art" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void onArt(e.target.files?.[0])} />
              </Step>

              <details className="create-more">
                <summary>Contact person, QR code and small print (optional)</summary>
                <div className="grid-fields">
                  <div>
                    <label htmlFor="cname">Name</label>
                    <input id="cname" value={d.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. your RM's name" />
                  </div>
                  <div>
                    <label htmlFor="cdes">Designation</label>
                    <input id="cdes" value={d.designation} maxLength={40} onChange={(e) => set({ designation: e.target.value })} />
                  </div>
                  <div>
                    <label htmlFor="cphone">Mobile</label>
                    <input id="cphone" value={d.phone} maxLength={16} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} placeholder="10-digit mobile" />
                  </div>
                  <div>
                    <label htmlFor="cphoto">Photo</label>
                    <input id="cphoto" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void onPhoto(e.target.files?.[0])} />
                    {photo && (
                      <button
                        type="button"
                        className="secondary small"
                        onClick={() => {
                          setPhoto(null);
                          setPhotoId(null);
                        }}
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>
                {layout && !shows(layout, "contact") && (d.name || photo) && <p className="hint">This template doesn&apos;t show a contact person.</p>}
                <label htmlFor="clink">Link for a QR code</label>
                <input id="clink" value={d.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://…" />
                {d.link.trim() && !link && <p className="small chip warn">That doesn&apos;t look like a web link.</p>}
                {layout && !shows(layout, "qr") && link && <p className="hint">This template doesn&apos;t show a QR code.</p>}
                <label htmlFor="csmall">Small print</label>
                <input id="csmall" value={d.disclaimer} maxLength={200} onChange={(e) => set({ disclaimer: e.target.value })} placeholder="*T&Cs apply. Subject to lender eligibility." />
              </details>
            </fieldset>
          </div>
        </section>

        <section ref={preview} className="card create-preview">
          {graphic && (
            <div className="graphic-status">
              <span className={`chip ${gStatus === "approved" ? "ok" : gStatus === "changes" || gStatus === "rejected" ? "warn" : ""}`}>
                {GRAPHIC_STATUS_LABEL[gStatus!]}
              </span>
              <span className="small muted">
                {graphic.version > 0 ? `Version ${graphic.version}` : "Not submitted yet"} · by {graphic.maker}
                {graphic.decidedBy && gStatus !== "pending" && gStatus !== "draft" && ` · ${gStatus === "approved" ? "approved" : "decided"} by ${graphic.decidedBy}`}
              </span>
              {dirty && <span className="chip">Unsaved changes</span>}
              {graphic.note && (gStatus === "changes" || gStatus === "rejected") && (
                <p className="small" style={{ margin: "6px 0 0" }}>
                  <strong>{gStatus === "changes" ? "Changes asked:" : "Reason:"}</strong> {graphic.note}
                </p>
              )}
            </div>
          )}
          <div className="preview-frame">
            <canvas ref={canvas} width={f.w} height={f.h} aria-label="Preview of your graphic" />
            {!approved && <span className="preview-draft">Draft</span>}
          </div>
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

          <div className="row" style={{ gap: 8, marginTop: 14 }}>
            {editable && (
              <>
                <button type="button" disabled={busy !== null} onClick={() => void submit()}>
                  {busy === "submit" ? "Sending…" : isLead ? "Approve and save" : gStatus === "changes" ? "Send the changes for approval" : "Send for approval"}
                </button>
                <button type="button" className="secondary" disabled={busy !== null || (!dirty && graphicId !== null)} onClick={() => void saveDraft()}>
                  {busy === "save" ? "Saving…" : "Save draft"}
                </button>
              </>
            )}
            {gStatus === "pending" && graphic?.isMaker && (
              <button type="button" className="secondary" disabled={busy !== null} onClick={() => void run("other", () => withdraw({ id: graphicId! }))}>
                Withdraw to change it
              </button>
            )}
            {copy && editable && (
              <button type="button" className="secondary" onClick={() => setD((x) => mixed(x, copy))}>
                Mix and match
              </button>
            )}
          </div>

          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            {approved ? (
              <>
                <button type="button" onClick={() => void downloadPng()}>
                  Download PNG
                </button>
                <button type="button" className="secondary" onClick={() => void downloadPdf()}>
                  PDF
                </button>
                <button type="button" className="secondary" onClick={() => void downloadPpt()}>
                  PowerPoint
                </button>
                <button type="button" className="secondary" onClick={() => setPanel(panel === "socials" ? null : "socials")}>
                  Send to Socials
                </button>
              </>
            ) : (
              <button type="button" className="secondary" onClick={() => void downloadDraft()}>
                Download draft (watermarked)
              </button>
            )}
            <button type="button" className="secondary" onClick={() => setPanel(panel === "designer" ? null : "designer")}>
              Needs a designer
            </button>
          </div>
          {!approved && <p className="small muted">Clean PNG, PDF and PowerPoint downloads open once the Brand lead approves this version.</p>}

          {panel === "socials" && graphicId && (
            <SocialsForm
              busy={busy !== null}
              onCancel={() => setPanel(null)}
              onSend={async (platforms, caption) => {
                const n = await run("other", () => toSocials({ id: graphicId, platforms, caption }));
                if (n) {
                  setPanel(null);
                  setNotice(`${n} Socials draft${n === 1 ? "" : "s"} made. ${isLead ? "Publish from Socials." : "The Brand lead publishes them."}`);
                }
              }}
            />
          )}
          {panel === "designer" && (
            <DesignerForm
              busy={busy !== null}
              open={graphic?.requestId ?? null}
              onCancel={() => setPanel(null)}
              onSend={async (note) => {
                const id = await run("other", async () => needsDesigner({ id: graphicId && !dirty ? graphicId : await persist(), note: note || undefined }));
                if (id) {
                  setPanel(null);
                  setNotice("A CreateVE request was raised with this draft. It waits in the Approval queue.");
                }
              }}
            />
          )}

          <p className="small muted">
            {f.w} × {f.h}. Brand rules: {status.brandVersion}. {template ? `Template: ${template.name}.` : ""}
          </p>

          {graphic && graphic.history.length > 0 && (
            <details className="create-more">
              <summary>Versions ({graphic.history.length})</summary>
              <ul className="timeline" style={{ marginTop: 10 }}>
                {graphic.history.map((h) => (
                  <li key={h.version}>
                    <strong>Version {h.version}</strong> · sent by {h.by}, {formatDateTime(h.at)}
                    <div className="small muted">
                      {h.decision
                        ? `${h.decision === "approved" ? "Approved" : h.decision === "changes" ? "Changes asked" : "Not approved"} by ${h.decidedBy}${h.decidedAt ? `, ${formatDateTime(h.decidedAt)}` : ""}`
                        : "Waiting for the Brand lead"}
                      {h.note ? ` · ${h.note}` : ""}
                    </div>
                    {(h.imageUrl ?? h.previewUrl) && (
                      <a href={h.imageUrl ?? h.previewUrl!} target="_blank" rel="noreferrer" className="small">
                        {h.imageUrl ? "Open the approved file" : "Open the draft"}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {decided && graphic?.requestId && (
            <p className="small">
              Designer request: <Link href={`/createve/requests/${graphic.requestId}`}>open it</Link>
            </p>
          )}
        </section>
      </main>
    </>
  );
}

function SocialsForm({ busy, onSend, onCancel }: { busy: boolean; onSend: (p: Platform[], caption: string) => void; onCancel: () => void }) {
  const [picked, setPicked] = useState<Platform[]>(["linkedin", "instagram"]);
  const [caption, setCaption] = useState("");
  return (
    <form
      className="suggestion"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(picked, caption);
      }}
    >
      <div className="small" style={{ fontWeight: 800 }}>
        Send to Socials
      </div>
      <div className="row" style={{ flexWrap: "wrap", margin: "8px 0" }}>
        {PLATFORMS.map((p) => (
          <label key={p} className="small" style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}>
            <input
              type="checkbox"
              style={{ width: "auto" }}
              checked={picked.includes(p)}
              onChange={(e) => setPicked((x) => (e.target.checked ? [...x, p] : x.filter((y) => y !== p)))}
            />
            {PLATFORM_LABEL[p]}
          </label>
        ))}
      </div>
      <label htmlFor="sc-caption">Caption (you can change it in Socials)</label>
      <textarea id="sc-caption" value={caption} maxLength={2200} onChange={(e) => setCaption(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <button type="submit" className="small" disabled={busy || picked.length === 0}>
          Make the drafts
        </button>
        <button type="button" className="secondary small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DesignerForm({ busy, open, onSend, onCancel }: { busy: boolean; open: string | null; onSend: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState("");
  return (
    <form
      className="suggestion"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(note);
      }}
    >
      <div className="small" style={{ fontWeight: 800 }}>
        Needs a designer
      </div>
      <p className="small muted" style={{ margin: "4px 0 8px" }}>
        Raises a CreateVE request with the brief, the lines and a link to this draft. It goes to the Approval queue like any request.
        {open && " A request was raised for this graphic before; a new one is allowed only if that was declined."}
      </p>
      <label htmlFor="nd-note">What should the designer do? (optional)</label>
      <textarea id="nd-note" value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <button type="submit" className="small" disabled={busy}>
          Raise the request
        </button>
        <button type="button" className="secondary small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="create-group">
      <legend>
        <span className="step-n">{n}</span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function Segmented({ options, value, onPick }: { options: [string, string][]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="segmented" role="group">
      {options.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Field({ label, value, options, onChange, max }: { label: string; value: string; options?: string[]; onChange: (v: string) => void; max: number }) {
  const id = `f-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <div className="create-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
      {options && options.length > 1 && (
        <div className="choices small-choices">
          {options.map((p) => (
            <button key={p} type="button" className="choice" aria-pressed={p === value} onClick={() => onChange(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
