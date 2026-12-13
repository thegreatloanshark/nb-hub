import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { MILESTONE_STAGES, canApprovePayouts, canApproveTemplates, canEditTemplates, canSeeAll, seesEmails, type MilestoneStage } from "./lib/nb360";
import { nb360Person, requireNb360 } from "./lib/nb360Access";

/** What the signed-in person may do in NB 360 (null: no NB 360). */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const p = await nb360Person(ctx);
    if (!p) return null;
    return {
      person: { _id: p._id, name: p.name, role: p.role, vertical: p.vertical },
      can: {
        seeAll: canSeeAll(p),
        editTemplates: canEditTemplates(p),
        approveTemplates: canApproveTemplates(p),
        approvePayouts: canApprovePayouts(p),
        seeEmails: seesEmails(p),
      },
    };
  },
});

/** VH list for the internal team's filters. */
export const vhs = query({
  args: {},
  handler: async (ctx) => {
    await requireNb360(ctx, canSeeAll, "the internal team");
    const rows = await ctx.db.query("people").withIndex("by_role", (q) => q.eq("role", "vh")).collect();
    return rows
      .filter((p) => p.active)
      .map((p) => ({ _id: p._id, name: p.name, vertical: p.vertical }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

type Tally = Record<MilestoneStage, number> & { partners: number; paidAmount: number; pendingPayouts: number };

function tally(rows: Doc<"referralMilestones">[], approvals: Map<string, string>): Tally {
  const t = { leads_100: 0, onboarded: 0, business: 0, paid_out: 0, partners: 0, paidAmount: 0, pendingPayouts: 0 };
  const partners = new Set<string>();
  for (const r of rows) {
    partners.add(r.partnerRef);
    if (r.stage !== "paid_out") t[r.stage]++;
    else {
      const s = r.approvalId ? approvals.get(r.approvalId) : undefined;
      if (s === "approved") {
        t.paid_out++;
        t.paidAmount += r.amount ?? 0;
      } else if (s === "pending") t.pendingPayouts++;
    }
  }
  t.partners = partners.size;
  return t;
}

/**
 * VH360: one view of a VH's referral partners and payouts. A VH sees their own; the internal team
 * sees every VH side by side (or one VH with vhId).
 */
export const vh360 = query({
  args: { vhId: v.optional(v.id("people")) },
  handler: async (ctx, { vhId }) => {
    const me = await requireNb360(ctx);
    const all = canSeeAll(me);
    const approvalStatus = new Map<string, string>();
    const loadApprovals = async (rows: Doc<"referralMilestones">[]) => {
      for (const r of rows) {
        if (r.approvalId && !approvalStatus.has(r.approvalId)) {
          approvalStatus.set(r.approvalId, (await ctx.db.get(r.approvalId))?.status ?? "pending");
        }
      }
    };
    const forVh = async (id: Doc<"people">["_id"]) => {
      const rows = await ctx.db.query("referralMilestones").withIndex("by_vh_stage", (q) => q.eq("vhId", id)).collect();
      await loadApprovals(rows);
      return { rows, tally: tally(rows, approvalStatus) };
    };

    if (!all || vhId) {
      const id = all && vhId ? vhId : me._id;
      const person = await ctx.db.get(id);
      const { rows, tally: t } = await forVh(id);
      const recent = [...rows].sort((a, b) => b.reachedAt - a.reachedAt).slice(0, 8);
      return { mode: "one" as const, vh: { _id: id, name: person?.name ?? "?", vertical: person?.vertical }, tally: t, recent, stages: MILESTONE_STAGES };
    }

    const vhPeople = (await ctx.db.query("people").withIndex("by_role", (q) => q.eq("role", "vh")).collect()).filter((p) => p.active);
    const rows = [];
    for (const p of vhPeople) {
      const { tally: t } = await forVh(p._id);
      rows.push({ _id: p._id, name: p.name, vertical: p.vertical, tally: t });
    }
    rows.sort((a, b) => b.tally.partners - a.tally.partners || a.name.localeCompare(b.name));
    const total = rows.reduce(
      (acc, r) => {
        for (const k of Object.keys(acc) as (keyof Tally)[]) acc[k] += r.tally[k];
        return acc;
      },
      { leads_100: 0, onboarded: 0, business: 0, paid_out: 0, partners: 0, paidAmount: 0, pendingPayouts: 0 } as Tally,
    );
    return { mode: "all" as const, rows, total, stages: MILESTONE_STAGES };
  },
});
