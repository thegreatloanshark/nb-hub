"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { GRAPHIC_STATUSES, GRAPHIC_STATUS_LABEL, type GraphicStatus } from "@convex/createve/lib/graphics";
import { FORMATS, PURPOSES, type FormatId } from "@/lib/create/presets";
import { formatDate } from "@/lib/cvformat";
import { useStaffQuery } from "@/lib/viewer";

// The Create Engine's library: every graphic the Brand team has made, with its status. Drafts
// and graphics waiting for approval show their watermarked preview; approved ones their clean file.

const DAY = 24 * 60 * 60 * 1000;
const dayStart = (s: string) => (s ? new Date(`${s}T00:00:00`).getTime() : undefined);

export default function LibraryPage() {
  const [status, setStatus] = useState<GraphicStatus | "">("");
  const [maker, setMaker] = useState("");
  const [purpose, setPurpose] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const data = useStaffQuery(api.createve.graphics.list, {
    status: status || undefined,
    makerId: (maker || undefined) as Id<"people"> | undefined,
    purpose: purpose || undefined,
    from: dayStart(from),
    to: to ? dayStart(to)! + DAY : undefined,
  });

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Library</h1>
        <div className="row">
          <Link href="/createve/create/templates" className="small">
            Templates
          </Link>
          <Link href="/createve/create/studio" className="button-link">
            New graphic
          </Link>
        </div>
      </div>

      <section className="card filter-bar" aria-label="Filters">
        <div className="filter">
          <label htmlFor="lf-status">Status</label>
          <select id="lf-status" value={status} onChange={(e) => setStatus(e.target.value as GraphicStatus | "")}>
            <option value="">Any</option>
            {GRAPHIC_STATUSES.map((s) => (
              <option key={s} value={s}>
                {GRAPHIC_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="lf-maker">Made by</label>
          <select id="lf-maker" value={maker} onChange={(e) => setMaker(e.target.value)}>
            <option value="">Anyone</option>
            {data?.team.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="lf-purpose">Purpose</label>
          <select id="lf-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">Any</option>
            {PURPOSES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="lf-from">From</label>
          <input id="lf-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="filter">
          <label htmlFor="lf-to">To</label>
          <input id="lf-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {(status || maker || purpose || from || to) && (
          <button
            type="button"
            className="secondary small filter-clear"
            onClick={() => {
              setStatus("");
              setMaker("");
              setPurpose("");
              setFrom("");
              setTo("");
            }}
          >
            Clear
          </button>
        )}
      </section>

      {data === undefined ? (
        <p className="muted">Loading…</p>
      ) : data.rows.length === 0 ? (
        <section className="card">
          <p className="muted">No graphics match. Make one in the Create Engine.</p>
        </section>
      ) : (
        <div className="library">
          {data.rows.map((g) => (
            <Link key={g._id} href={`/createve/create/studio?graphic=${g._id}`} className="card library-item">
              <div className="library-thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {(g.imageUrl ?? g.previewUrl) && <img src={g.imageUrl ?? g.previewUrl!} alt="" loading="lazy" />}
              </div>
              <div className="library-meta">
                <span className={`chip ${g.status === "approved" ? "ok" : g.status === "changes" || g.status === "rejected" ? "warn" : ""}`}>
                  {GRAPHIC_STATUS_LABEL[g.status]}
                </span>
                <strong>{g.title}</strong>
                <span className="small muted">
                  {g.purpose} · {FORMATS[g.format as FormatId]?.label ?? g.format}
                </span>
                <span className="small muted">
                  {g.maker}, {formatDate(g._creationTime)}
                  {g.version > 0 && ` · v${g.version}`}
                  {g.status === "approved" && g.decidedBy && ` · approved by ${g.decidedBy}`}
                </span>
                {g.note && (g.status === "changes" || g.status === "rejected") && <span className="small">“{g.note}”</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
