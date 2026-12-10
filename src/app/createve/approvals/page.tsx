"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import type { Layout } from "@convex/createve/lib/layout";
import { SOURCE_LABEL, STYLE_LABEL, TYPE_LABEL } from "@convex/createve/lib/workflow";
import { LayoutPreview } from "@/components/createve/LayoutPreview";
import { FORMATS, type FormatId } from "@/lib/create/presets";
import { errorMessage, formatDate } from "@/lib/cvformat";

type Queue = NonNullable<ReturnType<typeof useQueue>>;
type Item = Queue["toApprove"][number];

function useQueue() {
  return useStaffQuery(api.createve.requests.approvalQueue);
}

const AUDIENCE_LABEL = { one_vh: "One VH", all_vhs: "All VHs", internal: "Internal" } as const;

export default function ApprovalsPage() {
  const data = useQueue();
  const graphics = useStaffQuery(api.createve.graphics.pending);
  const templates = useStaffQuery(api.createve.templates.pending);
  if (data === undefined) return <main className="page muted">Loading…</main>;

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Approvals</h1>
        <span className="muted small">
          {data.isLead
            ? "Requests, graphics and templates wait here until you decide on them."
            : data.canSee
              ? "Approve or decline new requests. Graphics and templates are decided by the Brand lead."
              : "Requests left with you to review."}
        </span>
      </div>

      {data.canSee && (
        <section className="card">
          <h2>To approve {data.toApprove.length > 0 && <span className="muted">{data.toApprove.length}</span>}</h2>
          {data.toApprove.length === 0 ? (
            <p className="muted">Nothing waiting. New requests show up here.</p>
          ) : (
            data.toApprove.map((r) => (data.canDecide ? <ApproveCard key={r._id} r={r} /> : <ViewCard key={r._id} r={r} />))
          )}
        </section>
      )}

      {data.canSee && (
        <section className="card">
          <h2>Graphics {graphics && graphics.length > 0 && <span className="muted">{graphics.length}</span>}</h2>
          <p className="small muted">Made in the Create Engine. Approving opens clean downloads and Send to Socials for the maker.</p>
          {graphics === undefined ? null : graphics.length === 0 ? (
            <p className="muted">No graphics waiting.</p>
          ) : (
            graphics.map((g) => <GraphicCard key={g._id} g={g} readOnly={!data.isLead} />)
          )}
        </section>
      )}

      {data.canSee && (
        <section className="card">
          <h2>Templates {templates && templates.length > 0 && <span className="muted">{templates.length}</span>}</h2>
          <p className="small muted">Layouts the team arranged. Until you approve one, only its maker can use it.</p>
          {templates === undefined ? null : templates.length === 0 ? (
            <p className="muted">No templates waiting.</p>
          ) : (
            templates.map((t) => <TemplateCard key={t._id} t={t} readOnly={!data.isLead} />)
          )}
        </section>
      )}

      {/* Requests sent for review by an earlier build; the Brand lead decides them now. */}
      {data.inReview.length > 0 && (
        <section className="card">
          <h2>
            Left in review <span className="muted">{data.inReview.length}</span>
          </h2>
          {data.inReview.map((r) => (
            <ReviewCard key={r._id} r={r} />
          ))}
        </section>
      )}
    </main>
  );
}

function Summary({ r }: { r: Item }) {
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>
          <Link href={`/createve/requests/${r._id}`}>{r.title}</Link>
        </h3>
        <span className="small muted">Raised {formatDate(r._creationTime)}</span>
      </div>
      <div style={{ margin: "6px 0" }}>
        <span className="chip red">{TYPE_LABEL[r.type]}</span>
        {r.style && <span className="chip">{STYLE_LABEL[r.style]}</span>}
        {r.isChangeRequest && <span className="chip warn">Change</span>}
        <span className="chip">{AUDIENCE_LABEL[r.audience]}</span>
      </div>
      <p className="small muted" style={{ margin: "4px 0" }}>
        {r.requesterName ? `${r.requesterName}${r.requesterVertical ? `, ${r.requesterVertical}` : ""}` : "Automatic source"} ·{" "}
        {SOURCE_LABEL[r.source]}
      </p>
      <p style={{ whiteSpace: "pre-wrap", margin: "8px 0 4px" }}>{r.brief}</p>
      <p className="small" style={{ margin: "4px 0" }}>
        <strong>Purpose:</strong> {r.purpose}
      </p>
      {r.files.length > 0 && (
        <p className="small" style={{ margin: "4px 0" }}>
          <strong>Files:</strong>{" "}
          {r.files.map((f, i) => (
            <a key={f} href={f} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>
              File {i + 1}
            </a>
          ))}
        </p>
      )}
    </>
  );
}

function useRunner() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function ApproveCard({ r }: { r: Item }) {
  const approve = useStaffMutation(api.createve.requests.approve);
  const decline = useStaffMutation(api.createve.requests.decline);
  const { busy, error, run } = useRunner();
  const [mode, setMode] = useState<"decline" | null>(null);
  const [note, setNote] = useState("");

  return (
    <div className="card" style={{ background: "#fafafa" }}>
      <Summary r={r} />
      {mode === null ? (
        <div className="row" style={{ marginTop: 12 }}>
          <button disabled={busy} onClick={() => run(() => approve({ id: r._id }))}>
            Approve and route
          </button>
          <button className="secondary" disabled={busy} onClick={() => setMode("decline")}>
            Decline
          </button>
        </div>
      ) : (
        <form
          style={{ marginTop: 12 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => decline({ id: r._id, reason: note }));
            if (ok) setNote("");
          }}
        >
          <label htmlFor={`n-${r._id}`}>Reason (emailed to the requester)</label>
          <textarea id={`n-${r._id}`} value={note} onChange={(e) => setNote(e.target.value)} required />
          <div className="row" style={{ marginTop: 8 }}>
            <button type="submit" disabled={busy}>
              Decline request
            </button>
            <button type="button" className="secondary" onClick={() => setMode(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function ReviewCard({ r }: { r: Item }) {
  const review = useStaffMutation(api.createve.requests.review);
  const { busy, error, run } = useRunner();
  const [mode, setMode] = useState<"changes" | "declined" | null>(null);
  const [note, setNote] = useState("");

  return (
    <div className="card" style={{ background: "#fafafa" }}>
      <Summary r={r} />
      <p className="small">
        <span className="chip">In review</span> Sent to: {r.reviewer ?? "—"}
        {r.reviewDecision === "changes" && (
          <>
            {" · "}
            <span className="chip warn">Waiting for the requester&apos;s revised brief</span>
          </>
        )}
      </p>
      {r.reviewDecision === "changes" && r.reviewNote && <p className="small muted">Changes asked: {r.reviewNote}</p>}
      {r.canReview &&
        (mode === null ? (
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={busy} onClick={() => run(() => review({ id: r._id, decision: "approved" }))}>
              Approve and route
            </button>
            <button className="secondary" disabled={busy} onClick={() => setMode("changes")}>
              Ask for changes
            </button>
            <button className="secondary" disabled={busy} onClick={() => setMode("declined")}>
              Decline
            </button>
          </div>
        ) : (
          <form
            style={{ marginTop: 12 }}
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await run(() => review({ id: r._id, decision: mode, note }));
              if (ok) {
                setNote("");
                setMode(null);
              }
            }}
          >
            <label htmlFor={`rn-${r._id}`}>
              {mode === "changes" ? "What should change (emailed to the requester)" : "Reason (emailed to the requester)"}
            </label>
            <textarea id={`rn-${r._id}`} value={note} onChange={(e) => setNote(e.target.value)} required />
            <div className="row" style={{ marginTop: 8 }}>
              <button type="submit" disabled={busy}>
                {mode === "changes" ? "Ask for changes" : "Decline request"}
              </button>
              <button type="button" className="secondary" onClick={() => setMode(null)}>
                Cancel
              </button>
            </div>
          </form>
        ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

type PendingGraphic = NonNullable<ReturnType<typeof useStaffQuery<typeof api.createve.graphics.pending>>>[number];
type PendingTemplate = NonNullable<ReturnType<typeof useStaffQuery<typeof api.createve.templates.pending>>>[number];

/** A request as the view-only Admin sees it: the details, no decisions. */
function ViewCard({ r }: { r: Item }) {
  return (
    <div className="card" style={{ background: "#fafafa" }}>
      <Summary r={r} />
      <p className="small muted">Waiting for the Brand lead.</p>
    </div>
  );
}

function GraphicCard({ g, readOnly }: { g: PendingGraphic; readOnly: boolean }) {
  const decide = useStaffMutation(api.createve.graphics.decide);
  const { busy, error, run } = useRunner();
  const [mode, setMode] = useState<"changes" | "rejected" | null>(null);
  const [note, setNote] = useState("");
  return (
    <div className="card approval-graphic" style={{ background: "#fafafa" }}>
      {g.previewUrl && (
        <a href={g.previewUrl} target="_blank" rel="noreferrer" className="approval-thumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={g.previewUrl} alt={`Preview of ${g.title}`} />
        </a>
      )}
      <div>
        <h3 style={{ margin: 0 }}>
          <Link href={`/createve/create/studio?graphic=${g._id}`}>{g.title}</Link>
        </h3>
        <p className="small muted" style={{ margin: "4px 0" }}>
          {g.maker} · {g.purpose} · {FORMATS[g.format as FormatId]?.label ?? g.format} · version {g.version}
        </p>
        {g.brief && <p className="small" style={{ whiteSpace: "pre-wrap" }}>{g.brief}</p>}
        {readOnly ? (
          <p className="small muted">Waiting for the Brand lead.</p>
        ) : mode === null ? (
          <div className="row" style={{ marginTop: 10 }}>
            <button disabled={busy} onClick={() => run(() => decide({ id: g._id, decision: "approved" }))}>
              Approve
            </button>
            <button className="secondary" disabled={busy} onClick={() => setMode("changes")}>
              Ask for changes
            </button>
            <button className="secondary" disabled={busy} onClick={() => setMode("rejected")}>
              Reject
            </button>
          </div>
        ) : (
          <form
            style={{ marginTop: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(() => decide({ id: g._id, decision: mode, note }))) setNote("");
            }}
          >
            <label htmlFor={`g-${g._id}`}>{mode === "changes" ? "What should change" : "Reason"} (shown to {g.maker})</label>
            <textarea id={`g-${g._id}`} value={note} onChange={(e) => setNote(e.target.value)} required />
            <div className="row" style={{ marginTop: 8 }}>
              <button type="submit" disabled={busy}>
                {mode === "changes" ? "Ask for changes" : "Reject"}
              </button>
              <button type="button" className="secondary" onClick={() => setMode(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function TemplateCard({ t, readOnly }: { t: PendingTemplate; readOnly: boolean }) {
  const decide = useStaffMutation(api.createve.templates.decide);
  const { busy, error, run } = useRunner();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="card approval-graphic" style={{ background: "#fafafa" }}>
      <LayoutPreview layout={t.layout as Layout} width={180} />
      <div>
        <h3 style={{ margin: 0 }}>{t.name}</h3>
        <p className="small muted" style={{ margin: "4px 0" }}>
          {t.maker} · {FORMATS[t.format as FormatId]?.label ?? t.format} · {formatDate(t._creationTime)}
        </p>
        {readOnly ? (
          <p className="small muted">Waiting for the Brand lead.</p>
        ) : !rejecting ? (
          <div className="row" style={{ marginTop: 10 }}>
            <button disabled={busy} onClick={() => run(() => decide({ id: t._id, decision: "approved" }))}>
              Approve and share
            </button>
            <button className="secondary" disabled={busy} onClick={() => setRejecting(true)}>
              Don&apos;t approve
            </button>
          </div>
        ) : (
          <form
            style={{ marginTop: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              await run(() => decide({ id: t._id, decision: "rejected", note }));
            }}
          >
            <label htmlFor={`t-${t._id}`}>Reason (shown to {t.maker})</label>
            <textarea id={`t-${t._id}`} value={note} onChange={(e) => setNote(e.target.value)} required />
            <div className="row" style={{ marginTop: 8 }}>
              <button type="submit" disabled={busy}>
                Don&apos;t approve
              </button>
              <button type="button" className="secondary" onClick={() => setRejecting(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}
