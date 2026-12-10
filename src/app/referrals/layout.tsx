"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { HubShell, type NavLink } from "@/components/HubShell";
import { RefMeContext } from "@/components/referrals/RefContext";
import { moduleById } from "@/lib/modules";
import { device } from "@/lib/referrals";
import "./referrals.css";

const REASON: Record<string, string> = {
  email_not_in_directory: "Your sign-in email is not in the approved Vertical Head directory. Ask a hub admin to add you.",
  directory_access_denied: "Your directory access is pending or disabled. Contact a hub admin.",
};

export default function ReferralsLayout({ children }: { children: ReactNode }) {
  const me = useQuery(api.referrals.portal.me, {});
  const track = useMutation(api.referrals.portal.track);
  const opened = useRef(false);
  useEffect(() => {
    if (me?.access && me.profile && !opened.current) {
      opened.current = true;
      void track({ event: "portal_open", device: device() }).catch(() => {});
    }
  }, [me, track]);

  const nav: NavLink[] = [{ href: "/referrals", label: "Overview", exact: true }];
  if (me?.access) {
    nav.push({ href: "/referrals/leads", label: me.role === "vh" || me.role === "team" ? "My referrals" : "All referrals" });
    if (me.profile) nav.push({ href: "/referrals/studio", label: "Creative studio" });
    nav.push({ href: "/referrals/profile", label: "Profile & setup" });
    if (me.canViewUsage) nav.push({ href: "/referrals/usage", label: "Partner usage" });
    if (me.isHubAdmin) nav.push({ href: "/referrals/directory", label: "Directory" });
  }

  let body: ReactNode = children;
  if (me === undefined) body = <main className="page muted">Loading…</main>;
  else if (me === null || !me.access)
    body = (
      <main className="page narrow">
        <div className="card">
          <h1>NB Referrals</h1>
          <p>{me ? REASON[me.reason] : "Please sign in."}</p>
        </div>
      </main>
    );
  return (
    <HubShell module={moduleById("referrals")} nav={nav}>
      <RefMeContext.Provider value={me && me.access ? me : null}>{body}</RefMeContext.Provider>
    </HubShell>
  );
}
