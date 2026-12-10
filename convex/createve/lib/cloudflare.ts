// Cloudflare Workers AI over its REST API (free plan: a daily allowance that stops when used up,
// no billing). Llama 3.3 70B writes the copy, improves briefs and answers the chat in JSON mode, and
// Markdown conversion reads attachments. Set in the Convex environment:
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN (the "Workers AI" token template)
// Optional: CLOUDFLARE_TEXT_MODEL, and CLOUDFLARE_BASE_URL (a stand-in server in tests).

export const TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export function cloudflareOn(): boolean {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
}

export class CloudflareError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function run(model: string, input: Record<string, unknown>): Promise<unknown> {
  const base = (process.env.CLOUDFLARE_BASE_URL || "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
  const res = await fetch(`${base}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => null)) as { success?: boolean; result?: unknown; errors?: { message?: string }[] } | null;
  if (!res.ok || !body?.success) {
    const msg = body?.errors?.map((e) => e.message).filter(Boolean).join("; ") || res.statusText || "no answer";
    throw new CloudflareError(msg, res.status);
  }
  return body.result;
}

export type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

/** One Llama call that must return JSON matching `schema`. JSON mode isn't guaranteed, so it tries twice. */
export async function textJson(system: string, user: string, schema: Record<string, unknown>): Promise<unknown> {
  return chatJson(
    [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    schema,
  );
}

/** A whole conversation in, JSON matching `schema` out (the Create Engine chat). */
export async function chatJson(messages: ChatTurn[], schema: Record<string, unknown>, maxTokens = 1500): Promise<unknown> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = (await run(process.env.CLOUDFLARE_TEXT_MODEL || TEXT_MODEL, {
        messages,
        response_format: { type: "json_schema", json_schema: schema },
        max_tokens: maxTokens,
        temperature: 0.6,
      })) as { response?: unknown };
      const r = result?.response;
      if (r && typeof r === "object") return r;
      if (typeof r === "string" && r.trim()) return JSON.parse(r.slice(r.indexOf("{"), r.lastIndexOf("}") + 1));
      throw new Error("The model returned nothing.");
    } catch (e) {
      last = e;
      if (e instanceof CloudflareError && (e.status === 401 || e.status === 403 || e.status === 429)) break;
    }
  }
  throw last;
}

/**
 * Cloudflare's Markdown conversion: documents (PDF, Word, Excel, HTML, CSV…) come back as markdown,
 * and images come back described by a vision model. One result per file, in order.
 */
export async function toMarkdown(files: { name: string; blob: Blob }[]): Promise<{ data?: string; error?: string }[]> {
  const base = (process.env.CLOUDFLARE_BASE_URL || "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
  const form = new FormData();
  for (const f of files) form.append("files", f.blob, f.name);
  const res = await fetch(`${base}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/tomarkdown`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
    body: form,
  });
  const body = (await res.json().catch(() => null)) as {
    success?: boolean;
    result?: { format?: string; data?: string; error?: string }[];
    errors?: { message?: string }[];
  } | null;
  if (!res.ok || !body?.success || !Array.isArray(body.result)) {
    const msg = body?.errors?.map((e) => e.message).filter(Boolean).join("; ") || res.statusText || "no answer";
    throw new CloudflareError(msg, res.status);
  }
  return files.map((_, i) => {
    const r = body.result![i];
    if (!r) return { error: "Cloudflare returned nothing for this file." };
    return r.format === "error" || typeof r.data !== "string" ? { error: r.error || "Couldn't read this file." } : { data: r.data };
  });
}

/** The formats the Markdown conversion reads today. */
export async function supportedFormats(): Promise<{ extension: string; mimeType: string }[]> {
  const base = (process.env.CLOUDFLARE_BASE_URL || "https://api.cloudflare.com/client/v4").replace(/\/$/, "");
  const res = await fetch(`${base}/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/tomarkdown/supported`, {
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
  });
  const body = (await res.json().catch(() => null)) as { success?: boolean; result?: { extension?: unknown; mimeType?: unknown }[] } | null;
  if (!res.ok || !body?.success || !Array.isArray(body.result)) throw new CloudflareError("couldn't list formats", res.status);
  return body.result
    .filter((f): f is { extension: string; mimeType: string } => typeof f.extension === "string" && typeof f.mimeType === "string")
    .slice(0, 200);
}

export function friendly(e: unknown): string {
  if (e instanceof CloudflareError) {
    if (e.status === 401 || e.status === 403) return "The Cloudflare token isn't valid. Check CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.";
    if (e.status === 429) return "Today's free Cloudflare allowance is used up. Type the words yourself, or try again tomorrow.";
    return `Cloudflare ${e.status}: ${e.message}`;
  }
  if (e instanceof SyntaxError) return "The AI's answer came back garbled twice. Try again, or type the words yourself.";
  return String((e as Error)?.message ?? e);
}
