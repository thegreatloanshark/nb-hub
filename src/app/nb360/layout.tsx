"use client";

import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { HubShell, type NavLink } from "@/components/HubShell";
import { moduleById } from "@/lib/modules";

export default function Nb360Layout({ children }: { children: ReactNode }) {
  const me = useQuery(api.nb360.me, {});
  const payouts = useQuery(api.milestones.pendingPayouts, me?.can.approvePayouts ? {} : "skip");
  const nav: NavLink[] = [
    { href: "/nb360", label: "VH360", exact: true },
    { href: "/nb360/milestones", label: me?.can.seeAll ? "Referral milestones" : "My milestones" },
    { href: "/nb360/requests", label: "Creative requests" },
    { href: "/nb360/feed", label: "Feed" },
  ];
  if (me?.can.approvePayouts) nav.push({ href: "/nb360/payouts", label: "Payout approvals", badge: payouts?.length ?? null });
  if (me?.can.seeEmails) nav.push({ href: "/nb360/templates", label: "Email templates" }, { href: "/nb360/outbox", label: "Outbox" });
  return (
    <HubShell module={moduleById("nb360")} nav={nav}>
      {children}
    </HubShell>
  );
}
