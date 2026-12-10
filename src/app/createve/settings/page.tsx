"use client";

import { useState } from "react";
import { api } from "@convex/_generated/api";
import { useStaffMutation, useStaffQuery } from "@/lib/viewer";
import type { Staff } from "@convex/createve/lib/access";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { ROLES, ROLE_LABEL, TYPE_LABEL, reportsToBrandLead, type RequestType, type Role } from "@convex/createve/lib/workflow";

import { errorMessage, formatDateTime } from "@/lib/cvformat";

type Person = Staff;

export default function SettingsPage() {
  const me = useStaffQuery(api.createve.people.me);
  const people = useStaffQuery(api.createve.people.list);
  const rules = useStaffQuery(api.createve.people.routingRules);
  const isLead = me?.person?.role === "branding_lead";
  const emails = useStaffQuery(api.createve.emails.recent, isLead ? {} : "skip");
  const upsert = useStaffMutation(api.createve.people.upsert);
  const setRule = useStaffMutation(api.createve.people.setRoutingRule);
  const asana = useStaffQuery(api.createve.asana.status);

  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }

  if (people === undefined || rules === undefined) return <main className="page muted">Loading…</main>;
  const active = people.filter((p) => p.active);
  const name = (id: Id<"people"> | null) => (id ? people.find((p) => p._id === id)?.name ?? "Unknown" : "—");

  return (
    <main className="page">
      <h1>Settings</h1>
      {!isLead && <p className="muted">Only the Brand lead can change these settings.</p>}
      {error && <p className="error">{error}</p>}

      <section className="card">
        <h2>Routing</h2>
        <p className="small muted">
          Who receives each type of request once it is approved. If the assignee is marked away, it goes to the backup.
          With no rule, it goes to anyone active in the matching role, then to the Brand lead.
        </p>
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th>Assignee</th>
              <th>Backup</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={rule.type}>
                <td>{TYPE_LABEL[rule.type as RequestType]}</td>
                {isLead ? (
                  <>
                    <td>
                      <select
                        aria-label={`Assignee for ${TYPE_LABEL[rule.type as RequestType]}`}
                        value={rule.assigneeId ?? ""}
                        onChange={(e) =>
                          e.target.value &&
                          run(() =>
                            setRule({
                              type: rule.type,
                              assigneeId: e.target.value as Id<"people">,
                              backupId: rule.backupId && rule.backupId !== e.target.value ? rule.backupId : undefined,
                            }),
                          )
                        }
                      >
                        <option value="">Not set</option>
                        {active.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({ROLE_LABEL[p.role]})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Backup for ${TYPE_LABEL[rule.type as RequestType]}`}
                        value={rule.backupId ?? ""}
                        disabled={!rule.assigneeId}
                        onChange={(e) =>
                          rule.assigneeId &&
                          run(() =>
                            setRule({
                              type: rule.type,
                              assigneeId: rule.assigneeId!,
                              backupId: (e.target.value || undefined) as Id<"people"> | undefined,
                            }),
                          )
                        }
                      >
                        <option value="">None</option>
                        {active
                          .filter((p) => p._id !== rule.assigneeId)
                          .map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{name(rule.assigneeId)}</td>
                    <td>{name(rule.backupId)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Team</h2>
          {isLead && editing === null && <button onClick={() => setEditing("new")}>Add person</button>}
        </div>
        <p className="small muted">Only people on this list can use CreateVE. They sign in with their nobroker.in Google account, or with their email address and a code sent to it; anyone else who signs in sees "No access yet".</p>

        {isLead && editing !== null && (
          <PersonForm
            key={editing === "new" ? "new" : editing._id}
            person={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSave={async (doc) => {
              if (await run(() => upsert(doc))) setEditing(null);
            }}
          />
        )}

        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Asana user id</th>
              <th>Status</th>
              {isLead && <th />}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p._id} className={p.active ? "" : "muted"}>
                <td>{p.name}</td>
                <td>{p.email}</td>
                <td>
                  {ROLE_LABEL[p.role]}
                  {reportsToBrandLead(p.role) && <div className="small muted">Reports to Brand lead</div>}
                </td>
                <td className="small">{p.asanaUserId ?? "—"}</td>
                <td>
                  {!p.active ? (
                    <span className="chip">No access</span>
                  ) : p.away ? (
                    <span className="chip warn">Away</span>
                  ) : (
                    <span className="chip ok">Active</span>
                  )}
                </td>
                {isLead && (
                  <td>
                    <button className="secondary small" onClick={() => setEditing(p)}>
                      Edit
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Asana</h2>
        {asana === undefined ? null : asana.enabled ? (
          <p className="small">
            Connected to the{" "}
            <a href={asana.projectUrl ?? undefined} target="_blank" rel="noreferrer">
              Asana project
            </a>
            . Each approved request becomes a task there, assigned to the person by their email. To do, Work in progress and
            Done are read back every 5 minutes.
          </p>
        ) : (
          <p className="small muted">
            Not connected: stages are moved in CreateVE by hand. To connect it, set ASANA_ACCESS_TOKEN and
            ASANA_PROJECT_GID in the Convex deployment&apos;s environment (see the README).
          </p>
        )}
      </section>

      {isLead && emails && (
        <section className="card">
          <h2>Email outbox</h2>
          <p className="small muted">
            Gmail sending isn&apos;t connected yet, so emails wait here as &quot;queued&quot;. This is what CreateVE would send.
          </p>
          {emails.length === 0 ? (
            <p className="muted">No emails yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>To</th>
                  <th>Subject</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {emails.map((e) => (
                  <tr key={e._id}>
                    <td className="small">{formatDateTime(e._creationTime)}</td>
                    <td className="small">{e.to.join(", ")}</td>
                    <td>
                      <details>
                        <summary>{e.subject}</summary>
                        <pre className="small" style={{ whiteSpace: "pre-wrap" }}>
                          {e.body}
                        </pre>
                      </details>
                    </td>
                    <td>
                      <span className="chip">{e.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}

function PersonForm({
  person,
  onSave,
  onCancel,
}: {
  person: Person | null;
  onSave: (doc: {
    id?: Id<"people">;
    name: string;
    email: string;
    role: Role;
    active: boolean;
    away: boolean;
    asanaUserId?: string;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card"
      style={{ background: "#fafafa", marginTop: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        await onSave({
          id: person?._id,
          name: String(f.get("name") ?? ""),
          email: String(f.get("email") ?? ""),
          role: String(f.get("role")) as Role,
          active: f.get("active") === "on",
          away: f.get("away") === "on",
          asanaUserId: String(f.get("asanaUserId") ?? "").trim() || undefined,
        });
        setBusy(false);
      }}
    >
      <h3>{person ? `Edit ${person.name}` : "Add person"}</h3>
      <label htmlFor="p-name">Name</label>
      <input id="p-name" name="name" required defaultValue={person?.name} />
      <label htmlFor="p-email">nobroker.in email</label>
      <input id="p-email" name="email" type="email" required defaultValue={person?.email} />
      <label htmlFor="p-role">Role</label>
      <select id="p-role" name="role" defaultValue={person?.role ?? "internal"}>
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      <label htmlFor="p-asana">Asana user id (optional)</label>
      <input id="p-asana" name="asanaUserId" inputMode="numeric" defaultValue={person?.asanaUserId} placeholder="e.g. 1200000000000000" />
      <p className="hint">Leave empty: tasks are assigned by email. Only needed if their Asana account uses another email.</p>
      <label className="row" style={{ fontWeight: 400 }}>
        <input type="checkbox" name="active" defaultChecked={person?.active ?? true} style={{ width: "auto" }} />
        Can open CreateVE
      </label>
      <label className="row" style={{ fontWeight: 400 }}>
        <input type="checkbox" name="away" defaultChecked={person?.away ?? false} style={{ width: "auto" }} />
        Away (requests go to the backup)
      </label>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" disabled={busy}>
          Save
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
