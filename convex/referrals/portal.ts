import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { getPerson, viewerEmail } from "../lib/access";
import { leadGeo } from "./geo";
import {
  CLIENT_EVENTS,
  applyStageUpdate,
  currentStage,
  leadView,
  logUsage,
  newFlyerId,
} from "./lib";

// The signed-in Referrals workspace (was vh-only.html + /api/lookup, /api/dashboard, /api/track,
// /api/flyer, /api/usage). Ownership is decided here, never by a request parameter.

type Viewer = {
  profile: Doc<"referralProfiles"> | null;
  person: Doc<"people"> | null;
  /** vh / team: own link's leads. super_admin: their states (or Pan India). admin: hub admin, Pan India. */
  role: "vh" | "team" | "super_admin" | "admin";
  /** May change a lead's stage, amount and payout (Ops / payout super admin / hub admin). */
  canEdit: boolean;
  canViewUsage: boolean;
};

async function getViewer(ctx: QueryCtx): Promise<Viewer | null> {
  const email = await viewerEmail(ctx);
  if (!email) return null;
  const person = await getPerson(ctx);
  const profile = await ctx.db
    .query("referralProfiles")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  const hubAdmin = Boolean(person?.admin);
  const editor = hubAdmin || Boolean(person?.superAdmin);
  if (profile && profile.status === "Active") {
    return {
      profile,
      person,
      role: profile.role,
      canEdit: editor,
      canViewUsage: hubAdmin || (profile.role === "super_admin" && Boolean(profile.usageViewer)),
    };
  }
  if (editor) return { profile: null, person, role: "admin", canEdit: true, canViewUsage: hubAdmin };
  return null;
}

async function requireViewer(ctx: QueryCtx): Promise<Viewer> {
  const viewer = await getViewer(ctx);
  if (!viewer) throw new ConvexError("Access restricted to approved Vertical Heads.");
  return viewer;
}

const device = v.optional(v.string());

/** Who is signed in, their link and what they may do. null = not in the referral directory. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const email = await viewerEmail(ctx);
    if (!email) return null;
    const viewer = await getViewer(ctx);
    if (!viewer) {
      const pending = await ctx.db
        .query("referralProfiles")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      return { access: false as const, reason: pending ? ("directory_access_denied" as const) : ("email_not_in_directory" as const) };
    }
    const p = viewer.profile;
    return {
      access: true as const,
      role: viewer.role,
      canEdit: viewer.canEdit,
      canViewUsage: viewer.canViewUsage,
      isHubAdmin: Boolean(viewer.person?.admin),
      profile: p
        ? {
            name: p.name,
            mobile: p.mobile,
            dsaCode: p.dsaCode,
            designation: p.role === "team" ? "Team" : "Vertical Head",
            shortPath: `/r/${p.qrSlug}`,
            states: p.states,
          }
        : null,
    };
  },
});

function inScope(viewer: Viewer, lead: Doc<"referralLeads">, geo: ReturnType<typeof leadGeo>) {
  if (viewer.role === "admin") return true;
  if (viewer.role !== "super_admin") return lead.dsaCode === viewer.profile?.dsaCode;
  const states = viewer.profile?.states ?? [];
  if (!states.length) return true;
  return lead.dsaCode === viewer.profile?.dsaCode || states.includes(geo.referred.state) || states.includes(geo.referrer.state);
}

/** The viewer's leads with counts by current stage. Super Admins also get geography and grade. */
export const dashboard = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireViewer(ctx);
    const wide = viewer.role === "super_admin" || viewer.role === "admin";
    const rows = wide
      ? await ctx.db.query("referralLeads").order("desc").collect()
      : await ctx.db
          .query("referralLeads")
          .withIndex("by_dsaCode", (q) => q.eq("dsaCode", viewer.profile!.dsaCode))
          .order("desc")
          .collect();
    const leads = [];
    const counts = { total: 0, lead_created: 0, onboarded: 0, business_started: 0, already_in_system: 0 };
    for (const l of rows) {
      const geo = leadGeo({ form_answers: l.answers });
      if (!inScope(viewer, l, geo)) continue;
      leads.push(leadView(l, wide, geo));
      counts.total++;
      counts[currentStage(l.stageFlags)]++;
    }
    const states = viewer.profile?.states ?? [];
    return {
      role: viewer.role,
      canEdit: viewer.canEdit,
      scope: wide ? { type: states.length && viewer.role === "super_admin" ? "states" : "pan_india", states } : { type: "own", states: [] },
      counts,
      leads,
    };
  },
});

async function requireOwnProfile(ctx: MutationCtx) {
  const viewer = await requireViewer(ctx);
  if (!viewer.profile) throw new ConvexError("Only people in the referral directory have a referral link.");
  return viewer.profile;
}

/** A dashboard action (usage report). Unknown events are ignored. */
export const track = mutation({
  args: { event: v.string(), detail: v.optional(v.string()), device },
  handler: async (ctx, { event, detail, device }) => {
    const viewer = await getViewer(ctx);
    if (!viewer?.profile) return null;
    if (event !== "portal_open" && !CLIENT_EVENTS.has(event)) return null;
    await logUsage(ctx, viewer.profile.dsaCode, event, device ?? "desktop", detail);
    return null;
  },
});

/** Registers one flyer download; its QR then carries ?f=<id>. */
export const registerFlyer = mutation({
  args: {
    style: v.optional(v.string()),
    headline: v.optional(v.number()),
    callout: v.optional(v.number()),
    cta: v.optional(v.number()),
    designation: v.optional(v.string()),
    device,
  },
  handler: async (ctx, a) => {
    const profile = await requireOwnProfile(ctx);
    const small = (n?: number) => (Number.isInteger(n) && n! >= 0 && n! < 100 ? n : undefined);
    const flyerId = newFlyerId();
    await ctx.db.insert("referralFlyers", {
      flyerId,
      dsaCode: profile.dsaCode,
      style: a.style && /^[a-z0-9-]{1,40}$/i.test(a.style) ? a.style : undefined,
      headline: small(a.headline),
      callout: small(a.callout),
      cta: small(a.cta),
      designation: ["Vertical Head", "Zonal Head", "Regional Head", "Team"].includes(a.designation ?? "") ? a.designation : undefined,
      device: a.device === "mobile" ? "mobile" : "desktop",
    });
    await logUsage(ctx, profile.dsaCode, "flyer_download", a.device ?? "desktop", flyerId);
    return { id: flyerId };
  },
});

/** Ops / payout super admin / hub admin: change a lead's stage, first file and payout. */
export const updateLead = mutation({
  args: {
    leadId: v.id("referralLeads"),
    leadStatus: v.optional(v.string()),
    firstFileStatus: v.optional(v.string()),
    firstFileAmount: v.optional(v.string()),
    payout: v.optional(v.string()),
  },
  handler: async (ctx, { leadId, ...u }) => {
    const viewer = await requireViewer(ctx);
    if (!viewer.canEdit) throw new ConvexError("Only Operations or a hub admin can change a referral's stage.");
    return await applyStageUpdate(ctx, leadId, u);
  },
});

const DAY = 86400000;
const istDay = (t: number) => new Date(t + 330 * 60000).toISOString().slice(0, 10);

/** Partner Usage report (Super Admins marked as usage viewers, and hub admins). */
export const usage = query({
  args: { days: v.number() },
  handler: async (ctx, a) => {
    const viewer = await requireViewer(ctx);
    if (!viewer.canViewUsage) throw new ConvexError("Usage reports are restricted.");
    const days = Math.min(365, Math.max(1, Math.floor(a.days) || 30));
    const until = Date.now();
    const since = until - days * DAY;
    const [profiles, leads, events, flyers] = await Promise.all([
      ctx.db.query("referralProfiles").collect(),
      ctx.db.query("referralLeads").collect(),
      ctx.db.query("referralUsage").collect(),
      ctx.db.query("referralFlyers").collect(),
    ]);
    const people = await ctx.db.query("people").collect();
    const signedUp = new Set(people.filter((p) => p.clerkUserId).map((p) => p.email));
    const trackingSince = events.length ? Math.min(...events.map((e) => e._creationTime)) : null;

    const COUNTERS = ["leads", "leadsTracked", "flyer_clicks", "flyer_leads", "portal_open", "tab_view", "flyer_download", "qr_download", "link_copy", "csv_export", "link_click", "form_open"] as const;
    type Counter = (typeof COUNTERS)[number];
    type Row = Record<Counter, number> & {
      dsaCode: string; name: string; role: string | null; status: string | null; signedUp: boolean;
      lastSignIn: number | null; lastActive: number | null; lastLead: number | null;
    };
    const rows = new Map<string, Row>();
    const row = (code: string): Row => {
      if (!rows.has(code))
        rows.set(code, {
          dsaCode: code, name: "", role: null, status: null, signedUp: false, lastSignIn: null, lastActive: null, lastLead: null,
          ...(Object.fromEntries(COUNTERS.map((c) => [c, 0])) as Record<Counter, number>),
        });
      return rows.get(code)!;
    };
    const isCounter = (k: string): k is Counter => (COUNTERS as readonly string[]).includes(k);
    for (const p of profiles) {
      const r = row(p.dsaCode);
      r.name = p.name;
      r.role = p.role;
      r.status = p.status;
      r.signedUp = signedUp.has(p.email);
    }
    const later = (a: number | null, b: number) => (a !== null && a > b ? a : b);
    const timeline = new Map<string, number>();
    const tl = (day: string, code: string, flyer: string | null, metric: string) => {
      const k = JSON.stringify([day, code, flyer, metric]);
      timeline.set(k, (timeline.get(k) ?? 0) + 1);
    };
    const flyerStats = new Map<string, { clicks: number; opens: number; leads: number }>();
    const fs = (id: string) => {
      if (!flyerStats.has(id)) flyerStats.set(id, { clicks: 0, opens: 0, leads: 0 });
      return flyerStats.get(id)!;
    };
    for (const e of events) {
      const r = row(e.dsaCode);
      r.lastActive = later(r.lastActive, e._creationTime);
      if (e.event === "portal_open") r.lastSignIn = later(r.lastSignIn, e._creationTime);
      if (e._creationTime < since) continue;
      if (isCounter(e.event)) r[e.event]++;
      const flyer = ["flyer_download", "link_click", "form_open"].includes(e.event) ? (e.detail ?? null) : null;
      tl(istDay(e._creationTime), e.dsaCode, flyer, e.event);
      if (e.detail && e.event === "link_click") fs(e.detail).clicks++;
      if (e.detail && e.event === "form_open") fs(e.detail).opens++;
    }
    for (const l of leads) {
      const r = row(l.dsaCode);
      r.lastLead = later(r.lastLead, l._creationTime);
      if (l._creationTime < since) continue;
      r.leads++;
      if (trackingSince && l._creationTime >= trackingSince) r.leadsTracked++;
      if (l.flyerId) fs(l.flyerId).leads++;
      tl(istDay(l._creationTime), l.dsaCode, l.flyerId ?? null, "lead");
    }
    const flyerList = flyers
      .filter((f) => f._creationTime >= since || flyerStats.has(f.flyerId))
      .map((f) => {
        const s = flyerStats.get(f.flyerId) ?? { clicks: 0, opens: 0, leads: 0 };
        const r = rows.get(f.dsaCode);
        if (r) {
          r.flyer_clicks += s.clicks;
          r.flyer_leads += s.leads;
        }
        return {
          id: f.flyerId, dsaCode: f.dsaCode, name: r?.name ?? "", createdAt: new Date(f._creationTime).toISOString(),
          style: f.style ?? null, headline: f.headline ?? null, callout: f.callout ?? null, cta: f.cta ?? null,
          designation: f.designation ?? null, ...s,
        };
      })
      .sort((a, b) => b.leads - a.leads || b.clicks - a.clicks || b.createdAt.localeCompare(a.createdAt));
    const iso = (x: number | null) => (x !== null ? new Date(x).toISOString() : null);
    return {
      days,
      since: new Date(since).toISOString(),
      until: new Date(until).toISOString(),
      trackingSince: iso(trackingSince),
      rows: [...rows.values()].map((r) => ({ ...r, lastSignIn: iso(r.lastSignIn), lastActive: iso(r.lastActive), lastLead: iso(r.lastLead) })),
      flyers: flyerList,
      timeline: [...timeline].map(([k, n]) => [...(JSON.parse(k) as [string, string, string | null, string]), n] as [string, string, string | null, string, number]),
    };
  },
});

