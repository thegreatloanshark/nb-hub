// Each person connects their own Asana account (OAuth), so the tasksheet reads and edits Asana as them.
// On when ASANA_CLIENT_ID and ASANA_CLIENT_SECRET are set. The Asana app's redirect URL is
// `${CONVEX_SITE_URL}/asana/callback`. Without them the tasksheet uses the shared ASANA_ACCESS_TOKEN.
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { httpAction, internalMutation, internalQuery, type ActionCtx } from "../_generated/server";
import { getViewer } from "./lib/access";
import { asanaCall, asanaOAuthBase } from "./lib/asanaApi";
import { staffAction, staffMutation, staffQuery } from "./lib/functions";
import { appUrl } from "./lib/routing";

const STATE_TTL = 10 * 60 * 1000;

/**
 * The Asana permissions CreateVE asks for (Asana's granular OAuth scopes). Register the same ones on
 * the Asana app. ASANA_OAUTH_SCOPES overrides them; set it to "default" for an app with Full permissions.
 * - tasks:read, tasks:write: list, read and edit my tasks, and move them between columns
 * - projects:read: project and column (section) names
 * - users:read: who I am and the assignee on a task
 * - workspaces:read: which workspace my tasks are in
 */
export const ASANA_SCOPES = "tasks:read tasks:write projects:read users:read workspaces:read";

function scopes(): string | null {
  const s = (process.env.ASANA_OAUTH_SCOPES ?? ASANA_SCOPES).trim();
  return s === "default" ? null : s;
}

export function asanaOAuthEnabled(): boolean {
  return Boolean(process.env.ASANA_CLIENT_ID && process.env.ASANA_CLIENT_SECRET && process.env.CONVEX_SITE_URL);
}

function redirectUri(): string {
  return `${(process.env.CONVEX_SITE_URL ?? "").replace(/\/$/, "")}/asana/callback`;
}

function randomState(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  data?: { gid?: string; id?: number | string; name?: string; email?: string };
};

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${asanaOAuthBase()}/-/oauth_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: process.env.ASANA_CLIENT_ID!,
      client_secret: process.env.ASANA_CLIENT_SECRET!,
      ...params,
    }),
  });
  const body = (await res.json().catch(() => null)) as (TokenResponse & { error?: string; error_description?: string }) | null;
  if (!res.ok || !body?.access_token) {
    const err = new Error(`Asana ${res.status}: ${body?.error_description ?? body?.error ?? res.statusText}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return body;
}

// ---------- What the app sees ----------

/** Whether per-person Asana is on, and whether I've connected. Never returns tokens. */
export const status = staffQuery({
  args: {},
  handler: async (ctx) => {
    const me = await getViewer(ctx);
    if (!me) return null;
    const c = await ctx.db
      .query("asanaConnections")
      .withIndex("by_person", (q) => q.eq("personId", me._id))
      .unique();
    return {
      oauth: asanaOAuthEnabled(),
      connected: c !== null,
      asanaName: c?.asanaName ?? null,
      asanaEmail: c?.asanaEmail ?? null,
    };
  },
});

/** Starts the connect round trip: returns Asana's consent page to send the browser to. */
export const startConnect = staffMutation({
  args: {},
  handler: async (ctx) => {
    const me = await getViewer(ctx);
    if (!me) throw new ConvexError("You don't have access to CreateVE.");
    if (!asanaOAuthEnabled()) throw new ConvexError("Connecting Asana isn't set up yet. Ask the Brand lead.");
    const old = await ctx.db
      .query("asanaOAuthStates")
      .filter((q) => q.lt(q.field("createdAt"), Date.now() - STATE_TTL))
      .take(50);
    for (const s of old) await ctx.db.delete(s._id);
    const state = randomState();
    await ctx.db.insert("asanaOAuthStates", { state, personId: me._id, createdAt: Date.now() });
    const q = new URLSearchParams({
      client_id: process.env.ASANA_CLIENT_ID!,
      redirect_uri: redirectUri(),
      response_type: "code",
      state,
    });
    const scope = scopes();
    if (scope) q.set("scope", scope);
    return `${asanaOAuthBase()}/-/oauth_authorize?${q}`;
  },
});

/** Disconnects my Asana: revokes the token at Asana and forgets it here. */
export const disconnect = staffAction({
  args: {},
  handler: async (ctx) => {
    const c: Doc<"asanaConnections"> | null = await ctx.runMutation(internal.createve.asanaAuth.removeMine, {});
    if (!c || !asanaOAuthEnabled()) return;
    await fetch(`${asanaOAuthBase()}/-/oauth_revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.ASANA_CLIENT_ID!,
        client_secret: process.env.ASANA_CLIENT_SECRET!,
        token: c.refreshToken,
      }),
    }).catch(() => undefined);
  },
});

export const removeMine = internalMutation({
  args: {},
  handler: async (ctx) => {
    const me = await getViewer(ctx);
    if (!me) throw new ConvexError("You don't have access to CreateVE.");
    const c = await ctx.db
      .query("asanaConnections")
      .withIndex("by_person", (q) => q.eq("personId", me._id))
      .unique();
    if (c) await ctx.db.delete(c._id);
    return c;
  },
});

// ---------- The round trip ----------

export const takeState = internalMutation({
  args: { state: v.string() },
  handler: async (ctx, { state }): Promise<Id<"people"> | null> => {
    const s = await ctx.db
      .query("asanaOAuthStates")
      .withIndex("by_state", (q) => q.eq("state", state))
      .unique();
    if (!s) return null;
    await ctx.db.delete(s._id);
    if (s.createdAt < Date.now() - STATE_TTL) return null;
    const p = await ctx.db.get(s.personId);
    return p && p.active ? p._id : null;
  },
});

export const saveConnection = internalMutation({
  args: {
    personId: v.id("people"),
    accessToken: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
    asanaUserGid: v.string(),
    asanaName: v.optional(v.string()),
    asanaEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const old = await ctx.db
      .query("asanaConnections")
      .withIndex("by_person", (q) => q.eq("personId", args.personId))
      .unique();
    if (old) await ctx.db.delete(old._id);
    await ctx.db.insert("asanaConnections", { ...args, connectedAt: Date.now() });
  },
});

function back(result: "connected" | "error", reason?: string): Response {
  const q = new URLSearchParams({ asana: result });
  if (reason) q.set("reason", reason);
  return new Response(null, { status: 302, headers: { Location: `${appUrl()}/tasks?${q}` } });
}

/** Asana sends the browser here after the person allows (or refuses) access. */
export const asanaCallback = httpAction(async (ctx, req) => {
  const url = new URL(req.url);
  if (!asanaOAuthEnabled()) return back("error", "not_set_up");
  if (url.searchParams.get("error")) return back("error", "refused");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back("error", "missing_code");
  const personId = await ctx.runMutation(internal.createve.asanaAuth.takeState, { state });
  if (!personId) return back("error", "expired");
  try {
    const t = await tokenRequest({ grant_type: "authorization_code", redirect_uri: redirectUri(), code });
    if (!t.refresh_token) return back("error", "no_refresh_token");
    let who = t.data;
    if (!who?.gid) {
      // With granular scopes the token reply may not name the user: ask Asana who this is.
      const me = await asanaCall<{ data: { gid: string; name?: string; email?: string } }>(
        "GET",
        "/users/me?opt_fields=name,email",
        undefined,
        t.access_token,
      ).catch(() => null);
      who = me?.data ?? who;
    }
    const gid = who?.gid ?? (who?.id !== undefined ? String(who.id) : undefined);
    if (!gid) return back("error", "no_user");
    await ctx.runMutation(internal.createve.asanaAuth.saveConnection, {
      personId,
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: Date.now() + t.expires_in * 1000,
      asanaUserGid: gid,
      asanaName: who?.name,
      asanaEmail: who?.email,
    });
    return back("connected");
  } catch (e) {
    console.error("Asana connect failed:", (e as Error).message);
    return back("error", "token");
  }
});

// ---------- Tokens for the tasksheet ----------

export const connectionFor = internalQuery({
  args: { personId: v.id("people") },
  handler: async (ctx, { personId }) =>
    ctx.db
      .query("asanaConnections")
      .withIndex("by_person", (q) => q.eq("personId", personId))
      .unique(),
});

export const saveRefreshed = internalMutation({
  args: { id: v.id("asanaConnections"), accessToken: v.string(), expiresAt: v.number(), refreshToken: v.optional(v.string()) },
  handler: async (ctx, { id, accessToken, expiresAt, refreshToken }) => {
    if (!(await ctx.db.get(id))) return;
    await ctx.db.patch(id, { accessToken, expiresAt, ...(refreshToken ? { refreshToken } : {}) });
  },
});

export const dropConnection = internalMutation({
  args: { id: v.id("asanaConnections") },
  handler: async (ctx, { id }) => {
    if (await ctx.db.get(id)) await ctx.db.delete(id);
  },
});

/**
 * A person's live Asana token and user gid, refreshed when it is about to expire (they last an hour).
 * Null when they haven't connected, or Asana no longer accepts the connection (they then connect again).
 */
export async function asanaTokenFor(
  ctx: ActionCtx,
  personId: Id<"people">,
): Promise<{ token: string; userGid: string } | null> {
  const c: Doc<"asanaConnections"> | null = await ctx.runQuery(internal.createve.asanaAuth.connectionFor, { personId });
  if (!c) return null;
  if (c.expiresAt > Date.now() + 60_000) return { token: c.accessToken, userGid: c.asanaUserGid };
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
    await ctx.runMutation(internal.createve.asanaAuth.saveRefreshed, {
      id: c._id,
      accessToken: t.access_token,
      expiresAt: Date.now() + t.expires_in * 1000,
      refreshToken: t.refresh_token,
    });
    return { token: t.access_token, userGid: c.asanaUserGid };
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 400 || status === 401) {
      await ctx.runMutation(internal.createve.asanaAuth.dropConnection, { id: c._id });
      return null;
    }
    throw new ConvexError(`Couldn't reach Asana: ${(e as Error).message}`);
  }
}
