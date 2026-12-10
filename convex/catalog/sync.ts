import { v } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import { internalMutation } from "../_generated/server";
import { emitEvent } from "../lib/events";
import { submitAutomatic } from "../createve/requests";
import { GENESIS, cleanRow, excluded, hashInput, institutionKey, sha256 } from "./lib";

// The BA team's Google Sheet ("Catalogue Feed - BA Team Sheet", Core Sheet) pushes the catalog here
// through convex/http.ts. Every insert, edit or removal is written to the hash-chained change log.
// A bank that appears for the first time raises a CreateVE graphic request (Branding approves it).

async function logChange(
  ctx: MutationCtx,
  c: { op: "INSERT" | "UPDATE" | "DELETE"; productId: string; changedFields: string[]; oldRow: unknown; newRow: unknown },
) {
  const last = await ctx.db.query("catalogChanges").withIndex("by_seq").order("desc").first();
  const entry = { seq: (last?.seq ?? 0) + 1, at: Date.now(), prevHash: last?.rowHash ?? GENESIS, ...c, oldRow: c.oldRow ?? null, newRow: c.newRow ?? null };
  await ctx.db.insert("catalogChanges", { ...entry, rowHash: await sha256(hashInput(entry)) });
}

async function knownBanks(ctx: MutationCtx) {
  const set = new Set<string>();
  for await (const p of ctx.db.query("catalogProducts")) if (!excluded(p.row)) set.add(institutionKey(p.row.institutionName));
  return set;
}

const vProduct = v.object({ id: v.string(), sourceRow: v.optional(v.number()), row: v.any() });

/** Insert or update up to 500 products. Unchanged rows (or row moves alone) are not logged. */
export const upsert = internalMutation({
  args: { products: v.array(vProduct) },
  handler: async (ctx, { products }) => {
    if (products.length > 500) throw new Error("Send at most 500 products per call.");
    const banks = await knownBanks(ctx);
    // Before the first full push has finished, every bank would look new: no requests then.
    const seeded = await ctx.db.query("catalogMeta").withIndex("by_key", (q) => q.eq("key", "main")).first();
    let added = 0;
    let updated = 0;
    const newBanks = new Map<string, string>();
    for (const p of products) {
      const row = cleanRow(p.row ?? {});
      const sourceRow = Number.isFinite(p.sourceRow) ? p.sourceRow! : 0;
      const cur = await ctx.db
        .query("catalogProducts")
        .withIndex("by_productId", (q) => q.eq("productId", p.id))
        .first();
      if (!cur) {
        await ctx.db.insert("catalogProducts", { productId: p.id, sourceRow, row });
        await logChange(ctx, { op: "INSERT", productId: p.id, changedFields: [], oldRow: null, newRow: row });
        added++;
        const key = institutionKey(row.institutionName);
        if (seeded && key && !excluded(row) && !banks.has(key)) newBanks.set(key, String(row.institutionName));
        continue;
      }
      const fields = [...new Set([...Object.keys(cur.row ?? {}), ...Object.keys(row)])]
        .filter((k) => String(cur.row?.[k] ?? "") !== String(row[k] ?? ""))
        .sort();
      if (fields.length) {
        await logChange(ctx, { op: "UPDATE", productId: p.id, changedFields: fields, oldRow: cur.row, newRow: row });
        updated++;
      }
      if (fields.length || cur.sourceRow !== sourceRow) await ctx.db.patch(cur._id, { row, sourceRow });
    }
    for (const name of newBanks.values()) {
      const eventId = await emitEvent(ctx, {
        sourceApp: "catalog",
        type: "catalog.new_bank",
        subjectType: "catalogBank",
        subjectId: institutionKey(name),
        summary: `New bank in the catalog: ${name}`,
        link: "/catalog",
        team: "banking_alliance",
      });
      await submitAutomatic(ctx, {
        source: "catalog_new_bank",
        title: `New bank on the catalog: ${name}`,
        type: "poster",
        brief: `${name} is now in the NoBroker Loans catalog. Announce it to partners and VHs.`,
        purpose: "Catalog: new bank",
        audience: "all_vhs",
        fromEventId: eventId,
      });
    }
    return { added, updated, newBanks: [...newBanks.values()] };
  },
});

/** After a full push: removes products the sheet no longer has (each removal is logged). */
export const finish = internalMutation({
  args: { keepIds: v.array(v.string()), metadata: v.optional(v.any()) },
  handler: async (ctx, { keepIds, metadata }) => {
    if (!keepIds.length) throw new Error("keepIds is empty; refusing to remove the whole catalog.");
    const keep = new Set(keepIds);
    let removed = 0;
    for await (const p of ctx.db.query("catalogProducts")) {
      if (keep.has(p.productId)) continue;
      await logChange(ctx, { op: "DELETE", productId: p.productId, changedFields: [], oldRow: p.row, newRow: null });
      await ctx.db.delete(p._id);
      removed++;
    }
    // Marks the catalog as seeded too (new banks raise requests only after the first full push).
    const cur = await ctx.db.query("catalogMeta").withIndex("by_key", (q) => q.eq("key", "main")).first();
    const m = { ...(cur?.metadata ?? {}), ...(metadata ?? {}), syncedAt: new Date().toISOString() };
    if (cur) await ctx.db.patch(cur._id, { metadata: m });
    else await ctx.db.insert("catalogMeta", { key: "main", metadata: m });
    return { removed };
  },
});

const CLASS_RULES: [RegExp, "Public" | "Private" | "NBFC"][] = [
  [/nbfc|hfc|housing\s*finance|non[-\s]*banking/i, "NBFC"],
  [/public|psu|psb|government|nationali[sz]ed/i, "Public"],
  [/private|small\s*finance|sfb|foreign/i, "Private"],
];

/** The Bank Category tab, whole. Unknown text or one name with two categories stops the category sync. */
export const classes = internalMutation({
  args: { rows: v.array(v.object({ name: v.string(), category: v.string() })) },
  handler: async (ctx, { rows }) => {
    const next = new Map<string, { name: string; label: string; cls: "Public" | "Private" | "NBFC" }>();
    for (const r of rows) {
      const key = institutionKey(r.name);
      if (!key) continue;
      const cls = CLASS_RULES.find(([re]) => re.test(r.category))?.[1];
      if (!cls) throw new Error(`Unknown category "${r.category}" for ${r.name}`);
      const prev = next.get(key);
      if (prev && prev.cls !== cls) throw new Error(`${r.name} has two categories`);
      next.set(key, { name: r.name.trim(), label: r.category.trim(), cls });
    }
    for await (const c of ctx.db.query("catalogClasses")) if (!next.has(c.institutionKey)) await ctx.db.delete(c._id);
    for (const [key, c] of next) {
      const cur = await ctx.db.query("catalogClasses").withIndex("by_key", (q) => q.eq("institutionKey", key)).first();
      const doc = { institutionKey: key, institutionName: c.name, categoryLabel: c.label, institutionClass: c.cls };
      if (cur) await ctx.db.patch(cur._id, doc);
      else await ctx.db.insert("catalogClasses", doc);
    }
    return { classes: next.size };
  },
});
