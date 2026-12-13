import { afterEach, describe, expect, it } from "vitest";
import { asanaEnabled, dueOnFor, stageForSection, stageForTask } from "../../convex/createve/lib/asana";
import { fromDateInput } from "../../src/lib/cvformat";

describe("Asana columns", () => {
  it("maps the board's columns to stages by name", () => {
    expect(stageForSection("To do")).toBe("todo");
    expect(stageForSection("TODO")).toBe("todo");
    expect(stageForSection("Work in progress")).toBe("in_progress");
    expect(stageForSection("In Progress")).toBe("in_progress");
    expect(stageForSection("WIP")).toBe("in_progress");
    expect(stageForSection("Done")).toBe("done");
  });

  it("leaves the stage alone for other columns", () => {
    expect(stageForSection("BAU Tasks")).toBeNull();
    expect(stageForSection("Ongoing Tasks")).toBeNull();
    expect(stageForSection("Untitled section")).toBeNull();
    expect(stageForSection(undefined)).toBeNull();
  });

  it("treats a completed task as Done in any column", () => {
    expect(stageForTask({ completed: true, sectionName: "To do" })).toBe("done");
    expect(stageForTask({ completed: false, sectionName: "Work in progress" })).toBe("in_progress");
    expect(stageForTask({ completed: false, sectionName: "BAU Tasks" })).toBeNull();
  });
});

describe("due dates", () => {
  it("sends the deadline's IST date", () => {
    expect(dueOnFor(fromDateInput("2026-12-15"))).toBe("2026-12-15");
  });
});

describe("switch", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("is off unless both the token and the project are set", () => {
    delete process.env.ASANA_ACCESS_TOKEN;
    delete process.env.ASANA_PROJECT_GID;
    expect(asanaEnabled()).toBe(false);
    process.env.ASANA_ACCESS_TOKEN = "x";
    expect(asanaEnabled()).toBe(false);
    process.env.ASANA_PROJECT_GID = "1";
    expect(asanaEnabled()).toBe(true);
  });
});
