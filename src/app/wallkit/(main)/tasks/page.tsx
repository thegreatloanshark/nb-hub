"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { TEAMS, TEAM_LABEL, type Team } from "@convex/lib/roles";
import {
  WALL_TASK_KINDS,
  WALL_TASK_STATUSES,
  WALL_TASK_STATUS_LABEL,
  defaultTeamFor,
  type WallTaskKind,
  type WallTaskStatus,
} from "@convex/lib/wallkit";
import { endOfDayIST, errorMessage, fmtDate } from "@/lib/format";
import { useMe } from "@/lib/me";

const KIND_LABEL: Record<WallTaskKind, string> = { task: "Task", detail: "Detail", escalation: "Escalation" };

export default function TasksPage() {
  const me = useMe();
  const [view, setView] = useState<"mine" | Team | "all">("mine");
  const tasks = useQuery(api.wallkit.tasks, view === "mine" ? { mineOnly: true } : { mineOnly: false, team: view === "all" ? undefined : view });
  const directory = useQuery(api.people.directory, {});
  const create = useMutation(api.wallkit.createTask);
  const setStatus = useMutation(api.wallkit.setTaskStatus);
  const [kind, setKind] = useState<WallTaskKind>("task");
  const [team, setTeam] = useState<Team>(defaultTeamFor(me?.person?.role ?? ""));
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (tasks === null) {
    return (
      <main className="page narrow">
        <div className="card">Team tasks are for people on the hub list.</div>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Team tasks</h1>
      <p className="muted">The internal team&apos;s own tasks, details and escalations. Escalations alert leadership.</p>
      <form
        className="card form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await create({
              kind,
              team,
              title,
              notes,
              ownerId: owner ? (owner as Id<"people">) : undefined,
              dueAt: endOfDayIST(due),
            });
            setTitle("");
            setNotes("");
            setDue("");
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid4">
          <label className="field">
            <span>Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as WallTaskKind)}>
              {WALL_TASK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Team</span>
            <select value={team} onChange={(e) => setTeam(e.target.value as Team)}>
              {TEAMS.map((t) => (
                <option key={t} value={t}>
                  {TEAM_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Owner</span>
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Me</option>
              {directory?.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Due (optional)</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label className="field">
          <span>Notes</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button disabled={busy}>{kind === "escalation" ? "Escalate" : "Add"}</button>
        </div>
      </form>

      <div className="filter-bar">
        <div className="seg" role="group" aria-label="Show">
          <button type="button" className={view === "mine" ? "on" : ""} onClick={() => setView("mine")}>
            Mine
          </button>
          {TEAMS.map((t) => (
            <button key={t} type="button" className={view === t ? "on" : ""} onClick={() => setView(t)}>
              {TEAM_LABEL[t]}
            </button>
          ))}
          <button type="button" className={view === "all" ? "on" : ""} onClick={() => setView("all")}>
            All
          </button>
        </div>
      </div>

      {tasks === undefined ? (
        <p className="muted">Loading…</p>
      ) : tasks.length === 0 ? (
        <div className="card empty-card">
          <p>No tasks here.</p>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Type</th>
              <th>Team</th>
              <th>Owner</th>
              <th>Due</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t._id} className={t.status === "escalated" ? "row-alert" : ""}>
                <td>
                  <strong>{t.title}</strong>
                  {t.notes && <div className="small muted">{t.notes}</div>}
                </td>
                <td>{KIND_LABEL[t.kind]}</td>
                <td>{TEAM_LABEL[t.team]}</td>
                <td>{t.ownerName}</td>
                <td>{t.dueAt ? fmtDate(t.dueAt) : "—"}</td>
                <td>
                  <select
                    value={t.status}
                    aria-label="Status"
                    onChange={(e) =>
                      setStatus({ id: t._id, status: e.target.value as WallTaskStatus }).catch((err) => setError(errorMessage(err)))
                    }
                  >
                    {WALL_TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {WALL_TASK_STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
