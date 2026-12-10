"use client";

import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { MILESTONE_STAGES, STAGE_LABEL, rupees } from "@convex/lib/nb360";
import { EmailState, Empty, Pill } from "@/components/nb360/ui";
import { fmtDate } from "@/lib/format";

export default function MilestonesPage() {
  const me = useQuery(api.nb360.me, {});
  const seeAll = Boolean(me?.can.seeAll);
  const [vhId, setVhId] = useState<Id<"people"> | "">("");
  const rows = useQuery(api.milestones.list, me ? { vhId: vhId || undefined } : "skip");
  const vhs = useQuery(api.nb360.vhs, seeAll ? {} : "skip");

  const partners = useMemo(() => {
    const map = new Map<string, NonNullable<typeof rows>>();
    for (const r of rows ?? []) {
      const list = map.get(r.partnerRef) ?? [];
      list.push(r);
      map.set(r.partnerRef, list);
    }
    return [...map.values()]
      .map((list) => ({
        ref: list[0].partnerRef,
        name: list[0].partnerName,
        vhName: list[0].vhName,
        latest: Math.max(...list.map((r) => r.reachedAt)),
        list: list.sort((a, b) => a.reachedAt - b.reachedAt),
      }))
      .sort((a, b) => b.latest - a.latest);
  }, [rows]);

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>{seeAll ? "Referral milestones" : "My milestones"}</h1>
          <p className="muted">Each partner referred, from 100 leads to paid out. Updates arrive from NB Referrals.</p>
        </div>
        {seeAll && (
          <select value={vhId} onChange={(e) => setVhId(e.target.value as Id<"people"> | "")} aria-label="VH">
            <option value="">All VHs</option>
            {vhs?.map((v) => (
              <option key={v._id} value={v._id}>
                {v.name}
                {v.vertical ? ` · ${v.vertical}` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {rows === undefined ? (
        <p className="muted">Loading…</p>
      ) : partners.length === 0 ? (
        <Empty>No referral milestones yet. They appear here as soon as NB Referrals sends them.</Empty>
      ) : (
        <div className="stack">
          {partners.map((p) => {
            const reached = new Map(p.list.filter((r) => r.stage !== "paid_out").map((r) => [r.stage, r]));
            const payouts = p.list.filter((r) => r.stage === "paid_out");
            return (
              <article key={p.ref} className="card">
                <div className="section-head">
                  <h2>{p.name}</h2>
                  {seeAll && <span className="muted">VH: {p.vhName}</span>}
                </div>
                <ol className="steps">
                  {MILESTONE_STAGES.map((s) => {
                    const r = s === "paid_out" ? payouts.find((x) => x.approvalStatus === "approved") : reached.get(s);
                    return (
                      <li key={s} className={r ? "done" : ""}>
                        <span className="dot" />
                        <span className="step-name">{STAGE_LABEL[s]}</span>
                        <span className="muted small">{r ? fmtDate(r.reachedAt) : "—"}</span>
                      </li>
                    );
                  })}
                </ol>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.list.map((r) => (
                      <tr key={r._id}>
                        <td>
                          {STAGE_LABEL[r.stage]}
                          {r.payoutStage ? ` · ${r.payoutStage}` : ""}
                        </td>
                        <td>{fmtDate(r.reachedAt)}</td>
                        <td>{rupees(r.amount)}</td>
                        <td className="pills">
                          {r.stage === "paid_out" && r.approvalStatus === "pending" && <Pill tone="wait">Awaiting approval</Pill>}
                          {r.stage === "paid_out" && r.approvalStatus === "rejected" && <Pill tone="bad">Not approved</Pill>}
                          {(r.stage !== "paid_out" || r.approvalStatus === "approved") && (
                            <EmailState status={r.emailStatus} error={r.emailError} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
