import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { getPerson, requirePerson } from "../lib/access";
import { publicView, requestChangesFor, requesterOwn, reviseBriefFor, submitRequest } from "./requests";
import { vAudience, vStyle, vType } from "./validators";

// Requesters inside the hub (NB 360: Request a creative, My requests). Anyone on the hub's people
// list can raise a request; it waits for the Brand lead. This replaces the HTTP requester API that
// the separate NB 360 used.

async function requester(ctx: Parameters<typeof requirePerson>[0]) {
  const p = await requirePerson(ctx);
  return p;
}

export const raise = mutation({
  args: {
    title: v.string(),
    type: vType,
    style: v.optional(vStyle),
    brief: v.string(),
    purpose: v.string(),
    files: v.array(v.string()),
    audience: vAudience,
  },
  handler: async (ctx, args) => {
    const p = await requester(ctx);
    const { trackingCode } = await submitRequest(
      ctx,
      { ...args, requesterName: p.name, requesterEmail: p.email, requesterVertical: p.vertical },
      p._id,
    );
    return { trackingCode };
  },
});

/** My requests, newest first, as the requester sees them. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const p = await getPerson(ctx);
    if (!p) return [];
    const rows = await ctx.db
      .query("creativeRequests")
      .withIndex("by_requester", (q) => q.eq("requesterEmail", p.email))
      .order("desc")
      .take(200);
    return Promise.all(rows.map((r) => publicView(ctx, r)));
  },
});

/** Requests shared widely (sent to all VHs), newest first. */
export const sharedWithAll = query({
  args: {},
  handler: async (ctx) => {
    const p = await getPerson(ctx);
    if (!p) return [];
    const rows = await ctx.db
      .query("creativeRequests")
      .withIndex("by_stage", (q) => q.eq("stage", "shared"))
      .order("desc")
      .take(30);
    const out = [];
    for (const r of rows) {
      const assets = await ctx.db.query("assets").withIndex("by_request_version", (q) => q.eq("requestId", r._id)).collect();
      const latest = assets.sort((a, b) => b.version - a.version)[0];
      out.push({ _id: r._id, title: r.title, type: r.type, driveLink: latest?.driveLink, at: r._creationTime });
    }
    return out;
  },
});

/** Sends a revised brief when the Brand lead asked for changes. */
export const revise = mutation({
  args: { trackingCode: v.string(), brief: v.string(), files: v.array(v.string()) },
  handler: async (ctx, args) => {
    const p = await requester(ctx);
    if (!(await requesterOwn(ctx, args.trackingCode, p.email))) throw new ConvexError("Request not found.");
    await reviseBriefFor(ctx, { ...args, requesterEmail: p.email });
  },
});

/** Asks for changes on a delivered creative (a new linked request). */
export const askChanges = mutation({
  args: { trackingCode: v.string(), brief: v.string(), files: v.array(v.string()) },
  handler: async (ctx, args) => {
    const p = await requester(ctx);
    if (!(await requesterOwn(ctx, args.trackingCode, p.email))) throw new ConvexError("Request not found.");
    return await requestChangesFor(ctx, { ...args, requesterEmail: p.email });
  },
});
