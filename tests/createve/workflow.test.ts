import { describe, expect, it } from "vitest";
import {
  STAGES,
  canMove,
  canSetDeadline,
  checkMove,
  driveFileIdFromLink,
  isNobrokerEmail,
  roleForType,
  type Role,
  type Stage,
} from "../../convex/createve/lib/workflow";

const base = { actorRole: "graphics" as Role, actorIsAssignee: true, hasDeadline: true, assetCount: 1 };

describe("routing by type", () => {
  it("sends video to the video role, graphics to graphics, the rest to the Brand lead", () => {
    expect(roleForType("video")).toBe("video");
    for (const t of ["poster", "infographic", "deck_pdf", "deck_ppt"] as const) expect(roleForType(t)).toBe("graphics");
    expect(roleForType("event")).toBe("branding_lead");
    expect(roleForType("other")).toBe("branding_lead");
  });
});

describe("stage transitions", () => {
  it("follows the Kanban order", () => {
    expect(canMove("raised", "accepted")).toBe(true);
    expect(canMove("accepted", "todo")).toBe(true);
    expect(canMove("todo", "in_progress")).toBe(true);
    expect(canMove("in_progress", "done")).toBe(true);
    expect(canMove("done", "shared")).toBe(true);
    expect(canMove("done", "delivered")).toBe(true);
  });

  it("does not skip stages or leave a closed stage", () => {
    expect(canMove("todo", "done")).toBe(false);
    expect(canMove("accepted", "in_progress")).toBe(false);
    expect(canMove("raised", "todo")).toBe(false);
    for (const closed of ["shared", "delivered", "declined"] as Stage[]) {
      for (const to of STAGES) expect(canMove(closed, to)).toBe(false);
    }
  });
});

describe("checkMove", () => {
  it("needs a deadline before work starts, not before To do", () => {
    expect(checkMove({ ...base, from: "accepted", to: "todo", hasDeadline: false }).ok).toBe(true);
    expect(checkMove({ ...base, from: "todo", to: "in_progress", hasDeadline: false }).ok).toBe(false);
    expect(checkMove({ ...base, from: "todo", to: "in_progress" }).ok).toBe(true);
  });

  it("needs a delivered file before Done", () => {
    expect(checkMove({ ...base, from: "in_progress", to: "done", assetCount: 0 }).ok).toBe(false);
    expect(checkMove({ ...base, from: "in_progress", to: "done" }).ok).toBe(true);
  });

  it("only lets the assignee or the Brand lead move work", () => {
    expect(checkMove({ ...base, from: "todo", to: "in_progress", actorIsAssignee: false }).ok).toBe(false);
    expect(
      checkMove({ ...base, from: "todo", to: "in_progress", actorIsAssignee: false, actorRole: "branding_lead" }).ok,
    ).toBe(true);
  });

  it("keeps sharing, delivering and declining to the Brand lead", () => {
    for (const to of ["shared", "delivered"] as Stage[]) {
      expect(checkMove({ ...base, from: "done", to }).ok).toBe(false);
      expect(checkMove({ ...base, from: "done", to, actorRole: "branding_lead" }).ok).toBe(true);
    }
    expect(checkMove({ ...base, from: "todo", to: "declined" }).ok).toBe(false);
    expect(checkMove({ ...base, from: "todo", to: "declined", actorRole: "branding_lead", actorIsAssignee: false }).ok).toBe(true);
  });
});

describe("approval", () => {
  const lead = { ...base, actorRole: "branding_lead" as Role, actorIsAssignee: false };

  it("waits for the Brand lead: a new request can be approved or declined, not sent for review", () => {
    expect(canMove("raised", "accepted")).toBe(true);
    expect(canMove("raised", "in_review")).toBe(false);
    expect(canMove("raised", "declined")).toBe(true);
    expect(canMove("in_review", "accepted")).toBe(true);
    expect(canMove("in_review", "declined")).toBe(true);
    expect(canMove("in_review", "todo")).toBe(false);
  });

  it("keeps approving and declining to the Brand lead", () => {
    for (const to of ["accepted", "declined"] as Stage[]) {
      expect(checkMove({ ...lead, from: "raised", to }).ok).toBe(true);
      expect(checkMove({ ...base, from: "raised", to }).ok).toBe(false);
      expect(checkMove({ ...base, actorRole: "leadership", actorIsReviewer: true, from: "raised", to }).ok).toBe(false);
    }
  });

  it("lets the Brand lead (or its earlier reviewer) decide a request left in review", () => {
    const reviewer = { ...base, actorRole: "leadership" as Role, actorIsAssignee: false, actorIsReviewer: true };
    for (const to of ["accepted", "declined"] as Stage[]) {
      expect(checkMove({ ...reviewer, from: "in_review", to }).ok).toBe(true);
      expect(checkMove({ ...lead, from: "in_review", to }).ok).toBe(true);
      expect(checkMove({ ...base, from: "in_review", to }).ok).toBe(false);
    }
  });
});

describe("deadlines", () => {
  it("lets only the assignee set a video deadline", () => {
    expect(canSetDeadline({ type: "video", actorRole: "video", actorIsAssignee: true })).toBe(true);
    expect(canSetDeadline({ type: "video", actorRole: "branding_lead", actorIsAssignee: false })).toBe(false);
  });

  it("lets the assignee or the Brand lead set other deadlines", () => {
    expect(canSetDeadline({ type: "poster", actorRole: "graphics", actorIsAssignee: true })).toBe(true);
    expect(canSetDeadline({ type: "poster", actorRole: "branding_lead", actorIsAssignee: false })).toBe(true);
    expect(canSetDeadline({ type: "poster", actorRole: "internal", actorIsAssignee: false })).toBe(false);
  });
});

describe("emails and links", () => {
  it("accepts only nobroker.in addresses", () => {
    expect(isNobrokerEmail(" Someone@NoBroker.in ")).toBe(true);
    expect(isNobrokerEmail("someone@gmail.com")).toBe(false);
    expect(isNobrokerEmail("someone@nobroker.in.evil.com")).toBe(false);
    expect(isNobrokerEmail("@nobroker.in")).toBe(false);
  });

  it("reads Drive file ids and rejects other hosts", () => {
    expect(driveFileIdFromLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")).toBe("1AbCdEfGhIjKlMnOp");
    expect(driveFileIdFromLink("https://docs.google.com/presentation/d/1AbCdEfGhIjKlMnOp/edit")).toBe("1AbCdEfGhIjKlMnOp");
    expect(driveFileIdFromLink("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp");
    expect(driveFileIdFromLink("https://evil.com/file/d/1AbCdEfGhIjKlMnOp/view")).toBeUndefined();
    expect(driveFileIdFromLink("not a link")).toBeUndefined();
  });
});
