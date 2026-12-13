// Pure helpers for the Asana adapter. No Convex imports, so they can be unit tested.
//
// The adapter is off until both ASANA_ACCESS_TOKEN and ASANA_PROJECT_GID are set in the
// Convex deployment's environment. While it is off, stages are moved by hand in CreateVE.
import type { Stage } from "./workflow";

export function asanaEnabled(): boolean {
  return Boolean(process.env.ASANA_ACCESS_TOKEN && process.env.ASANA_PROJECT_GID);
}

/** Stages that Asana owns once a request has a task. */
export const ASANA_STAGES = ["todo", "in_progress", "done"] as const satisfies readonly Stage[];
export type AsanaStage = (typeof ASANA_STAGES)[number];

export function isAsanaStage(stage: Stage): stage is AsanaStage {
  return (ASANA_STAGES as readonly Stage[]).includes(stage);
}

/**
 * Maps an Asana board column to a CreateVE stage by its name: "To do", "Work in progress"
 * (or "In progress", "Doing", "WIP") and "Done". Any other column returns null, and the
 * request's stage is left alone.
 */
export function stageForSection(name: string | undefined | null): AsanaStage | null {
  const n = (name ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!n) return null;
  if (n === "todo" || n === "backlog" || n === "queue" || n === "upnext") return "todo";
  if (n.includes("progress") || n === "wip" || n === "doing") return "in_progress";
  if (n === "done" || n === "complete" || n === "completed") return "done";
  return null;
}

/** A completed task is Done whatever column it sits in. */
export function stageForTask(task: { completed: boolean; sectionName?: string | null }): AsanaStage | null {
  if (task.completed) return "done";
  return stageForSection(task.sectionName);
}

/** Asana's due_on (YYYY-MM-DD) for a CreateVE deadline, which is stored as the end of a day in IST. */
export function dueOnFor(deadline: number): string {
  return new Date(deadline + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function taskNotes(r: {
  brief: string;
  purpose: string;
  requesterName?: string;
  files: string[];
  link: string;
}): string {
  return [
    r.brief,
    "",
    `Purpose: ${r.purpose}`,
    `Requested by: ${r.requesterName ?? "automatic source"}`,
    ...(r.files.length ? ["", "Reference files:", ...r.files] : []),
    "",
    `CreateVE: ${r.link}`,
    "Move this task across To do, Work in progress and Done; CreateVE follows. Attach the Drive link in CreateVE before Done.",
  ].join("\n");
}

// ---------- Tasksheet ----------

export type SheetTask = {
  gid: string;
  name: string;
  dueOn: string | null;
  completed: boolean;
  url: string | null;
  projectGid: string | null;
  projectName: string | null;
  sectionGid: string | null;
  sectionName: string | null;
  otherProjects: string[];
};

export type RawSheetTask = {
  gid: string;
  name?: string;
  due_on?: string | null;
  completed?: boolean;
  permalink_url?: string;
  memberships?: { project?: { gid: string; name?: string } | null; section?: { gid: string; name?: string } | null }[];
};

/** Fields to ask Asana for, to build a tasksheet row. */
export const SHEET_FIELDS =
  "name,due_on,completed,permalink_url,memberships.project.name,memberships.section.name";

/**
 * One tasksheet row. A task can sit in several projects; the row shows one (CreateVE's own
 * project first) with its column, and names the others.
 */
export function sheetRow(t: RawSheetTask, preferProject?: string): SheetTask {
  const ms = (t.memberships ?? []).filter((m) => m.project);
  const main = ms.find((m) => m.project!.gid === preferProject) ?? ms[0];
  return {
    gid: t.gid,
    name: t.name ?? "",
    dueOn: t.due_on ?? null,
    completed: Boolean(t.completed),
    url: t.permalink_url ?? null,
    projectGid: main?.project?.gid ?? null,
    projectName: main?.project?.name ?? null,
    sectionGid: main?.section?.gid ?? null,
    sectionName: main?.section?.name ?? null,
    otherProjects: ms.filter((m) => m !== main).map((m) => m.project!.name ?? m.project!.gid),
  };
}

/** Open tasks first by due date (none last), then done ones. */
export function sortSheet(rows: SheetTask[]): SheetTask[] {
  return [...rows].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.dueOn !== b.dueOn) return a.dueOn === null ? 1 : b.dueOn === null ? -1 : a.dueOn < b.dueOn ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function isDueOn(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

/** A CreateVE deadline (end of the day in IST) for an Asana due_on. */
export function deadlineForDueOn(dueOn: string): number {
  return new Date(`${dueOn}T23:59:00+05:30`).getTime();
}
