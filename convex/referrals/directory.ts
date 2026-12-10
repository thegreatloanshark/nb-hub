import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { requireAdmin } from "../lib/access";
import { normalizeEmail } from "../lib/roles";
import { resolveState } from "./geo";
import { DSA_CODE, SLUG, newSlug } from "./lib";
import { vReferralRole, vReferralStatus } from "./tables";

// The approved referral directory (was the roster file / referral_vh_access + the sheet's
// directory_sync). Hub admins manage it here; the Google Sheet can still push the whole list.

export type DirectoryRow = {
  name: string;
  email: string;
  mobile: string;
  dsaCode: string;
  role: "vh" | "super_admin" | "team" | null; // null = no access (kept as Inactive)
  states?: string[] | string;
  status?: "Active" | "Pending" | "Inactive";
  qrSlug?: string;
};

/** Super Admin states (column G): empty, Pan India or All India = all. Unknown states are refused. */
export function adminStates(role: DirectoryRow["role"], raw: unknown): string[] {
  if (role !== "super_admin") return [];
  const list = (Array.isArray(raw) ? raw : String(raw ?? "").split(",")).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length || list.some((x) => /^(pan|all)\s*india$/i.test(x))) return [];
  const out: string[] = [];
  for (const x of list) {
    const s = resolveState(x) as string | null;
    if (!s) throw new ConvexError(`Unknown state "${x}"`);
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

export function validateRow(row: DirectoryRow) {
  const name = String(row.name ?? "").trim();
  const mobile = String(row.mobile ?? "").trim();
  const email = normalizeEmail(String(row.email ?? ""));
  const dsaCode = String(row.dsaCode ?? "").trim().toUpperCase();
  if (!name || name.length > 180) throw new ConvexError("Name is required.");
  if (!/^\d{10}$/.test(mobile)) throw new ConvexError(`${name}: mobile must be 10 digits.`);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new ConvexError(`${name}: invalid email.`);
  if (!DSA_CODE.test(dsaCode)) throw new ConvexError(`${name}: DSA code must look like DSA00100001.`);
  if (row.qrSlug && !SLUG.test(row.qrSlug)) throw new ConvexError(`${name}: link id must be 14 letters, digits, - or _.`);
  return { name, mobile, email, dsaCode, role: row.role, states: adminStates(row.role, row.states), qrSlug: row.qrSlug };
}

/** Insert or update one person; also gives them the Referrals module in the hub. */
export async function upsertRow(ctx: MutationCtx, raw: DirectoryRow) {
  const r = validateRow(raw);
  const existing = await ctx.db
    .query("referralProfiles")
    .withIndex("by_dsaCode", (q) => q.eq("dsaCode", r.dsaCode))
    .first();
  const clash = await ctx.db
    .query("referralProfiles")
    .withIndex("by_email", (q) => q.eq("email", r.email))
    .first();
  if (clash && clash.dsaCode !== r.dsaCode) throw new ConvexError(`${r.email} already belongs to ${clash.dsaCode}.`);
  if (r.qrSlug) {
    const slugOwner = await ctx.db
      .query("referralProfiles")
      .withIndex("by_qrSlug", (q) => q.eq("qrSlug", r.qrSlug!))
      .first();
    if (slugOwner && slugOwner.dsaCode !== r.dsaCode) throw new ConvexError(`Link id already used by ${slugOwner.dsaCode}.`);
  }
  const status = r.role ? (raw.status ?? existing?.status ?? "Active") : "Inactive";
  const fields = {
    name: r.name,
    email: r.email,
    mobile: r.mobile,
    role: r.role ?? existing?.role ?? "vh",
    status,
    states: r.states,
  } as const;
  let id;
  if (existing) {
    await ctx.db.patch(existing._id, { ...fields, ...(r.qrSlug ? { qrSlug: r.qrSlug } : {}) });
    id = existing._id;
  } else {
    id = await ctx.db.insert("referralProfiles", { ...fields, dsaCode: r.dsaCode, qrSlug: r.qrSlug ?? newSlug() });
  }
  if (status === "Active") await givePersonAccess(ctx, { ...fields, dsaCode: r.dsaCode });
  return id;
}

async function givePersonAccess(ctx: MutationCtx, p: { name: string; email: string; role: Doc<"referralProfiles">["role"]; dsaCode: string }) {
  const person = await ctx.db
    .query("people")
    .withIndex("by_email", (q) => q.eq("email", p.email))
    .unique();
  if (person) {
    await ctx.db.patch(person._id, {
      apps: person.apps.includes("referrals") ? person.apps : [...person.apps, "referrals"],
      referralsVhKey: p.role === "team" ? person.referralsVhKey : p.dsaCode,
    });
  } else {
    await ctx.db.insert("people", {
      name: p.name,
      email: p.email,
      role: p.role === "team" ? "staff" : "vh",
      active: true,
      isApprover: false,
      apps: ["wallkit", "referrals", ...(p.role === "team" ? [] : (["nb360"] as const))],
      referralsVhKey: p.role === "team" ? undefined : p.dsaCode,
    });
  }
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("referralProfiles").collect();
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

const vRow = v.object({
  name: v.string(),
  email: v.string(),
  mobile: v.string(),
  dsaCode: v.string(),
  role: v.union(vReferralRole, v.null()),
  states: v.optional(v.union(v.array(v.string()), v.string())),
  status: v.optional(vReferralStatus),
  qrSlug: v.optional(v.string()),
});

export const save = mutation({
  args: { row: vRow, usageViewer: v.optional(v.boolean()) },
  handler: async (ctx, { row, usageViewer }) => {
    await requireAdmin(ctx);
    const id = await upsertRow(ctx, row);
    if (usageViewer !== undefined) await ctx.db.patch(id, { usageViewer });
    return id;
  },
});

/** Paste many rows at once (name, email, mobile, DSA code, role, states). All or nothing. */
export const importRows = mutation({
  args: { rows: v.array(vRow) },
  handler: async (ctx, { rows }) => {
    await requireAdmin(ctx);
    return await importAll(ctx, rows);
  },
});

export async function importAll(ctx: MutationCtx, rows: DirectoryRow[]) {
  if (!rows.length || rows.length > 500) throw new ConvexError("Send 1 to 500 rows.");
  const codes = new Set<string>();
  const emails = new Set<string>();
  for (const r of rows) {
    const c = validateRow(r);
    if (codes.has(c.dsaCode) || emails.has(c.email)) throw new ConvexError(`Duplicate DSA code or email: ${c.dsaCode}`);
    codes.add(c.dsaCode);
    emails.add(c.email);
  }
  const statuses = [];
  for (const r of rows) {
    await upsertRow(ctx, r);
    const p = await ctx.db
      .query("referralProfiles")
      .withIndex("by_dsaCode", (q) => q.eq("dsaCode", r.dsaCode.trim().toUpperCase()))
      .first();
    statuses.push({ dsaCode: p!.dsaCode, email: p!.email, status: p!.status, role: p!.role });
  }
  return statuses;
}

export const setStatus = mutation({
  args: { id: v.id("referralProfiles"), status: vReferralStatus },
  handler: async (ctx, { id, status }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(id, { status });
  },
});

/** Revokes the old link and QR and issues a new one. */
export const newLink = mutation({
  args: { id: v.id("referralProfiles") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const qrSlug = newSlug();
    await ctx.db.patch(id, { qrSlug });
    return qrSlug;
  },
});
