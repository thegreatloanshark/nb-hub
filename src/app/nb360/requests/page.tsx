"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import {
  AUDIENCES,
  REQUEST_TYPES,
  STYLES,
  STYLE_LABEL,
  TYPE_LABEL,
  typeTakesStyle,
  type Audience,
  type RequestType,
  type Style,
} from "@convex/createve/lib/workflow";
import { Empty, Pill } from "@/components/nb360/ui";
import { errorMessage, fmtDate } from "@/lib/format";

const AUDIENCE_LABEL: Record<Audience, string> = {
  one_vh: "Just me / my vertical",
  all_vhs: "All VHs",
  internal: "Internal team",
};

const links = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);

// Request a creative from Branding, and follow my requests. Requests go to CreateVE, where the Brand
// lead approves each one before it is routed (video to Ben, graphics to Huma, the rest to the lead).
export default function RequestsPage() {
  const mine = useQuery(api.createve.requester.mine, {});
  const shared = useQuery(api.createve.requester.sharedWithAll, {});
  const raise = useMutation(api.createve.requester.raise);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<RequestType>("poster");
  const [style, setStyle] = useState<Style>("minimalistic");
  const [brief, setBrief] = useState("");
  const [purpose, setPurpose] = useState("");
  const [files, setFiles] = useState("");
  const [audience, setAudience] = useState<Audience>("one_vh");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Creative requests</h1>
          <p className="muted">Ask Branding for a poster, deck, video or event creative. The Brand lead approves each request first.</p>
        </div>
        {!open && <button onClick={() => { setOpen(true); setDone(null); }}>Request a creative</button>}
      </div>
      {done && <p className="success">{done}</p>}

      {open && (
        <form
          className="card form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const r = await raise({
                title,
                type,
                style: typeTakesStyle(type) ? style : undefined,
                brief,
                purpose,
                files: links(files),
                audience,
              });
              setDone(`Request sent. Tracking code ${r.trackingCode}.`);
              setOpen(false);
              setTitle("");
              setBrief("");
              setPurpose("");
              setFiles("");
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="grid2">
            <label className="field">
              <span>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
            </label>
            <label className="field">
              <span>What do you need?</span>
              <select value={type} onChange={(e) => setType(e.target.value as RequestType)}>
                {REQUEST_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </label>
            {typeTakesStyle(type) && (
              <label className="field">
                <span>Style</span>
                <select value={style} onChange={(e) => setStyle(e.target.value as Style)}>
                  {STYLES.map((s) => (
                    <option key={s} value={s}>
                      {STYLE_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>Who is it for?</span>
              <select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABEL[a]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Brief</span>
            <textarea rows={5} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={4000} required />
          </label>
          <label className="field">
            <span>Purpose (where and how it will be used)</span>
            <input value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={1000} required />
          </label>
          <label className="field">
            <span>Reference files (Google Drive links, optional)</span>
            <textarea rows={2} value={files} onChange={(e) => setFiles(e.target.value)} placeholder="https://drive.google.com/…" />
          </label>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <h2>My requests</h2>
      {mine === undefined ? (
        <p className="muted">Loading…</p>
      ) : mine.length === 0 ? (
        <Empty>You haven&apos;t requested anything yet.</Empty>
      ) : (
        <div className="stack">
          {mine.map((r) => (
            <MyRequest key={r.trackingCode} r={r} />
          ))}
        </div>
      )}

      {shared && shared.length > 0 && (
        <section className="home-wall">
          <h2>Shared by Branding with all VHs</h2>
          <ul className="feed card">
            {shared.map((s) => (
              <li key={s._id}>
                <div className="feed-meta">
                  <Pill tone="plain">{TYPE_LABEL[s.type]}</Pill>
                  <span className="muted small">{fmtDate(s.at)}</span>
                </div>
                <div>
                  {s.driveLink ? (
                    <a href={s.driveLink} target="_blank" rel="noreferrer">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

type Mine = NonNullable<ReturnType<typeof useQuery<typeof api.createve.requester.mine>>>[number];

function MyRequest({ r }: { r: Mine }) {
  const revise = useMutation(api.createve.requester.revise);
  const askChanges = useMutation(api.createve.requester.askChanges);
  const [mode, setMode] = useState<"revise" | "changes" | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tone = r.stage === "declined" ? "bad" : r.stage === "shared" || r.stage === "delivered" ? "ok" : "wait";
  return (
    <article className="card">
      <div className="section-head">
        <h3>
          {r.title} <span className="muted small mono">{r.trackingCode}</span>
        </h3>
        <Pill tone={tone}>{r.stageLabel}</Pill>
      </div>
      <p className="small muted">
        {TYPE_LABEL[r.type]}
        {r.style ? ` · ${STYLE_LABEL[r.style]}` : ""} · raised {fmtDate(r.raisedAt)}
        {r.deadline ? ` · due ${fmtDate(r.deadline)}` : ""}
        {r.isChangeRequest ? " · change request" : ""}
      </p>
      {r.declineReason && <p className="error">Declined: {r.declineReason}</p>}
      {r.changesAsked !== undefined && (
        <p className="hint">Branding asked for changes{r.changesAsked ? `: “${r.changesAsked}”` : ""}. Send a revised brief below.</p>
      )}
      {r.deliveredLinks.length > 0 && (
        <p>
          {r.deliveredLinks.map((l) => (
            <a key={l.version} href={l.driveLink} target="_blank" rel="noreferrer" style={{ marginRight: 12 }}>
              Open v{l.version}
            </a>
          ))}
        </p>
      )}
      <div className="row">
        {r.changesAsked !== undefined && mode !== "revise" && (
          <button className="secondary" onClick={() => { setMode("revise"); setText(r.brief); }}>
            Send a revised brief
          </button>
        )}
        {r.canRequestChanges && mode !== "changes" && (
          <button className="secondary" onClick={() => { setMode("changes"); setText(""); }}>
            Ask for changes
          </button>
        )}
      </div>
      {mode && (
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const args = { trackingCode: r.trackingCode, brief: text, files: links(files) };
              if (mode === "revise") await revise(args);
              else await askChanges(args);
              setMode(null);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span>{mode === "revise" ? "Revised brief" : "What should change?"}</span>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} required />
          </label>
          <label className="field">
            <span>More Drive links (optional)</span>
            <input value={files} onChange={(e) => setFiles(e.target.value)} />
          </label>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button disabled={busy}>Send</button>
            <button type="button" className="secondary" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
