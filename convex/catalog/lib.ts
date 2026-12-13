import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

// Rules shared by the catalog queries and the sheet sync (ported from the old api/catalog.js and
// api/catalog-changes.js).

export const COLUMNS = [
  "institutionName", "code", "grossNet", "productType", "variant", "productGroup", "payoutTimeline", "applicableCities",
  "conditions", "distilledConditions", "loginProcess", "paymentType", "topSlabLoanVal", "payoutT1", "payoutCapping",
  "clawback", "catalogDirective",
] as const;
export const EXCLUDED = /(?:not\s+to|do\s+not)\s+include\s+in\s+catalog/i;
export const excluded = (row: Record<string, unknown> | null | undefined) =>
  !!row && Object.values(row).some((v) => typeof v === "string" && EXCLUDED.test(v));
export const institutionKey = (name: unknown) =>
  String(name ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

/** Only the known columns, as strings or numbers. */
export function cleanRow(raw: Record<string, unknown>) {
  const out: Record<string, string | number> = {};
  for (const k of COLUMNS) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    out[k] = typeof v === "number" ? v : String(v).slice(0, 5000);
  }
  return out;
}

/** Key-sorted JSON, so a hash never depends on the order fields were stored in. */
export function stable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  return `{${Object.keys(v as object)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const GENESIS = "0".repeat(64);
export function hashInput(c: Pick<Doc<"catalogChanges">, "seq" | "at" | "op" | "productId" | "changedFields" | "oldRow" | "newRow" | "prevHash">) {
  return c.prevHash + stable({ seq: c.seq, at: c.at, op: c.op, productId: c.productId, changedFields: c.changedFields, oldRow: c.oldRow, newRow: c.newRow });
}

/** Recomputes the whole chain; reports the first broken entry. */
export async function verifyChain(ctx: QueryCtx) {
  let prev = GENESIS;
  let count = 0;
  let head: Doc<"catalogChanges"> | null = null;
  for await (const c of ctx.db.query("catalogChanges").withIndex("by_seq")) {
    if (c.prevHash !== prev || (await sha256(hashInput(c))) !== c.rowHash) {
      return { ok: false, first_bad_id: c.seq, entries: count, head_id: head?.seq ?? 0, head_hash: head?.rowHash ?? GENESIS };
    }
    prev = c.rowHash;
    head = c;
    count++;
  }
  return { ok: true, first_bad_id: null, entries: count, head_id: head?.seq ?? 0, head_hash: head?.rowHash ?? GENESIS };
}

/** The raw shape the old Supabase table had (the change-log code and PDF read it). */
export const rawChange = (c: Doc<"catalogChanges">) => ({
  id: c.seq,
  changed_at: new Date(c.at).toISOString(),
  op: c.op,
  product_id: c.productId,
  changed_fields: c.changedFields,
  old_row: c.oldRow,
  new_row: c.newRow,
  prev_hash: c.prevHash,
  row_hash: c.rowHash,
});
