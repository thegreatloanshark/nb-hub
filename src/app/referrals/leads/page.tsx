"use client";

import { useMutation } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@convex/_generated/api";
import { useDashboard, useRefMe } from "@/components/referrals/RefContext";
import { errorMessage, fmtDate, fmtDateTime } from "@/lib/format";
import { STAGE_TITLE, device, downloadCsv, loadModule, rupeesExact } from "@/lib/referrals";

type Data = NonNullable<ReturnType<typeof useDashboard>>;
type Lead = Data["leads"][number];
type Geo = { referred: { city: string; state: string | null }; referrer: { city: string; state: string | null } };
const geoOf = (l: Lead) => (l as Lead & { geo?: Geo }).geo;
const qualityOf = (l: Lead) => (l as Lead & { quality?: { band: string | null; grade: string | null } }).quality;

const payoutText = (l: Lead) =>
  l.payout === "Yes" ? "Yes" : l.payout === "Not Qualified for Payout" || l.stage === "already_in_system" ? "Not qualified for payout" : l.payout;

export default function LeadsPage() {
  const me = useRefMe();
  const data = useDashboard();
  const track = useMutation(api.referrals.portal.track);
  const wide = me.role === "super_admin" || me.role === "admin";
  const [stage, setStage] = useState("all");
  const [q, setQ] = useState("");
  const [state, setState] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [open, setOpen] = useState<Lead | null>(null);

  const leads = useMemo(() => {
    const words = q.trim().toLowerCase();
    return (data?.leads ?? []).filter((l) => {
      if (stage !== "all" && l.stage !== stage) return false;
      if (words && !JSON.stringify([l.answers, l.dsaCode, l.vhName]).toLowerCase().includes(words)) return false;
      const g = geoOf(l);
      if (state && g) {
        const sides = [g.referred, g.referrer].filter((s) => s.state === state);
        if (!sides.length) return false;
        if (city && !sides.some((s) => s.city === city)) return false;
      }
      return true;
    });
  }, [data, stage, q, state, city]);

  const exportCsv = () => {
    void track({ event: "csv_export", device: device() }).catch(() => {});
    const head = [
      "Created", "Referred Name", "Referred Mobile", "Referred Email", "Referred City",
      "Referrer Name", "Referrer DSA Code", "Referrer Mobile", "Referrer Email", "Referrer City",
      "VH", "VH Code", "Current stage", "Duplicate Status", "Referral Payout Generated", "Exact First File Amount",
      ...(wide ? ["First File Band", "First File Grade", "Referred State", "Referrer State"] : []),
    ];
    const rows = leads.map((l) => [
      fmtDateTime(l.createdAt), l.answers.referredName, l.answers.referredMobile, l.answers.referredEmail, l.answers.referredCity,
      l.answers.referrerName, l.answers.referrerDsaCode, l.answers.referrerMobile, l.answers.referrerEmail, l.answers.referrerCity,
      l.vhName, l.dsaCode, STAGE_TITLE[l.stage], l.duplicateLabel, payoutText(l), l.firstFileAmount ?? "",
      ...(wide ? [qualityOf(l)?.band ?? "", qualityOf(l)?.grade ?? "", geoOf(l)?.referred.state ?? "", geoOf(l)?.referrer.state ?? ""] : []),
    ]);
    downloadCsv("NoBroker-Loans-Referrals.csv", [head, ...rows]);
  };

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>{wide ? "All referrals" : "My referrals"}</h1>
          <p className="muted">Showing only referrals you are authorized to view.</p>
        </div>
        <button className="secondary" onClick={exportCsv} disabled={!leads.length}>
          Export CSV
        </button>
      </div>

      {wide && data && (
        <LeadMap
          leads={(data.leads ?? []) as Lead[]}
          state={state}
          city={city}
          onState={(s) => {
            setState(s);
            setCity(null);
          }}
          onCity={setCity}
        />
      )}

      <div className="rf-filters">
        <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Stage">
          <option value="all">All stages</option>
          {Object.entries(STAGE_TITLE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input type="search" placeholder="Search name, mobile, email, city, code…" value={q} onChange={(e) => setQ(e.target.value)} />
        {state && (
          <span className="chip">
            {state}
            {city ? ` · ${city}` : ""}{" "}
            <button className="rf-link-btn" onClick={() => (setState(null), setCity(null))}>
              clear
            </button>
          </span>
        )}
        <span className="muted small">{leads.length} shown</span>
      </div>

      {data === undefined ? (
        <p className="muted">Loading…</p>
      ) : !leads.length ? (
        <div className="card empty-card">
          <p>{data.leads.length ? "No referrals match these filters." : "No leads yet. Share your referral link to get started."}</p>
        </div>
      ) : (
        <div className="card rf-table-wrap">
          <table className="rf-table">
            <thead>
              <tr>
                <th>Created</th>
                <th>Referred partner</th>
                <th>Mobile</th>
                <th>City</th>
                <th>Referrer</th>
                {wide && <th>VH</th>}
                <th>Stage</th>
                <th>Duplicate</th>
                <th>Payout</th>
                {wide && <th>Band</th>}
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="click" onClick={() => setOpen(l)}>
                  <td>{fmtDate(l.createdAt)}</td>
                  <td>{l.answers.referredName}</td>
                  <td>{l.answers.referredMobile}</td>
                  <td>{l.answers.referredCity}</td>
                  <td>{l.answers.referrerName}</td>
                  {wide && <td>{l.vhName}</td>}
                  <td>
                    <span className={`rf-stage ${l.stage}`}>{STAGE_TITLE[l.stage]}</span>
                  </td>
                  <td>{l.duplicateLabel}</td>
                  <td>{payoutText(l)}</td>
                  {wide && <td>{qualityOf(l)?.band ?? "—"}{qualityOf(l)?.grade ? ` (${qualityOf(l)!.grade})` : ""}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && <LeadDrawer lead={data?.leads.find((l) => l.id === open.id) ?? open} canEdit={me.canEdit} wide={wide} onClose={() => setOpen(null)} />}
    </main>
  );
}

function LeadMap(props: { leads: Lead[]; state: string | null; city: string | null; onState: (s: string | null) => void; onCity: (c: string | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadModule("/referrals/india-map.js")
      .then((m) => live && host.current && m.renderLeadMap(host.current, props))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [props]);
  if (failed) return null;
  return <div className="vh-geo" ref={host} />;
}

function LeadDrawer({ lead, canEdit, wide, onClose }: { lead: Lead; canEdit: boolean; wide: boolean; onClose: () => void }) {
  const a = lead.answers;
  const g = geoOf(lead);
  const rows: [string, string][] = [
    ["Created", fmtDateTime(lead.createdAt)],
    ["Current stage", STAGE_TITLE[lead.stage]],
    ["Referred Name", a.referredName],
    ["Referred Mobile", a.referredMobile],
    ["Referred Email", a.referredEmail],
    ["Referred City", a.referredCity + (g?.referred.state ? ` (${g.referred.state})` : "")],
    ["Referrer Name", a.referrerName],
    ["Referrer DSA Code", a.referrerDsaCode],
    ["Referrer Mobile", a.referrerMobile],
    ["Referrer Email", a.referrerEmail],
    ["Referrer City", a.referrerCity + (g?.referrer.state ? ` (${g.referrer.state})` : "")],
    ["VH", `${lead.vhName} (${lead.dsaCode})`],
    ["Duplicate Status", lead.duplicateLabel],
    ["Referral Payout Generated", payoutText(lead) + (lead.payoutAt ? ` · ${fmtDate(lead.payoutAt)}` : "")],
    ["First File Status", lead.firstFileStatus ?? "—"],
    ["Exact First File Amount", rupeesExact(lead.firstFileAmount)],
  ];
  if (wide) rows.push(["First File Band", qualityOf(lead)?.band ?? "—"], ["First File Grade", qualityOf(lead)?.grade ?? "—"]);
  if (lead.flyerId) rows.push(["Flyer", lead.flyerId]);
  return (
    <aside className="rf-drawer" aria-label="Lead details">
      <div className="section-head">
        <h2>Lead Details</h2>
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {canEdit && <StageEditor lead={lead} />}
    </aside>
  );
}

function StageEditor({ lead }: { lead: Lead }) {
  const update = useMutation(api.referrals.portal.updateLead);
  const [leadStatus, setLeadStatus] = useState("");
  const [fileStatus, setFileStatus] = useState("");
  const [amount, setAmount] = useState(lead.firstFileAmount ? String(lead.firstFileAmount) : "");
  const [payout, setPayout] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    setMsg(null);
    try {
      const r = await update({
        leadId: lead.id,
        leadStatus: leadStatus || undefined,
        firstFileStatus: fileStatus || undefined,
        firstFileAmount: amount !== (lead.firstFileAmount ? String(lead.firstFileAmount) : "") ? amount : undefined,
        payout: payout || undefined,
      });
      setMsg({ ok: true, text: r.changed ? "Saved. NB 360 milestones go out for new stages." : "Nothing changed." });
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    }
  };
  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h3>Update stage (Operations)</h3>
      <p className="small muted">Same rules as the Google Sheet: payout needs Business Started, ₹30 lakh+ and Paid on FastPay.</p>
      <div className="rf-controls">
        <label>
          Lead status
          <select value={leadStatus} onChange={(e) => setLeadStatus(e.target.value)}>
            <option value="">No change</option>
            {["Lead Created", "Lead Onboarded", "Business Started", "Existing Partner"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          First file status
          <select value={fileStatus} onChange={(e) => setFileStatus(e.target.value)}>
            <option value="">No change</option>
            <option>File Disbursed</option>
            <option>Paid on FastPay</option>
          </select>
        </label>
        <label>
          First file amount (₹)
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 3500000" />
        </label>
        <label>
          Referral payout
          <select value={payout} onChange={(e) => setPayout(e.target.value)}>
            <option value="">No change</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        </label>
      </div>
      <div className="rf-actions">
        <button onClick={save}>Save</button>
      </div>
      {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
    </section>
  );
}
