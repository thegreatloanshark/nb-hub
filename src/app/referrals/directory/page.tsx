"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { useRefMe } from "@/components/referrals/RefContext";
import { errorMessage } from "@/lib/format";

// The approved referral directory (hub admins). Adding someone gives them NB Referrals in the hub
// and a permanent link /r/<id>. Paste many rows at once to import the old roster.

type Role = "vh" | "super_admin" | "team";
const ROLE_LABEL: Record<Role, string> = { vh: "VH", super_admin: "Super Admin", team: "Team" };
const EMPTY = { name: "", email: "", mobile: "", dsaCode: "", role: "vh" as Role, states: "", qrSlug: "", usageViewer: false };

export default function DirectoryPage() {
  const me = useRefMe();
  const rows = useQuery(api.referrals.directory.list, me.isHubAdmin ? {} : "skip");
  const save = useMutation(api.referrals.directory.save);
  const importRows = useMutation(api.referrals.directory.importRows);
  const setStatus = useMutation(api.referrals.directory.setStatus);
  const newLink = useMutation(api.referrals.directory.newLink);
  const [form, setForm] = useState(EMPTY);
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!me.isHubAdmin) return <main className="page">Only hub admins can manage the directory.</main>;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    }
  };
  const edit = (p: Doc<"referralProfiles">) =>
    setForm({ name: p.name, email: p.email, mobile: p.mobile, dsaCode: p.dsaCode, role: p.role, states: p.states.join(", "), qrSlug: p.qrSlug, usageViewer: Boolean(p.usageViewer) });

  const submit = () =>
    run(async () => {
      await save({
        row: { name: form.name, email: form.email, mobile: form.mobile, dsaCode: form.dsaCode, role: form.role, states: form.states, qrSlug: form.qrSlug || undefined },
        usageViewer: form.role === "super_admin" ? form.usageViewer : false,
      });
      setForm(EMPTY);
    }, "Saved. They can open NB Referrals with that email.");

  // Name, Email, Mobile, DSA code, Role (VH / Super Admin / Team / blank), States, Link id — tab or comma separated.
  const doImport = () =>
    run(async () => {
      const parsed = paste
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .filter((l) => !/^name\b/i.test(l))
        .map((l) => {
          const c = (l.includes("\t") ? l.split("\t") : l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)).map((x) => x.trim().replace(/^"|"$/g, ""));
          const role = ({ VH: "vh", "Super Admin": "super_admin", Team: "team" } as Record<string, Role>)[c[4] ?? ""] ?? null;
          return { name: c[0], email: c[1], mobile: c[2], dsaCode: c[3], role, states: c[5] ?? "", qrSlug: c[6] || undefined };
        });
      const r = await importRows({ rows: parsed });
      setPaste("");
      return r;
    }, "Directory imported.");

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Referral directory</h1>
          <p className="muted">Who has a referral link (VH, Team) and who sees all leads in their states (Super Admin).</p>
        </div>
      </div>
      {msg && <p className={msg.ok ? "success" : "error"}>{msg.text}</p>}

      <section className="card">
        <h2>{rows?.some((r) => r.dsaCode === form.dsaCode) ? "Edit person" : "Add person"}</h2>
        <div className="rf-controls">
          <label>
            Name
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>
            Email (their sign-in)
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label>
            Mobile
            <input inputMode="numeric" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          </label>
          <label>
            DSA code
            <input value={form.dsaCode} placeholder="DSA00100001" onChange={(e) => setForm({ ...form, dsaCode: e.target.value })} />
          </label>
          <label>
            Role
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {Object.entries(ROLE_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {form.role === "super_admin" && (
            <>
              <label>
                States (blank = Pan India)
                <input value={form.states} placeholder="Telangana, Andhra Pradesh" onChange={(e) => setForm({ ...form, states: e.target.value })} />
              </label>
              <label className="check">
                <input type="checkbox" checked={form.usageViewer} onChange={(e) => setForm({ ...form, usageViewer: e.target.checked })} />
                Can open Partner Usage
              </label>
            </>
          )}
          <label>
            Link id (optional)
            <input value={form.qrSlug} placeholder="Keep an old QR working" onChange={(e) => setForm({ ...form, qrSlug: e.target.value })} />
          </label>
        </div>
        <div className="rf-actions">
          <button onClick={submit}>Save</button>
          <button className="secondary" onClick={() => setForm(EMPTY)}>
            Clear
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Import many</h2>
        <p className="small muted">
          One person per line: Name, Email, Mobile, DSA code, Role (VH / Super Admin / Team, blank = no access), States, Link id. Paste
          straight from the sheet (tabs work). The 14-character link id from the old app keeps printed QRs pointing at the same person.
        </p>
        <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} style={{ width: "100%" }} />
        <div className="rf-actions">
          <button onClick={doImport} disabled={!paste.trim()}>
            Import
          </button>
        </div>
      </section>

      <section className="card rf-table-wrap">
        {rows === undefined ? (
          <p className="muted">Loading…</p>
        ) : !rows.length ? (
          <p className="muted">No one yet. Add people above or import the roster.</p>
        ) : (
          <table className="rf-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>DSA code</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Link</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p._id}>
                  <td>{p.name}</td>
                  <td className="mono">{p.dsaCode}</td>
                  <td>{p.email}</td>
                  <td>
                    {ROLE_LABEL[p.role]}
                    {p.role === "super_admin" ? ` · ${p.states.length ? p.states.join(", ") : "Pan India"}` : ""}
                  </td>
                  <td>{p.status}</td>
                  <td className="mono">/r/{p.qrSlug}</td>
                  <td>
                    <div className="rf-actions" style={{ marginTop: 0 }}>
                      <button className="secondary" onClick={() => edit(p)}>
                        Edit
                      </button>
                      <button
                        className="secondary"
                        onClick={() => run(() => setStatus({ id: p._id, status: p.status === "Active" ? "Inactive" : "Active" }), "Status changed.")}
                      >
                        {p.status === "Active" ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        className="secondary"
                        onClick={() =>
                          confirm(`Replace ${p.name}'s link? Their current link and printed QRs stop working.`) &&
                          run(() => newLink({ id: p._id }), "New link issued.")
                        }
                      >
                        New link
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
