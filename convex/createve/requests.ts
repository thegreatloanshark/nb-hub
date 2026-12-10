import { ConvexError, v } from "convex/values";
import { staffMutation, staffQuery } from "./lib/functions";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { getViewer, requireStaff, staffWithRole, type Staff } from "./lib/access";
import { internal } from "../_generated/api";
import { asanaEnabled, isAsanaStage } from "./lib/asana";
import {
  acceptRequest,
  activeLeads,
  appUrl,
  emailRequester,
  newTrackingCode,
  notifyApprovalQueue,
  setStage,
} from "./lib/routing";
import { vAudience, vStage, vStyle, vType } from "./validators";
import {
  REQUESTER_LABEL,
  TYPE_LABEL,
  canSetDeadline,
  checkMove,
  driveFileIdFromLink,
  isClosed,
  isDriveLink,
  isNobrokerEmail,
  normalizeEmail,
  decidesRequests,
  seesApprovals,
  typeTakesStyle,
  type Stage,
} from "./lib/workflow";
import type { Role } from "./lib/workflow";
import { cvNotify } from "./lib/notify";

const LIMITS = { name: 100, title: 120, brief: 4000, purpose: 1000, vertical: 100, files: 10, note: 1000 };

function clean(value: string, field: keyof typeof LIMITS, required = true): string {
  const s = value.trim();
  if (required && !s) throw new ConvexError(`Please fill in the ${field}.`);
  if (s.length > LIMITS[field]) throw new ConvexError(`The ${field} is too long (max ${LIMITS[field]} characters).`);
  return s;
}

function cleanFiles(files: string[]): string[] {
  const list = files.map((f) => f.trim()).filter(Boolean);
  if (list.length > LIMITS.files) throw new ConvexError(`Add at most ${LIMITS.files} file links.`);
  for (const f of list) {
    if (!isDriveLink(f)) throw new ConvexError(`"${f}" is not a Google Drive link. Files stay in Drive: share a Drive link.`);
  }
  return list;
}

// ---------- Requesters: called only by the NB 360 API (convex/http.ts) ----------
// Requesters sign in to NB 360, not CreateVE. NB 360's backend calls the HTTP API with a shared key and
// says who the requester is; these functions are internal so nothing else can reach them.

/** Finds a request by tracking code, and only if it belongs to this requester. */
export async function requesterOwn(ctx: QueryCtx, trackingCode: string, requesterEmail: string) {
  const r = await ctx.db
    .query("creativeRequests")
    .withIndex("by_tracking_code", (q) => q.eq("trackingCode", trackingCode))
    .unique();
  if (!r || r.requesterEmail !== normalizeEmail(requesterEmail)) return null;
  return r;
}

type SubmitInput = {
  requesterName: string;
  requesterEmail: string;
  requesterVertical?: string;
  title: string;
  type: Doc<"creativeRequests">["type"];
  style?: Doc<"creativeRequests">["style"];
  brief: string;
  purpose: string;
  files: string[];
  audience: Doc<"creativeRequests">["audience"];
};

/** A new request from a requester. Requesters need a nobroker.in email; it waits for the Brand lead's approval. */
export async function submitRequest(ctx: MutationCtx, args: SubmitInput, requestedBy?: Id<"people">) {
  const email = normalizeEmail(args.requesterEmail);
  if (!isNobrokerEmail(email)) throw new ConvexError("Please use your nobroker.in email address.");
  const style = typeTakesStyle(args.type) ? args.style : undefined;
  if (typeTakesStyle(args.type) && !style) throw new ConvexError("Please pick a style for posters and decks.");

  const trackingCode = newTrackingCode();
  const requestId = await ctx.db.insert("creativeRequests", {
    source: "nb360_form",
    requestedBy,
    requesterName: clean(args.requesterName, "name"),
    requesterEmail: email,
    requesterVertical: args.requesterVertical ? clean(args.requesterVertical, "vertical", false) || undefined : undefined,
    trackingCode,
    title: clean(args.title, "title"),
    type: args.type,
    style,
    brief: clean(args.brief, "brief"),
    purpose: clean(args.purpose, "purpose"),
    files: cleanFiles(args.files),
    audience: args.audience,
    stage: "raised",
  });
  await ctx.db.insert("stageChanges", { requestId, to: "raised", at: Date.now() });
  const request = (await ctx.db.get(requestId))!;
  await notifyApprovalQueue(ctx, request);
  await emailRequester(ctx, request, "raised");
  return { trackingCode, requestId };
}

/**
 * A request raised by another hub module, with no person behind it (e.g. a Bank Wall update that
 * asked for a graphic). It waits for the Brand lead like any other.
 */
export async function submitAutomatic(
  ctx: MutationCtx,
  a: {
    source: Doc<"creativeRequests">["source"];
    title: string;
    type: Doc<"creativeRequests">["type"];
    style?: Doc<"creativeRequests">["style"];
    brief: string;
    purpose: string;
    audience: Doc<"creativeRequests">["audience"];
    fromEventId?: Id<"events">;
  },
) {
  const requestId = await ctx.db.insert("creativeRequests", {
    source: a.source,
    trackingCode: newTrackingCode(),
    title: a.title.slice(0, LIMITS.title),
    type: a.type,
    style: typeTakesStyle(a.type) ? (a.style ?? "minimalistic") : undefined,
    brief: a.brief.slice(0, LIMITS.brief) || a.title,
    purpose: a.purpose.slice(0, LIMITS.purpose),
    files: [],
    audience: a.audience,
    stage: "raised",
    fromEventId: a.fromEventId,
  });
  await ctx.db.insert("stageChanges", { requestId, to: "raised", at: Date.now(), note: "Raised automatically" });
  await notifyApprovalQueue(ctx, (await ctx.db.get(requestId))!);
  return requestId;
}

/** The internal entry point, kept for scripts and the HTTP API. */
export const submit = internalMutation({
  args: {
    requesterName: v.string(),
    requesterEmail: v.string(),
    requesterVertical: v.optional(v.string()),
    title: v.string(),
    type: vType,
    style: v.optional(vStyle),
    brief: v.string(),
    purpose: v.string(),
    files: v.array(v.string()),
    audience: vAudience,
  },
  handler: async (ctx, args) => ({ trackingCode: (await submitRequest(ctx, args)).trackingCode }),
});

export async function publicView(ctx: QueryCtx, r: Doc<"creativeRequests">) {
  const assets = await ctx.db
    .query("assets")
    .withIndex("by_request_version", (q) => q.eq("requestId", r._id))
    .collect();
  const delivered = r.stage === "shared" || r.stage === "delivered";
  return {
    trackingCode: r.trackingCode,
    title: r.title,
    type: r.type,
    style: r.style,
    stage: r.stage,
    stageLabel: REQUESTER_LABEL[r.stage],
    raisedAt: r._creationTime,
    deadline: r.deadline,
    declineReason: r.stage === "declined" ? r.declineReason : undefined,
    // The reviewer asked the requester to change the brief; they can send a new one from here.
    changesAsked: r.stage === "in_review" && r.reviewDecision === "changes" ? (r.reviewNote ?? "") : undefined,
    brief: r.brief,
    // Files are shown to the requester only once the Brand lead has delivered or shared them.
    deliveredLinks: delivered ? assets.map((a) => ({ version: a.version, driveLink: a.driveLink })) : [],
    canRequestChanges: delivered,
    isChangeRequest: r.source === "change_request",
  };
}

/** One request as its requester sees it, with any change requests raised on it. */
export const track = internalQuery({
  args: { trackingCode: v.string(), requesterEmail: v.string() },
  handler: async (ctx, { trackingCode, requesterEmail }) => {
    const r = await requesterOwn(ctx, trackingCode, requesterEmail);
    if (!r) return null;
    const view = await publicView(ctx, r);
    const children = await ctx.db
      .query("creativeRequests")
      .withIndex("by_parent", (q) => q.eq("parentRequestId", r._id))
      .collect();
    return {
      ...view,
      changeRequests: children.map((c) => ({
        trackingCode: c.trackingCode,
        stageLabel: REQUESTER_LABEL[c.stage],
        raisedAt: c._creationTime,
      })),
    };
  },
});

/** All of a requester's requests, newest first. */
export const listForRequester = internalQuery({
  args: { requesterEmail: v.string() },
  handler: async (ctx, { requesterEmail }) => {
    const rows = await ctx.db
      .query("creativeRequests")
      .withIndex("by_requester", (q) => q.eq("requesterEmail", normalizeEmail(requesterEmail)))
      .order("desc")
      .take(200);
    return Promise.all(rows.map((r) => publicView(ctx, r)));
  },
});

/** For the NB 360 webhook: the request as its requester sees it, by id. */
export const viewById = internalQuery({
  args: { id: v.id("creativeRequests") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    return r && r.requesterEmail ? { requesterEmail: r.requesterEmail, ...(await publicView(ctx, r)) } : null;
  },
});

/** A change request on a delivered creative: a new request linked to the original, approved and routed the same way. */
export const requestChanges = internalMutation({
  args: { trackingCode: v.string(), requesterEmail: v.string(), brief: v.string(), files: v.array(v.string()) },
  handler: async (ctx, args) => requestChangesFor(ctx, args),
});

export async function requestChangesFor(
  ctx: MutationCtx,
  args: { trackingCode: string; requesterEmail: string; brief: string; files: string[] },
) {
  {
    const original = await requesterOwn(ctx, args.trackingCode, args.requesterEmail);
    if (!original) throw new ConvexError("Request not found.");
    if (original.stage !== "shared" && original.stage !== "delivered") {
      throw new ConvexError("Changes can be requested once the creative has been delivered.");
    }
    const trackingCode = newTrackingCode();
    const requestId = await ctx.db.insert("creativeRequests", {
      source: "change_request",
      requestedBy: original.requestedBy,
      requesterName: original.requesterName,
      requesterEmail: original.requesterEmail,
      requesterVertical: original.requesterVertical,
      trackingCode,
      title: `Changes: ${original.title}`.slice(0, LIMITS.title),
      type: original.type,
      style: original.style,
      brief: clean(args.brief, "brief"),
      purpose: original.purpose,
      files: cleanFiles(args.files),
      audience: original.audience,
      stage: "raised",
      parentRequestId: original._id,
    });
    await ctx.db.insert("stageChanges", { requestId, to: "raised", at: Date.now() });
    const request = (await ctx.db.get(requestId))!;
    await notifyApprovalQueue(ctx, request);
    await emailRequester(ctx, request, "raised");
    return { trackingCode };
  }
}

/** When the Brand lead asks for changes, the requester sends a revised brief from NB 360. */
export const reviseBrief = internalMutation({
  args: { trackingCode: v.string(), requesterEmail: v.string(), brief: v.string(), files: v.array(v.string()) },
  handler: async (ctx, args) => reviseBriefFor(ctx, args),
});

export async function reviseBriefFor(
  ctx: MutationCtx,
  args: { trackingCode: string; requesterEmail: string; brief: string; files: string[] },
) {
  {
    const r = await requesterOwn(ctx, args.trackingCode, args.requesterEmail);
    if (!r) throw new ConvexError("Request not found.");
    if (r.stage !== "in_review" || r.reviewDecision !== "changes") {
      throw new ConvexError("This request is not waiting for changes.");
    }
    const brief = clean(args.brief, "brief");
    const files = cleanFiles([...r.files, ...args.files]);
    await ctx.db.patch(r._id, { brief, files, reviewDecision: undefined });
    await ctx.db.insert("stageChanges", {
      requestId: r._id,
      from: "in_review",
      to: "in_review",
      at: Date.now(),
      note: "Requester sent a revised brief",
    });
    const to = r.reviewerId ? [r.reviewerId] : (await activeLeads(ctx)).map((l) => l._id);
    for (const personId of to) {
      await cvNotify(ctx, { personId, requestId: r._id, title: `Revised brief to review: ${r.title}` });
    }
  }
}

// ---------- Staff ----------

async function peopleById(ctx: QueryCtx, ids: (Id<"people"> | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean))] as Id<"people">[];
  const docs = await Promise.all(unique.map((id) => ctx.db.get(id)));
  const map = new Map<string, { _id: Id<"people">; name: string; role: Role | undefined }>();
  for (const d of docs) if (d) map.set(d._id, { _id: d._id, name: d.name, role: d.createveRole });
  return map;
}

/** Every open request plus the last 30 days of closed ones, for the Board. */
export const board = staffQuery({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const openStages: Stage[] = ["raised", "in_review", "accepted", "todo", "in_progress", "done"];
    const open = (
      await Promise.all(
        openStages.map((stage) =>
          ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", stage)).collect(),
        ),
      )
    ).flat();
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const closed = (
      await Promise.all(
        (["shared", "delivered", "declined"] as const).map((stage) =>
          ctx.db
            .query("creativeRequests")
            .withIndex("by_stage", (q) => q.eq("stage", stage))
            .order("desc")
            .take(200),
        ),
      )
    )
      .flat()
      .filter((r) => r._creationTime >= since);
    const all = [...open, ...closed];
    const people = await peopleById(ctx, all.map((r) => r.assigneeId));
    return all.map((r) => ({
      _id: r._id,
      _creationTime: r._creationTime,
      title: r.title,
      type: r.type,
      style: r.style,
      source: r.source,
      stage: r.stage,
      deadline: r.deadline,
      requesterName: r.requesterName,
      assignee: r.assigneeId ? people.get(r.assigneeId) ?? null : null,
      isChangeRequest: r.source === "change_request",
      isComplex: r.isComplex ?? false,
      inAsana: r.asanaTaskId !== undefined,
    }));
  },
});

export const detail = staffQuery({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const viewer = await requireStaff(ctx);
    // The id comes from the URL, so a mistyped one returns "not found" instead of an error.
    const id = ctx.db.normalizeId("creativeRequests", args.id);
    if (!id) return null;
    const r = await ctx.db.get(id);
    if (!r) return null;
    const history = await ctx.db
      .query("stageChanges")
      .withIndex("by_request", (q) => q.eq("requestId", id))
      .collect();
    const assets = await ctx.db
      .query("assets")
      .withIndex("by_request_version", (q) => q.eq("requestId", id))
      .collect();
    const changeRequests = await ctx.db
      .query("creativeRequests")
      .withIndex("by_parent", (q) => q.eq("parentRequestId", id))
      .collect();
    const people = await peopleById(ctx, [
      r.assigneeId,
      r.approvedBy,
      r.reviewerId,
      r.deadlineSetBy,
      ...history.map((h) => h.byId),
      ...assets.map((a) => a.addedBy),
    ]);
    const isAssignee = r.assigneeId === viewer._id;
    const isReviewer = r.reviewerId === viewer._id;
    const asanaOwnsStage = asanaEnabled() && r.asanaTaskId !== undefined && isAsanaStage(r.stage);
    return {
      request: r,
      assignee: r.assigneeId ? people.get(r.assigneeId) ?? null : null,
      approvedBy: r.approvedBy ? people.get(r.approvedBy) ?? null : null,
      reviewer: r.reviewerId ? people.get(r.reviewerId) ?? null : null,
      deadlineSetBy: r.deadlineSetBy ? people.get(r.deadlineSetBy) ?? null : null,
      history: history.map((h) => ({ ...h, by: h.byId ? people.get(h.byId)?.name ?? null : null })),
      assets: assets.map((a) => ({ ...a, addedByName: people.get(a.addedBy)?.name ?? null })),
      parent: r.parentRequestId ? await ctx.db.get(r.parentRequestId).then((p) => p && { _id: p._id, title: p.title }) : null,
      changeRequests: changeRequests.map((c) => ({ _id: c._id, title: c.title, stage: c.stage })),
      viewer: {
        role: viewer.role,
        isAssignee,
        canSetDeadline: !isClosed(r.stage) && canSetDeadline({ type: r.type, actorRole: viewer.role, actorIsAssignee: isAssignee }),
        canWork: isAssignee || viewer.role === "branding_lead",
        isLead: viewer.role === "branding_lead",
        // Brand lead or Admin: approves or declines a new request.
        canDecide: decidesRequests(viewer.role),
        isReviewer,
        canReview: (isReviewer || decidesRequests(viewer.role)) && r.stage === "in_review" && r.reviewDecision !== "changes",
        asanaOwnsStage,
        asanaOn: asanaEnabled(),
      },
    };
  },
});

export const moveStage = staffMutation({
  args: { id: v.id("creativeRequests"), to: vStage },
  handler: async (ctx, { id, to }) => {
    const viewer = await requireStaff(ctx);
    const r = await ctx.db.get(id);
    if (!r) throw new ConvexError("Request not found.");
    if (to === "shared" || to === "delivered" || to === "declined" || to === "accepted" || to === "in_review") {
      throw new ConvexError("Use the approval, share decision or decline buttons for this.");
    }
    if (asanaEnabled() && r.asanaTaskId && isAsanaStage(r.stage)) {
      throw new ConvexError("This request is tracked in Asana: move its task there and CreateVE follows.");
    }
    const assetCount = (
      await ctx.db
        .query("assets")
        .withIndex("by_request_version", (q) => q.eq("requestId", id))
        .collect()
    ).length;
    const check = checkMove({
      from: r.stage,
      to,
      actorRole: viewer.role,
      actorIsAssignee: r.assigneeId === viewer._id,
      hasDeadline: r.deadline !== undefined,
      assetCount,
    });
    if (!check.ok) throw new ConvexError(check.reason);
    await setStage(ctx, r, to, viewer._id);
    if (to === "done") {
      // Tell the Brand lead(s) a share decision is waiting.
      const leads = await staffWithRole(ctx, "branding_lead");
      for (const lead of leads.filter((l) => l.active)) {
        await cvNotify(ctx, { personId: lead._id, requestId: id, title: `Ready to share: ${r.title}` });
      }
    } else {
      await emailRequester(ctx, { ...r, stage: to }, to);
    }
  },
});

// ---------- Approval queue (Brand lead) ----------

/** New requests waiting for the Brand lead, and any left in review by the earlier complex-review step. */
export const approvalQueue = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireStaff(ctx);
    const raised = await ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", "raised")).collect();
    const inReview = await ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", "in_review")).collect();
    const isLead = viewer.role === "branding_lead";
    // The Brand lead decides; the view-only Admin sees the same queue. An earlier reviewer sees only what was sent to them.
    const canSee = seesApprovals(viewer.role);
    const review = canSee ? inReview : inReview.filter((r) => r.reviewerId === viewer._id);
    const people = await peopleById(ctx, review.map((r) => r.reviewerId));
    const view = (r: Doc<"creativeRequests">) => ({
      _id: r._id,
      _creationTime: r._creationTime,
      title: r.title,
      type: r.type,
      style: r.style,
      source: r.source,
      brief: r.brief,
      purpose: r.purpose,
      files: r.files,
      audience: r.audience,
      requesterName: r.requesterName,
      requesterVertical: r.requesterVertical,
      isChangeRequest: r.source === "change_request",
      reviewer: r.reviewerId ? people.get(r.reviewerId)?.name ?? null : null,
      reviewDecision: r.reviewDecision ?? null,
      reviewNote: r.reviewNote ?? null,
      canReview: (decidesRequests(viewer.role) || r.reviewerId === viewer._id) && r.reviewDecision !== "changes",
    });
    return {
      isLead,
      canSee,
      canDecide: decidesRequests(viewer.role),
      toApprove: canSee ? raised.sort((a, b) => a._creationTime - b._creationTime).map(view) : [],
      inReview: review.sort((a, b) => a._creationTime - b._creationTime).map(view),
    };
  },
});

/** For the nav: how many requests wait for this person's approval or review. */
export const approvalCount = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    const inReview = await ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", "in_review")).take(200);
    const isLead = seesApprovals(viewer.role);
    const open = inReview.filter((r) => (isLead || r.reviewerId === viewer._id) && r.reviewDecision !== "changes").length;
    if (!isLead) return open > 0 ? open : null;
    const raised = await ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", "raised")).take(200);
    const graphics = await ctx.db.query("graphics").withIndex("by_status", (q) => q.eq("status", "pending")).take(200);
    const templates = await ctx.db.query("layoutTemplates").withIndex("by_status", (q) => q.eq("status", "pending")).take(200);
    return raised.length + open + graphics.length + templates.filter((t) => !t.archived).length;
  },
});

async function loadForDecision(ctx: MutationCtx, id: Id<"creativeRequests">) {
  const viewer = await requireStaff(ctx);
  const r = await ctx.db.get(id);
  if (!r) throw new ConvexError("Request not found.");
  return { viewer, r };
}

function decisionCheck(viewer: Staff, r: Doc<"creativeRequests">, to: Stage) {
  const check = checkMove({
    from: r.stage,
    to,
    actorRole: viewer.role,
    actorIsAssignee: r.assigneeId === viewer._id,
    actorIsReviewer: r.reviewerId === viewer._id,
    hasDeadline: r.deadline !== undefined,
    assetCount: 0,
  });
  if (!check.ok) throw new ConvexError(check.reason);
}

/** The Brand lead approves a new request: it is routed by type and the assignee is told. */
export const approve = staffMutation({
  args: { id: v.id("creativeRequests") },
  handler: async (ctx, { id }) => {
    const { viewer, r } = await loadForDecision(ctx, id);
    if (r.stage !== "raised") throw new ConvexError("This request is not waiting for approval.");
    decisionCheck(viewer, r, "accepted");
    const assignee = await acceptRequest(ctx, r, viewer._id);
    if (!assignee) throw new ConvexError("No one is set up to receive this type of request. Check Settings, Routing.");
    return { assignee: assignee.name };
  },
});

/** A decision on a request left in review by the earlier complex-review step (Brand lead or its reviewer). */
export const review = staffMutation({
  args: {
    id: v.id("creativeRequests"),
    decision: v.union(v.literal("approved"), v.literal("changes"), v.literal("declined")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { id, decision, note }) => {
    const { viewer, r } = await loadForDecision(ctx, id);
    if (r.stage !== "in_review") throw new ConvexError("This request is not in review.");
    if (r.reviewerId !== viewer._id && viewer.role !== "branding_lead") throw new ConvexError("Only the Brand lead can decide on this request.");
    if (r.reviewDecision === "changes") throw new ConvexError("Waiting for the requester's revised brief.");
    const why = note?.trim() ? clean(note, "note") : undefined;

    if (decision === "approved") {
      decisionCheck(viewer, r, "accepted");
      const assignee = await acceptRequest(ctx, r, viewer._id, { reviewDecision: "approved", reviewNote: why });
      if (!assignee) throw new ConvexError("No one is set up to receive this type of request. Ask the Brand lead to check Settings.");
      return;
    }
    if (!why) throw new ConvexError(decision === "changes" ? "Say what should change." : "Give a reason for declining.");
    if (decision === "declined") {
      decisionCheck(viewer, r, "declined");
      await ctx.db.patch(id, { reviewDecision: "declined", reviewNote: why, declineReason: why });
      await setStage(ctx, r, "declined", viewer._id, why);
      await emailRequester(ctx, { ...r, stage: "declined" }, "declined", `Reason: ${why}`);
      return;
    }
    // Changes: the request stays in review until the requester sends a revised brief.
    await ctx.db.patch(id, { reviewDecision: "changes", reviewNote: why });
    await ctx.db.insert("stageChanges", { requestId: id, from: "in_review", to: "in_review", byId: viewer._id, at: Date.now(), note: `Changes asked: ${why}` });
    await emailRequester(
      ctx,
      { ...r, stage: "in_review" },
      "in_review",
      `The reviewer has asked for changes before work starts: ${why}\nOpen your tracking link to send a revised brief.`,
    );
  },
});

/** Tries the Asana task again after an error. Brand lead only. */
export const retryAsana = staffMutation({
  args: { id: v.id("creativeRequests") },
  handler: async (ctx, { id }) => {
    const viewer = await requireStaff(ctx);
    if (viewer.role !== "branding_lead") throw new ConvexError("Only the Brand lead can do this.");
    if (!asanaEnabled()) throw new ConvexError("Asana is not connected.");
    const r = await ctx.db.get(id);
    if (!r) throw new ConvexError("Request not found.");
    if (r.asanaTaskId) throw new ConvexError("This request already has an Asana task.");
    if (r.stage !== "accepted") throw new ConvexError("Only accepted requests get an Asana task.");
    await ctx.db.patch(id, { asanaError: undefined });
    await ctx.scheduler.runAfter(0, internal.createve.asana.createTask, { requestId: id });
  },
});

export const setDeadline = staffMutation({
  args: { id: v.id("creativeRequests"), deadline: v.number() },
  handler: async (ctx, { id, deadline }) => {
    const viewer = await requireStaff(ctx);
    const r = await ctx.db.get(id);
    if (!r) throw new ConvexError("Request not found.");
    if (isClosed(r.stage)) throw new ConvexError("This request is closed.");
    if (!canSetDeadline({ type: r.type, actorRole: viewer.role, actorIsAssignee: r.assigneeId === viewer._id })) {
      throw new ConvexError(
        r.type === "video" ? "Only the assigned video editor sets the deadline for a video." : "Only the assignee or the Brand lead can set the deadline.",
      );
    }
    await ctx.db.patch(id, { deadline, deadlineSetBy: viewer._id });
    if (r.asanaTaskId && asanaEnabled()) {
      await ctx.scheduler.runAfter(0, internal.createve.asana.pushDeadline, { requestId: id });
    }
  },
});

export const addAsset = staffMutation({
  args: {
    id: v.id("creativeRequests"),
    driveLink: v.string(),
    attached: v.boolean(),
    tags: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireStaff(ctx);
    const r = await ctx.db.get(args.id);
    if (!r) throw new ConvexError("Request not found.");
    if (r.assigneeId !== viewer._id && viewer.role !== "branding_lead") {
      throw new ConvexError("Only the assignee or the Brand lead can add files.");
    }
    if (r.stage !== "in_progress" && r.stage !== "done") {
      throw new ConvexError("Add files once work is in progress.");
    }
    const driveFileId = driveFileIdFromLink(args.driveLink);
    if (!driveFileId) throw new ConvexError("Paste a Google Drive link to the file.");
    const last = await ctx.db
      .query("assets")
      .withIndex("by_request_version", (q) => q.eq("requestId", args.id))
      .order("desc")
      .first();
    const tags = [...new Set(args.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
    await ctx.db.insert("assets", {
      requestId: args.id,
      version: (last?.version ?? 0) + 1,
      driveFileId,
      driveLink: args.driveLink.trim(),
      attached: args.attached,
      tags,
      addedBy: viewer._id,
    });
  },
});

/** The Brand lead's decision on a Done item: share widely, or keep it to the requester. */
export const decideShare = staffMutation({
  args: { id: v.id("creativeRequests"), decision: v.union(v.literal("wide"), v.literal("requester_only")) },
  handler: async (ctx, { id, decision }) => {
    const viewer = await requireStaff(ctx);
    const r = await ctx.db.get(id);
    if (!r) throw new ConvexError("Request not found.");
    const to: Stage = decision === "wide" ? "shared" : "delivered";
    const check = checkMove({
      from: r.stage,
      to,
      actorRole: viewer.role,
      actorIsAssignee: r.assigneeId === viewer._id,
      hasDeadline: r.deadline !== undefined,
      assetCount: 1,
    });
    if (!check.ok) throw new ConvexError(check.reason);
    await ctx.db.patch(id, { shareDecision: decision });
    await setStage(ctx, r, to, viewer._id);
    const assets = await ctx.db
      .query("assets")
      .withIndex("by_request_version", (q) => q.eq("requestId", id))
      .collect();
    const latest = assets.at(-1);
    await emailRequester(
      ctx,
      { ...r, stage: to },
      to,
      latest ? `Your file: ${latest.driveLink}` : undefined,
    );
    // A request shared widely becomes available on the Socials page ("Share on socials").
    // The all-VH email thread is an integration for later (see README).
  },
});

export const decline = staffMutation({
  args: { id: v.id("creativeRequests"), reason: v.string() },
  handler: async (ctx, { id, reason }) => {
    const viewer = await requireStaff(ctx);
    const r = await ctx.db.get(id);
    if (!r) throw new ConvexError("Request not found.");
    const why = clean(reason, "note");
    const check = checkMove({
      from: r.stage,
      to: "declined",
      actorRole: viewer.role,
      actorIsAssignee: r.assigneeId === viewer._id,
      actorIsReviewer: r.reviewerId === viewer._id,
      hasDeadline: r.deadline !== undefined,
      assetCount: 0,
    });
    if (!check.ok) throw new ConvexError(check.reason);
    await ctx.db.patch(id, { declineReason: why });
    await setStage(ctx, r, "declined", viewer._id, why);
    await emailRequester(ctx, { ...r, stage: "declined" }, "declined", `Reason: ${why}`);
  },
});

// ---------- My tasks and notifications ----------

export const myTasks = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireStaff(ctx);
    const stages: Stage[] = ["accepted", "todo", "in_progress", "done"];
    const mine = (
      await Promise.all(
        stages.map((stage) =>
          ctx.db
            .query("creativeRequests")
            .withIndex("by_assignee_stage", (q) => q.eq("assigneeId", viewer._id).eq("stage", stage))
            .collect(),
        ),
      )
    )
      .flat();
    // Complex requests sent to me for review.
    const toReview = (
      await ctx.db.query("creativeRequests").withIndex("by_stage", (q) => q.eq("stage", "in_review")).collect()
    ).filter((r) => r.reviewerId === viewer._id);
    mine.push(...toReview);
    mine.sort((a, b) => b._creationTime - a._creationTime);
    // CreateVE's and Socials' notices from the hub bell.
    const notifications = (
      await ctx.db
        .query("notifications")
        .withIndex("by_person_unread", (q) => q.eq("personId", viewer._id))
        .order("desc")
        .take(300)
    )
      .filter((n) => n.sourceApp === "createve" || n.sourceApp === "socials")
      .sort((a, b) => b._creationTime - a._creationTime)
      .slice(0, 50);
    return {
      tasks: mine.map((r) => ({ _id: r._id, title: r.title, type: r.type, stage: r.stage, deadline: r.deadline, _creationTime: r._creationTime })),
      notifications,
      unread: notifications.filter((n) => n.readAt === undefined).length,
    };
  },
});

export const unreadCount = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return 0;
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_person_unread", (q) => q.eq("personId", viewer._id).eq("readAt", undefined))
      .take(200);
    return unread.filter((n) => n.sourceApp === "createve" || n.sourceApp === "socials").length;
  },
});

export const markRead = staffMutation({
  args: { id: v.optional(v.id("notifications")) },
  handler: async (ctx, { id }) => {
    const viewer = await requireStaff(ctx);
    const now = Date.now();
    if (id) {
      const n = await ctx.db.get(id);
      if (n && n.personId === viewer._id && n.readAt === undefined) await ctx.db.patch(id, { readAt: now });
      return;
    }
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_person_unread", (q) => q.eq("personId", viewer._id).eq("readAt", undefined))
      .collect();
    for (const n of unread) {
      if (n.sourceApp === "createve" || n.sourceApp === "socials") await ctx.db.patch(n._id, { readAt: now });
    }
  },
});

