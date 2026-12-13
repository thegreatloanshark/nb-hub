"use client";

import { useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@convex/_generated/api";
import { fmtDate } from "@/lib/format";
import { downloadCsv, loadModule } from "@/lib/referrals";

// Partner Usage: how each partner uses the portal and their link (Super Admin usage viewers).
// Leads are full history; portal and link activity exist only since tracking began.

const d = (iso: string | null) => (iso ? fmtDate(Date.parse(iso)) : "—");
type Filter = "all" | "active" | "inactive" | "not_signed_up";

export default function UsagePage() {
  const [days, setDays] = useState(30);
  const data = useQuery(api.referrals.portal.usage, { days });
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<{ code?: string; flyer?: string; label: string }>({ label: "All partners" });
  const host = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const words = q.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => {
      const active = Number(r.portal_open) + Number(r.leads) + Number(r.link_click) > 0;
      if (filter === "active" && !active) return false;
      if (filter === "inactive" && active) return false;
      if (filter === "not_signed_up" && r.signedUp) return false;
      return !words || `${r.name} ${r.dsaCode}`.toLowerCase().includes(words);
    });
  }, [data, filter, q]);

  useEffect(() => {
    if (!data || !host.current) return;
    let live = true;
    void loadModule("/referrals/usage-timeline.js").then((m) => {
      if (!live || !host.current) return;
      m.renderTimeline(host.current, m.series(data.timeline, data.days, { code: scope.code, flyer: scope.flyer }), { title: scope.label });
    });
    return () => {
      live = false;
    };
  }, [data, scope]);

  const COLS: [string, string][] = [
    ["portal_open", "Portal opens*"],
    ["flyer_download", "Flyer downloads*"],
    ["qr_download", "QR downloads*"],
    ["link_copy", "Link copies*"],
    ["link_click", "Link clicks*"],
    ["form_open", "Form opens*"],
    ["leads", "Leads"],
  ];
  const exportRows = () =>
    downloadCsv(`Partner-usage-${days}d.csv`, [
      ["Partner", "DSA code", "Role", "Status", "Signed up", "Last portal open", "Last lead", ...COLS.map((c) => c[1].replace("*", ""))],
      ...rows.map((r) => [r.name, r.dsaCode, r.role, r.status, r.signedUp ? "Yes" : "No", d(r.lastSignIn), d(r.lastLead), ...COLS.map((c) => String(r[c[0] as keyof typeof r] ?? 0))]),
    ]);
  const exportFlyers = () =>
    downloadCsv(`Flyers-${days}d.csv`, [
      ["Flyer", "Partner", "DSA code", "Created", "Style", "Designation", "Clicks", "Form opens", "Leads"],
      ...(data?.flyers ?? []).map((f) => [f.id, f.name, f.dsaCode, d(f.createdAt), f.style, f.designation, f.clicks, f.opens, f.leads]),
    ]);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Partner Usage</h1>
          <p className="muted">How each partner uses the portal and their referral link. Visible only to you.</p>
        </div>
        <div className="rf-filters">
          <select value={days} onChange={(e) => setDays(+e.target.value)} aria-label="Period">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </select>
          <button className="secondary" onClick={exportRows} disabled={!rows.length}>
            Export CSV
          </button>
          <button className="secondary" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
      </div>

      <section className="card">
        <div className="section-head">
          <h2>Timeline · {scope.label}</h2>
          {scope.code || scope.flyer ? (
            <button className="secondary" onClick={() => setScope({ label: "All partners" })}>
              Show all partners
            </button>
          ) : null}
        </div>
        {data === undefined ? <p className="muted">Loading…</p> : <div ref={host} />}
        {data?.trackingSince && <p className="small muted">* Tracked since {d(data.trackingSince)}.</p>}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Partners</h2>
          <div className="rf-filters">
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Partners">
              <option value="all">All partners</option>
              <option value="active">Active in period</option>
              <option value="inactive">Not active in period</option>
              <option value="not_signed_up">Not signed up</option>
            </select>
            <input type="search" placeholder="Name or code" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <p className="small muted">Click a row to see that partner&apos;s timeline.</p>
        <div className="rf-table-wrap">
          <table className="rf-table">
            <thead>
              <tr>
                <th>Partner</th>
                <th>Role</th>
                <th>Signed up</th>
                <th>Last portal open</th>
                <th>Last lead</th>
                {COLS.map(([k, l]) => (
                  <th key={k}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.dsaCode} className="click" onClick={() => setScope({ code: r.dsaCode, label: `${r.name} (${r.dsaCode})` })}>
                  <td>
                    {r.name || "—"} <span className="muted mono">{r.dsaCode}</span>
                  </td>
                  <td>{r.role ?? "—"}</td>
                  <td>{r.signedUp ? "Yes" : "Not signed up"}</td>
                  <td>{d(r.lastSignIn)}</td>
                  <td>{d(r.lastLead)}</td>
                  {COLS.map(([k]) => (
                    <td key={k}>{String(r[k as keyof typeof r] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Flyer performance</h2>
          <button className="secondary" onClick={exportFlyers} disabled={!data?.flyers.length}>
            Export flyers CSV
          </button>
        </div>
        <p className="small muted">Every downloaded flyer carries its own QR, so scans, form opens and leads are matched to the exact flyer.</p>
        {!data?.flyers.length ? (
          <p className="muted">No flyers in this period.</p>
        ) : (
          <div className="rf-table-wrap">
            <table className="rf-table">
              <thead>
                <tr>
                  <th>Flyer</th>
                  <th>Partner</th>
                  <th>Created</th>
                  <th>Style</th>
                  <th>Clicks</th>
                  <th>Form opens</th>
                  <th>Leads</th>
                </tr>
              </thead>
              <tbody>
                {data.flyers.map((f) => (
                  <tr key={f.id} className="click" onClick={() => setScope({ flyer: f.id, label: `Flyer ${f.id} · ${f.name}` })}>
                    <td className="mono">{f.id}</td>
                    <td>{f.name}</td>
                    <td>{d(f.createdAt)}</td>
                    <td>{f.style ?? "—"}</td>
                    <td>{f.clicks}</td>
                    <td>{f.opens}</td>
                    <td>{f.leads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
