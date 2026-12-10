import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { emitEvent } from "../lib/events";
import { normalizeEmail } from "../lib/roles";
import { recordMilestone } from "../milestones";

// Shared rules of NB Referrals (ported from the old app's lib/*.js).

export type Answers = Doc<"referralLeads">["answers"];
export const ANSWER_FIELDS = [
  "referrerName",
  "referrerDsaCode",
  "referrerMobile",
  "referrerEmail",
  "referrerCity",
  "referredName",
  "referredMobile",
  "referredEmail",
  "referredCity",
] as const;

const MOBILE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DSA_CODE = /^DSA\d{5,20}$/;
export const SLUG = /^[A-Za-z0-9_-]{14}$/;
export const FLYER_ID = /^f[a-z0-9]{10}$/;

/** Checks the public referral form. Throws a readable message. */
export function validateAnswers(raw: Record<string, unknown>): Answers {
  const out = {} as Record<(typeof ANSWER_FIELDS)[number], string>;
  for (const f of ANSWER_FIELDS) {
    const v = typeof raw[f] === "string" ? (raw[f] as string).trim() : "";
    if (!v || v.length > 180) throw new ConvexError("Complete all required fields.");
    out[f] = v;
  }
  if (!MOBILE.test(out.referrerMobile) || !MOBILE.test(out.referredMobile))
    throw new ConvexError("Enter valid 10-digit Indian mobile numbers.");
  if (!EMAIL.test(out.referrerEmail) || !EMAIL.test(out.referredEmail)) throw new ConvexError("Enter valid email addresses.");
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(out.referrerDsaCode)) throw new ConvexError("Enter a valid Referrer DSA Code.");
  return out;
}

// First disbursed FastPay file only.
export const BANDS = [
  { minimum: 15000000, band: "₹1.5Cr+", grade: "AAA" },
  { minimum: 10000000, band: "₹1Cr+", grade: "AA" },
  { minimum: 8000000, band: "₹80L+", grade: "A" },
  { minimum: 5000000, band: "₹50L+", grade: "B+" },
  { minimum: 3000000, band: "₹30L+", grade: "B" },
];
export function qualityFor(amount: number | null | undefined): { band: string | null; grade: string | null } {
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount < 0) return { band: null, grade: null };
  const m = BANDS.find((b) => amount >= b.minimum);
  return m ? { band: m.band, grade: m.grade } : { band: "Below ₹30L", grade: null };
}
/** Positive rupees with up to two decimals, as typed by operators. */
export function numericAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim();
  if (!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/.test(raw))
    throw new ConvexError("Enter a positive rupee amount with up to two decimal places.");
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new ConvexError("First disbursement amount must be greater than zero.");
  return Math.round(n * 100) / 100;
}

export const MIN_PAYOUT_AMOUNT = 3000000; // ₹30 lakh
export const REWARD_RUPEES = 5000;
export const LEAD_STATUSES = [
  "Lead Created",
  "Lead Onboarded",
  "Business Started",
  "Existing Partner",
  "Already Onboarded",
  "Already in System",
] as const;
export const FIRST_FILE_STATUSES = ["File Disbursed", "Paid on FastPay"] as const;
export const STAGES = ["lead_created", "onboarded", "business_started", "already_in_system"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_TITLE: Record<Stage, string> = {
  lead_created: "Lead Created",
  onboarded: "Lead Onboarded",
  business_started: "Business Started",
  already_in_system: "Existing Partner",
};

/** Each lead counts once, in its current stage. */
export function currentStage(flags: Record<string, boolean> | undefined): Stage {
  const f = flags ?? {};
  if (f.already_in_system) return "already_in_system";
  if (f.business_started) return "business_started";
  if (f.onboarded) return "onboarded";
  return "lead_created";
}

export const randomId = (len: number, alphabet = "abcdefghijklmnopqrstuvwxyz0123456789") => {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
};
export const newSlug = () => randomId(14, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_");
export const newFlyerId = () => "f" + randomId(10);

// ---------- directory ----------

export async function profileBySlug(ctx: QueryCtx, slug: string) {
  if (!SLUG.test(slug)) return null;
  const p = await ctx.db
    .query("referralProfiles")
    .withIndex("by_qrSlug", (q) => q.eq("qrSlug", slug))
    .first();
  return p && p.status === "Active" ? p : null;
}
export async function profileByCode(ctx: QueryCtx, dsaCode: string) {
  return await ctx.db
    .query("referralProfiles")
    .withIndex("by_dsaCode", (q) => q.eq("dsaCode", dsaCode))
    .first();
}

/** The flyer id only if that flyer belongs to this partner. */
export async function ownFlyer(ctx: QueryCtx, id: unknown, dsaCode: string): Promise<string | undefined> {
  if (typeof id !== "string" || !FLYER_ID.test(id)) return undefined;
  const f = await ctx.db
    .query("referralFlyers")
    .withIndex("by_flyerId", (q) => q.eq("flyerId", id))
    .first();
  return f?.dsaCode === dsaCode ? id : undefined;
}

// ---------- usage ----------

export const CLIENT_EVENTS = new Set(["tab_view", "flyer_download", "qr_download", "link_copy", "csv_export"]);
const ALL_EVENTS = new Set([...CLIENT_EVENTS, "portal_open", "link_click", "form_open"]);
const TABS = new Set(["overview", "referrals", "creative", "settings", "usage"]);

export async function logUsage(ctx: MutationCtx, dsaCode: string, event: string, device: string, detail?: string) {
  if (!ALL_EVENTS.has(event)) return;
  const safe =
    event === "tab_view"
      ? detail && TABS.has(detail)
        ? detail
        : undefined
      : ["flyer_download", "link_click", "form_open"].includes(event) && detail && FLYER_ID.test(detail)
        ? detail
        : undefined;
  await ctx.db.insert("referralUsage", { dsaCode, event, detail: safe, device: device === "mobile" ? "mobile" : "desktop" });
}

// ---------- leads ----------

/** Phone match = Duplicate; email-only match = Maybe Duplicate (reviewable). */
export async function classifyDuplicate(ctx: QueryCtx, mobile: string, email: string) {
  const byPhone = await ctx.db
    .query("referralLeads")
    .withIndex("by_referredMobile", (q) => q.eq("referredMobile", mobile))
    .first();
  if (byPhone) return { label: "Duplicate" as const, originalLeadId: byPhone._id };
  const byEmail = await ctx.db
    .query("referralLeads")
    .withIndex("by_referredEmail", (q) => q.eq("referredEmail", normalizeEmail(email)))
    .first();
  if (byEmail) return { label: "Maybe Duplicate" as const, originalLeadId: byEmail._id };
  return { label: "New" as const, originalLeadId: undefined };
}

export async function createLead(
  ctx: MutationCtx,
  profile: Doc<"referralProfiles">,
  answers: Answers,
  flyerId: string | undefined,
): Promise<Id<"referralLeads">> {
  const dup = await classifyDuplicate(ctx, answers.referredMobile, answers.referredEmail);
  const now = Date.now();
  const id = await ctx.db.insert("referralLeads", {
    dsaCode: profile.dsaCode,
    vhName: profile.name,
    answers,
    consent: true,
    referredMobile: answers.referredMobile,
    referredEmail: normalizeEmail(answers.referredEmail),
    utm: { source: "loan_partner_referral", medium: "qr", campaign: "vh_pilot", content: profile.dsaCode },
    flyerId,
    stageFlags: { lead_created: true },
    duplicateLabel: dup.label,
    originalLeadId: dup.originalLeadId,
    payout: dup.label === "Duplicate" ? "Not Qualified for Payout" : "Pending",
    sheetExtra: {},
    syncVersion: 1,
    syncedVersion: 0,
    needsSync: true,
    updatedAt: now,
  });
  const person = await personFor(ctx, profile);
  await emitEvent(ctx, {
    sourceApp: "referrals",
    type: "referral.lead_created",
    subjectType: "referralLead",
    subjectId: id,
    summary: `New referral: ${answers.referredName} (${answers.referredCity}) via ${profile.name}`,
    link: "/referrals?tab=referrals",
    visibleTo: person ? [person._id] : [],
    payload: { dsaCode: profile.dsaCode, duplicate: dup.label },
  });
  // NB 360 milestone: the VH's 100th referral.
  const count = (
    await ctx.db
      .query("referralLeads")
      .withIndex("by_dsaCode", (q) => q.eq("dsaCode", profile.dsaCode))
      .take(100)
  ).length;
  if (count >= 100) {
    await milestone(ctx, profile, { partnerRef: `vh:${profile.dsaCode}`, partnerName: `${profile.name}'s referrals`, stage: "leads_100" });
  }
  return id;
}

async function personFor(ctx: QueryCtx, profile: Doc<"referralProfiles">) {
  return await ctx.db
    .query("people")
    .withIndex("by_email", (q) => q.eq("email", profile.email))
    .unique();
}

async function milestone(
  ctx: MutationCtx,
  profile: Doc<"referralProfiles"> | null,
  m: { partnerRef: string; partnerName: string; stage: "leads_100" | "onboarded" | "business" | "paid_out"; payoutStage?: string; amount?: number },
) {
  if (!profile) return;
  // Only VHs on the hub people list get NB 360 milestones; others are skipped quietly.
  await recordMilestone(ctx, { vhKey: profile.dsaCode, vhEmail: profile.email, ...m });
}

export type StageUpdate = {
  leadStatus?: string;
  firstFileStatus?: string;
  firstFileAmount?: unknown;
  payout?: string;
  stageFlags?: Record<string, boolean>;
  sheetExtra?: Record<string, string | number | boolean>;
  /** true when the Google Sheet sent it: the change is already in the sheet. */
  fromSheet?: boolean;
};

/**
 * Operator stage update (the Google Sheet control plane, or Ops in the app). Same rules as the old
 * sheet-sync endpoint: Existing Partner is never payable; payout Yes needs Business Started,
 * ₹30 lakh+ and Paid on FastPay; duplicates can't be paid; the payout date is set once.
 */
export async function applyStageUpdate(ctx: MutationCtx, leadId: Id<"referralLeads">, u: StageUpdate) {
  const lead = await ctx.db.get(leadId);
  if (!lead) throw new ConvexError("Lead not found");
  const leadStatus = (u.leadStatus ?? "").trim();
  const firstFileStatus = (u.firstFileStatus ?? "").trim();
  const payout = (u.payout ?? "").trim();
  if (leadStatus && !(LEAD_STATUSES as readonly string[]).includes(leadStatus)) throw new ConvexError("Invalid Lead Status");
  if (firstFileStatus && !(FIRST_FILE_STATUSES as readonly string[]).includes(firstFileStatus))
    throw new ConvexError("Invalid First File Status");
  if (payout && !["Yes", "No"].includes(payout)) throw new ConvexError("Invalid referral payout status");

  const flags: Record<string, boolean> = { ...lead.stageFlags };
  for (const [k, val] of Object.entries(u.stageFlags ?? {})) {
    if (k === "lead_created" || k === "qualified") continue;
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(k) || typeof val !== "boolean") throw new ConvexError("Invalid stage");
    flags[k] = val;
  }
  const extra: Record<string, string> = { ...lead.sheetExtra };
  for (const [k, val] of Object.entries(u.sheetExtra ?? {})) {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(k)) throw new ConvexError("Invalid extra column");
    extra[k] = String(val).slice(0, 500);
  }
  if (Object.keys(flags).length > 40 || Object.keys(extra).length > 50) throw new ConvexError("Too many columns");

  const hasAmount = u.firstFileAmount !== undefined;
  const amount = hasAmount ? numericAmount(u.firstFileAmount) : (lead.firstFileAmount ?? null);
  const already = ["Existing Partner", "Already Onboarded", "Already in System"].includes(leadStatus);
  if (leadStatus) {
    flags.lead_created = true;
    flags.already_in_system = already;
    flags.onboarded = !already && leadStatus !== "Lead Created";
    flags.business_started = leadStatus === "Business Started";
  }
  const fileStatus = firstFileStatus || lead.firstFileStatus;
  let nextPayout = lead.payout;
  let payoutAt = lead.payoutAt;
  const isAlready = already || (!leadStatus && lead.stageFlags.already_in_system === true);
  if (isAlready && lead.payout === "Yes" && payout !== "No")
    throw new ConvexError("Payout already marked Yes; clear it before setting Existing Partner");
  if (isAlready && payout === "Yes") throw new ConvexError("Existing Partner leads are not qualified for payout");
  if (already) nextPayout = "No";
  if (payout) {
    if (payout === "Yes") {
      if (lead.duplicateLabel === "Duplicate") throw new ConvexError("Duplicate referrals cannot be marked paid");
      if ((amount ?? 0) < MIN_PAYOUT_AMOUNT || fileStatus !== "Paid on FastPay" || !flags.business_started)
        throw new ConvexError("Payout requires Business Started, at least ₹30 lakh disbursement and Paid on FastPay");
      if (!payoutAt) payoutAt = Date.now();
    }
    nextPayout = payout as Doc<"referralLeads">["payout"];
  }

  const changed =
    JSON.stringify(flags) !== JSON.stringify(lead.stageFlags) ||
    JSON.stringify(extra) !== JSON.stringify(lead.sheetExtra) ||
    (amount ?? undefined) !== lead.firstFileAmount ||
    fileStatus !== lead.firstFileStatus ||
    nextPayout !== lead.payout;
  if (!changed) return { changed: false };

  const version = lead.syncVersion + 1;
  await ctx.db.patch(leadId, {
    stageFlags: flags,
    sheetExtra: extra,
    firstFileAmount: amount ?? undefined,
    firstFileStatus: fileStatus,
    payout: nextPayout,
    payoutAt,
    syncVersion: version,
    // A change that came from the sheet is already there.
    syncedVersion: u.fromSheet ? version : lead.syncedVersion,
    needsSync: !u.fromSheet,
    updatedAt: Date.now(),
  });

  // NB 360 milestones for stages reached for the first time.
  const profile = await profileByCode(ctx, lead.dsaCode);
  const name = lead.answers.referredName;
  if (flags.onboarded && !lead.stageFlags.onboarded)
    await milestone(ctx, profile, { partnerRef: leadId, partnerName: name, stage: "onboarded" });
  if (flags.business_started && !lead.stageFlags.business_started)
    await milestone(ctx, profile, { partnerRef: leadId, partnerName: name, stage: "business", amount: amount ?? undefined });
  if (nextPayout === "Yes" && lead.payout !== "Yes")
    await milestone(ctx, profile, {
      partnerRef: leadId,
      partnerName: name,
      stage: "paid_out",
      payoutStage: "Referral reward ₹5,000",
      amount: REWARD_RUPEES,
    });
  return { changed: true };
}

/** What a lead row looks like to the dashboard (the viewer is already authorised for it). */
export function leadView(l: Doc<"referralLeads">, superAdmin: boolean, geo?: unknown) {
  return {
    id: l._id,
    createdAt: l._creationTime,
    updatedAt: l.updatedAt,
    dsaCode: l.dsaCode,
    vhName: l.vhName,
    answers: l.answers,
    stageFlags: l.stageFlags,
    stage: currentStage(l.stageFlags),
    duplicateLabel: l.duplicateLabel,
    payout: l.payout,
    payoutAt: l.payoutAt ?? null,
    firstFileAmount: l.firstFileAmount ?? null,
    firstFileStatus: l.firstFileStatus ?? null,
    flyerId: l.flyerId ?? null,
    ...(superAdmin
      ? { geo, quality: l.stageFlags.business_started ? qualityFor(l.firstFileAmount) : { band: null, grade: null } }
      : {}),
  };
}
