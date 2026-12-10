import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { newTest } from "./helpers";

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    const base = { active: true, isApprover: false };
    await ctx.db.insert("people", { ...base, name: "Admin", email: "admin@nobroker.in", role: "branding", admin: true, apps: [] });
    await ctx.db.insert("people", { ...base, name: "Priya", email: "priya@nobroker.in", role: "vh", apps: ["nb360"] });
    await ctx.db.insert("people", { ...base, name: "Suraj", email: "suraj@nobroker.in", role: "leadership", isApprover: true, apps: [] });
  });
  return {
    t,
    admin: t.withIdentity({ email: "admin@nobroker.in" }),
    priya: t.withIdentity({ email: "priya@nobroker.in" }),
    suraj: t.withIdentity({ email: "suraj@nobroker.in" }),
    huma: t.withIdentity({ email: "huma@nobroker.in" }),
  };
}

describe("CreateVE in the hub", () => {
  it("sets up the first Brand lead from a hub admin, who adds the team", async () => {
    const { admin, huma } = await setup();
    expect((await admin.query(api.createve.people.me, {})).setupNeeded).toBe(true);
    await admin.mutation(api.createve.people.setUpFirstLead, { name: "Admin" });
    const me = await admin.query(api.createve.people.me, {});
    expect(me.person?.role).toBe("branding_lead");
    await admin.mutation(api.createve.people.upsert, {
      name: "Huma", email: "huma@nobroker.in", role: "graphics", active: true, away: false,
    });
    const h = await huma.query(api.createve.people.me, {});
    expect(h.person?.role).toBe("graphics");
    // The Brand team gets the Socials tile too.
    const hub = await huma.query(api.people.me, {});
    expect(hub.person?.apps.sort()).toEqual(["createve", "socials"]);
  });

  it("routes an NB 360 request: raised by a VH, approved by the Brand lead, sent to graphics", async () => {
    const { admin, priya, huma } = await setup();
    await admin.mutation(api.createve.people.setUpFirstLead, { name: "Admin" });
    await admin.mutation(api.createve.people.upsert, { name: "Huma", email: "huma@nobroker.in", role: "graphics", active: true, away: false });
    const { trackingCode } = await priya.mutation(api.createve.requester.raise, {
      title: "Diwali poster", type: "poster", style: "minimalistic", brief: "Offer poster", purpose: "WhatsApp", files: [], audience: "one_vh",
    });
    expect(trackingCode).toHaveLength(12);
    const [mine] = await priya.query(api.createve.requester.mine, {});
    expect(mine.stage).toBe("raised");
    expect(await admin.query(api.createve.requests.approvalCount, {})).toBe(1);

    const queue = await admin.query(api.createve.requests.approvalQueue, {});
    const id = queue.toApprove[0]._id;
    const res = await admin.mutation(api.createve.requests.approve, { id });
    expect(res.assignee).toBe("Huma");
    expect(await huma.query(api.createve.requests.unreadCount, {})).toBe(1);
    const [after] = await priya.query(api.createve.requester.mine, {});
    expect(after.stage).toBe("accepted");
    // Priya hears about it in the hub bell, linked to NB 360.
    const bell = await priya.query(api.notifications.mine, {});
    expect(bell.items.some((n) => n.link === "/nb360/requests")).toBe(true);
  });

  it("raises a CreateVE request when a Bank Wall update that wants a graphic goes live", async () => {
    const { t, admin, suraj } = await setup();
    await admin.mutation(api.createve.people.setUpFirstLead, { name: "Admin" });
    await suraj.mutation(api.wallkit.create, {
      kind: "rate_change", team: "banking_alliance", title: "ROI revised", body: "", bank: "HDFC Bank",
      oldValue: "8.50%", newValue: "8.35%", pinned: false, wantsGraphic: true, submit: true,
    });
    const reqs = await t.run((ctx) => ctx.db.query("creativeRequests").collect());
    expect(reqs).toHaveLength(1);
    expect(reqs[0].source).toBe("wallkit_banking");
    expect(reqs[0].title).toBe("HDFC Bank: ROI revised");
    expect(await admin.query(api.createve.requests.approvalCount, {})).toBe(1);
  });

  it("keeps people without a CreateVE role out", async () => {
    const { priya } = await setup();
    const me = await priya.query(api.createve.people.me, {});
    expect(me.person).toBeNull();
    expect(me.setupNeeded).toBe(false);
    await expect(priya.query(api.createve.requests.board, {} as never)).rejects.toThrow();
  });
});
