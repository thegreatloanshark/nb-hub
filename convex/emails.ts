import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { approverIds, notify } from "./lib/events";
import { canApproveTemplates, canEditTemplates, canSeeAll, seesEmails } from "./lib/nb360";
import { requireNb360 } from "./lib/nb360Access";
import { placeholders, render, textToHtml } from "./lib/outbox";

// Email templates (Branding writes, leadership approves) and the outbox. Every module's emails go
// through here; NB 360 is where people manage them.

const audience = v.union(v.literal("vh"), v.literal("internal"), v.literal("leadership"));

export const listTemplates = query({
  args: {},
  handler: async (ctx) => {
    await requireNb360(ctx, seesEmails, "Branding and leadership");
    const rows = await ctx.db.query("emailTemplates").collect();
    return Promise.all(
      rows
        .sort((a, b) => a.key.localeCompare(b.key))
        .map(async (t) => {
          const approval = t.approvalId ? await ctx.db.get(t.approvalId) : null;
          const waiting = (
            await ctx.db
              .query("emailSends")
              .withIndex("by_template_status", (q) => q.eq("templateId", t._id).eq("status", "queued"))
              .collect()
          ).length;
          return { ...t, approval, waiting, fields: placeholders(t.subject, t.bodyHtml) };
        }),
    );
  },
});

export const saveTemplate = mutation({
  args: {
    id: v.optional(v.id("emailTemplates")),
    key: v.string(),
    name: v.string(),
    subject: v.string(),
    bodyHtml: v.string(),
    audience,
  },
  handler: async (ctx, a) => {
    await requireNb360(ctx, canEditTemplates, "Branding");
    const key = a.key.trim();
    if (!/^[a-z0-9_]+$/.test(key)) throw new ConvexError("Key must be lower-case letters, digits and _ only.");
    if (!a.name.trim()) throw new ConvexError("Add a name.");
    const clash = await ctx.db.query("emailTemplates").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (clash && clash._id !== a.id) throw new ConvexError(`A template with key ${key} already exists.`);
    const fields = { key, name: a.name.trim(), subject: a.subject, bodyHtml: a.bodyHtml, audience: a.audience };
    if (a.id) {
      // Any edit sends the template back to draft: the new wording needs approving.
      await ctx.db.patch(a.id, { ...fields, status: "draft", approvalId: undefined });
      return a.id;
    }
    return ctx.db.insert("emailTemplates", { ...fields, status: "draft" });
  },
});

export const requestApproval = mutation({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, { id }) => {
    const me = await requireNb360(ctx, canEditTemplates, "Branding");
    const t = await ctx.db.get(id);
    if (!t) throw new ConvexError("Template not found.");
    if (t.status !== "draft") throw new ConvexError("Only drafts can be sent for approval.");
    const current = t.approvalId && (await ctx.db.get(t.approvalId));
    if (current && current.status === "pending") return;
    const approvalId = await ctx.db.insert("approvals", {
      subjectType: "emailTemplate",
      subjectId: id,
      gate: "leadership",
      status: "pending",
      summary: t.name,
      requestedBy: me._id,
    });
    await ctx.db.patch(id, { approvalId });
    await notify(ctx, await approverIds(ctx), {
      sourceApp: "nb360",
      title: `Email template to approve: ${t.name}`,
      body: `From ${me.name}`,
      link: "/nb360/templates",
    });
  },
});

export const decideTemplate = mutation({
  args: {
    id: v.id("emailTemplates"),
    decision: v.union(v.literal("approved"), v.literal("rejected"), v.literal("changes")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { id, decision, note }) => {
    const me = await requireNb360(ctx, canApproveTemplates, "leadership approvers");
    const t = await ctx.db.get(id);
    const a = t?.approvalId && (await ctx.db.get(t.approvalId));
    if (!t || !a || a.status !== "pending") throw new ConvexError("Nothing is waiting for approval on this template.");
    if (decision !== "approved" && !note?.trim()) throw new ConvexError("Add a note so Branding knows what to change.");
    await ctx.db.patch(a._id, { status: decision, decidedBy: me._id, decidedAt: Date.now(), note: note?.trim() || undefined });
    if (a.requestedBy) {
      await notify(ctx, [a.requestedBy], {
        sourceApp: "nb360",
        title: decision === "approved" ? `Template approved: ${t.name}` : `Changes asked on template: ${t.name}`,
        body: note?.trim() || undefined,
        link: "/nb360/templates",
      });
    }
    if (decision !== "approved") return;
    await ctx.db.patch(id, { status: "approved" });
    // Release every email that was waiting for this template.
    const waiting = await ctx.db
      .query("emailSends")
      .withIndex("by_template_status", (q) => q.eq("templateId", id).eq("status", "queued"))
      .collect();
    for (const s of waiting) {
      await ctx.db.patch(s._id, { error: undefined });
      await ctx.scheduler.runAfter(0, internal.gmail.send, { sendId: s._id });
    }
  },
});

export const retireTemplate = mutation({
  args: { id: v.id("emailTemplates") },
  handler: async (ctx, { id }) => {
    await requireNb360(ctx, canEditTemplates, "Branding");
    await ctx.db.patch(id, { status: "retired" });
  },
});

export const preview = query({
  args: { subject: v.string(), bodyHtml: v.string() },
  handler: async (_ctx, { subject, bodyHtml }) => {
    const sample: Record<string, string> = {
      vhName: "Priya Sharma",
      partnerName: "Sunrise Finserv",
      stage: "100 leads",
      payoutStage: "Stage 1",
      amount: "₹5,000",
      bankName: "HDFC Bank",
      summary: "Home loan ROI revised to 8.35%.",
      type: "poster",
      brief: "Diwali offer poster",
      title: "Diwali offer poster",
      reason: "Needs the offer details",
      link: "https://drive.google.com/",
      date: new Date().toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }),
    };
    return { subject: render(subject, sample, false), html: render(bodyHtml, sample, true) };
  },
});

export const outbox = query({
  args: { status: v.optional(v.union(v.literal("queued"), v.literal("sent"), v.literal("failed"))) },
  handler: async (ctx, { status }) => {
    await requireNb360(ctx, seesEmails, "Branding and leadership");
    const rows = status
      ? await ctx.db.query("emailSends").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(200)
      : await ctx.db.query("emailSends").order("desc").take(200);
    const names = new Map<string, string>();
    return Promise.all(
      rows.map(async (s) => {
        if (!s.templateId) return { ...s, templateName: s.subject ?? "One-off email" };
        const tid = s.templateId;
        if (!names.has(tid)) names.set(tid, (await ctx.db.get(tid))?.name ?? "?");
        return { ...s, templateName: names.get(tid)! };
      }),
    );
  },
});

export const retry = mutation({
  args: { id: v.id("emailSends") },
  handler: async (ctx, { id }) => {
    await requireNb360(ctx, (p) => canEditTemplates(p) || canSeeAll(p), "Branding");
    const s = await ctx.db.get(id);
    if (!s || s.status === "sent") return;
    await ctx.db.patch(id, { status: "queued", error: undefined });
    await ctx.scheduler.runAfter(0, internal.gmail.send, { sendId: id });
  },
});

// ---------- Used by the Gmail action ----------

/** Claim a queued send for two minutes and return it rendered, or null if it is not sendable now. */
export const claimForSend = internalMutation({
  args: { sendId: v.id("emailSends") },
  handler: async (ctx, { sendId }) => {
    const s = await ctx.db.get(sendId);
    if (!s || s.status !== "queued") return null;
    if (s.leaseUntil && s.leaseUntil > Date.now()) return null;
    if (!s.templateId) {
      // A one-off email (CreateVE notices): plain text, sent as simple HTML.
      await ctx.db.patch(sendId, { leaseUntil: Date.now() + 2 * 60_000 });
      return { to: s.to, subject: s.subject ?? "", html: textToHtml(s.text ?? ""), attempts: s.attempts ?? 0 };
    }
    const t = await ctx.db.get(s.templateId);
    if (!t || t.status !== "approved") return null;
    await ctx.db.patch(sendId, { leaseUntil: Date.now() + 2 * 60_000 });
    return {
      to: s.to,
      subject: render(t.subject, s.fields ?? {}, false),
      html: render(t.bodyHtml, s.fields ?? {}, true),
      attempts: s.attempts ?? 0,
    };
  },
});

export const recordResult = internalMutation({
  args: {
    sendId: v.id("emailSends"),
    ok: v.boolean(),
    gmailMessageId: v.optional(v.string()),
    error: v.optional(v.string()),
    final: v.boolean(),
  },
  handler: async (ctx, a) => {
    const s = await ctx.db.get(a.sendId);
    if (!s) return;
    const attempts = (s.attempts ?? 0) + 1;
    if (a.ok) {
      const at = Date.now();
      await ctx.db.patch(a.sendId, {
        status: "sent",
        gmailMessageId: a.gmailMessageId,
        sentAt: at,
        error: undefined,
        attempts,
        leaseUntil: undefined,
      });
      // A milestone's email: stamp emailedAt on the milestone.
      const event = s.eventId ? await ctx.db.get(s.eventId) : null;
      if (event?.subjectType === "referralMilestone") {
        const id = ctx.db.normalizeId("referralMilestones", event.subjectId);
        if (id) await ctx.db.patch(id, { emailedAt: at });
      }
    } else {
      await ctx.db.patch(a.sendId, { status: a.final ? "failed" : "queued", error: a.error, attempts, leaseUntil: undefined });
    }
  },
});

/** Cron: pick up queued sends whose template is approved (e.g. after Gmail was configured). */
export const flushQueued = internalMutation({
  args: {},
  handler: async (ctx) => {
    const queued = await ctx.db.query("emailSends").withIndex("by_status", (q) => q.eq("status", "queued")).take(50);
    for (const s of queued) {
      const t = s.templateId ? await ctx.db.get(s.templateId) : null;
      if (!s.templateId || t?.status === "approved") await ctx.scheduler.runAfter(0, internal.gmail.send, { sendId: s._id });
    }
  },
});

// ---------- Starter templates ----------

const wrap = (title: string, body: string) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111">
  <div style="border-top:6px solid #D80000;padding:20px 0 8px"><strong style="color:#D80000">NoBroker Loans</strong></div>
  <h2 style="margin:8px 0 16px;font-size:20px">${title}</h2>
  ${body}
  <p style="color:#666;font-size:12px;margin-top:28px;border-top:1px solid #eee;padding-top:12px">Sent by NB Hub. Questions? Reply to this email.</p>
</div>`;

const STARTERS = [
  {
    key: "milestone_100_leads", name: "Milestone: 100 leads", audience: "vh" as const,
    subject: "{{partnerName}} has reached 100 leads",
    bodyHtml: wrap("100 leads reached", `<p>Hi {{vhName}},</p><p><strong>{{partnerName}}</strong>, a partner you referred, reached <strong>100 leads</strong> on {{date}}.</p><p>Well done. We will keep you posted as they move to onboarding.</p>`),
  },
  {
    key: "milestone_onboarded", name: "Milestone: onboarded", audience: "vh" as const,
    subject: "{{partnerName}} is onboarded",
    bodyHtml: wrap("Partner onboarded", `<p>Hi {{vhName}},</p><p><strong>{{partnerName}}</strong> was onboarded on {{date}}.</p>`),
  },
  {
    key: "milestone_business", name: "Milestone: first business", audience: "vh" as const,
    subject: "{{partnerName}} has done their first business",
    bodyHtml: wrap("First business", `<p>Hi {{vhName}},</p><p><strong>{{partnerName}}</strong> did their first business on {{date}}.</p>`),
  },
  {
    key: "payout_stage", name: "Payout stage approved", audience: "vh" as const,
    subject: "Payout {{payoutStage}} for {{partnerName}}: {{amount}}",
    bodyHtml: wrap("Payout approved", `<p>Hi {{vhName}},</p><p>Your referral payout for <strong>{{partnerName}}</strong> has reached <strong>{{payoutStage}}</strong>: <strong>{{amount}}</strong>.</p>`),
  },
  {
    key: "catalog_update", name: "Catalog update", audience: "vh" as const,
    subject: "Catalog update: {{bankName}}",
    bodyHtml: wrap("Catalog update", `<p>Hi {{vhName}},</p><p>{{summary}}</p>`),
  },
  {
    key: "creative_delivered", name: "Creative delivered", audience: "vh" as const,
    subject: "Your {{type}} is ready",
    bodyHtml: wrap("Your creative is ready", `<p>Hi {{vhName}},</p><p>Your request "{{brief}}" is done.</p><p><a href="{{link}}">Open it in Drive</a></p>`),
  },
  {
    key: "creative_shared", name: "Creative shared with all VHs", audience: "vh" as const,
    subject: "New from Branding: {{title}}",
    bodyHtml: wrap("New creative", `<p>Hi all,</p><p>{{title}}</p><p><a href="{{link}}">Open it in Drive</a></p>`),
  },
  {
    key: "creative_declined", name: "Creative request declined", audience: "vh" as const,
    subject: "Your creative request was declined",
    bodyHtml: wrap("Request declined", `<p>Hi {{vhName}},</p><p>Your request "{{brief}}" was declined.</p><p>Reason: {{reason}}</p><p>You can raise a new request in NB 360.</p>`),
  },
];

/** Adds the starter templates that are missing, as drafts (Branding, from the Templates page). */
export const seedTemplates = mutation({
  args: {},
  handler: async (ctx) => {
    await requireNb360(ctx, canEditTemplates, "Branding");
    let added = 0;
    for (const t of STARTERS) {
      const exists = await ctx.db.query("emailTemplates").withIndex("by_key", (q) => q.eq("key", t.key)).unique();
      if (exists) continue;
      await ctx.db.insert("emailTemplates", { ...t, status: "draft" });
      added++;
    }
    return { added };
  },
});
