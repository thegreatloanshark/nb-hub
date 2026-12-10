// Shared people, roles and apps for the merged NB Hub app. Pure code, so pages and Convex both use it.

/** Every module of the merged app. The hub home shows one tile per module the person can open. */
export const APP_IDS = ["wallkit", "nb360", "createve", "socials", "referrals", "catalog", "live"] as const;
export type AppId = (typeof APP_IDS)[number];

/** The person's team in the organisation (backend schema: people.role). */
export const ROLES = [
  "vh",
  "leadership",
  "operations",
  "banking_alliance",
  "crm",
  "collections",
  "bfa",
  "branding",
  "staff",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  vh: "Vertical Head (VH)",
  leadership: "Leadership",
  operations: "Operations",
  banking_alliance: "Banking Alliance",
  crm: "CRM",
  collections: "Collections",
  bfa: "BFA",
  branding: "Branding",
  staff: "Staff",
};

/** The four source teams of Wall Kit updates. */
export const TEAMS = ["banking_alliance", "crm", "collections", "bfa"] as const;
export type Team = (typeof TEAMS)[number];
export const TEAM_LABEL: Record<Team, string> = {
  banking_alliance: "Banking Alliance",
  crm: "CRM",
  collections: "Collections",
  bfa: "BFA",
};

export const STAFF_DOMAIN = "nobroker.in";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isNobrokerEmail(email: string): boolean {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf("@");
  return at > 0 && e.slice(at + 1) === STAFF_DOMAIN;
}

/** Comma- or space-separated emails, as in the HUB_ADMIN_EMAILS setting. */
export function parseEmailList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((e) => e.includes("@"));
}
