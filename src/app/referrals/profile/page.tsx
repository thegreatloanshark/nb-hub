"use client";

import { useRefMe } from "@/components/referrals/RefContext";

const ROLE: Record<string, string> = {
  vh: "Vertical Head · own referral link and leads",
  team: "Team · own referral link and leads",
  super_admin: "Super Admin · all leads in your states",
  admin: "Hub admin · all leads, no referral link",
};

export default function ProfilePage() {
  const me = useRefMe();
  const p = me.profile;
  const rows: [string, string][] = [
    ["Name", p?.name ?? "—"],
    ["Designation", p?.designation ?? "—"],
    ["VH Code", p?.dsaCode ?? "—"],
    ["Mobile", p?.mobile ?? "—"],
    ["Dashboard access", ROLE[me.role]],
  ];
  if (me.role === "super_admin") rows.push(["States", p?.states.length ? p.states.join(", ") : "Pan India"]);
  if (me.canEdit) rows.push(["Stage updates", "You can update lead stages and payouts"]);
  return (
    <main className="page narrow">
      <h1>Profile &amp; Setup</h1>
      <p className="muted">
        Your hub sign-in is matched to the approved referral directory by email. VH Code attribution and lead access are checked by the
        server.
      </p>
      <section className="card">
        <dl className="rf-drawer-like">
          {rows.map(([k, v]) => (
            <p key={k}>
              <span className="muted">{k}: </span>
              <b>{v}</b>
            </p>
          ))}
        </dl>
      </section>
      <section className="card">
        <h2>Vertical Head responsibilities</h2>
        <p>
          All Vertical Heads are responsible for driving referrals within their channels. Marketing content and creatives will be shared
          for circulation and outreach.
        </p>
      </section>
    </main>
  );
}
