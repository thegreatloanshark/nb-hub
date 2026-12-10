// The Create Engine's graphics: saved drafts, submission for the Brand lead's approval, the library,
// and the hand-offs (Send to Socials, Needs a designer). For the Brand team only.
// Before approval only a watermarked preview is served; the clean PNG's URL is returned once approved.
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { requireStaff, staffWithRole, allStaff } from "./lib/access";
import { seesApprovals } from "./lib/workflow";
import { staffMutation, staffQuery } from "./lib/functions";
import { canEdit, canCreate, graphicTitle, isLead, isUsable, statusOnSubmit, type GraphicStatus } from "./lib/graphics";
import { checkLayout } from "./lib/layout";
import { appUrl, emailRequester, newTrackingCode, notifyApprovalQueue } from "./lib/routing";
import { CAPTION_LIMIT, PLATFORM_LABEL, canPublish } from "./lib/socials";
import { vGraphicStatus, vPlatform } from "./validators";
import { cvNotify } from "./lib/notify";

type Ctx = QueryCtx | MutationCtx;

async function requireTeam(ctx: Ctx) {
  const viewer = await requireStaff(ctx);
  if (!canCreate(viewer.role)) throw new ConvexError("The Create Engine is for the Brand team.");
  return viewer;
}

async function leads(ctx: Ctx) {
  return await staffWithRole(ctx, "branding_lead");
}

async function url(ctx: Ctx, id: Id<"_storage"> | undefined) {
  return id ? await ctx.storage.getUrl(id) : null;
}

/** Only a few fields of the design are read on the server; the rest is stored as the page sent it. */
function cleanDesign(raw: unknown) {
  const d = (raw ?? {}) as Record<string, unknown>;
  const str = (k: string, max: number) => (typeof d[k] === "string" ? (d[k] as string).slice(0, max) : "");
  if (!["portrait", "square", "story", "landscape"].includes(str("format", 20))) throw new ConvexError("Pick a format.");
  if (JSON.stringify(d).length > 20000) throw new ConvexError("This graphic is too large to save.");
  return { design: d, format: str("format", 20), purpose: str("purpose", 60) || "Announcement", title: graphicTitle({ headline: str("headline", 200), highlight: str("highlight", 60), brief: str("brief", 200) }) };
}

export const generateUploadUrl = staffMutation({
  args: {},
  handler: async (ctx) => {
    await requireTeam(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

const vFiles = {
  pictureId: v.optional(v.id("_storage")),
  photoId: v.optional(v.id("_storage")),
  imageId: v.optional(v.id("_storage")),
  previewId: v.optional(v.id("_storage")),
};

/** Saves the working copy (new, or an existing graphic). An edit to a decided graphic makes it a draft again. */
export const save = staffMutation({
  args: {
    id: v.optional(v.id("graphics")),
    design: v.any(),
    layout: v.optional(v.any()),
    templateId: v.optional(v.id("layoutTemplates")),
    ...vFiles,
  },
  handler: async (ctx, args): Promise<Id<"graphics">> => {
    const viewer = await requireTeam(ctx);
    const { design, format, purpose, title } = cleanDesign(args.design);
    let layout: unknown = undefined;
    if (args.layout) {
      const checked = checkLayout(args.layout);
      if (!checked.ok) throw new ConvexError(checked.errors[0]);
      if (checked.layout.format !== format) throw new ConvexError("The template is for another format.");
      layout = checked.layout;
    }
    const doc = {
      title,
      purpose,
      format,
      design,
      layout,
      templateId: args.layout ? args.templateId : undefined,
      pictureId: args.pictureId,
      photoId: args.photoId,
      imageId: args.imageId,
      previewId: args.previewId,
    };
    if (!args.id) {
      return await ctx.db.insert("graphics", { ...doc, makerId: viewer._id, status: "draft", version: 0 });
    }
    const g = await ctx.db.get(args.id);
    if (!g) throw new ConvexError("Graphic not found.");
    const check = canEdit({ role: viewer.role, isMaker: g.makerId === viewer._id, status: g.status });
    if (!check.ok) throw new ConvexError(check.reason);
    // "Changes asked" stays visible until it is submitted again; anything else becomes a draft.
    await ctx.db.patch(g._id, { ...doc, status: g.status === "changes" ? "changes" : "draft" });
    return g._id;
  },
});

/** Sends the working copy to the Brand lead as a new version. The Brand lead's own are approved on submit. */
export const submit = staffMutation({
  args: { id: v.id("graphics") },
  handler: async (ctx, { id }) => {
    const viewer = await requireTeam(ctx);
    const g = await ctx.db.get(id);
    if (!g) throw new ConvexError("Graphic not found.");
    const check = canEdit({ role: viewer.role, isMaker: g.makerId === viewer._id, status: g.status });
    if (!check.ok) throw new ConvexError(check.reason);
    if (g.status === "approved") throw new ConvexError("This version is already approved.");
    if (!g.imageId || !g.previewId) throw new ConvexError("Save the graphic first.");
    const version = g.version + 1;
    const status = statusOnSubmit(viewer.role);
    const now = Date.now();
    const decided = status === "approved" ? { decision: "approved" as const, decidedBy: viewer._id, decidedAt: now } : {};
    await ctx.db.insert("graphicVersions", {
      graphicId: id,
      version,
      design: g.design,
      layout: g.layout,
      pictureId: g.pictureId,
      photoId: g.photoId,
      imageId: g.imageId,
      previewId: g.previewId,
      by: viewer._id,
      ...decided,
    });
    await ctx.db.patch(id, {
      version,
      status,
      note: undefined,
      decidedBy: status === "approved" ? viewer._id : undefined,
      decidedAt: status === "approved" ? now : undefined,
    });
    if (status === "pending") {
      for (const lead of await leads(ctx)) {
        await cvNotify(ctx, { personId: lead._id, link: "/approvals", title: `Graphic to approve (v${version}): ${g.title}` });
      }
    }
    return status;
  },
});

/** Takes a graphic back from the approval queue to change it. */
export const withdraw = staffMutation({
  args: { id: v.id("graphics") },
  handler: async (ctx, { id }) => {
    const viewer = await requireTeam(ctx);
    const g = await ctx.db.get(id);
    if (!g) throw new ConvexError("Graphic not found.");
    if (g.makerId !== viewer._id && !isLead(viewer.role)) throw new ConvexError("Only its maker can withdraw it.");
    if (g.status !== "pending") throw new ConvexError("It isn't waiting for approval.");
    await ctx.db.patch(id, { status: "draft" });
  },
});

/** The Brand lead's decision on a submitted graphic. */
export const decide = staffMutation({
  args: { id: v.id("graphics"), decision: v.union(v.literal("approved"), v.literal("changes"), v.literal("rejected")), note: v.optional(v.string()) },
  handler: async (ctx, { id, decision, note }) => {
    const viewer = await requireTeam(ctx);
    if (!isLead(viewer.role)) throw new ConvexError("Only the Brand lead approves graphics.");
    const g = await ctx.db.get(id);
    if (!g) throw new ConvexError("Graphic not found.");
    if (g.status !== "pending") throw new ConvexError("This graphic isn't waiting for approval.");
    const text = note?.trim().slice(0, 1000) || undefined;
    if (decision !== "approved" && !text) throw new ConvexError(decision === "changes" ? "Say what should change." : "Give a reason.");
    const now = Date.now();
    await ctx.db.patch(id, { status: decision, decidedBy: viewer._id, decidedAt: now, note: text });
    const latest = await ctx.db
      .query("graphicVersions")
      .withIndex("by_graphic", (q) => q.eq("graphicId", id).eq("version", g.version))
      .unique();
    if (latest) await ctx.db.patch(latest._id, { decision, decidedBy: viewer._id, decidedAt: now, note: text });
    const verb = decision === "approved" ? "Approved" : decision === "changes" ? "Changes asked" : "Not approved";
    await cvNotify(ctx, { personId: g.makerId, link: `/create/studio?graphic=${id}`, title: `${verb}: ${g.title}` });
  },
});

async function row(ctx: Ctx, g: Doc<"graphics">, names: Map<Id<"people">, string>) {
  const name = async (pid: Id<"people"> | undefined) => {
    if (!pid) return null;
    if (!names.has(pid)) names.set(pid, (await ctx.db.get(pid))?.name ?? "Unknown");
    return names.get(pid)!;
  };
  return {
    _id: g._id,
    _creationTime: g._creationTime,
    title: g.title,
    status: g.status,
    purpose: g.purpose,
    format: g.format,
    version: g.version,
    note: g.note ?? null,
    makerId: g.makerId,
    maker: await name(g.makerId),
    decidedBy: await name(g.decidedBy),
    decidedAt: g.decidedAt ?? null,
    requestId: g.requestId ?? null,
    previewUrl: await url(ctx, g.previewId),
    imageUrl: isUsable(g.status) ? await url(ctx, g.imageId) : null,
  };
}

/** The library: every graphic with its status, newest first, with filters. */
export const list = staffQuery({
  args: {
    status: v.optional(vGraphicStatus),
    makerId: v.optional(v.id("people")),
    purpose: v.optional(v.string()),
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, f) => {
    const viewer = await requireTeam(ctx);
    const base = f.status
      ? ctx.db.query("graphics").withIndex("by_status", (q) => q.eq("status", f.status!))
      : f.makerId
        ? ctx.db.query("graphics").withIndex("by_maker", (q) => q.eq("makerId", f.makerId!))
        : ctx.db.query("graphics");
    const all = await base.order("desc").take(400);
    const picked = all.filter(
      (g) =>
        (!f.makerId || g.makerId === f.makerId) &&
        (!f.purpose || g.purpose === f.purpose) &&
        (f.from === undefined || g._creationTime >= f.from) &&
        (f.to === undefined || g._creationTime < f.to),
    );
    const names = new Map<Id<"people">, string>();
    const rows = [];
    for (const g of picked.slice(0, 200)) rows.push(await row(ctx, g, names));
    const team = (await allStaff(ctx)).filter((p) => canCreate(p.role)).map((p) => ({ _id: p._id, name: p.name }));
    return { rows, team, me: viewer._id, isLead: isLead(viewer.role) };
  },
});

/** Graphics waiting for the Brand lead. */
export const pending = staffQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireStaff(ctx);
    if (!seesApprovals(viewer.role)) return [];
    const list = await ctx.db.query("graphics").withIndex("by_status", (q) => q.eq("status", "pending")).take(100);
    const names = new Map<Id<"people">, string>();
    const out = [];
    for (const g of list) out.push({ ...(await row(ctx, g, names)), brief: String((g.design as { brief?: string })?.brief ?? "") });
    return out;
  },
});

/** One graphic, to reopen in the Create Engine, with its version history. */
export const get = staffQuery({
  args: { id: v.id("graphics") },
  handler: async (ctx, { id }) => {
    const viewer = await requireTeam(ctx);
    const g = await ctx.db.get(id);
    if (!g) return null;
    const names = new Map<Id<"people">, string>();
    const versions = await ctx.db
      .query("graphicVersions")
      .withIndex("by_graphic", (q) => q.eq("graphicId", id))
      .order("desc")
      .collect();
    const history = [];
    for (const x of versions) {
      const by = (await ctx.db.get(x.by))?.name ?? "Unknown";
      const decidedBy = x.decidedBy ? (await ctx.db.get(x.decidedBy))?.name ?? "Unknown" : null;
      history.push({
        version: x.version,
        at: x._creationTime,
        by,
        decision: x.decision ?? null,
        decidedBy,
        decidedAt: x.decidedAt ?? null,
        note: x.note ?? null,
        previewUrl: await url(ctx, x.previewId),
        imageUrl: x.decision === "approved" ? await url(ctx, x.imageId) : null,
      });
    }
    const template = g.templateId ? await ctx.db.get(g.templateId) : null;
    return {
      ...(await row(ctx, g, names)),
      design: g.design,
      layout: g.layout ?? null,
      templateId: g.templateId ?? null,
      templateName: template?.name ?? null,
      pictureId: g.pictureId ?? null,
      photoId: g.photoId ?? null,
      pictureUrl: await url(ctx, g.pictureId),
      photoUrl: await url(ctx, g.photoId),
      history,
      canEdit: canEdit({ role: viewer.role, isMaker: g.makerId === viewer._id, status: g.status }).ok,
      isMaker: g.makerId === viewer._id,
    };
  },
});

/** Send to Socials: a draft per platform, carrying the approved PNG. */
export const toSocials = staffMutation({
  args: { id: v.id("graphics"), platforms: v.array(vPlatform), caption: v.string() },
  handler: async (ctx, { id, platforms, caption }) => {
    const viewer = await requireTeam(ctx);
    const g = await ctx.db.get(id);
    if (!g) throw new ConvexError("Graphic not found.");
    if (!isUsable(g.status as GraphicStatus)) throw new ConvexError("Only approved graphics can go to Socials.");
    const link = await url(ctx, g.imageId);
    if (!link) throw new ConvexError("The approved file is missing. Save and submit it again.");
    const list = [...new Set(platforms)].filter((p) => p !== "x" && p !== "reddit");
    if (list.length === 0) throw new ConvexError("Pick at least one platform.");
    const text = caption.trim();
    const ids = [];
    for (const platform of list) {
      if (text.length > CAPTION_LIMIT[platform]) throw new ConvexError(`The caption is too long for ${PLATFORM_LABEL[platform]}.`);
      ids.push(
        await ctx.db.insert("socialPosts", { graphicId: id, creativeLink: link, platform, caption: text, status: "draft", createdBy: viewer._id, title: g.title }),
      );
    }
    if (!canPublish(viewer.role)) {
      const names = list.map((p) => PLATFORM_LABEL[p]).join(", ");
      for (const lead of await leads(ctx)) {
        await cvNotify(ctx, { personId: lead._id, link: "/socials", title: `Socials draft to publish (${names}): ${g.title}` });
      }
    }
    return ids.length;
  },
});

/** Needs a designer: starts a CreateVE request with the brief, the lines and a link to this graphic. Any status. */
export const needsDesigner = staffMutation({
  args: { id: v.id("graphics"), note: v.optional(v.string()) },
  handler: async (ctx, { id, note }) => {
    const viewer = await requireTeam(ctx);
    const g = await ctx.db.get(id);
    if (!g) throw new ConvexError("Graphic not found.");
    if (g.requestId) {
      const existing = await ctx.db.get(g.requestId);
      if (existing && existing.stage !== "declined") throw new ConvexError("A designer request is already open for this graphic.");
    }
    const d = g.design as Record<string, unknown>;
    const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string).trim() : "");
    const pts = Array.isArray(d.points) ? (d.points as unknown[]).filter((p): p is string => typeof p === "string" && p.trim() !== "") : [];
    const brief = [
      note?.trim() ? `What the designer should do: ${note.trim().slice(0, 600)}` : "",
      s("brief") ? `Brief: ${s("brief")}` : "",
      "Lines from the Create Engine draft:",
      ...[
        ["Big line", s("highlight")],
        ["Kicker", s("label")],
        ["Headline", s("headline")],
        ["Supporting line", s("callout")],
        ["Button", s("cta")],
      ]
        .filter(([, x]) => x)
        .map(([k, x]) => `- ${k}: ${x}`),
      ...pts.map((p, i) => `- Point ${i + 1}: ${p}`),
      `Draft: ${appUrl()}/create/studio?graphic=${id}`,
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 3000);
    const requestId = await ctx.db.insert("creativeRequests", {
      source: "create_engine",
      requestedBy: viewer._id,
      requesterName: viewer.name,
      requesterEmail: viewer.email,
      trackingCode: newTrackingCode(),
      title: g.title.slice(0, 120),
      type: "poster",
      style: d.style === "infographic" ? "infographic" : d.style === "info" ? "info_heavy" : "minimalistic",
      brief,
      purpose: g.purpose,
      files: [],
      audience: "internal",
      stage: "raised",
    });
    await ctx.db.insert("stageChanges", { requestId, to: "raised", at: Date.now(), byId: viewer._id, note: "From the Create Engine" });
    await ctx.db.patch(id, { requestId });
    const request = (await ctx.db.get(requestId))!;
    await notifyApprovalQueue(ctx, request);
    await emailRequester(ctx, request, "raised");
    return requestId;
  },
});
