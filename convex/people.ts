import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getPerson, requireAdmin, viewerEmail } from "./lib/access";
import { APP_IDS, isNobrokerEmail, normalizeEmail, parseEmailList } from "./lib/roles";
import { vAppId, vRole } from "./schema";
import { ROLES as CREATEVE_ROLES, type Role as CreateveRole } from "./createve/lib/workflow";

/** Who is signed in, and what the hub should show them. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const email = await viewerEmail(ctx);
    if (!email) return { email: null, person: null, isStaff: false, canClaimAdmin: false };
    const person = await getPerson(ctx);
    const admins = parseEmailList(process.env.HUB_ADMIN_EMAILS);
    return {
      email,
      person,
      isStaff: Boolean(person) || isNobrokerEmail(email),
      // The first admin(s) set up the hub: their email is in HUB_ADMIN_EMAILS (a Convex setting).
      canClaimAdmin: admins.includes(email) && !person?.admin,
    };
  },
});

/** First set-up: someone listed in HUB_ADMIN_EMAILS makes themselves a hub admin. */
export const claimAdmin = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const email = await viewerEmail(ctx);
    if (!email || !parseEmailList(process.env.HUB_ADMIN_EMAILS).includes(email)) {
      throw new ConvexError("This email isn't in HUB_ADMIN_EMAILS.");
    }
    const existing = await ctx.db
      .query("people")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { admin: true, active: true, apps: [...APP_IDS] });
      return existing._id;
    }
    return await ctx.db.insert("people", {
      name: name.trim() || email,
      email,
      role: "branding",
      active: true,
      admin: true,
      isApprover: false,
      apps: [...APP_IDS],
    });
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const people = await ctx.db.query("people").collect();
    return people.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Names and roles for pickers (any signed-in person on the list). */
export const directory = query({
  args: {},
  handler: async (ctx) => {
    if (!(await getPerson(ctx))) return [];
    const people = await ctx.db.query("people").collect();
    return people
      .filter((p) => p.active)
      .map((p) => ({ _id: p._id, name: p.name, role: p.role, vertical: p.vertical }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

const personFields = {
  name: v.string(),
  email: v.string(),
  role: vRole,
  vertical: v.optional(v.string()),
  active: v.boolean(),
  admin: v.boolean(),
  isApprover: v.boolean(),
  superAdmin: v.boolean(),
  apps: v.array(vAppId),
  createveRole: v.optional(v.string()),
  liveRole: v.optional(v.string()),
  asanaUserId: v.optional(v.string()),
  referralsVhKey: v.optional(v.string()),
  catalogChangeLog: v.optional(v.boolean()),
};

/** Adds a person, or updates the one with this email. */
export const save = mutation({
  args: { id: v.optional(v.id("people")), ...personFields },
  handler: async (ctx, { id, ...f }) => {
    const me = await requireAdmin(ctx);
    const email = normalizeEmail(f.email);
    if (!email.includes("@")) throw new ConvexError("Enter a valid email.");
    if (!f.name.trim()) throw new ConvexError("Enter a name.");
    const same = await ctx.db
      .query("people")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (same && same._id !== id) throw new ConvexError("Someone with this email is already on the list.");
    if (id === me._id && (!f.admin || !f.active)) throw new ConvexError("You can't remove your own admin access.");
    const cvRoles: readonly string[] = CREATEVE_ROLES;
    const row = {
      ...f,
      name: f.name.trim(),
      email,
      vertical: f.vertical?.trim() || undefined,
      createveRole: f.createveRole && cvRoles.includes(f.createveRole) ? (f.createveRole as CreateveRole) : undefined,
      liveRole: f.liveRole || undefined,
      asanaUserId: f.asanaUserId?.trim() || undefined,
      referralsVhKey: f.referralsVhKey?.trim() || undefined,
    };
    if (id) {
      await ctx.db.patch(id, row);
      return id;
    }
    return await ctx.db.insert("people", row);
  },
});
