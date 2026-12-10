import { describe, expect, it } from "vitest";
import { canSetDeadline, checkMove, decidesRequests, isViewOnly, ROLE_LABEL, seesApprovals } from "../../convex/createve/lib/workflow";
import { canUseSocials } from "../../convex/createve/lib/socials";

describe("Admin (Brand Main)", () => {
  it("sees Approvals, like the Brand lead, and is view-only", () => {
    expect(seesApprovals("brand_admin")).toBe(true);
    expect(seesApprovals("branding_lead")).toBe(true);
    expect(seesApprovals("graphics")).toBe(false);
    expect(isViewOnly("brand_admin")).toBe(true);
    expect(isViewOnly("branding_lead")).toBe(false);
    expect(ROLE_LABEL.brand_admin).toMatch(/approves requests/);
    expect(decidesRequests("brand_admin")).toBe(true);
    expect(decidesRequests("graphics")).toBe(false);
  });
  it("approves or declines new requests", () => {
    for (const to of ["accepted", "declined"] as const) {
      expect(
        checkMove({ from: "raised", to, actorRole: "brand_admin", actorIsAssignee: false, hasDeadline: false, assetCount: 0 }).ok,
      ).toBe(true);
    }
  });
  it("can't share, deliver, decline started work, move work or set deadlines", () => {
    for (const [from, to] of [
      ["done", "shared"],
      ["done", "delivered"],
      ["todo", "declined"],
      ["todo", "in_progress"],
    ] as const) {
      expect(
        checkMove({ from, to, actorRole: "brand_admin", actorIsAssignee: false, hasDeadline: true, assetCount: 1 }).ok,
      ).toBe(false);
    }
    expect(canSetDeadline({ type: "poster", actorRole: "brand_admin", actorIsAssignee: false })).toBe(false);
    expect(canUseSocials("brand_admin")).toBe(false);
  });
});
