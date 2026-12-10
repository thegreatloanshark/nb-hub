// Bank Wall Kit: banking notifications and updates everyone at NB Loans can see, plus the
// team rankings, milestones and achievements of the office screen. Pure code (pages use it too).
import type { Team } from "./roles";

export const WALL_KINDS = [
  "rate_change", // ROI change by a lender
  "offer", // seasonal promo or offer
  "policy", // lender policy or eligibility change
  "new_bank", // new lender or product live
  "process", // process, document or TAT change
  "announcement",
  "ranking",
  "milestone",
  "achievement",
] as const;
export type WallKind = (typeof WALL_KINDS)[number];

export const WALL_KIND_LABEL: Record<WallKind, string> = {
  rate_change: "Rate change",
  offer: "Offer",
  policy: "Policy change",
  new_bank: "New bank",
  process: "Process change",
  announcement: "Announcement",
  ranking: "Ranking",
  milestone: "Milestone",
  achievement: "Achievement",
};

/** Banking updates (the Bank Wall); the rest are the team wins of the office screen. */
export const BANKING_KINDS: WallKind[] = ["rate_change", "offer", "policy", "new_bank", "process", "announcement"];
export const isBankingKind = (k: WallKind) => BANKING_KINDS.includes(k);

/** Kinds that suggest a CreateVE graphic (ROI changes, promos, new banks). */
export const GRAPHIC_KINDS: WallKind[] = ["rate_change", "offer", "new_bank"];

export const WALL_STATUSES = ["draft", "pending_approval", "live", "rejected", "archived"] as const;
export type WallStatus = (typeof WALL_STATUSES)[number];
export const WALL_STATUS_LABEL: Record<WallStatus, string> = {
  draft: "Draft",
  pending_approval: "Waiting for leadership",
  live: "Live",
  rejected: "Sent back",
  archived: "Archived",
};

export const WALL_TASK_KINDS = ["task", "detail", "escalation"] as const;
export type WallTaskKind = (typeof WALL_TASK_KINDS)[number];
export const WALL_TASK_STATUSES = ["open", "in_progress", "done", "escalated"] as const;
export type WallTaskStatus = (typeof WALL_TASK_STATUSES)[number];
export const WALL_TASK_STATUS_LABEL: Record<WallTaskStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  escalated: "Escalated",
};

/** The team a person posts for by default (their own, when it is one of the four). */
export function defaultTeamFor(role: string): Team {
  return (["banking_alliance", "crm", "collections", "bfa"] as const).find((t) => t === role) ?? "banking_alliance";
}

/** An update is on the wall when it is live and not past its expiry. */
export function isOnWall(u: { status: WallStatus; expiresAt?: number }, now: number): boolean {
  return u.status === "live" && (u.expiresAt === undefined || u.expiresAt > now);
}

/** Wall order: pinned first, then newest live. */
export function wallOrder<T extends { pinned: boolean; liveAt?: number; _creationTime: number }>(a: T, b: T): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return (b.liveAt ?? b._creationTime) - (a.liveAt ?? a._creationTime);
}
