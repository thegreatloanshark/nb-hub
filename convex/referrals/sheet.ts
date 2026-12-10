import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, internalQuery } from "../_generated/server";
import { applyStageUpdate } from "./lib";
import { importAll, type DirectoryRow } from "./directory";

// The Google Sheet control plane (was /api/internal/sheet-sync). The Apps Script pulls new and
// changed leads, acknowledges the version it wrote, pushes stage edits back and can push the
// whole VH directory. Called only from convex/http.ts after the shared secret is checked.

const MAX = 100;

/** The flat row the sheet writes (same columns as the old Supabase row). */
export function sheetRow(l: Doc<"referralLeads">) {
  return {
    id: l._id,
    created_at: new Date(l._creationTime).toISOString(),
    updated_at: new Date(l.updatedAt).toISOString(),
    dsa_code: l.dsaCode,
    referrer_dsa_code: l.answers.referrerDsaCode,
    vh_name: l.vhName,
    utm_source: l.utm.source,
    utm_medium: l.utm.medium,
    utm_campaign: l.utm.campaign,
    utm_content: l.utm.content,
    form_answers: { ...l.answers, consent: true },
    stage_flags: l.stageFlags,
    duplicate_label: l.duplicateLabel,
    original_lead_id: l.originalLeadId ?? null,
    referral_payout_generated: l.payout,
    referral_payout_generated_at: l.payoutAt ? new Date(l.payoutAt).toISOString() : null,
    first_file_amount: l.firstFileAmount ?? null,
    sheet_extra: { ...l.sheetExtra, ...(l.firstFileStatus ? { first_file_status: l.firstFileStatus } : {}) },
    flyer_id: l.flyerId ?? null,
  };
}

export const pull = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("referralLeads")
      .withIndex("by_needsSync", (q) => q.eq("needsSync", true))
      .take(MAX);
    return rows.map((l) => ({ lead: sheetRow(l), version: l.syncVersion }));
  },
});

export const snapshot = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("referralLeads").order("asc").paginate({ cursor, numItems: 200 });
    return { rows: page.page.map(sheetRow), next: page.isDone ? null : page.continueCursor };
  },
});

/** Only the version actually written is acknowledged, so newer changes are never lost. */
export const ack = internalMutation({
  args: { leadId: v.string(), version: v.number() },
  handler: async (ctx, { leadId, version }) => {
    const id = ctx.db.normalizeId("referralLeads", leadId);
    if (!id) throw new ConvexError("Invalid lead ID");
    const lead = await ctx.db.get(id);
    if (!lead) throw new ConvexError("Lead not found");
    if (lead.syncVersion === version) await ctx.db.patch(id, { syncedVersion: version, needsSync: false });
    return { ok: true };
  },
});

export const update = internalMutation({
  args: {
    leadId: v.string(),
    leadStatus: v.optional(v.string()),
    firstFileStatus: v.optional(v.string()),
    firstFileAmount: v.optional(v.any()),
    payout: v.optional(v.string()),
    stageFlags: v.optional(v.record(v.string(), v.boolean())),
    sheetExtra: v.optional(v.record(v.string(), v.union(v.string(), v.number(), v.boolean()))),
  },
  handler: async (ctx, { leadId, ...u }) => {
    const id = ctx.db.normalizeId("referralLeads", leadId);
    if (!id) throw new ConvexError("Invalid lead ID");
    return await applyStageUpdate(ctx, id, { ...u, fromSheet: true });
  },
});

const SHEET_ROLE: Record<string, DirectoryRow["role"]> = { VH: "vh", "Super Admin": "super_admin", Team: "team", "": null };

export const directory = internalMutation({
  args: { rows: v.array(v.any()) },
  handler: async (ctx, { rows }) => {
    const mapped: DirectoryRow[] = rows.map((r: Record<string, unknown>) => {
      const role = String(r.role ?? "").trim();
      if (!(role in SHEET_ROLE)) throw new ConvexError("Invalid directory row");
      return {
        name: String(r.name ?? ""),
        email: String(r.email ?? ""),
        mobile: String(r.mobile ?? ""),
        dsaCode: String(r.dsaCode ?? ""),
        role: SHEET_ROLE[role],
        states: r.states as string | string[] | undefined,
        qrSlug: typeof r.qrSlug === "string" && r.qrSlug ? r.qrSlug : undefined,
      };
    });
    return await importAll(ctx, mapped);
  },
});
