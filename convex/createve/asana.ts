// Asana adapter (7 Dec brief, Phase 3). Off until ASANA_ACCESS_TOKEN and ASANA_PROJECT_GID are
// set in the Convex environment. Then:
// - an accepted request becomes a task in the project, assigned to the person's Asana user, and
//   the request moves to To do;
// - a deadline set in CreateVE becomes the task's due date;
// - every few minutes, task columns (To do, Work in progress, Done) are read back into the stage.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "../_generated/server";
import { requireStaff } from "./lib/access";
import { staffQuery } from "./lib/functions";
import { ASANA_STAGES, asanaEnabled, dueOnFor, isAsanaStage, stageForSection, stageForTask, taskNotes } from "./lib/asana";
import { asanaCall, asanaProject } from "./lib/asanaApi";
import { activeLeads, appUrl, emailRequester, setStage } from "./lib/routing";
import { TYPE_LABEL } from "./lib/workflow";
import { cvNotify } from "./lib/notify";

const call = asanaCall;
const project = asanaProject;

/** Whether the adapter is on, for Settings and the request page. */
export const status = staffQuery({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const on = asanaEnabled();
    return {
      enabled: on,
      projectUrl: on ? `https://app.asana.com/0/${project()}` : null,
    };
  },
});

// ---------- Creating the task ----------

export const taskInput = internalQuery({
  args: { requestId: v.id("creativeRequests") },
  handler: async (ctx, { requestId }) => {
    const r = await ctx.db.get(requestId);
    if (!r) return null;
    const assignee = r.assigneeId ? await ctx.db.get(r.assigneeId) : null;
    return {
      stage: r.stage,
      asanaTaskId: r.asanaTaskId,
      name: `${TYPE_LABEL[r.type]}: ${r.title}`,
      notes: taskNotes({
        brief: r.brief,
        purpose: r.purpose,
        requesterName: r.requesterName,
        files: r.files,
        link: `${appUrl()}/requests/${r._id}`,
      }),
      // Asana takes an email as the assignee, so a user id in Settings is optional.
      assigneeAsana: assignee?.asanaUserId ?? assignee?.email,
      assigneeName: assignee?.name,
      dueOn: r.deadline !== undefined ? dueOnFor(r.deadline) : undefined,
    };
  },
});

export const createTask = internalAction({
  args: { requestId: v.id("creativeRequests") },
  handler: async (ctx, { requestId }) => {
    if (!asanaEnabled()) return;
    const input = await ctx.runQuery(internal.createve.asana.taskInput, { requestId });
    if (!input || input.stage !== "accepted" || input.asanaTaskId) return;
    try {
      const task = {
        name: input.name,
        notes: input.notes,
        projects: [project()],
        ...(input.dueOn ? { due_on: input.dueOn } : {}),
      };
      type Created = { data: { gid: string; permalink_url: string } };
      let created: Created;
      let warning: string | undefined;
      try {
        created = await call<Created>("POST", "/tasks?opt_fields=permalink_url", {
          ...task,
          ...(input.assigneeAsana ? { assignee: input.assigneeAsana } : {}),
        });
      } catch (e) {
        if (!input.assigneeAsana) throw e;
        // Most likely the person's email isn't an Asana user here: create the task unassigned.
        created = await call<Created>("POST", "/tasks?opt_fields=permalink_url", task);
        warning = `Couldn't assign the Asana task to ${input.assigneeName ?? "the assignee"} (${String((e as Error).message ?? e)}). It was created unassigned.`;
      }
      const gid = created.data.gid;
      const section = await todoSection();
      if (section) await call("POST", `/sections/${section}/addTask`, { task: gid });
      await ctx.runMutation(internal.createve.asana.taskCreated, {
        requestId,
        gid,
        url: created.data.permalink_url,
        warning,
      });
    } catch (e) {
      await ctx.runMutation(internal.createve.asana.recordError, { requestId, error: String((e as Error).message ?? e) });
    }
  },
});

/** The column new tasks go into: ASANA_SECTION_GID if set, else a column named like "To do". */
async function todoSection(): Promise<string | undefined> {
  if (process.env.ASANA_SECTION_GID) return process.env.ASANA_SECTION_GID;
  const sections = await call<{ data: { gid: string; name: string }[] }>("GET", `/projects/${project()}/sections?opt_fields=name`);
  return sections.data.find((s) => stageForSection(s.name) === "todo")?.gid;
}

export const taskCreated = internalMutation({
  args: { requestId: v.id("creativeRequests"), gid: v.string(), url: v.string(), warning: v.optional(v.string()) },
  handler: async (ctx, { requestId, gid, url, warning }) => {
    const r = await ctx.db.get(requestId);
    if (!r) return;
    await ctx.db.patch(requestId, { asanaTaskId: gid, asanaTaskUrl: url, asanaError: warning });
    if (r.stage === "accepted") {
      await setStage(ctx, r, "todo", undefined, "Asana task created");
      await emailRequester(ctx, { ...r, stage: "todo" }, "todo");
    }
    if (warning) await notifyLeads(ctx, requestId, `Asana: ${warning}`);
  },
});

export const recordError = internalMutation({
  args: { requestId: v.id("creativeRequests"), error: v.string() },
  handler: async (ctx, { requestId, error }) => {
    const r = await ctx.db.get(requestId);
    if (!r || r.asanaError === error) return;
    await ctx.db.patch(requestId, { asanaError: error.slice(0, 500) });
    await notifyLeads(ctx, requestId, `Asana problem on "${r.title}": ${error.slice(0, 120)}`);
  },
});

async function notifyLeads(ctx: MutationCtx, requestId: Id<"creativeRequests">, title: string) {
  for (const lead of await activeLeads(ctx)) {
    await cvNotify(ctx, { personId: lead._id, requestId, title });
  }
}

// ---------- Deadline: CreateVE to Asana ----------

export const pushDeadline = internalAction({
  args: { requestId: v.id("creativeRequests") },
  handler: async (ctx, { requestId }) => {
    if (!asanaEnabled()) return;
    const input = await ctx.runQuery(internal.createve.asana.taskInput, { requestId });
    if (!input?.asanaTaskId || !input.dueOn) return;
    try {
      await call("PUT", `/tasks/${input.asanaTaskId}`, { due_on: input.dueOn });
    } catch (e) {
      await ctx.runMutation(internal.createve.asana.recordError, { requestId, error: String((e as Error).message ?? e) });
    }
  },
});

// ---------- Stages: Asana to CreateVE ----------

type AsanaTask = {
  gid: string;
  completed: boolean;
  memberships?: { project?: { gid: string }; section?: { name: string } | null }[];
};

/** Reads every task in the project touched in the last 60 days and mirrors its column. Run by a cron. */
export const sync = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!asanaEnabled()) return;
    const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const updates: { gid: string; stage: (typeof ASANA_STAGES)[number] }[] = [];
    let offset: string | undefined;
    for (let page = 0; page < 20; page++) {
      const q = new URLSearchParams({
        project: project(),
        completed_since: since,
        limit: "100",
        opt_fields: "completed,memberships.project.gid,memberships.section.name",
      });
      if (offset) q.set("offset", offset);
      const res = await call<{ data: AsanaTask[]; next_page?: { offset: string } | null }>("GET", `/tasks?${q}`);
      for (const t of res.data) {
        const sectionName = t.memberships?.find((m) => m.project?.gid === project())?.section?.name;
        const stage = stageForTask({ completed: t.completed, sectionName });
        if (stage) updates.push({ gid: t.gid, stage });
      }
      offset = res.next_page?.offset;
      if (!offset) break;
    }
    for (let i = 0; i < updates.length; i += 100) {
      await ctx.runMutation(internal.createve.asana.applySync, { updates: updates.slice(i, i + 100) });
    }
  },
});

const vAsanaStage = v.union(v.literal("todo"), v.literal("in_progress"), v.literal("done"));

const DONE_WITHOUT_FILE = "Done in Asana, but no Drive link is attached in CreateVE yet. Attach it to finish.";

export const applySync = internalMutation({
  args: { updates: v.array(v.object({ gid: v.string(), stage: vAsanaStage })) },
  handler: async (ctx, { updates }) => {
    for (const { gid, stage } of updates) {
      const r = await ctx.db
        .query("creativeRequests")
        .withIndex("by_asana_task", (q) => q.eq("asanaTaskId", gid))
        .first();
      if (!r || !isAsanaStage(r.stage) || r.stage === stage) {
        if (r && r.stage === stage && r.asanaError === DONE_WITHOUT_FILE) await ctx.db.patch(r._id, { asanaError: undefined });
        continue;
      }
      if (stage === "done") {
        const asset = await ctx.db
          .query("assets")
          .withIndex("by_request_version", (q) => q.eq("requestId", r._id))
          .first();
        if (!asset) {
          // A Done request must carry its file. Hold it at Work in progress and ask for the link once.
          if (r.stage === "todo") await setStage(ctx, r, "in_progress", undefined, "Synced from Asana");
          if (r.asanaError !== DONE_WITHOUT_FILE) {
            await ctx.db.patch(r._id, { asanaError: DONE_WITHOUT_FILE });
            if (r.assigneeId) {
              await cvNotify(ctx, { personId: r.assigneeId, requestId: r._id, title: `Attach the Drive link: ${r.title}` });
            }
          }
          continue;
        }
        await setStage(ctx, r, "done", undefined, "Synced from Asana");
        await ctx.db.patch(r._id, { asanaError: undefined });
        for (const lead of await activeLeads(ctx)) {
          await cvNotify(ctx, { personId: lead._id, requestId: r._id, title: `Ready to share: ${r.title}` });
        }
        continue;
      }
      await setStage(ctx, r, stage, undefined, "Synced from Asana");
      await emailRequester(ctx, { ...r, stage }, stage);
      if (r.asanaError === DONE_WITHOUT_FILE) await ctx.db.patch(r._id, { asanaError: undefined });
    }
  },
});
