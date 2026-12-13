import { ConvexError } from "convex/values";
import type { Doc } from "../../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../../_generated/server";
import { getPerson, viewerEmail } from "../../lib/access";
import type { Role } from "./workflow";

// CreateVE inside the hub. People come from the hub's shared people list: anyone with a CreateVE
// role (people.createveRole) and NB CreateVE or NB Socials ticked can use it. Inside CreateVE's code
// `role` means the CreateVE role, so the viewer is handed over with `role` set to it.
type Ctx = QueryCtx | MutationCtx | ActionCtx;

export type Staff = Omit<Doc<"people">, "role" | "away"> & { role: Role; away: boolean; hubRole: Doc<"people">["role"] };

/** A people row as CreateVE sees it (role = CreateVE role), or null without a CreateVE role. */
export function asStaff(p: Doc<"people"> | null): Staff | null {
  if (!p || !p.active || !p.createveRole) return null;
  if (!p.admin && !p.apps.includes("createve") && !p.apps.includes("socials")) return null;
  return { ...p, role: p.createveRole, away: Boolean(p.away), hubRole: p.role };
}

/** The signed-in person's email, from their Clerk session. */
export async function viewerEmailOf(ctx: Ctx): Promise<string | null> {
  return await viewerEmail(ctx);
}

/** The staff member using CreateVE, or null if they have no CreateVE role. */
export async function getViewer(ctx: QueryCtx | MutationCtx): Promise<Staff | null> {
  return asStaff(await getPerson(ctx));
}

export async function requireStaff(ctx: QueryCtx | MutationCtx): Promise<Staff> {
  const person = await getViewer(ctx);
  if (!person) {
    throw new ConvexError("You don't have access to CreateVE. Ask the Brand lead to add you.");
  }
  return person;
}

export async function requireRole(ctx: QueryCtx | MutationCtx, roles: readonly Role[]): Promise<Staff> {
  const person = await requireStaff(ctx);
  if (!roles.includes(person.role)) {
    throw new ConvexError("You don't have permission to do this.");
  }
  return person;
}

/** Active people with this CreateVE role. */
export async function staffWithRole(ctx: QueryCtx | MutationCtx, role: Role): Promise<Staff[]> {
  const rows = await ctx.db
    .query("people")
    .withIndex("by_createveRole", (q) => q.eq("createveRole", role))
    .collect();
  return rows.map(asStaff).filter((p): p is Staff => p !== null);
}

/** Everyone with a CreateVE role. */
export async function allStaff(ctx: QueryCtx | MutationCtx): Promise<Staff[]> {
  const rows = await ctx.db.query("people").collect();
  return rows.map(asStaff).filter((p): p is Staff => p !== null);
}
