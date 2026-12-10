import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { emitEvent, notify } from "./lib/events";
import { MILESTONE_STAGES, STAGE_LABEL, TEMPLATE_FOR_STAGE, canApprovePayouts, canSeeAll } from "./lib/nb360";
import { requireNb360 } from "./lib/nb360Access";
import { queueEmail } from "./lib/outbox";
import { normalizeEmail } from "./lib/roles";
import { union } from "./schema";

// NB 360 referral milestones (P0): 100 leads, onboarded, first business and paid-out stages for each
// partner a VH referred. Referrals sends them in (convex/http.ts, or directly once the Referrals
// module lives in the hub). Paid-out stages wait for the super admin before the VH is emailed.

export const ingestArgs = {
  vhKey: v.optional(v.string()),
  vhEmail: v.optional(v.string()),
  partnerRef: v.string(),
  partnerName: v.string(),
  stage: union(MILESTONE_STAGES),
  payoutStage: v.optional(v.string()),
  amount: v.optional(v.number()),
  reachedAt: v.optional(v.number()),
};

/** Idempotent: the same partner + stage + payoutStage is stored once. */
export const ingest = internalMutation({
  args: ingestArgs,
  handler: async (ctx, a) => recordMilestone(ctx, a),
});

export async function recordMilestone(
  ctx: MutationCtx,
  a: {
    vhKey?: string;
    vhEmail?: string;
    partnerRef: string;
    partnerName: string;
    stage: Doc<"referralMilestones">["stage"];
    payoutStage?: string;
    amount?: number;
    reachedAt?: number;
  },
) {
  const vh = await findVh(ctx, a.vhKey, a.vhEmail);
  if (!vh) {
    return { ok: false as const, error: "unknown_vh", detail: "No active VH in people matches vhKey or vhEmail." };
  }
  const existing = (
    await ctx.db
      .query("referralMilestones")
      .withIndex("by_partnerRef", (q) => q.eq("partnerRef", a.partnerRef))
      .collect()
  ).find((m) => m.stage === a.stage && (m.payoutStage ?? "") === (a.payoutStage ?? ""));
  if (existing) return { ok: true as const, id: existing._id, duplicate: true };

  const reachedAt = a.reachedAt ?? Date.now();
  const id = await ctx.db.insert("referralMilestones", {
    vhId: vh._id,
    partnerRef: a.partnerRef,
    partnerName: a.partnerName,
    stage: a.stage,
    payoutStage: a.payoutStage,
    amount: a.amount,
    reachedAt,
  });

  const label = STAGE_LABEL[a.stage] + (a.payoutStage ? ` (${a.payoutStage})` : "");
  const eventId = await emitEvent(ctx, {
    sourceApp: "referrals",
    type: "referral.milestone",
    priority: "P0",
    subjectType: "referralMilestone",
    subjectId: id,
    summary: `${a.partnerName} reached ${label} (VH ${vh.name})`,
    link: "/nb360/milestones",
    visibleTo: [vh._id],
    payload: { stage: a.stage, payoutStage: a.payoutStage, amount: a.amount, vhId: vh._id },
  });

  if (a.stage === "paid_out") {
    const approvalId = await ctx.db.insert("approvals", {
      subjectType: "referralPayout",
      subjectId: id,
      gate: "super_admin",
      status: "pending",
      summary: `${a.partnerName} · ${a.payoutStage ?? ""}`,
    });
    await ctx.db.patch(id, { approvalId });
    const admins = (await ctx.db.query("people").collect()).filter((p) => p.active && p.superAdmin);
    await notify(
      ctx,
      admins.map((p) => p._id),
      { sourceApp: "nb360", title: `Payout to approve: ${a.partnerName}`, body: `${a.payoutStage ?? ""} · VH ${vh.name}`, link: "/nb360/payouts", eventId },
    );
  } else {
    await emailVh(ctx, id, eventId);
    await notify(ctx, [vh._id], { sourceApp: "nb360", title: `${a.partnerName} reached ${label}`, link: "/nb360/milestones", eventId });
  }
  return { ok: true as const, id, duplicate: false };
}

async function findVh(ctx: MutationCtx, vhKey?: string, vhEmail?: string) {
  let vh: Doc<"people"> | null = null;
  if (vhKey) {
    vh = await ctx.db
      .query("people")
      .withIndex("by_referralsVhKey", (q) => q.eq("referralsVhKey", vhKey))
      .first();
  }
  if (!vh && vhEmail) {
    vh = await ctx.db
      .query("people")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(vhEmail)))
      .unique();
  }
  return vh && vh.active && vh.role === "vh" ? vh : null;
}

async function emailVh(ctx: MutationCtx, milestoneId: Id<"referralMilestones">, eventId?: Id<"events">) {
  const m = (await ctx.db.get(milestoneId))!;
  const vh = (await ctx.db.get(m.vhId))!;
  const sendId = await queueEmail(ctx, {
    templateKey: TEMPLATE_FOR_STAGE[m.stage],
    to: [vh.email],
    eventId,
    fields: {
      vhName: vh.name,
      partnerName: m.partnerName,
      stage: STAGE_LABEL[m.stage],
      payoutStage: m.payoutStage ?? "",
      amount: m.amount != null ? `₹${m.amount.toLocaleString("en-IN")}` : "",
      date: new Date(m.reachedAt).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }),
    },
  });
  await ctx.db.patch(milestoneId, { emailSendId: sendId });
}

// ---------- Reads ----------

async function withState(ctx: QueryCtx, m: Doc<"referralMilestones">) {
  const [approval, send] = await Promise.all([
    m.approvalId ? ctx.db.get(m.approvalId) : null,
    m.emailSendId ? ctx.db.get(m.emailSendId) : null,
  ]);
  return {
    ...m,
    approvalStatus: approval?.status ?? null,
    emailStatus: send?.status ?? null,
    emailError: send?.error ?? null,
  };
}

/** VHs see their own partners; the internal team can pass vhId or see everyone. */
export const list = query({
  args: { vhId: v.optional(v.id("people")) },
  handler: async (ctx, { vhId }) => {
    const me = await requireNb360(ctx);
    let rows: Doc<"referralMilestones">[];
    if (!canSeeAll(me)) {
      rows = await ctx.db.query("referralMilestones").withIndex("by_vh_stage", (q) => q.eq("vhId", me._id)).collect();
    } else if (vhId) {
      rows = await ctx.db.query("referralMilestones").withIndex("by_vh_stage", (q) => q.eq("vhId", vhId)).collect();
    } else {
      rows = await ctx.db.query("referralMilestones").withIndex("by_reachedAt").order("desc").take(500);
    }
    const vhNames = new Map<string, string>();
    for (const r of rows) {
      if (!vhNames.has(r.vhId)) vhNames.set(r.vhId, (await ctx.db.get(r.vhId))?.name ?? "?");
    }
    const out = await Promise.all(rows.map((r) => withState(ctx, r)));
    return out.map((r) => ({ ...r, vhName: vhNames.get(r.vhId)! })).sort((a, b) => b.reachedAt - a.reachedAt);
  },
});

export const pendingPayouts = query({
  args: {},
  handler: async (ctx) => {
    await requireNb360(ctx, canApprovePayouts, "the super admin");
    const approvals = await ctx.db
      .query("approvals")
      .withIndex("by_gate_status", (q) => q.eq("gate", "super_admin").eq("status", "pending"))
      .collect();
    const out = [];
    for (const a of approvals) {
      const id = ctx.db.normalizeId("referralMilestones", a.subjectId);
      const m = id && (await ctx.db.get(id));
      if (!m) continue;
      const vh = await ctx.db.get(m.vhId);
      out.push({ approvalId: a._id, milestone: m, vhName: vh?.name ?? "?", vhEmail: vh?.email ?? "" });
    }
    return out.sort((a, b) => a.milestone.reachedAt - b.milestone.reachedAt);
  },
});

export const decidePayout = mutation({
  args: { approvalId: v.id("approvals"), approve: v.boolean(), note: v.optional(v.string()) },
  handler: async (ctx, { approvalId, approve, note }) => {
    const me = await requireNb360(ctx, canApprovePayouts, "the super admin");
    const a = await ctx.db.get(approvalId);
    if (!a || a.subjectType !== "referralPayout") throw new ConvexError("Approval not found.");
    if (a.status !== "pending") throw new ConvexError("This payout was already decided.");
    if (!approve && !note?.trim()) throw new ConvexError("Add the reason for not approving (kept on record, not emailed).");
    await ctx.db.patch(approvalId, {
      status: approve ? "approved" : "rejected",
      decidedBy: me._id,
      decidedAt: Date.now(),
      note: note?.trim() || undefined,
    });
    const id = ctx.db.normalizeId("referralMilestones", a.subjectId)!;
    const m = (await ctx.db.get(id))!;
    const eventId = await emitEvent(ctx, {
      sourceApp: "nb360",
      type: approve ? "referral.payout_approved" : "referral.payout_rejected",
      priority: "P0",
      subjectType: "referralMilestone",
      subjectId: id,
      summary: `Payout ${m.payoutStage ?? ""} for ${m.partnerName} ${approve ? "approved" : "not approved"} by ${me.name}`,
      link: "/nb360/milestones",
      visibleTo: [m.vhId],
      payload: { note, vhId: m.vhId },
    });
    if (approve) {
      await emailVh(ctx, id, eventId);
      await notify(ctx, [m.vhId], {
        sourceApp: "nb360",
        title: `Payout approved: ${m.partnerName} · ${m.payoutStage ?? ""}`,
        link: "/nb360/milestones",
        eventId,
      });
    }
  },
});
