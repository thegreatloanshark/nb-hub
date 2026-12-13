"use client";

import Link from "next/link";
import { use, useState } from "react";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import type { Id } from "@convex/_generated/dataModel";
import {
  AUDIENCES,
  SOURCE_LABEL,
  STAGE_LABEL,
  STYLE_LABEL,
  TYPE_LABEL,
  allowedNextStages,
  isClosed,
  type Stage,
} from "@convex/createve/lib/workflow";
import { PLATFORM_LABEL, POST_STATUS_LABEL } from "@convex/createve/lib/socials";
import { errorMessage, formatDate, formatDateTime, fromDateInput, isOverdue, toDateInput } from "@/lib/cvformat";

const AUDIENCE_LABEL: Record<(typeof AUDIENCES)[number], string> = {
  one_vh: "One VH or vertical",
  all_vhs: "All VHs",
  internal: "Internal team",
};

const REVIEW_LABEL = { approved: "Approved", changes: "Changes asked", declined: "Declined" } as const;

const MOVE_LABEL: Partial<Record<Stage, string>> = {
  todo: "Move to To do",
  in_progress: "Start work",
  done: "Mark Done",
};

export default function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const requestId = id as Id<"creativeRequests">;
  const data = useStaffQuery(api.createve.requests.detail, { id });
  const moveStage = useStaffMutation(api.createve.requests.moveStage);
  const setDeadline = useStaffMutation(api.createve.requests.setDeadline);
  const addAsset = useStaffMutation(api.createve.requests.addAsset);
  const decideShare = useStaffMutation(api.createve.requests.decideShare);
  const decline = useStaffMutation(api.createve.requests.decline);
  const approve = useStaffMutation(api.createve.requests.approve);
  const review = useStaffMutation(api.createve.requests.review);
  const retryAsana = useStaffMutation(api.createve.requests.retryAsana);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  // An open note form for a request left in review: asking for changes or declining.
  const [noteFor, setNoteFor] = useState<"changes" | "declined" | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (data === undefined) return <main className="page muted">Loading…</main>;
  if (data === null) {
    return (
      <main className="page narrow">
        <div className="card">
          <h1>Request not found</h1>
          <Link href="/createve/board">Back to the Board</Link>
        </div>
      </main>
    );
  }

  const { request: r, viewer } = data;
  const closed = isClosed(r.stage);
  const moves = viewer.asanaOwnsStage ? [] : allowedNextStages(r.stage).filter((s) => s in MOVE_LABEL);
  // The Admin declines only new requests; once work has started, only the Brand lead can.
  const canDecline =
    (viewer.isLead || (viewer.canDecide && r.stage === "raised")) &&
    r.stage !== "in_review" &&
    allowedNextStages(r.stage).includes("declined");

  return (
    <main className="page">
      <p className="small">
        <Link href="/createve/board">← Board</Link>
      </p>
      <div className="grid2">
        <div>
          <section className="card">
            <p className="muted small">
              {SOURCE_LABEL[r.source]} · raised {formatDateTime(r._creationTime)}
            </p>
            <h1>{r.title}</h1>
            <p>
              <span className="chip red">{TYPE_LABEL[r.type]}</span>
              {r.style && <span className="chip">{STYLE_LABEL[r.style]}</span>}
              <span className="chip">{STAGE_LABEL[r.stage]}</span>
            </p>
            {data.parent && (
              <p className="small">
                Change request on <Link href={`/createve/requests/${data.parent._id}`}>{data.parent.title}</Link>
              </p>
            )}
            <dl className="dl">
              <dt>Brief</dt>
              <dd>{r.brief}</dd>
              <dt>Purpose</dt>
              <dd>{r.purpose}</dd>
              <dt>For</dt>
              <dd>{AUDIENCE_LABEL[r.audience]}</dd>
              <dt>Requested by</dt>
              <dd>
                {r.requesterName ? (
                  <>
                    {r.requesterName}
                    {r.requesterVertical ? ` (${r.requesterVertical})` : ""} ·{" "}
                    <a href={`mailto:${r.requesterEmail}`}>{r.requesterEmail}</a>
                  </>
                ) : (
                  "Automatic source"
                )}
              </dd>
              <dt>Reference files</dt>
              <dd>
                {r.files.length === 0
                  ? "None"
                  : r.files.map((f, i) => (
                      <div key={f}>
                        <a href={f} target="_blank" rel="noreferrer">
                          File {i + 1}
                        </a>
                      </div>
                    ))}
              </dd>
              {r.declineReason && (
                <>
                  <dt>Decline reason</dt>
                  <dd>{r.declineReason}</dd>
                </>
              )}
            </dl>
          </section>

          <section className="card">
            <h2>Delivered files</h2>
            {data.assets.length === 0 ? (
              <p className="muted">No files yet. Add the Drive link before marking Done.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>File</th>
                    <th>Tags</th>
                    <th>Added</th>
                  </tr>
                </thead>
                <tbody>
                  {data.assets.map((a) => (
                    <tr key={a._id}>
                      <td>v{a.version}</td>
                      <td>
                        <a href={a.driveLink} target="_blank" rel="noreferrer">
                          Open in Drive
                        </a>
                        {!a.attached && <span className="chip" style={{ marginLeft: 6 }}>Link only</span>}
                      </td>
                      <td>
                        {a.tags.map((t) => (
                          <span key={t} className="chip">
                            {t}
                          </span>
                        ))}
                      </td>
                      <td className="small">
                        {a.addedByName} · {formatDateTime(a._creationTime)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {viewer.canWork && (r.stage === "in_progress" || r.stage === "done") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const f = new FormData(form);
                  void run(async () => {
                    await addAsset({
                      id: requestId,
                      driveLink: String(f.get("driveLink") ?? ""),
                      attached: f.get("attached") === "on",
                      tags: String(f.get("tags") ?? "").split(","),
                    });
                    form.reset();
                  });
                }}
              >
                <label htmlFor="driveLink">Google Drive link</label>
                <input id="driveLink" name="driveLink" required placeholder="https://drive.google.com/file/d/…" />
                <label htmlFor="tags">Tags for the library (comma-separated)</label>
                <input id="tags" name="tags" placeholder="bank, campaign" />
                <label className="row" style={{ fontWeight: 400 }}>
                  <input type="checkbox" name="attached" defaultChecked={r.type !== "video"} style={{ width: "auto" }} />
                  Small file: also attach it to the delivery email (untick for large videos)
                </label>
                <button type="submit" className="secondary" disabled={busy} style={{ marginTop: 8 }}>
                  Add file
                </button>
              </form>
            )}
          </section>

          <section className="card">
            <h2>Stage history</h2>
            <ul className="timeline">
              {data.history.map((h) => (
                <li key={h._id}>
                  <strong>{STAGE_LABEL[h.to]}</strong>
                  <span className="muted small">
                    {" "}
                    · {formatDateTime(h.at)}
                    {h.by ? ` · ${h.by}` : ""}
                  </span>
                  {h.note && <div className="small">{h.note}</div>}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside>
          <section className="card">
            <h2>Work</h2>
            <dl className="dl">
              <dt>Assignee</dt>
              <dd>{data.assignee?.name ?? (r.stage === "raised" || r.stage === "in_review" ? "Routed on approval" : "—")}</dd>
              {data.approvedBy && (
                <>
                  <dt>Approved by</dt>
                  <dd>{data.approvedBy.name}</dd>
                </>
              )}
              {r.isComplex && (
                <>
                  <dt>Review</dt>
                  <dd>
                    Sent to: {data.reviewer?.name ?? "—"}
                    {r.reviewDecision && <div className="small muted">Decision: {REVIEW_LABEL[r.reviewDecision]}</div>}
                    {r.reviewNote && <div className="small">{r.reviewNote}</div>}
                  </dd>
                </>
              )}
              <dt>Deadline</dt>
              <dd>
                {r.deadline ? (
                  <span className={isOverdue(r.deadline, closed) ? "chip warn" : ""}>{formatDate(r.deadline)}</span>
                ) : (
                  "Not set"
                )}
                {data.deadlineSetBy && <div className="small muted">set by {data.deadlineSetBy.name}</div>}
              </dd>
            </dl>

            {viewer.canSetDeadline && (
              <form
                className="row"
                style={{ marginTop: 12 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = String(new FormData(e.currentTarget).get("deadline") ?? "");
                  if (value) void run(() => setDeadline({ id: requestId, deadline: fromDateInput(value) }));
                }}
              >
                <input
                  type="date"
                  name="deadline"
                  required
                  defaultValue={toDateInput(r.deadline)}
                  style={{ width: "auto", flex: 1 }}
                  aria-label="Deadline"
                />
                <button type="submit" className="secondary" disabled={busy}>
                  {r.deadline ? "Change" : "Set deadline"}
                </button>
              </form>
            )}
            {r.type === "video" && !viewer.isAssignee && !r.deadline && !closed && (
              <p className="small muted">The video editor sets the deadline from their bandwidth.</p>
            )}

            {viewer.canWork && moves.length > 0 && (
              <div className="row" style={{ marginTop: 16 }}>
                {moves.map((s) => (
                  <button
                    key={s}
                    className={s === "todo" && r.stage === "in_progress" ? "secondary" : ""}
                    disabled={busy}
                    onClick={() => run(() => moveStage({ id: requestId, to: s }))}
                  >
                    {s === "todo" && r.stage === "in_progress"
                      ? "Back to To do"
                      : s === "in_progress" && r.stage === "done"
                        ? "Reopen"
                        : MOVE_LABEL[s]}
                  </button>
                ))}
              </div>
            )}

            {viewer.asanaOwnsStage && (
              <p className="small muted" style={{ marginTop: 16 }}>
                Move this request&apos;s task in Asana; CreateVE follows within a few minutes.
              </p>
            )}

            {viewer.canDecide && r.stage === "raised" && noteFor === null && (
              <div className="row" style={{ marginTop: 16 }}>
                <button disabled={busy} onClick={() => run(() => approve({ id: requestId }))}>
                  Approve and route
                </button>
              </div>
            )}

            {viewer.canReview && noteFor === null && (
              <div className="row" style={{ marginTop: 16 }}>
                <button disabled={busy} onClick={() => run(() => review({ id: requestId, decision: "approved" }))}>
                  Approve and route
                </button>
                <button className="secondary" disabled={busy} onClick={() => setNoteFor("changes")}>
                  Ask for changes
                </button>
                <button className="secondary" disabled={busy} onClick={() => setNoteFor("declined")}>
                  Decline
                </button>
              </div>
            )}
            {r.stage === "in_review" && r.reviewDecision === "changes" && (
              <p className="small muted" style={{ marginTop: 16 }}>
                Waiting for the requester to send a revised brief from their tracking link.
              </p>
            )}

            {noteFor && (
              <form
                style={{ marginTop: 16 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const note = String(new FormData(e.currentTarget).get("note") ?? "");
                  void run(async () => {
                    await review({ id: requestId, decision: noteFor, note });
                    setNoteFor(null);
                  });
                }}
              >
                <label htmlFor="note">
                  {noteFor === "changes" ? "What should change (emailed to the requester)" : "Reason (emailed to the requester)"}
                </label>
                <textarea id="note" name="note" required maxLength={1000} style={{ minHeight: 70 }} />
                <div className="row" style={{ marginTop: 8 }}>
                  <button type="submit" disabled={busy}>
                    {noteFor === "changes" ? "Ask for changes" : "Decline"}
                  </button>
                  <button type="button" className="secondary" onClick={() => setNoteFor(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {error && <p className="error">{error}</p>}
          </section>

          {viewer.isLead && r.stage === "done" && (
            <section className="card">
              <h2>Share decision</h2>
              <p className="small muted">
                Share widely sends it on for Socials and the all-VH email. Keep to requester emails only them.
              </p>
              <div className="row">
                <button disabled={busy} onClick={() => run(() => decideShare({ id: requestId, decision: "wide" }))}>
                  Share widely
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => run(() => decideShare({ id: requestId, decision: "requester_only" }))}
                >
                  Keep to requester
                </button>
              </div>
            </section>
          )}

          {canDecline && (
            <section className="card">
              {!declining ? (
                <button className="secondary" onClick={() => setDeclining(true)}>
                  Decline request
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
                    void run(async () => {
                      await decline({ id: requestId, reason });
                      setDeclining(false);
                    });
                  }}
                >
                  <label htmlFor="reason">Reason (emailed to the requester)</label>
                  <textarea id="reason" name="reason" required maxLength={1000} style={{ minHeight: 70 }} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <button type="submit" disabled={busy}>
                      Decline
                    </button>
                    <button type="button" className="secondary" onClick={() => setDeclining(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          <SocialsCard requestId={r._id} stage={r.stage} />

          {data.changeRequests.length > 0 && (
            <section className="card">
              <h2>Change requests</h2>
              <ul>
                {data.changeRequests.map((c) => (
                  <li key={c._id}>
                    <Link href={`/createve/requests/${c._id}`}>{c.title}</Link> · {STAGE_LABEL[c.stage]}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(r.asanaTaskId || r.asanaError || (viewer.asanaOn && r.stage === "accepted")) && (
            <section className="card small">
              <h2>Asana</h2>
              {r.asanaTaskId ? (
                <a href={r.asanaTaskUrl ?? `https://app.asana.com/0/0/${r.asanaTaskId}`} target="_blank" rel="noreferrer">
                  Open the Asana task
                </a>
              ) : (
                !r.asanaError && <p className="muted">Creating the task…</p>
              )}
              {r.asanaError && <p className="error">{r.asanaError}</p>}
              {viewer.isLead && viewer.asanaOn && !r.asanaTaskId && r.stage === "accepted" && r.asanaError && (
                <button className="secondary" disabled={busy} onClick={() => run(() => retryAsana({ id: requestId }))}>
                  Try again
                </button>
              )}
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

/** Socials status for this request. Shows nothing to people without Socials access. */
function SocialsCard({ requestId, stage }: { requestId: Id<"creativeRequests">; stage: Stage }) {
  const posts = useStaffQuery(api.createve.socials.forRequest, { requestId });
  if (!posts) return null;
  if (stage !== "shared" && posts.length === 0) return null;
  return (
    <section className="card">
      <h2>Socials</h2>
      {posts.length === 0 ? (
        <p className="small muted">Not on socials yet.</p>
      ) : (
        <ul style={{ paddingLeft: 18, marginTop: 0 }}>
          {posts.map((p) => (
            <li key={p._id}>
              {PLATFORM_LABEL[p.platform]}:{" "}
              {p.status === "published" && p.postUrl ? (
                <a href={p.postUrl} target="_blank" rel="noreferrer">
                  published {formatDate(p.publishedAt)}
                </a>
              ) : (
                POST_STATUS_LABEL[p.status].toLowerCase()
              )}
            </li>
          ))}
        </ul>
      )}
      {stage === "shared" && (
        <Link className="button secondary" href={`/socials?request=${requestId}`}>
          Share on socials
        </Link>
      )}
    </section>
  );
}
