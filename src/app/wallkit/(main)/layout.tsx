"use client";

import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { HubShell, type NavLink } from "@/components/HubShell";
import { moduleById } from "@/lib/modules";

export default function WallKitLayout({ children }: { children: ReactNode }) {
  const access = useQuery(api.wallkit.myAccess, {});
  const pending = useQuery(api.wallkit.pending, {});
  const nav: NavLink[] = [{ href: "/wallkit", label: "Wall", exact: true }];
  if (access?.canPost) {
    nav.push({ href: "/wallkit/new", label: "Post an update" }, { href: "/wallkit/mine", label: "My updates" });
  }
  if (access?.canApprove) nav.push({ href: "/wallkit/approvals", label: "Approvals", badge: pending?.length ?? null });
  if (access?.canPost) nav.push({ href: "/wallkit/tasks", label: "Team tasks" });
  nav.push({ href: "/wallkit/history", label: "History" });
  return (
    <HubShell module={moduleById("wallkit")} nav={nav}>
      {children}
    </HubShell>
  );
}
