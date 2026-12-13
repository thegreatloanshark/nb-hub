import { describe, expect, it } from "vitest";
import { canPublish, canUseSocials, isCreativeLink, isPostUrlFor, suggestedPlatforms } from "../../convex/createve/lib/socials";

describe("socials access", () => {
  it("is open to Brand team roles only", () => {
    expect(canUseSocials("branding_lead")).toBe(true);
    expect(canUseSocials("video")).toBe(true);
    expect(canUseSocials("graphics")).toBe(true);
    expect(canUseSocials("leadership")).toBe(false);
    expect(canUseSocials("internal")).toBe(false);
  });

  it("lets only the Brand lead publish for now", () => {
    expect(canPublish("branding_lead")).toBe(true);
    expect(canPublish("video")).toBe(false);
    expect(canPublish("graphics")).toBe(false);
  });
});

describe("suggested platforms", () => {
  it("follows the brief's likely content per platform", () => {
    expect(suggestedPlatforms("video")).toEqual(["youtube", "instagram"]);
    expect(suggestedPlatforms("poster")).toEqual(["linkedin", "instagram"]);
    expect(suggestedPlatforms("deck_pdf")).toEqual(["linkedin"]);
    expect(suggestedPlatforms("deck_ppt")).toEqual([]);
    expect(suggestedPlatforms("event")).toEqual([]);
  });
});

describe("live post links", () => {
  it("accepts https links on the post's own platform", () => {
    expect(isPostUrlFor("linkedin", "https://www.linkedin.com/feed/update/urn:li:activity:1/")).toBe(true);
    expect(isPostUrlFor("youtube", "https://youtu.be/abc123")).toBe(true);
    expect(isPostUrlFor("youtube", "https://www.youtube.com/watch?v=abc123")).toBe(true);
    expect(isPostUrlFor("instagram", "https://www.instagram.com/p/abc/")).toBe(true);
  });

  it("rejects other platforms, lookalike hosts, http and junk", () => {
    expect(isPostUrlFor("youtube", "https://www.instagram.com/p/abc/")).toBe(false);
    expect(isPostUrlFor("youtube", "https://youtube.com.evil.io/watch?v=1")).toBe(false);
    expect(isPostUrlFor("linkedin", "https://notlinkedin.com/x")).toBe(false);
    expect(isPostUrlFor("instagram", "http://instagram.com/p/abc/")).toBe(false);
    expect(isPostUrlFor("linkedin", "linkedin.com/x")).toBe(false);
  });
});

describe("Substack and standalone posts", () => {
  it("accepts Substack links on substack.com or the publication's own domain, https only", () => {
    expect(isPostUrlFor("substack", "https://thegreatloanshark.substack.com/p/hello")).toBe(true);
    expect(isPostUrlFor("substack", "https://newsletter.example.in/p/hello")).toBe(true);
    expect(isPostUrlFor("substack", "http://thegreatloanshark.substack.com/p/hello")).toBe(false);
    expect(isPostUrlFor("substack", "not a link")).toBe(false);
  });

  it("takes an https link as the creative of a post without a request", () => {
    expect(isCreativeLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view")).toBe(true);
    expect(isCreativeLink("http://drive.google.com/file/d/1")).toBe(false);
    expect(isCreativeLink("javascript:alert(1)")).toBe(false);
  });
});
