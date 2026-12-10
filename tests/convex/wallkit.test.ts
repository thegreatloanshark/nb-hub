import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.*s");

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const base = { active: true, apps: [] as never[], isApprover: false };
    const author = await ctx.db.insert("people", { ...base, name: "Asha", email: "asha@nobroker.in", role: "banking_alliance" });
    const leader = await ctx.db.insert("people", { ...base, name: "Suraj", email: "suraj@nobroker.in", role: "leadership", isApprover: true });
    return { author, leader };
  });
  const author = t.withIdentity({ email: "asha@nobroker.in" });
  const leader = t.withIdentity({ email: "suraj@nobroker.in" });
  const office = t.withIdentity({ email: "someone@nobroker.in" });
  const outsider = t.withIdentity({ email: "x@gmail.com" });
  return { t, ids, author, leader, office, outsider };
}

const rate = {
  kind: "rate_change" as const,
  team: "banking_alliance" as const,
  title: "Home loan ROI revised",
  body: "Effective Monday.",
  bank: "HDFC Bank",
  oldValue: "8.50%",
  newValue: "8.35%",
  pinned: false,
  wantsGraphic: true,
};

describe("Bank Wall Kit", () => {
  it("waits for leadership, then goes live for everyone and raises a graphic event", async () => {
    const { t, author, leader, office, outsider } = await setup();
    const id = await author.mutation(api.wallkit.create, { ...rate, submit: true });
    expect(await office.query(api.wallkit.wall, {})).toHaveLength(0);
    const pending = await leader.query(api.wallkit.pending, {});
    expect(pending).toHaveLength(1);
    expect(await author.query(api.wallkit.pending, {})).toBeNull();
    const bell = await leader.query(api.notifications.mine, {});
    expect(bell.unread).toBe(1);

    await expect(author.mutation(api.wallkit.decide, { id, decision: "approved" })).rejects.toThrow(/leadership/);
    await leader.mutation(api.wallkit.decide, { id, decision: "approved" });

    const wall = await office.query(api.wallkit.wall, {});
    expect(wall.map((u) => u.title)).toEqual(["Home loan ROI revised"]);
    await expect(outsider.query(api.wallkit.wall, {})).rejects.toThrow(/NoBroker/);

    const events = await t.run((ctx) => ctx.db.query("events").collect());
    expect(events.map((e) => e.type).sort()).toEqual(["wallkit.banking_update", "wallkit.graphic_wanted"]);
  });

  it("needs a note to send back, and the author can fix and resubmit", async () => {
    const { author, leader } = await setup();
    const id = await author.mutation(api.wallkit.create, { ...rate, submit: true });
    await expect(leader.mutation(api.wallkit.decide, { id, decision: "changes" })).rejects.toThrow(/note/);
    await leader.mutation(api.wallkit.decide, { id, decision: "changes", note: "Add the effective date" });
    const [mine] = await author.query(api.wallkit.mine, {});
    expect(mine.status).toBe("rejected");
    expect(mine.decisionNote).toBe("Add the effective date");
    await author.mutation(api.wallkit.edit, { id, ...rate, body: "From 15 Dec.", submit: true });
    expect(await leader.query(api.wallkit.pending, {})).toHaveLength(1);
  });

  it("posts an approver's own update live at once", async () => {
    const { leader, office } = await setup();
    await leader.mutation(api.wallkit.create, { ...rate, wantsGraphic: false, submit: true });
    expect(await office.query(api.wallkit.wall, {})).toHaveLength(1);
  });

  it("checks bank names and links", async () => {
    const { author } = await setup();
    await expect(author.mutation(api.wallkit.create, { ...rate, bank: " ", submit: true })).rejects.toThrow(/bank/);
    await expect(author.mutation(api.wallkit.create, { ...rate, link: "http://x", submit: true })).rejects.toThrow(/https/);
  });

  it("serves the office screen only with the right token", async () => {
    const { t, leader } = await setup();
    await leader.mutation(api.wallkit.create, { ...rate, submit: true });
    process.env.WALLKIT_SCREEN_TOKEN = "a-long-screen-token-123";
    expect(await t.query(api.wallkit.screen, { token: "wrong-token-xxxxxxxx" })).toBeNull();
    const items = await t.query(api.wallkit.screen, { token: "a-long-screen-token-123" });
    expect(items).toHaveLength(1);
    expect(items![0]).not.toHaveProperty("createdBy");
    delete process.env.WALLKIT_SCREEN_TOKEN;
  });

  it("escalations alert leadership", async () => {
    const { author, leader } = await setup();
    await author.mutation(api.wallkit.createTask, { kind: "escalation", team: "crm", title: "Lender TAT slipping", notes: "" });
    const bell = await leader.query(api.notifications.mine, {});
    expect(bell.items[0].title).toMatch(/Escalation/);
    const tasks = await author.query(api.wallkit.tasks, { mineOnly: true });
    expect(tasks![0].status).toBe("escalated");
  });
});

describe("people", () => {
  it("lets the listed admin claim the hub once", async () => {
    const t = convexTest(schema, modules);
    process.env.HUB_ADMIN_EMAILS = "boss@nobroker.in";
    const boss = t.withIdentity({ email: "boss@nobroker.in" });
    expect((await boss.query(api.people.me, {})).canClaimAdmin).toBe(true);
    await boss.mutation(api.people.claimAdmin, { name: "Boss" });
    const me = await boss.query(api.people.me, {});
    expect(me.person?.admin).toBe(true);
    expect(me.canClaimAdmin).toBe(false);
    await expect(t.withIdentity({ email: "x@nobroker.in" }).mutation(api.people.claimAdmin, { name: "X" })).rejects.toThrow();
    delete process.env.HUB_ADMIN_EMAILS;
  });
});
