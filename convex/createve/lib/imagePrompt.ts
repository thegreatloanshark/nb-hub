// Image prompts in the NoBroker Loans brand charter, for image tools outside CreateVE (ChatGPT,
// Gemini, Midjourney, Firefly, Canva and others). CreateVE no longer makes images itself: the
// Create Engine writes the prompt and the person runs it in the tool they prefer.
//
// A prompt comes in two parts, so it works with the other tool's thread memory:
// - brand set-up: the charter, written once at the start of a thread, which the tool then
//   keeps for every image and edit in that thread;
// - the image brief: what this one image is, short enough to send again and again in that thread.
// "New thread" joins both; "Same thread" is the brief alone; follow-ups are one-line tweaks.
// The AI writes the creative parts; this module writes the charter, so the brand never drifts.
// Pure module (no Convex imports): the chat backend, the studio page and the tests all use it.
import { breaksRules, type Audience } from "./brand";
import type { CreateFormat } from "./createAi";

export const PROMPT_FORMATS: CreateFormat[] = ["square", "portrait", "story", "landscape"];
export const MEDIUMS = ["photo", "illustration", "3d", "graphic"] as const;
export type Medium = (typeof MEDIUMS)[number];
export const TEXT_MODES = ["render", "space", "none"] as const;
export type TextMode = (typeof TEXT_MODES)[number];

/** Limits for the words the image tool is asked to set (short lines render cleanly). */
export const TEXT_LIMITS = { headline: 60, subline: 90, cta: 26 } as const;

export type PromptSpec = {
  format: CreateFormat;
  audience: Audience;
  medium: Medium;
  /** What it is for and where it runs, e.g. "Instagram feed post announcing a new partner bank". */
  purpose: string;
  /** The scene: who, where, doing what, and the key props. */
  subject: string;
  /** Framing, camera and where things sit in the frame. */
  composition: string;
  /** Light, colour and feeling. */
  mood: string;
  /** render: set the words below; space: leave room for them to be added later; none: no text. */
  textMode: TextMode;
  headline: string;
  subline: string;
  cta: string;
  /** Extra specifics: wardrobe, props, where the red sits, what to avoid in this one. */
  details: string[];
  /** Build on the image the person attached (they attach it in the other tool too). */
  useReference: boolean;
  /** What to keep from that image. */
  referenceNote: string;
  /** One-line tweaks to send next in the same thread. */
  followUps: string[];
};

export const ASPECT: Record<CreateFormat, { ratio: string; size: string; use: string }> = {
  square: { ratio: "1:1", size: "1080 × 1080 px", use: "square feed post" },
  portrait: { ratio: "4:5", size: "1080 × 1350 px", use: "portrait feed post" },
  story: { ratio: "9:16", size: "1080 × 1920 px", use: "story or reel cover" },
  landscape: { ratio: "16:9", size: "1920 × 1080 px", use: "LinkedIn, YouTube or slide visual" },
};

const MEDIUM_LINE: Record<Medium, string> = {
  photo: "a realistic editorial photograph",
  illustration: "a clean, modern flat illustration",
  "3d": "a soft, minimal 3D render",
  graphic: "a clean editorial social graphic",
};

/** How each audience should feel, in picture terms (from the charter's audience direction). */
const AUDIENCE_LOOK: Record<Audience, string> = {
  partners:
    "Loan Partners and DSAs (B2B). Show business momentum and confidence: Indian professionals at work, modern offices, client meetings, a phone or laptop in use. Feeling: confidence, momentum, financial flexibility.",
  borrowers:
    "Home buyers and loan customers (B2C). Show relief and reassurance: Indian families and individuals at home or at a new home, everyday life, calm and unhurried. Feeling: relief, convenience, confidence. Never show paperwork stress or people chasing files.",
};

/** The charter, written for an image tool. Sent once at the start of a thread. */
export function brandSetup(): string {
  return [
    "You are designing images for NoBroker Loans, a home loan and loan services brand in India. Follow these brand rules for every image in this conversation, including every follow-up and edit, unless I say otherwise.",
    "",
    "1. Name: always \"NoBroker Loans\", exactly. Never \"NB Loans\" or \"NoBroker\" alone.",
    "2. Colour: mostly white and generous empty space. NoBroker red #D80000 is the one strong accent (a word, a button, a thin band, a detail in the scene), never a red-washed frame. Black #111111 for text. Gold #FFD700 only as a small thin line. Pale pink #FFF1F2 is allowed as a soft background tone. Photo tones warm and neutral; no other strong colours, no neon, no heavy gradients.",
    "3. Type (only for words I give you): a clean bold sans-serif like Arimo or Arial, left-aligned, generous spacing, the main line bold. Spell every word exactly as I write it and add no other words, letters or numbers.",
    "4. Logo: never draw, invent or imitate the NoBroker Loans logo or any other logo. Keep the top-left corner (about a quarter of the width, a tenth of the height) clear and quiet: the approved logo is placed there afterwards.",
    "5. Look: premium, calm and credible, modern and uncluttered. One clear focal point. Realistic India: modern Indian homes, offices and streets, Indian people of varied ages, natural light, soft depth of field, real expressions, not posed stock-photo smiles.",
    "6. Never show: currency notes, coins, cheques or piles of money; bank, NBFC or other brand logos and names; signboards, screens or documents with readable writing; watermarks; clichés such as handshakes over cash, thumbs-up, giant keys or rockets; exaggerated emotion; clutter.",
    "7. Tone: reassuring and confident, never hype. No \"guaranteed\", \"best\", \"fastest\", \"lowest\", \"No. 1\", no exclamation marks, and no promise of loan approval.",
    "8. Consistency: keep one look across all images in this conversation (light, colour, type and layout), so they read as one series. When I ask for a change, change only that and keep everything else.",
  ].join("\n");
}

/** Sent alone at the start of a thread, before the first brief. */
export function brandSetupMessage(): string {
  return `${brandSetup()}\n\nReply "Ready" and wait for my first image brief.`;
}

function words(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** The brief for one image. In a thread that has the brand set-up, it can be sent on its own. */
export function imageBrief(p: PromptSpec): string {
  const a = ASPECT[p.format];
  const out: string[] = [
    `Create ${MEDIUM_LINE[p.medium]} for NoBroker Loans, following the brand rules in this conversation.`,
    "",
    `Format: ${a.ratio} (${a.size}), ${p.purpose ? words(p.purpose) : a.use}.`,
    `Audience: ${AUDIENCE_LOOK[p.audience]}`,
  ];
  if (p.subject) out.push(`Scene: ${words(p.subject)}`);
  const layout = [p.composition && words(p.composition).replace(/\.$/, "")];
  layout.push("keep the top-left corner clear for the logo");
  if (p.textMode === "space") layout.push("leave a clean, quiet area for a headline and a button to be added later");
  out.push(`Composition: ${layout.filter(Boolean).join("; ")}.`);
  if (p.mood) out.push(`Light and mood: ${words(p.mood)}`);
  if (p.details.length) out.push("Details:", ...p.details.map((d) => `- ${words(d)}`));
  if (p.useReference) {
    out.push(
      `Reference: use the image I've attached as the starting point${p.referenceNote ? `: ${words(p.referenceNote).replace(/\.$/, "")}` : ""}. Keep its people and setting recognisable and apply the brand rules to it.`,
    );
  }
  if (p.textMode === "render" && (p.headline || p.subline || p.cta)) {
    out.push("Text on the image: set exactly these words and nothing else.");
    if (p.headline) out.push(`- Headline, bold, black with the key word in red #D80000: "${p.headline}"`);
    if (p.subline) out.push(`- Supporting line, regular weight, dark grey, under the headline: "${p.subline}"`);
    if (p.cta) out.push(`- Button: white text on a red #D80000 rounded button: "${p.cta}"`);
  } else {
    out.push("Text: no words, letters or numbers anywhere in the image.");
  }
  return out.join("\n");
}

/** Everything in one message, for a new thread or a tool without thread memory. */
export function fullPrompt(p: PromptSpec): string {
  return `${brandSetup()}\n\n---\n\nNow the image.\n\n${imageBrief(p)}`;
}

export type PromptPack = { full: string; brief: string; setup: string; followUps: string[] };

export function promptPack(p: PromptSpec): PromptPack {
  return { full: fullPrompt(p), brief: imageBrief(p), setup: brandSetupMessage(), followUps: p.followUps };
}

// ---------- Checking what the AI wrote ----------

function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const s = words(v).replace(/^["'“”]+|["'“”]+$/g, "");
  if (!s || breaksRules(s)) return "";
  return s.slice(0, max);
}

/** Descriptions may not name the brand wrongly, promise anything, or ask for logos or money. */
function description(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const s = words(v).replace(/!/g, ".").replace(/\bNB Loans\b/g, "NoBroker Loans");
  return /guarantee|currency notes?|rupee notes?|\blogo of\b/i.test(s) ? "" : s.slice(0, max);
}

export function cleanPrompt(raw: unknown): PromptSpec {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d);
  const list = (v: unknown, n: number, max: number, f: (x: unknown, m: number) => string) =>
    (Array.isArray(v) ? v : []).map((x) => f(x, max)).filter(Boolean).slice(0, n);
  const spec: PromptSpec = {
    format: pick(r.format, PROMPT_FORMATS, "square"),
    audience: pick(r.audience, ["partners", "borrowers"] as const, "partners"),
    medium: pick(r.medium, MEDIUMS, "photo"),
    purpose: description(r.purpose, 160),
    subject: description(r.subject, 700),
    composition: description(r.composition, 400),
    mood: description(r.mood, 300),
    textMode: pick(r.text_mode ?? r.textMode, TEXT_MODES, "render"),
    headline: text(r.headline, TEXT_LIMITS.headline),
    subline: text(r.subline, TEXT_LIMITS.subline),
    cta: text(r.cta, TEXT_LIMITS.cta),
    details: list(r.details, 6, 200, description),
    useReference: (r.use_reference ?? r.useReference) === true,
    referenceNote: description(r.reference_note ?? r.referenceNote, 240),
    followUps: list(r.follow_ups ?? r.followUps, 4, 160, description),
  };
  // Nothing to set: don't ask the tool for text.
  if (spec.textMode === "render" && !spec.headline && !spec.subline && !spec.cta) spec.textMode = "space";
  return spec;
}

/** How an earlier prompt is shown to the model in the history, so follow-ups can change it. */
export function describePrompt(p: PromptSpec): string {
  return [
    `[Image prompt written: ${p.format}, ${p.medium}, for ${p.audience}, text ${p.textMode}`,
    p.purpose && `purpose: ${p.purpose}`,
    p.subject && `scene: ${p.subject}`,
    p.composition && `composition: ${p.composition}`,
    p.mood && `mood: ${p.mood}`,
    p.headline && `headline "${p.headline}"`,
    p.subline && `subline "${p.subline}"`,
    p.cta && `cta "${p.cta}"`,
    p.details.length ? `details: ${p.details.join("; ")}` : "",
    p.useReference ? `builds on the attached image${p.referenceNote ? ` (${p.referenceNote})` : ""}` : "",
  ]
    .filter(Boolean)
    .join("; ")
    .concat("]");
}

