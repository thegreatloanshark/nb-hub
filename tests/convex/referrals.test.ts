import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { newTest } from "./helpers";

const answers = (n: number, over: Record<string, string> = {}) => ({
  referrerName: "Asha",
  referrerDsaCode: "NBST123",
  referrerMobile: "9876500000",
  referrerEmail: "asha@example.com",
  referrerCity: "Hyderabad",
  referredName: `Partner ${n}`,
  referredMobile: `98765${String(10000 + n).slice(-5)}`,
  referredEmail: `p${n}@example.com`,
  referredCity: "Warangal",
  ...over,
});

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    await ctx.db.insert("people", { name: "Admin", email: "admin@nobroker.in", role: "staff", active: true, isApprover: false, apps: [], admin: true });
  });
  const admin = t.withIdentity({ email: "admin@nobroker.in" });
  const row = (name: string, code: string, role: "vh" | "super_admin" | "team", states = "") => ({
    name,
    email: `${name.toLowerCase()}@nobroker.in`,
    mobile: "9000000000",
    dsaCode: code,
    role,
    states,
  });
  await admin.mutation(api.referrals.directory.importRows, {
    rows: [row("Priya", "DSA00100010", "vh"), row("Ravi", "DSA00100011", "vh"), row("Tara", "DSA00100012", "super_admin", "Telangana")],
  });
  const profiles = await admin.query(api.referrals.directory.list, {});
  const slug = (name: string) => profiles.find((p) => p.name === name)!.qrSlug;
  return {
    t,
    admin,
    slug,
    priya: t.withIdentity({ email: "priya@nobroker.in" }),
    ravi: t.withIdentity({ email: "ravi@nobroker.in" }),
    tara: t.withIdentity({ email: "tara@nobroker.in" }),
  };
}

describe("NB Referrals", () => {
  it("imports the directory and gives each person the module and a link", async () => {
    const { t, priya, slug } = await setup();
    const me = await priya.query(api.referrals.portal.me, {});
    expect(me?.access && me.profile?.shortPath).toBe(`/r/${slug("Priya")}`);
    const person = await t.run((ctx) => ctx.db.query("people").withIndex("by_email", (q) => q.eq("email", "priya@nobroker.in")).unique());
    expect(person?.apps).toContain("referrals");
    expect(person?.referralsVhKey).toBe("DSA00100010");
    const stranger = await t.withIdentity({ email: "x@nobroker.in" }).query(api.referrals.portal.me, {});
    expect(stranger).toEqual({ access: false, reason: "email_not_in_directory" });
  });

  it("takes public referrals, labels duplicates and keeps leads to their VH", async () => {
    const { t, slug, priya, ravi, tara } = await setup();
    expect(await t.query(api.referrals.public.link, { slug: "nope" })).toEqual({ valid: false });
    await t.mutation(api.referrals.public.submit, { slug: slug("Priya"), answers: answers(1), consent: true });
    await t.mutation(api.referrals.public.submit, { slug: slug("Priya"), answers: answers(2, { referredMobile: "9876510001" }), consent: true });
    await t.mutation(api.referrals.public.submit, {
      slug: slug("Ravi"),
      answers: answers(3, { referredEmail: "P2@example.com", referredCity: "Pune", referrerCity: "Pune" }),
      consent: true,
    });
    await expect(t.mutation(api.referrals.public.submit, { slug: slug("Ravi"), answers: answers(4), consent: false })).rejects.toThrow(/Consent/);
    await expect(
      t.mutation(api.referrals.public.submit, { slug: slug("Ravi"), answers: answers(5, { referredMobile: "123" }), consent: true }),
    ).rejects.toThrow(/mobile/);

    const p = await priya.query(api.referrals.portal.dashboard, {});
    expect(p.leads.map((l) => l.duplicateLabel).sort()).toEqual(["Duplicate", "New"]);
    expect(p.leads.find((l) => l.duplicateLabel === "Duplicate")?.payout).toBe("Not Qualified for Payout");
    const r = await ravi.query(api.referrals.portal.dashboard, {});
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].duplicateLabel).toBe("Maybe Duplicate");
    // Tara sees Telangana only (Warangal / Hyderabad), not the Pune lead.
    const s = await tara.query(api.referrals.portal.dashboard, {});
    expect(s.counts.total).toBe(2);
    await expect(priya.mutation(api.referrals.portal.updateLead, { leadId: p.leads[0].id, leadStatus: "Lead Onboarded" })).rejects.toThrow();
  });

  it("applies stage rules and sends NB 360 milestones", async () => {
    const { t, slug, admin } = await setup();
    const { leadId } = await t.mutation(api.referrals.public.submit, { slug: slug("Priya"), answers: answers(1), consent: true });
    await expect(admin.mutation(api.referrals.portal.updateLead, { leadId, payout: "Yes" })).rejects.toThrow(/Business Started/);
    await admin.mutation(api.referrals.portal.updateLead, { leadId, leadStatus: "Lead Onboarded" });
    await admin.mutation(api.referrals.portal.updateLead, {
      leadId,
      leadStatus: "Business Started",
      firstFileStatus: "Paid on FastPay",
      firstFileAmount: "3500000",
      payout: "Yes",
    });
    const stages = await t.run(async (ctx) => (await ctx.db.query("referralMilestones").collect()).map((m) => m.stage).sort());
    expect(stages).toEqual(["business", "onboarded", "paid_out"]);
    await expect(admin.mutation(api.referrals.portal.updateLead, { leadId, leadStatus: "Existing Partner" })).rejects.toThrow(/Payout already/);
  });

  it("syncs with the Google Sheet by version", async () => {
    const { t, slug } = await setup();
    const { leadId } = await t.mutation(api.referrals.public.submit, { slug: slug("Priya"), answers: answers(1), consent: true });
    const [pulled] = await t.query(internal.referrals.sheet.pull, {});
    expect(pulled.lead.id).toBe(leadId);
    await t.mutation(internal.referrals.sheet.ack, { leadId, version: pulled.version });
    expect(await t.query(internal.referrals.sheet.pull, {})).toHaveLength(0);
    await t.mutation(internal.referrals.sheet.update, { leadId, leadStatus: "Existing Partner" });
    expect(await t.query(internal.referrals.sheet.pull, {})).toHaveLength(0); // came from the sheet
    const lead = await t.run((ctx) => ctx.db.get(leadId));
    expect(lead?.payout).toBe("No");
  });

  it("counts portal use and flyers for the usage report", async () => {
    const { t, slug, priya, admin } = await setup();
    await priya.mutation(api.referrals.portal.track, { event: "portal_open" });
    const { id } = await priya.mutation(api.referrals.portal.registerFlyer, { style: "qr", headline: 1 });
    await t.mutation(api.referrals.public.track, { slug: slug("Priya"), event: "link_click", f: id });
    await t.mutation(api.referrals.public.submit, { slug: slug("Priya"), f: id, answers: answers(1), consent: true });
    await expect(priya.query(api.referrals.portal.usage, { days: 30 })).rejects.toThrow(/restricted/);
    const u = await admin.query(api.referrals.portal.usage, { days: 30 });
    const row = u.rows.find((r) => r.dsaCode === "DSA00100010")!;
    expect([row.portal_open, row.flyer_download, row.link_click, row.leads, row.flyer_leads]).toEqual([1, 1, 1, 1, 1]);
    expect(u.flyers[0]).toMatchObject({ id, clicks: 1, leads: 1 });
  });
});
