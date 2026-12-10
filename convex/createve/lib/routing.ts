import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { emitEvent, notify } from "../../lib/events";
import { asStaff, staffWithRole, type Staff } from "./access";
import { asanaEnabled } from "./asana";
import { REQUESTER_LABEL, STAGE_LABEL, TYPE_LABEL, roleForType, type Stage } from "./workflow";
import { cvNotify, cvEmail } from "./notify";

/** Records a stage move. Every move goes through here so stageChanges stays complete. */
export async function setStage(
  ctx: MutationCtx,
  request: Doc<"creativeRequests">,
  to: Stage,
  byId: Id<"people"> | undefined,
  note?: string,
) {
  await ctx.db.patch(request._id, { stage: to });
  await ctx.db.insert("stageChanges", {
    requestId: request._id,
    from: request.stage,
    to,
    byId,
    at: Date.now(),
    note,
  });
}

async function activePerson(ctx: MutationCtx, id: Id<"people"> | undefined): Promise<Staff | null> {
  if (!id) return null;
  const p = asStaff(await ctx.db.get(id));
  return p && !p.away ? p : null;
}

/**
 * Picks the assignee for a request type: the routing rule's assignee, then its backup if the
 * assignee is away, then any active person with the matching role, then the Brand lead.
 */
export async function pickAssignee(
  ctx: MutationCtx,
  type: Doc<"creativeRequests">["type"],
): Promise<Staff | null> {
  const rule = await ctx.db
    .query("routingRules")
    .withIndex("by_type", (q) => q.eq("type", type))
    .first();
  const fromRule = (await activePerson(ctx, rule?.assigneeId)) ?? (await activePerson(ctx, rule?.backupId));
  if (fromRule) return fromRule;

  for (const role of [roleForType(type), "branding_lead"] as const) {
    const people = await staffWithRole(ctx, role);
    const p = people.find((x) => !x.away);
    if (p) return p;
  }
  return null;
}

/** CreateVE's address inside the hub, for links in emails (HUB_APP_URL, e.g. https://nbloans-hub.vercel.app). */
export function appUrl(): string {
  return `${(process.env.HUB_APP_URL ?? "").replace(/\/$/, "")}/createve`;
}

export async function activeLeads(ctx: MutationCtx): Promise<Staff[]> {
  return await staffWithRole(ctx, "branding_lead");
}

/** Tells the Brand lead(s) that a new request is waiting in the Approval queue. */
export async function notifyApprovalQueue(ctx: MutationCtx, request: Doc<"creativeRequests">) {
  const title = `${TYPE_LABEL[request.type]}: ${request.title}`;
  const leads = await activeLeads(ctx);
  for (const lead of leads) {
    await cvNotify(ctx, { personId: lead._id, requestId: request._id, title: `To approve: ${title}` });
  }
  if (leads.length === 0) return;
  await cvEmail(ctx, {
    to: leads.map((l) => l.email),
    subject: `To approve: ${title}`,
    body: [
      "A new creative request is waiting in the Approval queue.",
      "",
      `Brief: ${request.brief}`,
      `Purpose: ${request.purpose}`,
      request.requesterName ? `Requested by: ${request.requesterName}` : "Requested by: automatic source",
      "",
      `${appUrl()}/approvals`,
    ].join("\n"),
    requestId: request._id,
  });
}

/**
 * Accepts a request that the Brand lead has approved: picks the assignee, moves it
 * to "accepted", notifies them in-app and by email, and tells the requester. Returns the
 * assignee, or null when no one is set up for the type (the request is then left as it was).
 */
export async function acceptRequest(
  ctx: MutationCtx,
  request: Doc<"creativeRequests">,
  byId: Id<"people">,
  extra: Partial<Doc<"creativeRequests">> = {},
): Promise<Staff | null> {
  const assignee = await pickAssignee(ctx, request.type);
  if (!assignee) return null;

  await ctx.db.patch(request._id, { ...extra, assigneeId: assignee._id, approvedBy: byId });
  await setStage(ctx, request, "accepted", byId, `Accepted and routed to ${assignee.name}`);

  const title = `${TYPE_LABEL[request.type]}: ${request.title}`;
  await cvNotify(ctx, { personId: assignee._id, requestId: request._id, title });

  const deadlineLine =
    request.type === "video"
      ? "Please set your deadline in CreateVE, based on your bandwidth, before work starts."
      : "Please set a deadline in CreateVE before work starts.";
  await cvEmail(ctx, {
    to: [assignee.email],
    subject: `New creative request: ${title}`,
    body: [
      `Hi ${assignee.name},`,
      "",
      `A new ${TYPE_LABEL[request.type].toLowerCase()} request has been approved and routed to you.`,
      "",
      `Brief: ${request.brief}`,
      `Purpose: ${request.purpose}`,
      request.requesterName ? `Requested by: ${request.requesterName}` : "Requested by: automatic source",
      "",
      deadlineLine,
      `${appUrl()}/requests/${request._id}`,
    ].join("\n"),
    requestId: request._id,
  });

  await emailRequester(ctx, { ...request, stage: "accepted" }, "accepted");
  if (asanaEnabled()) {
    await ctx.scheduler.runAfter(0, internal.createve.asana.createTask, { requestId: request._id });
  }
  return assignee;
}

/**
 * Tells the requester when their request reaches a stage they should hear about: by email, in the
 * hub bell (they follow it under NB 360, My requests), and on the shared feed.
 */
export async function emailRequester(ctx: MutationCtx, request: Doc<"creativeRequests">, stage: Stage, extra?: string) {
  await emitEvent(ctx, {
    sourceApp: "createve",
    type: "creative.stage_changed",
    summary: `${TYPE_LABEL[request.type]} "${request.title}": ${REQUESTER_LABEL[stage]}`,
    subjectType: "creativeRequest",
    subjectId: request._id,
    link: "/nb360/requests",
    visibleTo: request.requestedBy && request.audience !== "all_vhs" ? [request.requestedBy] : undefined,
    payload: { stage, trackingCode: request.trackingCode },
  });
  if (request.requestedBy) {
    await notify(ctx, [request.requestedBy], {
      sourceApp: "createve",
      title: `Your request "${request.title}": ${REQUESTER_LABEL[stage]}`,
      body: extra,
      link: "/nb360/requests",
    });
  }
  if (!request.requesterEmail) return;
  await cvEmail(ctx, {
    to: [request.requesterEmail],
    subject: `Your creative request "${request.title}": ${REQUESTER_LABEL[stage]}`,
    body: [
      `Hi ${request.requesterName ?? ""},`.trim(),
      "",
      `Your request "${request.title}" is now: ${REQUESTER_LABEL[stage]} (${STAGE_LABEL[stage]}).`,
      extra ?? "",
      "",
      `Follow it in NB 360 (tracking code ${request.trackingCode}).`,
    ]
      .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
      .join("\n"),
    requestId: request._id,
  });
}

export function newTrackingCode(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  // URL-safe base64, 12 characters.
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}
