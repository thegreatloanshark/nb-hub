import { defineTable } from "convex/server";
import { v } from "convex/values";
import { vAudience, vGraphicStatus, vPlatform, vPostStatus, vSource, vStage, vStyle, vTemplateStatus, vType } from "./validators";

// CreateVE's tables (NB CreateVE and NB Socials) in the hub schema. The shared hub tables
// (people, notifications, the email outbox) replace CreateVE's own copies.
export const createveTables = {

  creativeRequests: defineTable({
    source: vSource,
    requestedBy: v.optional(v.id("people")),
    // Requesters raise requests in NB 360, which calls CreateVE's API; they have no CreateVE account.
    requesterName: v.optional(v.string()),
    requesterEmail: v.optional(v.string()),
    requesterVertical: v.optional(v.string()),
    trackingCode: v.string(),
    title: v.string(),
    type: vType,
    style: v.optional(vStyle),
    brief: v.string(),
    purpose: v.string(),
    // Drive links to reference files. Uploads stay in Drive, not in CreateVE.
    files: v.array(v.string()),
    audience: vAudience,
    stage: vStage,
    assigneeId: v.optional(v.id("people")),
    deadline: v.optional(v.number()),
    deadlineSetBy: v.optional(v.id("people")),
    // The Brand lead (or the reviewer, for a complex request) who accepted it.
    approvedBy: v.optional(v.id("people")),
    // Set when the Asana adapter is on (ASANA_ACCESS_TOKEN). Asana then owns To do, Work in
    // progress and Done; CreateVE mirrors them.
    asanaTaskId: v.optional(v.string()),
    asanaTaskUrl: v.optional(v.string()),
    asanaError: v.optional(v.string()),
    // Complex requests: the Brand lead sends them to the reviewer (Shivankur) before approving.
    isComplex: v.optional(v.boolean()),
    reviewerId: v.optional(v.id("people")),
    reviewDecision: v.optional(v.union(v.literal("approved"), v.literal("changes"), v.literal("declined"))),
    reviewNote: v.optional(v.string()),
    parentRequestId: v.optional(v.id("creativeRequests")),
    // Raised by another hub module (e.g. a Bank Wall update that asked for a graphic).
    fromEventId: v.optional(v.id("events")),
    shareDecision: v.optional(v.union(v.literal("wide"), v.literal("requester_only"))),
    declineReason: v.optional(v.string()),
  })
    .index("by_stage", ["stage"])
    .index("by_assignee_stage", ["assigneeId", "stage"])
    .index("by_source", ["source"])
    .index("by_parent", ["parentRequestId"])
    .index("by_tracking_code", ["trackingCode"])
    .index("by_requester", ["requesterEmail"])
    .index("by_asana_task", ["asanaTaskId"]),

  stageChanges: defineTable({
    requestId: v.id("creativeRequests"),
    from: v.optional(vStage),
    to: vStage,
    byId: v.optional(v.id("people")),
    at: v.number(),
    note: v.optional(v.string()),
  }).index("by_request", ["requestId"]),

  // One rule per request type. "complex" named the reviewer in an earlier build; kept so old rows still load.
  routingRules: defineTable({
    type: v.union(vType, v.literal("complex")),
    assigneeId: v.id("people"),
    backupId: v.optional(v.id("people")),
    email: v.string(),
  }).index("by_type", ["type"]),

  assets: defineTable({
    requestId: v.id("creativeRequests"),
    version: v.number(),
    driveFileId: v.string(),
    driveLink: v.string(),
    // False when only the link is shared (large videos).
    attached: v.boolean(),
    tags: v.array(v.string()),
    addedBy: v.id("people"),
  })
    .index("by_request_version", ["requestId", "version"])
    .index("by_tag", ["tags"]),



  socialPosts: defineTable({
    requestId: v.optional(v.id("creativeRequests")),
    // Sent from the Create Engine's library: an approved graphic.
    graphicId: v.optional(v.id("graphics")),
    assetId: v.optional(v.id("assets")),
    // For a post that did not start as a request: a link to the creative (Drive or https).
    creativeLink: v.optional(v.string()),
    platform: vPlatform,
    caption: v.string(),
    scheduledFor: v.optional(v.number()),
    status: vPostStatus,
    createdBy: v.id("people"),
    postUrl: v.optional(v.string()),
    title: v.optional(v.string()),
    thumbnailUrl: v.optional(v.string()),
    publishedAt: v.optional(v.number()),
    postedBy: v.optional(v.id("people")),
    metrics: v.optional(v.any()),
  })
    .index("by_status", ["status"])
    .index("by_request", ["requestId"]),

  // Direct Create Engine: one row per Claude call ("paint" rows are from an earlier build), for the daily cap and a usage record.
  createUsage: defineTable({
    kind: v.union(v.literal("write"), v.literal("paint")),
    ok: v.optional(v.boolean()),
    error: v.optional(v.string()),
  }).index("by_kind", ["kind"]),

  // The file formats Cloudflare's Markdown conversion reads, fetched daily (one row).
  cloudflareFormats: defineTable({
    formats: v.array(v.object({ extension: v.string(), mimeType: v.string() })),
    fetchedAt: v.number(),
  }),

  // The Create Engine chat: each person's conversations, private to them.
  createChats: defineTable({
    ownerId: v.id("people"),
    title: v.string(),
    updatedAt: v.number(),
  }).index("by_owner", ["ownerId", "updatedAt"]),

  // One message each. An assistant message starts "pending" and the AI fills it in. image is what
  // the model asked the app to draw (convex/lib/createChat.ts ImageSpec); pictureId the FLUX photo.
  createMessages: defineTable({
    chatId: v.id("createChats"),
    role: v.union(v.literal("user"), v.literal("assistant")),
    text: v.string(),
    status: v.union(v.literal("pending"), v.literal("done"), v.literal("error")),
    // The image prompt written for this answer (lib/imagePrompt.ts PromptSpec).
    prompt: v.optional(v.any()),
    // From before CreateVE stopped making images (kept so old chats still load).
    image: v.optional(v.any()),
    pictureId: v.optional(v.id("_storage")),
    pictureNote: v.optional(v.string()),
    graphicId: v.optional(v.id("graphics")),
    // Files the person attached or pasted (images and documents). text is what Cloudflare read
    // from each (a description of an image, a document as markdown), filled in on first use.
    attachments: v.optional(
      v.array(
        v.object({
          storageId: v.id("_storage"),
          name: v.string(),
          mimeType: v.string(),
          size: v.number(),
          kind: v.union(v.literal("image"), v.literal("document")),
          text: v.optional(v.string()),
          error: v.optional(v.string()),
        }),
      ),
    ),
  }).index("by_chat", ["chatId"]),

  // Direct Create Engine: every graphic the Brand team makes, with its status. The working copy is
  // here; each submission is kept in graphicVersions. Images live in Convex storage: imageId is the
  // clean PNG (served only once approved), previewId the watermarked one shown before that.
  graphics: defineTable({
    title: v.string(),
    makerId: v.id("people"),
    status: vGraphicStatus,
    purpose: v.string(),
    format: v.string(),
    design: v.any(),
    layout: v.optional(v.any()),
    templateId: v.optional(v.id("layoutTemplates")),
    pictureId: v.optional(v.id("_storage")),
    photoId: v.optional(v.id("_storage")),
    imageId: v.optional(v.id("_storage")),
    previewId: v.optional(v.id("_storage")),
    version: v.number(),
    decidedBy: v.optional(v.id("people")),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    // "Needs a designer": the CreateVE request started from it.
    requestId: v.optional(v.id("creativeRequests")),
  })
    .index("by_status", ["status"])
    .index("by_maker", ["makerId"]),

  graphicVersions: defineTable({
    graphicId: v.id("graphics"),
    version: v.number(),
    design: v.any(),
    layout: v.optional(v.any()),
    pictureId: v.optional(v.id("_storage")),
    photoId: v.optional(v.id("_storage")),
    imageId: v.optional(v.id("_storage")),
    previewId: v.optional(v.id("_storage")),
    by: v.id("people"),
    decision: v.optional(v.union(v.literal("approved"), v.literal("changes"), v.literal("rejected"))),
    decidedBy: v.optional(v.id("people")),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
  }).index("by_graphic", ["graphicId", "version"]),

  // Saved layouts ("Arrange blocks"). Private to the maker until the Brand lead approves; the
  // Brand lead's own are approved on save.
  layoutTemplates: defineTable({
    name: v.string(),
    format: v.string(),
    layout: v.any(),
    makerId: v.id("people"),
    status: vTemplateStatus,
    decidedBy: v.optional(v.id("people")),
    note: v.optional(v.string()),
    archived: v.optional(v.boolean()),
  })
    .index("by_status", ["status"])
    .index("by_maker", ["makerId"]),

  // Phase 5 (generation engine). Defined now so the data model is complete.
  brandRules: defineTable({
    version: v.number(),
    charterFile: v.optional(v.string()),
    styles: v.any(),
    rules: v.any(),
    status: v.union(v.literal("draft"), v.literal("approved")),
    approvedBy: v.optional(v.id("people")),
  }).index("by_version", ["version"]),

  generationJobs: defineTable({
    requestId: v.id("creativeRequests"),
    style: vStyle,
    prompt: v.string(),
    brandRulesId: v.id("brandRules"),
    engine: v.literal("gpt"),
    tokensUsed: v.optional(v.number()),
    status: v.union(v.literal("running"), v.literal("ok"), v.literal("failed")),
  }).index("by_request", ["requestId"]),
  // Each person's own Asana connection (OAuth). Tokens are only read by internal functions.
  asanaConnections: defineTable({
    personId: v.id("people"),
    accessToken: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
    asanaUserGid: v.string(),
    asanaName: v.optional(v.string()),
    asanaEmail: v.optional(v.string()),
    connectedAt: v.number(),
  }).index("by_person", ["personId"]),
  // One-time states for the Asana connect round trip; expire after ten minutes.
  asanaOAuthStates: defineTable({
    state: v.string(),
    personId: v.id("people"),
    createdAt: v.number(),
  }).index("by_state", ["state"]),
};
