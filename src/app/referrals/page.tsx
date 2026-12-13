"use client";

import Link from "next/link";
import { LinkTools } from "@/components/referrals/LinkTools";
import { useDashboard, useRefMe } from "@/components/referrals/RefContext";
import { fmtDate } from "@/lib/format";
import { STAGE_TITLE } from "@/lib/referrals";

const CARDS = [
  ["total", "Total leads"],
  ["lead_created", "Lead Created"],
  ["onboarded", "Lead Onboarded"],
  ["business_started", "Business Started"],
  ["already_in_system", "Existing Partner"],
] as const;

export default function ReferralsOverview() {
  const me = useRefMe();
  const data = useDashboard();
  const scope =
    me.role === "admin"
      ? "Hub admin · All India"
      : me.role === "super_admin"
        ? me.profile?.states.length
          ? `Super Admin · ${me.profile.states.join(", ")}`
          : "Super Admin · All India"
        : me.role === "team"
          ? "Team · Own DSA only"
          : "Vertical Head · Own DSA only";
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Welcome back{me.profile ? `, ${me.profile.name.split(" ")[0]}` : ""}</h1>
          <p className="muted">Your referrals, attribution and lead progress in one place.</p>
        </div>
        <div className="muted small">
          {me.profile && <div>VH Code: <b className="mono">{me.profile.dsaCode}</b></div>}
          <div>{scope}</div>
        </div>
      </div>

      <section className="card">
        <div className="section-head">
          <h2>Referral performance</h2>
          <span className="muted small">Each lead is counted only in its current stage.</span>
        </div>
        <div className="rf-stats">
          {CARDS.map(([k, label]) => (
            <div className="rf-stat" key={k}>
              <b>{data ? data.counts[k] : "—"}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      {me.profile && (
        <section className="card">
          <div className="section-head">
            <h2>Your unique referral link</h2>
            <Link href="/referrals/studio">Customize &amp; download a flyer →</Link>
          </div>
          <p className="muted small">Share the QR or short referral link. Attribution remains linked to your VH Code.</p>
          <LinkTools shortPath={me.profile.shortPath} />
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Recent referrals</h2>
          <Link href="/referrals/leads">View all →</Link>
        </div>
        {data === undefined ? (
          <p className="muted">Loading…</p>
        ) : data.leads.length === 0 ? (
          <p className="muted">No leads yet. Share your referral link to get started.</p>
        ) : (
          <div className="rf-table-wrap">
            <table className="rf-table">
              <thead>
                <tr>
                  <th>Created</th>
                  <th>Referred partner</th>
                  <th>City</th>
                  <th>Referrer</th>
                  <th>Stage</th>
                </tr>
              </thead>
              <tbody>
                {data.leads.slice(0, 5).map((l) => (
                  <tr key={l.id}>
                    <td>{fmtDate(l.createdAt)}</td>
                    <td>{l.answers.referredName}</td>
                    <td>{l.answers.referredCity}</td>
                    <td>{l.answers.referrerName}</td>
                    <td>
                      <span className={`rf-stage ${l.stage}`}>{STAGE_TITLE[l.stage]}</span>
                    </td>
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
