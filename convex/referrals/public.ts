import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { createLead, logUsage, ownFlyer, profileBySlug, validateAnswers } from "./lib";

// Public side of NB Referrals: the partner referral form a VH shares as /r/<slug> (QR or link).
// No sign-in. Only an active VH / Team link is accepted, and nothing about other leads is returned.

const vDevice = v.optional(v.string());

/** Is this referral link live? Returns only what the form shows. */
export const link = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const p = await profileBySlug(ctx, slug);
    return p ? { valid: true as const, team: p.role === "team" } : { valid: false as const };
  },
});

/** A prospect opened the link (link_click) or the form (form_open). */
export const track = mutation({
  args: { slug: v.string(), event: v.union(v.literal("link_click"), v.literal("form_open")), f: v.optional(v.string()), device: vDevice },
  handler: async (ctx, { slug, event, f, device }) => {
    const p = await profileBySlug(ctx, slug);
    if (!p) return { valid: false };
    await logUsage(ctx, p.dsaCode, event, device ?? "desktop", await ownFlyer(ctx, f, p.dsaCode));
    return { valid: true };
  },
});

/** Submits one referral. Each submission is a new lead; duplicates are labelled, not refused. */
export const submit = mutation({
  args: { slug: v.string(), f: v.optional(v.string()), answers: v.any(), consent: v.boolean() },
  handler: async (ctx, { slug, f, answers, consent }) => {
    const p = await profileBySlug(ctx, slug);
    if (!p) throw new ConvexError("A valid Vertical Head referral link is required.");
    if (!answers || typeof answers !== "object") throw new ConvexError("Complete all required fields.");
    const clean = validateAnswers(answers as Record<string, unknown>);
    if (consent !== true) throw new ConvexError("Consent is required.");
    const id = await createLead(ctx, p, clean, await ownFlyer(ctx, f, p.dsaCode));
    return { leadId: id };
  },
});
