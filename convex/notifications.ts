import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getPerson, requirePerson } from "./lib/access";

/** The bell: unread count and the latest 30 notices. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const person = await getPerson(ctx);
    if (!person) return { unread: 0, items: [] };
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_person_unread", (q) => q.eq("personId", person._id).eq("readAt", undefined))
      .collect();
    const items = await ctx.db
      .query("notifications")
      .withIndex("by_person_unread", (q) => q.eq("personId", person._id))
      .order("desc")
      .take(200);
    items.sort((a, b) => b._creationTime - a._creationTime);
    return { unread: unread.length, items: items.slice(0, 30) };
  },
});

export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, { id }) => {
    const person = await requirePerson(ctx);
    const n = await ctx.db.get(id);
    if (n && n.personId === person._id && !n.readAt) await ctx.db.patch(id, { readAt: Date.now() });
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_person_unread", (q) => q.eq("personId", person._id).eq("readAt", undefined))
      .collect();
    const now = Date.now();
    for (const n of unread) await ctx.db.patch(n._id, { readAt: now });
  },
});
