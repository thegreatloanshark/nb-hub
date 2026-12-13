"use client";

import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { HubShell, type NavLink } from "@/components/HubShell";
import { useMe, canOpenModule } from "@/lib/me";
import { moduleById } from "@/lib/modules";

export default function CatalogLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const mod = moduleById("catalog");
  const access = useQuery(api.catalog.data.access, me && canOpenModule(me, mod) ? {} : "skip");
  const nav: NavLink[] = [
    { href: "/catalog", label: "Home loans", exact: true },
    { href: "/catalog/vehicle", label: "Vehicle loans" },
    { href: "/catalog/refer", label: "Refer & Earn" },
  ];
  if (access?.canViewChanges) nav.push({ href: "/catalog/changes", label: "Change log" });
  return (
    <HubShell module={mod} nav={nav}>
      {children}
    </HubShell>
  );
}
