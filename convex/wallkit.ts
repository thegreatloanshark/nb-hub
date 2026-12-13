import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getPerson, requireApprover, requireNobroker, requirePerson } from "./lib/access";
import { approverIds, emitEvent, notify } from "./lib/events";
import { TEAM_LABEL } from "./lib/roles";
import {
  WALL_KIND_LABEL,
  WALL_KINDS,
  WALL_TASK_KINDS,
  WALL_TASK_STATUSES,
  isBankingKind,
  isOnWall,
  wallOrder,
} from "./lib/wallkit";
import { union, vTeam } from "./schema";
import { submitAutomatic } from "./createve/requests";

// Bank Wall Kit. Everyone at NoBroker Loans sees live updates. People on the hub list post
// updates; each waits for a leadership approver (Suraj, Adityaman) unless an approver posted it.
// When an update goes live it is written to the shared events feed (NB 360 reads it), and an
// update marked "needs a graphic" raises a CreateVE request.

const vKind = union(WALL_KINDS);

/** The wall: live, unexpired updates, pinned first. Open to everyone at NoBroker Loans. */
export const wall = query({
  args: {},
  handler: async (ctx) => {
    await requireNobroker(ctx);
    return await liveUpdates(ctx);
  },
});

async function liveUpdates(ctx: QueryCtx) {
  const now = Date.now();
  const live = await ctx.db
    .query("wallUpdates")
    .withIndex("by_status", (q) => q.eq("status", "live"))
    .collect();
  return live.filter((u) => isOnWall(u, now)).sort(wallOrder);
}

/**
 * The office screen (a TV on a wall). It can't sign in, so it shows the wall with a link that
 * carries WALLKIT_SCREEN_TOKEN (a Convex setting). Without the setting the screen link is off.
 */
export const screen = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const expected = process.env.WALLKIT_SCREEN_TOKEN;
    if (!expected || token.length < 16 || token !== expected) return null;
    const items = await liveUpdates(ctx);
    // Only what the office wall needs: no creator ids or approval details.
    return items.map((u) => ({
      _id: u._id,
      kind: u.kind,
      team: u.team,
      title: u.title,
      body: u.body,
      bank: u.bank,
      oldValue: u.oldValue,
      newValue: u.newValue,
      effectiveFrom: u.effectiveFrom,
      pinned: u.pinned,
      personName: u.personName,
      metric: u.metric,
      value: u.value,
      rank: u.rank,
      period: u.period,
      liveAt: u.liveAt,
    }));
  },
});

/** What the viewer may do on the wall, for the page's buttons. */
export const myAccess = query({
  args: {},
  handler: async (ctx) => {
    const person = await getPerson(ctx);
    return { canPost: Boolean(person), canApprove: Boolean(person?.isApprover), personId: person?._id ?? null };
  },
});

/** My own updates, any status. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const person = await getPerson(ctx);
    if (!person) return [];
    const rows = await ctx.db
      .query("wallUpdates")
      .withIndex("by_creator", (q) => q.eq("createdBy", person._id))
      .order("desc")
      .take(100);
    return rows;
  },
});

/** Updates waiting for leadership. Approvers only. */
export const pending = query({
  args: {},
  handler: async (ctx) => {
    const person = await getPerson(ctx);
    if (!person?.isApprover) return null;
    const rows = await ctx.db
      .query("wallUpdates")
      .withIndex("by_status", (q) => q.eq("status", "pending_approval"))
      .collect();
    const out = [];
    for (const u of rows) {
      const by = await ctx.db.get(u.createdBy);
      out.push({ ...u, createdByName: by?.name ?? "Unknown" });
    }
    return out.sort((a, b) => a._creationTime - b._creationTime);
  },
});

/** Archived and expired updates, newest first (the wall's history). */
export const history = query({
  args: {},
  handler: async (ctx) => {
    await requireNobroker(ctx);
    const now = Date.now();
    const archived = await ctx.db
      .query("wallUpdates")
      .withIndex("by_status", (q) => q.eq("status", "archived"))
      .order("desc")
      .take(100);
    const live = await ctx.db
      .query("wallUpdates")
      .withIndex("by_status", (q) => q.eq("status", "live"))
      .collect();
    return [...archived, ...live.filter((u) => !isOnWall(u, now))].sort(
      (a, b) => (b.liveAt ?? b._creationTime) - (a.liveAt ?? a._creationTime),
    );
  },
});

const updateFields = {
  kind: vKind,
  team: vTeam,
  title: v.string(),
  body: v.string(),
  bank: v.optional(v.string()),
  oldValue: v.optional(v.string()),
  newValue: v.optional(v.string()),
  effectiveFrom: v.optional(v.number()),
  expiresAt: v.optional(v.number()),
  pinned: v.boolean(),
  link: v.optional(v.string()),
  personName: v.optional(v.string()),
  metric: v.optional(v.string()),
  value: v.optional(v.number()),
  rank: v.optional(v.number()),
  period: v.optional(v.string()),
  wantsGraphic: v.boolean(),
};

type UpdateInput = {
  kind: Doc<"wallUpdates">["kind"];
  title: string;
  body: string;
  bank?: string;
  link?: string;
  oldValue?: string;
  newValue?: string;
  personName?: string;
  metric?: string;
  period?: string;
  expiresAt?: number;
  effectiveFrom?: number;
};

function clean<T extends UpdateInput>(f: T): T {
  const t = (s?: string) => (s && s.trim() ? s.trim() : undefined);
  const out = {
    ...f,
    title: f.title.trim(),
    body: f.body.trim(),
    bank: t(f.bank),
    link: t(f.link),
    oldValue: t(f.oldValue),
    newValue: t(f.newValue),
    personName: t(f.personName),
    metric: t(f.metric),
    period: t(f.period),
  };
  if (!out.title) throw new ConvexError("Add a headline.");
  if (out.title.length > 140) throw new ConvexError("Keep the headline under 140 characters.");
  if (out.body.length > 2000) throw new ConvexError("Keep the details under 2,000 characters.");
  if (out.link && !/^https:\/\//i.test(out.link)) throw new ConvexError("The link must start with https://");
  if ((out.kind === "rate_change" || out.kind === "new_bank") && !out.bank) throw new ConvexError("Name the bank.");
  if (out.expiresAt !== undefined && out.expiresAt <= Date.now()) throw new ConvexError("The end date must be in the future.");
  return out;
}

/** Posts an update. An approver's own update goes live at once; anyone else's waits for leadership. */
export const create = mutation({
  args: { ...updateFields, submit: v.boolean() },
  handler: async (ctx, { submit, ...raw }) => {
    const person = await requirePerson(ctx);
    const f = clean(raw);
    const id = await ctx.db.insert("wallUpdates", {
      ...f,
      origin: person.role === "leadership" ? "leadership" : "manual",
      status: "draft",
      createdBy: person._id,
    });
    if (submit) await submitForApproval(ctx, id, person);
    return id;
  },
});

/** Edits a draft or sent-back update (by its author), and optionally sends it for approval. */
export const edit = mutation({
  args: { id: v.id("wallUpdates"), ...updateFields, submit: v.boolean() },
  handler: async (ctx, { id, submit, ...raw }) => {
    const person = await requirePerson(ctx);
    const u = await ctx.db.get(id);
    if (!u) throw new ConvexError("This update no longer exists.");
    if (u.createdBy !== person._id) throw new ConvexError("Only the author can edit this update.");
    if (u.status !== "draft" && u.status !== "rejected" && u.status !== "pending_approval") {
      throw new ConvexError("A live update can't be edited. Archive it and post a new one.");
    }
    const f = clean(raw);
    await ctx.db.patch(id, { ...f, status: "draft" });
    if (submit) await submitForApproval(ctx, id, person);
  },
});

async function submitForApproval(ctx: MutationCtx, id: Id<"wallUpdates">, person: Doc<"people">) {
  const u = (await ctx.db.get(id))!;
  if (person.isApprover) {
    const approvalId = await ctx.db.insert("approvals", {
      subjectType: "wallUpdate",
      subjectId: id,
      gate: "leadership",
      status: "approved",
      summary: u.title,
      requestedBy: person._id,
      decidedBy: person._id,
      decidedAt: Date.now(),
      note: "Posted by an approver",
    });
    await ctx.db.patch(id, { approvalId });
    await goLive(ctx, id);
    return;
  }
  // Re-use the open approval when an author re-submits.
  let approvalId = u.approvalId;
  const open = approvalId ? await ctx.db.get(approvalId) : null;
  if (open && open.status !== "approved") {
    await ctx.db.patch(open._id, { status: "pending", summary: u.title, decidedBy: undefined, decidedAt: undefined, note: undefined });
  } else {
    approvalId = await ctx.db.insert("approvals", {
      subjectType: "wallUpdate",
      subjectId: id,
      gate: "leadership",
      status: "pending",
      summary: u.title,
      requestedBy: person._id,
    });
  }
  await ctx.db.patch(id, { status: "pending_approval", approvalId, decisionNote: undefined });
  await notify(ctx, await approverIds(ctx), {
    sourceApp: "wallkit",
    title: `Wall Kit: approve "${u.title}"`,
    body: `${person.name} · ${TEAM_LABEL[u.team]} · ${WALL_KIND_LABEL[u.kind]}`,
    link: "/wallkit/approvals",
  });
}

async function goLive(ctx: MutationCtx, id: Id<"wallUpdates">) {
  const u = (await ctx.db.get(id))!;
  const now = Date.now();
  await ctx.db.patch(id, { status: "live", liveAt: now });
  const banking = isBankingKind(u.kind);
  await emitEvent(ctx, {
    sourceApp: "wallkit",
    type: banking ? "wallkit.banking_update" : "wallkit.team_update",
    summary: u.bank ? `${u.bank}: ${u.title}` : u.title,
    subjectType: "wallUpdate",
    subjectId: id,
    team: u.team,
    priority: u.pinned ? "P0" : "normal",
    link: "/wallkit",
    payload: { kind: u.kind, bank: u.bank, oldValue: u.oldValue, newValue: u.newValue },
  });
  if (u.wantsGraphic) {
    // A graphic request in CreateVE (source "wallkit_banking"); it waits for the Brand lead.
    const eventId = await emitEvent(ctx, {
      sourceApp: "wallkit",
      type: "wallkit.graphic_wanted",
      summary: `Graphic for: ${u.bank ? `${u.bank}: ` : ""}${u.title}`,
      subjectType: "wallUpdate",
      subjectId: id,
      team: u.team,
      link: "/wallkit",
      payload: { kind: u.kind, title: u.title, body: u.body, bank: u.bank },
    });
    const requestId = await submitAutomatic(ctx, {
      source: "wallkit_banking",
      title: `${u.bank ? `${u.bank}: ` : ""}${u.title}`,
      type: "poster",
      brief: [u.title, u.oldValue || u.newValue ? `${u.oldValue ?? "?"} → ${u.newValue ?? "?"}` : "", u.body].filter(Boolean).join("\n"),
      purpose: `Bank Wall ${WALL_KIND_LABEL[u.kind].toLowerCase()} (${TEAM_LABEL[u.team]})`,
      audience: "all_vhs",
      fromEventId: eventId,
    });
    await ctx.db.patch(id, { creativeRequestId: requestId });
  }
  await notify(ctx, [u.createdBy], {
    sourceApp: "wallkit",
    title: `Live on the wall: ${u.title}`,
    link: "/wallkit",
  });
}

/** Leadership decides a waiting update: approve (goes live), send back with a note, or reject. */
export const decide = mutation({
  args: {
    id: v.id("wallUpdates"),
    decision: v.union(v.literal("approved"), v.literal("changes"), v.literal("rejected")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { id, decision, note }) => {
    const approver = await requireApprover(ctx);
    const u = await ctx.db.get(id);
    if (!u || u.status !== "pending_approval") throw new ConvexError("This update is no longer waiting for approval.");
    const n = note?.trim() || undefined;
    if (decision !== "approved" && !n) throw new ConvexError("Add a note so the author knows what to change.");
    if (u.approvalId) {
      await ctx.db.patch(u.approvalId, { status: decision, decidedBy: approver._id, decidedAt: Date.now(), note: n });
    }
    if (decision === "approved") {
      await goLive(ctx, id);
      return;
    }
    await ctx.db.patch(id, { status: "rejected", decisionNote: n });
    await notify(ctx, [u.createdBy], {
      sourceApp: "wallkit",
      title: decision === "changes" ? `Changes asked: ${u.title}` : `Not approved: ${u.title}`,
      body: n,
      link: "/wallkit/mine",
    });
  },
});

/** Takes an update off the wall. Its author, an approver or a hub admin. */
export const archive = mutation({
  args: { id: v.id("wallUpdates") },
  handler: async (ctx, { id }) => {
    const person = await requirePerson(ctx);
    const u = await ctx.db.get(id);
    if (!u) return;
    if (u.createdBy !== person._id && !person.isApprover && !person.admin) {
      throw new ConvexError("Only the author, an approver or a hub admin can archive this.");
    }
    await ctx.db.patch(id, { status: "archived", pinned: false });
  },
});

/** Pins or unpins a live update (approvers). */
export const setPinned = mutation({
  args: { id: v.id("wallUpdates"), pinned: v.boolean() },
  handler: async (ctx, { id, pinned }) => {
    await requireApprover(ctx);
    await ctx.db.patch(id, { pinned });
  },
});

// ---------- Team tasks, details and escalations (internal team) ----------

export const tasks = query({
  args: { team: v.optional(vTeam), mineOnly: v.boolean() },
  handler: async (ctx, { team, mineOnly }) => {
    const person = await getPerson(ctx);
    if (!person) return null;
    let rows: Doc<"wallTasks">[];
    if (mineOnly) {
      rows = await ctx.db
        .query("wallTasks")
        .withIndex("by_owner_status", (q) => q.eq("ownerId", person._id))
        .collect();
    } else if (team) {
      rows = await ctx.db
        .query("wallTasks")
        .withIndex("by_team_status", (q) => q.eq("team", team))
        .collect();
    } else {
      rows = await ctx.db.query("wallTasks").order("desc").take(300);
    }
    const names = new Map<string, string>();
    const out = [];
    for (const t of rows) {
      if (!names.has(t.ownerId)) names.set(t.ownerId, (await ctx.db.get(t.ownerId))?.name ?? "Unknown");
      out.push({ ...t, ownerName: names.get(t.ownerId)! });
    }
    const rank = { escalated: 0, open: 1, in_progress: 2, done: 3 } as const;
    return out.sort((a, b) => rank[a.status] - rank[b.status] || (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  },
});

export const createTask = mutation({
  args: {
    kind: union(WALL_TASK_KINDS),
    team: vTeam,
    title: v.string(),
    notes: v.string(),
    ownerId: v.optional(v.id("people")),
    dueAt: v.optional(v.number()),
    linkedUpdateId: v.optional(v.id("wallUpdates")),
  },
  handler: async (ctx, f) => {
    const person = await requirePerson(ctx);
    const title = f.title.trim();
    if (!title) throw new ConvexError("Add a title.");
    const ownerId = f.ownerId ?? person._id;
    const id = await ctx.db.insert("wallTasks", {
      kind: f.kind,
      team: f.team,
      title,
      notes: f.notes.trim(),
      ownerId,
      createdBy: person._id,
      status: f.kind === "escalation" ? "escalated" : "open",
      dueAt: f.dueAt,
      linkedUpdateId: f.linkedUpdateId,
    });
    if (f.kind === "escalation") await escalate(ctx, id, person);
    else if (ownerId !== person._id) {
      await notify(ctx, [ownerId], { sourceApp: "wallkit", title: `New task: ${title}`, body: `From ${person.name}`, link: "/wallkit/tasks" });
    }
    return id;
  },
});

async function escalate(ctx: MutationCtx, id: Id<"wallTasks">, by: Doc<"people">) {
  const t = (await ctx.db.get(id))!;
  await notify(ctx, [...(await approverIds(ctx)), t.ownerId].filter((p) => p !== by._id), {
    sourceApp: "wallkit",
    title: `Escalation (${TEAM_LABEL[t.team]}): ${t.title}`,
    body: `Raised by ${by.name}`,
    link: "/wallkit/tasks",
  });
}

export const setTaskStatus = mutation({
  args: { id: v.id("wallTasks"), status: union(WALL_TASK_STATUSES) },
  handler: async (ctx, { id, status }) => {
    const person = await requirePerson(ctx);
    const t = await ctx.db.get(id);
    if (!t) throw new ConvexError("This task no longer exists.");
    if (t.ownerId !== person._id && t.createdBy !== person._id && !person.isApprover && !person.admin) {
      throw new ConvexError("Only the owner, the person who raised it, or leadership can change this.");
    }
    await ctx.db.patch(id, { status });
    if (status === "escalated" && t.status !== "escalated") await escalate(ctx, id, person);
  },
});
