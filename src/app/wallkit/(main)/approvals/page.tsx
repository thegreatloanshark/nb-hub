"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { WallCard } from "@/components/wallkit/WallCard";
import { errorMessage, timeAgo } from "@/lib/format";

export default function ApprovalsPage() {
  const pending = useQuery(api.wallkit.pending, {});
  const decide = useMutation(api.wallkit.decide);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: Id<"wallUpdates">, decision: "approved" | "changes" | "rejected") {
    setBusy(id);
    setError(null);
    try {
      await decide({ id, decision, note: notes[id] });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (pending === null) {
    return (
      <main className="page narrow">
        <div className="card">Only leadership approvers see this page.</div>
      </main>
    );
  }
  return (
    <main className="page">
      <h1>Approvals</h1>
      <p className="muted">Updates wait here until a leadership approver decides. Approved updates go live on the wall at once.</p>
      {error && <p className="error">{error}</p>}
      {pending === undefined ? (
        <p className="muted">Loading…</p>
      ) : pending.length === 0 ? (
        <div className="card empty-card">
          <p>Nothing waiting.</p>
        </div>
      ) : (
        <div className="wall-list">
          {pending.map((u) => (
            <div key={u._id} className="card approval">
              <p className="small muted">
                From {u.createdByName} · {timeAgo(u._creationTime)}
                {u.wantsGraphic && " · asks for a CreateVE graphic"}
              </p>
              <WallCard u={u} />
              <label className="field">
                <span>Note to the author (needed to send back or reject)</span>
                <input value={notes[u._id] ?? ""} onChange={(e) => setNotes({ ...notes, [u._id]: e.target.value })} />
              </label>
              <div className="row">
                <button disabled={busy === u._id} onClick={() => act(u._id, "approved")}>
                  Approve and post
                </button>
                <button className="secondary" disabled={busy === u._id} onClick={() => act(u._id, "changes")}>
                  Ask for changes
                </button>
                <button className="secondary danger" disabled={busy === u._id} onClick={() => act(u._id, "rejected")}>
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
