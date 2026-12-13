import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { newTest } from "./helpers";

const p = (id: string, bank: string, payout: string, extra: Record<string, string> = {}) => ({
  id,
  sourceRow: Number(id.replace(/\D/g, "")) || 1,
  row: { institutionName: bank, code: `C-${id}`, productType: "Home Loan", payoutT1: payout, ...extra },
});

async function setup() {
  const t = newTest();
  await t.run(async (ctx) => {
    const base = { active: true, isApprover: false, role: "staff" as const };
    await ctx.db.insert("people", { ...base, name: "VH", email: "vh@nobroker.in", apps: ["catalog"] });
    await ctx.db.insert("people", { ...base, name: "Shiv", email: "shiv@nobroker.in", apps: ["catalog"], catalogChangeLog: true });
    await ctx.db.insert("people", { ...base, name: "Other", email: "other@nobroker.in", apps: [] });
  });
  return { t, vh: t.withIdentity({ email: "vh@nobroker.in" }), shiv: t.withIdentity({ email: "shiv@nobroker.in" }), other: t.withIdentity({ email: "other@nobroker.in" }) };
}

describe("NB Catalog", () => {
  it("syncs products, hides excluded rows, logs changes in a hash chain", async () => {
    const { t, vh, shiv, other } = await setup();
    await t.mutation(internal.catalog.sync.upsert, {
      products: [p("1", "HDFC Bank", "0.5%"), p("2", "SBI", "0.4%"), p("3", "Axis", "0.3%", { catalogDirective: "Not to include in catalog" })],
    });
    await t.mutation(internal.catalog.sync.finish, { keepIds: ["1", "2", "3"], metadata: { schemaVersion: "v1" } });
    await t.mutation(internal.catalog.sync.classes, { rows: [{ name: "HDFC Bank", category: "Private" }, { name: "SBI", category: "PSU" }] });
    const data = await vh.query(api.catalog.data.products, {});
    expect(data.records.map((r) => r.id)).toEqual(["1", "2"]);
    expect(data.records[1].institutionClass).toBe("Public");
    await expect(other.query(api.catalog.data.products, {})).rejects.toThrow(/access/);

    // An edit and a removal are logged; the unchanged row is not.
    await t.mutation(internal.catalog.sync.upsert, { products: [p("1", "HDFC Bank", "0.6%"), p("2", "SBI", "0.4%")] });
    await t.mutation(internal.catalog.sync.finish, { keepIds: ["1", "2"] });
    const { rows } = await vh.query(api.catalog.data.changesSince, { sinceMs: 0 });
    expect(rows.map((r) => r.op)).toEqual(["INSERT", "INSERT", "INSERT", "UPDATE", "DELETE"]);
    expect(rows[3].changed_fields).toEqual(["payoutT1"]);

    await expect(vh.query(api.catalog.data.chain, {})).rejects.toThrow(/change log/);
    expect((await shiv.query(api.catalog.data.chain, {})).ok).toBe(true);
    // Tampering with an entry breaks the chain at that entry.
    await t.run(async (ctx) => {
      const c = (await ctx.db.query("catalogChanges").collect())[3];
      await ctx.db.patch(c._id, { newRow: { ...c.newRow, payoutT1: "9%" } });
    });
    expect(await shiv.query(api.catalog.data.chain, {})).toMatchObject({ ok: false, first_bad_id: 4 });
  });

  it("raises a CreateVE request for a bank that is new after the first full sync", async () => {
    const { t } = await setup();
    await t.mutation(internal.catalog.sync.upsert, { products: [p("1", "HDFC Bank", "0.5%")] });
    expect(await t.run((ctx) => ctx.db.query("creativeRequests").collect())).toHaveLength(0);
    await t.mutation(internal.catalog.sync.finish, { keepIds: ["1"] });
    const r = await t.mutation(internal.catalog.sync.upsert, { products: [p("1", "HDFC Bank", "0.5%"), p("2", "Kotak", "0.4%")] });
    expect(r.newBanks).toEqual(["Kotak"]);
    const reqs = await t.run((ctx) => ctx.db.query("creativeRequests").collect());
    expect(reqs.map((x) => x.source)).toEqual(["catalog_new_bank"]);
  });
});
