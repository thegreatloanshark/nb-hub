// Pure rules for Socials (docs/socials-brief.md). No Convex imports, so they can be unit tested.
import type { RequestType, Role } from "./workflow";

// The platforms NB 360 reserves in socialItems, plus Substack (7 Dec brief). X and Reddit come later.
export const ALL_PLATFORMS = ["linkedin", "substack", "youtube", "instagram", "x", "reddit"] as const;
export type Platform = (typeof ALL_PLATFORMS)[number];

export const PLATFORMS = ["linkedin", "substack", "youtube", "instagram"] as const satisfies readonly Platform[];

export const POST_STATUSES = ["draft", "awaiting_approval", "approved", "published"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  linkedin: "LinkedIn",
  substack: "Substack",
  youtube: "YouTube",
  instagram: "Instagram",
  x: "X",
  reddit: "Reddit",
};

export const POST_STATUS_LABEL: Record<PostStatus, string> = {
  draft: "Draft",
  awaiting_approval: "Awaiting approval",
  approved: "Approved",
  published: "Published",
};

// The brief's "likely content" per platform, used to pre-tick platforms. Any platform can still be chosen.
const SUGGESTED: Record<Platform, readonly RequestType[]> = {
  linkedin: ["poster", "infographic", "deck_pdf"],
  substack: [],
  youtube: ["video"],
  instagram: ["poster", "video"],
  x: [],
  reddit: [],
};

export function suggestedPlatforms(type: RequestType): Platform[] {
  return PLATFORMS.filter((p) => SUGGESTED[p].includes(type));
}

// Platform limits for the post text (YouTube: description).
export const CAPTION_LIMIT: Record<Platform, number> = {
  linkedin: 3000,
  // Substack: the post's subtitle or note; the article itself is written in Substack.
  substack: 10000,
  youtube: 5000,
  instagram: 2200,
  x: 280,
  reddit: 40000,
};

/** Only Brand team roles see Socials. */
export function canUseSocials(role: Role): boolean {
  return role === "branding_lead" || role === "video" || role === "graphics";
}

/** Until it is decided whether Ben and Huma can publish, only the Brand lead publishes. */
export function canPublish(role: Role): boolean {
  return role === "branding_lead";
}

const HOSTS: Record<Platform, readonly string[]> = {
  linkedin: ["linkedin.com", "lnkd.in"],
  substack: ["substack.com"],
  youtube: ["youtube.com", "youtu.be"],
  instagram: ["instagram.com"],
  x: ["x.com", "twitter.com"],
  reddit: ["reddit.com", "redd.it"],
};

/**
 * The live link must be an https link on the post's own platform. Substack publications can
 * run on their own domain, so any https link is accepted for Substack.
 */
export function isPostUrlFor(platform: Platform, link: string): boolean {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (platform === "substack") return host.includes(".");
  return HOSTS[platform].some((h) => host === h || host.endsWith(`.${h}`));
}

/** A creative logged without a request: a Drive link, or any https link to the file. */
export function isCreativeLink(link: string): boolean {
  try {
    const url = new URL(link.trim());
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}
