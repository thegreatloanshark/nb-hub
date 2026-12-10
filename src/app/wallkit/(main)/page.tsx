"use client";

import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "@convex/_generated/api";
import { TEAMS, TEAM_LABEL, type Team } from "@convex/lib/roles";
import { isBankingKind } from "@convex/lib/wallkit";
import { WallCard } from "@/components/wallkit/WallCard";
import { errorMessage } from "@/lib/format";

type Show = "all" | "banking" | "wins";

export default function WallPage() {
  const wall = useQuery(api.wallkit.wall, {});
  const access = useQuery(api.wallkit.myAccess, {});
  const archive = useMutation(api.wallkit.archive);
  const setPinned = useMutation(api.wallkit.setPinned);
  const [show, setShow] = useState<Show>("all");
  const [team, setTeam] = useState<Team | "">("");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (wall ?? []).filter(
      (u) =>
        (show === "all" || (show === "banking") === isBankingKind(u.kind)) &&
        (!team || u.team === team) &&
        (!term || `${u.title} ${u.bank ?? ""} ${u.body} ${u.personName ?? ""}`.toLowerCase().includes(term)),
    );
  }, [wall, show, team, q]);

  const run = (p: Promise<unknown>) => p.catch((e) => setError(errorMessage(e)));

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Bank Wall</h1>
          <p className="muted">Banking updates and team wins for everyone at NoBroker Loans. Approved by leadership.</p>
        </div>
      </div>
      <div className="filter-bar">
        <div className="seg" role="group" aria-label="Show">
          {(["all", "banking", "wins"] as const).map((s) => (
            <button key={s} type="button" className={show === s ? "on" : ""} onClick={() => setShow(s)}>
              {s === "all" ? "All" : s === "banking" ? "Banking updates" : "Team wins"}
            </button>
          ))}
        </div>
        <select value={team} onChange={(e) => setTeam(e.target.value as Team | "")} aria-label="Team">
          <option value="">All teams</option>
          {TEAMS.map((t) => (
            <option key={t} value={t}>
              {TEAM_LABEL[t]}
            </option>
          ))}
        </select>
        <input type="search" placeholder="Search bank or keyword" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
      {wall === undefined ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="card empty-card">
          <p>{wall.length === 0 ? "Nothing on the wall yet." : "No updates match these filters."}</p>
        </div>
      ) : (
        <div className="wall-list">
          {items.map((u) => (
            <WallCard
              key={u._id}
              u={u}
              actions={
                access?.canApprove ? (
                  <span className="wall-actions">
                    <button type="button" className="link" onClick={() => run(setPinned({ id: u._id, pinned: !u.pinned }))}>
                      {u.pinned ? "Unpin" : "Pin"}
                    </button>
                    <button type="button" className="link" onClick={() => run(archive({ id: u._id }))}>
                      Archive
                    </button>
                  </span>
                ) : access?.personId === u.createdBy ? (
                  <button type="button" className="link" onClick={() => run(archive({ id: u._id }))}>
                    Archive
                  </button>
                ) : null
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}
