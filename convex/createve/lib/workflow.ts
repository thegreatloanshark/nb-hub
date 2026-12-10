// Pure workflow rules for CreateVE. No Convex imports, so they can be unit tested.

// Order follows the 7 Dec brief: every request waits for the Brand lead's approval at "raised".
// "in_review" is from an earlier build (a separate complex-request review); since 8 Dec the
// Brand lead decides those too, and no new request goes there.
export const STAGES = [
  "raised",
  "in_review",
  "declined",
  "accepted",
  "todo",
  "in_progress",
  "done",
  "shared",
  "delivered",
] as const;
export type Stage = (typeof STAGES)[number];

export const REQUEST_TYPES = [
  "poster",
  "infographic",
  "deck_pdf",
  "deck_ppt",
  "video",
  "event",
  "other",
] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const STYLES = ["minimalistic", "infographic", "info_heavy"] as const;
export type Style = (typeof STYLES)[number];

export const AUDIENCES = ["one_vh", "all_vhs", "internal"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const SOURCES = [
  "nb360_form",
  "change_request",
  "wallkit_banking",
  "catalog_new_bank",
  "catalog_upcoming_bank",
  "live",
  "referrals",
  "create_engine",
] as const;
export type Source = (typeof SOURCES)[number];

export const ROLES = [
  "branding_lead",
  "video",
  "graphics",
  "leadership",
  "internal",
  "brand_admin",
] as const;
export type Role = (typeof ROLES)[number];

/** Who sees the Approvals page: the Brand lead, who decides, and the view-only Admin (Brand Main). */
export const seesApprovals = (role: Role) => role === "branding_lead" || role === "brand_admin";

/** The Admin (Brand Main) sees Approvals and the Board; it approves or declines requests, and changes nothing else. */
export const isViewOnly = (role: Role) => role === "brand_admin";

/** Who approves or declines new creative and video requests: the Brand lead and the Admin. */
export const decidesRequests = (role: Role) => role === "branding_lead" || role === "brand_admin";

/** Which team role a request type is routed to (brief: video to Ben, graphics to Huma, the rest to the Brand lead). */
export function roleForType(type: RequestType): Role {
  switch (type) {
    case "video":
      return "video";
    case "poster":
    case "infographic":
    case "deck_pdf":
    case "deck_ppt":
      return "graphics";
    case "event":
    case "other":
      return "branding_lead";
  }
}

/** Types that only take a style (posters and decks made by the engine). */
export function typeTakesStyle(type: RequestType): boolean {
  return roleForType(type) === "graphics";
}

const TRANSITIONS: Record<Stage, readonly Stage[]> = {
  raised: ["accepted", "declined"],
  in_review: ["accepted", "declined"],
  accepted: ["todo", "declined"],
  todo: ["in_progress", "declined"],
  in_progress: ["done", "todo"],
  done: ["shared", "delivered", "in_progress"],
  shared: [],
  delivered: [],
  declined: [],
};

export function allowedNextStages(stage: Stage): readonly Stage[] {
  return TRANSITIONS[stage];
}

export function canMove(from: Stage, to: Stage): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isClosed(stage: Stage): boolean {
  return stage === "shared" || stage === "delivered" || stage === "declined";
}

/** What the requester sees for each stage (brief, Request lifecycle table). */
export const REQUESTER_LABEL: Record<Stage, string> = {
  raised: "Request received",
  in_review: "Under review",
  accepted: "Accepted",
  todo: "To do",
  in_progress: "Work in progress",
  done: "Done",
  shared: "Delivered",
  delivered: "Delivered",
  declined: "Declined",
};

export const STAGE_LABEL: Record<Stage, string> = {
  raised: "Awaiting approval",
  in_review: "In review",
  accepted: "Accepted",
  todo: "To do",
  in_progress: "Work in progress",
  done: "Done",
  shared: "Shared widely",
  delivered: "Delivered to requester",
  declined: "Declined",
};

export const TYPE_LABEL: Record<RequestType, string> = {
  poster: "Poster",
  infographic: "Infographic",
  deck_pdf: "Deck (PDF)",
  deck_ppt: "Deck (PPT)",
  video: "Video",
  event: "Event",
  other: "Other",
};

export const STYLE_LABEL: Record<Style, string> = {
  minimalistic: "Minimalistic",
  infographic: "Infographic",
  info_heavy: "Information-heavy",
};

export const ROLE_LABEL: Record<Role, string> = {
  branding_lead: "Brand lead (Super Admin)",
  video: "Video Editor",
  graphics: "Graphic Designer & SMM",
  leadership: "Leadership",
  internal: "Internal team",
  brand_admin: "Admin (approves requests)",
};

/** The Brand team: the Brand lead and the people who report to them (Video, SMM & Graphics, and any added later). */
export const BRAND_TEAM_ROLES: Role[] = ["branding_lead", "video", "graphics"];
export const reportsToBrandLead = (role: Role) => role === "video" || role === "graphics";

export const SOURCE_LABEL: Record<Source, string> = {
  nb360_form: "Request form",
  change_request: "Change request",
  wallkit_banking: "Wall Kit banking update",
  catalog_new_bank: "Catalog: new bank",
  catalog_upcoming_bank: "Catalog: upcoming bank",
  live: "NB Live",
  referrals: "Referrals",
  create_engine: "Create Engine (needs a designer)",
};

export type MoveCheck =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Checks a stage move against the brief's rules, beyond the plain transition table.
 * - Approving and declining are the Brand lead's decisions (also for a request left in review
 *   by the earlier complex-review step, which its reviewer may still decide).
 * - Work starts ("in_progress") only with a deadline (for video, Ben's own).
 * - "done" needs at least one delivered file or Drive link.
 * - "shared" and "delivered" are the Brand lead's decisions.
 */
export function checkMove(args: {
  from: Stage;
  to: Stage;
  actorRole: Role;
  actorIsAssignee: boolean;
  actorIsReviewer?: boolean;
  hasDeadline: boolean;
  assetCount: number;
}): MoveCheck {
  const { from, to, actorRole, actorIsAssignee, hasDeadline, assetCount } = args;
  if (!canMove(from, to)) {
    return { ok: false, reason: `A request cannot move from ${STAGE_LABEL[from]} to ${STAGE_LABEL[to]}.` };
  }
  const isLead = actorRole === "branding_lead";
  const decides = decidesRequests(actorRole);
  if (from === "in_review") {
    if (!args.actorIsReviewer && !decides) return { ok: false, reason: "Only the Brand lead or the Admin can approve or decline this request." };
  } else if (from === "raised") {
    if (!decides) return { ok: false, reason: "Only the Brand lead or the Admin can approve or decline a request." };
  } else if (to === "shared" || to === "delivered" || to === "declined") {
    if (!isLead) return { ok: false, reason: "Only the Brand lead can approve, share, deliver or decline a request." };
  } else if (!actorIsAssignee && !isLead) {
    return { ok: false, reason: "Only the assignee or the Brand lead can move this request." };
  }
  if (to === "in_progress" && from === "todo" && !hasDeadline) {
    return { ok: false, reason: "Set a deadline before starting work." };
  }
  if (to === "done" && assetCount === 0) {
    return { ok: false, reason: "Attach the file's Drive link before marking the request Done." };
  }
  return { ok: true };
}

/** For video, only the assignee (Ben) sets the deadline. For other types, the assignee or the Brand lead. */
export function canSetDeadline(args: {
  type: RequestType;
  actorRole: Role;
  actorIsAssignee: boolean;
}): boolean {
  if (args.type === "video") return args.actorIsAssignee;
  return args.actorIsAssignee || args.actorRole === "branding_lead";
}

const STAFF_DOMAIN = "nobroker.in";

export function isNobrokerEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  return at > 0 && e.slice(at + 1) === STAFF_DOMAIN;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Pulls the file id out of a Google Drive or Docs link, or returns undefined. */
export function driveFileIdFromLink(link: string): string | undefined {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  if (host !== "drive.google.com" && host !== "docs.google.com") return undefined;
  const byPath = url.pathname.match(/\/d\/([A-Za-z0-9_-]{10,})/);
  if (byPath) return byPath[1];
  const byQuery = url.searchParams.get("id");
  if (byQuery && /^[A-Za-z0-9_-]{10,}$/.test(byQuery)) return byQuery;
  return undefined;
}

export function isDriveLink(link: string): boolean {
  return driveFileIdFromLink(link) !== undefined;
}
