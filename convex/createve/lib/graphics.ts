// Pure rules for the Create Engine's graphics and templates. No Convex imports, so they can be unit tested.
import type { Role } from "./workflow";

export const GRAPHIC_STATUSES = ["draft", "pending", "approved", "changes", "rejected"] as const;
export type GraphicStatus = (typeof GRAPHIC_STATUSES)[number];

export const GRAPHIC_STATUS_LABEL: Record<GraphicStatus, string> = {
  draft: "Draft",
  pending: "Waiting for approval",
  approved: "Approved",
  changes: "Changes asked",
  rejected: "Rejected",
};

export const TEMPLATE_STATUSES = ["pending", "approved", "rejected"] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export const TEMPLATE_STATUS_LABEL: Record<TemplateStatus, string> = {
  pending: "Private: waiting for the Brand lead",
  approved: "Shared with the team",
  rejected: "Not approved",
};

/** The Create Engine, its library and templates are for the Brand team: the Brand lead, Video and SMM & Graphics. */
export function canCreate(role: Role): boolean {
  return role === "branding_lead" || role === "video" || role === "graphics";
}

export const isLead = (role: Role) => role === "branding_lead";

/** Submitting: the Brand lead's own graphics are approved on submit; everyone else's wait. */
export function statusOnSubmit(role: Role): GraphicStatus {
  return isLead(role) ? "approved" : "pending";
}

/** Who can change a graphic's working copy: its maker, or the Brand lead. Not while it waits for a decision. */
export function canEdit(p: { role: Role; isMaker: boolean; status: GraphicStatus }): { ok: true } | { ok: false; reason: string } {
  if (!p.isMaker && !isLead(p.role)) return { ok: false, reason: "Only its maker or the Brand lead can change this graphic." };
  if (p.status === "pending") return { ok: false, reason: "It's waiting for the Brand lead. Withdraw it first to change it." };
  return { ok: true };
}

/** Clean downloads, Send to Socials: only once approved. */
export const isUsable = (status: GraphicStatus) => status === "approved";

/** A template is usable by its maker straight away, and by everyone once approved. */
export function canUseTemplate(t: { status: TemplateStatus; makerId: string; archived?: boolean }, viewerId: string): boolean {
  if (t.archived) return false;
  return t.status === "approved" || (t.status === "pending" && t.makerId === viewerId);
}

/** A short title for the library, from the design's lines. */
export function graphicTitle(d: { headline?: string; highlight?: string; brief?: string }): string {
  const t = (d.headline || d.highlight || d.brief || "Untitled graphic").replace(/\s+/g, " ").trim();
  return t.length > 80 ? `${t.slice(0, 77)}…` : t;
}
