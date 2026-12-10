import { v } from "convex/values";
import { query } from "./_generated/server";
import { canSeeAll } from "./lib/nb360";
import { requireNb360 } from "./lib/nb360Access";
import { vSourceApp } from "./schema";

/**
 * The NB 360 feed: every module's events, newest first, optional source filter. Events limited to
 * some people (e.g. one VH's referral milestones) show only to them and to the internal team.
 */
export const feed = query({
  args: { source: v.optional(vSourceApp), limit: v.optional(v.number()) },
  handler: async (ctx, { source, limit }) => {
    const me = await requireNb360(ctx);
    const n = Math.min(limit ?? 100, 300);
    const rows = source
      ? await ctx.db.query("events").withIndex("by_source", (q) => q.eq("sourceApp", source)).order("desc").take(n * 3)
      : await ctx.db.query("events").order("desc").take(n * 3);
    const all = canSeeAll(me);
    return rows
      .filter((e) => all || !e.visibleTo || e.visibleTo.includes(me._id))
      .slice(0, n)
      .map((e) => ({
        _id: e._id,
        _creationTime: e._creationTime,
        sourceApp: e.sourceApp,
        type: e.type,
        priority: e.priority,
        team: e.team,
        summary: e.summary,
        link: e.link,
      }));
  },
});
