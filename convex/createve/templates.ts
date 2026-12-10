// Saved layouts ("Arrange blocks") for the Create Engine. Anyone on the Brand team can save one; it is
// private to its maker until the Brand lead approves it, then everyone can use it. The Brand lead's own
// templates are approved on save. Colours, type, the logo artwork and the footer stay locked.
import { ConvexError, v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { requireStaff, staffWithRole } from "./lib/access";
import { seesApprovals } from "./lib/workflow";
import { staffMutation, staffQuery } from "./lib/functions";
import { canCreate, canUseTemplate, isLead } from "./lib/graphics";
import { checkLayout } from "./lib/layout";
import { cvNotify } from "./lib/notify";

async function requireTeam(ctx: QueryCtx | MutationCtx) {
  const viewer = await requireStaff(ctx);
  if (!canCreate(viewer.role)) throw new ConvexError("Templates are for the Brand team.");
  return viewer;
}

/** Templates this person can use (approved, plus their own private ones) and, for editing, their own. */
export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireTeam(ctx);
    const approved = await ctx.db.query("layoutTemplates").withIndex("by_status", (q) => q.eq("status", "approved")).collect();
    const mine = await ctx.db.query("layoutTemplates").withIndex("by_maker", (q) => q.eq("makerId", viewer._id)).collect();
    const byId = new Map([...approved, ...mine].map((t) => [t._id, t]));
    const names = new Map<Id<"people">, string>();
    const out = [];
    for (const t of byId.values()) {
      if (t.archived) continue;
      if (!names.has(t.makerId)) names.set(t.makerId, (await ctx.db.get(t.makerId))?.name ?? "Unknown");
      out.push({
        _id: t._id,
        name: t.name,
        format: t.format,
        layout: t.layout,
        status: t.status,
        note: t.note ?? null,
        maker: names.get(t.makerId)!,
        mine: t.makerId === viewer._id,
        usable: canUseTemplate(t, viewer._id),
      });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return { templates: out, isLead: isLead(viewer.role) };
  },
});

/** Templates waiting for the Brand lead. */
export const pending = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireStaff(ctx);
    if (!seesApprovals(viewer.role)) return [];
    const list = await ctx.db.query("layoutTemplates").withIndex("by_status", (q) => q.eq("status", "pending")).take(100);
    const out = [];
    for (const t of list.filter((x) => !x.archived)) {
      out.push({ _id: t._id, name: t.name, format: t.format, layout: t.layout, maker: (await ctx.db.get(t.makerId))?.name ?? "Unknown", _creationTime: t._creationTime });
    }
    return out;
  },
});

/** Saves a new template, or changes one of the maker's own (a change goes back to the Brand lead). */
export const save = staffMutation({
  args: { id: v.optional(v.id("layoutTemplates")), name: v.string(), layout: v.any() },
  handler: async (ctx, { id, name, layout }) => {
    const viewer = await requireTeam(ctx);
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean.length < 2) throw new ConvexError("Name the template.");
    if (clean.length > 60) throw new ConvexError("Keep the name under 60 characters.");
    const checked = checkLayout(layout);
    if (!checked.ok) throw new ConvexError(checked.errors.join(" "));
    const status = isLead(viewer.role) ? "approved" : "pending";
    const doc = {
      name: clean,
      format: checked.layout.format,
      layout: checked.layout,
      status,
      decidedBy: status === "approved" ? viewer._id : undefined,
      note: undefined,
    } as const;
    let templateId = id;
    if (id) {
      const t = await ctx.db.get(id);
      if (!t || t.archived) throw new ConvexError("Template not found.");
      if (t.makerId !== viewer._id && !isLead(viewer.role)) throw new ConvexError("Only its maker or the Brand lead can change it.");
      await ctx.db.patch(id, doc);
    } else {
      templateId = await ctx.db.insert("layoutTemplates", { ...doc, makerId: viewer._id });
    }
    if (status === "pending") {
      const leads = await staffWithRole(ctx, "branding_lead");
      for (const lead of leads) {
        await cvNotify(ctx, { personId: lead._id, link: "/approvals", title: `Template to approve: ${clean}` });
      }
    }
    return { id: templateId!, status };
  },
});

/** The Brand lead's decision on a template. */
export const decide = staffMutation({
  args: { id: v.id("layoutTemplates"), decision: v.union(v.literal("approved"), v.literal("rejected")), note: v.optional(v.string()) },
  handler: async (ctx, { id, decision, note }) => {
    const viewer = await requireTeam(ctx);
    if (!isLead(viewer.role)) throw new ConvexError("Only the Brand lead approves templates.");
    const t = await ctx.db.get(id);
    if (!t || t.archived) throw new ConvexError("Template not found.");
    if (t.status !== "pending") throw new ConvexError("This template isn't waiting for approval.");
    const text = note?.trim().slice(0, 500) || undefined;
    if (decision === "rejected" && !text) throw new ConvexError("Give a reason.");
    await ctx.db.patch(id, { status: decision, decidedBy: viewer._id, note: text });
    await cvNotify(ctx, {
      personId: t.makerId,
      link: "/create/templates",
      title: decision === "approved" ? `Template approved: ${t.name}` : `Template not approved: ${t.name}`,
    });
  },
});

/** Removes a template from the lists. Graphics made with it keep their layout. */
export const archive = staffMutation({
  args: { id: v.id("layoutTemplates") },
  handler: async (ctx, { id }) => {
    const viewer = await requireTeam(ctx);
    const t = await ctx.db.get(id);
    if (!t) throw new ConvexError("Template not found.");
    if (t.makerId !== viewer._id && !isLead(viewer.role)) throw new ConvexError("Only its maker or the Brand lead can remove it.");
    await ctx.db.patch(id, { archived: true });
  },
});
