import { defineTable } from "convex/server";
import { v } from "convex/values";

// NB Catalog in the hub (was Supabase catalog_products, catalog_metadata, catalog_institution_classes and
// catalog_changes). The BA team's Google Sheet pushes products here (convex/http.ts /catalog/sync).

export const catalogTables = {
  catalogProducts: defineTable({
    productId: v.string(),
    sourceRow: v.number(),
    // The columns the site renders (institutionName, code, payoutT1, …), as the sheet sends them.
    row: v.any(),
  })
    .index("by_productId", ["productId"])
    .index("by_sourceRow", ["sourceRow"]),

  catalogMeta: defineTable({ key: v.string(), metadata: v.any() }).index("by_key", ["key"]),

  // Bank Category tab: Public / Private / NBFC per institution.
  catalogClasses: defineTable({
    institutionKey: v.string(),
    institutionName: v.string(),
    categoryLabel: v.string(),
    institutionClass: v.union(v.literal("Public"), v.literal("Private"), v.literal("NBFC")),
  }).index("by_key", ["institutionKey"]),

  // Append-only change log with a SHA-256 hash chain (nothing in the app edits or deletes it).
  catalogChanges: defineTable({
    seq: v.number(),
    at: v.number(),
    op: v.union(v.literal("INSERT"), v.literal("UPDATE"), v.literal("DELETE")),
    productId: v.string(),
    changedFields: v.array(v.string()),
    oldRow: v.union(v.any(), v.null()),
    newRow: v.union(v.any(), v.null()),
    prevHash: v.string(),
    rowHash: v.string(),
  })
    .index("by_seq", ["seq"])
    .index("by_at", ["at"]),
};
