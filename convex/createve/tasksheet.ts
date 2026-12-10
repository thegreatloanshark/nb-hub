// The tasksheet: every Asana task assigned to the person using CreateVE, in any project, editable
// from CreateVE. Edits go straight to Asana. With Asana OAuth set up (ASANA_CLIENT_ID/SECRET) each
// person connects their own Asana and the sheet works as them; otherwise the shared
// ASANA_ACCESS_TOKEN is used and tasks are looked up by the person's email.
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type ActionCtx } from "../_generated/server";
import { getViewer } from "./lib/access";
import {
  SHEET_FIELDS,
  asanaEnabled,
  deadlineForDueOn,
  isDueOn,
  sheetRow,
  sortSheet,
  type RawSheetTask,
  type SheetTask,
} from "./lib/asana";
import { asanaCall, asanaProject } from "./lib/asanaApi";
import { staffAction } from "./lib/functions";
import { asanaOAuthEnabled, asanaTokenFor } from "./asanaAuth";
import { isClosed, normalizeEmail } from "./lib/workflow";

type Viewer = { id: Id<"people">; email: string; name: string };
type Linked = { gid: string; requestId: Id<"creativeRequests">; title: string };
export type SheetRow = SheetTask & { request: { id: Id<"creativeRequests">; title: string } | null };
type Section = { gid: string; name: string };

export const viewer = internalQuery({
  args: {},
  handler: async (ctx): Promise<Viewer | null> => {
    const p = await getViewer(ctx);
    return p ? { id: p._id, email: p.email, name: p.name } : null;
  },
});

export const linkedRequests = internalQuery({
  args: { gids: v.array(v.string()) },
  handler: async (ctx, { gids }): Promise<Linked[]> => {
    const out: Linked[] = [];
    for (const gid of gids) {
      const r = await ctx.db
        .query("creativeRequests")
        .withIndex("by_asana_task", (q) => q.eq("asanaTaskId", gid))
        .first();
      if (r) out.push({ gid, requestId: r._id, title: r.title });
    }
    return out;
  },
});

async function requireViewer(ctx: ActionCtx): Promise<Viewer> {
  const me: Viewer | null = await ctx.runQuery(internal.createve.tasksheet.viewer, {});
  if (!me) throw new ConvexError("You don't have access to CreateVE. Ask the Brand lead to add you.");
  return me;
}

/** Whose Asana the sheet uses: my own connection, or the shared token looking me up by email. Null: connect first. */
type Who = { token?: string; assignee: string; owns: (a: { gid?: string; email?: string } | null | undefined) => boolean };

async function who(ctx: ActionCtx, me: Viewer): Promise<Who | null> {
  if (asanaOAuthEnabled()) {
    const t = await asanaTokenFor(ctx, me.id);
    if (!t) return null;
    return { token: t.token, assignee: "me", owns: (a) => a?.gid === t.userGid };
  }
  return {
    assignee: me.email,
    owns: (a) => Boolean(a?.email) && normalizeEmail(a!.email!) === normalizeEmail(me.email),
  };
}

/** The sheet works with either the shared Asana token or each person's own connection. */
function sheetOn(): boolean {
  return asanaEnabled() || asanaOAuthEnabled();
}

async function workspace(token?: string): Promise<string> {
  if (process.env.ASANA_WORKSPACE_GID) return process.env.ASANA_WORKSPACE_GID;
  if (!process.env.ASANA_PROJECT_GID) {
    // No CreateVE project yet: use the person's own workspace (the NoBroker one if they have several).
    const me = await asanaCall<{ data: { workspaces?: { gid: string; name?: string }[] } }>(
      "GET",
      "/users/me?opt_fields=workspaces.name",
      undefined,
      token,
    );
    const list = me.data.workspaces ?? [];
    const ws = list.find((w) => /nobroker/i.test(w.name ?? "")) ?? list[0];
    if (!ws) throw new Error("Your Asana account has no workspace.");
    return ws.gid;
  }
  const p = await asanaCall<{ data: { workspace: { gid: string } } }>(
    "GET",
    `/projects/${asanaProject()}?opt_fields=workspace`,
    undefined,
    token,
  );
  return p.data.workspace.gid;
}

function friendly(e: unknown, email: string): string {
  const msg = String((e as Error)?.message ?? e);
  if (/Asana (400|404)/.test(msg) && /assignee|user|Not a recognized ID|Unknown object/i.test(msg)) {
    return `Asana doesn't know ${email} in this workspace. Ask the Brand lead to invite that email to Asana.`;
  }
  return msg;
}

async function withLinks(ctx: ActionCtx, rows: SheetTask[]): Promise<SheetRow[]> {
  const linked: Linked[] = rows.length
    ? await ctx.runQuery(internal.createve.tasksheet.linkedRequests, { gids: rows.map((r) => r.gid) })
    : [];
  const byGid = new Map(linked.map((l) => [l.gid, l]));
  return rows.map((r) => {
    const l = byGid.get(r.gid);
    return { ...r, request: l ? { id: l.requestId, title: l.title } : null };
  });
}

/** All my Asana tasks: open ones, plus those done in the last 14 days if asked. */
export const list = staffAction({
  args: { includeDone: v.optional(v.boolean()) },
  handler: async (
    ctx,
    { includeDone },
  ): Promise<
    | { enabled: false }
    | { enabled: true; needsConnect: true }
    | { enabled: true; error: string; tasks: []; sections: Record<string, Section[]> }
    | { enabled: true; error: null; tasks: SheetRow[]; sections: Record<string, Section[]> }
  > => {
    const me = await requireViewer(ctx);
    if (!sheetOn()) return { enabled: false };
    const as = await who(ctx, me);
    if (!as) return { enabled: true, needsConnect: true };
    const token = as.token;
    try {
      const ws = await workspace(token);
      const since = includeDone ? new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString() : "now";
      const raw: RawSheetTask[] = [];
      let offset: string | undefined;
      for (let page = 0; page < 10; page++) {
        const q = new URLSearchParams({
          assignee: as.assignee,
          workspace: ws,
          completed_since: since,
          limit: "100",
          opt_fields: SHEET_FIELDS,
        });
        if (offset) q.set("offset", offset);
        const res = await asanaCall<{ data: RawSheetTask[]; next_page?: { offset: string } | null }>(
          "GET",
          `/tasks?${q}`,
          undefined,
          token,
        );
        raw.push(...res.data);
        offset = res.next_page?.offset;
        if (!offset) break;
      }
      const rows = sortSheet(raw.map((t) => sheetRow(t, asanaProject())));
      const projectGids = [...new Set(rows.map((r) => r.projectGid).filter((g): g is string => Boolean(g)))].slice(0, 30);
      const sections: Record<string, Section[]> = {};
      await Promise.all(
        projectGids.map(async (gid) => {
          try {
            const res = await asanaCall<{ data: Section[] }>("GET", `/projects/${gid}/sections?opt_fields=name`, undefined, token);
            sections[gid] = res.data.map((s) => ({ gid: s.gid, name: s.name }));
          } catch {
            // A project we can't read the columns of: the row shows its column without a picker.
          }
        }),
      );
      return { enabled: true, error: null, tasks: await withLinks(ctx, rows), sections };
    } catch (e) {
      return { enabled: true, error: token ? String((e as Error)?.message ?? e) : friendly(e, me.email), tasks: [], sections: {} };
    }
  },
});

/**
 * Edits one of my Asana tasks: its name, done, due date or column. Only tasks assigned to me.
 * If the task belongs to a CreateVE request, the request follows (deadline now, stage at the next sync).
 */
export const update = staffAction({
  args: {
    gid: v.string(),
    name: v.optional(v.string()),
    completed: v.optional(v.boolean()),
    dueOn: v.optional(v.union(v.string(), v.null())),
    sectionGid: v.optional(v.string()),
  },
  handler: async (ctx, { gid, name, completed, dueOn, sectionGid }): Promise<SheetRow> => {
    const me = await requireViewer(ctx);
    if (!sheetOn()) throw new ConvexError("Asana isn't set up yet.");
    if (!/^\d+$/.test(gid)) throw new ConvexError("That isn't an Asana task.");
    if (name !== undefined && !name.trim()) throw new ConvexError("A task needs a name.");
    if (typeof dueOn === "string" && !isDueOn(dueOn)) throw new ConvexError("Pick a valid due date.");
    const as = await who(ctx, me);
    if (!as) throw new ConvexError("Connect your Asana first.");
    const token = as.token;

    type Current = {
      data: { assignee?: { gid?: string; email?: string } | null; memberships?: { project?: { gid: string } | null }[] };
    };
    const current = await asanaCall<Current>(
      "GET",
      `/tasks/${gid}?opt_fields=assignee.gid,assignee.email,memberships.project.gid`,
      undefined,
      token,
    ).catch((e) => {
      throw new ConvexError(String((e as Error).message ?? e));
    });
    if (!as.owns(current.data.assignee)) throw new ConvexError("This task isn't assigned to you in Asana.");

    try {
      const changes: Record<string, unknown> = {};
      if (name !== undefined) changes.name = name.trim();
      if (completed !== undefined) changes.completed = completed;
      if (dueOn !== undefined) changes.due_on = dueOn;
      if (Object.keys(changes).length) await asanaCall("PUT", `/tasks/${gid}`, changes, token);

      if (sectionGid) {
        if (!/^\d+$/.test(sectionGid)) throw new Error("That isn't an Asana column.");
        const section = await asanaCall<{ data: { project?: { gid: string } } }>(
          "GET",
          `/sections/${sectionGid}?opt_fields=project.gid`,
          undefined,
          token,
        );
        const inProject = (current.data.memberships ?? []).some((m) => m.project?.gid === section.data.project?.gid);
        if (!inProject) throw new Error("That column is in a different project.");
        await asanaCall("POST", `/sections/${sectionGid}/addTask`, { task: gid }, token);
      }
    } catch (e) {
      throw new ConvexError(String((e as Error).message ?? e));
    }

    const fresh = await asanaCall<{ data: RawSheetTask }>("GET", `/tasks/${gid}?opt_fields=${SHEET_FIELDS}`, undefined, token);
    const [row] = await withLinks(ctx, [sheetRow(fresh.data, asanaProject())]);
    if (row.request) {
      if (typeof dueOn === "string") {
        await ctx.runMutation(internal.createve.tasksheet.followDueOn, { requestId: row.request.id, dueOn, by: me.id });
      }
      if (completed !== undefined || sectionGid) await ctx.scheduler.runAfter(0, internal.createve.asana.sync, {});
    }
    return row;
  },
});

/** A due date changed in the tasksheet becomes the linked request's deadline. */
export const followDueOn = internalMutation({
  args: { requestId: v.id("creativeRequests"), dueOn: v.string(), by: v.id("people") },
  handler: async (ctx, { requestId, dueOn, by }) => {
    const r = await ctx.db.get(requestId);
    if (!r || isClosed(r.stage)) return;
    await ctx.db.patch(requestId, { deadline: deadlineForDueOn(dueOn), deadlineSetBy: by });
  },
});
