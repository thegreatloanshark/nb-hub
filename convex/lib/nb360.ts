// NB 360 rules (pure code, pages use it too).
import type { Doc } from "../_generated/dataModel";

export const MILESTONE_STAGES = ["leads_100", "onboarded", "business", "paid_out"] as const;
export type MilestoneStage = (typeof MILESTONE_STAGES)[number];

export const STAGE_LABEL: Record<MilestoneStage, string> = {
  leads_100: "100 leads",
  onboarded: "Onboarded",
  business: "First business",
  paid_out: "Paid out",
};

export const TEMPLATE_FOR_STAGE: Record<MilestoneStage, string> = {
  leads_100: "milestone_100_leads",
  onboarded: "milestone_onboarded",
  business: "milestone_business",
  paid_out: "payout_stage",
};

type P = Pick<Doc<"people">, "role" | "superAdmin" | "isApprover" | "admin">;

/** Roles that see every VH's records (the internal oversight view). */
const OVERSIGHT = new Set(["leadership", "branding", "staff", "operations"]);
export const canSeeAll = (p: P) => OVERSIGHT.has(p.role) || Boolean(p.superAdmin) || Boolean(p.admin);
export const canEditTemplates = (p: P) => p.role === "branding" || Boolean(p.admin);
export const canApproveTemplates = (p: P) => p.isApprover;
export const canApprovePayouts = (p: P) => Boolean(p.superAdmin);
export const seesEmails = (p: P) => canEditTemplates(p) || canApproveTemplates(p) || canSeeAll(p);

export const SOURCE_LABEL: Record<string, string> = {
  hub: "NB Hub",
  wallkit: "Wall Kit",
  nb360: "NB 360",
  createve: "CreateVE",
  socials: "Socials",
  catalog: "Catalog",
  referrals: "Referrals",
  live: "NB Live",
};

export const rupees = (n?: number) => (n == null ? "" : `₹${n.toLocaleString("en-IN")}`);
