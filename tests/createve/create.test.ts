import { describe, expect, it } from "vitest";
import { AUDIENCE_LINE, breaksRules } from "../../convex/createve/lib/brand";
import { cleanCopy, cleanPolish, copySystemPrompt, copyUserPrompt } from "../../convex/createve/lib/createAi";
import { ARTS, PURPOSES, applyCopy, artFor, blankDesign, fileName, formatPhone, mixed, qrLink } from "../../src/lib/create/presets";

describe("brand rules", () => {
  it("catches claims and names the charter rules out", () => {
    expect(breaksRules("Best rates in town")).toBe(true);
    expect(breaksRules("Guaranteed approval")).toBe(true);
    expect(breaksRules("India's most trusted lender")).toBe(true);
    expect(breaksRules("Fastest payouts")).toBe(true);
    expect(breaksRules("Now on NB Loans")).toBe(true);
    expect(breaksRules("Apply today!")).toBe(true);
    expect(breaksRules("Connect with your RM")).toBe(false);
    expect(breaksRules("Bajaj Housing Finance is now live for LAP")).toBe(false);
  });

  it("uses the charter's audience lines", () => {
    expect(AUDIENCE_LINE.partners).toBe("Your Partner in Growth.");
    expect(AUDIENCE_LINE.borrowers).toBe("One team, one loan journey, end to end.");
  });
});

describe("AI copy", () => {
  it("drops lines that break the rules, de-duplicates and keeps three", () => {
    const c = cleanCopy({
      highlight: ["now live", "BEST RATES", "NOW LIVE", "NEW LENDER", "JUST ADDED", "EXTRA"],
      label: [],
      headline: ["Guaranteed approval for every file!", "A new lender for your LAP files"],
      callout: [42, "  Log files   with your RM. "],
      cta: ["Connect with your RM"],
      points: ["One", "Two", "Three", "Four"],
      art: "network",
    });
    expect(c.highlight).toEqual(["NOW LIVE", "NEW LENDER", "JUST ADDED"]);
    expect(c.headline).toEqual(["A new lender for your LAP files"]);
    expect(c.callout).toEqual(["Log files with your RM."]);
    expect(c.points).toEqual(["One", "Two", "Three"]);
    expect(c.art).toBe("network");
  });

  it("survives a broken answer", () => {
    const c = cleanCopy(null);
    expect(c.headline).toEqual([]);
    expect(c.art).toBe("abstract");
    expect(cleanCopy({ art: "rocket" }).art).toBe("abstract");
  });

  it("puts the brand rules and the audience direction in the prompts", () => {
    expect(copySystemPrompt()).toContain("NoBroker Loans");
    expect(copySystemPrompt()).toContain("guaranteed");
    const b2c = copyUserPrompt({ brief: "Home loans", purpose: "Product explainer", audience: "borrowers" });
    expect(b2c).toContain("no MIS");
    expect(b2c).toContain("Start your loan journey");
  });

  it("keeps the improved brief short and its notes to three", () => {
    const p = cleanPolish({ brief: "  A   brief ", notes: ["a", "", "b", "c", "d"] });
    expect(p).toEqual({ brief: "A brief", notes: ["a", "b", "c"] });
  });
});

describe("drawn art", () => {
  it("offers every art to Claude except none, and starts each purpose on one", () => {
    expect(copySystemPrompt()).toContain("payout:");
    expect(copySystemPrompt()).not.toContain("none:");
    for (const p of PURPOSES) expect(ARTS[artFor(p)]).toBeTruthy();
    expect(artFor("Payout or FastPay update")).toBe("payout");
    expect(artFor("something else")).toBe("abstract");
  });
});

describe("design", () => {
  const copy = cleanCopy({
    highlight: ["NOW LIVE", "NEW LENDER"],
    label: ["LAP"],
    headline: ["A", "B"],
    callout: ["C"],
    cta: ["D"],
    points: ["1", "2", "3"],
    art: "home",
  });

  it("applies Claude's first options and mixes among them", () => {
    const d = applyCopy(blankDesign(), copy);
    expect(d).toMatchObject({ highlight: "NOW LIVE", headline: "A", points: ["1", "2", "3"] });
    const m = mixed(d, copy, () => 0.99);
    expect(m.headline).toBe("B");
  });

  it("formats phones, QR links and file names", () => {
    expect(formatPhone("919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("12345")).toBe("");
    expect(qrLink("nobroker.in/loans")).toBe("https://nobroker.in/loans");
    expect(qrLink("not a link")).toBeNull();
    expect(fileName({ ...blankDesign(), headline: "Now live: LAP!" })).toBe("nobroker-loans-minimal-portrait-now-live-lap.png");
  });
});
