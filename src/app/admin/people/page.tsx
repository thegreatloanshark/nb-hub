"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { APP_IDS, ROLES, ROLE_LABEL, type AppId, type Role } from "@convex/lib/roles";
import { HubShell } from "@/components/HubShell";
import { errorMessage } from "@/lib/format";
import { MODULES, moduleById } from "@/lib/modules";

type Draft = {
  id?: Doc<"people">["_id"];
  name: string;
  email: string;
  role: Role;
  vertical: string;
  active: boolean;
  admin: boolean;
  isApprover: boolean;
  superAdmin: boolean;
  catalogChangeLog: boolean;
  apps: AppId[];
  createveRole: string;
  liveRole: string;
  asanaUserId: string;
  referralsVhKey: string;
};

const EMPTY: Draft = {
  name: "",
  email: "",
  role: "staff",
  vertical: "",
  active: true,
  admin: false,
  isApprover: false,
  superAdmin: false,
  catalogChangeLog: false,
  apps: [],
  createveRole: "",
  liveRole: "",
  asanaUserId: "",
  referralsVhKey: "",
};

export default function PeoplePage() {
  return (
    <HubShell adminOnly nav={[{ href: "/admin/people", label: "People and access" }]}>
      <People />
    </HubShell>
  );
}

function People() {
  const people = useQuery(api.people.list, {});
  const save = useMutation(api.people.save);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const term = q.trim().toLowerCase();
  const shown = (people ?? []).filter((p) => !term || `${p.name} ${p.email} ${p.vertical ?? ""}`.toLowerCase().includes(term));

  function edit(p: Doc<"people">) {
    setDraft({
      id: p._id,
      name: p.name,
      email: p.email,
      role: p.role,
      vertical: p.vertical ?? "",
      active: p.active,
      admin: Boolean(p.admin),
      isApprover: p.isApprover,
      superAdmin: Boolean(p.superAdmin),
      catalogChangeLog: Boolean(p.catalogChangeLog),
      apps: p.apps,
      createveRole: p.createveRole ?? "",
      liveRole: p.liveRole ?? "",
      asanaUserId: p.asanaUserId ?? "",
      referralsVhKey: p.referralsVhKey ?? "",
    });
    setError(null);
  }

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>People and access</h1>
          <p className="muted">
            Everyone with a NoBroker email sees the hub and the Bank Wall. Add people here to give them other apps,
            leadership approval or admin rights.
          </p>
        </div>
        <button onClick={() => setDraft({ ...EMPTY })}>Add a person</button>
      </div>

      {draft && (
        <form
          className="card form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await save({ ...draft });
              setDraft(null);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>{draft.id ? `Edit ${draft.name}` : "Add a person"}</h2>
          <div className="grid4">
            <label className="field">
              <span>Name</span>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            </label>
            <label className="field">
              <span>Work email</span>
              <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} required />
            </label>
            <label className="field">
              <span>Team</span>
              <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Vertical (VHs)</span>
              <input value={draft.vertical} onChange={(e) => setDraft({ ...draft, vertical: e.target.value })} />
            </label>
          </div>
          <fieldset className="field">
            <legend>Apps</legend>
            <div className="checks">
              {APP_IDS.filter((a) => !moduleById(a).everyone).map((a) => (
                <label key={a} className="check">
                  <input
                    type="checkbox"
                    checked={draft.apps.includes(a)}
                    onChange={(e) =>
                      setDraft({ ...draft, apps: e.target.checked ? [...draft.apps, a] : draft.apps.filter((x) => x !== a) })
                    }
                  />
                  {moduleById(a).name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="checks">
            <label className="check">
              <input type="checkbox" checked={draft.isApprover} onChange={(e) => setDraft({ ...draft, isApprover: e.target.checked })} />
              Leadership approver
            </label>
            <label className="check">
              <input type="checkbox" checked={draft.superAdmin} onChange={(e) => setDraft({ ...draft, superAdmin: e.target.checked })} />
              Approves referral payouts
            </label>
            <label className="check">
              <input type="checkbox" checked={draft.catalogChangeLog} onChange={(e) => setDraft({ ...draft, catalogChangeLog: e.target.checked })} />
              Opens the full catalog change log
            </label>
            <label className="check">
              <input type="checkbox" checked={draft.admin} onChange={(e) => setDraft({ ...draft, admin: e.target.checked })} />
              Hub admin
            </label>
            <label className="check">
              <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
              Active
            </label>
          </div>
          <div className="grid4">
            <label className="field">
              <span>Asana user id (Branding)</span>
              <input value={draft.asanaUserId} onChange={(e) => setDraft({ ...draft, asanaUserId: e.target.value })} />
            </label>
            <label className="field">
              <span>Referrals VH key</span>
              <input value={draft.referralsVhKey} onChange={(e) => setDraft({ ...draft, referralsVhKey: e.target.value })} />
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button disabled={busy}>Save</button>
            <button type="button" className="secondary" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="filter-bar">
        <input type="search" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted small">{people ? `${people.length} people` : ""}</span>
      </div>
      {people === undefined ? (
        <p className="muted">Loading…</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Team</th>
              <th>Apps</th>
              <th>Rights</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p._id} className={p.active ? "" : "row-muted"}>
                <td>
                  <strong>{p.name}</strong>
                  <div className="small muted">{p.email}</div>
                </td>
                <td>
                  {ROLE_LABEL[p.role]}
                  {p.vertical && <div className="small muted">{p.vertical}</div>}
                </td>
                <td className="small">
                  {p.admin ? "All apps" : MODULES.filter((m) => m.everyone || p.apps.includes(m.id)).map((m) => m.name).join(", ")}
                </td>
                <td className="small">
                  {[p.admin && "Admin", p.isApprover && "Approver", p.superAdmin && "Payouts", !p.active && "Inactive"].filter(Boolean).join(", ") || "—"}
                </td>
                <td>
                  <button type="button" className="link" onClick={() => edit(p)}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
