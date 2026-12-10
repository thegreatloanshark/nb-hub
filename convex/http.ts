/**
 * HTTP endpoints of the hub's Convex backend (https://<deployment>.convex.site).
 *
 * POST /referrals/milestone  (for the separate NB Referrals app, until it is migrated into the hub)
 * Header: Authorization: Bearer <REFERRALS_WEBHOOK_SECRET>
 * Body: { vhKey | vhEmail, partnerRef, partnerName, stage: leads_100|onboarded|business|paid_out,
 *         payoutStage (paid_out only), amount (rupees), reachedAt (ms, optional) }
 * Replies 200 {ok, id, duplicate}; sending the same partner + stage + payoutStage again is safe.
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

export default http;
