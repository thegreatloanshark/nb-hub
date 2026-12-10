"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { WALL_STATUS_LABEL } from "@convex/lib/wallkit";
import { WallCard } from "@/components/wallkit/WallCard";
import { WallForm } from "@/components/wallkit/WallForm";
import { errorMessage } from "@/lib/format";

export default function MyUpdatesPage() {
  const mine = useQuery(api.wallkit.mine, {});
  const archive = useMutation(api.wallkit.archive);
  const [editing, setEditing] = useState<Doc<"wallUpdates"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    return (
      <main className="page">
        <div className="page-head">
          <h1>Edit update</h1>
          <button className="secondary" onClick={() => setEditing(null)}>
            Back
          </button>
        </div>
        <WallForm existing={editing} />
      </main>
    );
  }

  return (
    <main className="page">
      <h1>My updates</h1>
      {error && <p className="error">{error}</p>}
      {mine === undefined ? (
        <p className="muted">Loading…</p>
      ) : mine.length === 0 ? (
        <div className="card empty-card">
          <p>You haven&apos;t posted anything yet.</p>
        </div>
      ) : (
        <div className="wall-list">
          {mine.map((u) => (
            <div key={u._id} className="status-wrap">
              <p className={`status status-${u.status}`}>
                {WALL_STATUS_LABEL[u.status]}
                {u.decisionNote && <span className="muted"> · “{u.decisionNote}”</span>}
              </p>
              <WallCard
                u={u}
                actions={
                  <span className="wall-actions">
                    {(u.status === "draft" || u.status === "rejected" || u.status === "pending_approval") && (
                      <button type="button" className="link" onClick={() => setEditing(u)}>
                        Edit
                      </button>
                    )}
                    {u.status !== "archived" && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => archive({ id: u._id }).catch((e) => setError(errorMessage(e)))}
                      >
                        Archive
                      </button>
                    )}
                  </span>
                }
              />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
