// The server-to-server API that NB 360's backend calls (convex/http.ts), and the webhook CreateVE
// sends back. Pure helpers here, so they can be tested without a Convex backend.
import {
  AUDIENCES,
  REQUEST_TYPES,
  STYLES,
  isNobrokerEmail,
  normalizeEmail,
  type Audience,
  type RequestType,
  type Style,
} from "./workflow";

/** Constant-time comparison, so the key can't be guessed one character at a time. */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** True when the Authorization header carries the API key. A missing or short key never matches. */
export function bearerOk(header: string | null, key: string | undefined): boolean {
  if (!key || key.length < 24 || !header) return false;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m !== null && safeEqual(m[1], key);
}

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The webhook signature: HMAC-SHA256 of `${timestamp}.${body}` with the shared secret, as hex.
 * Sent as `X-CreateVE-Signature: sha256=<hex>` with `X-CreateVE-Timestamp: <unix seconds>`.
 */
export async function signWebhook(secret: string, timestamp: number, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `sha256=${hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${body}`)))}`;
}

/** How NB 360 checks a webhook: right signature, and sent within the last five minutes. */
export async function verifyWebhook(
  secret: string,
  timestamp: string | null,
  signature: string | null,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const ts = Number(timestamp);
  if (!signature || !Number.isInteger(ts) || Math.abs(nowSeconds - ts) > 300) return false;
  return safeEqual(await signWebhook(secret, ts, body), signature);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Json = Record<string, unknown>;

function obj(x: unknown, what = "body"): Json {
  if (x === undefined && what !== "body") throw new ApiError(400, `"${what}" is required.`);
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new ApiError(400, `The ${what} must be a JSON object.`);
  return x as Json;
}

function str(o: Json, field: string, required = true): string | undefined {
  const val = o[field];
  if (val === undefined || val === null || val === "") {
    if (required) throw new ApiError(400, `"${field}" is required.`);
    return undefined;
  }
  if (typeof val !== "string") throw new ApiError(400, `"${field}" must be a string.`);
  return val;
}

function oneOf<T extends string>(o: Json, field: string, allowed: readonly T[], required = true): T | undefined {
  const val = str(o, field, required);
  if (val === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(val)) {
    throw new ApiError(400, `"${field}" must be one of: ${allowed.join(", ")}.`);
  }
  return val as T;
}

function files(o: Json): string[] {
  const val = o.files ?? [];
  if (!Array.isArray(val) || val.some((f) => typeof f !== "string")) {
    throw new ApiError(400, `"files" must be a list of Google Drive links.`);
  }
  return val as string[];
}

/** The requester's email, as NB 360 vouches for it. Must be a nobroker.in address. */
export function requesterEmail(raw: string | null | undefined): string {
  if (!raw) throw new ApiError(400, `"requesterEmail" is required.`);
  const email = normalizeEmail(raw);
  if (!isNobrokerEmail(email)) throw new ApiError(400, "The requester must have a nobroker.in email address.");
  return email;
}

export type SubmitArgs = {
  requesterName: string;
  requesterEmail: string;
  requesterVertical?: string;
  title: string;
  type: RequestType;
  style?: Style;
  brief: string;
  purpose: string;
  files: string[];
  audience: Audience;
};

/** POST /api/v1/requests */
export function readSubmit(body: unknown): SubmitArgs {
  const o = obj(body);
  const requester = obj(o.requester, "requester");
  return {
    requesterEmail: requesterEmail(str(requester, "email")),
    requesterName: str(requester, "name")!,
    requesterVertical: str(requester, "vertical", false),
    title: str(o, "title")!,
    type: oneOf(o, "type", REQUEST_TYPES)!,
    style: oneOf(o, "style", STYLES, false),
    brief: str(o, "brief")!,
    purpose: str(o, "purpose")!,
    files: files(o),
    audience: oneOf(o, "audience", AUDIENCES)!,
  };
}

/** POST /api/v1/requests/{code}/revise and /changes */
export function readBriefUpdate(body: unknown): { requesterEmail: string; brief: string; files: string[] } {
  const o = obj(body);
  return { requesterEmail: requesterEmail(str(o, "requesterEmail")), brief: str(o, "brief")!, files: files(o) };
}

/** Splits /api/v1/requests/{code}[/{action}] into its parts. */
export function requestPath(pathname: string): { code: string; action: string | null } | null {
  const m = /^\/api\/v1\/requests\/([A-Za-z0-9_-]{6,32})(?:\/(revise|changes))?\/?$/.exec(pathname);
  return m ? { code: m[1], action: m[2] ?? null } : null;
}
