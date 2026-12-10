// Direct Create Engine: the choices on the form. The look of every graphic comes from the
// NoBroker Loans Master Brand Charter (v1.0 draft): clean, modern fintech presentation, strong
// hierarchy and whitespace, red #D80000 / white / black, gold only as a thin accent, Arimo.
// Claude writes the copy (convex/create.ts); the picture frame carries drawn art (art.ts).
import { AUDIENCE_LINE, type Audience } from "@convex/createve/lib/brand";
import type { ArtId, Copy, CreateFormat } from "@convex/createve/lib/createAi";

export type { ArtId, Audience, Copy };
export type FormatId = CreateFormat;

export const FORMATS: Record<FormatId, { label: string; hint: string; w: number; h: number }> = {
  portrait: { label: "Portrait post", hint: "1080 × 1350 · Instagram, LinkedIn feed", w: 1080, h: 1350 },
  square: { label: "Square post", hint: "1080 × 1080 · Instagram, WhatsApp", w: 1080, h: 1080 },
  story: { label: "Story", hint: "1080 × 1920 · Instagram, WhatsApp status", w: 1080, h: 1920 },
  landscape: { label: "Landscape banner", hint: "1200 × 627 · LinkedIn, X, email", w: 1200, h: 627 },
};

/** The CreateE brief's v1 styles: social posts are minimal; USP posters carry more information. */
export type StyleId = "minimal" | "infographic" | "info";
export const STYLES: Record<StyleId, { label: string; hint: string }> = {
  minimal: { label: "Minimal", hint: "Picture, one message, lots of space" },
  infographic: { label: "Infographic", hint: "Three key points, numbered" },
  info: { label: "Information-heavy", hint: "Headline, detail and key points" },
};

export const ARTS: Record<ArtId, string> = {
  home: "Home",
  city: "City",
  growth: "Growth",
  network: "Network",
  payout: "Payout",
  checklist: "Checklist",
  calendar: "Calendar",
  celebrate: "Celebrate",
  people: "People",
  abstract: "Abstract",
  none: "No picture",
};

export const AUDIENCES: Record<Audience, string> = {
  partners: "Loan Partners (B2B)",
  borrowers: "Borrowers (B2C)",
};

export const PURPOSES = [
  "New lender or product live",
  "Product explainer",
  "Payout or FastPay update",
  "Policy or process update",
  "Event or training",
  "Partner recognition",
  "Festive greeting",
  "Hiring",
  "Announcement",
] as const;

/** The art each purpose starts with, until Claude picks or the person changes it. */
export const PURPOSE_ART: Record<(typeof PURPOSES)[number], ArtId> = {
  "New lender or product live": "network",
  "Product explainer": "home",
  "Payout or FastPay update": "payout",
  "Policy or process update": "checklist",
  "Event or training": "calendar",
  "Partner recognition": "celebrate",
  "Festive greeting": "celebrate",
  Hiring: "people",
  Announcement: "abstract",
};

export function artFor(purpose: string): ArtId {
  return PURPOSE_ART[purpose as (typeof PURPOSES)[number]] ?? "abstract";
}

export type Design = {
  format: FormatId;
  style: StyleId;
  audience: Audience;
  art: ArtId;
  purpose: string;
  brief: string;
  highlight: string;
  label: string;
  headline: string;
  callout: string;
  cta: string;
  points: string[];
  name: string;
  designation: string;
  phone: string;
  link: string;
  disclaimer: string;
};

export function blankDesign(): Design {
  return {
    format: "portrait",
    style: "minimal",
    audience: "partners",
    art: artFor(PURPOSES[0]),
    purpose: PURPOSES[0],
    brief: "",
    highlight: "",
    label: "",
    headline: "",
    callout: "",
    cta: "",
    points: [],
    name: "",
    designation: "",
    phone: "",
    link: "",
    disclaimer: "",
  };
}

/** Puts Claude's first option for each line into the design. */
export function applyCopy(d: Design, c: Copy): Design {
  return {
    ...d,
    highlight: c.highlight[0] ?? d.highlight,
    label: c.label[0] ?? d.label,
    headline: c.headline[0] ?? d.headline,
    callout: c.callout[0] ?? d.callout,
    cta: c.cta[0] ?? d.cta,
    points: c.points.length ? c.points.slice(0, 3) : d.points,
    art: c.art,
  };
}

/** "Mix and match": a random pick among Claude's options. */
export function mixed(d: Design, c: Copy, rand: () => number = Math.random): Design {
  const pick = (xs: string[], fallback: string) => (xs.length ? xs[Math.floor(rand() * xs.length) % xs.length] : fallback);
  return {
    ...d,
    highlight: pick(c.highlight, d.highlight),
    label: pick(c.label, d.label),
    headline: pick(c.headline, d.headline),
    callout: pick(c.callout, d.callout),
    cta: pick(c.cta, d.cta),
  };
}

export function audienceLine(a: Audience): string {
  return AUDIENCE_LINE[a];
}

/** A 10-digit Indian mobile as "+91 98765 43210"; anything else is not printed. */
export function formatPhone(v: string): string {
  const d = String(v || "")
    .replace(/\D/g, "")
    .replace(/^91(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : "";
}

/** Only web links become QR codes. */
export function qrLink(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export function fileName(d: Design): string {
  const slug = (d.headline || d.highlight || "creative")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `nobroker-loans-${d.style}-${d.format}-${slug || "creative"}.png`;
}

/** Sample words for previewing a template. */
export function sampleDesign(format: FormatId): Design {
  return {
    ...blankDesign(),
    format,
    art: "city",
    highlight: "NOW LIVE",
    label: "New lender",
    headline: "Bajaj Housing Finance is now live for LAP in Pune",
    callout: "Log your files with your RM to get started.",
    cta: "Connect with your RM",
    points: ["Loan Against Property", "Pune and Mumbai", "Log files with your RM"],
    name: "Your RM",
    designation: "Relationship Manager",
    phone: "9876543210",
    link: "https://www.nobroker.in/loans",
    disclaimer: "*Subject to lender eligibility.",
  };
}
