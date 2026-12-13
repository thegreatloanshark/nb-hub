import { ConvexError, v } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import { query } from "../_generated/server";
import { requireApp } from "../lib/access";
import { excluded, institutionKey, rawChange, verifyChain } from "./lib";

// What the catalog pages read (through the /catalog-app/api/* routes of the hub, which pass the
// signed-in person's token). Needs NB Catalog in the hub; the full change log needs catalogChangeLog.

const MAX_ROWS = 20000;
const PDF_MAX = 5000;

async function viewer(ctx: QueryCtx) {
  const person = await requireApp(ctx, "catalog");
  return { person, canViewChanges: Boolean(person.catalogChangeLog || person.admin) };
}
async function requireChangeLog(ctx: QueryCtx) {
  const v = await viewer(ctx);
  if (!v.canViewChanges) throw new ConvexError("This account cannot open the change log.");
  return v;
}

export const access = query({
  args: {},
  handler: async (ctx) => {
    const v = await viewer(ctx);
    return { ok: true, email: v.person.email, name: v.person.name, canViewChanges: v.canViewChanges };
  },
});

/** The NoBroker catalog, without "Not to include in catalog" rows, with each bank's category. */
export const products = query({
  args: {},
  handler: async (ctx) => {
    await viewer(ctx);
    const classes = new Map((await ctx.db.query("catalogClasses").collect()).map((c) => [c.institutionKey, c.institutionClass]));
    const rows = await ctx.db.query("catalogProducts").withIndex("by_sourceRow").collect();
    const meta = (await ctx.db.query("catalogMeta").withIndex("by_key", (q) => q.eq("key", "main")).first())?.metadata ?? {};
    const records = rows
      .filter((p) => !excluded(p.row))
      .map((p) => {
        const cls = classes.get(institutionKey(p.row.institutionName));
        return { id: p.productId, sourceRow: p.sourceRow, ...p.row, ...(cls ? { institutionClass: cls } : {}) };
      });
    return { schemaVersion: meta.schemaVersion ?? "", syncedAt: meta.syncedAt ?? "", source: meta.source ?? {}, records };
  },
});

async function trackingSince(ctx: QueryCtx) {
  const first = await ctx.db.query("catalogChanges").withIndex("by_seq").first();
  return first ? new Date(first.at).toISOString() : null;
}

/** Raw log entries after `sinceMs`, oldest first (summary of changes since the last download). */
export const changesSince = query({
  args: { sinceMs: v.number() },
  handler: async (ctx, { sinceMs }) => {
    await viewer(ctx);
    const rows = await ctx.db
      .query("catalogChanges")
      .withIndex("by_at", (q) => q.gt("at", sinceMs))
      .take(MAX_ROWS);
    return { trackingSince: await trackingSince(ctx), truncated: rows.length >= MAX_ROWS, rows: rows.map(rawChange) };
  },
});

/** Newest first, `limit` entries, optionally only after sinceMs and before seq `before`. */
export const changesPage = query({
  args: { sinceMs: v.optional(v.number()), before: v.optional(v.number()), limit: v.number() },
  handler: async (ctx, { sinceMs, before, limit }) => {
    await requireChangeLog(ctx);
    const rows = [];
    for await (const c of ctx.db
      .query("catalogChanges")
      .withIndex("by_seq", (q) => (before ? q.lt("seq", before) : q))
      .order("desc")) {
      if (sinceMs !== undefined && c.at <= sinceMs) break;
      rows.push(rawChange(c));
      if (rows.length >= Math.min(limit, PDF_MAX)) break;
    }
    return { trackingSince: await trackingSince(ctx), rows };
  },
});

/** Entries from..to (inclusive), newest first, for rebuilding a report. */
export const changesRange = query({
  args: { from: v.number(), to: v.number() },
  handler: async (ctx, { from, to }) => {
    await requireChangeLog(ctx);
    const rows = await ctx.db
      .query("catalogChanges")
      .withIndex("by_seq", (q) => q.gte("seq", from).lte("seq", to))
      .order("desc")
      .take(PDF_MAX + 1);
    return rows.map(rawChange);
  },
});

export const chain = query({
  args: {},
  handler: async (ctx) => {
    await requireChangeLog(ctx);
    return await verifyChain(ctx);
  },
});

