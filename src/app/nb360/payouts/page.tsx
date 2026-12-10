"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { rupees } from "@convex/lib/nb360";
import { Empty } from "@/components/nb360/ui";
import { errorMessage, fmtDate } from "@/lib/format";

export default function PayoutsPage() {
  const me = useQuery(api.nb360.me, {});
  const rows = useQuery(api.milestones.pendingPayouts, me?.can.approvePayouts ? {} : "skip");
  const decide = useMutation(api.milestones.decidePayout);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  async function go(approvalId: Id<"approvals">, approve: boolean) {
    setBusy(approvalId);
    setErr("");
    try {
      await decide({ approvalId, approve, note: notes[approvalId] });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (me && !me.can.approvePayouts) {
    return (
      <main className="page narrow">
        <div className="card">Only the payout super admin sees this page.</div>
      </main>
    );
  }
  return (
    <main className="page">
      <h1>Payout approvals</h1>
      <p className="muted">Paid-out stages from NB Referrals wait here. Approving one emails the VH.</p>
      {err && <p className="error">{err}</p>}
      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <Empty>Nothing waiting for approval.</Empty>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Partner</th>
              <th>VH</th>
              <th>Payout stage</th>
              <th>Amount</th>
              <th>Reached</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.approvalId}>
                <td>
                  <strong>{r.milestone.partnerName}</strong>
                  <div className="muted small">{r.milestone.partnerRef}</div>
                </td>
                <td>
                  {r.vhName}
                  <div className="muted small">{r.vhEmail}</div>
                </td>
                <td>{r.milestone.payoutStage}</td>
                <td>{rupees(r.milestone.amount)}</td>
                <td>{fmtDate(r.milestone.reachedAt)}</td>
                <td>
                  <div className="row">
                    <button disabled={busy === r.approvalId} onClick={() => go(r.approvalId, true)}>
                      Approve
                    </button>
                    <button className="secondary" disabled={busy === r.approvalId} onClick={() => go(r.approvalId, false)}>
                      Reject
                    </button>
                  </div>
                  <input
                    className="note-input"
                    placeholder="Reason, needed to reject (not emailed)"
                    value={notes[r.approvalId] ?? ""}
                    onChange={(e) => setNotes({ ...notes, [r.approvalId]: e.target.value })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
