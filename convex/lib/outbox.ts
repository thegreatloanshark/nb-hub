import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Fill {{field}} placeholders. Values are HTML-escaped in the body, left plain in the subject. */
export function render(text: string, fields: Record<string, unknown>, html: boolean) {
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k: string) => {
    const val = fields[k];
    const s = val == null ? "" : String(val);
    return html ? esc(s) : s;
  });
}

/** Placeholders used in a template, for the editor's field list. */
export function placeholders(...texts: string[]) {
  const set = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) set.add(m[1]);
  return [...set];
}

/**
 * Puts an email in the hub's outbox (all modules share it). It is sent through Gmail right away
 * when its template is approved; otherwise it waits, queued, until leadership approves the template.
 */
export async function queueEmail(
  ctx: MutationCtx,
  a: { templateKey: string; to: string[]; fields: Record<string, unknown>; eventId?: Id<"events"> },
): Promise<Id<"emailSends"> | undefined> {
  const tpl = await ctx.db
    .query("emailTemplates")
    .withIndex("by_key", (q) => q.eq("key", a.templateKey))
    .unique();
  if (!tpl) {
    console.error(`No email template with key ${a.templateKey}; nothing queued.`);
    return undefined;
  }
  const ready = tpl.status === "approved";
  const id = await ctx.db.insert("emailSends", {
    templateId: tpl._id,
    to: a.to,
    fields: a.fields,
    eventId: a.eventId,
    status: "queued",
    attempts: 0,
    error: ready ? undefined : `Waiting for template "${tpl.name}" to be approved`,
  });
  if (ready) await ctx.scheduler.runAfter(0, internal.gmail.send, { sendId: id });
  return id;
}

/** A plain-text email body as simple, safe HTML. */
export function textToHtml(text: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#111;white-space:pre-wrap">${esc(text)}</div>`;
}

/**
 * Puts a one-off email (its own subject and text, no template) in the shared outbox and sends it
 * through Gmail once Gmail is set up. Used for CreateVE's notices.
 */
export async function queueTextEmail(
  ctx: MutationCtx,
  a: { to: string[]; subject: string; text: string; sourceApp: "createve" | "socials" | "hub"; requestId?: Id<"creativeRequests"> },
): Promise<Id<"emailSends"> | undefined> {
  const to = a.to.filter((x) => x.includes("@"));
  if (to.length === 0) return undefined;
  const id = await ctx.db.insert("emailSends", {
    to,
    subject: a.subject,
    text: a.text,
    fields: {},
    sourceApp: a.sourceApp,
    requestId: a.requestId,
    status: "queued",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.gmail.send, { sendId: id });
  return id;
}
