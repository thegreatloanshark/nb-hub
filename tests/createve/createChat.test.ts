import { describe, expect, it } from "vitest";
import { chatSystemPrompt, chatTitle, cleanChat } from "@convex/createve/lib/createChat";
import { brandSetupMessage, describePrompt, fullPrompt, imageBrief, promptPack } from "@convex/createve/lib/imagePrompt";

const p = {
  make: true,
  format: "story",
  audience: "borrowers",
  medium: "photo",
  purpose: "Instagram story for home buyers",
  subject: "A young couple in their new flat in Pune, unpacking a box, morning light through the window.",
  composition: "Medium shot at eye level, 35mm, couple on the right third, empty wall on the left.",
  mood: "Soft morning daylight, warm neutral tones, quiet relief. A red cushion is the one accent.",
  text_mode: "render",
  headline: "One team for your whole loan journey",
  subline: "We handle the complexity.",
  cta: "Enquire",
  details: ["Indian couple in their early thirties", "minimal furniture"],
  use_reference: false,
  reference_note: "",
  follow_ups: ["Same scene, 1:1 for the feed", "Make it golden hour"],
};

describe("create chat", () => {
  it("keeps a plain answer when no image is asked for", () => {
    expect(cleanChat({ reply: "Hello", prompt: { ...p, make: false } })).toEqual({ reply: "Hello", prompt: null });
  });
  it("checks a prompt: keeps allowed values and the follow-ups", () => {
    const r = cleanChat({ reply: "Here it is.", prompt: p });
    expect(r.prompt?.format).toBe("story");
    expect(r.prompt?.audience).toBe("borrowers");
    expect(r.prompt?.textMode).toBe("render");
    expect(r.prompt?.followUps).toHaveLength(2);
  });
  it("falls back on unknown values and drops words that break the brand rules", () => {
    const r = cleanChat({ reply: "", prompt: { ...p, format: "banner", medium: "oil", headline: "Guaranteed approval!", cta: "Apply now" } });
    expect(r.prompt?.format).toBe("square");
    expect(r.prompt?.medium).toBe("photo");
    expect(r.prompt?.headline).toBe("");
    expect(r.prompt?.cta).toBe("Apply now");
    expect(r.reply).toBe("Here's the image prompt.");
  });
  it("asks for space instead of text when no words are left", () => {
    const r = cleanChat({ reply: "x", prompt: { ...p, headline: "Best rates!", subline: "", cta: "" } });
    expect(r.prompt?.textMode).toBe("space");
  });
  it("gives up on a prompt with no scene and no words", () => {
    expect(cleanChat({ reply: "x", prompt: { ...p, subject: "", headline: "" } }).prompt).toBeNull();
  });
  it("describes a prompt for the history and titles chats", () => {
    expect(describePrompt(cleanChat({ reply: "", prompt: p }).prompt!)).toContain('headline "One team for your whole loan journey"');
    expect(chatTitle("  hi   there ")).toBe("hi there");
    expect(chatTitle("x".repeat(80)).length).toBe(48);
  });
  it("tells the model it writes prompts, not images", () => {
    expect(chatSystemPrompt()).toMatch(/you don't make images/i);
  });
});

describe("image prompts", () => {
  const spec = cleanChat({ reply: "", prompt: p }).prompt!;
  it("puts the charter in the brand set-up", () => {
    const s = brandSetupMessage();
    for (const must of ["#D80000", "NoBroker Loans", "logo", "currency notes", "Reply \"Ready\""]) expect(s).toContain(must);
  });
  it("writes a brief with the format, the scene and the exact words", () => {
    const b = imageBrief(spec);
    expect(b).toContain("9:16 (1080 × 1920 px)");
    expect(b).toContain("young couple");
    expect(b).toContain('"One team for your whole loan journey"');
    expect(b).toContain("top-left corner clear for the logo");
    expect(b).not.toContain("#FFD700"); // the charter lives in the set-up, not every brief
  });
  it("joins set-up and brief for a new thread", () => {
    const f = fullPrompt(spec);
    expect(f).toContain("#FFD700");
    expect(f).toContain(imageBrief(spec));
    expect(promptPack(spec).followUps).toEqual(spec.followUps);
  });
  it("asks for no text when there are no words", () => {
    expect(imageBrief({ ...spec, textMode: "none" })).toContain("no words, letters or numbers");
  });
  it("mentions the reference image only when one is used", () => {
    expect(imageBrief(spec)).not.toContain("attached");
    expect(imageBrief({ ...spec, useReference: true, referenceNote: "keep the couple" })).toContain("image I've attached as the starting point: keep the couple");
  });
});

import { attachmentContext, checkAttachment, mergeFormats, typeOf } from "@convex/createve/lib/createChat";

describe("chat attachments", () => {
  it("takes every Cloudflare format and plain text, by extension when the browser sends no type", () => {
    for (const name of ["a.pdf", "b.docx", "c.xlsx", "d.xls", "e.xlsb", "f.et", "g.ods", "h.odt", "i.numbers", "j.csv", "k.xml", "l.html", "m.svg", "n.bmp", "o.md", "p.txt"]) {
      const r = checkAttachment({ name, mimeType: "", size: 1000 });
      expect(r.ok, name).toBe(true);
    }
    expect(checkAttachment({ name: "shot.png", mimeType: "image/png", size: 1000 })).toMatchObject({ ok: true, kind: "image" });
    expect(checkAttachment({ name: "deck.pptx", mimeType: "", size: 1000 }).ok).toBe(false);
    expect(checkAttachment({ name: "big.jpg", mimeType: "image/jpeg", size: 50_000_000 }).ok).toBe(false);
  });
  it("adds formats from Cloudflare's live list", () => {
    const live = mergeFormats([{ extension: "pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }]);
    expect(typeOf("deck.pptx", "", live)).toBe("application/vnd.openxmlformats-officedocument.presentationml.presentation");
    expect(checkAttachment({ name: "deck.pptx", mimeType: "", size: 10 }, live).ok).toBe(true);
  });
  it("shows recent attachments in full and older ones by name", () => {
    const files = [
      { name: "brief.pdf", mimeType: "application/pdf", size: 1, kind: "document" as const, text: "Launch in Pune on 12 Jan" },
      { name: "team.jpg", mimeType: "image/jpeg", size: 1, kind: "image" as const, text: "Two people at a desk" },
      { name: "bad.xls", mimeType: "application/vnd.ms-excel", size: 1, kind: "document" as const, error: "corrupt" },
    ];
    const full = attachmentContext(files, true);
    expect(full).toContain("Launch in Pune on 12 Jan");
    expect(full).toContain("What it shows: Two people at a desk");
    expect(full).toContain("couldn't be read (corrupt)");
    expect(attachmentContext(files, false)).not.toContain("Pune");
  });
});
