import type { AppId } from "@convex/lib/roles";

// The modules of the merged NB Hub app. The home screen shows a tile for each module the person
// can open. Adding a module = one entry here (and its pages under src/app/<id>).
export type HubModule = {
  id: AppId;
  name: string;
  tagline: string;
  href: string;
  icon: IconName;
  /** Open to everyone at NoBroker Loans, not only people given the app. */
  everyone?: boolean;
  /** Still being rebuilt inside the hub: the tile shows "Coming soon". */
  soon?: boolean;
};

export type IconName = "wallkit" | "nb360" | "createve" | "socials" | "referrals" | "catalog" | "live" | "people" | "app";

export const MODULES: HubModule[] = [
  { id: "wallkit", name: "Bank Wall Kit", tagline: "Banking updates and team wins for everyone", href: "/wallkit", icon: "wallkit", everyone: true },
  { id: "nb360", name: "NB 360", tagline: "Milestones, payouts, feed and emails", href: "/nb360", icon: "nb360", soon: true },
  { id: "createve", name: "NB CreateVE", tagline: "Request posters, decks and videos from Branding", href: "/createve", icon: "createve", soon: true },
  { id: "socials", name: "NB Socials", tagline: "Branding's LinkedIn, YouTube and Instagram posts", href: "/socials", icon: "socials", soon: true },
  { id: "referrals", name: "NB Referrals", tagline: "Refer a Loan Partner, earn ₹5,000", href: "/referrals", icon: "referrals", soon: true },
  { id: "catalog", name: "NB Catalog", tagline: "Lender codes, payouts and PDF catalogs", href: "/catalog", icon: "catalog", soon: true },
  { id: "live", name: "NB Live", tagline: "Host and join live partner sessions", href: "/live", icon: "live", soon: true },
];

export function moduleById(id: AppId): HubModule {
  return MODULES.find((m) => m.id === id)!;
}

/**
 * Columns for an even, centered tile grid: at most 3 per row. 1-3 tiles in one row, 4 as 2x2,
 * 5 as 3 + 2, 6 as 3x2, 7 as 3 + 3 + 1. `fit` is how many columns the screen width allows.
 */
export function gridColumns(n: number, fit = 3): number {
  const max = Math.max(1, Math.min(3, fit));
  if (n <= 0) return 1;
  let cols = Math.min(max, n);
  const rows = Math.ceil(n / cols);
  cols = Math.ceil(n / rows);
  return cols;
}
