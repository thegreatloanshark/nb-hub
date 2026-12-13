import { describe, expect, it } from "vitest";
import {
  ApiError,
  bearerOk,
  readBriefUpdate,
  readSubmit,
  requestPath,
  requesterEmail,
  safeEqual,
  signWebhook,
  verifyWebhook,
} from "../../convex/createve/lib/requesterApi";

const KEY = "k".repeat(32);

describe("API key", () => {
  it("accepts only the exact key as a bearer token", () => {
    expect(bearerOk(`Bearer ${KEY}`, KEY)).toBe(true);
    expect(bearerOk(`bearer ${KEY}`, KEY)).toBe(true);
    expect(bearerOk(`Bearer ${KEY}x`, KEY)).toBe(false);
    expect(bearerOk(KEY, KEY)).toBe(false);
    expect(bearerOk(null, KEY)).toBe(false);
  });
  it("refuses everything when the key is missing or too short", () => {
    expect(bearerOk("Bearer ", undefined)).toBe(false);
    expect(bearerOk("Bearer short", "short")).toBe(false);
  });
  it("compares in constant time, lengths included", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("webhook signature", () => {
  it("matches HMAC-SHA256 of timestamp.body", async () => {
    // Known answer: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac secret
    expect(await signWebhook("secret", 1700000000, '{"a":1}')).toBe(
      "sha256=49f24e537407743fa4a0242bb63b94b9a47ee99cbbe071ccd8a22550ae411686",
    );
  });
  it("verifies fresh, correctly signed bodies only", async () => {
    const sig = await signWebhook("s3cret", 1000, "body");
    expect(await verifyWebhook("s3cret", "1000", sig, "body", 1100)).toBe(true);
    expect(await verifyWebhook("s3cret", "1000", sig, "body2", 1100)).toBe(false);
    expect(await verifyWebhook("other", "1000", sig, "body", 1100)).toBe(false);
    expect(await verifyWebhook("s3cret", "1000", sig, "body", 2000)).toBe(false);
    expect(await verifyWebhook("s3cret", null, sig, "body", 1000)).toBe(false);
  });
});

describe("request bodies", () => {
  const good = {
    requester: { email: " Asha@NoBroker.in ", name: "Asha", vertical: "Home loans" },
    title: "Diwali poster",
    type: "poster",
    style: "minimalistic",
    brief: "A poster",
    purpose: "Festive offer",
    files: ["https://drive.google.com/file/d/abc/view"],
    audience: "one_vh",
  };
  it("reads a good submission and normalises the email", () => {
    const a = readSubmit(good);
    expect(a.requesterEmail).toBe("asha@nobroker.in");
    expect(a.type).toBe("poster");
    expect(a.files).toHaveLength(1);
  });
  it("defaults files to none", () => {
    const { files: _f, ...rest } = good;
    expect(readSubmit(rest).files).toEqual([]);
  });
  it("refuses bad input with a 400 and a clear message", () => {
    const bad = (b: unknown) => {
      try {
        readSubmit(b);
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect((e as ApiError).status).toBe(400);
        return (e as Error).message;
      }
      throw new Error("expected a refusal");
    };
    expect(bad(null)).toMatch(/JSON object/);
    expect(bad({ ...good, requester: undefined })).toMatch(/requester/);
    expect(bad({ ...good, requester: { ...good.requester, email: "a@gmail.com" } })).toMatch(/nobroker\.in/);
    expect(bad({ ...good, type: "banner" })).toMatch(/"type" must be one of/);
    expect(bad({ ...good, title: 3 })).toMatch(/"title" must be a string/);
    expect(bad({ ...good, files: "x" })).toMatch(/files/);
    expect(bad({ ...good, audience: undefined })).toMatch(/"audience" is required/);
  });
  it("reads a brief update", () => {
    expect(readBriefUpdate({ requesterEmail: "a@nobroker.in", brief: "New" })).toEqual({
      requesterEmail: "a@nobroker.in",
      brief: "New",
      files: [],
    });
    expect(() => readBriefUpdate({ brief: "x" })).toThrow(/requesterEmail/);
  });
  it("requires a nobroker.in requester", () => {
    expect(() => requesterEmail(null)).toThrow(ApiError);
    expect(() => requesterEmail("x@nobroker.com")).toThrow(/nobroker\.in/);
  });
});

describe("paths", () => {
  it("splits tracking code and action", () => {
    expect(requestPath("/api/v1/requests/AbC_123-xyz0")).toEqual({ code: "AbC_123-xyz0", action: null });
    expect(requestPath("/api/v1/requests/AbC_123-xyz0/revise")).toEqual({ code: "AbC_123-xyz0", action: "revise" });
    expect(requestPath("/api/v1/requests/AbC_123-xyz0/changes/")).toEqual({ code: "AbC_123-xyz0", action: "changes" });
    expect(requestPath("/api/v1/requests/AbC_123-xyz0/delete")).toBeNull();
    expect(requestPath("/api/v1/requests/a")).toBeNull();
  });
});
