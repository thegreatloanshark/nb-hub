import { ConvexError, v } from "convex/values";
import { staffMutation, staffQuery } from "./lib/functions";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { requireStaff, staffWithRole } from "./lib/access";
import {
  CAPTION_LIMIT,
  PLATFORMS,
  PLATFORM_LABEL,
  canPublish,
  canUseSocials,
  isCreativeLink,
  isPostUrlFor,
  suggestedPlatforms,
  type Platform,
} from "./lib/socials";
import { vPlatform } from "./validators";
import { cvNotify } from "./lib/notify";

async function requireSocials(ctx: QueryCtx | MutationCtx) {
  const viewer = await requireStaff(ctx);
  if (!canUseSocials(viewer.role)) throw new ConvexError("Socials is open to the Brand team only.");
  return viewer;
}

function cleanCaption(platform: Platform, caption: string) {
  const c = caption.trim();
  if (c.length > CAPTION_LIMIT[platform]) {
    throw new ConvexError(`The ${PLATFORM_LABEL[platform]} caption is too long (max ${CAPTION_LIMIT[platform]} characters).`);
  }
  return c;
}

function firstRelease(platform: Platform) {
  if (!(PLATFORMS as readonly Platform[]).includes(platform)) {
    throw new ConvexError(`${PLATFORM_LABEL[platform]} is not available yet.`);
  }
}

async function latestAsset(ctx: QueryCtx, requestId: Id<"creativeRequests">) {
  return await ctx.db
    .query("assets")
    .withIndex("by_request_version", (q) => q.eq("requestId", requestId))
    .order("desc")
    .first();
}

async function postsFor(ctx: QueryCtx, requestId: Id<"creativeRequests">) {
  return await ctx.db
    .query("socialPosts")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .collect();
}

/** Everything the Socials page shows: requests ready to post, drafts, and published posts. */
export const overview = staffQuery({
  args: {},
  handler: async (ctx) => {
    // Null for people outside the Brand team, so the page can say so instead of failing.
    const viewer = await requireStaff(ctx);
    if (!canUseSocials(viewer.role)) return null;

    const shared = await ctx.db
      .query("creativeRequests")
      .withIndex("by_stage", (q) => q.eq("stage", "shared"))
      .order("desc")
      .take(100);
    const ready = [];
    for (const r of shared) {
      const posts = await postsFor(ctx, r._id);
      const asset = await latestAsset(ctx, r._id);
      ready.push({
        _id: r._id,
        title: r.title,
        type: r.type,
        latestAsset: asset ? { _id: asset._id, version: asset.version, driveLink: asset.driveLink } : null,
        suggested: suggestedPlatforms(r.type),
        platformsUsed: [...new Set(posts.map((p) => p.platform))],
      });
    }

    // Requests a post can be linked to when it is logged by hand.
    const delivered = await ctx.db
      .query("creativeRequests")
      .withIndex("by_stage", (q) => q.eq("stage", "delivered"))
      .order("desc")
      .take(100);
    const linkable = [...shared, ...delivered]
      .sort((a, b) => b._creationTime - a._creationTime)
      .map((r) => ({ _id: r._id, title: r.title, type: r.type, stage: r.stage }));

    const drafts = await ctx.db.query("socialPosts").withIndex("by_status", (q) => q.eq("status", "draft")).collect();
    const published = await ctx.db
      .query("socialPosts")
      .withIndex("by_status", (q) => q.eq("status", "published"))
      .order("desc")
      .take(100);

    const all = [...drafts, ...published];
    const peopleIds = [...new Set(all.flatMap((p) => [p.createdBy, p.postedBy]).filter(Boolean))] as Id<"people">[];
    const people = new Map<string, string>();
    for (const id of peopleIds) {
      const p = await ctx.db.get(id);
      if (p) people.set(id, p.name);
    }
    const requestTitles = new Map<string, string>();
    const assetLinks = new Map<string, { version: number; driveLink: string }>();
    for (const p of all) {
      if (p.requestId && !requestTitles.has(p.requestId)) {
        const r = await ctx.db.get(p.requestId);
        if (r) requestTitles.set(p.requestId, r.title);
      }
      if (p.assetId && !assetLinks.has(p.assetId)) {
        const a = await ctx.db.get(p.assetId);
        if (a) assetLinks.set(p.assetId, { version: a.version, driveLink: a.driveLink });
      }
    }
    const view = (p: Doc<"socialPosts">) => ({
      ...p,
      requestTitle: p.requestId ? requestTitles.get(p.requestId) ?? null : null,
      asset: p.assetId ? assetLinks.get(p.assetId) ?? null : null,
      createdByName: people.get(p.createdBy) ?? null,
      postedByName: p.postedBy ? people.get(p.postedBy) ?? null : null,
      canEdit: p.status === "draft" && (p.createdBy === viewer._id || viewer.role === "branding_lead"),
    });

    return {
      canPublish: canPublish(viewer.role),
      ready,
      linkable,
      drafts: drafts.sort((a, b) => (a.scheduledFor ?? Infinity) - (b.scheduledFor ?? Infinity)).map(view),
      published: published.map(view),
    };
  },
});

/** Posts for one request, for its detail page. Empty for people without Socials access. */
export const forRequest = staffQuery({
  args: { requestId: v.id("creativeRequests") },
  handler: async (ctx, { requestId }) => {
    const viewer = await requireStaff(ctx);
    if (!canUseSocials(viewer.role)) return null;
    const posts = await postsFor(ctx, requestId);
    return posts.map((p) => ({
      _id: p._id,
      platform: p.platform,
      status: p.status,
      postUrl: p.postUrl,
      publishedAt: p.publishedAt,
      scheduledFor: p.scheduledFor,
    }));
  },
});

function cleanCreativeLink(link: string | undefined) {
  const l = link?.trim();
  if (!l) return undefined;
  if (!isCreativeLink(l)) throw new ConvexError("The creative must be an https link, such as its Google Drive link.");
  return l;
}

/** A request a post can come from: one the Brand lead has shared widely or delivered. */
async function sourceRequest(ctx: QueryCtx, requestId: Id<"creativeRequests"> | undefined, needShared: boolean) {
  if (!requestId) return null;
  const r = await ctx.db.get(requestId);
  if (!r) throw new ConvexError("Request not found.");
  if (needShared ? r.stage !== "shared" : r.stage !== "shared" && r.stage !== "delivered") {
    throw new ConvexError(
      needShared
        ? "Only requests the Brand lead has shared widely can go on socials."
        : "Link the post to a request that has been delivered or shared.",
    );
  }
  return r;
}

/**
 * "Share on socials": one draft per chosen platform. From a request shared widely, each draft
 * carries the latest file version. Without a request, it carries a link to the creative instead.
 */
export const createDrafts = staffMutation({
  args: {
    requestId: v.optional(v.id("creativeRequests")),
    creativeLink: v.optional(v.string()),
    platforms: v.array(vPlatform),
    caption: v.string(),
    scheduledFor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireSocials(ctx);
    const r = await sourceRequest(ctx, args.requestId, true);
    const creativeLink = cleanCreativeLink(args.creativeLink);
    const platforms = [...new Set(args.platforms)];
    if (platforms.length === 0) throw new ConvexError("Pick at least one platform.");
    platforms.forEach(firstRelease);
    if (!r && !creativeLink && !args.caption.trim()) {
      throw new ConvexError("Add a link to the creative or a caption.");
    }

    if (r) {
      const existing = await postsFor(ctx, r._id);
      for (const p of platforms) {
        if (existing.some((e) => e.platform === p && e.status !== "published")) {
          throw new ConvexError(`There is already an unpublished ${PLATFORM_LABEL[p]} draft for this request.`);
        }
      }
    }

    const asset = r ? await latestAsset(ctx, r._id) : null;
    const ids: Id<"socialPosts">[] = [];
    for (const platform of platforms) {
      ids.push(
        await ctx.db.insert("socialPosts", {
          requestId: r?._id,
          assetId: asset?._id,
          creativeLink,
          platform,
          caption: cleanCaption(platform, args.caption),
          scheduledFor: args.scheduledFor,
          status: "draft",
          createdBy: viewer._id,
        }),
      );
    }

    // A draft made by Ben or Huma waits for the Brand lead to publish. Notifications hang
    // off a request, so a draft without one shows up on the Socials page only.
    if (!canPublish(viewer.role) && r) {
      const leads = await staffWithRole(ctx, "branding_lead");
      const names = platforms.map((p) => PLATFORM_LABEL[p]).join(", ");
      for (const lead of leads.filter((l) => l.active)) {
        await cvNotify(ctx, {
          personId: lead._id,
          requestId: r._id,
          title: `Socials draft to publish (${names}): ${r.title}`,
        });
      }
    }
    return ids;
  },
});

async function editableDraft(ctx: MutationCtx, id: Id<"socialPosts">) {
  const viewer = await requireSocials(ctx);
  const post = await ctx.db.get(id);
  if (!post) throw new ConvexError("Post not found.");
  if (post.status !== "draft") throw new ConvexError("This post is no longer a draft.");
  if (post.createdBy !== viewer._id && viewer.role !== "branding_lead") {
    throw new ConvexError("Only the person who drafted it or the Brand lead can change it.");
  }
  return { viewer, post };
}

export const updateDraft = staffMutation({
  args: { id: v.id("socialPosts"), caption: v.string(), scheduledFor: v.optional(v.number()) },
  handler: async (ctx, { id, caption, scheduledFor }) => {
    const { post } = await editableDraft(ctx, id);
    await ctx.db.patch(id, { caption: cleanCaption(post.platform, caption), scheduledFor });
  },
});

export const deleteDraft = staffMutation({
  args: { id: v.id("socialPosts") },
  handler: async (ctx, { id }) => {
    await editableDraft(ctx, id);
    await ctx.db.delete(id);
  },
});

const publishArgs = {
  postUrl: v.string(),
  title: v.optional(v.string()),
  thumbnailUrl: v.optional(v.string()),
  publishedAt: v.optional(v.number()),
};

function publishedFields(
  platform: Platform,
  args: { postUrl: string; title?: string; thumbnailUrl?: string; publishedAt?: number },
  fallbackTitle: string,
) {
  if (!isPostUrlFor(platform, args.postUrl)) {
    throw new ConvexError(`Paste the https link to the live ${PLATFORM_LABEL[platform]} post.`);
  }
  const thumbnailUrl = args.thumbnailUrl?.trim() || undefined;
  if (thumbnailUrl && !/^https:\/\//i.test(thumbnailUrl)) throw new ConvexError("The preview image must be an https link.");
  const now = Date.now();
  if (args.publishedAt !== undefined && args.publishedAt > now + 60_000) {
    throw new ConvexError("The publish date can't be in the future.");
  }
  return {
    status: "published" as const,
    postUrl: args.postUrl.trim(),
    title: (args.title?.trim() || fallbackTitle || PLATFORM_LABEL[platform]).slice(0, 200),
    thumbnailUrl,
    publishedAt: args.publishedAt ?? now,
  };
}

/** The Brand lead posts on the platform by hand, then records the live link here. Brand lead only for now. */
export const publish = staffMutation({
  args: { id: v.id("socialPosts"), ...publishArgs },
  handler: async (ctx, args) => {
    const viewer = await requireSocials(ctx);
    if (!canPublish(viewer.role)) throw new ConvexError("Only the Brand lead can publish for now.");
    const post = await ctx.db.get(args.id);
    if (!post) throw new ConvexError("Post not found.");
    if (post.status === "published") throw new ConvexError("This post is already published.");
    const request = post.requestId ? await ctx.db.get(post.requestId) : null;
    const fallback = request?.title || post.caption.split("\n")[0] || "";
    await ctx.db.patch(args.id, { ...publishedFields(post.platform, args, fallback), postedBy: viewer._id });
  },
});

/**
 * Logs a post that is already live, without a draft: for posts made outside CreateVE, with or
 * without a source request. Brand lead only, like publishing.
 */
export const logPublished = staffMutation({
  args: {
    platform: vPlatform,
    requestId: v.optional(v.id("creativeRequests")),
    creativeLink: v.optional(v.string()),
    caption: v.optional(v.string()),
    ...publishArgs,
  },
  handler: async (ctx, args) => {
    const viewer = await requireSocials(ctx);
    if (!canPublish(viewer.role)) throw new ConvexError("Only the Brand lead can log a published post for now.");
    firstRelease(args.platform);
    const r = await sourceRequest(ctx, args.requestId, false);
    const caption = cleanCaption(args.platform, args.caption ?? "");
    const asset = r ? await latestAsset(ctx, r._id) : null;
    return await ctx.db.insert("socialPosts", {
      requestId: r?._id,
      assetId: asset?._id,
      creativeLink: cleanCreativeLink(args.creativeLink),
      platform: args.platform,
      caption,
      createdBy: viewer._id,
      postedBy: viewer._id,
      ...publishedFields(args.platform, args, r?.title || caption.split("\n")[0] || ""),
    });
  },
});
