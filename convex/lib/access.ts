import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import { isNobrokerEmail, normalizeEmail, type AppId } from "./roles";

// Sign-in is one Clerk app for the whole hub. Convex reads the email from the Clerk token; people
// are matched to the shared `people` table by that email.
type Ctx = QueryCtx | MutationCtx | ActionCtx;
type DbCtx = QueryCtx | MutationCtx;

export async function viewerEmail(ctx: Ctx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.email ? normalizeEmail(identity.email) : null;
}

/** The signed-in person on the people list (active), or null. */
export async function getPerson(ctx: DbCtx): Promise<Doc<"people"> | null> {
  const email = await viewerEmail(ctx);
  if (!email) return null;
  const person = await ctx.db
    .query("people")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();
  return person && person.active ? person : null;
}

/** Can this person open the module? Admins open everything. */
export function canOpen(person: Doc<"people"> | null, app: AppId): boolean {
  if (!person || !person.active) return false;
  return Boolean(person.admin) || person.apps.includes(app);
}

/**
 * Anyone at NoBroker Loans (a signed-in nobroker.in address), on the people list or not.
 * Used for what everyone in the office may see, such as the Bank Wall.
 */
export async function requireNobroker(ctx: DbCtx): Promise<{ email: string; person: Doc<"people"> | null }> {
  const email = await viewerEmail(ctx);
  if (!email) throw new ConvexError("Please sign in.");
  const person = await getPerson(ctx);
  if (!person && !isNobrokerEmail(email)) {
    throw new ConvexError("Sign in with your NoBroker work email.");
  }
  return { email, person };
}

export async function requirePerson(ctx: DbCtx): Promise<Doc<"people">> {
  const person = await getPerson(ctx);
  if (!person) throw new ConvexError("You aren't on the NB Hub people list yet. Ask a hub admin to add you.");
  return person;
}

export async function requireApp(ctx: DbCtx, app: AppId): Promise<Doc<"people">> {
  const person = await requirePerson(ctx);
  if (!canOpen(person, app)) throw new ConvexError("You don't have access to this app. Ask a hub admin.");
  return person;
}

export async function requireAdmin(ctx: DbCtx): Promise<Doc<"people">> {
  const person = await requirePerson(ctx);
  if (!person.admin) throw new ConvexError("Only a hub admin can do this.");
  return person;
}

export async function requireApprover(ctx: DbCtx): Promise<Doc<"people">> {
  const person = await requirePerson(ctx);
  if (!person.isApprover) throw new ConvexError("Only leadership approvers can do this.");
  return person;
}
