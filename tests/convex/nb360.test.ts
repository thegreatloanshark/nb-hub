import { describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { newTest } from "./helpers";

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    const base = { active: true, isApprover: false, apps: ["nb360" as const] };
    await ctx.db.insert("people", { ...base, name: "Priya", email: "priya@nobroker.in", role: "vh", referralsVhKey: "VH-12" });
    await ctx.db.insert("people", { ...base, name: "Ravi", email: "ravi@nobroker.in", role: "vh" });
    await ctx.db.insert("people", { ...base, name: "Brand", email: "brand@nobroker.in", role: "branding" });
    await ctx.db.insert("people", { ...base, name: "Suraj", email: "suraj@nobroker.in", role: "leadership", isApprover: true });
    await ctx.db.insert("people", { ...base, name: "Admin", email: "pay@nobroker.in", role: "staff", superAdmin: true });
  });
  return {
    t,
    priya: t.withIdentity({ email: "priya@nobroker.in" }),
    ravi: t.withIdentity({ email: "ravi@nobroker.in" }),
    brand: t.withIdentity({ email: "brand@nobroker.in" }),
    suraj: t.withIdentity({ email: "suraj@nobroker.in" }),
    pay: t.withIdentity({ email: "pay@nobroker.in" }),
  };
}

describe("NB 360", () => {
  it("stores a milestone once, queues the email until the template is approved, and keeps it to the VH", async () => {
    vi.useFakeTimers();
    const { t, priya, ravi, brand, suraj } = await setup();
    await brand.mutation(api.emails.seedTemplates, {});
    const m = { vhKey: "VH-12", partnerRef: "P-1", partnerName: "Sunrise", stage: "leads_100" as const };
    const first = await t.mutation(internal.milestones.ingest, m);
    const again = await t.mutation(internal.milestones.ingest, m);
    expect(first.ok && again.ok && again.duplicate).toBe(true);

    expect(await priya.query(api.milestones.list, {})).toHaveLength(1);
    expect(await ravi.query(api.milestones.list, {})).toHaveLength(0);
    expect((await priya.query(api.feed.feed, {})).length).toBe(1);
    expect((await ravi.query(api.feed.feed, {})).length).toBe(0);
    expect((await suraj.query(api.feed.feed, {})).length).toBe(1);

    const [send] = await brand.query(api.emails.outbox, {});
    expect(send.status).toBe("queued");
    expect(send.error).toMatch(/approved/);

    // Branding sends the template for approval; leadership approves; the email is released.
    const tpl = (await brand.query(api.emails.listTemplates, {})).find((x) => x.key === "milestone_100_leads")!;
    await brand.mutation(api.emails.requestApproval, { id: tpl._id });
    expect((await suraj.query(api.notifications.mine, {})).unread).toBe(1);
    await expect(brand.mutation(api.emails.decideTemplate, { id: tpl._id, decision: "approved" })).rejects.toThrow();
    await suraj.mutation(api.emails.decideTemplate, { id: tpl._id, decision: "approved" });
    const [after] = await brand.query(api.emails.outbox, {});
    expect(after.error).toBeUndefined();
    vi.useRealTimers();
  });

  it("holds paid-out stages for the super admin", async () => {
    const { t, priya, pay } = await setup();
    await t.mutation(internal.milestones.ingest, {
      vhEmail: "PRIYA@nobroker.in",
      partnerRef: "P-1",
      partnerName: "Sunrise",
      stage: "paid_out",
      payoutStage: "Stage 1",
      amount: 5000,
    });
    await expect(priya.query(api.milestones.pendingPayouts, {})).rejects.toThrow(/super admin/);
    const [p] = await pay.query(api.milestones.pendingPayouts, {});
    expect((await pay.query(api.notifications.mine, {})).unread).toBe(1);
    await expect(pay.mutation(api.milestones.decidePayout, { approvalId: p.approvalId, approve: false })).rejects.toThrow(/reason/);
    await pay.mutation(api.milestones.decidePayout, { approvalId: p.approvalId, approve: true });
    const v = await priya.query(api.nb360.vh360, {});
    expect(v.mode === "one" && v.tally.paidAmount).toBe(5000);
  });

  it("rejects milestones for unknown VHs", async () => {
    const { t } = await setup();
    const r = await t.mutation(internal.milestones.ingest, { vhKey: "nope", partnerRef: "P", partnerName: "X", stage: "onboarded" });
    expect(r.ok).toBe(false);
  });

  it("shows the internal team every VH in VH360", async () => {
    const { t, suraj } = await setup();
    await t.mutation(internal.milestones.ingest, { vhKey: "VH-12", partnerRef: "P-1", partnerName: "A", stage: "onboarded" });
    const v = await suraj.query(api.nb360.vh360, {});
    expect(v.mode).toBe("all");
    if (v.mode === "all") {
      expect(v.rows.map((r) => r.name)).toEqual(["Priya", "Ravi"]);
      expect(v.total.onboarded).toBe(1);
    }
  });

  it("keeps people without NB 360 out", async () => {
    const { t } = await setup();
    const office = t.withIdentity({ email: "someone@nobroker.in" });
    expect(await office.query(api.nb360.me, {})).toBeNull();
    await expect(office.query(api.feed.feed, {})).rejects.toThrow(/NB 360/);
  });
});
