import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { Team } from "./roles";

export type SourceApp = "hub" | "wallkit" | "nb360" | "createve" | "socials" | "catalog" | "referrals" | "live";

/** Writes one cross-app event (NB 360's feed reads these). */
export async function emitEvent(
  ctx: MutationCtx,
  e: {
    sourceApp: SourceApp;
    type: string;
    summary: string;
    subjectType: string;
    subjectId: string;
    priority?: "P0" | "normal";
    team?: Team;
    link?: string;
    visibleTo?: Id<"people">[];
    payload?: unknown;
  },
): Promise<Id<"events">> {
  return await ctx.db.insert("events", {
    sourceApp: e.sourceApp,
    type: e.type,
    priority: e.priority ?? "normal",
    team: e.team,
    subjectType: e.subjectType,
    subjectId: e.subjectId,
    summary: e.summary,
    link: e.link,
    visibleTo: e.visibleTo,
    payload: e.payload ?? {},
  });
}

/** Puts a notice in each person's hub bell (once per person). */
export async function notify(
  ctx: MutationCtx,
  personIds: Id<"people">[],
  n: { sourceApp: SourceApp; title: string; body?: string; link: string; eventId?: Id<"events"> },
): Promise<void> {
  for (const personId of new Set(personIds)) {
    await ctx.db.insert("notifications", { personId, ...n });
  }
}

/** Active leadership approvers (Suraj, Adityaman). The people list is small, so a scan is fine. */
export async function approverIds(ctx: MutationCtx): Promise<Id<"people">[]> {
  const people = await ctx.db.query("people").collect();
  return people.filter((p) => p.active && p.isApprover).map((p) => p._id);
}
