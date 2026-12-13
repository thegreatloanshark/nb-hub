"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { STAGE_LABEL, rupees } from "@convex/lib/nb360";
import { WallCard } from "@/components/wallkit/WallCard";
import { Empty } from "@/components/nb360/ui";
import { fmtDate } from "@/lib/format";

// VH360: everything about a VH's referral partners in one place, plus what's new across the hub.
export default function Vh360Page() {
  const me = useQuery(api.nb360.me, {});
  const [vhId, setVhId] = useState<Id<"people"> | "">("");
  const data = useQuery(api.nb360.vh360, { vhId: vhId || undefined });
  const vhs = useQuery(api.nb360.vhs, me?.can.seeAll ? {} : "skip");
  const wall = useQuery(api.wallkit.wall, {});

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>VH360</h1>
          <p className="muted">
            {me?.can.seeAll
              ? "Every VH's referral partners, milestones and payouts side by side."
              : "Your referral partners, milestones and payouts, and what's new across NB Loans."}
          </p>
        </div>
        {me?.can.seeAll && (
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

      {data === undefined ? (
        <p className="muted">Loading…</p>
      ) : data.mode === "one" ? (
        <>
          <h2>
            {data.vh.name}
            {data.vh.vertical && <span className="muted"> · {data.vh.vertical}</span>}
          </h2>
          <div className="stats">
            <Stat label="Partners referred" value={data.tally.partners} />
            {data.stages.map((s) => (
              <Stat key={s} label={STAGE_LABEL[s]} value={data.tally[s]} />
            ))}
            <Stat label="Paid out" value={rupees(data.tally.paidAmount) || "₹0"} />
            {data.tally.pendingPayouts > 0 && <Stat label="Payouts waiting" value={data.tally.pendingPayouts} tone="wait" />}
          </div>
          <div className="section-head">
            <h2>Latest milestones</h2>
            <Link href="/nb360/milestones">See all</Link>
          </div>
          {data.recent.length === 0 ? (
            <Empty>No referral milestones yet. They appear as soon as NB Referrals sends them.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {data.recent.map((m) => (
                  <tr key={m._id}>
                    <td>
                      <strong>{m.partnerName}</strong>
                    </td>
                    <td>
                      {STAGE_LABEL[m.stage]}
                      {m.payoutStage ? ` · ${m.payoutStage}` : ""}
                    </td>
                    <td>{rupees(m.amount)}</td>
                    <td className="muted">{fmtDate(m.reachedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      ) : (
        <>
          <div className="stats">
            <Stat label="VHs" value={data.rows.length} />
            <Stat label="Partners referred" value={data.total.partners} />
            {data.stages.map((s) => (
              <Stat key={s} label={STAGE_LABEL[s]} value={data.total[s]} />
            ))}
            <Stat label="Paid out" value={rupees(data.total.paidAmount) || "₹0"} />
            {data.total.pendingPayouts > 0 && <Stat label="Payouts waiting" value={data.total.pendingPayouts} tone="wait" />}
          </div>
          {data.rows.length === 0 ? (
            <Empty>No VHs yet. Add VHs under People and access with the team &quot;Vertical Head (VH)&quot;.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>VH</th>
                  <th>Partners</th>
                  {data.stages.map((s) => (
                    <th key={s}>{STAGE_LABEL[s]}</th>
                  ))}
                  <th>Paid out</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r._id}>
                    <td>
                      <button type="button" className="link" onClick={() => setVhId(r._id)}>
                        {r.name}
                      </button>
                      {r.vertical && <div className="small muted">{r.vertical}</div>}
                    </td>
                    <td>{r.tally.partners}</td>
                    {data.stages.map((s) => (
                      <td key={s}>{r.tally[s]}</td>
                    ))}
                    <td>
                      {rupees(r.tally.paidAmount) || "—"}
                      {r.tally.pendingPayouts > 0 && <div className="small hint">{r.tally.pendingPayouts} waiting</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {wall && wall.length > 0 && (
        <section className="home-wall">
          <div className="section-head">
            <h2>From the Bank Wall</h2>
            <Link href="/wallkit">See all</Link>
          </div>
          <div className="wall-list">
            {wall.slice(0, 3).map((u) => (
              <WallCard key={u._id} u={u} compact />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "wait" }) {
  return (
    <div className={`stat${tone ? ` ${tone}` : ""}`}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
