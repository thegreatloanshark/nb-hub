"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { Empty, Pill } from "@/components/nb360/ui";
import { errorMessage, fmtDateTime } from "@/lib/format";

type Status = "queued" | "sent" | "failed";

export default function OutboxPage() {
  const me = useQuery(api.nb360.me, {});
  const [status, setStatus] = useState<Status | "">("");
  const rows = useQuery(api.emails.outbox, me?.can.seeEmails ? { status: status || undefined } : "skip");
  const retry = useMutation(api.emails.retry);
  const [err, setErr] = useState("");
  const canRetry = Boolean(me?.can.editTemplates || me?.can.seeAll);

  return (
    <main className="page">
      <h1>Outbox</h1>
      <p className="muted">Every email the hub sends, with its Gmail message id once sent.</p>
      <div className="filter-bar">
        <div className="seg" role="group" aria-label="Filter by status">
          {(["", "queued", "sent", "failed"] as const).map((s) => (
            <button key={s || "all"} type="button" className={status === s ? "on" : ""} onClick={() => setStatus(s)}>
              {s ? s[0].toUpperCase() + s.slice(1) : "All"}
            </button>
          ))}
        </div>
      </div>
      {err && <p className="error">{err}</p>}
      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <Empty>No emails here.</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Created</th>
              <th>Template</th>
              <th>To</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s._id}>
                <td>{fmtDateTime(s._creationTime)}</td>
                <td>{s.templateName}</td>
                <td className="small">{s.to.join(", ")}</td>
                <td>
                  {s.status === "sent" && <Pill tone="ok">Sent {s.sentAt ? fmtDateTime(s.sentAt) : ""}</Pill>}
                  {s.status === "queued" && <Pill tone="wait">Queued</Pill>}
                  {s.status === "failed" && <Pill tone="bad">Failed</Pill>}
                  {s.error && <div className="muted small">{s.error}</div>}
                  {s.gmailMessageId && <div className="muted small mono">{s.gmailMessageId}</div>}
                </td>
                <td>
                  {canRetry && s.status === "failed" && (
                    <button className="secondary" onClick={() => retry({ id: s._id }).catch((e) => setErr(errorMessage(e)))}>
                      Retry
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
