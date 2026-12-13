/**
 * The one Convex schema of the merged NB Hub app (backend schema v2.1 for the NB Hub apps).
 *
 * Shared tables join the modules: `people` (who can open what), `approvals` (one queue for every
 * brand, leadership and super-admin sign-off), `events` (the cross-app feed NB 360 reads) and
 * `notifications` (the hub's bell). Each module adds its own tables below, under its own heading.
 */
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { APP_IDS, ROLES, TEAMS } from "./lib/roles";
import { WALL_KINDS, WALL_STATUSES, WALL_TASK_KINDS, WALL_TASK_STATUSES } from "./lib/wallkit";
import { MILESTONE_STAGES } from "./lib/nb360";
import { createveTables } from "./createve/tables";
import { referralsTables } from "./referrals/tables";
import { catalogTables } from "./catalog/tables";
import { vRole as vCreateveRole } from "./createve/validators";

export const union = <T extends string>(values: readonly T[]) => v.union(...values.map((x) => v.literal(x)));

export const vRole = union(ROLES);
export const vTeam = union(TEAMS);
export const vAppId = union(APP_IDS);

export const vSourceApp = v.union(
  v.literal("hub"),
  v.literal("wallkit"),
  v.literal("nb360"),
  v.literal("createve"),
  v.literal("socials"),
  v.literal("catalog"),
  v.literal("referrals"),
  v.literal("live"),
);

export default defineSchema({
  // ---------- Shared ----------
  people: defineTable({
    name: v.string(),
    email: v.string(), // Workspace address, lower-case
    role: vRole,
    vertical: v.optional(v.string()), // VHs
    active: v.boolean(),
    // Hub admin: manages people and app access.
    admin: v.optional(v.boolean()),
    // Leadership sign-off (Suraj, Adityaman): Wall Kit updates, brand rules, email templates.
    isApprover: v.boolean(),
    // Approves referral paid-out stages (NB 360).
    superAdmin: v.optional(v.boolean()),
    // Modules this person can open besides the ones open to everyone (Wall Kit).
    apps: v.array(vAppId),
    // Per-module roles, set when the module is given.
    createveRole: v.optional(vCreateveRole), // CreateVE and Socials: branding_lead, video, graphics, leadership, internal, brand_admin
    liveRole: v.optional(v.string()),
    away: v.optional(v.boolean()),
    asanaUserId: v.optional(v.string()),
    referralsVhKey: v.optional(v.string()),
    // NB Catalog: may open the full change log, its PDF and verification.
    catalogChangeLog: v.optional(v.boolean()),
    clerkUserId: v.optional(v.string()),
  })
    .index("by_email", ["email"])
    .index("by_role", ["role"])
    .index("by_createveRole", ["createveRole"])
    .index("by_referralsVhKey", ["referralsVhKey"]),

  approvals: defineTable({
    subjectType: v.string(), // "wallUpdate" | "catalogUpdate" | "emailTemplate" | "brandRules" | "referralPayout" | ...
    subjectId: v.string(),
    gate: v.union(v.literal("brand"), v.literal("leadership"), v.literal("super_admin")),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("changes")),
    summary: v.string(),
    requestedBy: v.optional(v.id("people")),
    decidedBy: v.optional(v.id("people")),
    decidedAt: v.optional(v.number()),
    note: v.optional(v.string()),
  })
    .index("by_subject", ["subjectType", "subjectId"])
    .index("by_gate_status", ["gate", "status"]),

  events: defineTable({
    sourceApp: vSourceApp,
    type: v.string(), // e.g. "wallkit.update_live", "referral.milestone"
    priority: v.union(v.literal("P0"), v.literal("normal")),
    team: v.optional(vTeam),
    subjectType: v.string(),
    subjectId: v.string(),
    summary: v.string(),
    link: v.optional(v.string()), // path inside the hub app
    // Who may see it in feeds: everyone, or only the people listed (e.g. one VH's referrals).
    visibleTo: v.optional(v.array(v.id("people"))),
    payload: v.any(),
  })
    .index("by_source", ["sourceApp"])
    .index("by_priority", ["priority"]),

  notifications: defineTable({
    personId: v.id("people"),
    eventId: v.optional(v.id("events")),
    sourceApp: vSourceApp,
    title: v.string(),
    body: v.optional(v.string()),
    link: v.string(),
    readAt: v.optional(v.number()),
  }).index("by_person_unread", ["personId", "readAt"]),

  // ---------- Bank Wall Kit ----------
  wallUpdates: defineTable({
    kind: union(WALL_KINDS),
    team: vTeam,
    title: v.string(),
    body: v.string(),
    bank: v.optional(v.string()), // lender name, for banking updates
    // Rate changes: the old and new rate, as typed ("8.50%").
    oldValue: v.optional(v.string()),
    newValue: v.optional(v.string()),
    effectiveFrom: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    pinned: v.boolean(), // urgent: stays at the top of the wall
    link: v.optional(v.string()), // circular, sheet or Drive link
    // Rankings and achievements
    personName: v.optional(v.string()),
    metric: v.optional(v.string()),
    value: v.optional(v.number()),
    rank: v.optional(v.number()),
    period: v.optional(v.string()), // "2026-12"
    origin: v.union(v.literal("manual"), v.literal("sheet"), v.literal("leadership")),
    sheetRowKey: v.optional(v.string()),
    status: union(WALL_STATUSES),
    approvalId: v.optional(v.id("approvals")),
    decisionNote: v.optional(v.string()),
    wantsGraphic: v.boolean(), // raise a CreateVE graphic request when it goes live
    creativeRequestId: v.optional(v.string()),
    createdBy: v.id("people"),
    liveAt: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_team_status", ["team", "status"])
    .index("by_creator", ["createdBy"])
    .index("by_sheetRowKey", ["sheetRowKey"]),

  wallTasks: defineTable({
    kind: union(WALL_TASK_KINDS),
    team: vTeam,
    title: v.string(),
    notes: v.string(),
    ownerId: v.id("people"),
    createdBy: v.id("people"),
    status: union(WALL_TASK_STATUSES),
    dueAt: v.optional(v.number()),
    linkedUpdateId: v.optional(v.id("wallUpdates")),
  })
    .index("by_owner_status", ["ownerId", "status"])
    .index("by_team_status", ["team", "status"]),

  sheetSyncs: defineTable({
    sheetId: v.string(),
    startedAt: v.number(),
    rowsRead: v.number(),
    rowsChanged: v.number(),
    status: v.union(v.literal("ok"), v.literal("failed")),
    error: v.optional(v.string()),
  }),
  // ---------- NB 360 ----------
  referralMilestones: defineTable({
    vhId: v.id("people"),
    partnerRef: v.string(),
    partnerName: v.string(),
    stage: union(MILESTONE_STAGES),
    payoutStage: v.optional(v.string()),
    amount: v.optional(v.number()),
    reachedAt: v.number(),
    approvalId: v.optional(v.id("approvals")),
    emailedAt: v.optional(v.number()),
    emailSendId: v.optional(v.id("emailSends")),
  })
    .index("by_vh_stage", ["vhId", "stage"])
    .index("by_partnerRef", ["partnerRef"])
    .index("by_reachedAt", ["reachedAt"]),

  catalogUpdates: defineTable({
    catalogRef: v.string(),
    change: v.union(v.literal("added"), v.literal("edited"), v.literal("removed")),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
    summary: v.string(),
    status: v.union(v.literal("pending_brand"), v.literal("approved"), v.literal("rejected"), v.literal("sent")),
    approvalId: v.optional(v.id("approvals")),
  }).index("by_status", ["status"]),

  // Email templates and the outbox, shared by every module (sent through Gmail on Workspace).
  emailTemplates: defineTable({
    key: v.string(),
    name: v.string(),
    subject: v.string(),
    bodyHtml: v.string(),
    audience: v.union(v.literal("vh"), v.literal("internal"), v.literal("leadership")),
    status: v.union(v.literal("draft"), v.literal("approved"), v.literal("retired")),
    approvalId: v.optional(v.id("approvals")),
  }).index("by_key", ["key"]),

  emailSends: defineTable({
    // A templated email (NB 360), or a one-off with its own subject and body (CreateVE notices).
    templateId: v.optional(v.id("emailTemplates")),
    subject: v.optional(v.string()),
    text: v.optional(v.string()),
    sourceApp: v.optional(vSourceApp),
    requestId: v.optional(v.id("creativeRequests")),
    to: v.array(v.string()),
    fields: v.any(),
    eventId: v.optional(v.id("events")),
    status: v.union(v.literal("queued"), v.literal("sent"), v.literal("failed")),
    gmailMessageId: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    error: v.optional(v.string()),
    attempts: v.optional(v.number()),
    leaseUntil: v.optional(v.number()),
  })
    .index("by_status", ["status"])
    .index("by_event", ["eventId"])
    .index("by_template_status", ["templateId", "status"]),

  // ---------- NB CreateVE and NB Socials ----------
  ...createveTables,
  ...referralsTables,
  ...catalogTables,
});
