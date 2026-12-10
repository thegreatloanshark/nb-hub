import type { Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { notify } from "../../lib/events";
import { queueTextEmail } from "../../lib/outbox";

/** CreateVE pages live under /createve in the hub (Socials under /socials). */
export function cvPath(link: string): string {
  if (link.startsWith("/createve") || link.startsWith("/socials") || link.startsWith("/nb360")) return link;
  if (link.startsWith("/socials")) return link;
  return `/createve${link === "/" ? "" : link}`;
}

/** A notice in the hub bell, for a request (opens it) or a CreateVE page. */
export async function cvNotify(
  ctx: MutationCtx,
  n: { personId: Id<"people">; title: string; requestId?: Id<"creativeRequests">; link?: string },
): Promise<void> {
  const link = n.requestId ? `/createve/requests/${n.requestId}` : cvPath(n.link ?? "/board");
  await notify(ctx, [n.personId], {
    sourceApp: link.startsWith("/socials") ? "socials" : "createve",
    title: n.title,
    link,
  });
}

/** A CreateVE email notice through the hub's shared outbox (sent by Gmail once it is set up). */
export async function cvEmail(
  ctx: MutationCtx,
  e: { to: string[]; subject: string; body: string; requestId?: Id<"creativeRequests"> },
): Promise<void> {
  await queueTextEmail(ctx, { to: e.to, subject: e.subject, text: e.body, sourceApp: "createve", requestId: e.requestId });
}
