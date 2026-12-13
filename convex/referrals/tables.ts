import { defineTable } from "convex/server";
import { v } from "convex/values";

// NB Referrals, rebuilt in the hub (was Supabase: referral_vh_access, referral_leads,
// referral_flyers, referral_usage_events). Leads that reach a milestone feed NB 360 directly.

export const vReferralRole = v.union(v.literal("vh"), v.literal("super_admin"), v.literal("team"));
export const vReferralStatus = v.union(v.literal("Active"), v.literal("Pending"), v.literal("Inactive"));
export const vDuplicate = v.union(v.literal("New"), v.literal("Duplicate"), v.literal("Maybe Duplicate"));
export const vPayout = v.union(v.literal("Pending"), v.literal("Yes"), v.literal("No"), v.literal("Not Qualified for Payout"));

export const vAnswers = v.object({
  referrerName: v.string(),
  referrerDsaCode: v.string(),
  referrerMobile: v.string(),
  referrerEmail: v.string(),
  referrerCity: v.string(),
  referredName: v.string(),
  referredMobile: v.string(),
  referredEmail: v.string(),
  referredCity: v.string(),
});

export const referralsTables = {
  // The approved directory: who has a referral link (VH, Team) and who sees more (Super Admin).
  referralProfiles: defineTable({
    dsaCode: v.string(),
    name: v.string(),
    email: v.string(), // lower-case; matched to the signed-in email
    mobile: v.string(),
    role: vReferralRole,
    status: vReferralStatus,
    // Super Admins only: states they see. Empty = Pan India.
    states: v.array(v.string()),
    // Permanent, revocable link id: /r/<qrSlug>. Imported from the old app to keep printed QRs working.
    qrSlug: v.string(),
    // May open the Partner Usage report.
    usageViewer: v.optional(v.boolean()),
  })
    .index("by_dsaCode", ["dsaCode"])
    .index("by_email", ["email"])
    .index("by_qrSlug", ["qrSlug"]),

  referralLeads: defineTable({
    dsaCode: v.string(), // the VH / Team link the lead came through
    vhName: v.string(),
    answers: vAnswers,
    consent: v.literal(true),
    referredMobile: v.string(),
    referredEmail: v.string(), // lower-case, for duplicate checks
    utm: v.object({
      source: v.string(),
      medium: v.string(),
      campaign: v.string(),
      content: v.string(),
    }),
    flyerId: v.optional(v.string()),
    // lead_created, onboarded, business_started, already_in_system (+ any stage the sheet adds)
    stageFlags: v.record(v.string(), v.boolean()),
    duplicateLabel: vDuplicate,
    originalLeadId: v.optional(v.id("referralLeads")),
    payout: vPayout,
    payoutAt: v.optional(v.number()),
    firstFileAmount: v.optional(v.number()), // exact rupees, first disbursed file
    firstFileStatus: v.optional(v.string()), // File Disbursed | Paid on FastPay
    sheetExtra: v.record(v.string(), v.string()),
    // Google Sheet mirror: bumped on each change; the sheet acknowledges the version it wrote.
    syncVersion: v.number(),
    syncedVersion: v.number(),
    needsSync: v.boolean(),
    updatedAt: v.number(),
  })
    .index("by_dsaCode", ["dsaCode"])
    .index("by_referredMobile", ["referredMobile"])
    .index("by_referredEmail", ["referredEmail"])
    .index("by_needsSync", ["needsSync", "updatedAt"]),

  // One row per downloaded flyer: its QR carries ?f=<flyerId>, so clicks and leads match it.
  referralFlyers: defineTable({
    flyerId: v.string(),
    dsaCode: v.string(),
    style: v.optional(v.string()),
    headline: v.optional(v.number()),
    callout: v.optional(v.number()),
    cta: v.optional(v.number()),
    designation: v.optional(v.string()),
    device: v.string(),
  })
    .index("by_flyerId", ["flyerId"])
    .index("by_dsaCode", ["dsaCode"]),

  // Partner portal usage (no IPs, no prospect details).
  referralUsage: defineTable({
    dsaCode: v.string(),
    event: v.string(),
    detail: v.optional(v.string()),
    device: v.string(),
  }).index("by_dsaCode", ["dsaCode"]),
};
