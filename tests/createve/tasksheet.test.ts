import { describe, expect, it } from "vitest";
import { deadlineForDueOn, dueOnFor, isDueOn, sheetRow, sortSheet } from "../../convex/createve/lib/asana";

const CREATEVE = "100";

describe("tasksheet rows", () => {
  it("shows CreateVE's project first and names the others", () => {
    const row = sheetRow(
      {
        gid: "1",
        name: "Banner",
        due_on: "2026-12-10",
        completed: false,
        permalink_url: "https://app.asana.com/x",
        memberships: [
          { project: { gid: "200", name: "Branding" }, section: { gid: "21", name: "BAU Tasks" } },
          { project: { gid: CREATEVE, name: "CreateVE Requests" }, section: { gid: "11", name: "To do" } },
        ],
      },
      CREATEVE,
    );
    expect(row).toMatchObject({
      projectGid: CREATEVE,
      projectName: "CreateVE Requests",
      sectionGid: "11",
      sectionName: "To do",
      otherProjects: ["Branding"],
      dueOn: "2026-12-10",
    });
  });

  it("handles a task in no project", () => {
    const row = sheetRow({ gid: "2", name: "Personal" }, CREATEVE);
    expect(row).toMatchObject({ projectGid: null, sectionGid: null, dueOn: null, completed: false, otherProjects: [] });
  });

  it("sorts open tasks by due date, undated after, done last", () => {
    const base = sheetRow({ gid: "0", name: "" });
    const rows = [
      { ...base, gid: "a", name: "done", completed: true, dueOn: "2026-01-01" },
      { ...base, gid: "b", name: "no date" },
      { ...base, gid: "c", name: "later", dueOn: "2026-12-20" },
      { ...base, gid: "d", name: "sooner", dueOn: "2026-12-08" },
    ];
    expect(sortSheet(rows).map((r) => r.gid)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("tasksheet due dates", () => {
  it("accepts only real dates", () => {
    expect(isDueOn("2026-12-31")).toBe(true);
    expect(isDueOn("2026-13-01")).toBe(false);
    expect(isDueOn("31-12-2026")).toBe(false);
    expect(isDueOn("")).toBe(false);
  });

  it("round-trips with the request deadline", () => {
    expect(dueOnFor(deadlineForDueOn("2026-12-31"))).toBe("2026-12-31");
  });
});
