// The Create Engine chat: a ChatGPT-like assistant for the Brand team that writes image prompts.
// CreateVE doesn't make images. When someone asks for one, the model fills a PromptSpec (scene,
// composition, mood, the exact words) and imagePrompt.ts wraps it in the brand charter, so the
// person can run it in ChatGPT, Gemini or any image tool and get an on-brand result.
// Pure module (no Convex imports) so it can be unit tested.
import { AUDIENCE_BRIEF, BRAND_RULES } from "./brand";
import { MEDIUMS, PROMPT_FORMATS, TEXT_LIMITS, TEXT_MODES, cleanPrompt, type PromptSpec } from "./imagePrompt";

// ---------- Attachments ----------

export const MAX_ATTACHMENTS = 5;
export const IMAGE_MAX = 10_000_000;
export const DOCUMENT_MAX = 20_000_000;

export type Format = { extension: string; mimeType: string };

/**
 * Every format Cloudflare's Markdown conversion reads (developers.cloudflare.com, Workers AI >
 * Markdown conversion > Supported formats). The live list is fetched daily from Cloudflare
 * (chat.refreshFormats) and added to this one, so new formats work without a release.
 */
export const CLOUDFLARE_FORMATS: Format[] = [
  { extension: ".pdf", mimeType: "application/pdf" },
  { extension: ".jpeg", mimeType: "image/jpeg" },
  { extension: ".jpg", mimeType: "image/jpeg" },
  { extension: ".png", mimeType: "image/png" },
  { extension: ".webp", mimeType: "image/webp" },
  { extension: ".svg", mimeType: "image/svg+xml" },
  { extension: ".gif", mimeType: "image/gif" },
  { extension: ".bmp", mimeType: "image/bmp" },
  { extension: ".html", mimeType: "text/html" },
  { extension: ".htm", mimeType: "text/html" },
  { extension: ".xml", mimeType: "application/xml" },
  { extension: ".xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  { extension: ".xlsm", mimeType: "application/vnd.ms-excel.sheet.macroenabled.12" },
  { extension: ".xlsb", mimeType: "application/vnd.ms-excel.sheet.binary.macroenabled.12" },
  { extension: ".xls", mimeType: "application/vnd.ms-excel" },
  { extension: ".et", mimeType: "application/vnd.ms-excel" },
  { extension: ".docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  { extension: ".ods", mimeType: "application/vnd.oasis.opendocument.spreadsheet" },
  { extension: ".odt", mimeType: "application/vnd.oasis.opendocument.text" },
  { extension: ".csv", mimeType: "text/csv" },
  { extension: ".numbers", mimeType: "application/vnd.apple.numbers" },
];

/** Plain text CreateVE reads itself (Cloudflare isn't needed for these). */
export const TEXT_FORMATS: Format[] = [
  { extension: ".txt", mimeType: "text/plain" },
  { extension: ".md", mimeType: "text/markdown" },
  { extension: ".markdown", mimeType: "text/markdown" },
];

/** The built-in list plus Cloudflare's live one, without repeats. */
export function mergeFormats(live: Format[] = []): Format[] {
  const seen = new Set<string>();
  const out: Format[] = [];
  for (const f of [...CLOUDFLARE_FORMATS, ...live, ...TEXT_FORMATS]) {
    const ext = f.extension.toLowerCase().startsWith(".") ? f.extension.toLowerCase() : `.${f.extension.toLowerCase()}`;
    const key = `${ext} ${f.mimeType.toLowerCase()}`;
    if (!ext || ext.length > 12 || !f.mimeType || seen.has(key)) continue;
    seen.add(key);
    out.push({ extension: ext, mimeType: f.mimeType.toLowerCase() });
  }
  return out;
}

/** What the file picker offers: every extension and MIME type. */
export function acceptOf(formats: Format[]): string {
  return [...new Set(formats.flatMap((f) => [f.extension, f.mimeType]))].join(",");
}

/** A short list of the extensions, for messages. */
export function formatNames(formats: Format[]): string {
  return [...new Set(formats.map((f) => f.extension.slice(1).toUpperCase()))].join(", ");
}

export type AttachmentKind = "image" | "document";
export type Attachment = { name: string; mimeType: string; size: number; kind: AttachmentKind; text?: string; error?: string };

/**
 * The file's type, by its extension first (browsers often send an empty or generic type for
 * .md, .csv, .numbers and Office files), else the type it came with. Null if not supported.
 */
export function typeOf(name: string, mimeType: string, formats: Format[] = mergeFormats()): string | null {
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  const byExt = formats.find((f) => f.extension === ext);
  if (byExt) return byExt.mimeType;
  const type = mimeType.toLowerCase().split(";")[0].trim();
  return formats.some((f) => f.mimeType === type) ? type : null;
}

/** Whether a file can be attached; an error message if not. */
export function checkAttachment(
  f: { name: string; mimeType: string; size: number },
  formats: Format[] = mergeFormats(),
): { ok: true; kind: AttachmentKind; mimeType: string } | { ok: false; error: string } {
  const type = typeOf(f.name, f.mimeType, formats);
  if (!type) return { ok: false, error: `${f.name}: this type of file can't be read. Attach ${formatNames(formats)}.` };
  const kind: AttachmentKind = type.startsWith("image/") ? "image" : "document";
  const max = kind === "image" ? IMAGE_MAX : DOCUMENT_MAX;
  if (f.size > max) return { ok: false, error: `${f.name}: ${kind === "image" ? "images" : "documents"} must be under ${max / 1_000_000} MB.` };
  return { ok: true, kind, mimeType: type };
}

/** Text files are read directly; everything else goes through Cloudflare's Markdown conversion. */
export function readsAsText(mimeType: string): boolean {
  return mimeType === "text/plain" || mimeType === "text/markdown";
}

const DOC_CHARS = 10_000;
const IMAGE_CHARS = 1_500;

/**
 * How attachments are shown to the model. Recent ones carry what was read from them (documents
 * cut to fit the context window); older ones only their names.
 */
export function attachmentContext(list: Attachment[], full: boolean): string {
  return list
    .map((a) => {
      const label = a.kind === "image" ? `Attached image "${a.name}"` : `Attached document "${a.name}"`;
      if (!full) return `[${label}, shared earlier]`;
      if (a.error || !a.text) return `[${label}: it couldn't be read${a.error ? ` (${a.error})` : ""}]`;
      const max = a.kind === "image" ? IMAGE_CHARS : DOC_CHARS;
      const body = a.text.length > max ? `${a.text.slice(0, max)}\n…(cut: the rest of the document isn't shown)` : a.text;
      return a.kind === "image" ? `[${label}. What it shows: ${body}]` : `[${label}. Its content:\n${body}\n(end of "${a.name}")]`;
    })
    .join("\n");
}

export type ChatReply = { reply: string; prompt: PromptSpec | null };

export const CHAT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "prompt"],
  properties: {
    reply: { type: "string", description: "Your answer to the person, in plain text with light markdown (**bold**, - bullets)." },
    prompt: {
      type: "object",
      additionalProperties: false,
      required: [
        "make", "format", "audience", "medium", "purpose", "subject", "composition", "mood",
        "text_mode", "headline", "subline", "cta", "details", "use_reference", "reference_note", "follow_ups",
      ],
      properties: {
        make: { type: "boolean", description: "true only when the person wants an image, graphic, creative, poster or visual, or a change to the last image prompt." },
        format: { type: "string", enum: PROMPT_FORMATS },
        audience: { type: "string", enum: ["partners", "borrowers"] },
        medium: { type: "string", enum: [...MEDIUMS] },
        purpose: { type: "string" },
        subject: { type: "string" },
        composition: { type: "string" },
        mood: { type: "string" },
        text_mode: { type: "string", enum: [...TEXT_MODES] },
        headline: { type: "string" },
        subline: { type: "string" },
        cta: { type: "string" },
        details: { type: "array", items: { type: "string" } },
        use_reference: { type: "boolean" },
        reference_note: { type: "string" },
        follow_ups: { type: "array", items: { type: "string" } },
      },
    },
  },
} as const;

export function chatSystemPrompt(): string {
  return [
    "You are the NoBroker Loans Create Engine, a helpful assistant for the NoBroker Loans Brand and Marketing team in India (home loans, loan against property, balance transfer, partner banks and NBFCs, DSA / Loan Partners).",
    "Talk like a helpful colleague: answer questions, brainstorm, write captions, posts, emails, scripts and campaign ideas, and give feedback. Keep answers focused; use short paragraphs and - bullets where they help.",
    "",
    "Images: you don't make images. You write the image prompt the person runs in their image tool (ChatGPT, Gemini, Midjourney, Firefly, Canva). The app wraps your prompt in the NoBroker Loans brand charter (colours, type, logo space, photo style, things never to show), so don't repeat those rules; spend your words on what makes this image specific and striking.",
    "When the person asks for an image, graphic, creative, poster, banner, post visual, thumbnail or similar, or to change the last image prompt, set prompt.make to true and fill prompt like a senior art director writing for a top image model:",
    "- format: square (1:1 feed post, the default), portrait (4:5), story (9:16 stories and reels), landscape (16:9 LinkedIn, YouTube, slides). Follow what the person names.",
    "- audience: partners (Loan Partners, DSAs, B2B) or borrowers (B2C). Infer it; default partners.",
    "- medium: photo (the default), illustration, 3d or graphic (an editorial social graphic with type as the hero).",
    "- purpose: what it is for and where it runs, one line (\"Instagram post announcing FastPay payouts to Loan Partners\").",
    "- subject: the scene in two to four concrete sentences: who (age, attire, expression), where (a specific Indian setting), doing what, and the key props. One clear focal point that carries the message. Visual metaphors over literal ones; avoid clichés.",
    "- composition: camera and framing (shot size, angle, lens feel such as 35mm or 85mm), where the subject sits, and where the empty space is for the words.",
    "- mood: light (time of day, direction, softness), colour temperature, and the feeling, in one or two sentences. Say where the single red #D80000 accent lives in the scene if it helps (a saree border, a mug, a folder).",
    `- text_mode: render (the tool sets the words; the default for a finished creative), space (leave room; the words are added later in CreateVE's studio or Canva), none (a pure photo or background). Use space when the person wants a background or a photo only.`,
    `- headline: at most ${TEXT_LIMITS.headline} characters, ideally 3 to 7 words. subline: optional, at most ${TEXT_LIMITS.subline} characters. cta: optional, 1 to 4 words, at most ${TEXT_LIMITS.cta} characters. Fewer words render better. Leave them empty for none.`,
    "- details: up to 6 specifics that lift the result (wardrobe, props, textures, background elements, what to keep out of this one).",
    "- use_reference: true when the person attached or pasted an image and wants it used or matched; reference_note says what to keep from it (the people, the setting, the pose, the layout).",
    "- follow_ups: 3 short tweaks the person can send next in the same image-tool thread, written as instructions to that tool (\"Make it golden hour and move her slightly left\", \"Same scene, 9:16 for stories\").",
    "When you write a prompt, keep reply short: one or two sentences on the idea, how to run it (\"New thread\" pastes everything; in a thread that already has the brand set-up, \"Same thread\" is enough), and if a reference image is used, remind them to attach it in the tool. Don't repeat the prompt in the reply.",
    "Follow-ups: when the person asks to change the last prompt (\"warmer\", \"make it a story\", \"different scene\"), write the whole prompt again with that change and keep everything else the same, so it stays consistent.",
    "When the person did not ask for an image, set prompt.make to false and leave the prompt fields empty.",
    "If a request is missing a fact the words need (a rate, a date, a lender), don't invent it: leave it out of the text and ask in the reply.",
    "",
    "Attachments: people can attach or paste images and documents (PDF, Word, Excel, OpenDocument, Numbers, CSV, HTML, XML, text). You see them as [Attached image ...] with a description of what it shows, or [Attached document ...] with its content. Use them: summarise, answer questions, pull facts for copy, turn a brief into an image prompt, or build on an attached photo. Only use facts that are in them; never invent missing ones. If an attachment couldn't be read, say so.",
    "",
    "Brand rules for everything you write (replies and the words on images):",
    ...BRAND_RULES.map((r) => `- ${r}`),
    "Audience direction:",
    ...AUDIENCE_BRIEF.partners.map((r) => `- Partners: ${r}`),
    ...AUDIENCE_BRIEF.borrowers.map((r) => `- Borrowers: ${r}`),
    "",
    "Answer with JSON only.",
  ].join("\n");
}

/** Checks the model's answer: lengths, allowed values and the brand rules. */
export function cleanChat(raw: unknown): ChatReply {
  const r = (raw ?? {}) as Record<string, unknown>;
  const reply = typeof r.reply === "string" ? r.reply.trim().slice(0, 6000) : "";
  const p = (r.prompt ?? null) as Record<string, unknown> | null;
  if (!p || p.make !== true) return { reply, prompt: null };
  const prompt = cleanPrompt(p);
  if (!prompt.subject && !prompt.headline) return { reply: reply || "I couldn't write that image prompt within the brand rules. Try rewording.", prompt: null };
  return { reply: reply || "Here's the image prompt.", prompt };
}

/** A short title for a new chat, from the first message. */
export function chatTitle(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 48 ? `${t.slice(0, 47).trimEnd()}…` : t || "New chat";
}
