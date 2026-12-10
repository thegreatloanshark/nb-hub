import { describe, expect, it } from "vitest";
import { gridColumns } from "../src/lib/modules";
import { isNobrokerEmail, parseEmailList } from "../convex/lib/roles";
import { isOnWall, wallOrder } from "../convex/lib/wallkit";

describe("hub grid", () => {
  it("keeps rows even with at most 3 per row", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => gridColumns(n))).toEqual([1, 2, 3, 2, 3, 3, 3, 3, 3]);
  });
  it("drops columns on narrow screens", () => {
    expect(gridColumns(7, 2)).toBe(2);
    expect(gridColumns(7, 1)).toBe(1);
  });
});

describe("roles", () => {
  it("parses the admin list", () => {
    expect(parseEmailList(" A@nobroker.in, b@nobroker.in;bad ")).toEqual(["a@nobroker.in", "b@nobroker.in"]);
  });
  it("checks the work domain", () => {
    expect(isNobrokerEmail("x@NoBroker.in")).toBe(true);
    expect(isNobrokerEmail("x@nobroker.in.evil.com")).toBe(false);
    expect(isNobrokerEmail("x@gmail.com")).toBe(false);
  });
});

describe("wall", () => {
  it("shows live, unexpired updates", () => {
    expect(isOnWall({ status: "live" }, 10)).toBe(true);
    expect(isOnWall({ status: "live", expiresAt: 5 }, 10)).toBe(false);
    expect(isOnWall({ status: "pending_approval" }, 10)).toBe(false);
  });
  it("puts pinned first, then newest", () => {
    const rows = [
      { id: "a", pinned: false, liveAt: 3, _creationTime: 1 },
      { id: "b", pinned: true, liveAt: 1, _creationTime: 1 },
      { id: "c", pinned: false, liveAt: 5, _creationTime: 1 },
    ];
    expect(rows.sort(wallOrder).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
});
