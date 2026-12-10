import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { canOpen, getPerson } from "./access";

/** The signed-in person with NB 360, or null. */
export async function nb360Person(ctx: QueryCtx | MutationCtx): Promise<Doc<"people"> | null> {
  const p = await getPerson(ctx);
  return p && canOpen(p, "nb360") ? p : null;
}

export async function requireNb360(
  ctx: QueryCtx | MutationCtx,
  check?: (p: Doc<"people">) => boolean,
  what?: string,
): Promise<Doc<"people">> {
  const p = await nb360Person(ctx);
  if (!p) throw new ConvexError("You don't have access to NB 360.");
  if (check && !check(p)) throw new ConvexError(`Only ${what} can do this.`);
  return p;
}
