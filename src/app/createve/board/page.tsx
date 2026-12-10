"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import {
  REQUEST_TYPES,
  SOURCES,
  SOURCE_LABEL,
  STAGE_LABEL,
  STYLE_LABEL,
  TYPE_LABEL,
  isClosed,
  type Stage,
} from "@convex/createve/lib/workflow";
import { formatDate, isOverdue } from "@/lib/cvformat";

const COLUMNS: { key: string; title: string; stages: Stage[] }[] = [
  { key: "new", title: "Waiting for approval", stages: ["raised", "in_review"] },
  { key: "todo", title: "To do", stages: ["accepted", "todo"] },
  { key: "wip", title: "Work in progress", stages: ["in_progress"] },
  { key: "done", title: "Done", stages: ["done"] },
  { key: "closed", title: "Closed (30 days)", stages: ["shared", "delivered", "declined"] },
];

export default function BoardPage() {
  const rows = useStaffQuery(api.createve.requests.board);
  const asana = useStaffQuery(api.createve.asana.status);
  const [assignee, setAssignee] = useState("");
  const [type, setType] = useState("");
  const [source, setSource] = useState("");
  const [deadline, setDeadline] = useState("");
  const [search, setSearch] = useState("");

  const assignees = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows ?? []) if (r.assignee) m.set(r.assignee._id, r.assignee.name);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const weekAhead = Date.now() + 7 * 24 * 60 * 60 * 1000;
    return (rows ?? []).filter((r) => {
      if (assignee === "none" ? r.assignee : assignee && r.assignee?._id !== assignee) return false;
      if (type && r.type !== type) return false;
      if (source && r.source !== source) return false;
      if (deadline === "overdue" && !isOverdue(r.deadline, isClosed(r.stage))) return false;
      if (deadline === "week" && !(r.deadline !== undefined && r.deadline <= weekAhead && !isClosed(r.stage))) return false;
      if (deadline === "none" && r.deadline !== undefined) return false;
      if (q && !`${r.title} ${r.requesterName ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, assignee, type, source, deadline, search]);

  return (
    <main className="page">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Board</h1>
        <span className="muted small">
          {asana?.enabled
            ? "To do, Work in progress and Done follow the tasks in Asana."
            : "Stages are moved here until Asana is connected."}
        </span>
      </div>
      <div className="filters">
        <input placeholder="Search title or requester" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assignee">
          <option value="">All assignees</option>
          {assignees.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          <option value="none">Unassigned</option>
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {REQUEST_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABEL[s]}
            </option>
          ))}
        </select>
        <select value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Deadline">
          <option value="">Any deadline</option>
          <option value="overdue">Past deadline</option>
          <option value="week">Due within 7 days</option>
          <option value="none">No deadline</option>
        </select>
      </div>

      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        <div className="board">
          {COLUMNS.map((col) => {
            const items = filtered
              .filter((r) => col.stages.includes(r.stage))
              .sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || b._creationTime - a._creationTime);
            return (
              <section className="column" key={col.key}>
                <h2>
                  {col.title} <span className="muted">{items.length}</span>
                </h2>
                {items.map((r) => (
                  <Link className="tile" key={r._id} href={`/createve/requests/${r._id}`}>
                    <div className="title">{r.title}</div>
                    <div>
                      <span className="chip red">{TYPE_LABEL[r.type]}</span>
                      {r.style && <span className="chip">{STYLE_LABEL[r.style]}</span>}
                      {r.isChangeRequest && <span className="chip warn">Change</span>}
                      {r.stage === "in_review" && <span className="chip">In review</span>}
                      {(col.key === "new" || col.key === "closed" || r.stage === "accepted") && (
                        <span className={`chip ${r.stage === "declined" || r.stage === "raised" ? "warn" : ""}`}>
                          {r.stage === "accepted" && asana?.enabled ? "No Asana task yet" : STAGE_LABEL[r.stage]}
                        </span>
                      )}
                    </div>
                    <div className="small muted">
                      {r.assignee?.name ?? "Unassigned"} · {SOURCE_LABEL[r.source]}
                    </div>
                    <div className="small">
                      {r.deadline ? (
                        <span className={isOverdue(r.deadline, isClosed(r.stage)) ? "chip warn" : "muted"}>
                          Due {formatDate(r.deadline)}
                        </span>
                      ) : (
                        <span className="muted">No deadline</span>
                      )}
                    </div>
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
