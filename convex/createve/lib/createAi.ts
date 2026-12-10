// AI for the Direct Create Engine (Cloudflare Workers AI): the prompts, the shape of the copy it
// returns, the picture prompt, and the checks applied to all of them. Pure module (no Convex imports) so it can be unit tested.
import { AUDIENCE_BRIEF, AUDIENCE_LABEL, BRAND_RULES, breaksRules, type Audience } from "./brand";

export type CreateFormat = "square" | "portrait" | "story" | "landscape";

/** The drawn art for the picture frame (src/lib/create/art.ts), and what each suits. */
export const ART: Record<ArtId, string> = {
  home: "a house with a key: home loans, buying a home",
  city: "a city skyline with a map pin: loan against property, a lender live in named cities",
  growth: "rising bars with an arrow: partner growth, business, results",
  network: "a connected network around a hub: lenders and partners together, new lender tie-ups",
  payout: "a rupee medallion with coins: payouts, FastPay, earnings",
  checklist: "a document with ticks: policy, process, documents, eligibility",
  calendar: "a calendar with a marked date: events, training, deadlines",
  celebrate: "a ribbon medal with rays: recognition, milestones, festive greetings",
  people: "three people: hiring, teams, the people behind the work",
  abstract: "bold abstract curves: general announcements",
  none: "no picture, just the big line on pale pink",
};
export type ArtId =
  | "home"
  | "city"
  | "growth"
  | "network"
  | "payout"
  | "checklist"
  | "calendar"
  | "celebrate"
  | "people"
  | "abstract"
  | "none";
export const ART_IDS = Object.keys({
  home: 1, city: 1, growth: 1, network: 1, payout: 1, checklist: 1, calendar: 1, celebrate: 1, people: 1, abstract: 1, none: 1,
} satisfies Record<ArtId, 1>) as ArtId[];

export const LIMITS = { highlight: 24, label: 36, headline: 80, callout: 110, cta: 26, points: 60 } as const;
export type CopyField = keyof typeof LIMITS;
export const COPY_FIELDS = Object.keys(LIMITS) as CopyField[];

export type Copy = Record<CopyField, string[]> & { art: ArtId; scene: string };

/** JSON schema for the copy (JSON mode). */
export const COPY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...COPY_FIELDS, "art", "scene"],
  properties: {
    ...Object.fromEntries(
      COPY_FIELDS.map((f) => [
        f,
        {
          type: "array",
          items: { type: "string" },
          description: f === "points" ? `3 key points, each at most ${LIMITS.points} characters` : `3 options, each at most ${LIMITS[f]} characters`,
        },
      ]),
    ),
    art: { type: "string", enum: ART_IDS.filter((a) => a !== "none"), description: "The drawn art that suits the message best." },
    scene: { type: "string", description: "One sentence describing a realistic photograph for the picture frame, at most 200 characters." },
  },
} as const;

export function copySystemPrompt(): string {
  return [
    "You write copy for NoBroker Loans social media graphics (home loans, loan against property, balance transfer, partner banks, DSA partners in India).",
    "Return three distinct options for each line of the graphic, and pick the drawn art for its picture frame.",
    `- highlight: the big line, 1 to 3 words, upper case, at most ${LIMITS.highlight} characters.`,
    `- label: a short kicker above it, upper case, at most ${LIMITS.label} characters.`,
    `- headline: at most ${LIMITS.headline} characters.`,
    `- callout: one supporting sentence, at most ${LIMITS.callout} characters.`,
    `- cta: a button, 1 to 4 words, at most ${LIMITS.cta} characters.`,
    `- points: exactly 3 key points for an infographic (one set, not options), each at most ${LIMITS.points} characters, parallel in form.`,
    "- art: the one drawn illustration that suits the message best:",
    ...ART_IDS.filter((a) => a !== "none").map((a) => `  - ${a}: ${ART[a]}`),
    "- scene: one sentence describing a realistic, calm photograph that suits the message (a place, people or an object in India). No text, signs, logos, documents with writing or money notes in it.",
    "Answer with JSON only.",
    "Brand rules (must follow):",
    ...BRAND_RULES.map((r) => `- ${r}`),
  ].join("\n");
}

export function copyUserPrompt(p: { brief: string; purpose: string; audience: Audience }): string {
  return [
    `Purpose: ${p.purpose}`,
    `Audience: ${AUDIENCE_LABEL[p.audience]}`,
    ...AUDIENCE_BRIEF[p.audience],
    `Brief: ${p.brief.trim()}`,
  ].join("\n");
}

/** Trims, de-duplicates, enforces lengths and the brand rules; up to 3 options per line. */
export function cleanCopy(raw: unknown): Copy {
  const r = (raw ?? {}) as Record<string, unknown>;
  const art = typeof r.art === "string" && (ART_IDS as string[]).includes(r.art) ? (r.art as ArtId) : "abstract";
  const scene = typeof r.scene === "string" ? r.scene.replace(/\s+/g, " ").trim().slice(0, 240) : "";
  const out = { art, scene: breaksRules(scene) ? "" : scene } as Copy;
  for (const f of COPY_FIELDS) {
    const list = Array.isArray(r[f]) ? (r[f] as unknown[]) : [];
    const seen = new Set<string>();
    out[f] = [];
    for (const item of list) {
      if (typeof item !== "string") continue;
      let s = item.replace(/\s+/g, " ").trim().replace(/^["']|["']$/g, "");
      if (f === "highlight" || f === "label") s = s.toUpperCase();
      if (!s || s.length > LIMITS[f] + 8 || breaksRules(s) || seen.has(s.toLowerCase())) continue;
      seen.add(s.toLowerCase());
      out[f].push(s.slice(0, LIMITS[f] + 8));
      if (out[f].length === 3) break;
    }
  }
  return out;
}

// ---------- Prompt improver ----------

export const POLISH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["brief", "notes"],
  properties: {
    brief: { type: "string", description: "The improved brief, at most 500 characters." },
    notes: { type: "array", items: { type: "string" }, description: "Up to 3 short notes on what changed and why." },
  },
} as const;

export function polishSystemPrompt(output: string): string {
  return [
    `You improve rough briefs for NoBroker Loans ${output}s before they are generated. Layouts are fixed by the brand; do not describe layout, fonts or colours.`,
    "Rewrite the brief so it is clear and complete: the audience, the one message, the key facts given, the action wanted, and anything that must not be said.",
    "Keep every fact from the original exactly (names, numbers, dates, lenders, places). Never add facts, numbers, rates, lenders or offers that are not there.",
    "Where the original breaks a brand rule, rewrite it to comply and say so in the notes. Where a fact is missing that the graphic needs, say so in the notes instead of inventing it.",
    "Answer with JSON only.",
    "Brand rules:",
    ...BRAND_RULES.map((r) => `- ${r}`),
  ].join("\n");
}

export function polishUserPrompt(p: { brief: string; purpose: string; audience: Audience }): string {
  return copyUserPrompt(p);
}

export function cleanPolish(raw: unknown): { brief: string; notes: string[] } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const brief = typeof r.brief === "string" ? r.brief.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  const notes = Array.isArray(r.notes)
    ? (r.notes as unknown[]).filter((n): n is string => typeof n === "string" && n.trim().length > 0).map((n) => n.trim().slice(0, 200)).slice(0, 3)
    : [];
  return { brief, notes };
}

// ---------- Picture prompt ----------

/**
 * The charter's imagery direction (section 13: realistic imagery, clean and modern, Indian context),
 * wrapped around the scene the model chose or the brief. The renderer crops it into the frame.
 */
