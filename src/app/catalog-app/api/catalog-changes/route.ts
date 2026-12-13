import { api } from "@convex/_generated/api";
import type { ConvexHttpClient } from "convex/browser";
import { buildChangeLogPdf } from "@/server/catalog/change-log-pdf";
import { convexAsUser, convexMessage, isAccessError, json } from "@/server/convexAsUser";

// POST /catalog-app/api/catalog-changes { mode?, since?, days?, before?, from?, to?, report?, fingerprint? }
// Same modes and answers as the old catalog's /api/catalog-changes, reading the hub's change log:
//   summary (anyone with NB Catalog), log / pdf / verify (people with catalogChangeLog, and hub admins).

export const runtime = "nodejs";

type Raw = {
  id: number; changed_at: string; op: "INSERT" | "UPDATE" | "DELETE"; product_id: string; changed_fields: string[];
  old_row: Record<string, unknown> | null; new_row: Record<string, unknown> | null; prev_hash: string; row_hash: string;
};
const COLUMNS = ["institutionName", "code", "grossNet", "productType", "variant", "payoutTimeline", "applicableCities",
  "conditions", "distilledConditions", "loginProcess", "paymentType", "topSlabLoanVal", "payoutT1", "payoutCapping",
  "clawback", "catalogDirective"];
const IGNORE = new Set(["id", "sourceRow", "productGroup"]);
const EXCLUDED = /(?:not\s+to|do\s+not)\s+include\s+in\s+catalog/i;
const MAX_DAYS = 366, LOG_PAGE = 200, PDF_MAX = 5000, DAY = 864e5;

const visible = (row: Record<string, unknown> | null) => !!row && !Object.values(row).some((v) => typeof v === "string" && EXCLUDED.test(v));
const pick = (row: Record<string, unknown> | null) => {
  const o: Record<string, unknown> = {};
  if (row) COLUMNS.forEach((k) => { if (row[k] !== undefined) o[k] = row[k] ?? ""; });
  return o;
};
const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim();
const label = (row: Record<string, unknown>) => ({
  bank: String(row.institutionName || ""), code: String(row.code || ""), product: String(row.productType || ""), variant: String(row.variant || ""),
});
const daysOf = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(MAX_DAYS, Math.floor(Number(v)))) : 30);
const wholeNumber = (v: unknown) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

async function summary(c: ConvexHttpClient, body: Record<string, unknown>, now: Date) {
  let since = new Date(typeof body.since === "string" ? body.since : "");
  if (isNaN(+since)) since = new Date(+now - 30 * DAY);
  const floor = new Date(+now - MAX_DAYS * DAY);
  if (since < floor) since = floor;
  if (since > now) since = now;
  const { rows, trackingSince, truncated } = await c.query(api.catalog.data.changesSince, { sinceMs: +since });
  const byId = new Map<string, { id: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; at: string }>();
  for (const r of rows as Raw[]) {
    let e = byId.get(r.product_id);
    if (!e) { e = { id: r.product_id, before: r.op === "INSERT" ? null : r.old_row, after: null, at: r.changed_at }; byId.set(r.product_id, e); }
    e.after = r.op === "DELETE" ? null : r.new_row;
    e.at = r.changed_at;
  }
  const changes: Record<string, unknown>[] = [];
  for (const e of byId.values()) {
    const was = visible(e.before) ? e.before : null, is = visible(e.after) ? e.after : null;
    if (!was && !is) continue;
    const base = { id: e.id, at: e.at, ...label((is || was)!) };
    if (!was) { changes.push({ ...base, type: "added", after: pick(is) }); continue; }
    if (!is) { changes.push({ ...base, type: "removed", before: pick(was) }); continue; }
    const fields = COLUMNS.filter((k) => !IGNORE.has(k) && !same(was[k], is[k]));
    if (!fields.length) continue;
    const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
    fields.forEach((k) => { before[k] = was[k] ?? ""; after[k] = is[k] ?? ""; });
    changes.push({ ...base, type: "updated", fields, before, after });
  }
  const s = (x: Record<string, unknown>, k: string) => String(x[k] ?? "");
  changes.sort((a, b) => s(a, "bank").localeCompare(s(b, "bank")) || s(a, "product").localeCompare(s(b, "product")) || s(a, "code").localeCompare(s(b, "code")));
  return { since: since.toISOString(), until: now.toISOString(), trackingSince, truncated, changes };
}

async function log(c: ConvexHttpClient, body: Record<string, unknown>, now: Date) {
  const days = daysOf(body.days);
  const since = days ? new Date(+now - days * DAY) : null;
  const before = wholeNumber(body.before);
  const { rows, trackingSince } = await c.query(api.catalog.data.changesPage, {
    sinceMs: since ? +since : undefined, before: before ?? undefined, limit: LOG_PAGE + 1,
  });
  const page = (rows as Raw[]).slice(0, LOG_PAGE);
  const entries = [];
  for (const r of page) {
    const ref = r.new_row || r.old_row || {};
    const type = r.op === "INSERT" ? "added" : r.op === "DELETE" ? "removed" : "updated";
    const e: Record<string, unknown> = { seq: r.id, at: r.changed_at, type, product_id: r.product_id, ...label(ref), hidden: !visible(ref) };
    if (type === "updated") {
      const fields = COLUMNS.filter((k) => !IGNORE.has(k) && !same((r.old_row || {})[k], (r.new_row || {})[k]));
      if (!fields.length) continue;
      e.fields = fields.map((k) => ({ field: k, before: (r.old_row || {})[k] ?? "", after: (r.new_row || {})[k] ?? "" }));
      const old = label(r.old_row || {});
      if (old.bank !== e.bank || old.code !== e.code || old.product !== e.product || old.variant !== e.variant) e.was = old;
    } else e.row = pick(type === "added" ? r.new_row : r.old_row);
    entries.push(e);
  }
  return { since: since ? since.toISOString() : null, trackingSince, entries, next: rows.length > LOG_PAGE && page.length ? page[page.length - 1].id : null };
}

async function pdf(c: ConvexHttpClient, body: Record<string, unknown>, now: Date) {
  const from = wholeNumber(body.from), to = wholeNumber(body.to);
  let since: Date | null = null;
  let entries: Raw[];
  if (from && to && from <= to) entries = (await c.query(api.catalog.data.changesRange, { from, to })).slice(0, PDF_MAX) as Raw[];
  else {
    const days = daysOf(body.days);
    since = days ? new Date(+now - days * DAY) : null;
    entries = (await c.query(api.catalog.data.changesPage, { sinceMs: since ? +since : undefined, limit: PDF_MAX })).rows as Raw[];
  }
  const chain = await c.query(api.catalog.data.chain, {});
  const first = entries.length ? entries[entries.length - 1].id : null, last = entries.length ? entries[0].id : null;
  const reportId = entries.length ? `CL-${first}-${last}` : `CL-EMPTY-${chain.head_id || 0}`;
  const file = (await buildChangeLogPdf({
    reportId, from: first, to: last, since: since && since.toISOString(), generatedAt: now.toISOString(), entries, chain,
    fingerprint: entries.length ? entries[0].row_hash : chain.head_hash, regenerated: !!(from && to),
  })) as Buffer;
  return new Response(new Uint8Array(file), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="catalog-change-log-${reportId}.pdf"`,
      "X-Report-Id": reportId,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function verify(c: ConvexHttpClient, body: Record<string, unknown>) {
  const m = /^CL-(\d+)-(\d+)$/i.exec(String(body.report || "").trim());
  const fingerprint = String(body.fingerprint || "").trim().toLowerCase();
  if (!m || !/^[0-9a-f]{64}$/.test(fingerprint))
    return { valid: false, reason: "Enter the report ID (CL-…) and the full 64-character fingerprint printed on the PDF." };
  const from = +m[1], to = +m[2];
  if (from > to) return { valid: false, reason: "This report ID does not exist." };
  const [rows, chain] = await Promise.all([c.query(api.catalog.data.changesRange, { from, to }), c.query(api.catalog.data.chain, {})]);
  const last = (rows as Raw[]).find((r) => r.id === to);
  const base = { reportId: `CL-${from}-${to}`, from, to, entries: rows.length, chainOk: chain.ok };
  if (!last) return { ...base, valid: false, reason: "No such report: the log has no entry with that number." };
  if (!chain.ok) return { ...base, valid: false, reason: `The log fails its own hash check at entry #${chain.first_bad_id}.` };
  if (last.row_hash !== fingerprint) return { ...base, valid: false, reason: "The fingerprint does not match the log. This copy is not genuine or was altered." };
  return { ...base, valid: true };
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json(400, { error: "Invalid request." });
  }
  const client = await convexAsUser();
  if (!client) return json(401, { error: "Sign in first." });
  const mode = ["log", "pdf", "verify"].includes(String(body.mode)) ? String(body.mode) : "summary";
  const now = new Date();
  try {
    if (mode === "pdf") return await pdf(client, body, now);
    if (mode === "verify") return json(200, await verify(client, body));
    return json(200, mode === "log" ? await log(client, body, now) : await summary(client, body, now));
  } catch (e) {
    const msg = convexMessage(e);
    if (/cannot open the change log/i.test(msg)) return json(403, { error: msg });
    if (isAccessError(msg)) return json(401, { error: msg });
    console.error("catalog-changes failed:", msg);
    return json(502, { error: "Change log is temporarily unavailable." });
  }
}
