/**
 * HTTP endpoints of the hub's Convex backend (https://<deployment>.convex.site).
 *
 * POST /referrals/milestone  (for the separate NB Referrals app, until it is migrated into the hub)
 * Header: Authorization: Bearer <REFERRALS_WEBHOOK_SECRET>
 * Body: { vhKey | vhEmail, partnerRef, partnerName, stage: leads_100|onboarded|business|paid_out,
 *         payoutStage (paid_out only), amount (rupees), reachedAt (ms, optional) }
 * Replies 200 {ok, id, duplicate}; sending the same partner + stage + payoutStage again is safe.
 *
 * POST /referrals/sheet-sync  (Google Sheet control plane for referral leads; see README)
 */
import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { asanaCallback } from "./createve/asanaAuth";

const STAGES = new Set(["leads_100", "onboarded", "business", "paid_out"]);
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const http = httpRouter();

http.route({
  path: "/referrals/milestone",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.REFERRALS_WEBHOOK_SECRET;
    if (!secret) return json(503, { ok: false, error: "not_configured" });
    if (!sameSecret(req.headers.get("Authorization") ?? "", `Bearer ${secret}`)) return json(401, { ok: false, error: "unauthorized" });

    let b: Record<string, unknown>;
    try {
      b = await req.json();
    } catch {
      return json(400, { ok: false, error: "invalid_json" });
    }
    const str = (k: string) => (typeof b[k] === "string" && (b[k] as string).trim() ? (b[k] as string).trim() : undefined);
    const num = (k: string) => (typeof b[k] === "number" && Number.isFinite(b[k]) ? (b[k] as number) : undefined);

    const stage = str("stage");
    const partnerRef = str("partnerRef");
    const partnerName = str("partnerName");
    const problems: string[] = [];
    if (!stage || !STAGES.has(stage)) problems.push("stage must be leads_100, onboarded, business or paid_out");
    if (!partnerRef) problems.push("partnerRef is required");
    if (!partnerName) problems.push("partnerName is required");
    if (!str("vhKey") && !str("vhEmail")) problems.push("vhKey or vhEmail is required");
    if (stage === "paid_out" && !str("payoutStage")) problems.push("payoutStage is required for paid_out");
    if (problems.length) return json(400, { ok: false, error: "invalid", problems });

    const result = await ctx.runMutation(internal.milestones.ingest, {
      vhKey: str("vhKey"),
      vhEmail: str("vhEmail"),
      partnerRef: partnerRef!,
      partnerName: partnerName!,
      stage: stage as "leads_100" | "onboarded" | "business" | "paid_out",
      payoutStage: str("payoutStage"),
      amount: num("amount"),
      reachedAt: num("reachedAt"),
    });
    return json(result.ok ? 200 : 422, result);
  }),
});

// CreateVE: each person connects their own Asana account (OAuth redirect back here).
http.route({ path: "/asana/callback", method: "GET", handler: asanaCallback });

// NB Referrals: the Google Sheet control plane (was /api/internal/sheet-sync on the old app).
// Header x-sync-secret: <SHEET_SYNC_SECRET>. Body {action: pull | snapshot | ack | update | directory_sync, ...}.
http.route({
  path: "/referrals/sheet-sync",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.SHEET_SYNC_SECRET;
    const got = req.headers.get("x-sync-secret") ?? "";
    if (!secret || secret.length < 32 || !sameSecret(got, secret)) return json(401, { error: "Unauthorized" });
    let b: Record<string, unknown>;
    try {
      b = await req.json();
    } catch {
      return json(400, { error: "invalid_json" });
    }
    try {
      switch (b.action) {
        case "pull":
          return json(200, { rows: await ctx.runQuery(internal.referrals.sheet.pull, {}) });
        case "snapshot":
          return json(200, await ctx.runQuery(internal.referrals.sheet.snapshot, { cursor: typeof b.cursor === "string" ? b.cursor : null }));
        case "ack":
          return json(200, await ctx.runMutation(internal.referrals.sheet.ack, { leadId: String(b.leadId ?? ""), version: Number(b.version) }));
        case "update": {
          const obj = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, never>) : undefined);
          const str = (x: unknown) => (typeof x === "string" ? x : undefined);
          const changed = await ctx.runMutation(internal.referrals.sheet.update, {
            leadId: String(b.leadId ?? ""),
            leadStatus: str(b.leadStatus),
            firstFileStatus: str(b.firstFileStatus),
            firstFileAmount: "firstFileAmount" in b ? b.firstFileAmount : undefined,
            payout: str(b.referralPayoutGenerated),
            stageFlags: obj(b.stageFlags),
            sheetExtra: obj(b.sheetExtra),
          });
          return json(200, { ok: true, ...changed });
        }
        case "directory_sync":
          return json(200, { ok: true, statuses: await ctx.runMutation(internal.referrals.sheet.directory, { rows: Array.isArray(b.rows) ? b.rows : [] }) });
        default:
          return json(400, { error: "Unknown action" });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json(400, { error: msg.replace(/^.*ConvexError: /, "").slice(0, 300) });
    }
  }),
});

// NB Catalog: the BA team's Google Sheet pushes the catalog (was Apps Script -> Supabase).
// Header x-sync-secret: <CATALOG_SYNC_SECRET>. Body {action: "upsert", products: [{id, sourceRow, row}]} (500 max
// per call), then {action: "finish", keepIds: [every id in the sheet], metadata}, and {action: "classes", rows:
// [{name, category}]} for the Bank Category tab.
http.route({
  path: "/catalog/sync",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.CATALOG_SYNC_SECRET;
    if (!secret || secret.length < 32 || !sameSecret(req.headers.get("x-sync-secret") ?? "", secret)) return json(401, { error: "Unauthorized" });
    let b: Record<string, unknown>;
    try {
      b = await req.json();
    } catch {
      return json(400, { error: "invalid_json" });
    }
    try {
      if (b.action === "upsert") {
        const products = (Array.isArray(b.products) ? b.products : []).map((p: Record<string, unknown>) => ({
          id: String(p.id ?? ""),
          sourceRow: typeof p.sourceRow === "number" ? p.sourceRow : undefined,
          row: p.row && typeof p.row === "object" ? p.row : p,
        }));
        if (products.some((p) => !p.id)) return json(400, { error: "Every product needs an id" });
        return json(200, { ok: true, ...(await ctx.runMutation(internal.catalog.sync.upsert, { products })) });
      }
      if (b.action === "finish")
        return json(200, {
          ok: true,
          ...(await ctx.runMutation(internal.catalog.sync.finish, {
            keepIds: Array.isArray(b.keepIds) ? b.keepIds.map(String) : [],
            metadata: b.metadata ?? {},
          })),
        });
      if (b.action === "classes")
        return json(200, {
          ok: true,
          ...(await ctx.runMutation(internal.catalog.sync.classes, {
            rows: (Array.isArray(b.rows) ? b.rows : []).map((r: Record<string, unknown>) => ({ name: String(r.name ?? ""), category: String(r.category ?? "") })),
          })),
        });
      return json(400, { error: "Unknown action" });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json(400, { error: msg.replace(/^.*(ConvexError|Uncaught Error): /, "").slice(0, 300) });
    }
  }),
});

export default http;
