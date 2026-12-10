import { ConvexError, v } from "convex/values";
import { staffMutation, staffQuery } from "./lib/functions";
import { mutation } from "../_generated/server";
import { getPerson } from "../lib/access";
import { allStaff, getViewer, requireRole, requireStaff, staffWithRole, viewerEmailOf } from "./lib/access";
import { REQUEST_TYPES, isNobrokerEmail, normalizeEmail } from "./lib/workflow";
import { canUseSocials } from "./lib/socials";
import { vRole, vType } from "./validators";
import type { AppId } from "../lib/roles";

// CreateVE's team list. In the hub, the team is the shared people list: a CreateVE role
// (people.createveRole) and the NB CreateVE app (plus NB Socials for the Brand team).

/** Who is using CreateVE, and whether it still needs its first Brand lead. */
export const me = staffQuery({
  args: {},
  handler: async (ctx) => {
    const email = await viewerEmailOf(ctx);
    const person = await getViewer(ctx);
    const hubPerson = await getPerson(ctx);
    const noLead = (await staffWithRole(ctx, "branding_lead")).length === 0;
    return {
      email,
      person: person && { _id: person._id, name: person.name, role: person.role, away: person.away },
      // First run: a hub admin becomes the first Brand lead.
      setupNeeded: noLead && Boolean(hubPerson?.admin),
    };
  },
});

/** First run: with no Brand lead yet, a hub admin makes themselves the Brand lead. */
export const setUpFirstLead = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    if ((await staffWithRole(ctx, "branding_lead")).length > 0) throw new ConvexError("CreateVE is already set up.");
    const me = await getPerson(ctx);
    if (!me?.admin) throw new ConvexError("Only a hub admin can set up CreateVE.");
    const apps = new Set<AppId>([...me.apps, "createve", "socials"]);
    await ctx.db.patch(me._id, { createveRole: "branding_lead", apps: [...apps], name: name.trim() || me.name, away: false });
    return me.email;
  },
});

export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const people = await allStaff(ctx);
    return people
      .map((p) => ({ ...p, active: p.active }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Adds a person to the CreateVE team, or updates them. Brand lead only. */
export const upsert = staffMutation({
  args: {
    id: v.optional(v.id("people")),
    name: v.string(),
    email: v.string(),
    role: vRole,
    active: v.boolean(),
    away: v.boolean(),
    asanaUserId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireRole(ctx, ["branding_lead"]);
    const email = normalizeEmail(args.email);
    const name = args.name.trim();
    if (!name) throw new ConvexError("Please enter a name.");
    if (!isNobrokerEmail(email)) throw new ConvexError("Use a nobroker.in email address.");
    const existing = await ctx.db
      .query("people")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing && args.id && existing._id !== args.id) throw new ConvexError("Someone with that email is already on the list.");
    const id = args.id ?? existing?._id;
    if (id === viewer._id && (args.role !== "branding_lead" || !args.active)) {
      throw new ConvexError("You can't remove your own Brand lead access.");
    }
    const asanaUserId = args.asanaUserId?.trim() || undefined;
    if (asanaUserId && !/^\d{5,25}$/.test(asanaUserId)) throw new ConvexError("The Asana user id is the number from the person's Asana profile link.");
    const current = id ? await ctx.db.get(id) : null;
    const apps = new Set<AppId>(current?.apps ?? []);
    if (args.active) {
      apps.add("createve");
      if (canUseSocials(args.role)) apps.add("socials");
      else apps.delete("socials");
    } else {
      apps.delete("createve");
      apps.delete("socials");
    }
    const doc = { name, email, createveRole: args.role, away: args.away, asanaUserId, apps: [...apps] };
    if (current) {
      // The hub-wide active flag stays with hub admins; leaving CreateVE only removes the app.
      await ctx.db.patch(current._id, doc);
      return current._id;
    }
    return await ctx.db.insert("people", {
      ...doc,
      role: args.role === "leadership" ? "leadership" : args.role === "internal" ? "staff" : "branding",
      active: true,
      isApprover: false,
    });
  },
});

/** Lets a team member mark themselves away, so their requests go to the backup. */
export const setAway = staffMutation({
  args: { away: v.boolean() },
  handler: async (ctx, { away }) => {
    const viewer = await requireStaff(ctx);
    await ctx.db.patch(viewer._id, { away });
  },
});

export const routingRules = staffQuery({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const rules = await ctx.db.query("routingRules").collect();
    return REQUEST_TYPES.map((type) => {
      const rule = rules.find((r) => r.type === type);
      return { type, assigneeId: rule?.assigneeId ?? null, backupId: rule?.backupId ?? null };
    });
  },
});

export const setRoutingRule = staffMutation({
  args: { type: vType, assigneeId: v.id("people"), backupId: v.optional(v.id("people")) },
  handler: async (ctx, { type, assigneeId, backupId }) => {
    await requireRole(ctx, ["branding_lead"]);
    const assignee = await ctx.db.get(assigneeId);
    if (!assignee) throw new ConvexError("Person not found.");
    if (backupId === assigneeId) throw new ConvexError("The backup must be someone else.");
    const existing = await ctx.db
      .query("routingRules")
      .withIndex("by_type", (q) => q.eq("type", type))
      .first();
    const doc = { type, assigneeId, backupId, email: assignee.email };
    if (existing) await ctx.db.patch(existing._id, doc);
    else await ctx.db.insert("routingRules", doc);
  },
});
