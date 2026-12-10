"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { WallCard } from "@/components/wallkit/WallCard";

export default function HistoryPage() {
  const items = useQuery(api.wallkit.history, {});
  return (
    <main className="page">
      <h1>History</h1>
      <p className="muted">Updates that were archived or have ended.</p>
      {items === undefined ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="card empty-card">
          <p>Nothing here yet.</p>
        </div>
      ) : (
        <div className="wall-list">
          {items.map((u) => (
            <WallCard key={u._id} u={u} compact />
          ))}
        </div>
      )}
    </main>
  );
}
